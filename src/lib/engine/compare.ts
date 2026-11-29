import type { Answers } from "./answers";
import { vatRate } from "./constants";
import { costOverWindow, projectWithPriceCap, type CostBreakdown } from "./cost";
import { addDays, formatUkDate } from "./dates";
import type { ElectricityRates, GasRates, PriceCapSchedule, RateSegment, Tariff } from "./types";
import type { UsageEstimate } from "./usage";

export type Eligibility = "eligible" | "needs_smart_meter" | "not_eligible";

export interface RankedTariff {
  tariff: Tariff;
  cost: CostBreakdown;
  annualCostPounds: number;
  monthlyCostPounds: number;
  /** Positive = cheaper than the baseline. */
  annualSavingPounds: number;
  monthlySavingPounds: number;
  eligibility: Eligibility;
  eligibilityNote?: string;
  /** Plain-English reasons, e.g. "You'd save £X because…". */
  explanation: string[];
  badges: ("cheapest" | "recommended" | "fixed" | "green" | "ev" | "smart_meter" | "estimate")[];
  /** Today's rates incl. VAT, for display. */
  ratesToday: { electricityUnitP?: number; electricityOffPeakP?: number; electricityStandingP?: number; gasUnitP?: number; gasStandingP?: number; offPeakWindow?: string };
}

/** "Octopus 12M Fixed" rather than "Octopus Energy Octopus 12M Fixed". */
export function displayName(t: Pick<Tariff, "supplier" | "name">): string {
  const first = t.supplier.split(" ")[0].toLowerCase();
  return t.name.toLowerCase().startsWith(first) ? t.name : `${t.supplier} ${t.name}`;
}

const pounds = (p: number) => Math.round(p) / 100;
const fmt = (p: number) => `£${Math.round(Math.abs(p) / 100).toLocaleString("en-GB")}`;

function segAt<T>(segs: RateSegment<T>[] | undefined, day: string): RateSegment<T> | undefined {
  return segs?.find((s) => day >= s.from && (s.to === null || day <= s.to)) ?? segs?.[0];
}

