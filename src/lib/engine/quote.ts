import type { Answers } from "./answers";
import { displayName, pickRecommended, rankTariffs, type RankedTariff } from "./compare";
import { ASSUMPTIONS, TDCV, vatRate } from "./constants";
import { costOverWindow, priceCapTariff } from "./cost";
import { addDays, formatUkDate, formatUkMonth } from "./dates";
import { switchingGuide, type SwitchStep } from "./switching";
import { buildTips, type Tip } from "./tips";
import type { PaymentMethod, PriceCapSchedule, RateSegment, RegionId, Tariff } from "./types";
import { estimateUsage, type UsageEstimate } from "./usage";

export interface DataSourceInfo {
  name: string;
  url?: string;
  lastUpdated: string;
  ok: boolean;
  note?: string;
}

export interface QuoteInput {
  answers: Answers;
  region: { id: RegionId; name: string };
  /** UK date "YYYY-MM-DD" the comparison starts. */
  today: string;
  /** Price cap schedules for the user's region, by payment method. */
  capByPayment: Record<PaymentMethod, PriceCapSchedule>;
  tariffs: Tariff[];
  segExport?: { rateP: number; supplier: string; tariffName: string };
  dataSources: DataSourceInfo[];
}

export interface Insight {
  kind: "price_cap_change" | "smart_meter" | "fixed_ending" | "no_saving" | "payment";
  title: string;
  detail: string;
}

export interface Quote {
  generatedAt: string;
  window: { from: string; to: string; days: number };
  region: { id: RegionId; name: string };
  usage: UsageEstimate;
  baseline: RankedTariff & { label: string };
  options: RankedTariff[];
  recommendedId?: string;
  cheapestId?: string;
  headline: { annualSavingPounds: number; monthlySavingPounds: number; hasSaving: boolean };
  insights: Insight[];
  tips: Tip[];
  switching: SwitchStep[];
  assumptions: string[];
  dataSources: DataSourceInfo[];
}

function currentPeriod(cap: PriceCapSchedule, today: string) {
  const sorted = [...cap.periods].sort((a, b) => a.from.localeCompare(b.from));
  return sorted.find((p) => today >= p.from && today <= p.to) ?? sorted.filter((p) => p.from <= today).pop() ?? sorted[0];
}

/** Build a tariff from the rates on the user's bill (entered incl. VAT). */
export function tariffFromBill(a: Answers, today: string, hasGas: boolean): Tariff | undefined {
  const r = a.currentRates;
  if (!r?.electricityUnitP || r.electricityStandingP === undefined) return undefined;
  if (hasGas && (!r.gasUnitP || r.gasStandingP === undefined)) return undefined;
  const ev = 1 + vatRate("electricity", today);
  const gv = 1 + vatRate("gas", today);
  return {
    id: "current",
    supplier: a.currentSupplier || "Your supplier",
    name: "Your current tariff",
    type: a.currentTariffType === "fixed" ? "fixed" : "variable",
    green: false,
    paymentMethod: a.payment,
    followsPriceCap: a.currentTariffType !== "fixed",
    electricity: [
      { from: today, to: null, rates: { standingChargeP: r.electricityStandingP / ev, unit: { kind: "single", unitRateP: r.electricityUnitP / ev } } },
    ],
    gas: hasGas
      ? [{ from: today, to: null, rates: { standingChargeP: r.gasStandingP! / gv, unitRateP: r.gasUnitP! / gv } }]
      : undefined,
    source: "user",
    lastUpdated: new Date().toISOString(),
  };
}

