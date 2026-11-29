import { describe, expect, it } from "vitest";
import { priceCapByPayment, priceCapSchedule } from "@/lib/data/price-cap";
import {
  addDays,
  buildQuote,
  buildTips,
  costOverWindow,
  eligibilityFor,
  estimateUsage,
  homeScore,
  interpolateBand,
  offPeakShare,
  pickRecommended,
  priceCapTariff,
  projectWithPriceCap,
  sortTips,
  TDCV,
  tariffFromBill,
  vatRate,
  type Answers,
  type RegionId,
  type Tariff,
  type UsageEstimate,
} from "./index";

const TODAY = "2026-11-29";

const baseAnswers: Answers = {
  postcode: "SW1A 2AA",
  homeType: "semi",
  bedrooms: 3,
  occupants: 2,
  fuel: "dual",
  heating: "gas_boiler",
  meter: "smart",
  multiRate: "single",
  currentTariffType: "variable",
  payment: "direct_debit",
  usage: { mode: "unknown" },
  usagePattern: "evenings",
  ev: false,
  solar: false,
  battery: false,
  priority: "cheapest",
};

const usage = (over: Partial<UsageEstimate> = {}): UsageEstimate => ({
  electricityKwh: 2500,
  gasKwh: 9500,
  evKwh: 0,
  storageHeating: false,
  source: "typical",
  explanation: [],
  ...over,
});

function fixedTariff(over: Partial<Tariff> & { e: number; esc: number; g?: number; gsc?: number }): Tariff {
  const { e, esc, g, gsc, ...rest } = over;
  return {
    id: "fixed-test",
    supplier: "Test Energy",
    name: "Test 12M Fixed",
    type: "fixed",
    termMonths: 12,
    green: false,
    paymentMethod: "direct_debit",
    electricity: [{ from: TODAY, to: null, rates: { standingChargeP: esc, unit: { kind: "single", unitRateP: e } } }],
    gas: g !== undefined ? [{ from: TODAY, to: null, rates: { standingChargeP: gsc ?? 0, unitRateP: g } }] : undefined,
    source: "manual",
    lastUpdated: "2026-11-29T00:00:00Z",
    ...rest,
  };
}

describe("VAT schedule", () => {
  it("has no VAT on electricity from 1 Oct 2026 to 30 Jun 2027, 5% outside", () => {
    expect(vatRate("electricity", "2026-09-30")).toBe(0.05);
    expect(vatRate("electricity", "2026-10-01")).toBe(0);
    expect(vatRate("electricity", "2027-06-30")).toBe(0);
    expect(vatRate("electricity", "2027-07-01")).toBe(0.05);
  });
  it("always charges 5% on gas", () => {
    expect(vatRate("gas", "2026-12-01")).toBe(0.05);
    expect(vatRate("gas", "2027-08-01")).toBe(0.05);
  });
});

describe("price cap data", () => {
  it("reproduces Ofgem's headline £2,166/yr typical bill for Jan–Mar 2027 (GB average, Direct Debit, medium TDCV)", () => {
    const gb = priceCapSchedule("GB" as RegionId, "direct_debit");
    const t = priceCapTariff(gb, { multiRate: false });
    const perDay = costOverWindow(t, usage(), "2027-01-01", 1).totalP;
    // Exact per-day maths, annualised.
    const annual = (perDay * 365) / 100;
    expect(annual).toBeGreaterThan(2160);
    expect(annual).toBeLessThan(2172);
  });

  it("has rates for every region and payment method", () => {
    for (const id of ["A", "B", "C", "D", "E", "F", "G", "H", "J", "K", "L", "M", "N", "P"] as RegionId[]) {
      const all = priceCapByPayment(id);
      for (const s of Object.values(all)) {
        expect(s.periods.length).toBeGreaterThanOrEqual(1);
        for (const p of s.periods) {
          expect(p.electricitySingle.unitRateP).toBeGreaterThan(5);
          expect(p.gas.unitRateP).toBeGreaterThan(1);
        }
      }
    }
  });

  it("stores gas excluding VAT (London gas Oct–Dec 2026 published as 8.15p incl. VAT)", () => {
    const london = priceCapSchedule("C", "direct_debit");
    expect(london.periods[0].gas.unitRateP * 1.05).toBeCloseTo(8.15, 2);
  });
});

