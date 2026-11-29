/** Change the product name and URLs here. */
export const siteConfig = {
  name: "TariffSense",
  tagline: "Find your cheapest energy tariff in 2 minutes",
  description:
    "Answer a few quick questions and see exactly which gas and electricity tariff is cheapest for your home, how much you'd save, and how to switch. Free, independent, using real Ofgem and supplier prices.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  /** Base URL for API calls. Leave empty on the web; set to the deployed URL inside a Capacitor app. */
  apiBase: process.env.NEXT_PUBLIC_API_BASE ?? "",
  contactEmail: "hello@example.com",
} as const;
