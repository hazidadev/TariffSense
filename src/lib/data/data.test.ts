import { describe, expect, it, vi } from "vitest";

// The cached Octopus client uses Next's cache APIs; tests use saved API responses instead.
vi.mock("./adapters/octopus/client", () => ({
  listProducts: vi.fn(async () => (await import("./__fixtures__/octopus/products.json")).default.results),
  getProduct: vi.fn(async (code: string) => (await import(`./__fixtures__/octopus/${code}.json`)).default),
  getRecentUnitRates: vi.fn(async () => (await import("./__fixtures__/octopus/GO-VAR-22-10-14-C-rates.json")).default.results),
  gridSupplyPoint: vi.fn(async () => "C"),
}));

import products from "./__fixtures__/octopus/products.json";
import flexible from "./__fixtures__/octopus/VAR-22-11-01.json";
import fixed12 from "./__fixtures__/octopus/OE-FIX-12M-26-11-27.json";
import go from "./__fixtures__/octopus/GO-VAR-22-10-14.json";
import goRates from "./__fixtures__/octopus/GO-VAR-22-10-14-C-rates.json";
import { manualToTariffs, loadManualTariffs } from "./adapters/manual";
import {
  OCTOPUS_RULES,
  selectProducts,
  tariffsFromProduct,
  timeOfUseFromRates,
  type OctopusProductDetail,
  type OctopusProductSummary,
} from "./adapters/octopus/parse";
import type { TariffAdapter } from "./adapters/types";
import { getTariffData } from "./provider";
import { normalisePostcode, regionFromDistrict, isNorthernIreland } from "./regions";
import { resolveRegion } from "./resolve-region";

const ctx = { regionId: "C" as const, today: "2026-11-29" };
const rule = (name: string) => OCTOPUS_RULES.find((r) => r.displayName === name)!;

describe("postcodes and regions", () => {
  it("normalises full and outward-only postcodes", () => {
    expect(normalisePostcode(" sw1a2aa ")).toEqual({ outward: "SW1A", full: "SW1A 2AA" });
    expect(normalisePostcode("M1")).toEqual({ outward: "M1", full: undefined });
    expect(normalisePostcode("not a postcode")).toBeNull();
  });
  it("maps districts to regions using Ofgem's table", () => {
    expect(regionFromDistrict("SW1A 2AA")).toBe("C");
    expect(regionFromDistrict("M1 1AE")).toBe("G");
    expect(regionFromDistrict("EH1 1YZ")).toBe("N");
    expect(regionFromDistrict("CF10 1EP")).toBe("K");
  });
  it("spots Northern Ireland, which the GB price cap doesn't cover", async () => {
    expect(isNorthernIreland("BT1 1AA")).toBe(true);
    expect(await resolveRegion("BT1 1AA")).toEqual({ ok: false, reason: "northern_ireland" });
  });
  it("rejects nonsense postcodes", async () => {
    expect(await resolveRegion("hello")).toEqual({ ok: false, reason: "invalid_postcode" });
  });
});