export function ratesToday(t: Tariff, today: string): RankedTariff["ratesToday"] {
  const e = segAt<ElectricityRates>(t.electricity, today)?.rates;
  const g = segAt<GasRates>(t.gas, today)?.rates;
  const ev = 1 + vatRate("electricity", today);
  const gv = 1 + vatRate("gas", today);
  const r: RankedTariff["ratesToday"] = {};
  if (e) {
    r.electricityStandingP = round2(e.standingChargeP * ev);
    if (e.unit.kind === "single") r.electricityUnitP = round2(e.unit.unitRateP * ev);
    else {
      r.electricityUnitP = round2(e.unit.peakRateP * ev);
      r.electricityOffPeakP = round2(e.unit.offPeakRateP * ev);
      r.offPeakWindow = e.unit.offPeakWindow;
    }
  }
  if (g) {
    r.gasUnitP = round2(g.unitRateP * gv);
    r.gasStandingP = round2(g.standingChargeP * gv);
  }
  return r;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function eligibilityFor(t: Tariff, a: Answers, hasGas: boolean): { eligibility: Eligibility; note?: string } {
  if (hasGas && !t.gas?.length) return { eligibility: "not_eligible", note: "Electricity only" };
  if (!t.electricity?.length) return { eligibility: "not_eligible", note: "Gas only" };
  const isMulti = a.multiRate === "multi";
  if (t.requires?.multiRateMeter && !isMulti) return { eligibility: "not_eligible", note: "Needs an Economy 7 meter" };
  if (!t.requires?.multiRateMeter && isMulti && !t.isPriceCap && t.electricity.every((s) => s.rates.unit.kind === "single"))
    return { eligibility: "not_eligible", note: "Single-rate tariff" };
  if (t.requires?.electricVehicle && !a.ev) return { eligibility: "not_eligible", note: "For electric vehicle owners" };
  if (t.paymentMethod === "prepayment" && a.payment !== "prepayment")
    return { eligibility: "not_eligible", note: "Prepayment tariff" };
  if (t.paymentMethod !== "prepayment" && a.payment === "prepayment" && a.meter !== "smart")
    return { eligibility: "not_eligible", note: "Needs a credit meter" };
  if (t.requires?.smartMeter && a.meter !== "smart")
    return { eligibility: "needs_smart_meter", note: "Needs a smart meter (free to install)" };
  if (t.paymentMethod === "direct_debit" && a.payment === "prepayment")
    return { eligibility: "eligible", note: "Your smart meter would be switched to credit mode, paid by Direct Debit" };
  if (t.paymentMethod === "direct_debit" && a.payment === "standard_credit")
    return { eligibility: "eligible", note: "Price is for paying by Direct Debit" };
  return { eligibility: "eligible" };
}

export function explain(
  opt: { tariff: Tariff; cost: CostBreakdown; ratesToday: RankedTariff["ratesToday"] },
  baseline: { tariff: Tariff; cost: CostBreakdown; ratesToday: RankedTariff["ratesToday"] },
  ctx: { a: Answers; usage: UsageEstimate; today: string; capRise?: { from: string; pct: number } },
): string[] {
  const out: string[] = [];
  const saving = baseline.cost.totalP - opt.cost.totalP;
  const t = opt.tariff;
  const r = opt.ratesToday;
  const b = baseline.ratesToday;

  if (t.isPriceCap) {
    out.push("This is what most people pay if they've never switched. It's a useful benchmark.");
  } else if (saving > 0) {
    const reasons: string[] = [];
    if (r.electricityUnitP !== undefined && b.electricityUnitP !== undefined && r.electricityOffPeakP === undefined && r.electricityUnitP < b.electricityUnitP)
      reasons.push(`a lower electricity unit rate (${r.electricityUnitP}p vs ${b.electricityUnitP}p)`);
    if (r.electricityStandingP !== undefined && b.electricityStandingP !== undefined && r.electricityStandingP < b.electricityStandingP - 0.5)
      reasons.push(`a lower electricity standing charge (${r.electricityStandingP}p vs ${b.electricityStandingP}p a day)`);
    if (r.gasUnitP !== undefined && b.gasUnitP !== undefined && ctx.usage.gasKwh > 0 && r.gasUnitP < b.gasUnitP)
      reasons.push(`a lower gas unit rate (${r.gasUnitP}p vs ${b.gasUnitP}p)`);
    if (r.electricityOffPeakP !== undefined) reasons.push(`a cheap overnight rate of ${r.electricityOffPeakP}p`);
    if (t.type === "fixed" && ctx.capRise && ctx.capRise.pct > 0 && ctx.capRise.from > ctx.today)
      reasons.push(`prices locked before the ${Math.round(ctx.capRise.pct)}% price cap rise on ${formatUkDate(ctx.capRise.from)}`);
    out.push(`You'd save about ${fmt(saving)} a year${reasons.length ? ` thanks to ${joinList(reasons)}` : ""}.`);
  } else if (saving < 0) {
    out.push(`This would cost about ${fmt(saving)} more a year than ${baseline.tariff.isPriceCap ? "the price cap" : "your current tariff"}.`);
  } else {
    out.push("This costs about the same as your current tariff.");
  }

  if (opt.cost.offPeakShare !== undefined && r.offPeakWindow) {
    out.push(
      `Assumes about ${Math.round(opt.cost.offPeakShare * 100)}% of your electricity${ctx.usage.evKwh > 0 ? " (including EV charging)" : ""} is used in the cheap ${r.offPeakWindow} window.`,
    );
  }
  if (t.type === "fixed" && t.termMonths) {
    out.push(`Prices are fixed for ${t.termMonths} months, so your rates won't rise if the price cap does.`);
  }
  if (t.exitFeePerFuelP) {
    out.push(`Leaving early costs £${Math.round(t.exitFeePerFuelP / 100)} per fuel. There are no exit fees in the last 49 days of the deal.`);
  }
  if (t.type === "variable" && !t.isPriceCap) {
    out.push("Variable price: it can go up or down, usually when the price cap changes.");
  }
  if (opt.cost.projectedDays > 0) {
    const firstProjected = firstProjectedDay(t, ctx.today);
    out.push(
      `Rates after ${firstProjected ? formatUkDate(addDays(firstProjected, -1)) : "the next price cap change"} aren't published yet, so part of this figure is our estimate.`,
    );
  }
  return out;
}

function firstProjectedDay(t: Tariff, today: string): string | undefined {
  const days = [...(t.electricity ?? []), ...(t.gas ?? [])]
    .filter((s) => s.projected && (s.to === null || s.to >= today))
    .map((s) => s.from)
    .sort();
  return days[0];
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function rankTariffs(input: {
  answers: Answers;
  usage: UsageEstimate;
  tariffs: Tariff[];
  baseline: Tariff;
  cap: PriceCapSchedule;
  today: string;
  days: number;
  capRise?: { from: string; pct: number };
}): { baseline: RankedTariff; options: RankedTariff[] } {
  const { answers: a, usage, today, days, cap } = input;
  const hasGas = usage.gasKwh > 0;

  const baselineTariff = projectWithPriceCap(input.baseline, cap);
  const baselineCost = costOverWindow(baselineTariff, usage, today, days);
  const baselineRates = ratesToday(baselineTariff, today);
  const baselineRanked: RankedTariff = {
    tariff: baselineTariff,
    cost: baselineCost,
    annualCostPounds: pounds(baselineCost.totalP),
    monthlyCostPounds: pounds(baselineCost.totalP / 12),
    annualSavingPounds: 0,
    monthlySavingPounds: 0,
    eligibility: "eligible",
    explanation: [],
    badges: baselineCost.projectedDays > 0 ? ["estimate"] : [],
    ratesToday: baselineRates,
  };

  const options: RankedTariff[] = [];
  for (const raw of input.tariffs) {
    const { eligibility, note } = eligibilityFor(raw, a, hasGas);
    if (eligibility === "not_eligible") continue;
    const tariff = projectWithPriceCap(raw, cap);
    const cost = costOverWindow(tariff, usage, today, days);
    const rt = ratesToday(tariff, today);
    const savingP = baselineCost.totalP - cost.totalP;
    const badges: RankedTariff["badges"] = [];
    if (tariff.type === "fixed") badges.push("fixed");
    if (tariff.green) badges.push("green");
    if (tariff.requires?.electricVehicle) badges.push("ev");
    if (tariff.requires?.smartMeter) badges.push("smart_meter");
    if (cost.projectedDays > 0) badges.push("estimate");
    options.push({
      tariff,
      cost,
      annualCostPounds: pounds(cost.totalP),
      monthlyCostPounds: pounds(cost.totalP / 12),
      annualSavingPounds: pounds(savingP),
      monthlySavingPounds: pounds(savingP / 12),
      eligibility,
      eligibilityNote: note,
      explanation: explain({ tariff, cost, ratesToday: rt }, { tariff: baselineTariff, cost: baselineCost, ratesToday: baselineRates }, { a, usage, today, capRise: input.capRise }),
      badges,
      ratesToday: rt,
    });
  }

  options.sort((x, y) => x.cost.totalP - y.cost.totalP);
  return { baseline: baselineRanked, options };
}

/** Pick the option that best fits the user's stated priority. */
export function pickRecommended(options: RankedTariff[], priority: Answers["priority"]): RankedTariff | undefined {
  const eligible = options.filter((o) => o.eligibility === "eligible" && !o.tariff.isPriceCap && o.annualSavingPounds > 0);
  if (!eligible.length) return undefined;
  if (priority === "fixed") return eligible.find((o) => o.tariff.type === "fixed") ?? eligible[0];
  if (priority === "green") return eligible.find((o) => o.tariff.green) ?? eligible[0];
  return eligible[0];
}
