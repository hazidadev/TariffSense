import { z } from "zod";
import { REGION_IDS } from "./types";

/** The questionnaire answers. Shared by the UI, the API route and the engine. */
export const answersSchema = z.object({
  postcode: z
    .string()
    .trim()
    .min(2)
    .max(10)
    .regex(/^[A-Za-z0-9 ]+$/, "Postcode can only contain letters, numbers and spaces"),
  /** Resolved from the postcode on the server, or picked by the user if lookup fails. */
  regionId: z.enum(REGION_IDS).optional(),
  homeType: z.enum(["flat", "terraced", "semi", "detached", "bungalow"]),
  bedrooms: z.number().int().min(1).max(5),
  occupants: z.number().int().min(1).max(6),
  fuel: z.enum(["dual", "electric_only", "other"]),
  heating: z.enum(["gas_boiler", "heat_pump", "storage_heaters", "other_electric", "other"]),
  meter: z.enum(["smart", "standard", "unknown"]),
  multiRate: z.enum(["single", "multi", "unknown"]),
  currentSupplier: z.string().trim().max(60).optional(),
  currentTariffType: z.enum(["variable", "fixed", "unknown"]),
  /** "YYYY-MM" the fixed deal ends. */
  fixedEndMonth: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  /** Rates printed on the bill, INCLUDING VAT, as the user sees them. */
  currentRates: z
    .object({
      electricityUnitP: z.number().positive().max(200).optional(),
      electricityStandingP: z.number().min(0).max(300).optional(),
      gasUnitP: z.number().positive().max(100).optional(),
      gasStandingP: z.number().min(0).max(300).optional(),
    })
    .optional(),
  payment: z.enum(["direct_debit", "standard_credit", "prepayment"]),
  usage: z.discriminatedUnion("mode", [
    z.object({
      mode: z.literal("kwh"),
      electricityKwh: z.number().min(100).max(50000),
      gasKwh: z.number().min(0).max(100000).optional(),
    }),
    z.object({ mode: z.literal("bill"), monthlyPounds: z.number().min(10).max(2000) }),
    z.object({ mode: z.literal("unknown") }),
  ]),
  usagePattern: z.enum(["daytime_home", "evenings", "work_from_home"]),
  ev: z.boolean(),
  evMiles: z.enum(["low", "medium", "high"]).optional(),
  solar: z.boolean(),
  battery: z.boolean(),
  priority: z.enum(["cheapest", "fixed", "green"]),
  /** Optional, used only to show grants the household may qualify for. Never stored. */
  benefits: z.enum(["yes", "no", "prefer_not"]).optional(),
});

export type Answers = z.infer<typeof answersSchema>;

export const HAS_GAS = (a: Pick<Answers, "fuel">) => a.fuel === "dual";