describe("Octopus adapter parsing (saved real API responses)", () => {
  it("picks the latest product for each name and skips business products", () => {
    const sel = selectProducts(products.results as OctopusProductSummary[], ["Octopus 12M Fixed", "Flexible Octopus"]);
    expect(sel.get("Octopus 12M Fixed")?.code).toBe("OE-FIX-12M-26-11-27");
    expect(sel.get("Flexible Octopus")?.code).toBe("VAR-22-11-01");
  });

  it("builds a dual fuel fixed tariff with exit fees", () => {
    const [single, e7] = tariffsFromProduct({ product: fixed12 as unknown as OctopusProductDetail, rule: rule("Octopus 12M Fixed"), ...ctx });
    expect(single.type).toBe("fixed");
    expect(single.termMonths).toBe(12);
    expect(single.exitFeePerFuelP).toBe(5000);
    expect(single.electricity![0].rates.unit).toEqual({ kind: "single", unitRateP: fixed12.single_register_electricity_tariffs._C.direct_debit_monthly.standard_unit_rate_exc_vat });
    expect(single.gas![0].rates.unitRateP).toBe(fixed12.single_register_gas_tariffs._C.direct_debit_monthly.standard_unit_rate_exc_vat);
    expect(e7.requires?.multiRateMeter).toBe(true);
    expect(e7.electricity![0].rates.unit.kind).toBe("time_of_use");
  });

  it("reads 'varying' prices for variable tariffs and marks them as following the cap", () => {
    const [t] = tariffsFromProduct({ product: flexible as unknown as OctopusProductDetail, rule: rule("Flexible Octopus"), ...ctx });
    expect(t.type).toBe("variable");
    expect(t.followsPriceCap).toBe(true);
    expect(t.electricity![0].rates.standingChargeP).toBe(flexible.single_register_electricity_tariffs._C.varying.standing_charge_exc_vat);
  });

  it("finds Octopus Go's cheap window from half-hourly rates", () => {
    const tou = timeOfUseFromRates(goRates.results)!;
    expect(tou.offPeakHours).toBe(5);
    expect(tou.offPeakRateP).toBeLessThan(tou.peakRateP);
    expect(tou.offPeakWindow).toBe("00:30–05:30");
  });

  it("pairs Octopus Go electricity with Flexible gas and requires an EV + smart meter", () => {
    const tou = timeOfUseFromRates(goRates.results);
    const [t] = tariffsFromProduct({
      product: go as unknown as OctopusProductDetail,
      rule: rule("Octopus Go"),
      ...ctx,
      gasProduct: flexible as unknown as OctopusProductDetail,
      timeOfUse: tou,
    });
    expect(t.requires).toEqual({ smartMeter: true, electricVehicle: true });
    expect(t.gas?.length).toBe(1);
    expect(t.name).toContain("Flexible Octopus");
    expect(t.type).toBe("variable");
  });

  it("skips a time-of-use tariff when the cheap rate is unknown", () => {
    expect(tariffsFromProduct({ product: go as unknown as OctopusProductDetail, rule: rule("Octopus Go"), ...ctx })).toEqual([]);
  });
});

describe("manual adapter", () => {
  it("accepts the shipped (empty) file", () => {
    expect(loadManualTariffs()).toEqual([]);
  });
  it("rejects entries without a source link", () => {
    expect(() => loadManualTariffs({ tariffs: [{ id: "x", supplier: "S", name: "N" }] })).toThrow();
  });
  it("converts published prices (incl. VAT) to the engine's excl. VAT form", () => {
    const [entry] = loadManualTariffs({
      tariffs: [
        {
          id: "test-fix",
          supplier: "Example Supplier",
          name: "Example Fix",
          type: "fixed",
          termMonths: 12,
          green: true,
          paymentMethod: "direct_debit",
          pricesFrom: "2026-11-01",
          regions: { C: { electricity: { standingChargeP: 45, unitRateP: 25 }, gas: { standingChargeP: 31.5, unitRateP: 8.4 } } },
          sourceUrl: "https://example.com/tariffs",
          lastUpdated: "2026-11-01T00:00:00Z",
        },
      ],
    });
    const [t] = manualToTariffs([entry], ctx);
    expect(t.gas![0].rates.unitRateP).toBeCloseTo(8, 6);
    expect(t.electricity![0].rates.unit).toEqual({ kind: "single", unitRateP: 25 });
    expect(manualToTariffs([entry], { ...ctx, regionId: "A" })).toEqual([]);
  });
});

describe("provider", () => {
  it("keeps going when one source fails and reports it", async () => {
    const ok: TariffAdapter = { id: "manual", name: "Good", enabled: () => true, getTariffs: async () => [] };
    const bad: TariffAdapter = { id: "affiliate", name: "Broken", enabled: () => true, getTariffs: async () => { throw new Error("down"); } };
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const data = await getTariffData(ctx, [ok, bad]);
    expect(data.sources.find((s) => s.name === "Broken")?.ok).toBe(false);
    expect(data.sources[0].name).toMatch(/price cap/);
    errSpy.mockRestore();
  });

  it("loads live-shaped Octopus tariffs end to end", async () => {
    const { octopusAdapter } = await import("./adapters/octopus");
    const tariffs = await octopusAdapter.getTariffs(ctx);
    const names = tariffs.map((t) => t.name);
    expect(names).toContain("Flexible Octopus");
    expect(names).toContain("Octopus 12M Fixed");
    expect(names.some((n) => n.startsWith("Octopus Go ("))).toBe(true);
  });
});