describe("usage estimation", () => {
  it("interpolates between Ofgem low/medium/high", () => {
    expect(interpolateBand(TDCV.gas, 0)).toBe(9500);
    expect(interpolateBand(TDCV.gas, -1)).toBe(6000);
    expect(interpolateBand(TDCV.gas, 1)).toBe(14000);
    expect(interpolateBand(TDCV.gas, 5)).toBe(14000);
    expect(interpolateBand(TDCV.gas, 0.5)).toBe(11750);
  });

  it("scores small flats low and big detached homes high", () => {
    expect(homeScore({ bedrooms: 1, occupants: 1, homeType: "flat", usagePattern: "evenings" }).score).toBe(-1);
    expect(homeScore({ bedrooms: 5, occupants: 5, homeType: "detached", usagePattern: "work_from_home" }).score).toBe(1);
    expect(homeScore({ bedrooms: 3, occupants: 2, homeType: "semi", usagePattern: "evenings" }).score).toBe(0);
  });

  const capNow = { electricity: { standingChargeP: 42.92, unitRateP: 26.6 }, gas: { standingChargeP: 30.2, unitRateP: 8.15 } };

  it("uses the user's own kWh first", () => {
    const u = estimateUsage({ ...baseAnswers, usage: { mode: "kwh", electricityKwh: 3100, gasKwh: 12000 } }, capNow);
    expect(u).toMatchObject({ electricityKwh: 3100, gasKwh: 12000, source: "user_kwh" });
  });

  it("gives medium TDCV for an average home", () => {
    const u = estimateUsage(baseAnswers, capNow);
    expect(u).toMatchObject({ electricityKwh: 2500, gasKwh: 9500, source: "typical" });
  });

  it("turns a monthly bill back into kWh at price cap rates", () => {
    // What a medium home pays per month at these rates:
    const annualP = 2500 * 26.6 + 365 * 42.92 + 9500 * 8.15 + 365 * 30.2;
    const monthly = Math.round(annualP / 12 / 100);
    const u = estimateUsage({ ...baseAnswers, usage: { mode: "bill", monthlyPounds: monthly } }, capNow);
    expect(u.source).toBe("bill");
    expect(Math.abs(u.electricityKwh - 2500)).toBeLessThan(60);
    expect(Math.abs(u.gasKwh - 9500)).toBeLessThan(200);
  });

  it("adds EV charging when usage is unknown", () => {
    const u = estimateUsage({ ...baseAnswers, ev: true, evMiles: "medium" }, capNow);
    expect(u.evKwh).toBe(Math.round(7500 / 3.5));
    expect(u.electricityKwh).toBe(2500 + u.evKwh);
  });

  it("adds heat pump electricity and removes most gas", () => {
    const u = estimateUsage({ ...baseAnswers, heating: "heat_pump" }, capNow);
    expect(u.electricityKwh).toBeGreaterThan(4500);
    expect(u.gasKwh).toBeLessThan(3000);
  });

  it("uses Ofgem's multi-rate figures for storage heater homes", () => {
    const u = estimateUsage({ ...baseAnswers, fuel: "electric_only", heating: "storage_heaters", multiRate: "multi" }, capNow);
    expect(u.electricityKwh).toBe(TDCV.electricityMulti.medium);
    expect(u.gasKwh).toBe(0);
    expect(u.storageHeating).toBe(true);
  });
});

describe("time-of-use split", () => {
  it("puts all EV charging in the cheap window", () => {
    const share = offPeakShare(usage({ electricityKwh: 4000, evKwh: 2000 }), 5);
    // 2000 EV + 2000 * 12.5% base = 2250 / 4000
    expect(share).toBeCloseTo(0.5625, 4);
  });
  it("uses Ofgem's 42% off-peak split for storage heaters on a 7-hour window", () => {
    expect(offPeakShare(usage({ storageHeating: true }), 7)).toBeCloseTo(0.42, 4);
  });
});

