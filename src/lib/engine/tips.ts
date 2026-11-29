import type { Answers } from "./answers";
import { ASSUMPTIONS, TIP_ASSUMPTIONS } from "./constants";
import type { RankedTariff } from "./compare";
import type { UsageEstimate } from "./usage";

export type Effort = "easy" | "medium" | "bigger";

export interface Tip {
  id: string;
  title: string;
  description: string;
  /** Estimated £ per year. null = no direct cash saving (free support, avoids overpaying, etc.). */
  annualSavingPounds: number | null;
  effort: Effort;
  category: "tariff" | "heating" | "habits" | "home" | "help";
  link?: { label: string; url: string };
}

export interface TipContext {
  answers: Answers;
  usage: UsageEstimate;
  /** Rates (incl. VAT) the user would be paying: their recommended tariff, or baseline if none. */
  rates: RankedTariff["ratesToday"];
  /** £/yr saved by paying the price cap by Direct Debit instead of on receipt. */
  directDebitSavingPounds?: number;
  /** Extra £/yr available from tariffs that need a smart meter, beyond the best one available now. */
  smartMeterUnlockPounds?: number;
  /** Smart Export Guarantee rate (p/kWh) from live tariff data, if available. */
  segExportRateP?: { rateP: number; supplier: string; tariffName: string };
}

const OFGEM = "https://www.ofgem.gov.uk";
const EFFORT_ORDER: Record<Effort, number> = { easy: 0, medium: 1, bigger: 2 };

const round = (n: number) => Math.max(0, Math.round(n));