/** Last day of a "YYYY-MM" month. */
function monthEnd(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Use `t`'s rates up to and including `lastDay`, then `next`'s rates (e.g. a fixed deal rolling onto the price cap). */
export function rollOnto(t: Tariff, next: Tariff, lastDay: string): Tariff {
  const firstNew = addDays(lastDay, 1);
  function merge<T>(a: RateSegment<T>[] | undefined, b: RateSegment<T>[] | undefined): RateSegment<T>[] | undefined {
    if (!a) return a;
    const head = a.filter((s) => s.from <= lastDay).map((s) => ({ ...s, to: s.to === null || s.to > lastDay ? lastDay : s.to }));
    const tail = (b ?? []).filter((s) => s.to === null || s.to >= firstNew).map((s) => ({ ...s, from: s.from < firstNew ? firstNew : s.from }));
    return [...head, ...tail];
  }
  return { ...t, electricity: merge(t.electricity, next.electricity), gas: merge(t.gas, next.gas) };
}

export function buildQuote(input: QuoteInput): Quote {
  const { answers: a, today, region } = input;
  const days = ASSUMPTIONS.horizonDays;
  const multiRate = a.multiRate === "multi";
  const hasGas = a.fuel === "dual";
  const cap = input.capByPayment[a.payment];
  const now = currentPeriod(cap, today);
  const ev = 1 + vatRate("electricity", today);
  const gv = 1 + vatRate("gas", today);
  const capElecNow = multiRate ? now.electricityMulti : now.electricitySingle;

  const usage = estimateUsage(a, {
    electricity: { standingChargeP: capElecNow.standingChargeP * ev, unitRateP: capElecNow.unitRateP * ev },
    gas: { standingChargeP: now.gas.standingChargeP * gv, unitRateP: now.gas.unitRateP * gv },
  });
  // Electricity-only homes: make sure no gas is priced.
  if (!hasGas) usage.gasKwh = 0;

  const capTariff = priceCapTariff(cap, { multiRate });
  let billTariff = tariffFromBill(a, today, hasGas);
  const fixedEnds = a.currentTariffType === "fixed" && a.fixedEndMonth ? monthEnd(a.fixedEndMonth) : undefined;
  if (billTariff && fixedEnds && fixedEnds < addDays(today, days - 1)) {
    // When a fixed deal ends you're moved onto the standard variable tariff.
    billTariff = rollOnto(billTariff, capTariff, fixedEnds >= today ? fixedEnds : addDays(today, -1));
  }
  const baselineTariff = billTariff ?? capTariff;
  const candidates = billTariff ? [capTariff, ...input.tariffs] : input.tariffs;

  // How much the price cap changes next quarter, for this household.
  const sortedPeriods = [...cap.periods].sort((x, y) => x.from.localeCompare(y.from));
  const next = sortedPeriods.find((p) => p.from > today);
  let capRise: { from: string; pct: number; annualPounds: number } | undefined;
  if (next) {
    const nowCost = costOverWindow(capTariff, usage, now.from, 1).totalP;
    const nextCost = costOverWindow(capTariff, usage, next.from, 1).totalP;
    if (nowCost > 0) capRise = { from: next.from, pct: ((nextCost - nowCost) / nowCost) * 100, annualPounds: ((nextCost - nowCost) * 365) / 100 };
  }

  const { baseline, options } = rankTariffs({
    answers: a,
    usage,
    tariffs: candidates,
    baseline: baselineTariff,
    cap,
    today,
    days,
    capRise,
  });

  const eligible = options.filter((o) => o.eligibility === "eligible");
  // Only recommend a switch that actually saves money.
  const picked = pickRecommended(options, a.priority);
  const recommended = picked && picked.annualSavingPounds > 0 ? picked : undefined;
  const cheapest = eligible.find((o) => !o.tariff.isPriceCap);
  if (cheapest) cheapest.badges.unshift("cheapest");
  if (recommended && recommended !== cheapest) recommended.badges.unshift("recommended");
  if (recommended && recommended === cheapest) recommended.badges.splice(1, 0, "recommended");

  const bestSmartOnly = options.find((o) => o.eligibility === "needs_smart_meter");
  const smartMeterUnlockPounds =
    bestSmartOnly && (!cheapest || bestSmartOnly.annualSavingPounds > cheapest.annualSavingPounds)
      ? bestSmartOnly.annualSavingPounds - Math.max(0, cheapest?.annualSavingPounds ?? 0)
      : 0;

  let directDebitSavingPounds: number | undefined;
  // If we're already recommending a Direct Debit tariff, that saving is in the headline: don't count it twice.
  if (a.payment === "standard_credit" && recommended?.tariff.paymentMethod !== "direct_debit") {
    const sc = costOverWindow(priceCapTariff(input.capByPayment.standard_credit, { multiRate }), usage, today, days).totalP;
    const dd = costOverWindow(priceCapTariff(input.capByPayment.direct_debit, { multiRate }), usage, today, days).totalP;
    directDebitSavingPounds = (sc - dd) / 100;
  }

  const tips = buildTips({
    answers: a,
    usage,
    rates: recommended?.ratesToday ?? baseline.ratesToday,
    directDebitSavingPounds,
    smartMeterUnlockPounds,
    segExportRateP: input.segExport,
  });

  const insights: Insight[] = [];
  if (capRise && Math.abs(capRise.pct) >= 1) {
    const up = capRise.pct > 0;
    insights.push({
      kind: "price_cap_change",
      title: `The price cap ${up ? "rises" : "falls"} ${Math.abs(Math.round(capRise.pct))}% on ${formatUkDate(capRise.from)}`,
      detail: up
        ? `For a home like yours that's about £${Math.round(capRise.annualPounds).toLocaleString("en-GB")} more a year on a standard variable tariff. Fixing now locks in today's prices.`
        : `Variable tariffs should get cheaper. Only fix if the fixed price beats what the cap will be.`,
    });
  }
  if (smartMeterUnlockPounds > 20 && bestSmartOnly) {
    insights.push({
      kind: "smart_meter",
      title: `A free smart meter could save you £${Math.round(smartMeterUnlockPounds)} more a year`,
      detail: `${displayName(bestSmartOnly.tariff)} needs a smart meter. Ask your supplier to fit one for free, then switch.`,
    });
  }
  if (billTariff && fixedEnds && fixedEnds < addDays(today, days - 1)) {
    insights.push({
      kind: "fixed_ending",
      title: `Your fixed deal ends in ${formatUkMonth(a.fixedEndMonth!)}`,
      detail:
        "After that you'd be moved onto the standard variable tariff, so we've included that in your current cost. You can switch with no exit fee in the last 49 days of your deal.",
    });
  }
  if (recommended && a.priority === "green" && !recommended.tariff.green) {
    insights.push({
      kind: "no_saving",
      title: "No green tariff in our data beats your current price",
      detail: `We've shown the cheapest option instead. Many suppliers back their electricity with renewable certificates, so ask ${recommended.tariff.supplier} about its fuel mix.`,
    });
  }
  if (recommended && a.priority === "fixed" && recommended.tariff.type !== "fixed") {
    insights.push({
      kind: "no_saving",
      title: "No fixed deal saves you money right now",
      detail: "We've shown the cheapest variable option instead. Variable prices can change every 3 months.",
    });
  }
  if (a.currentTariffType === "fixed" && !billTariff) {
    insights.push({
      kind: "fixed_ending",
      title: "We've compared against the price cap",
      detail:
        "You're on a fixed deal but didn't enter your rates, so we compared against the standard variable tariff. Add the rates from your bill for an exact comparison.",
    });
  }
  const headlineSaving = recommended && recommended.annualSavingPounds > 0 ? recommended.annualSavingPounds : 0;
  if (!headlineSaving && !(smartMeterUnlockPounds > 20)) {
    insights.push({
      kind: "no_saving",
      title: "You're already on a good deal",
      detail: "None of the tariffs we checked beat what you pay now. The bonus savings below can still cut your bills.",
    });
  }

  const assumptions = [
    `Costs cover the next 12 months (${formatUkDate(today)} to ${formatUkDate(addDays(today, days - 1))}) and include VAT. There's 5% VAT on gas, and none on electricity until 30 June 2027 (5% after that).`,
    "We spread your usage evenly over the year. This matches how Ofgem quotes typical bills.",
    `Variable tariffs are assumed to move in line with the Ofgem price cap. After ${formatUkDate(sortedPeriods[sortedPeriods.length - 1].to)}, when the next cap hasn't been announced, we assume prices stay the same.`,
    `Where you didn't give your usage, we used Ofgem's typical consumption values (medium: ${TDCV.electricitySingle.medium.toLocaleString("en-GB")} kWh electricity, ${TDCV.gas.medium.toLocaleString("en-GB")} kWh gas), adjusted for your home.`,
    "Supplier prices are fetched live and can change daily. Always check the price before you sign up.",
    "These are estimates to help you decide. They aren't regulated financial advice.",
  ];

  return {
    generatedAt: new Date().toISOString(),
    window: { from: today, to: addDays(today, days - 1), days },
    region,
    usage,
    baseline: { ...baseline, label: billTariff ? "Your current tariff" : "Standard variable tariff (price cap)" },
    options,
    recommendedId: recommended?.tariff.id,
    cheapestId: cheapest?.tariff.id,
    headline: {
      annualSavingPounds: Math.round(headlineSaving),
      monthlySavingPounds: Math.round(headlineSaving / 12),
      hasSaving: headlineSaving > 0,
    },
    insights,
    tips,
    switching: switchingGuide(a, recommended, today, { smartMeterUnlockPounds }),
    assumptions,
    dataSources: input.dataSources,
  };
}
