import type { RegionId } from "@/lib/engine/types";
import { gridSupplyPoint } from "./adapters/octopus/client";
import { isNorthernIreland, isRegionId, normalisePostcode, REGION_NAMES, regionFromDistrict } from "./regions";

export type RegionResult =
  | { ok: true; region: { id: RegionId; name: string }; postcode: string }
  | { ok: false; reason: "invalid_postcode" | "northern_ireland" | "unknown_region" };

export async function resolveRegion(postcode: string): Promise<RegionResult> {
  const pc = normalisePostcode(postcode);
  if (!pc) return { ok: false, reason: "invalid_postcode" };
  if (isNorthernIreland(postcode)) return { ok: false, reason: "northern_ireland" };
  const display = pc.full ?? pc.outward;

  const fromTable = regionFromDistrict(postcode);
  if (fromTable) return { ok: true, region: { id: fromTable, name: REGION_NAMES[fromTable] }, postcode: display };

  // Districts that straddle two regions need the full postcode.
  if (pc.full) {
    try {
      const gsp = await gridSupplyPoint(pc.full);
      if (isRegionId(gsp)) return { ok: true, region: { id: gsp, name: REGION_NAMES[gsp] }, postcode: display };
    } catch (e) {
      console.error("[region] GSP lookup failed", e);
    }
  }
  return { ok: false, reason: "unknown_region" };
}
