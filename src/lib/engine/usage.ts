import type { Answers } from "./answers";
import { ASSUMPTIONS, TDCV } from "./constants";

export interface UsageEstimate {
  electricityKwh: number;
  gasKwh: number;
  /** Part of electricityKwh that is EV charging (can be moved to cheap overnight rates). */
  evKwh: number;
  /** Electric storage heating on a night rate. Changes the day/night split. */
  storageHeating: boolean;
  source: "user_kwh" | "bill" | "typical";
  /** Plain-English lines explaining where the numbers came from. */
  explanation: string[];
}

/** Current price cap rates (pence, INCLUDING VAT) used to turn a monthly bill into kWh. */
export interface CapRatesForBill {
  electricity: { standingChargeP: number; unitRateP: number };
  gas: { standingChargeP: number; unitRateP: number };
}

type Band = { low: number; medium: number; high: number };

/** Interpolate across Ofgem's low/medium/high values with a score from -1 to 1. */
export function interpolateBand(band: Band, score: number): number {
  const s = Math.max(-1, Math.min(1, score));
  const v = s < 0 ? band.medium + s * (band.medium - band.low) : band.medium + s * (band.high - band.medium);
  return Math.round(v / 10) * 10;
}

/** How big a user the home looks, from -1 (low) to 1 (high). */
export function homeScore(a: Pick<Answers, "bedrooms" | "occupants" | "homeType" | "usagePattern">): {
  score: number;
  reasons: string[];
} {
  const bedroomScore: Record<number, number> = { 1: -1, 2: -0.5, 3: 0, 4: 0.5, 5: 1 };
  const occupantScore: Record<number, number> = { 1: -0.25, 2: 0, 3: 0, 4: 0.15, 5: 0.25, 6: 0.25 };
  const homeTypeScore: Record<Answers["homeType"], number> = {
    flat: -0.15,
    terraced: 0,
    semi: 0,
    bungalow: 0,
    detached: 0.15,
  };
  const patternScore: Record<Answers["usagePattern"], number> = {
    evenings: 0,
    daytime_home: 0.15,
    work_from_home: 0.15,
  };
  const score =
    bedroomScore[a.bedrooms] + occupantScore[a.occupants] + homeTypeScore[a.homeType] + patternScore[a.usagePattern];
  const clamped = Math.max(-1, Math.min(1, score));
  const label = clamped <= -0.5 ? "lower" : clamped >= 0.5 ? "higher" : "about average";
  return {
    score: clamped,
    reasons: [
      `A ${a.bedrooms === 5 ? "5+" : a.bedrooms}-bedroom ${a.homeType === "flat" ? "flat" : `${a.homeType} home`} with ${a.occupants === 6 ? "6+" : a.occupants} ${a.occupants === 1 ? "person" : "people"}${a.usagePattern === "evenings" ? "" : " who are often home in the day"} usually uses ${label} energy than a typical UK home.`,
    ],
  };
}

export function evKwhFromMiles(band: NonNullable<Answers["evMiles"]>): number {
  return Math.round(ASSUMPTIONS.evMilesByBand[band] / ASSUMPTIONS.evMilesPerKwh);
}

function heatingKind(a: Answers): "gas" | "heat_pump" | "storage" | "electric" | "other" {
  if (a.heating === "heat_pump") return "heat_pump";
  if (a.heating === "storage_heaters") return "storage";
  if (a.heating === "other_electric") return "electric";
  if (a.heating === "gas_boiler" && a.fuel === "dual") return "gas";
  return "other";
}

/**
 * Estimate annual electricity and gas use.
 * Priority: the user's own kWh > their monthly bill > Ofgem typical values adjusted for the home.
 */