export function buildTips(ctx: TipContext): Tip[] {
  const { answers: a, usage: u, rates } = ctx;
  const tips: Tip[] = [];
  const gasRate = rates.gasUnitP ?? 0;
  const elecRate = rates.electricityUnitP ?? 0;
  const gasHeated = a.heating === "gas_boiler" && u.gasKwh > 0;
  const electricHeated = ["heat_pump", "storage_heaters", "other_electric"].includes(a.heating);
  /** Pence/yr spent on space heating. */
  const heatingSpendP = gasHeated
    ? u.gasKwh * ASSUMPTIONS.spaceHeatingShareOfGas * gasRate
    : electricHeated
      ? u.electricityKwh * TIP_ASSUMPTIONS.electricHeatingShareOfElectricity * elecRate
      : 0;

  if (a.payment === "standard_credit" && (ctx.directDebitSavingPounds ?? 0) > 0) {
    tips.push({
      id: "direct-debit",
      title: "Pay by monthly Direct Debit",
      description:
        "Paying when you get your bill (standard credit) costs more. Suppliers charge less for Direct Debit, and it's usually a five-minute change on your account.",
      annualSavingPounds: round(ctx.directDebitSavingPounds!),
      effort: "easy",
      category: "tariff",
    });
  }

  if (a.meter !== "smart") {
    tips.push({
      id: "smart-meter",
      title: "Get a free smart meter",
      description:
        (ctx.smartMeterUnlockPounds ?? 0) > 0
          ? "A smart meter unlocks cheaper time-of-use tariffs that aren't open to you now. It's free from your supplier and ends estimated bills."
          : "It's free from your supplier, ends estimated bills, and opens up cheaper time-of-use tariffs in the future.",
      annualSavingPounds: (ctx.smartMeterUnlockPounds ?? 0) > 0 ? round(ctx.smartMeterUnlockPounds!) : null,
      effort: "easy",
      category: "tariff",
      link: { label: "Ofgem: smart meters", url: `${OFGEM}/your-energy-supply/how-manage-your-energy-supply/get-help-your-smart-meter` },
    });
    tips.push({
      id: "meter-readings",
      title: "Send a meter reading every month",
      description: "Without a smart meter, bills are often estimated. Regular readings mean you only pay for what you use, with no surprise catch-up bills.",
      annualSavingPounds: null,
      effort: "easy",
      category: "habits",
    });
  }

  if (gasHeated) {
    tips.push({
      id: "flow-temperature",
      title: "Turn your boiler's flow temperature down to 60°C",
      description:
        "Most boilers are set to heat radiator water to 70–80°C. At 60°C a condensing boiler runs more efficiently and your home still gets warm. It's a dial on the boiler and takes two minutes. Don't change the hot-water setting if you have a hot-water tank.",
      annualSavingPounds: round((u.gasKwh * TIP_ASSUMPTIONS.boilerFlowTempGasSaving * gasRate) / 100),
      effort: "easy",
      category: "heating",
    });
  }

  if (heatingSpendP > 0) {
    tips.push({
      id: "thermostat",
      title: "Turn your thermostat down by 1°C",
      description: "Most people don't notice the difference, but it cuts the energy used for heating by about a tenth. 18–21°C is comfortable for most homes.",
      annualSavingPounds: round((heatingSpendP * TIP_ASSUMPTIONS.thermostatDownOneDegreeHeatingSaving) / 100),
      effort: "easy",
      category: "heating",
    });
    tips.push({
      id: "draught-proofing",
      title: "Draught-proof doors, windows and letterboxes",
      description: "Self-adhesive seals, a letterbox brush and a chimney balloon are cheap DIY fixes that keep warm air in.",
      annualSavingPounds: round((heatingSpendP * TIP_ASSUMPTIONS.draughtProofingHeatingSaving) / 100),
      effort: "medium",
      category: "home",
    });
  }

  const offPeak = rates.electricityOffPeakP;
  if (offPeak !== undefined && elecRate > offPeak) {
    tips.push({
      id: "shift-usage",
      title: `Run appliances in the cheap window${rates.offPeakWindow ? ` (${rates.offPeakWindow})` : ""}`,
      description:
        "Use the delay timer on your washing machine, dishwasher and tumble dryer so they run overnight. Moving even a tenth of your electricity into the cheap window adds up.",
      annualSavingPounds: round((u.electricityKwh * TIP_ASSUMPTIONS.shiftableElectricityShare * (elecRate - offPeak)) / 100),
      effort: "easy",
      category: "habits",
    });
  }

  tips.push({
    id: "standby",
    title: "Switch devices off at the wall",
    description: "TVs, games consoles and chargers left on standby quietly use power all year. A smart plug or a switched extension lead makes it easy.",
    annualSavingPounds: round((u.electricityKwh * TIP_ASSUMPTIONS.standbyElectricitySaving * elecRate) / 100),
    effort: "easy",
    category: "habits",
  });

  if (a.solar) {
    const seg = ctx.segExportRateP;
    tips.push({
      id: "seg",
      title: "Get paid for the solar power you export",
      description: seg
        ? `Under the Smart Export Guarantee you can be paid for electricity you send to the grid. For example, ${seg.supplier} ${seg.tariffName} pays ${seg.rateP}p per kWh, which is £${Math.round(seg.rateP * 10)} for every 1,000 kWh you export. You don't have to buy your electricity from the same supplier.`
        : "Under the Smart Export Guarantee, suppliers must offer to pay you for electricity you send to the grid. You need a smart meter. Shop around, because rates vary a lot.",
      annualSavingPounds: seg ? Math.round(seg.rateP * 10) : null,
      effort: "medium",
      category: "tariff",
      link: { label: "Ofgem: Smart Export Guarantee", url: `${OFGEM}/environmental-and-social-schemes/smart-export-guarantee-seg` },
    });
  }

  if (a.heating === "heat_pump") {
    tips.push({
      id: "heat-pump-tariff",
      title: "Look at a heat pump tariff",
      description: "Some suppliers have tariffs with cheaper rates at times when heat pumps run most. Ask your supplier, or compare them in our full results as we add more data.",
      annualSavingPounds: null,
      effort: "easy",
      category: "tariff",
    });
  }

  if (a.benefits === "yes") {
    tips.push({
      id: "warm-home-discount",
      title: "Check you're getting the Warm Home Discount",
      description: `Households on certain means-tested benefits can get a one-off £${TIP_ASSUMPTIONS.warmHomeDiscountPounds} off their electricity bill each winter. In England and Wales it's usually applied automatically. In Scotland you may need to apply to your supplier.`,
      annualSavingPounds: TIP_ASSUMPTIONS.warmHomeDiscountPounds,
      effort: "easy",
      category: "help",
      link: { label: "gov.uk: Warm Home Discount", url: "https://www.gov.uk/the-warm-home-discount-scheme" },
    });
  }

  tips.push({
    id: "insulation-grants",
    title: a.benefits === "yes" ? "You may qualify for free insulation" : "Check if you can get free or cheap insulation",
    description:
      a.benefits === "yes"
        ? "The ECO4 scheme and the Great British Insulation Scheme fund insulation, and sometimes heating upgrades, for eligible households. Your benefits make it more likely you qualify."
        : "The Great British Insulation Scheme helps many households based on their council tax band and energy rating, not just people on benefits. It takes two minutes to check.",
    annualSavingPounds: null,
    effort: "bigger",
    category: "help",
    link: { label: "gov.uk: check if you're eligible", url: "https://www.gov.uk/apply-great-british-insulation-scheme" },
  });

  tips.push({
    id: "psr",
    title: "Join the Priority Services Register if it applies to you",
    description:
      "It's free extra support from your supplier and network operator, for example if you're over state pension age, disabled, have a long-term health condition, or have young children. It includes priority help in a power cut.",
    annualSavingPounds: null,
    effort: "easy",
    category: "help",
    link: { label: "Ofgem: Priority Services Register", url: `${OFGEM}/your-energy-supply/how-manage-your-energy-supply/join-your-suppliers-priority-services-register` },
  });

  return sortTips(tips.filter((t) => t.annualSavingPounds === null || t.annualSavingPounds > 0));
}

/** Biggest saving first; among equal savings the easiest first; free support at the end. */
export function sortTips(tips: Tip[]): Tip[] {
  return [...tips].sort((x, y) => {
    const xs = x.annualSavingPounds ?? -1;
    const ys = y.annualSavingPounds ?? -1;
    if (ys !== xs) return ys - xs;
    return EFFORT_ORDER[x.effort] - EFFORT_ORDER[y.effort];
  });
}
