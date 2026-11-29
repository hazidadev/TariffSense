import type { TariffAdapter } from "./types";

/**
 * PLACEHOLDER for a paid comparison / affiliate data feed (Phase 3).
 *
 * Whole-of-market tariff data usually comes from a licensed comparison partner.
 * To plug one in:
 *   1. Set AFFILIATE_FEED_URL and AFFILIATE_FEED_KEY in the environment.
 *   2. Map the partner's response to `Tariff` objects (see src/lib/engine/types.ts),
 *      converting prices to pence EXCLUDING VAT.
 *   3. Set `affiliate: { url, commission: true }` on tariffs where we earn a fee,
 *      so the UI labels them clearly.
 * If you take commission on switches, Ofgem's Confidence Code rules for
 * comparison sites apply.
 */
export const affiliateAdapter: TariffAdapter = {
  id: "affiliate",
  name: "Comparison partner feed",
  enabled: () => Boolean(process.env.AFFILIATE_FEED_URL && process.env.AFFILIATE_FEED_KEY),
  async getTariffs() {
    throw new Error("Affiliate feed adapter is not implemented yet");
  },
};
