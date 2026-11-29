import { vatRate } from "./constants";
import { addDays } from "./dates";
import type { ElectricityRates, GasRates, PriceCapSchedule, RateSegment, Tariff } from "./types";
import { offPeakShare, type UsageEstimate } from "./usage";

export interface CostBreakdown {
  /** Total cost over the window, pence, including VAT. */
  totalP: number;
  electricityP: number;
  gasP: number;
  standingChargesP: number;
  /** Days in the window priced with projected (not yet published) rates. */
  projectedDays: number;
  /** Share of electricity priced at the off-peak rate (time-of-use tariffs only). */
  offPeakShare?: number;
}

function segmentFor<T>(segments: RateSegment<T>[] | undefined, day: string): RateSegment<T> | undefined {
  if (!segments) return undefined;
  for (let i = segments.length - 1; i >= 0; i--) {
    const s = segments[i];
    if (day >= s.from && (s.to === null || day <= s.to)) return s;
  }
  // Before the first segment starts: use the first one (e.g. data dated "today" in another timezone).
  return segments[0] && day < segments[0].from ? segments[0] : undefined;
}

/** Turn an Ofgem price cap schedule into a pseudo-tariff (the "standard variable tariff"). */
export function priceCapTariff(cap: PriceCapSchedule, opts: { multiRate: boolean }): Tariff {
  const periods = [...cap.periods].sort((a, b) => a.from.localeCompare(b.from));
  const last = periods[periods.length - 1];
  const elec: RateSegment<ElectricityRates>[] = periods.map((p) => {
    const e = opts.multiRate ? p.electricityMulti : p.electricitySingle;
    return { from: p.from, to: p.to, rates: { standingChargeP: e.standingChargeP, unit: { kind: "single", unitRateP: e.unitRateP } } };
  });
  const gas: RateSegment<GasRates>[] = periods.map((p) => ({
    from: p.from,
    to: p.to,
    rates: { standingChargeP: p.gas.standingChargeP, unitRateP: p.gas.unitRateP },
  }));
  // Beyond Ofgem's last announced quarter we carry the latest cap forward, flagged as projected.
  elec.push({ ...elec[elec.length - 1], from: addDays(last.to, 1), to: null, projected: true });
  gas.push({ ...gas[gas.length - 1], from: addDays(last.to, 1), to: null, projected: true });

  return {
    id: `price-cap-${cap.regionId}-${cap.paymentMethod}${opts.multiRate ? "-multi" : ""}`,
    supplier: "Any supplier",
    name: "Standard variable tariff (Ofgem price cap)",
    type: "variable",
    green: false,
    paymentMethod: cap.paymentMethod,
    electricity: elec,
    gas,
    source: "ofgem_price_cap",
    sourceUrl: cap.source,
    lastUpdated: cap.retrievedAt,
    isPriceCap: true,
    notes: ["This is the most a supplier can charge on a standard variable tariff in your area. Rates change every 3 months."],
  };
}

/**
 * For variable tariffs, extend published rates into later price cap quarters by
 * scaling them by the change in the cap (unit rate and standing charge separately).
 */
