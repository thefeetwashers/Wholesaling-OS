-- Slice 149 — Acquisition pipeline: offers a wholesaler makes TO
-- sellers on distressed properties (foreclosure, pre-foreclosure,
-- realtor pocket listings, manual finds).
--
-- Table:
--   public.acquisition_offers — one row per offer the wholesaler
--     is working: the property (street address when the wholesaler
--     has it; published deals never carry one, so it can be blank),
--     where it came from (source), the seller lead name when there
--     is one, the listing realtor's contact when the wholesaler
--     typed it in themselves, and the wholesaler's OWN numbers:
--     offer amount, ARV range, repairs estimate, and their target
--     assignment fee. Every money column is numeric NULL with NO
--     default — the wholesaler types every number; nothing is
--     pre-filled, suggested, or promised anywhere.
--
-- This table is NOT deal_offers (Slice 133): deal_offers are
-- offers BY buyers ON a published deal. acquisition_offers are
-- offers BY the wholesaler TO a seller/lead, before any deal
-- exists. Different direction, different lifecycle, different
-- table — no columns bolted onto either existing table.
--
-- published_deal_id (nullable, ON DELETE SET NULL) links an offer
-- to the published_deals row once the wholesaler publishes the
-- property — that link is what the "Send to matching buyers"
-- action in the Find Buyers panel uses (lib/match-alerts.ts
-- invokeMatchAlert needs a real published deal id; the dispatcher
-- re-verifies ownership, publication, and buyer opt-ins
-- server-side). published_deals is from Slice 132, so the
-- reference is not a forward reference.
--
-- RLS + GRANTS ARE IN THIS FILE (the Nov 17 lesson): tables
-- created by migrations get NO data grants by default, so without
-- the grants below the app gets "permission denied" and the
-- feature silently does nothing. The RLS policies remain the real
-- gate. Policies are dropped before creation so the file re-runs
-- cleanly. The updated_at trigger reuses public.set_updated_at()
-- from Slice 122 — no second function.
--
-- Visibility: an acquisition offer is visible ONLY to its owner.
-- Owner-only SELECT / INSERT / UPDATE / DELETE, each gated on
-- owner_id = auth.uid(). No operator read, and NO anon access of
-- any kind — no anon SELECT, INSERT, UPDATE, or DELETE. Seller
-- lead names and realtor contacts typed here are the owner's
-- private working notes; they are never published by this table.
--
-- No fake data is seeded. No buyer, fund, realtor, listing, or
-- number is invented anywhere in this slice.

create table if not exists public.acquisition_offers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  -- The property. Street address is nullable on purpose: a
  -- property that came from a published deal carries city/ZIP
  -- only (published deals never store a street address), so the
  -- wholesaler may know only the area until the agent or seller
  -- gives them the address.
  property_address text,
  city text,
  state text,
  zip text,
  county text,
  -- Where this offer came from. Pinned list — do not vary.
  source text not null default 'manual'
    check (source in ('foreclosure', 'pre_foreclosure', 'realtor', 'manual')),
  -- The seller / lead the offer is to, when the wholesaler has a
  -- name. Their own note — never published.
  lead_name text,
  -- The listing realtor, ONLY as the wholesaler typed them in
  -- (from their own conversation with the agent). Never imported,
  -- never scraped, never published by this table.
  realtor_name text,
  realtor_email text,
  realtor_phone text,
  -- The wholesaler's own numbers. All numeric NULL, NO defaults:
  -- a blank means "not typed yet", never zero, never a platform
  -- suggestion. The target assignment fee is the wholesaler's own
  -- target — the platform does not set it or promise it.
  offer_amount numeric check (offer_amount is null or offer_amount >= 0),
  arv_low numeric check (arv_low is null or arv_low >= 0),
  arv_high numeric check (arv_high is null or arv_high >= 0),
  repairs_estimate numeric check (repairs_estimate is null or repairs_estimate >= 0),
  target_assignment_fee numeric check (target_assignment_fee is null or target_assignment_fee >= 0),
  -- The pipeline: draft -> sent -> accepted / rejected /
  -- countered -> under_contract -> assigned -> closed, or dead
  -- from anywhere. The app moves a row only when the wholesaler
  -- changes it by hand — no status is ever set automatically.
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'accepted', 'rejected', 'countered', 'under_contract', 'assigned', 'closed', 'dead')),
  -- The published deal this offer became, once published. Set
  -- only by the wholesaler linking their own published deal.
  published_deal_id uuid references public.published_deals (id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.acquisition_offers enable row level security;

create index if not exists idx_acquisition_offers_owner
  on public.acquisition_offers (owner_id);
create index if not exists idx_acquisition_offers_owner_status
  on public.acquisition_offers (owner_id, status);
create index if not exists idx_acquisition_offers_published_deal
  on public.acquisition_offers (published_deal_id);

drop trigger if exists acquisition_offers_set_updated_at on public.acquisition_offers;
create trigger acquisition_offers_set_updated_at
  before update on public.acquisition_offers
  for each row execute function public.set_updated_at();

-- Owner-only policies: the owner creates, reads, updates, and
-- deletes ONLY their own offers. Nobody else — not other
-- wholesalers, not buyers, not the public — can touch a row.
drop policy if exists "owner inserts own acquisition offers" on public.acquisition_offers;
create policy "owner inserts own acquisition offers"
  on public.acquisition_offers
  for insert
  to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "owner reads own acquisition offers" on public.acquisition_offers;
create policy "owner reads own acquisition offers"
  on public.acquisition_offers
  for select
  to authenticated
  using (owner_id = auth.uid());

drop policy if exists "owner updates own acquisition offers" on public.acquisition_offers;
create policy "owner updates own acquisition offers"
  on public.acquisition_offers
  for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "owner deletes own acquisition offers" on public.acquisition_offers;
create policy "owner deletes own acquisition offers"
  on public.acquisition_offers
  for delete
  to authenticated
  using (owner_id = auth.uid());

-- No operator policy and no anon policy of any kind, on purpose:
-- an offer holds the owner's private lead and realtor notes, and
-- signed-out visitors never read or write offers.

-- Grants (see header — without these the app cannot touch the
-- table at all, RLS policies notwithstanding). No grant to anon.
grant select, insert, update, delete on public.acquisition_offers to authenticated;
grant select, insert, update, delete on public.acquisition_offers to service_role;

-- Rollback (only if this migration itself must be undone):
--   drop table if exists public.acquisition_offers;
