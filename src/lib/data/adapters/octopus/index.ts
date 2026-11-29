import type { RegionId, Tariff } from "@/lib/engine/types";
import type { AdapterContext, ExportRate, TariffAdapter } from "../types";
import { getProduct, getRecentUnitRates, listProducts } from "./client";
import {
  OCTOPUS_RULES,
  OCTOPUS_SEG_DISPLAY_NAME,
  segExportRate,
  selectProducts,
  tariffsFromProduct,
  timeOfUseFromRates,
  type OctopusProductDetail,
} from "./parse";

export const octopusAdapter: TariffAdapter = {
  id: "octopus",
  name: "Octopus Energy (live prices)",
  url: "https://octopus.energy/",
  enabled: () => process.env.DISABLE_OCTOPUS !== "1",
  async getTariffs({ regionId, today }: AdapterContext): Promise<Tariff[]> {
    const names = [...new Set(OCTOPUS_RULES.flatMap((r) => [r.displayName, ...(r.gasFrom ? [r.gasFrom] : [])]))];
    const selected = selectProducts(await listProducts(), names);
    const details = new Map<string, OctopusProductDetail>();
    await Promise.all(
      [...selected.values()].map(async (p) => {
        details.set(p.display_name, await getProduct(p.code));
      }),
    );

    const results = await Promise.all(
      OCTOPUS_RULES.map(async (rule) => {
        const product = details.get(rule.displayName);
        if (!product) return [];
        const gasProduct = rule.gasFrom ? details.get(rule.gasFrom) : undefined;
        let timeOfUse;
        if (rule.timeOfUse) {
          const t = product.single_register_electricity_tariffs?.[`_${regionId}`];
          const code = (t?.direct_debit_monthly ?? t?.varying)?.code;
          if (!code) return [];
          timeOfUse = timeOfUseFromRates(await getRecentUnitRates(product.code, code));
        }
        return tariffsFromProduct({ product, rule, regionId, today, gasProduct, timeOfUse });
      }),
    );
    return results.flat();
  },
};

export async function octopusExportRate(regionId: RegionId): Promise<ExportRate | undefined> {
  const seg = selectProducts(await listProducts(), [OCTOPUS_SEG_DISPLAY_NAME]).get(OCTOPUS_SEG_DISPLAY_NAME);
  if (!seg) return undefined;
  const rate = segExportRate(await getProduct(seg.code), regionId);
  return rate === undefined ? undefined : { supplier: "Octopus Energy", tariffName: "Outgoing SEG", rateP: rate };
}
