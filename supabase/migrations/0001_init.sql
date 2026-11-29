-- TariffSense schema (Phase 2: accounts, saved profiles, alerts, admin-managed tariffs).
-- Apply with: supabase db push   (or paste into the Supabase SQL editor)

-- Saved household profiles (the questionnaire answers), one or more per user.
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  label text not null default 'My home',
  answers jsonb not null,            -- validated against answersSchema in the app; never includes the benefits answer
  region_id text not null check (region_id ~ '^[A-HJ-NP]$'),
  last_quote jsonb,                  -- snapshot of the last result, for "your saving has changed" alerts
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_user_idx on public.profiles (user_id);

-- Alert preferences per profile.
create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('cheaper_tariff', 'price_cap_change', 'fixed_deal_ending')),
  min_saving_pounds integer not null default 50,
  enabled boolean not null default true,
  last_sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (profile_id, kind)
);

-- Tariffs entered by admins (replaces src/data/manual-tariffs.json). Prices in pence INCLUDING VAT as published.
create table public.manual_tariffs (
  id text primary key,
  data jsonb not null,               -- validated against manualTariffSchema in the app
  source_url text not null,
  active boolean not null default true,
  updated_by uuid references auth.users (id),
  updated_at timestamptz not null default now()
);

-- Admins are listed explicitly.
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- Premium subscriptions (Phase 3, filled by a payment-provider webhook).
create table public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status text not null check (status in ('active', 'trialing', 'past_due', 'canceled')),
  provider_customer_id text,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

-- Row level security: users only ever see their own rows.
alter table public.profiles enable row level security;
alter table public.alerts enable row level security;
alter table public.manual_tariffs enable row level security;
alter table public.admins enable row level security;
alter table public.subscriptions enable row level security;

create policy "own profiles" on public.profiles for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own alerts" on public.alerts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "read own subscription" on public.subscriptions for select using (auth.uid() = user_id);
create policy "anyone reads active manual tariffs" on public.manual_tariffs for select using (active);
create policy "admins manage manual tariffs" on public.manual_tariffs for all
  using (exists (select 1 from public.admins a where a.user_id = auth.uid()))
  with check (exists (select 1 from public.admins a where a.user_id = auth.uid()));
create policy "admins see admins" on public.admins for select using (auth.uid() = user_id);

-- Keep updated_at fresh.
create function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger manual_tariffs_touch before update on public.manual_tariffs for each row execute function public.touch_updated_at();
