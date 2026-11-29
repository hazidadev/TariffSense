import type { DataSourceId, RegionId, Tariff } from "@/lib/engine/types";

export interface AdapterContext {
  regionId: RegionId;
  /** UK date "YYYY-MM-DD"; tariff rate segments start here. */
  today: string;
}

/**
 * A source of tariff prices. Add a new source by implementing this interface
 * and registering it in ./index.ts. Adapters must only return real, published
 * prices, never made-up ones.
 */
export interface TariffAdapter {
  id: DataSourceId;
  name: string;
  /** Public page users can check prices against. */
  url?: string;
  enabled(): boolean;
  getTariffs(ctx: AdapterContext): Promise<Tariff[]>;
}

/** Extra data an adapter can expose beyond import tariffs (e.g. export rates for solar tips). */
export interface ExportRate {
  supplier: string;
  tariffName: string;
  rateP: number;
}
