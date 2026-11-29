"use client";

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Info,
  Lightbulb,
  Pencil,
  RefreshCw,
  Share2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import { loadAnswers, saveDraft, loadDraft } from "@/lib/client/storage";
import { useIsClient } from "@/lib/client/use-is-client";
import { displayName } from "@/lib/engine/compare";
import { formatUkDate } from "@/lib/engine/dates";
import type { Answers } from "@/lib/engine/answers";
import type { Quote } from "@/lib/engine/quote";
import type { Tip } from "@/lib/engine/tips";
import { cn } from "cn";
import { gbp, kwh } from "./format";
import { TariffCard } from "./tariff-card";

type State =
  | { kind: "loading" }
  | { kind: "no_answers" }
  | { kind: "error"; message: string; editStep?: number }
  | { kind: "ready"; quote: Quote };

const EFFORT: Record<Tip["effort"], string> = { easy: "Easy", medium: "Some effort", bigger: "Bigger job" };

export function Results() {
  const isClient = useIsClient();
  if (!isClient) return <LoadingState />;
  return <ResultsView />;
}

/** Fetch a quote and turn every outcome into a display state. */
async function requestQuote(answers: Answers): Promise<State> {
  try {
    const res = await fetch(`${siteConfig.apiBase}/api/quote`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(answers),
    });
    if (res.status === 422) {
      const body = await res.json();
      return {
        kind: "error",
        message:
          body.error === "northern_ireland"
            ? "We only cover England, Scotland and Wales for now."
            : "We couldn't work out your energy region from that postcode. Please choose it on the postcode question.",
        editStep: 0,
      };
    }
    if (!res.ok) throw new Error(String(res.status));
    return { kind: "ready", quote: (await res.json()) as Quote };
  } catch {
    return { kind: "error", message: "We couldn't load prices just now. Please check your connection and try again." };
  }
}

