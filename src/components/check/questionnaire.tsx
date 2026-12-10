"use client";

import {
  ArrowLeft,
  ArrowRight,
  BatteryCharging,
  Building,
  Building2,
  Car,
  CircleHelp,
  Clock,
  CreditCard,
  Flame,
  Home,
  House,
  Leaf,
  Lock,
  MapPin,
  Moon,
  PiggyBank,
  Plug,
  Receipt,
  Sun,
  Thermometer,
  Wallet,
  Warehouse,
  Zap,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { siteConfig } from "@/config/site";
import { loadDraft, saveAnswers, saveDraft, type Draft } from "@/lib/client/storage";
import { useIsClient } from "@/lib/client/use-is-client";
import { REGION_NAMES } from "@/lib/data/region-names";
import { answersSchema, type Answers } from "@/lib/engine/answers";
import { REGION_IDS, type RegionId } from "@/lib/engine/types";
import { BillStep } from "./bill-step";
import { OptionCards, ToggleCard } from "./option-cards";

type Set = (patch: Partial<Draft>, advance?: boolean) => void;

interface StepDef {
  id: string;
  title: string;
  help?: string;
  optional?: boolean;
  when?: (d: Draft) => boolean;
  valid: (d: Draft) => boolean;
  render: (d: Draft, set: Set, nav: Nav) => React.ReactNode;
  /** The step renders its own buttons. */
  customNav?: boolean;
}

interface Nav {
  /** Apply answers and go to the next question that still needs an answer. */
  jumpAhead: (patch: Partial<Draft>) => void;
}

const num = (s: string) => {
  const n = parseFloat(s.replace(/[£,\s]/g, ""));
  return Number.isFinite(n) ? n : undefined;
};

function PostcodeStep({ d, set }: { d: Draft; set: Set }) {
  const [value, setValue] = useState(d.postcode ?? "");
  const [status, setStatus] = useState<"idle" | "loading" | "error" | "ni" | "unknown">(
    d.postcode && !d.regionName && !d.regionId ? "unknown" : "idle",
  );

  async function lookup(e?: React.FormEvent) {
    e?.preventDefault();
    if (!value.trim()) return;
    setStatus("loading");
    try {
      const res = await fetch(`${siteConfig.apiBase}/api/region?postcode=${encodeURIComponent(value)}`);
      const body = await res.json();
      if (body.ok) {
        setStatus("idle");
        set({ postcode: body.postcode, regionName: body.region.name, regionId: undefined }, true);
      } else if (body.reason === "northern_ireland") setStatus("ni");
      else if (body.reason === "unknown_region") {
        setStatus("unknown");
        set({ postcode: value.trim().toUpperCase(), regionName: undefined });
      } else setStatus("error");
    } catch {
      setStatus("unknown");
      set({ postcode: value.trim().toUpperCase(), regionName: undefined });
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={lookup} className="space-y-2">
        <Label htmlFor="postcode">Postcode</Label>
        <div className="flex gap-2">
          <Input
            id="postcode"
            autoComplete="postal-code"
            autoCapitalize="characters"
            inputMode="text"
            placeholder="e.g. SW1A 2AA"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (status !== "loading") setStatus("idle");
            }}
            aria-invalid={status === "error" || status === "ni"}
            aria-describedby="postcode-msg"
            className="h-12 text-base uppercase"
            maxLength={10}
          />
          <Button type="submit" size="lg" className="h-12 px-4" disabled={status === "loading"}>
            {status === "loading" ? "Checking…" : "Find area"}
          </Button>
        </div>
      </form>
      <div id="postcode-msg" aria-live="polite" className="text-sm">
        {status === "error" && <p className="text-destructive">That doesn&apos;t look like a UK postcode. Please check it.</p>}
        {status === "ni" && (
          <p className="text-destructive">
            Sorry, we only cover England, Scotland and Wales for now. Northern Ireland has a separate energy market.
          </p>
        )}
        {d.regionName && status === "idle" && (
          <p className="flex items-center gap-2 text-muted-foreground">
            <MapPin className="size-4 text-primary" aria-hidden /> {d.postcode} is in <strong className="text-foreground">{d.regionName}</strong>
          </p>
        )}
      </div>
      {status === "unknown" && (
        <div className="space-y-2">
          <Label htmlFor="region">We couldn&apos;t place that postcode. Which area are you in?</Label>
          <select
            id="region"
            className="h-12 w-full rounded-lg border border-input bg-card px-3 text-base"
            value={d.regionId ?? ""}
            onChange={(e) => {
              const id = e.target.value as RegionId;
              set({ regionId: id, regionName: REGION_NAMES[id] }, true);
            }}
          >
            <option value="" disabled>
              Choose your region
            </option>
            {REGION_IDS.map((id) => (
              <option key={id} value={id}>
                {REGION_NAMES[id]}
              </option>
            ))}
          </select>
        </div>
      )}
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
        Standing charges and prices differ by region. We only use your postcode to find yours, and we don&apos;t store it.
      </p>
    </div>
  );
}

