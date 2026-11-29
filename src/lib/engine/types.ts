/**
 * Core domain types for the savings engine.
 *
 * Conventions used everywhere in the engine:
 *  - Money is in PENCE unless a field name ends in `Pounds`.
 *  - Unit rates are pence per kWh; standing charges are pence per day.
 *  - Tariff rates are stored EXCLUDING VAT. The engine applies VAT per day
 *    using the VAT schedule in constants.ts, because the VAT rate on
 *    electricity changes during the comparison window.
 *  - Dates are ISO calendar dates "YYYY-MM-DD" (UK local date, no time).
 */

export const REGION_IDS = ["A", "B", "C", "D", "E", "F", "G", "H", "J", "K", "L", "M", "N", "P"] as const;
export type RegionId = (typeof REGION_IDS)[number];

export type PaymentMethod = "direct_debit" | "standard_credit" | "prepayment";
export type Fuel = "electricity" | "gas";

export type ElectricityUnitRates =
  | { kind: "single"; unitRateP: number }
  /** Time-of-use: a cheap window of `offPeakHours` per day (e.g. Economy 7, Octopus Go). */
  | { kind: "time_of_use"; peakRateP: number; offPeakRateP: number; offPeakHours: number; offPeakWindow?: string };

export interface ElectricityRates {
  standingChargeP: number;
  unit: ElectricityUnitRates;
}

export interface GasRates {
  standingChargeP: number;
  unitRateP: number;
}

/** A run of days over which a tariff's rates are constant. `to` is inclusive; null = open-ended. */
export interface RateSegment<T> {
  from: string;
  to: string | null;
  rates: T;
  /** True when these rates are our projection, not published prices. */
  projected?: boolean;
}

export type TariffType = "variable" | "fixed" | "tracker";

export type DataSourceId = "ofgem_price_cap" | "octopus" | "manual" | "affiliate" | "user";

export interface Tariff {
  id: string;
  supplier: string;
  name: string;
  type: TariffType;
  /** Fixed tariffs only. */
  termMonths?: number;
  /** Exit fee per fuel, pence. */
  exitFeePerFuelP?: number;
  green: boolean;
  /** Payment method these prices apply to. */
  paymentMethod: PaymentMethod;
  /** Requirements a household must meet to get this tariff. */
  requires?: {
    smartMeter?: boolean;
    electricVehicle?: boolean;
    multiRateMeter?: boolean;
  };
  electricity?: RateSegment<ElectricityRates>[];
  gas?: RateSegment<GasRates>[];
  /**
   * For variable tariffs: when published rates run out, assume they move in
   * line with the Ofgem price cap. Ignored for fixed tariffs.
   */
  followsPriceCap?: boolean;
  source: DataSourceId;
  sourceUrl?: string;
  /** ISO timestamp the prices were fetched/last edited. */
  lastUpdated: string;
  /** "Switch now" link. `commission` must be true if we may earn money from it. */
  affiliate?: { url: string; commission: boolean };
  /** Extra plain-English notes shown with the tariff. */
  notes?: string[];
  /** True for the Ofgem price cap baseline pseudo-tariff. */
  isPriceCap?: boolean;
}

/** The Ofgem cap for one region + payment method, by quarter. */
export interface PriceCapSchedule {
  regionId: RegionId;
  paymentMethod: PaymentMethod;
  periods: {
    id: string;
    from: string;
    to: string;
    electricitySingle: { standingChargeP: number; unitRateP: number };
    electricityMulti: { standingChargeP: number; unitRateP: number };
    gas: { standingChargeP: number; unitRateP: number };
  }[];
  source: string;
  retrievedAt: string;
}