function ResultsView() {
  const [state, setState] = useState<State>(() => (loadAnswers() ? { kind: "loading" } : { kind: "no_answers" }));

  useEffect(() => {
    const answers = loadAnswers();
    if (answers) requestQuote(answers).then(setState);
  }, []);

  function retry() {
    const answers = loadAnswers();
    if (!answers) return setState({ kind: "no_answers" });
    setState({ kind: "loading" });
    requestQuote(answers).then(setState);
  }

  function editAnswers(step = 0) {
    saveDraft({ ...loadDraft(), step });
  }

  if (state.kind === "loading") return <LoadingState />;
  if (state.kind === "no_answers")
    return (
      <Centered>
        <h1 className="text-2xl font-semibold">Let&apos;s start with your home</h1>
        <p className="text-muted-foreground">Answer a few quick questions and we&apos;ll show your cheapest tariff.</p>
        <Link href="/check" className={buttonVariants({ size: "lg", className: "h-12 px-5" })}>
          Start <ArrowRight aria-hidden />
        </Link>
      </Centered>
    );
  if (state.kind === "error")
    return (
      <Centered>
        <AlertTriangle className="size-8 text-warning" aria-hidden />
        <h1 className="text-2xl font-semibold">Something went wrong</h1>
        <p role="alert" className="text-muted-foreground">{state.message}</p>
        <div className="flex gap-3">
          {state.editStep !== undefined ? (
            <Link href="/check" onClick={() => editAnswers(state.editStep)} className={buttonVariants({ size: "lg", className: "h-12 px-5" })}>
              Fix my postcode
            </Link>
          ) : (
            <Button size="lg" className="h-12 px-5" onClick={retry}>
              <RefreshCw aria-hidden /> Try again
            </Button>
          )}
        </div>
      </Centered>
    );

  const q = state.quote;
  const hasGas = q.usage.gasKwh > 0;
  const recommended = q.options.find((o) => o.tariff.id === q.recommendedId);
  const others = q.options.filter((o) => o.tariff.id !== q.recommendedId);
  const eligibleOthers = others.filter((o) => o.eligibility === "eligible");
  const smartOnly = others.filter((o) => o.eligibility === "needs_smart_meter");
  const tipTotal = q.tips.reduce((s, t) => s + (t.annualSavingPounds ?? 0), 0);
  const failedSources = q.dataSources.filter((s) => !s.ok);

  async function share() {
    const amount = q.headline.annualSavingPounds;
    const url = new URL(amount > 0 ? `/share/${amount}` : "/", window.location.origin).toString();
    const text = amount > 0 ? `I could save ${gbp(amount)} a year on energy. Check your home:` : "Find the cheapest energy tariff for your home:";
    try {
      if (navigator.share) await navigator.share({ title: siteConfig.name, text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        toast.success("Link copied");
      }
    } catch {
      /* user cancelled */
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-10 px-4 py-8 sm:py-12">
      {/* Headline */}
      <section aria-labelledby="headline" className="overflow-hidden rounded-3xl border bg-card">
        <div className={cn("p-6 sm:p-8", q.headline.hasSaving ? "bg-saving-soft" : "bg-muted/50")}>
          <p className="text-sm font-medium text-muted-foreground">
            {q.region.name} · next 12 months · estimate
          </p>
          {q.headline.hasSaving ? (
            <>
              <h1 id="headline" className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                You could save <span className="text-saving tabular-nums">{gbp(q.headline.annualSavingPounds)}</span> a year
              </h1>
              <p className="mt-2 text-lg text-muted-foreground">
                That&apos;s about <strong className="text-foreground">{gbp(q.headline.monthlySavingPounds)} a month</strong> by switching to{" "}
                <strong className="text-foreground">{recommended ? displayName(recommended.tariff) : "a better deal"}</strong>.
              </p>
            </>
          ) : (
            <>
              <h1 id="headline" className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                You&apos;re already on a good deal
              </h1>
              <p className="mt-2 text-lg text-muted-foreground">
                None of the tariffs we checked beat what you pay now. The bonus savings below could still cut your bills
                {tipTotal > 0 ? ` by up to ${gbp(tipTotal)} a year` : ""}.
              </p>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-6 py-4 text-sm sm:px-8">
          <p className="text-muted-foreground">
            Compared with {q.baseline.label.toLowerCase().startsWith("your") ? "your current tariff" : "the standard price cap tariff"}:{" "}
            <strong className="text-foreground tabular-nums">{gbp(q.baseline.annualCostPounds)}</strong> a year
          </p>
          <div className="flex gap-2">
            <Link href="/check" onClick={() => editAnswers(0)} className={buttonVariants({ variant: "ghost", size: "lg" })}>
              <Pencil aria-hidden /> Edit answers
            </Link>
            <Button variant="outline" size="lg" onClick={share}>
              <Share2 aria-hidden /> Share
            </Button>
          </div>
        </div>
      </section>

      {/* Insights */}
      {q.insights.length > 0 && (
        <section aria-label="Things to know" className="space-y-3">
          {q.insights.map((i) => {
            const Icon = i.kind === "price_cap_change" ? (i.title.includes("rises") ? TrendingUp : TrendingDown) : i.kind === "no_saving" ? Info : Lightbulb;
            return (
              <div key={i.title} className="flex gap-3 rounded-2xl border bg-card p-4">
                <Icon className={cn("mt-0.5 size-5 shrink-0", i.title.includes("rises") ? "text-warning" : "text-primary")} aria-hidden />
                <div>
                  <p className="font-medium">{i.title}</p>
                  <p className="text-sm text-muted-foreground">{i.detail}</p>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {failedSources.length > 0 && (
        <p role="status" className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">
          Some live prices couldn&apos;t be loaded ({failedSources.map((s) => s.name).join(", ")}), so you may be seeing fewer tariffs than usual.
        </p>
      )}

      {/* Tariffs */}
      <section aria-labelledby="tariffs" className="space-y-4">
        <h2 id="tariffs" className="text-xl font-semibold tracking-tight">
          {recommended ? "Your best tariff" : "Tariffs we checked"}
        </h2>
        {recommended && <TariffCard option={recommended} highlight hasGas={hasGas} />}
        {eligibleOthers.length > 0 && (
          <details className="group" open={!recommended}>
            <summary className="cursor-pointer list-none rounded-xl border bg-card px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">Show {eligibleOthers.length} more {eligibleOthers.length === 1 ? "option" : "options"}</span>
              <span className="hidden group-open:inline">Other options, cheapest first</span>
            </summary>
            <div className="mt-3 space-y-3">
              {eligibleOthers.map((o) => (
                <TariffCard key={o.tariff.id} option={o} hasGas={hasGas} />
              ))}
            </div>
          </details>
        )}
        {smartOnly.length > 0 && (
          <details className="group">
            <summary className="cursor-pointer list-none rounded-xl border bg-card px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
              {smartOnly.length} more {smartOnly.length === 1 ? "tariff" : "tariffs"} you could get with a free smart meter
            </summary>
            <div className="mt-3 space-y-3">
              {smartOnly.map((o) => (
                <TariffCard key={o.tariff.id} option={o} hasGas={hasGas} />
              ))}
            </div>
          </details>
        )}
        <div className="rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
          <p>
            <strong className="text-foreground">{q.baseline.label}:</strong> {gbp(q.baseline.annualCostPounds)} a year ({gbp(q.baseline.monthlyCostPounds)}/mo).
            This is what we compare against.
          </p>
        </div>
      </section>

      {/* Switching guide */}
      <section aria-labelledby="switch" className="space-y-4">
        <h2 id="switch" className="text-xl font-semibold tracking-tight">How to switch, step by step</h2>
        <ol className="space-y-3">
          {q.switching.map((s, i) => (
            <li key={s.title} className="flex gap-4 rounded-2xl border bg-card p-4">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                {i + 1}
              </span>
              <div>
                <p className="font-medium">{s.title}</p>
                <p className="text-sm text-muted-foreground">{s.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Bonus savings */}
      <section aria-labelledby="bonus" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="bonus" className="text-xl font-semibold tracking-tight">Bonus savings</h2>
          {tipTotal > 0 && (
            <p className="text-sm text-muted-foreground">
              Up to <strong className="text-saving">{gbp(tipTotal)}</strong> a year more
            </p>
          )}
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {q.tips.map((t) => (
            <li key={t.id} className="flex flex-col rounded-2xl border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium">{t.title}</p>
                <p className={cn("shrink-0 text-right text-sm font-semibold tabular-nums", t.annualSavingPounds ? "text-saving" : "text-muted-foreground")}>
                  {t.annualSavingPounds ? `~${gbp(t.annualSavingPounds)}/yr` : "Free help"}
                </p>
              </div>
              <p className="mt-1 flex-1 text-sm text-muted-foreground">{t.description}</p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="rounded-full bg-secondary px-2.5 py-1 text-secondary-foreground">{EFFORT[t.effort]}</span>
                {t.link && (
                  <a href={t.link.url} target="_blank" rel="noopener" className="text-primary underline-offset-2 hover:underline">
                    {t.link.label}
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Savings are rough estimates based on your usage and today&apos;s rates, and some overlap, so they don&apos;t simply add up.
        </p>
      </section>

      {/* Usage + method */}
      <section aria-labelledby="method" className="space-y-4 rounded-3xl border bg-muted/30 p-6">
        <h2 id="method" className="text-xl font-semibold tracking-tight">How we worked this out</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border bg-card p-4">
            <p className="text-sm text-muted-foreground">Electricity</p>
            <p className="text-xl font-semibold tabular-nums">{kwh(q.usage.electricityKwh)} a year</p>
          </div>
          {hasGas && (
            <div className="rounded-2xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">Gas</p>
              <p className="text-xl font-semibold tabular-nums">{kwh(q.usage.gasKwh)} a year</p>
            </div>
          )}
        </div>
        <ul className="space-y-1.5 text-sm text-muted-foreground">
          {[...q.usage.explanation, ...q.assumptions].map((line) => (
            <li key={line} className="flex gap-2">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>{line}</span>
            </li>
          ))}
        </ul>
        <div className="space-y-1 text-sm">
          <p className="font-medium">Data sources</p>
          <ul className="space-y-1 text-muted-foreground">
            {q.dataSources.map((s) => (
              <li key={s.name}>
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noopener" className="underline underline-offset-2 hover:text-foreground">
                    {s.name}
                  </a>
                ) : (
                  s.name
                )}{" "}
                · {s.ok ? `updated ${formatUkDate(s.lastUpdated.slice(0, 10))}` : "unavailable"}
                {s.note ? ` · ${s.note}` : ""}
              </li>
            ))}
          </ul>
        </div>
        <Link href="/how-it-works" className="inline-block text-sm text-primary underline-offset-2 hover:underline">
          Read the full method
        </Link>
      </section>

      <p className="text-center text-xs text-muted-foreground">
        These are estimates, not regulated financial advice. Prices can change daily, so check with the supplier before you switch.
      </p>
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-20 text-center">{children}</div>;
}

function LoadingState() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-12" aria-busy="true" aria-live="polite">
      <p className="text-center text-muted-foreground">Pricing tariffs for your home…</p>
      <div className="h-44 animate-pulse rounded-3xl bg-muted" />
      <div className="h-64 animate-pulse rounded-2xl bg-muted" />
      <div className="h-40 animate-pulse rounded-2xl bg-muted" />
    </div>
  );
}