function CurrentDealStep({ d, set }: { d: Draft; set: Set }) {
  const [showRates, setShowRates] = useState(Boolean(d.currentRates));
  const rates = d.currentRates ?? {};
  const setRate = (k: keyof NonNullable<Draft["currentRates"]>, v: string) =>
    set({ currentRates: { ...rates, [k]: num(v) } });
  const hasGas = d.fuel === "dual";
  return (
    <div className="space-y-5">
      <OptionCards
        name="currentTariffType"
        legend="What kind of tariff are you on?"
        value={d.currentTariffType}
        onChange={(v) => set({ currentTariffType: v })}
        options={[
          { value: "variable", label: "Standard or variable", hint: "Price changes every few months", icon: Zap },
          { value: "fixed", label: "A fixed deal", hint: "Prices locked until an end date", icon: Lock },
          { value: "unknown", label: "Not sure", icon: CircleHelp },
        ]}
      />
      {d.currentTariffType === "fixed" && (
        <div className="space-y-2">
          <Label htmlFor="fixedEnd">When does it end? (optional)</Label>
          <Input
            id="fixedEnd"
            type="month"
            className="h-12 text-base"
            value={d.fixedEndMonth ?? ""}
            onChange={(e) => set({ fixedEndMonth: e.target.value || undefined })}
          />
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="supplier">Current supplier (optional)</Label>
        <Input
          id="supplier"
          className="h-12 text-base"
          placeholder="e.g. British Gas"
          maxLength={60}
          value={d.currentSupplier ?? ""}
          onChange={(e) => set({ currentSupplier: e.target.value || undefined })}
        />
      </div>
      <div className="rounded-2xl border bg-muted/40 p-4">
        <button
          type="button"
          className="flex w-full items-center justify-between text-left font-medium"
          aria-expanded={showRates}
          onClick={() => setShowRates((s) => !s)}
        >
          Know your exact rates? Add them for a precise comparison
          <span aria-hidden className="text-muted-foreground">{showRates ? "–" : "+"}</span>
        </button>
        {showRates && (
          <div className="mt-4 grid grid-cols-2 gap-3">
            <p className="col-span-2 text-sm text-muted-foreground">They&apos;re on your bill or in your supplier&apos;s app, including VAT.</p>
            {(
              [
                ["electricityUnitP", "Electricity unit rate", "p/kWh"],
                ["electricityStandingP", "Electricity standing charge", "p/day"],
                ...(hasGas
                  ? ([
                      ["gasUnitP", "Gas unit rate", "p/kWh"],
                      ["gasStandingP", "Gas standing charge", "p/day"],
                    ] as const)
                  : []),
              ] as const
            ).map(([k, label, unit]) => (
              <div key={k} className="space-y-1.5">
                <Label htmlFor={k} className="text-sm">
                  {label} <span className="text-muted-foreground">({unit})</span>
                </Label>
                <Input
                  id={k}
                  inputMode="decimal"
                  className="h-11 text-base"
                  defaultValue={rates[k] ?? ""}
                  onChange={(e) => setRate(k, e.target.value)}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function UsageStep({ d, set }: { d: Draft; set: Set }) {
  const mode = d.usage?.mode;
  const hasGas = d.fuel === "dual";
  return (
    <div className="space-y-5">
      <OptionCards
        name="usageMode"
        legend="How would you like to tell us your usage?"
        value={mode}
        onChange={(v) => {
          if (v === "unknown") set({ usage: { mode: "unknown" } }, true);
          else if (v === "kwh") set({ usage: { mode: "kwh", electricityKwh: 0 } as Draft["usage"] });
          else set({ usage: { mode: "bill", monthlyPounds: 0 } as Draft["usage"] });
        }}
        options={[
          { value: "kwh", label: "I know my yearly kWh", hint: "Most accurate. It's on your annual statement.", icon: Zap },
          { value: "bill", label: "I know my monthly bill", hint: "What you pay each month, in £", icon: Receipt },
          { value: "unknown", label: "I don't know", hint: "We'll estimate it from your home", icon: CircleHelp },
        ]}
      />
      {mode === "kwh" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ekwh">Electricity (kWh a year)</Label>
            <Input
              id="ekwh"
              inputMode="numeric"
              className="h-12 text-base"
              placeholder="e.g. 2,700"
              defaultValue={d.usage?.mode === "kwh" && d.usage.electricityKwh ? d.usage.electricityKwh : ""}
              onChange={(e) => set({ usage: { ...(d.usage as Extract<Answers["usage"], { mode: "kwh" }>), mode: "kwh", electricityKwh: num(e.target.value) ?? 0 } })}
            />
          </div>
          {hasGas && (
            <div className="space-y-1.5">
              <Label htmlFor="gkwh">Gas (kWh a year)</Label>
              <Input
                id="gkwh"
                inputMode="numeric"
                className="h-12 text-base"
                placeholder="e.g. 9,500"
                defaultValue={d.usage?.mode === "kwh" && d.usage.gasKwh ? d.usage.gasKwh : ""}
                onChange={(e) => set({ usage: { ...(d.usage as Extract<Answers["usage"], { mode: "kwh" }>), mode: "kwh", gasKwh: num(e.target.value) } })}
              />
            </div>
          )}
        </div>
      )}
      {mode === "bill" && (
        <div className="space-y-1.5">
          <Label htmlFor="bill">Monthly bill{hasGas ? " (gas and electricity together)" : ""}</Label>
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">£</span>
            <Input
              id="bill"
              inputMode="decimal"
              className="h-12 pl-7 text-base"
              placeholder="e.g. 140"
              defaultValue={d.usage?.mode === "bill" && d.usage.monthlyPounds ? d.usage.monthlyPounds : ""}
              onChange={(e) => set({ usage: { mode: "bill", monthlyPounds: num(e.target.value) ?? 0 } })}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function ExtrasStep({ d, set }: { d: Draft; set: Set }) {
  return (
    <div className="space-y-2.5">
      <ToggleCard label="Electric vehicle" hint="Charged at home" icon={Car} checked={!!d.ev} onChange={(v) => set({ ev: v, evMiles: v ? (d.evMiles ?? "medium") : undefined })} />
      {d.ev && (
        <div className="ml-2 border-l-2 border-primary/30 pl-4">
          <OptionCards
            name="evMiles"
            legend="Roughly how many miles a year?"
            value={d.evMiles}
            onChange={(v) => set({ evMiles: v })}
            columns={3}
            options={[
              { value: "low", label: "Under 5k", hint: "miles a year" },
              { value: "medium", label: "5k–10k", hint: "miles a year" },
              { value: "high", label: "Over 10k", hint: "miles a year" },
            ]}
          />
        </div>
      )}
      <ToggleCard label="Solar panels" icon={Sun} checked={!!d.solar} onChange={(v) => set({ solar: v })} />
      <ToggleCard label="Home battery" icon={BatteryCharging} checked={!!d.battery} onChange={(v) => set({ battery: v })} />
    </div>
  );
}

const STEPS: StepDef[] = [
  {
    id: "bill",
    title: "Got a recent energy bill?",
    help: "Upload it and we'll fill in most of the answers for you, with your real usage and rates.",
    customNav: true,
    valid: (d) => !!d.billFound?.length || !!d.billSkipped,
    render: (d, set, nav) => (
      <BillStep
        draft={d}
        onApply={(patch) => set({ ...patch, billSkipped: false })}
        onSkip={() => nav.jumpAhead({ billSkipped: true })}
        onContinue={() => nav.jumpAhead({})}
      />
    ),
  },
  {
    id: "postcode",
    title: "What's your postcode?",
    valid: (d) => !!d.postcode && (!!d.regionName || !!d.regionId),
    render: (d, set) => <PostcodeStep d={d} set={set} />,
  },
  {
    id: "homeType",
    title: "What type of home do you live in?",
    valid: (d) => !!d.homeType,
    render: (d, set) => (
      <OptionCards
        name="homeType"
        legend="Home type"
        value={d.homeType}
        onChange={(v) => set({ homeType: v }, true)}
        columns={2}
        options={[
          { value: "flat", label: "Flat", icon: Building2 },
          { value: "terraced", label: "Terraced", icon: Building },
          { value: "semi", label: "Semi-detached", icon: House },
          { value: "detached", label: "Detached", icon: Home },
          { value: "bungalow", label: "Bungalow", icon: Warehouse },
        ]}
      />
    ),
  },
  {
    id: "bedrooms",
    title: "How many bedrooms?",
    valid: (d) => !!d.bedrooms,
    render: (d, set) => (
      <OptionCards
        name="bedrooms"
        legend="Bedrooms"
        value={d.bedrooms}
        onChange={(v) => set({ bedrooms: v }, true)}
        columns={3}
        options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: n === 5 ? "5+" : String(n) }))}
      />
    ),
  },
  {
    id: "occupants",
    title: "How many people live there?",
    valid: (d) => !!d.occupants,
    render: (d, set) => (
      <OptionCards
        name="occupants"
        legend="People"
        value={d.occupants}
        onChange={(v) => set({ occupants: v }, true)}
        columns={3}
        options={[1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: n === 6 ? "6+" : String(n) }))}
      />
    ),
  },
  {
    id: "fuel",
    title: "Which energy does your home use?",
    valid: (d) => !!d.fuel,
    render: (d, set) => (
      <OptionCards
        name="fuel"
        legend="Fuel"
        value={d.fuel}
        onChange={(v) =>
          set({ fuel: v, heating: v !== "dual" && d.heating === "gas_boiler" ? undefined : d.heating, usage: v !== d.fuel ? undefined : d.usage }, true)
        }
        options={[
          { value: "dual", label: "Gas and electricity", icon: Flame },
          { value: "electric_only", label: "Electricity only", icon: Plug },
          { value: "other", label: "Electricity plus oil, LPG or other", hint: "We'll compare your electricity", icon: CircleHelp },
        ]}
      />
    ),
  },
  {
    id: "heating",
    title: "How do you heat your home?",
    valid: (d) => !!d.heating,
    render: (d, set) => (
      <OptionCards
        name="heating"
        legend="Heating"
        value={d.heating}
        onChange={(v) => set({ heating: v, multiRate: v === "storage_heaters" && !d.multiRate ? "multi" : d.multiRate }, true)}
        options={[
          ...(d.fuel === "dual" ? [{ value: "gas_boiler" as const, label: "Gas boiler", icon: Flame }] : []),
          { value: "heat_pump", label: "Heat pump", icon: Thermometer },
          { value: "storage_heaters", label: "Electric storage heaters", icon: Moon },
          { value: "other_electric", label: "Other electric heaters", icon: Plug },
          { value: "other", label: "Something else", hint: "Oil, LPG, wood, heat network…", icon: CircleHelp },
        ]}
      />
    ),
  },
  {
    id: "meter",
    title: "Do you have a smart meter?",
    help: "Smart meters send readings automatically, and usually come with an in-home display.",
    optional: true,
    valid: (d) => !!d.meter,
    render: (d, set) => (
      <OptionCards
        name="meter"
        legend="Meter"
        value={d.meter}
        onChange={(v) => set({ meter: v }, true)}
        options={[
          { value: "smart", label: "Yes, a smart meter", icon: Zap },
          { value: "standard", label: "No, a standard meter", hint: "I read it myself or someone comes round", icon: Clock },
          { value: "unknown", label: "Not sure", icon: CircleHelp },
        ]}
      />
    ),
  },
  {
    id: "multiRate",
    title: "Do you pay a cheaper rate at night?",
    help: "Economy 7 and similar meters have day and night rates. Your bill will show two electricity rates.",
    optional: true,
    valid: (d) => !!d.multiRate,
    render: (d, set) => (
      <OptionCards
        name="multiRate"
        legend="Multi-rate meter"
        value={d.multiRate}
        onChange={(v) => set({ multiRate: v }, true)}
        options={[
          { value: "single", label: "No, one rate all day", icon: Sun },
          { value: "multi", label: "Yes, Economy 7 or similar", icon: Moon },
          { value: "unknown", label: "Not sure", icon: CircleHelp },
        ]}
      />
    ),
  },
  {
    id: "payment",
    title: "How do you pay for your energy?",
    valid: (d) => !!d.payment,
    render: (d, set) => (
      <OptionCards
        name="payment"
        legend="Payment method"
        value={d.payment}
        onChange={(v) => set({ payment: v }, true)}
        options={[
          { value: "direct_debit", label: "Monthly Direct Debit", icon: CreditCard },
          { value: "standard_credit", label: "When I get my bill", hint: "Cash, cheque or card on receipt", icon: Receipt },
          { value: "prepayment", label: "Prepayment meter", hint: "Top up with a key, card or app", icon: Wallet },
        ]}
      />
    ),
  },
  {
    id: "current",
    title: "Tell us about your current deal",
    help: "Optional, but it makes your comparison more accurate.",
    optional: true,
    valid: () => true,
    render: (d, set) => <CurrentDealStep d={d} set={set} />,
  },
  {
    id: "usage",
    title: "How much energy do you use?",
    valid: (d) =>
      !!d.usage &&
      (d.usage.mode === "unknown" ||
        (d.usage.mode === "kwh" && d.usage.electricityKwh >= 100) ||
        (d.usage.mode === "bill" && d.usage.monthlyPounds >= 10)),
    render: (d, set) => <UsageStep d={d} set={set} />,
  },
  {
    id: "usagePattern",
    title: "When is someone usually at home?",
    valid: (d) => !!d.usagePattern,
    render: (d, set) => (
      <OptionCards
        name="usagePattern"
        legend="Usage pattern"
        value={d.usagePattern}
        onChange={(v) => set({ usagePattern: v }, true)}
        options={[
          { value: "evenings", label: "Mostly evenings and weekends", icon: Moon },
          { value: "daytime_home", label: "At home most of the day", icon: Sun },
          { value: "work_from_home", label: "Someone works from home", icon: Home },
        ]}
      />
    ),
  },
  {
    id: "extras",
    title: "Do you have any of these?",
    help: "Tick any that apply. They can unlock special tariffs.",
    valid: () => true,
    render: (d, set) => <ExtrasStep d={d} set={set} />,
  },
  {
    id: "priority",
    title: "What matters most to you?",
    valid: (d) => !!d.priority,
    render: (d, set) => (
      <OptionCards
        name="priority"
        legend="Priority"
        value={d.priority}
        onChange={(v) => set({ priority: v }, true)}
        options={[
          { value: "cheapest", label: "The cheapest price", icon: PiggyBank },
          { value: "fixed", label: "Price certainty", hint: "A fixed deal so bills can't jump", icon: Lock },
          { value: "green", label: "Green energy", icon: Leaf },
        ]}
      />
    ),
  },
  {
    id: "benefits",
    title: "Does anyone at home get a means-tested benefit?",
    help: "For example Universal Credit or Pension Credit. Optional: we only use it to show help you may qualify for, and we never store it.",
    optional: true,
    valid: (d) => !!d.benefits,
    render: (d, set) => (
      <OptionCards
        name="benefits"
        legend="Benefits"
        value={d.benefits}
        onChange={(v) => set({ benefits: v }, true)}
        options={[
          { value: "yes", label: "Yes" },
          { value: "no", label: "No" },
          { value: "prefer_not", label: "Prefer not to say" },
        ]}
      />
    ),
  },
];

/** Fill sensible defaults for skipped optional questions and validate. */
export function finalise(d: Draft) {
  const { step: _step, regionName: _rn, billFound: _bf, billNotes: _bn, billSkipped: _bs, ...rest } = d;
  void [_step, _rn, _bf, _bn, _bs];
  const rates = rest.currentRates && Object.values(rest.currentRates).some((v) => v !== undefined) ? rest.currentRates : undefined;
  return answersSchema.safeParse({
    meter: "unknown",
    multiRate: "unknown",
    currentTariffType: "unknown",
    ev: false,
    solar: false,
    battery: false,
    ...rest,
    currentRates: rates,
    evMiles: rest.ev ? (rest.evMiles ?? "medium") : undefined,
  });
}

export function Questionnaire() {
  // Session storage only exists in the browser, so mount the form client-side.
  const isClient = useIsClient();
  if (!isClient) return <div className="h-96" aria-busy="true" />;
  return <QuestionnaireForm />;
}

function QuestionnaireForm() {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => loadDraft());
  const [index, setIndex] = useState(() => loadDraft().step ?? 0);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  const steps = useMemo(() => STEPS.filter((s) => !s.when || s.when(draft)), [draft]);
  const step = steps[Math.min(index, steps.length - 1)];
  const isLast = index >= steps.length - 1;

  useEffect(() => {
    saveDraft({ ...draft, step: index });
  }, [draft, index]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [index]);

  function submit(d: Draft) {
    const parsed = finalise(d);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      const stepIdx = steps.findIndex((s) => s.id === String(first.path[0]) || (first.path[0] === "usage" && s.id === "usage"));
      setError("Please check this answer.");
      if (stepIdx >= 0) setIndex(stepIdx);
      return;
    }
    saveAnswers(parsed.data);
    router.push("/results");
  }

  const set: Set = (patch, advance) => {
    setError(null);
    const next = { ...draft, ...patch };
    setDraft(next);
    if (advance && step.valid(next)) {
      if (isLast) submit(next);
      else setIndex(index + 1);
    }
  };

  const nav: Nav = {
    jumpAhead: (patch) => {
      setError(null);
      const next = { ...draft, ...patch };
      setDraft(next);
      // Questions the bill already answered are skipped; Back still reaches them.
      const remaining = steps.findIndex((s, k) => k > index && !s.valid(next));
      if (remaining === -1) submit(next);
      else setIndex(remaining);
    },
  };

  const progress = Math.round((index / steps.length) * 100);
  const canContinue = step.valid(draft);

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-6 sm:py-10">
      <div className="mb-6 space-y-2">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Question {index + 1} of {steps.length}
          </span>
          <span>{progress}%</span>
        </div>
        <div
          role="progressbar"
          aria-label="Progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="h-2 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.max(4, progress)}%` }} />
        </div>
      </div>

      <section aria-labelledby="q-title" className="space-y-5">
        <div className="space-y-1.5">
          <h1 id="q-title" ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none sm:text-3xl">
            {step.title}
          </h1>
          {step.help && <p className="text-muted-foreground">{step.help}</p>}
        </div>

        <div key={step.id} className="animate-in fade-in-0 slide-in-from-right-2 duration-200">
          {step.render(draft, set, nav)}
        </div>

        <p aria-live="assertive" className="min-h-5 text-sm text-destructive">
          {error}
        </p>

        <div className={step.customNav ? "hidden" : "flex items-center gap-3 pt-2"}>
          {index > 0 && (
            <Button variant="outline" size="lg" className="h-12 px-4" onClick={() => setIndex((i) => Math.max(0, i - 1))}>
              <ArrowLeft aria-hidden /> Back
            </Button>
          )}
          <div className="flex-1" />
          {step.optional && !canContinue && (
            <Button variant="ghost" size="lg" className="h-12" onClick={() => (isLast ? submit(draft) : setIndex((i) => i + 1))}>
              Skip
            </Button>
          )}
          <Button
            size="lg"
            className="h-12 px-5 text-base"
            disabled={!canContinue}
            onClick={() => (isLast ? submit(draft) : setIndex((i) => i + 1))}
          >
            {isLast ? "See my results" : "Continue"} <ArrowRight aria-hidden />
          </Button>
        </div>
      </section>
    </div>
  );
}
