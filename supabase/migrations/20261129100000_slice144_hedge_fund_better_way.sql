-- Slice 144 — the hedge-fund "better way": shareable deal
-- portfolios, a fund-ready checklist, fund volume criteria, and
-- an acquisition-contact role on the cash-buyers CRM.
--
-- WHAT EACH PART IS FOR
--   (a) public.portfolios — a wholesaler's named bundle of their
--       own published deals, shared by an unguessable link
--       (share_token). is_published = false (the default) means
--       the portfolio is reachable ONLY by that private link;
--       is_published = true means the wholesaler explicitly
--       published it AND it may be listed — listing itself is
--       the UI worker's job, and nothing here lists anything.
--       The token is stored here; the token-gated read route
--       (app/api/portfolio/[token]/route.ts) is built by the UI
--       worker. No anon grant and no public policy on this
--       table: the route is the only public path, and it returns
--       public-safe deal fields only (city/state/ZIP, asking
--       price, ARV when set, fund-ready badge — NEVER street
--       address or seller contact).
--   (b) public.portfolio_deals — the portfolio ↔ published-deal
--       join. deal_id is uuid with a real FK: verified from
--       migration 20261117130000, public.published_deals.id is
--       `uuid primary key default gen_random_uuid()`. One deal
--       appears once per portfolio (UNIQUE(portfolio_id,
--       deal_id)). Ownership is checked through the portfolio
--       (the join row has no owner of its own).
--   (c) Fund-ready checklist on public.published_deals — five
--       booleans the wholesaler ticks BY HAND in the UI, all
--       false by default, plus fund_ready_completed_at (NULL
--       until the checklist is complete). NO deal is ever
--       fund-ready until the wholesaler completes the checklist
--       by hand; the platform never auto-checks, never verifies
--       title or ARV (see lib/fund-ready.ts for the badge copy).
--   (d) Fund volume criteria on public.wholesaler_buy_boxes —
--       homes_per_month ONLY (integer, NULL, > 0 when set).
--       DEVIATION FROM THE BRIEF (verified against the real
--       columns): the brief said county/price/property-type
--       columns already exist as `counties`,
--       `price_min`/`price_max`, `property_types`. They do not
--       exist under those names. The real columns are `markets`
--       text[] (county names — see lib/buy-box.ts: "markets are
--       county names"), `min_price`/`max_price` numeric
--       (migration 20261117124100), and `property_types` text[]
--       (same migration). No county/price/property-type columns
--       were added here; the fund feed reuses markets +
--       min_price/max_price + property_types as they exist.
--   (e) public.cash_buyers gains contact_role text NULL only
--       (e.g. "Acquisitions Manager"). Verified before writing:
--       the live columns are name, company, email, phone,
--       target_counties, max_budget, min_beds, property_types,
--       pof_verified, notes (migration 20261115160000) plus
--       buyer_type (migration 20261128140000, Slice 142),
--       sms_opt_out (migration 20261119140000, Slice 134) and
--       whatsapp_opt_out (migration 20261129090000, Slice 143).
--       No contact_role existed, and no fund-name or criteria
--       columns were added: company, target_counties and
--       max_budget already serve them. A cash_buyers row of type
--       hedge_fund is private to its owner under the existing
--       owner-only RLS, NEVER appears on the public /buyers
--       directory (that directory reads published
--       wholesaler_buy_boxes only), and is NEVER blasted
--       (Slice 142 rule — hedge funds buy through their own
--       acquisition team, never from a blast).
--
-- REAL ONLY: no fund, contact, or portfolio is seeded or
-- invented anywhere in this file. No named fund appears.
-- No money is pre-filled. Nothing here sends email or messages.
-- Portfolios are shared by explicit human tap only (the owner
-- copies/sends the link); nothing here publishes or shares
-- anything by itself.
--
-- RLS + GRANTS ARE IN THIS FILE (the Nov 17 lesson): tables
-- created by migrations get NO data grants by default. The RLS
-- policies remain the real gate; no policy uses USING(true) or
-- WITH CHECK(true). Policies are dropped before creation and
-- the updated_at trigger reuses public.set_updated_at() from
-- migration 20261115090000 — no second function.
-- public.is_operator() (same migration) gates operator reads.
--
-- Idempotent: IF NOT EXISTS / IF EXISTS / pg_constraint guards
-- throughout, so re-running this file is safe.

-- (a) Portfolios.
create table if not exists public.portfolios (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  share_token uuid not null default gen_random_uuid(),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint portfolios_share_token_unique unique (share_token)
);

alter table public.portfolios enable row level security;

create index if not exists idx_portfolios_owner
  on public.portfolios (owner_id);

drop trigger if exists portfolios_set_updated_at on public.portfolios;
create trigger portfolios_set_updated_at
  before update on public.portfolios
  for each row execute function public.set_updated_at();

-- Owner-only: one ALL policy — the owner reads, inserts,
-- updates, and deletes only their own portfolios.
drop policy if exists "owner manages own portfolios" on public.portfolios;
create policy "owner manages own portfolios"
  on public.portfolios
  for all
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- The operator reads every portfolio (support and oversight
-- only — the operator never edits another office's rows).
drop policy if exists "operator reads all portfolios" on public.portfolios;
create policy "operator reads all portfolios"
  on public.portfolios
  for select
  to authenticated
  using (public.is_operator());

-- Grants (see header — without these the app cannot touch the
-- table at all, RLS policies notwithstanding). No anon grant:
-- the token route is the only public path.
grant select, insert, update, delete on public.portfolios to authenticated;
grant select, insert, update, delete on public.portfolios to service_role;

-- (b) Portfolio ↔ published-deal join. deal_id is uuid with a
-- real FK — public.published_deals.id is uuid (migration
-- 20261117130000, verified before writing).
create table if not exists public.portfolio_deals (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.portfolios (id) on delete cascade,
  deal_id uuid not null references public.published_deals (id) on delete cascade,
  added_at timestamptz not null default now(),
  constraint portfolio_deals_portfolio_deal_unique unique (portfolio_id, deal_id)
);

alter table public.portfolio_deals enable row level security;

create index if not exists idx_portfolio_deals_portfolio
  on public.portfolio_deals (portfolio_id);
create index if not exists idx_portfolio_deals_deal
  on public.portfolio_deals (deal_id);

-- Owner-only: the caller manages join rows only for portfolios
-- they own (ownership lives on the portfolio, not the join row).
-- The operator reads every join row (support and oversight only).
drop policy if exists "owner manages own portfolio deals" on public.portfolio_deals;
create policy "owner manages own portfolio deals"
  on public.portfolio_deals
  for all
  to authenticated
  using (
    exists (
      select 1 from public.portfolios p
      where p.id = portfolio_deals.portfolio_id
        and p.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.portfolios p
      where p.id = portfolio_deals.portfolio_id
        and p.owner_id = auth.uid()
    )
  );

drop policy if exists "operator reads all portfolio deals" on public.portfolio_deals;
create policy "operator reads all portfolio deals"
  on public.portfolio_deals
  for select
  to authenticated
  using (public.is_operator());

-- Grants (see header). No anon grant: the token route is the
-- only public path.
grant select, insert, update, delete on public.portfolio_deals to authenticated;
grant select, insert, update, delete on public.portfolio_deals to service_role;

-- (c) Fund-ready checklist on public.published_deals. All five
-- flags false by default; completed_at NULL until the
-- wholesaler completes all five by hand in the UI. No backfill:
-- every existing deal reads as not fund-ready.
alter table public.published_deals
  add column if not exists fund_ready_title_checked boolean not null default false,
  add column if not exists fund_ready_comps_attached boolean not null default false,
  add column if not exists fund_ready_assignment_friendly boolean not null default false,
  add column if not exists fund_ready_arv_typed boolean not null default false,
  add column if not exists fund_ready_price_typed boolean not null default false,
  add column if not exists fund_ready_completed_at timestamptz;

-- (d) Fund volume criteria on public.wholesaler_buy_boxes.
-- homes_per_month ONLY — the county/price/property-type
-- criteria already exist as markets / min_price / max_price /
-- property_types (see header deviation note).
alter table public.wholesaler_buy_boxes
  add column if not exists homes_per_month integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'wholesaler_buy_boxes_homes_per_month_check'
  ) then
    alter table public.wholesaler_buy_boxes
      add constraint wholesaler_buy_boxes_homes_per_month_check
      check (homes_per_month is null or homes_per_month > 0);
  end if;
end $$;

-- (e) Acquisition-contact role on public.cash_buyers. One column
-- only — contact_role text NULL (e.g. "Acquisitions Manager").
-- No fund-name or criteria columns: company,
-- target_counties, and max_budget already serve them (see
-- header). Hedge-fund rows stay owner-private under the
-- existing RLS and are never blasted.
alter table public.cash_buyers
  add column if not exists contact_role text;

-- Rollback (only if this migration itself must be undone):
--   alter table public.cash_buyers drop column if exists contact_role;
--   alter table public.wholesaler_buy_boxes drop constraint if exists wholesaler_buy_boxes_homes_per_month_check;
--   alter table public.wholesaler_buy_boxes drop column if exists homes_per_month;
--   alter table public.published_deals drop column if exists fund_ready_title_checked;
--   alter table public.published_deals drop column if exists fund_ready_comps_attached;
--   alter table public.published_deals drop column if exists fund_ready_assignment_friendly;
--   alter table public.published_deals drop column if exists fund_ready_arv_typed;
--   alter table public.published_deals drop column if exists fund_ready_price_typed;
--   alter table public.published_deals drop column if exists fund_ready_completed_at;
--   drop table if exists public.portfolio_deals;
--   drop table if exists public.portfolios;
