import type { DataSourceInfo } from "@/lib/engine/quote";
import type { Tariff } from "@/lib/engine/types";
import { affiliateAdapter } from "./adapters/affiliate";
import { manualAdapter } from "./adapters/manual";
import { octopusAdapter, octopusExportRate } from "./adapters/octopus";
import type { AdapterContext, ExportRate, TariffAdapter } from "./adapters/types";
import { priceCapMeta } from "./price-cap";

/** Register new tariff sources here. */
export const ADAPTERS: TariffAdapter[] = [octopusAdapter, manualAdapter, affiliateAdapter];

export interface TariffData {
  tariffs: Tariff[];
  sources: DataSourceInfo[];
  segExport?: ExportRate;
}

/**
 * Fetch tariffs from every enabled adapter. One source failing never breaks
 * the comparison: it's reported in `sources` and the rest still work.
 */
export async function getTariffData(ctx: AdapterContext, adapters: TariffAdapter[] = ADAPTERS): Promise<TariffData> {
  const enabled = adapters.filter((a) => a.enabled());
  const [results, seg] = await Promise.all([
    Promise.allSettled(enabled.map((a) => a.getTariffs(ctx))),
    octopusAdapter.enabled() ? octopusExportRate(ctx.regionId).catch(() => undefined) : Promise.resolve(undefined),
  ]);

  const tariffs: Tariff[] = [];
  const sources: DataSourceInfo[] = [
    {
      name: "Ofgem energy price cap",
      url: priceCapMeta.source,
      lastUpdated: priceCapMeta.retrievedAt,
      ok: true,
      note: `Announced rates for ${priceCapMeta.periods.map((p) => p.label).join(" and ")}`,
    },
  ];

  results.forEach((r, i) => {
    const a = enabled[i];
    if (r.status === "fulfilled") {
      tariffs.push(...r.value);
      if (a.id !== "manual" || r.value.length) {
        const newest = r.value.map((t) => t.lastUpdated).sort().pop();
        sources.push({ name: a.name, url: a.url, lastUpdated: newest ?? new Date().toISOString(), ok: true });
      }
    } else {
      console.error(`[tariffs] ${a.id} failed:`, r.reason);
      sources.push({ name: a.name, url: a.url, lastUpdated: new Date().toISOString(), ok: false, note: "Couldn't load these prices just now" });
    }
  });

  return { tariffs, sources, segExport: seg };
}
