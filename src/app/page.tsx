import { ArrowRight, BadgeCheck, ClipboardList, Lock, PiggyBank, Zap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import { priceCapMeta, priceCapSchedule } from "@/lib/data/price-cap";
import { costOverWindow, priceCapTariff, TDCV, type RegionId } from "@/lib/engine";

export const metadata: Metadata = {
  title: { absolute: `Cheapest energy tariff for your home | ${siteConfig.name}` },
  description:
    "Find the cheapest gas and electricity tariff for your home in 2 minutes. Real Ofgem price cap and supplier prices, your exact saving, and step-by-step help to switch. Free, no sign-up.",
  alternates: { canonical: "/" },
};

/** Typical-bill facts computed from the shipped Ofgem data (no dates needed, so this prerenders). */
function capFacts() {
  const gb = priceCapSchedule("GB" as RegionId, "direct_debit");
  const t = priceCapTariff(gb, { multiRate: false });
  const usage = {
    electricityKwh: TDCV.electricitySingle.medium,
    gasKwh: TDCV.gas.medium,
    evKwh: 0,
    storageHeating: false,
    source: "typical" as const,
    explanation: [],
  };
  const periods = priceCapMeta.periods;
  const annual = periods.map((p) => (costOverWindow(t, usage, p.from, 1).totalP * 365) / 100);
  const latest = periods[periods.length - 1];
  const change = periods.length > 1 ? ((annual[annual.length - 1] - annual[annual.length - 2]) / annual[annual.length - 2]) * 100 : 0;
  return { latestLabel: latest.label, latestAnnual: Math.round(annual[annual.length - 1]), change: Math.round(change) };
}

const faqs = [
  {
    q: "How do you find the cheapest energy tariff for my home?",
    a: "We estimate how much gas and electricity your home uses, from your bill or from Ofgem's typical figures adjusted for your home. Then we price every tariff we have data for over the next 12 months: standing charges, unit rates and VAT, for your exact region. We include price changes that Ofgem has already announced.",
  },
  {
    q: "Is a fixed tariff better than the price cap right now?",
    a: "It depends on the fixed price and on what the cap does next. Because Ofgem announces the cap in advance, we can include the next rise or fall in your comparison, so you can see whether fixing actually saves money for your home.",
  },
  {
    q: "Do I need to create an account?",
    a: "No. Your answers are used to work out your results and are not stored. You can create a free account later if you'd like us to save your profile and alert you when a cheaper tariff appears.",
  },
  {
    q: "Is this financial advice?",
    a: "No. These are independent estimates to help you decide. Prices can change daily, so always check the price with the supplier before you switch.",
  },
  {
    q: "Why do standing charges differ by where I live?",
    a: "They pay for the network that brings energy to your home, and those costs vary by region. That's why we ask for your postcode.",
  },
];

export default function Home() {
  const facts = capFacts();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <section className="relative overflow-hidden border-b">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_30rem_at_80%_-10%,color-mix(in_oklch,var(--primary)_14%,transparent),transparent)]" />
        <div className="relative mx-auto grid max-w-5xl gap-10 px-4 py-14 sm:py-20 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div className="space-y-6">
            <p className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-sm text-muted-foreground">
              <Zap className="size-4 text-primary" aria-hidden />
              Uses Ofgem&apos;s latest price cap: {facts.latestLabel}
            </p>
            <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
              Find the cheapest energy tariff for <span className="text-primary">your</span> home
            </h1>
            <p className="max-w-xl text-lg text-muted-foreground">
              Answer a few quick questions. We&apos;ll show you exactly which gas and electricity tariff costs least, how much you&apos;d
              save, and how to switch. It takes about 2 minutes, with no sign-up.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href="/check" className={buttonVariants({ size: "lg", className: "h-12 px-6 text-base" })}>
                Find my saving <ArrowRight aria-hidden />
              </Link>
              <Link href="/how-it-works" className={buttonVariants({ variant: "outline", size: "lg", className: "h-12 px-6 text-base" })}>
                How we calculate
              </Link>
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
              <li className="flex items-center gap-1.5"><BadgeCheck className="size-4 text-saving" aria-hidden /> Real prices, never made up</li>
              <li className="flex items-center gap-1.5"><Lock className="size-4 text-saving" aria-hidden /> Answers not stored</li>
              <li className="flex items-center gap-1.5"><PiggyBank className="size-4 text-saving" aria-hidden /> Free</li>
            </ul>
          </div>

          <aside aria-label="Price cap facts" className="rounded-3xl border bg-card p-6 shadow-sm">
            <p className="text-sm text-muted-foreground">Typical yearly bill under the price cap</p>
            <p className="mt-1 text-5xl font-semibold tracking-tight tabular-nums">£{facts.latestAnnual.toLocaleString("en-GB")}</p>
            <p className="mt-1 text-sm text-muted-foreground">{facts.latestLabel}, paying by Direct Debit</p>
            {facts.change !== 0 && (
              <p className={`mt-4 rounded-xl px-3 py-2 text-sm font-medium ${facts.change > 0 ? "bg-warning-soft text-warning" : "bg-saving-soft text-saving"}`}>
                {facts.change > 0 ? "Up" : "Down"} {Math.abs(facts.change)}% on the previous quarter
              </p>
            )}
            <p className="mt-4 text-xs text-muted-foreground">
              Ofgem&apos;s typical use: {TDCV.electricitySingle.medium.toLocaleString("en-GB")} kWh electricity and {TDCV.gas.medium.toLocaleString("en-GB")} kWh gas a year.
              Your home will be different, which is why we ask.
            </p>
          </aside>
        </div>
      </section>

      <section aria-labelledby="how" className="mx-auto w-full max-w-5xl px-4 py-14">
        <h2 id="how" className="text-2xl font-semibold tracking-tight">How it works</h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-3">
          {[
            { icon: ClipboardList, title: "Tell us about your home", body: "Your postcode, home size, heating and meter. Add your bill or usage if you have it." },
            { icon: Zap, title: "We price every tariff", body: "We price each tariff for your region over the next 12 months, including announced price cap changes." },
            { icon: PiggyBank, title: "See exactly what to do", body: "Your best tariff, your saving, a step-by-step switching guide and extra ways to cut your bills." },
          ].map((s, i) => (
            <li key={s.title} className="rounded-2xl border bg-card p-5">
              <div className="flex items-center gap-3">
                <span className="flex size-9 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground">{i + 1}</span>
                <s.icon className="size-5 text-primary" aria-hidden />
              </div>
              <h3 className="mt-4 font-medium">{s.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="faq" className="border-t bg-muted/40">
        <div className="mx-auto w-full max-w-3xl px-4 py-14">
          <h2 id="faq" className="text-2xl font-semibold tracking-tight">Questions people ask</h2>
          <div className="mt-6 divide-y rounded-2xl border bg-card">
            {faqs.map((f) => (
              <details key={f.q} className="group p-5 [&_summary::-webkit-details-marker]:hidden">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {f.q}
                  <span aria-hidden className="text-muted-foreground transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
          <div className="mt-10 text-center">
            <Link href="/check" className={buttonVariants({ size: "lg", className: "h-12 px-6 text-base" })}>
              Check my home now <ArrowRight aria-hidden />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