export function estimateUsage(a: Answers, capNow: CapRatesForBill): UsageEstimate {
  const hasGas = a.fuel === "dual";
  const heating = heatingKind(a);
  const storageHeating = heating === "storage";
  const evKwhEstimate = a.ev ? evKwhFromMiles(a.evMiles ?? "medium") : 0;

  if (a.usage.mode === "kwh") {
    const elec = a.usage.electricityKwh;
    const gas = hasGas ? (a.usage.gasKwh ?? 0) : 0;
    return {
      electricityKwh: elec,
      gasKwh: gas,
      evKwh: Math.min(evKwhEstimate, Math.round(elec * 0.6)),
      storageHeating,
      source: "user_kwh",
      explanation: [
        `We used the yearly usage you gave us: ${elec.toLocaleString("en-GB")} kWh of electricity${hasGas ? ` and ${gas.toLocaleString("en-GB")} kWh of gas` : ""}.`,
      ],
    };
  }

  // Shape of usage for a home like this (used by both the bill and the "don't know" paths).
  const { score, reasons } = homeScore(a);
  const elecBand = storageHeating || heating === "electric" ? TDCV.electricityMulti : TDCV.electricitySingle;
  let elec = interpolateBand(elecBand, score);
  let gas = hasGas ? interpolateBand(TDCV.gas, score) : 0;
  const notes = [...reasons];

  if (heating === "heat_pump") {
    const heatDemand = interpolateBand(TDCV.gas, score) * ASSUMPTIONS.boilerEfficiency;
    const extra = Math.round(heatDemand / ASSUMPTIONS.heatPumpScop / 10) * 10;
    elec += extra;
    notes.push(`We added about ${extra.toLocaleString("en-GB")} kWh a year for your heat pump.`);
    if (hasGas) gas = Math.round(gas * (1 - ASSUMPTIONS.spaceHeatingShareOfGas));
  }
  if (storageHeating || heating === "electric") {
    notes.push("Because you heat your home with electricity, we used Ofgem's figures for electrically heated homes.");
  }

  if (a.usage.mode === "bill") {
    // Scale the home's usage shape so it costs what the user pays at today's price cap rates.
    const annualP = a.usage.monthlyPounds * 12 * 100;
    const standingP =
      365 * capNow.electricity.standingChargeP + (hasGas ? 365 * capNow.gas.standingChargeP : 0);
    const perUnitShapeP = elec * capNow.electricity.unitRateP + gas * capNow.gas.unitRateP;
    const k = Math.max(0.2, Math.min(5, (annualP - standingP) / perUnitShapeP));
    const elecFromBill = Math.round((elec * k) / 10) * 10;
    const gasFromBill = Math.round((gas * k) / 10) * 10;
    return {
      electricityKwh: elecFromBill,
      gasKwh: gasFromBill,
      evKwh: Math.min(evKwhEstimate, Math.round(elecFromBill * 0.6)),
      storageHeating,
      source: "bill",
      explanation: [
        `We worked backwards from your £${a.usage.monthlyPounds}/month bill using today's price cap rates for your area.`,
        `That suggests roughly ${elecFromBill.toLocaleString("en-GB")} kWh of electricity${hasGas ? ` and ${gasFromBill.toLocaleString("en-GB")} kWh of gas` : ""} a year.`,
        "Monthly Direct Debits are often set higher or lower than what you really use, so check a recent bill for your actual kWh if you can.",
      ],
    };
  }

  if (a.ev) {
    elec += evKwhEstimate;
    notes.push(`We added about ${evKwhEstimate.toLocaleString("en-GB")} kWh a year for charging your EV at home.`);
  }
  if (a.solar) {
    notes.push("Solar panels lower how much electricity you buy. For a sharper result, enter the kWh from your bill.");
  }

  return {
    electricityKwh: elec,
    gasKwh: gas,
    evKwh: evKwhEstimate,
    storageHeating,
    source: "typical",
    explanation: [
      ...notes,
      `Estimated usage: ${elec.toLocaleString("en-GB")} kWh of electricity${hasGas ? ` and ${gas.toLocaleString("en-GB")} kWh of gas` : ""} a year, based on Ofgem's typical household figures.`,
    ],
  };
}

/**
 * Fraction of electricity used in a cheap window of `hours` per day.
 * EV charging is assumed to be scheduled entirely into the window.
 */
export function offPeakShare(u: UsageEstimate, hours: number): number {
  if (u.electricityKwh <= 0) return 0;
  const nonEv = Math.max(0, u.electricityKwh - u.evKwh);
  const baseShare = u.storageHeating
    ? Math.min(1, TDCV.e7Split.offPeak * Math.min(1, hours / 7))
    : Math.min(1, ASSUMPTIONS.baseOffPeakSharePerHour * hours);
  const evOffPeak = hours >= 4 ? u.evKwh : u.evKwh * (hours / 4);
  return Math.min(1, (nonEv * baseShare + evOffPeak) / u.electricityKwh);
}
