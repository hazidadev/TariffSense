/**
 * Refreshes the Ofgem data the app ships with:
 *   - src/data/ofgem/price-cap.json        regional price cap rates (all payment methods)
 *   - src/data/ofgem/postcode-districts.json  postcode district -> electricity region
 *
 * Source: https://www.ofgem.gov.uk/information-consumers/energy-advice-households/get-energy-price-cap-standing-charges-and-unit-rates-region
 * The regional tables on that page are embedded everviz widgets; the postcode
 * lookup map is part of the page's Drupal settings JSON.
 *
 * Run: npm run data:ofgem   (run it after each quarterly price cap announcement)
 */
import { writeFileSync } from "node:fs";
import path from "node:path";

const PAGE_URL =
  "https://www.ofgem.gov.uk/information-consumers/energy-advice-households/get-energy-price-cap-standing-charges-and-unit-rates-region";

const OUT_DIR = path.join(__dirname, "..", "src", "data", "ofgem");

const REGION_NAME_TO_ID: Record<string, string> = {
  "Eastern England": "A",
  "East Midlands": "B",
  London: "C",
  "Merseyside and Northern Wales": "D",
  "West Midlands": "E",
  "North Eastern England": "F",
  "North Western England": "G",
  "Southern England": "H",
  "South Eastern England": "J",
  "Southern Wales": "K",
  "South Western England": "L",
  Yorkshire: "M",
  "Southern Scotland": "N",
  "Northern Scotland": "P",
};

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

type Payment = "direct_debit" | "standard_credit" | "prepayment";
type Meter = "electricity_single" | "electricity_multi" | "gas";

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "user-agent": "tariff-data-refresh/1.0" } });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  return res.text();
}

/** "October to December 2026" -> { from: "2026-10-01", to: "2026-12-31" } */
function parsePeriod(label: string): { from: string; to: string } {
  const m = label.match(/([A-Z][a-z]+) to ([A-Z][a-z]+) (\d{4})/);
  if (!m) throw new Error(`Cannot parse period: ${label}`);
  const startMonth = MONTHS.indexOf(m[1]);
  const endMonth = MONTHS.indexOf(m[2]);
  const endYear = Number(m[3]);
  const startYear = startMonth > endMonth ? endYear - 1 : endYear;
  const pad = (n: number) => String(n).padStart(2, "0");
  const lastDay = new Date(Date.UTC(endYear, endMonth + 1, 0)).getUTCDate();
  return {
    from: `${startYear}-${pad(startMonth + 1)}-01`,
    to: `${endYear}-${pad(endMonth + 1)}-${pad(lastDay)}`,
  };
}

function classify(title: string): { payment: Payment; meter: Meter } {
  const t = title.toLowerCase();
  const payment: Payment = t.includes("direct debit")
    ? "direct_debit"
    : t.includes("standard credit")
      ? "standard_credit"
      : t.includes("prepayment")
        ? "prepayment"
        : (() => { throw new Error(`Unknown payment in ${title}`); })();
  const meter: Meter = t.startsWith("<h3>gas") || t.includes(">gas")
    ? "gas"
    : t.includes("multi-rate")
      ? "electricity_multi"
      : t.includes("single rate")
        ? "electricity_single"
        : (() => { throw new Error(`Unknown meter in ${title}`); })();
  return { payment, meter };
}

const pence = (s: string) => {
  const n = parseFloat(s);
  if (Number.isNaN(n)) throw new Error(`Not a number: ${s}`);
  return n;
};

async function main() {
  const html = await get(PAGE_URL);

  // --- Postcode district map -------------------------------------------------
  const settingsMatch = html.match(
    /<script type="application\/json" data-drupal-selector="drupal-settings-json">([\s\S]*?)<\/script>/,
  );
  if (!settingsMatch) throw new Error("Drupal settings JSON not found");
  const settings = JSON.parse(settingsMatch[1]);
  const map: Record<string, { region: string }> = settings.postcodeLookup.map;
  const districts: Record<string, string> = {};
  for (const [district, v] of Object.entries(map)) {
    const id = REGION_NAME_TO_ID[v.region];
    if (!id) throw new Error(`Unknown region ${v.region}`);
    districts[district] = id;
  }

  // --- Regional rate tables ----------------------------------------------------
  const widgetUrls = [...html.matchAll(/everviz-table-[A-Za-z0-9_]+"><script src="([^"]+)"/g)].map(
    (m) => m[1],
  );
  if (widgetUrls.length !== 9) throw new Error(`Expected 9 tables, found ${widgetUrls.length}`);

  const periods = new Map<string, { id: string; from: string; to: string; label: string }>();
  const rates: Record<string, Record<string, Record<string, Record<string, { standingChargeP: number; unitRateP: number }>>>> = {};

  for (const url of widgetUrls) {
    const js = await get(url);
    const title = js.match(/"title":\{"text":"([^"]*)"/)?.[1] ?? "";
    const value = js.match(/"value":(\[\[[\s\S]*?\]\])/)?.[1];
    if (!value) throw new Error(`No table data in ${url}`);
    const rows: string[][] = JSON.parse(value);
    const header = rows[0];
    const { payment, meter } = classify(title);

    // header: Region, SC period1, SC period2, Unit period1, Unit period2
    const scCols = header.map((h, i) => [h, i] as const).filter(([h]) => /standing charge/i.test(h));
    const urCols = header.map((h, i) => [h, i] as const).filter(([h]) => /unit rate/i.test(h));
    if (scCols.length !== urCols.length || scCols.length === 0) throw new Error(`Bad header ${header}`);

    for (let k = 0; k < scCols.length; k++) {
      const label = scCols[k][0].replace(/.*standing charge\s*/i, "").trim();
      const p = parsePeriod(label);
      const id = p.from.slice(0, 7);
      periods.set(id, { id, ...p, label });
      for (const row of rows.slice(1)) {
        const regionId = row[0] === "Great Britain average" ? "GB" : REGION_NAME_TO_ID[row[0]];
        if (!regionId) throw new Error(`Unknown region row ${row[0]}`);
        rates[payment] ??= {};
        rates[payment][meter] ??= {};
        rates[payment][meter][regionId] ??= {};
        rates[payment][meter][regionId][id] = {
          standingChargeP: pence(row[scCols[k][1]]),
          unitRateP: pence(row[urCols[k][1]]),
        };
      }
    }
  }

  const retrievedAt = new Date().toISOString();
  const capJson = {
    source: PAGE_URL,
    retrievedAt,
    notes:
      "Rates as published by Ofgem, in pence, INCLUDING VAT as it applied in each period (5% on gas; 0% on electricity from 1 Oct 2026 to 30 Jun 2027). Rounded to 2dp by Ofgem. Multi-rate electricity is a single blended unit rate (Ofgem 58% peak / 42% off-peak split).",
    periods: [...periods.values()].sort((a, b) => a.from.localeCompare(b.from)),
    rates,
  };

  writeFileSync(path.join(OUT_DIR, "price-cap.json"), JSON.stringify(capJson, null, 2) + "\n");
  writeFileSync(
    path.join(OUT_DIR, "postcode-districts.json"),
    JSON.stringify({ source: PAGE_URL, retrievedAt, districts }) + "\n",
  );
  console.log(
    `Wrote ${capJson.periods.length} periods (${capJson.periods.map((p) => p.id).join(", ")}) and ${Object.keys(districts).length} postcode districts.`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
