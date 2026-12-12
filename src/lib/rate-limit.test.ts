import { describe, expect, it } from "vitest";
import { clientKey, DailyLimiter } from "./rate-limit";

describe("DailyLimiter", () => {
  it("allows up to the per-person limit, then blocks", () => {
    const l = new DailyLimiter(5, 100, () => new Date("2026-12-12T10:00:00Z"));
    for (let i = 0; i < 5; i++) expect(l.take("a").ok).toBe(true);
    expect(l.take("a")).toEqual({ ok: false, reason: "per_user" });
    expect(l.take("b").ok).toBe(true);
  });

  it("enforces the overall daily cap across people", () => {
    const l = new DailyLimiter(5, 3, () => new Date("2026-12-12T10:00:00Z"));
    expect(l.take("a").ok).toBe(true);
    expect(l.take("b").ok).toBe(true);
    expect(l.take("c").ok).toBe(true);
    expect(l.take("d")).toEqual({ ok: false, reason: "total" });
  });

  it("resets the next day", () => {
    let now = new Date("2026-12-12T23:59:00Z");
    const l = new DailyLimiter(1, 100, () => now);
    expect(l.take("a").ok).toBe(true);
    expect(l.take("a").ok).toBe(false);
    now = new Date("2026-12-13T00:01:00Z");
    expect(l.take("a").ok).toBe(true);
  });

  it("gives a use back after a failure on our side", () => {
    const l = new DailyLimiter(1, 100, () => new Date("2026-12-12T10:00:00Z"));
    expect(l.take("a").ok).toBe(true);
    l.refund("a");
    expect(l.take("a").ok).toBe(true);
  });
});

describe("clientKey", () => {
  it("hashes the IP and uses the first forwarded address", () => {
    const k1 = clientKey(new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4, 10.0.0.1" } }));
    const k2 = clientKey(new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4" } }));
    expect(k1).toBe(k2);
    expect(k1).not.toContain("1.2.3.4");
  });
});
