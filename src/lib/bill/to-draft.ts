import type { Answers } from "@/lib/engine/answers";

type BillExtraction = import("./schema").BillExtraction;

/** Answers we can fill from a bill. The user confirms them in the questionnaire. */
export type BillPatch = Partial<
  Pick<
    Answers,
    "postcode" | "fuel" | "meter" | "multiRate" | "payment" | "currentSupplier" | "currentTariffType" | "fixedEndMonth" | "currentRates" | "usage"
  >
>;

const inRange = (n: number | null | undefined, min: number, max: number) =>
  typeof n === "number" && Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 100) / 100 : undefined;

/** Turn what was read from a bill into questionnaire answers, dropping anything implausible. */
export function billToPatch(b: BillExtraction): { patch: BillPatch; found: string[] } {
  const patch: BillPatch = {};
  const found: string[] = [];
  if (!b.isEnergyBill) return { patch, found };

  const e = b.electricity;
  const g = b.gas;
  const hasGas = !!g && (g.annualKwh !== null || g.unitRateP !== null || g.standingChargeP !== null);
  if (hasGas) patch.fuel = "dual";

  if (b.supplier?.trim()) {
    patch.currentSupplier = b.supplier.trim().slice(0, 60);
    found.push(`Supplier: ${patch.currentSupplier}${b.tariffName ? ` (${b.tariffName.trim()})` : ""}`);
  }
  if (b.tariffType) {
    patch.currentTariffType = b.tariffType;
    found.push(b.tariffType === "fixed" ? "You're on a fixed tariff" : "You're on a variable tariff");
  }
  const end = b.fixedEndDate?.match(/^(\d{4})-(\d{2})/);
  if (b.tariffType === "fixed" && end) {
    patch.fixedEndMonth = `${end[1]}-${end[2]}`;
    found.push(`Fixed deal ends: ${patch.fixedEndMonth}`);
  }
  if (b.paymentMethod) {
    patch.payment = b.paymentMethod;
    found.push(
      { direct_debit: "Pays by Direct Debit", standard_credit: "Pays on receipt of bill", prepayment: "Prepayment meter" }[b.paymentMethod],
    );
  }
  if (b.smartMeter !== null) patch.meter = b.smartMeter ? "smart" : "standard";

  const isMulti = !!e && e.nightRateP !== null && (e.dayRateP !== null || e.unitRateP !== null);
  if (e) patch.multiRate = isMulti ? "multi" : e.unitRateP !== null ? "single" : undefined;
  if (patch.multiRate === undefined) delete patch.multiRate;
  if (isMulti) found.push("Economy 7 or similar day/night meter");

  const pc = b.postcode?.toUpperCase().replace(/[^A-Z0-9 ]/g, "").trim();
  if (pc && /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/.test(pc)) patch.postcode = pc;

  const elecKwh = inRange(e?.annualKwh, 100, 50000);
  const gasKwh = inRange(g?.annualKwh, 0, 100000);
  if (elecKwh) {
    patch.usage = { mode: "kwh", electricityKwh: Math.round(elecKwh), gasKwh: hasGas && gasKwh ? Math.round(gasKwh) : undefined };
    found.push(
      `Yearly use: ${Math.round(elecKwh).toLocaleString("en-GB")} kWh electricity${hasGas && gasKwh ? `, ${Math.round(gasKwh).toLocaleString("en-GB")} kWh gas` : ""}`,
    );
  }

  // The engine prices a user's own rates as single-rate, so only copy single-rate electricity.
  const rates: NonNullable<Answers["currentRates"]> = {};
  if (!isMulti) {
    const u = inRange(e?.unitRateP, 1, 200);
    const s = inRange(e?.standingChargeP, 0, 300);
    if (u !== undefined) rates.electricityUnitP = u;
    if (s !== undefined) rates.electricityStandingP = s;
  }
  const gu = inRange(g?.unitRateP, 1, 100);
  const gs = inRange(g?.standingChargeP, 0, 300);
  if (gu !== undefined) rates.gasUnitP = gu;
  if (gs !== undefined) rates.gasStandingP = gs;
  if (Object.keys(rates).length) {
    patch.currentRates = rates;
    found.push("Your unit rates and standing charges");
  }

  return { patch, found };
}
