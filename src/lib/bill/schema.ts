import { z } from "zod/v4";

/**
 * What we read from an energy bill. Every field is nullable: bills differ a lot,
 * and "not on the bill" must never be guessed. Personal details (name, account
 * number, full address) are deliberately not part of the schema.
 */
export const billExtractionSchema = z.object({
  isEnergyBill: z.boolean().describe("True only if this is a UK household gas and/or electricity bill or statement."),
  supplier: z.string().nullable().describe("Energy supplier name, e.g. 'British Gas'."),
  tariffName: z.string().nullable(),
  tariffType: z.enum(["fixed", "variable"]).nullable(),
  fixedEndDate: z.string().nullable().describe("End date of a fixed tariff as YYYY-MM-DD, if shown."),
  paymentMethod: z.enum(["direct_debit", "standard_credit", "prepayment"]).nullable(),
  smartMeter: z.boolean().nullable().describe("True if the bill says the readings came from a smart meter."),
  postcode: z.string().nullable().describe("Supply address postcode only."),
  electricity: z
    .object({
      annualKwh: z.number().nullable().describe("Estimated annual consumption (kWh a year) as printed on the bill."),
      unitRateP: z.number().nullable().describe("Single unit rate in pence per kWh, including VAT."),
      dayRateP: z.number().nullable().describe("Day/peak rate in pence per kWh incl. VAT, for Economy 7 or other multi-rate tariffs."),
      nightRateP: z.number().nullable().describe("Night/off-peak rate in pence per kWh incl. VAT."),
      standingChargeP: z.number().nullable().describe("Standing charge in pence per day, including VAT."),
    })
    .nullable(),
  gas: z
    .object({
      annualKwh: z.number().nullable().describe("Estimated annual consumption in kWh (not m3 or units)."),
      unitRateP: z.number().nullable().describe("Unit rate in pence per kWh, including VAT."),
      standingChargeP: z.number().nullable().describe("Standing charge in pence per day, including VAT."),
    })
    .nullable(),
  notes: z.string().nullable().describe("Anything the user should double-check, in one short plain-English sentence."),
});

export type BillExtraction = z.infer<typeof billExtractionSchema>;
