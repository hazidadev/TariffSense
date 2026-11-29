/**
 * Published reference values and clearly-labelled modelling assumptions.
 *
 * Anything marked SOURCE comes from an official publication. Anything marked
 * ASSUMPTION is our own estimate. Those are shown to users on the
 * "How we calculate" page and can be tuned here in one place.
 */

/**
 * SOURCE: Ofgem, "Review of typical domestic consumption values: decision" (May 2026),
 * in effect from 1 July 2026.
 * https://www.ofgem.gov.uk/sites/default/files/2026-05/Review%20of%20typical%20domestic%20consumption%20values%20decision.pdf
 */
export const TDCV = {
  /** Profile Class 1: standard single-rate electricity meters, kWh/year. */
  electricitySingle: { low: 1600, medium: 2500, high: 3800 },
  /** Profile Class 2: multi-rate electricity meters (e.g. Economy 7), kWh/year. */
  electricityMulti: { low: 1900, medium: 3400, high: 6100 },
  /** Gas, kWh/year. */
  gas: { low: 6000, medium: 9500, high: 14000 },
  /** Economy 7 consumption split used by Ofgem. */
  e7Split: { peak: 0.58, offPeak: 0.42 },
  sourceUrl:
    "https://www.ofgem.gov.uk/sites/default/files/2026-05/Review%20of%20typical%20domestic%20consumption%20values%20decision.pdf",
} as const;

/**
 * SOURCE: Ofgem price cap page: "There is no VAT on electricity from 1 October
 * 2026 to 30 June 2027". Domestic energy otherwise carries the 5% reduced rate.
 */
export const VAT_RULES: { fuel: "electricity" | "gas"; from: string; to: string | null; rate: number }[] = [
  { fuel: "electricity", from: "2026-10-01", to: "2027-06-30", rate: 0 },
];
export const DEFAULT_DOMESTIC_VAT = 0.05;

export function vatRate(fuel: "electricity" | "gas", isoDate: string): number {
  for (const r of VAT_RULES) {
    if (r.fuel === fuel && isoDate >= r.from && (r.to === null || isoDate <= r.to)) return r.rate;
  }
  return DEFAULT_DOMESTIC_VAT;
}

/** ASSUMPTIONS used when estimating usage and time-of-use splits. */
export const ASSUMPTIONS = {
  /** EV efficiency in miles per kWh, a typical figure for modern EVs. */
  evMilesPerKwh: 3.5,
  /** Annual miles for each answer band. */
  evMilesByBand: { low: 4000, medium: 7500, high: 12000 },
  /**
   * Share of ordinary (non-EV, non-storage-heater) household electricity used
   * per off-peak hour overnight. A flat day would be 1/24 ≈ 4.2% per hour;
   * overnight demand is lower, so we use 2.5% per hour.
   */
  baseOffPeakSharePerHour: 0.025,
  /** Gas boiler efficiency and heat pump SCOP, for heat-pump electricity estimates. */
  boilerEfficiency: 0.85,
  heatPumpScop: 3.0,
  /** Share of a gas-heated home's gas used for space heating (the rest is hot water/cooking). */
  spaceHeatingShareOfGas: 0.75,
  /** Comparison window: the next 12 months. */
  horizonDays: 365,
} as const;

/** Bonus-tip saving assumptions (fractions of the relevant energy use). All ASSUMPTIONS. */
export const TIP_ASSUMPTIONS = {
  thermostatDownOneDegreeHeatingSaving: 0.1,
  boilerFlowTempGasSaving: 0.06,
  draughtProofingHeatingSaving: 0.05,
  /** Share of electricity on single-rate homes that could realistically be shifted to off-peak. */
  shiftableElectricityShare: 0.1,
  standbyElectricitySaving: 0.03,
  /** Share of electricity used for space heating in electrically heated homes. */
  electricHeatingShareOfElectricity: 0.5,
  /** SOURCE: gov.uk/the-warm-home-discount-scheme ("a one-off £150 discount"), checked Nov 2026. */
  warmHomeDiscountPounds: 150,
} as const;
