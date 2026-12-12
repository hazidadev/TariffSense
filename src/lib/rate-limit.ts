import { createHash } from "node:crypto";

/**
 * Simple fixed-window daily limiter, kept in server memory.
 *
 * Good enough to stop casual abuse. It is per server instance, so on Vercel
 * a busy site may run a few instances with separate counts. For a hard money
 * cap, also set a monthly spend limit in the Anthropic Console.
 * To share counts across instances later, swap the Map for Redis (e.g. Upstash).
 */
export class DailyLimiter {
  private counts = new Map<string, number>();
  private day = "";

  constructor(
    private readonly perKey: number,
    private readonly total: number,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private roll() {
    const today = this.now().toISOString().slice(0, 10);
    if (today !== this.day) {
      this.day = today;
      this.counts.clear();
    }
  }

  /** Records one use if allowed. */
  take(key: string): { ok: true; remaining: number } | { ok: false; reason: "per_user" | "total" } {
    this.roll();
    const used = this.counts.get(key) ?? 0;
    if (used >= this.perKey) return { ok: false, reason: "per_user" };
    const totalUsed = this.counts.get("__total__") ?? 0;
    if (totalUsed >= this.total) return { ok: false, reason: "total" };
    this.counts.set(key, used + 1);
    this.counts.set("__total__", totalUsed + 1);
    return { ok: true, remaining: this.perKey - used - 1 };
  }

  /** Gives a use back, e.g. when the request failed on our side. */
  refund(key: string) {
    this.roll();
    const used = this.counts.get(key) ?? 0;
    if (used > 0) this.counts.set(key, used - 1);
    const totalUsed = this.counts.get("__total__") ?? 0;
    if (totalUsed > 0) this.counts.set("__total__", totalUsed - 1);
  }
}

/** A stable, non-reversible key for the caller. We never keep raw IP addresses. */
export function clientKey(request: Request): string {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  return createHash("sha256").update(`tariff-bill:${ip}`).digest("hex").slice(0, 32);
}

const num = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

export const BILL_LIMIT_PER_USER = num(process.env.BILL_UPLOADS_PER_DAY, 5);
export const BILL_LIMIT_TOTAL = num(process.env.BILL_UPLOADS_TOTAL_PER_DAY, 300);

export const billLimiter = new DailyLimiter(BILL_LIMIT_PER_USER, BILL_LIMIT_TOTAL);