describe("cost calculation", () => {
  it("adds standing charges, unit costs and VAT day by day", () => {
    const t = fixedTariff({ e: 10, esc: 50 });
    const c = costOverWindow(t, usage({ electricityKwh: 3650, gasKwh: 0 }), "2027-07-01", 365);
    expect(c.totalP).toBe(Math.round((3650 * 10 + 365 * 50) * 1.05));
    expect(c.projectedDays).toBe(0);
  });

  it("switches VAT on electricity mid-window", () => {
    const t = fixedTariff({ e: 10, esc: 0 });
    // 1 day at 0% VAT (30 Jun 2027) + 1 day at 5% (1 Jul 2027), 10 kWh/day
    const c = costOverWindow(t, usage({ electricityKwh: 3650, gasKwh: 0 }), "2027-06-30", 2);
    expect(c.totalP).toBe(Math.round(100 + 105));
  });

  it("flags days beyond the last announced price cap as projected", () => {
    const t = priceCapTariff(priceCapSchedule("C", "direct_debit"), { multiRate: false });
    const c = costOverWindow(t, usage(), TODAY, 365);
    expect(c.projectedDays).toBe(365 - (addDaysDiff(TODAY, "2027-03-31") + 1));
  });

  it("scales variable tariffs with the price cap when new rates aren't published", () => {
    const cap = priceCapSchedule("C", "direct_debit");
    const variable: Tariff = { ...fixedTariff({ e: 20, esc: 40, g: 6, gsc: 25 }), id: "var", type: "variable", followsPriceCap: true };
    const projected = projectWithPriceCap(variable, cap);
    const janElec = projected.electricity!.find((s) => s.from === "2027-01-01")!;
    const ratio = cap.periods[1].electricitySingle.unitRateP / cap.periods[0].electricitySingle.unitRateP;
    expect(janElec.projected).toBe(true);
    expect(janElec.rates.unit.kind === "single" && janElec.rates.unit.unitRateP).toBeCloseTo(20 * ratio, 6);
    expect(projected.electricity![0].to).toBe("2026-12-31");
  });

  it("never projects fixed tariffs", () => {
    const cap = priceCapSchedule("C", "direct_debit");
    const t = fixedTariff({ e: 20, esc: 40 });
    expect(projectWithPriceCap(t, cap)).toBe(t);
  });
});

function addDaysDiff(a: string, b: string) {
  let n = 0;
  while (addDays(a, n) !== b) n++;
  return n;
}

describe("eligibility", () => {
  const ev: Tariff = { ...fixedTariff({ e: 30, esc: 40, g: 7, gsc: 28 }), requires: { electricVehicle: true, smartMeter: true } };
  it("hides EV tariffs from non-EV homes", () => {
    expect(eligibilityFor(ev, baseAnswers, true).eligibility).toBe("not_eligible");
  });
  it("marks smart-only tariffs for homes without a smart meter", () => {
    expect(eligibilityFor(ev, { ...baseAnswers, ev: true, meter: "standard" }, true).eligibility).toBe("needs_smart_meter");
  });
  it("hides electricity-only tariffs from dual fuel homes", () => {
    expect(eligibilityFor(fixedTariff({ e: 20, esc: 40 }), baseAnswers, true).eligibility).toBe("not_eligible");
  });
  it("hides credit tariffs from prepayment customers on a traditional meter", () => {
    const t = fixedTariff({ e: 20, esc: 40, g: 6, gsc: 25 });
    expect(eligibilityFor(t, { ...baseAnswers, payment: "prepayment", meter: "standard" }, true).eligibility).toBe("not_eligible");
  });
});

