import capJson from "@/data/ofgem/price-cap.json";
import { vatRate } from "@/lib/engine/constants";
import type { PaymentMethod, PriceCapSchedule, RegionId } from "@/lib/engine/types";

type Rate = { standingChargeP: number; unitRateP: number };
type CapFile = {
  source: string;
  retrievedAt: string;
  periods: { id: string; from: string; to: string; label: string }[];
  rates: Record<PaymentMethod, Record<"electricity_single" | "electricity_multi" | "gas", Record<string, Record<string, Rate>>>>;
};

const cap = capJson as unknown as CapFile;

/** Ofgem publishes prices incl. VAT; the engine works excl. VAT. */
function exVat(r: Rate, fuel: "electricity" | "gas", periodFrom: string): Rate {
  const v = 1 + vatRate(fuel, periodFrom);
  return { standingChargeP: r.standingChargeP / v, unitRateP: r.unitRateP / v };
}

export function priceCapSchedule(regionId: RegionId, paymentMethod: PaymentMethod): PriceCapSchedule {
  const r = cap.rates[paymentMethod];
  return {
    regionId,
    paymentMethod,
    source: cap.source,
    retrievedAt: cap.retrievedAt,
    periods: cap.periods.map((p) => ({
      id: p.id,
      from: p.from,
      to: p.to,
      electricitySingle: exVat(r.electricity_single[regionId][p.id], "electricity", p.from),
      electricityMulti: exVat(r.electricity_multi[regionId][p.id], "electricity", p.from),
      gas: exVat(r.gas[regionId][p.id], "gas", p.from),
    })),
  };
}

export function priceCapByPayment(regionId: RegionId): Record<PaymentMethod, PriceCapSchedule> {
  return {
    direct_debit: priceCapSchedule(regionId, "direct_debit"),
    standard_credit: priceCapSchedule(regionId, "standard_credit"),
    prepayment: priceCapSchedule(regionId, "prepayment"),
  };
}

export const priceCapMeta = { source: cap.source, retrievedAt: cap.retrievedAt, periods: cap.periods };
