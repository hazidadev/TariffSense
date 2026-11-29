/**
 * Pure functions that turn Octopus Energy public API responses into Tariffs.
 * API docs: https://developer.octopus.energy/rest/
 * Kept free of fetching/caching so they can be unit-tested with saved responses.
 */
import type { ElectricityRates, RegionId, Tariff } from "@/lib/engine/types";

export interface OctopusProductSummary {
  code: string;
  display_name: string;
  full_name: string;
  direction: "IMPORT" | "EXPORT";
  is_variable: boolean;
  is_green: boolean;
  is_prepay: boolean;
  is_business: boolean;
  is_restricted: boolean;
  term: number | null;
  available_from: string;
  available_to: string | null;
  brand: string;
}

interface OctopusRegisterTariff {
  code: string;
  standing_charge_exc_vat: number;
  standard_unit_rate_exc_vat?: number;
  day_unit_rate_exc_vat?: number;
  night_unit_rate_exc_vat?: number;
  exit_fees_inc_vat?: number;
}

type RegionMap = Record<string, Record<string, OctopusRegisterTariff>>;

export interface OctopusProductDetail extends OctopusProductSummary {
  is_tracker: boolean;
  tariffs_active_at: string;
  single_register_electricity_tariffs: RegionMap;
  dual_register_electricity_tariffs: RegionMap;
  single_register_gas_tariffs: RegionMap;
}

export interface OctopusUnitRate {
  value_exc_vat: number;
  valid_from: string;
  valid_to: string | null;
  payment_method: string | null;
}

/** Which Octopus products we compare, matched on their display name. */
export interface ProductRule {
  displayName: string;
  /** For electricity-only products, which product to take gas prices from. */
  gasFrom?: string;
  timeOfUse?: boolean;
  requires?: Tariff["requires"];
  payment: "direct_debit" | "prepayment";
}

export const OCTOPUS_RULES: ProductRule[] = [
  { displayName: "Flexible Octopus", payment: "direct_debit" },
  { displayName: "Octopus 12M Fixed", payment: "direct_debit" },
  { displayName: "Octopus 18M Fixed", payment: "direct_debit" },
  {
    displayName: "Octopus Go",
    gasFrom: "Flexible Octopus",
    timeOfUse: true,
    requires: { smartMeter: true, electricVehicle: true },
    payment: "direct_debit",
  },
  {
    displayName: "Octopus Go 12M Fixed",
    gasFrom: "Octopus 12M Fixed",
    timeOfUse: true,
    requires: { smartMeter: true, electricVehicle: true },
    payment: "direct_debit",
  },
  { displayName: "Flexible Octopus Smart Pay as You Go", requires: { smartMeter: true }, payment: "prepayment" },
  { displayName: "Octopus 12M Fixed Smart Pay as You Go", requires: { smartMeter: true }, payment: "prepayment" },
];

export const OCTOPUS_SEG_DISPLAY_NAME = "Octopus Outgoing Smart Export Guarantee";
export const OCTOPUS_SWITCH_URL = "https://octopus.energy/";

/** Latest available product for each display name we care about. */
export function selectProducts(products: OctopusProductSummary[], names: string[]): Map<string, OctopusProductSummary> {
  const out = new Map<string, OctopusProductSummary>();
  for (const p of products) {
    if (p.is_business || p.is_restricted || p.brand !== "OCTOPUS_ENERGY") continue;
    if (!names.includes(p.display_name)) continue;
    const existing = out.get(p.display_name);
    if (!existing || p.available_from > existing.available_from) out.set(p.display_name, p);
  }
  return out;
}

function pickPayment(region: Record<string, OctopusRegisterTariff> | undefined, payment: ProductRule["payment"]) {
  if (!region) return undefined;
  if (payment === "prepayment") return region.prepayment;
  return region.direct_debit_monthly ?? region.varying;
}

const LONDON_TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });

/**
 * Work out a time-of-use tariff's cheap window from a day of half-hourly unit rates.
 * Returns undefined if the rates don't show two distinct levels.
 */
