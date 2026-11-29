import { cacheLife, cacheTag } from "next/cache";
import type { OctopusProductDetail, OctopusProductSummary, OctopusUnitRate } from "./parse";

const API = "https://api.octopus.energy/v1";
const TIMEOUT_MS = 8000;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Octopus API ${res.status} for ${url}`);
  return (await res.json()) as T;
}

export async function listProducts(): Promise<OctopusProductSummary[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("octopus");
  const out: OctopusProductSummary[] = [];
  let url: string | null = `${API}/products/?brand=OCTOPUS_ENERGY&is_business=false&page_size=100`;
  for (let page = 0; url && page < 5; page++) {
    const data: { results: OctopusProductSummary[]; next: string | null } = await getJson(url);
    out.push(...data.results);
    url = data.next;
  }
  return out;
}

export async function getProduct(code: string): Promise<OctopusProductDetail> {
  "use cache";
  cacheLife("hours");
  cacheTag("octopus");
  return getJson<OctopusProductDetail>(`${API}/products/${encodeURIComponent(code)}/`);
}

/** About one day of half-hourly rates, newest first. */
export async function getRecentUnitRates(productCode: string, tariffCode: string): Promise<OctopusUnitRate[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("octopus");
  const data = await getJson<{ results: OctopusUnitRate[] }>(
    `${API}/products/${encodeURIComponent(productCode)}/electricity-tariffs/${encodeURIComponent(tariffCode)}/standard-unit-rates/?page_size=48`,
  );
  return data.results;
}

/** Postcode -> GSP group, used when Ofgem's district table can't place a postcode. */
export async function gridSupplyPoint(postcode: string): Promise<string | null> {
  "use cache";
  cacheLife("max");
  const data = await getJson<{ results: { group_id: string }[] }>(
    `${API}/industry/grid-supply-points/?postcode=${encodeURIComponent(postcode.replace(/\s+/g, ""))}`,
  );
  return data.results.length === 1 ? data.results[0].group_id.replace("_", "") : null;
}