describe("buildQuote", () => {
  const region = { id: "C" as RegionId, name: "London" };
  const capByPayment = priceCapByPayment("C");
  const cap = capByPayment.direct_debit;
  const decCap = cap.periods[0];

  const cheapFixed = fixedTariff({
    id: "cheap-fixed",
    e: decCap.electricitySingle.unitRateP * 1.05,
    esc: decCap.electricitySingle.standingChargeP,
    g: decCap.gas.unitRateP * 1.05,
    gsc: decCap.gas.standingChargeP,
  });
  const expensiveFixed = fixedTariff({ id: "pricey", e: 60, esc: 80, g: 20, gsc: 50 });
  const greenFixed = { ...fixedTariff({ id: "green", e: 40, esc: 45, g: 12, gsc: 30 }), green: true };

  it("recommends a fixed deal that beats the cap once the January rise is included", () => {
    const q = buildQuote({ answers: baseAnswers, region, today: TODAY, capByPayment, tariffs: [cheapFixed, expensiveFixed], dataSources: [] });
    expect(q.recommendedId).toBe("cheap-fixed");
    expect(q.headline.hasSaving).toBe(true);
    expect(q.headline.annualSavingPounds).toBeGreaterThan(0);
    expect(q.options[0].tariff.id).toBe("cheap-fixed");
    expect(q.insights.some((i) => i.kind === "price_cap_change")).toBe(true);
    expect(q.options[0].explanation[0]).toMatch(/You'd save about £\d+/);
    expect(q.baseline.label).toMatch(/price cap/);
  });

  it("recommends nothing when every tariff is more expensive", () => {
    const q = buildQuote({ answers: baseAnswers, region, today: TODAY, capByPayment, tariffs: [expensiveFixed], dataSources: [] });
    expect(q.recommendedId).toBeUndefined();
    expect(q.headline.hasSaving).toBe(false);
    expect(q.insights.some((i) => i.kind === "no_saving")).toBe(true);
    expect(q.switching.some((s) => s.title === "Stay put for now")).toBe(true);
  });

  it("respects a green priority when a green tariff saves money", () => {
    const q = buildQuote({
      answers: { ...baseAnswers, priority: "green" },
      region,
      today: TODAY,
      capByPayment,
      tariffs: [cheapFixed, { ...greenFixed, electricity: cheapFixed.electricity, gas: [{ ...cheapFixed.gas![0], rates: { ...cheapFixed.gas![0].rates, unitRateP: cheapFixed.gas![0].rates.unitRateP + 0.1 } }] }],
      dataSources: [],
    });
    expect(q.recommendedId).toBe("green");
    expect(q.cheapestId).toBe("cheap-fixed");
  });

  it("compares against the user's own rates when given", () => {
    const answers: Answers = {
      ...baseAnswers,
      currentTariffType: "fixed",
      currentRates: { electricityUnitP: 35, electricityStandingP: 60, gasUnitP: 10, gasStandingP: 35 },
    };
    const q = buildQuote({ answers, region, today: TODAY, capByPayment, tariffs: [cheapFixed], dataSources: [] });
    expect(q.baseline.label).toBe("Your current tariff");
    // The price cap should then appear as an option too.
    expect(q.options.some((o) => o.tariff.isPriceCap)).toBe(true);
  });

  it("returns a sensible usage estimate and 12-month window", () => {
    const q = buildQuote({ answers: baseAnswers, region, today: TODAY, capByPayment, tariffs: [], dataSources: [] });
    expect(q.window).toEqual({ from: TODAY, to: "2027-11-28", days: 365 });
    expect(q.usage.electricityKwh).toBe(2500);
  });
});

describe("fixed deals ending", () => {
  const region = { id: "C" as RegionId, name: "London" };
  const capByPayment = priceCapByPayment("C");
  const answers: Answers = {
    ...baseAnswers,
    currentTariffType: "fixed",
    fixedEndMonth: "2027-01",
    currentRates: { electricityUnitP: 20, electricityStandingP: 40, gasUnitP: 6, gasStandingP: 28 },
  };

  it("rolls the user's fixed deal onto the price cap when it ends", () => {
    const q = buildQuote({ answers, region, today: TODAY, capByPayment, tariffs: [], dataSources: [] });
    const elec = q.baseline.tariff.electricity!;
    expect(elec[0].to).toBe("2027-01-31");
    expect(elec[1].from).toBe("2027-02-01");
    expect(q.insights.some((i) => i.title.startsWith("Your fixed deal ends in January 2027"))).toBe(true);
    // Rolling onto the cap must cost more than keeping cheap rates all year.
    const stay = buildQuote({ answers: { ...answers, fixedEndMonth: "2028-06" }, region, today: TODAY, capByPayment, tariffs: [], dataSources: [] });
    expect(q.baseline.annualCostPounds).toBeGreaterThan(stay.baseline.annualCostPounds);
  });
});

describe("Direct Debit saving isn't counted twice", () => {
  const region = { id: "C" as RegionId, name: "London" };
  const capByPayment = priceCapByPayment("C");
  const cheap = fixedTariff({ id: "dd", e: 10, esc: 10, g: 3, gsc: 10 });

  it("drops the Direct Debit tip when the recommended tariff already uses Direct Debit", () => {
    const answers = { ...baseAnswers, payment: "standard_credit" as const };
    const withSwitch = buildQuote({ answers, region, today: TODAY, capByPayment, tariffs: [cheap], dataSources: [] });
    expect(withSwitch.tips.some((t) => t.id === "direct-debit")).toBe(false);
    const noSwitch = buildQuote({ answers, region, today: TODAY, capByPayment, tariffs: [], dataSources: [] });
    expect(noSwitch.tips.find((t) => t.id === "direct-debit")?.annualSavingPounds).toBeGreaterThan(0);
  });
});

describe("tariffFromBill", () => {
  it("strips VAT from the rates printed on the bill", () => {
    const t = tariffFromBill(
      { ...baseAnswers, currentRates: { electricityUnitP: 26, electricityStandingP: 50, gasUnitP: 8.4, gasStandingP: 31.5 } },
      TODAY,
      true,
    )!;
    expect(t.gas![0].rates.unitRateP).toBeCloseTo(8, 6);
    expect(t.electricity![0].rates.unit.kind === "single" && t.electricity![0].rates.unit.unitRateP).toBe(26);
  });
  it("needs the gas rates for dual fuel homes", () => {
    expect(tariffFromBill({ ...baseAnswers, currentRates: { electricityUnitP: 26, electricityStandingP: 50 } }, TODAY, true)).toBeUndefined();
  });
});

describe("bonus tips", () => {
  const rates = { electricityUnitP: 26.6, electricityStandingP: 42.9, gasUnitP: 8.15, gasStandingP: 30.2 };

  it("suggests Direct Debit to people who pay on receipt", () => {
    const tips = buildTips({ answers: { ...baseAnswers, payment: "standard_credit" }, usage: usage(), rates, directDebitSavingPounds: 85 });
    expect(tips.find((t) => t.id === "direct-debit")?.annualSavingPounds).toBe(85);
  });

  it("only suggests boiler flow temperature to gas boiler homes", () => {
    expect(buildTips({ answers: baseAnswers, usage: usage(), rates }).some((t) => t.id === "flow-temperature")).toBe(true);
    const hp = buildTips({ answers: { ...baseAnswers, heating: "heat_pump" }, usage: usage({ gasKwh: 0 }), rates });
    expect(hp.some((t) => t.id === "flow-temperature")).toBe(false);
  });

  it("calculates the thermostat saving from the household's own gas use", () => {
    const t = buildTips({ answers: baseAnswers, usage: usage(), rates }).find((x) => x.id === "thermostat")!;
    expect(t.annualSavingPounds).toBe(Math.round((9500 * 0.75 * 8.15 * 0.1) / 100));
  });

  it("only shows benefit-related help when the user says they get benefits", () => {
    expect(buildTips({ answers: baseAnswers, usage: usage(), rates }).some((t) => t.id === "warm-home-discount")).toBe(false);
    expect(buildTips({ answers: { ...baseAnswers, benefits: "yes" }, usage: usage(), rates }).some((t) => t.id === "warm-home-discount")).toBe(true);
  });

  it("sorts by biggest saving, then easiest, with free support last", () => {
    const sorted = sortTips([
      { id: "a", title: "", description: "", annualSavingPounds: null, effort: "easy", category: "help" },
      { id: "b", title: "", description: "", annualSavingPounds: 20, effort: "bigger", category: "home" },
      { id: "c", title: "", description: "", annualSavingPounds: 20, effort: "easy", category: "habits" },
      { id: "d", title: "", description: "", annualSavingPounds: 90, effort: "medium", category: "heating" },
    ]);
    expect(sorted.map((t) => t.id)).toEqual(["d", "c", "b", "a"]);
  });
});

describe("pickRecommended", () => {
  it("ignores options that don't save money", () => {
    expect(pickRecommended([], "cheapest")).toBeUndefined();
  });
});