export function timeOfUseFromRates(rates: OctopusUnitRate[]): { peakRateP: number; offPeakRateP: number; offPeakHours: number; offPeakWindow: string } | undefined {
  const bounded = rates.filter((r) => r.valid_to);
  if (bounded.length < 2) return undefined;
  const values = bounded.map((r) => r.value_exc_vat);
  const offPeak = Math.min(...values);
  const peak = Math.max(...values);
  if (peak === offPeak) return undefined;
  const cheap = bounded.find((r) => r.value_exc_vat === offPeak)!;
  const from = new Date(cheap.valid_from);
  const to = new Date(cheap.valid_to!);
  const hours = (to.getTime() - from.getTime()) / 3_600_000;
  if (hours <= 0 || hours > 12) return undefined;
  return {
    peakRateP: peak,
    offPeakRateP: offPeak,
    offPeakHours: hours,
    offPeakWindow: `${LONDON_TIME.format(from)}–${LONDON_TIME.format(to)}`,
  };
}

export function tariffsFromProduct(args: {
  product: OctopusProductDetail;
  rule: ProductRule;
  regionId: RegionId;
  today: string;
  gasProduct?: OctopusProductDetail;
  timeOfUse?: ReturnType<typeof timeOfUseFromRates>;
}): Tariff[] {
  const { product: p, rule, regionId, today } = args;
  const key = `_${regionId}`;
  const single = pickPayment(p.single_register_electricity_tariffs?.[key], rule.payment);
  const dual = pickPayment(p.dual_register_electricity_tariffs?.[key], rule.payment);
  const gasSource = args.gasProduct ?? p;
  const gas = pickPayment(gasSource.single_register_gas_tariffs?.[key], rule.payment);
  const isFixed = !p.is_variable;
  const combinedFixed = isFixed && (!args.gasProduct || !args.gasProduct.is_variable);
  const name = args.gasProduct ? `${p.display_name} (gas on ${args.gasProduct.display_name})` : p.display_name;

  const base: Omit<Tariff, "id" | "electricity" | "requires"> = {
    supplier: "Octopus Energy",
    name,
    type: combinedFixed ? "fixed" : "variable",
    termMonths: p.term ?? undefined,
    exitFeePerFuelP: single?.exit_fees_inc_vat || undefined,
    green: p.is_green,
    paymentMethod: rule.payment,
    followsPriceCap: !combinedFixed,
    gas: gas
      ? [{ from: today, to: null, rates: { standingChargeP: gas.standing_charge_exc_vat, unitRateP: gas.standard_unit_rate_exc_vat! } }]
      : undefined,
    source: "octopus",
    sourceUrl: `https://api.octopus.energy/v1/products/${p.code}/`,
    lastUpdated: p.tariffs_active_at,
    affiliate: { url: OCTOPUS_SWITCH_URL, commission: false },
  };

  const out: Tariff[] = [];

  if (single?.standard_unit_rate_exc_vat !== undefined) {
    let elec: ElectricityRates;
    if (rule.timeOfUse) {
      if (!args.timeOfUse) return out; // can't price it without the cheap rate
      elec = { standingChargeP: single.standing_charge_exc_vat, unit: { kind: "time_of_use", ...args.timeOfUse } };
    } else {
      elec = { standingChargeP: single.standing_charge_exc_vat, unit: { kind: "single", unitRateP: single.standard_unit_rate_exc_vat } };
    }
    out.push({
      ...base,
      id: `octopus-${p.code}-${regionId}`,
      requires: rule.requires,
      electricity: [{ from: today, to: null, rates: elec }],
    });
  }

  if (!rule.timeOfUse && dual?.day_unit_rate_exc_vat !== undefined && dual.night_unit_rate_exc_vat !== undefined) {
    out.push({
      ...base,
      id: `octopus-${p.code}-${regionId}-e7`,
      name: `${name} (Economy 7)`,
      exitFeePerFuelP: dual.exit_fees_inc_vat || base.exitFeePerFuelP,
      requires: { ...rule.requires, multiRateMeter: true },
      electricity: [
        {
          from: today,
          to: null,
          rates: {
            standingChargeP: dual.standing_charge_exc_vat,
            unit: {
              kind: "time_of_use",
              peakRateP: dual.day_unit_rate_exc_vat,
              offPeakRateP: dual.night_unit_rate_exc_vat,
              offPeakHours: 7,
              offPeakWindow: "7-hour overnight (times depend on your meter)",
            },
          },
        },
      ],
    });
  }

  return out;
}

export function segExportRate(product: OctopusProductDetail, regionId: RegionId): number | undefined {
  const r = product.single_register_electricity_tariffs?.[`_${regionId}`];
  const t = r?.direct_debit_monthly ?? r?.varying;
  return t?.standard_unit_rate_exc_vat;
}
