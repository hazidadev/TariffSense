# TariffSense

TariffSense finds the cheapest gas and electricity tariff for a UK home. The user answers a short questionnaire. The app then:

- ranks tariffs by their 12-month cost for that household
- shows the saving in £ per year and per month
- gives a step-by-step switching guide
- suggests personalised bonus savings

The product name is a placeholder. Change it in `src/config/site.ts`.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # 54 unit tests (engine + data adapters)
npm run lint && npm run typecheck
npm run build && npm start
```

Everything works without environment variables except bill upload, which needs `ANTHROPIC_API_KEY` (see `.env.example`). Without the key, the upload screen tells users to answer the questions instead.

> Behind a corporate/sandbox proxy, Node's `fetch` ignores `HTTPS_PROXY`. Run with `NODE_USE_ENV_PROXY=1` (Node ≥ 22.21).

### Refreshing Ofgem data (after each quarterly price cap announcement)

```bash
npm run data:ofgem
```

This scrapes Ofgem's regional price cap tables (all payment methods, single-rate, multi-rate and gas) and its postcode-to-region table into `src/data/ofgem/`. Commit the result. Then check `npm test` still passes: one test checks the data reproduces Ofgem's headline typical bill.

## Architecture

```
Browser (PWA)                         Server (Next.js on Vercel)
─────────────                         ───────────────────────────
/check  questionnaire  ──answers──▶  POST /api/quote
   (sessionStorage only)                 │ validate (zod)
/results ◀──────── Quote JSON ──────────┤ resolve region (Ofgem table → Octopus GSP API fallback)
                                         │ getTariffData()  ── adapters (parallel, failure-tolerant)
                                         │     ├─ Ofgem price cap (shipped JSON, quarterly)
                                         │     ├─ Octopus public API (live, cached 1h)
                                         │     ├─ Manual tariffs (JSON now, Supabase in Phase 2)
                                         │     └─ Affiliate feed (placeholder)
                                         └ buildQuote()  ── pure TypeScript engine
```

### The savings engine (`src/lib/engine`, pure TypeScript, no framework code)

| File | What it does |
| --- | --- |
| `answers.ts` | Questionnaire schema (zod), shared by the UI, the API and the engine |
| `constants.ts` | Ofgem typical consumption values, the VAT schedule, and every modelling assumption in one place |
| `usage.ts` | Estimates kWh in this order: the user's kWh, then their bill (inverted at cap rates), then Ofgem values adjusted for the home. Also handles EV, heat pump and storage heaters, and the time-of-use split |
| `cost.ts` | Day-by-day cost over the next 365 days: standing charge + kWh × rate, with VAT per day. Builds the price cap pseudo-tariff. Projects variable tariffs with announced cap changes |
| `compare.ts` | Eligibility rules (EV, smart meter, Economy 7, prepayment), ranking, plain-English explanations |
| `tips.ts` | Personalised bonus savings with £ estimates, sorted by saving and then effort |
| `switching.ts` | Tailored step-by-step switching guide |
| `quote.ts` | Orchestrates the above. Adds insights (cap changes, smart-meter unlocks, fixed deal ending) |

Key modelling decisions:
- Rates are stored **excluding VAT**, and VAT is applied per day. Electricity has 0% VAT from 1 Oct 2026 to 30 Jun 2027, then 5%, so this matters within the 12-month window.
- Ofgem announces the cap a quarter ahead, so the next quarter's rise is priced in. This is why fixing can win today.
- Variable tariffs follow the cap. After the last announced quarter, rates are carried forward and labelled as an estimate.
- If the user is on a fixed deal ending within the window, it rolls onto the price cap after the end date.
- A switch is only recommended if it saves money.
- No tariff price is ever invented. Every price comes from Ofgem, a supplier API, or a manual entry that must have a `sourceUrl`.

### Bill upload (`src/app/api/bill`, `src/lib/bill`)

The first question lets people upload a bill (PDF or photo). Photos are shrunk in the browser first. Claude (`claude-opus-5-5`, structured output) reads the tariff details, and `billToPatch` turns them into questionnaire answers. Values outside sensible ranges are dropped, and the bill file isn't stored. Questions the bill answered are skipped, but the user can go Back to check them.

### Data adapters (`src/lib/data`)

To add a source, implement `TariffAdapter` (`adapters/types.ts`) and register it in `provider.ts`. If one source fails, the others are still used, and the UI says which source failed.

## Folder structure

```
scripts/update-ofgem-data.ts   quarterly Ofgem refresh
src/
  app/                         pages, API routes, manifest, sitemap, OG image
    api/quote, api/region
    check, results, share/[amount], how-it-works, privacy, terms, offline
  components/
    check/                     questionnaire + accessible option cards
    results/                   results view, tariff card
    site/                      header, footer, theme, consent banner, SW register
    ui/                        shadcn/ui
  config/site.ts               name, URLs, API base (for Capacitor)
  data/                        ofgem/*.json, manual-tariffs.json
  lib/
    engine/                    savings engine + tests
    data/                      adapters, region lookup, provider + tests
    client/                    browser storage, consent
    supabase/                  optional clients (Phase 2)
public/sw.js, public/icons/    PWA
supabase/migrations/           database schema
```

## Database schema (`supabase/migrations/0001_init.sql`)

- `profiles`: saved questionnaire answers per user, plus a snapshot of the last quote.
- `alerts`: per-profile alert settings (`cheaper_tariff`, `price_cap_change`, `fixed_deal_ending`).
- `manual_tariffs`: admin-entered tariffs, replacing the JSON file.
- `admins`
- `subscriptions`: premium.

Row-level security means users only ever see their own rows.

## Build phases

1. **Phase 1, MVP (done).**
   - Landing page and questionnaire, leading to results, a switching guide and bonus savings. No account needed.
   - Live Octopus prices, regional Ofgem cap rates, and a manual-tariff file.
   - Installable PWA with offline page. Light/dark mode. Share card with OG image.
   - Privacy and terms pages, cookie consent. Tests.
2. **Phase 2, accounts and alerts.**
   - Supabase magic-link auth and saved profiles.
   - Admin panel for `manual_tariffs`. This will replace the JSON adapter with a Supabase one.
   - Scheduled job (Vercel Cron) that re-quotes saved profiles and emails alerts (e.g. Resend).
   - "Delete my data" button.
3. **Phase 3, monetisation and coverage.**
   - Comparison/affiliate feed adapter, with commission labelling already built in.
   - Premium subscription (Stripe).
   - Bill photo/PDF upload to auto-fill usage. The `usage` answer already has a slot for this.
   - Seasonal usage profile.
4. **Phase 4, native apps.**
   - Wrap the app with Capacitor. Set `NEXT_PUBLIC_API_BASE` to the deployed URL so the bundled app calls the hosted API.

## Known limitations

- Live supplier prices currently come from **Octopus Energy only**. This is the only major supplier with a public price API. Other suppliers will come through manual entries or a paid feed (Phase 2/3). The UI and `/how-it-works` say this openly.
- Usage is spread evenly across the year, as Ofgem's typical bills are.
- Bonus-tip percentages are labelled estimates (see `TIP_ASSUMPTIONS`).
- Northern Ireland isn't covered, because it's a separate market. Users there get a clear message.
