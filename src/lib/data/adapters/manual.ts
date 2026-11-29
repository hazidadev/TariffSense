import { z } from "zod";
import manualJson from "@/data/manual-tariffs.json";
import { vatRate } from "@/lib/engine/constants";
import { REGION_IDS, type ElectricityRates, type Tariff } from "@/lib/engine/types";
import type { AdapterContext, TariffAdapter } from "./types";

const singleRate = z.object({ standingChargeP: z.number().min(0), unitRateP: z.number().positive() });
const touRate = z.object({
  standingChargeP: z.number().min(0),
  peakRateP: z.number().positive(),
  offPeakRateP: z.number().positive(),
  offPeakHours: z.number().positive().max(12),
  offPeakWindow: z.string().optional(),
});

/**
 * Format for hand-entered tariffs. Prices are pence INCLUDING VAT, as published.
 * `sourceUrl` is required: every manual price must be traceable to the supplier.
 */
export const manualTariffSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  supplier: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["variable", "fixed", "tracker"]),
  termMonths: z.number().int().positive().optional(),
  exitFeePerFuelPounds: z.number().min(0).optional(),
  green: z.boolean(),
  paymentMethod: z.enum(["direct_debit", "standard_credit", "prepayment"]),
  requires: z.object({ smartMeter: z.boolean().optional(), electricVehicle: z.boolean().optional(), multiRateMeter: z.boolean().optional() }).optional(),
  /** Date the prices apply from, "YYYY-MM-DD" (used to remove VAT correctly). */
  pricesFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  regions: z.partialRecord(z.enum(REGION_IDS), z.object({ electricity: z.union([singleRate, touRate]), gas: singleRate.optional() })),
  sourceUrl: z.url(),
  lastUpdated: z.string(),
  affiliate: z.object({ url: z.url(), commission: z.boolean() }).optional(),
  notes: z.array(z.string()).optional(),
});
export type ManualTariff = z.infer<typeof manualTariffSchema>;

export function manualToTariffs(entries: ManualTariff[], ctx: AdapterContext): Tariff[] {
  const out: Tariff[] = [];
  for (const m of entries) {
    const r = m.regions[ctx.regionId];
    if (!r) continue;
    const ev = 1 + vatRate("electricity", m.pricesFrom);
    const gv = 1 + vatRate("gas", m.pricesFrom);
    const e = r.electricity;
    const elec: ElectricityRates =
      "unitRateP" in e
        ? { standingChargeP: e.standingChargeP / ev, unit: { kind: "single", unitRateP: e.unitRateP / ev } }
        : {
            standingChargeP: e.standingChargeP / ev,
            unit: { kind: "time_of_use", peakRateP: e.peakRateP / ev, offPeakRateP: e.offPeakRateP / ev, offPeakHours: e.offPeakHours, offPeakWindow: e.offPeakWindow },
          };
    const from = ctx.today > m.pricesFrom ? ctx.today : m.pricesFrom;
    out.push({
      id: `manual-${m.id}-${ctx.regionId}`,
      supplier: m.supplier,
      name: m.name,
      type: m.type,
      termMonths: m.termMonths,
      exitFeePerFuelP: m.exitFeePerFuelPounds !== undefined ? m.exitFeePerFuelPounds * 100 : undefined,
      green: m.green,
      paymentMethod: m.paymentMethod,
      requires: m.requires,
      followsPriceCap: m.type === "variable",
      electricity: [{ from, to: null, rates: elec }],
      gas: r.gas ? [{ from, to: null, rates: { standingChargeP: r.gas.standingChargeP / gv, unitRateP: r.gas.unitRateP / gv } }] : undefined,
      source: "manual",
      sourceUrl: m.sourceUrl,
      lastUpdated: m.lastUpdated,
      affiliate: m.affiliate,
      notes: m.notes,
    });
  }
  return out;
}

export function loadManualTariffs(raw: unknown = manualJson): ManualTariff[] {
  const parsed = z.object({ tariffs: z.array(manualTariffSchema) }).parse(raw);
  return parsed.tariffs;
}

export const manualAdapter: TariffAdapter = {
  id: "manual",
  name: "Manually added tariffs",
  enabled: () => true,
  async getTariffs(ctx) {
    return manualToTariffs(loadManualTariffs(), ctx);
  },
};