export function projectWithPriceCap(tariff: Tariff, cap: PriceCapSchedule): Tariff {
  if (tariff.type === "fixed" || !tariff.followsPriceCap || tariff.isPriceCap) return tariff;
  const periods = [...cap.periods].sort((a, b) => a.from.localeCompare(b.from));
  const lastCapEnd = periods[periods.length - 1].to;

  function project<T>(
    segments: RateSegment<T>[] | undefined,
    capOf: (p: (typeof periods)[number]) => { standingChargeP: number; unitRateP: number },
    scale: (rates: T, scRatio: number, unitRatio: number) => T,
  ): RateSegment<T>[] | undefined {
    if (!segments?.length) return segments;
    const out = segments.map((s) => ({ ...s }));
    const lastSeg = out[out.length - 1];
    if (lastSeg.to !== null) return out;
    const ref = [...periods].reverse().find((p) => p.from <= lastSeg.from) ?? periods[0];
    const later = periods.filter((p) => p.from > lastSeg.from);
    let prev = lastSeg;
    for (const p of later) {
      prev.to = addDays(p.from, -1);
      const r = capOf(ref);
      const n = capOf(p);
      const seg: RateSegment<T> = {
        from: p.from,
        to: null,
        rates: scale(lastSeg.rates, n.standingChargeP / r.standingChargeP, n.unitRateP / r.unitRateP),
        projected: true,
      };
      out.push(seg);
      prev = seg;
    }
    // After the last announced quarter: flag as projected (rates carried forward).
    if (!prev.projected && prev.from <= lastCapEnd) {
      prev.to = lastCapEnd;
      out.push({ ...prev, from: addDays(lastCapEnd, 1), to: null, projected: true });
    }
    return out;
  }

  const multi = tariff.electricity?.some((s) => s.rates.unit.kind === "time_of_use") ?? false;
  return {
    ...tariff,
    electricity: project(
      tariff.electricity,
      (p) => (multi ? p.electricityMulti : p.electricitySingle),
      (rates, sc, unit) => ({
        standingChargeP: rates.standingChargeP * sc,
        unit:
          rates.unit.kind === "single"
            ? { kind: "single", unitRateP: rates.unit.unitRateP * unit }
            : { ...rates.unit, peakRateP: rates.unit.peakRateP * unit, offPeakRateP: rates.unit.offPeakRateP * unit },
      }),
    ),
    gas: project(
      tariff.gas,
      (p) => p.gas,
      (rates, sc, unit) => ({ standingChargeP: rates.standingChargeP * sc, unitRateP: rates.unitRateP * unit }),
    ),
  };
}

/** Cost of a tariff for a household over `days` days from `start`, including VAT. */
export function costOverWindow(tariff: Tariff, usage: UsageEstimate, start: string, days: number): CostBreakdown {
  const dailyElec = usage.electricityKwh / 365;
  const dailyGas = usage.gasKwh / 365;
  let electricityP = 0;
  let gasP = 0;
  let standingChargesP = 0;
  let projectedDays = 0;
  let share: number | undefined;

  for (let i = 0; i < days; i++) {
    const day = addDays(start, i);
    let projectedToday = false;

    if (usage.electricityKwh > 0 && tariff.electricity) {
      const seg = segmentFor(tariff.electricity, day);
      if (!seg) throw new Error(`No electricity rates for ${tariff.id} on ${day}`);
      const vat = 1 + vatRate("electricity", day);
      const r = seg.rates;
      let unitCost: number;
      if (r.unit.kind === "single") {
        unitCost = dailyElec * r.unit.unitRateP;
      } else {
        share = offPeakShare(usage, r.unit.offPeakHours);
        unitCost = dailyElec * (share * r.unit.offPeakRateP + (1 - share) * r.unit.peakRateP);
      }
      electricityP += (unitCost + r.standingChargeP) * vat;
      standingChargesP += r.standingChargeP * vat;
      projectedToday ||= !!seg.projected;
    }

    if (usage.gasKwh > 0 && tariff.gas) {
      const seg = segmentFor(tariff.gas, day);
      if (!seg) throw new Error(`No gas rates for ${tariff.id} on ${day}`);
      const vat = 1 + vatRate("gas", day);
      gasP += (dailyGas * seg.rates.unitRateP + seg.rates.standingChargeP) * vat;
      standingChargesP += seg.rates.standingChargeP * vat;
      projectedToday ||= !!seg.projected;
    }

    if (projectedToday) projectedDays++;
  }

  return {
    totalP: Math.round(electricityP + gasP),
    electricityP: Math.round(electricityP),
    gasP: Math.round(gasP),
    standingChargesP: Math.round(standingChargesP),
    projectedDays,
    offPeakShare: share,
  };
}
