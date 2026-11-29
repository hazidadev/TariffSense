import type { RegionId } from "@/lib/engine/types";

/** Electricity distribution regions (GSP groups), named as Ofgem names them. */
export const REGION_NAMES: Record<RegionId, string> = {
  A: "Eastern England",
  B: "East Midlands",
  C: "London",
  D: "Merseyside and Northern Wales",
  E: "West Midlands",
  F: "North Eastern England",
  G: "North Western England",
  H: "Southern England",
  J: "South Eastern England",
  K: "Southern Wales",
  L: "South Western England",
  M: "Yorkshire",
  N: "Southern Scotland",
  P: "Northern Scotland",
};
