import { ChevronDown, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { displayName, type RankedTariff } from "@/lib/engine/compare";
import { cn } from "cn";
import { gbp } from "./format";

const BADGE_LABEL: Record<RankedTariff["badges"][number], string> = {
  cheapest: "Cheapest",
  recommended: "Best for you",
  fixed: "Fixed price",
  green: "Green",
  ev: "EV tariff",
  smart_meter: "Smart meter",
  estimate: "Includes estimate",
};

export function RateList({ r }: { r: RankedTariff["ratesToday"] }) {
  const rows: [string, string][] = [];
  if (r.electricityUnitP !== undefined)
    rows.push([r.electricityOffPeakP !== undefined ? "Electricity peak" : "Electricity", `${r.electricityUnitP}p/kWh`]);
  if (r.electricityOffPeakP !== undefined)
    rows.push([`Off-peak${r.offPeakWindow ? ` (${r.offPeakWindow})` : ""}`, `${r.electricityOffPeakP}p/kWh`]);
  if (r.electricityStandingP !== undefined) rows.push(["Electricity standing charge", `${r.electricityStandingP}p/day`]);
  if (r.gasUnitP !== undefined) rows.push(["Gas", `${r.gasUnitP}p/kWh`]);
  if (r.gasStandingP !== undefined) rows.push(["Gas standing charge", `${r.gasStandingP}p/day`]);
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="text-right tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function TariffCard({ option, highlight, hasGas }: { option: RankedTariff; highlight?: boolean; hasGas: boolean }) {
  const t = option.tariff;
  const saving = option.annualSavingPounds;
  const link = t.affiliate?.url;
  return (
    <article
      className={cn("rounded-2xl border bg-card p-5", highlight && "border-primary shadow-sm ring-1 ring-primary/30")}
      aria-label={displayName(t)}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <h3 className="font-semibold leading-snug">{displayName(t)}</h3>
          <p className="text-sm text-muted-foreground">
            {t.supplier}
            {t.type === "fixed" && t.termMonths ? ` · Fixed ${t.termMonths} months` : t.isPriceCap ? "" : " · Variable"}
          </p>
          {option.badges.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {option.badges.map((b) => (
                <Badge
                  key={b}
                  variant={b === "recommended" || b === "cheapest" ? "default" : "secondary"}
                  className={cn(b === "estimate" && "bg-warning-soft text-warning")}
                >
                  {BADGE_LABEL[b]}
                </Badge>
              ))}
            </div>
          )}
        </div>
        <div className="sm:text-right">
          <p className="text-2xl font-semibold tabular-nums">{gbp(option.annualCostPounds)}</p>
          <p className="text-sm text-muted-foreground">a year · {gbp(option.monthlyCostPounds)}/mo</p>
          {!t.isPriceCap || saving !== 0 ? (
            <p className={cn("mt-1 text-sm font-medium tabular-nums", saving > 0 ? "text-saving" : "text-muted-foreground")}>
              {saving > 0 ? `Save ${gbp(saving)}/yr` : saving < 0 ? `${gbp(-saving)}/yr more` : "Same cost"}
            </p>
          ) : null}
        </div>
      </div>

      {option.eligibilityNote && <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">{option.eligibilityNote}</p>}

      <ul className="mt-4 space-y-1.5 text-sm">
        {option.explanation.map((e) => (
          <li key={e} className="flex gap-2">
            <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/60" />
            <span>{e}</span>
          </li>
        ))}
      </ul>

      <details className="group mt-4 rounded-xl border bg-muted/30 px-4 py-3">
        <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium [&::-webkit-details-marker]:hidden">
          Today&apos;s rates (incl. VAT)
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="mt-3 space-y-3">
          <RateList r={option.ratesToday} />
          <p className="text-xs text-muted-foreground">
            Cost breakdown for 12 months: electricity {gbp(option.cost.electricityP / 100)}
            {hasGas ? `, gas ${gbp(option.cost.gasP / 100)}` : ""} (including {gbp(option.cost.standingChargesP / 100)} of standing
            charges).
          </p>
        </div>
      </details>

      {link && !t.isPriceCap && option.eligibility === "eligible" && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <a
            href={link}
            target="_blank"
            rel={t.affiliate?.commission ? "sponsored noopener" : "noopener"}
            className={buttonVariants({ variant: highlight ? "default" : "outline", size: "lg", className: "h-11 px-4" })}
          >
            Go to {t.supplier} <ExternalLink aria-hidden />
          </a>
          <span className="text-xs text-muted-foreground">
            {t.affiliate?.commission ? "We may earn a fee if you switch. It never affects the ranking." : "We don't earn anything from this link."}
          </span>
        </div>
      )}
    </article>
  );
}
