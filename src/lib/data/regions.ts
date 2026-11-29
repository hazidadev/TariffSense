import districtsJson from "@/data/ofgem/postcode-districts.json";
import { REGION_IDS, type RegionId } from "@/lib/engine/types";
import { REGION_NAMES } from "./region-names";

export { REGION_NAMES };

const districts = (districtsJson as { districts: Record<string, string> }).districts;

/** Full or outward-only UK postcode. */
const POSTCODE_RE = /^([A-Z]{1,2}\d[A-Z\d]?)(\d[A-Z]{2})?$/;

export function normalisePostcode(input: string): { full?: string; outward: string } | null {
  const compact = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const m = compact.match(POSTCODE_RE);
  if (!m) return null;
  return { outward: m[1], full: m[2] ? `${m[1]} ${m[2]}` : undefined };
}

export function isRegionId(x: unknown): x is RegionId {
  return typeof x === "string" && (REGION_IDS as readonly string[]).includes(x);
}

/** Region from Ofgem's postcode-district table. Returns null for districts that span regions or aren't listed. */
export function regionFromDistrict(postcode: string): RegionId | null {
  const pc = normalisePostcode(postcode);
  if (!pc) return null;
  const id = districts[pc.outward];
  return isRegionId(id) ? id : null;
}

/** Northern Ireland has a separate market that the GB price cap doesn't cover. */
export function isNorthernIreland(postcode: string): boolean {
  return normalisePostcode(postcode)?.outward.startsWith("BT") ?? false;
}
