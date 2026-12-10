import { describe, expect, it } from "vitest";
import { answersSchema } from "@/lib/engine/answers";
import type { BillExtraction } from "./schema";
import { billToPatch } from "./to-draft";

const bill: BillExtraction = {
  isEnergyBill: true,
  supplier: "British Gas",
  tariffName: "Fixed Price March 2027",
  tariffType: "fixed",
  fixedEndDate: "2027-03-31",
  paymentMethod: "direct_debit",
  smartMeter: true,
  postcode: "sw1a 2aa",
  electricity: { annualKwh: 2843.4, unitRateP: 24.5, dayRateP: null, nightRateP: null, standingChargeP: 52.1 },
  gas: { annualKwh: 10234, unitRateP: 6.2, standingChargeP: 31.4 },
  notes: null,
};

describe("billToPatch", () => {
  it("fills the questionnaire from a dual fuel fixed bill", () => {
    const { patch, found } = billToPatch(bill);
    expect(patch).toMatchObject({
      fuel: "dual",
      currentSupplier: "British Gas",
      currentTariffType: "fixed",
      fixedEndMonth: "2027-03",
      payment: "direct_debit",
      meter: "smart",
      multiRate: "single",
      postcode: "SW1A 2AA",
      usage: { mode: "kwh", electricityKwh: 2843, gasKwh: 10234 },
      currentRates: { electricityUnitP: 24.5, electricityStandingP: 52.1, gasUnitP: 6.2, gasStandingP: 31.4 },
    });
    expect(found.length).toBeGreaterThan(4);
  });

  it("produces answers that pass validation once the rest is filled in", () => {
    const { patch } = billToPatch(bill);
    const parsed = answersSchema.safeParse({
      homeType: "semi", bedrooms: 3, occupants: 2, heating: "gas_boiler", usagePattern: "evenings",
      ev: false, solar: false, battery: false, priority: "cheapest",
      ...patch,
    });
    expect(parsed.success).toBe(true);
  });

  it("marks Economy 7 bills as multi-rate and doesn't copy day/night rates as a single rate", () => {
    const { patch } = billToPatch({ ...bill, gas: null, electricity: { annualKwh: 4100, unitRateP: null, dayRateP: 33, nightRateP: 14, standingChargeP: 50 } });
    expect(patch.multiRate).toBe("multi");
    expect(patch.currentRates?.electricityUnitP).toBeUndefined();
    expect(patch.fuel).toBeUndefined();
  });

  it("drops implausible numbers instead of passing them on", () => {
    const { patch } = billToPatch({ ...bill, electricity: { ...bill.electricity!, annualKwh: 12, unitRateP: 2450 } });
    expect(patch.usage).toBeUndefined();
    expect(patch.currentRates?.electricityUnitP).toBeUndefined();
  });

  it("returns nothing for something that isn't an energy bill", () => {
    expect(billToPatch({ ...bill, isEnergyBill: false })).toEqual({ patch: {}, found: [] });
  });
});
