-- Slice 142 — buyer types setup (five buyer types, one source of
-- truth each, plus the live default bug fix).
--
-- THE FIVE TYPES (same set on every buyer store — no type exists
-- on one store and not the others):
--   cash_buyer  — buys with cash, closes fast.
--   investor    — buys to hold or flip.
--   hedge_fund  — buys through its own acquisition team, never
--                 from a blast.
--   landlord    — buys to rent.
--   builder     — buys land or teardowns to build.
-- No fake buyers, no invented funds: these are labels a real
-- buyer picks for themselves, or a wholesaler picks for a buyer
-- they entered. Nothing here seeds, copies, or invents a buyer.
--
-- (a) LIVE BUG FIX — public.buyers default vs CHECK. Verified
-- from supabase/migrations/20261119100100_legacy_buyers.sql
-- (confirmed live Nov 19, 2026): buyer_type defaults to 'cash',
-- but the live CHECK buyers_buyer_type_check requires
-- ('hedge_fund', 'cash_buyer', 'landlord', 'builder') — 'cash'
-- is NOT in the list, so any insert omitting buyer_type got the
-- default and failed the CHECK. The default is fixed here to
-- 'cash_buyer'.
--
-- (b) The legacy buyers CHECK is extended to the five values
-- above — 'investor' is new; the other four are unchanged. The
-- constraint name buyers_buyer_type_check is the exact live name
-- from migration 20261119100100, so it is dropped directly.
-- The live table is EMPTY (0 rows, verified Nov 19, 2026), so no
-- row migration is needed and no existing row can violate the
-- new CHECK.
--
-- (c) public.wholesaler_buy_boxes gains buyer_type (NULLABLE —
-- a buy box with no type set means "no type stated", never an
-- invented one) with the SAME five-value CHECK, named
-- wholesaler_buy_boxes_buyer_type_check. This is the ONE source
-- of truth for the buy-box type shown in the /buyers directory.
-- NO type column is added to public.profiles — that would be a
-- second source that can drift. The acquisition-team contact
-- display reads the buyer's contact from profiles
-- (contact_name / email / contact_phone, migration
-- 20261117133000; contact_private defaults true), joined to
-- this row's buyer_type.
--
-- (d) public.wholesaler_buy_boxes gains acquisition_contact_opt_in
-- (boolean NOT NULL DEFAULT false, per-row): a hedge fund opts
-- in here if its acquisition team may be contacted. Default
-- false — nobody is contactable unless they explicitly opt in.
--
-- (e) public.cash_buyers has NO buyer_type column at all
-- (created by migration 20261115160000 with name, company,
-- email, phone, target_counties, max_budget, min_beds,
-- property_types, pof_verified, notes — no type column, and no
-- later migration added one; Slice 134 only added sms_opt_out).
-- So the ADD-column branch applies: buyer_type text NOT NULL
-- DEFAULT 'cash_buyer' with the same five-value CHECK, named
-- cash_buyers_buyer_type_check. NOT NULL + DEFAULT backfills
-- existing rows with 'cash_buyer' (the CRM's historic meaning:
-- every row in it is a cash buyer the wholesaler entered), so
-- no row is left typeless. The two buyer stores are NOT merged
-- and no data is moved: legacy buyers (components/Buyers.tsx
-- via lib/buyers.ts) and cash_buyers (components/
-- CashBuyersDealBlast.tsx) stay separate tables with a shared
-- type vocabulary.
--
-- GRANTS: none needed. A new column needs no grants; the grants
-- on all three tables already exist (buyers: migration
-- 20261119100100; cash_buyers: migrations 20261115160000 and
-- 20261117123500; wholesaler_buy_boxes: migration
-- 20261117124100 plus anon SELECT in 20261117131000).
-- RLS: no policy changes. The new columns ride on the existing
-- table policies (owner-only + operator read on buyers and
-- cash_buyers; owner-only + published-rows public read on
-- wholesaler_buy_boxes).
--
-- Idempotent: every ALTER uses IF NOT EXISTS / IF EXISTS or a
-- pg_constraint guard, so re-running this file is safe.
-- One function IS created here (see (f) below): the
-- acquisition-contact reveal RPC. Nothing here sends email or
-- messages.

-- (a) Fix the live default bug on public.buyers.
alter table public.buyers
  alter column buyer_type set default 'cash_buyer';

-- (b) Extend the legacy buyers CHECK to the five values.
alter table public.buyers
  drop constraint if exists buyers_buyer_type_check;
alter table public.buyers
  add constraint buyers_buyer_type_check
  check (buyer_type in ('cash_buyer', 'investor', 'hedge_fund', 'landlord', 'builder'));

-- (c) buyer_type on the buy box — the /buyers directory source
-- of truth. NULLABLE: no type stated means no type stated.
alter table public.wholesaler_buy_boxes
  add column if not exists buyer_type text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'wholesaler_buy_boxes_buyer_type_check'
  ) then
    alter table public.wholesaler_buy_boxes
      add constraint wholesaler_buy_boxes_buyer_type_check
      check (buyer_type in ('cash_buyer', 'investor', 'hedge_fund', 'landlord', 'builder'));
  end if;
end $$;

-- (d) Hedge-fund acquisition-team contact opt-in, per buy-box
-- row. False by default: nobody is contactable unless they opt
-- in here.
alter table public.wholesaler_buy_boxes
  add column if not exists acquisition_contact_opt_in boolean not null default false;

-- (e) cash_buyers has no buyer_type column, so ADD one (NOT
-- NULL + DEFAULT 'cash_buyer' backfills existing rows) with the
-- same five-value CHECK. Tables are not merged; no data moves.
alter table public.cash_buyers
  add column if not exists buyer_type text not null default 'cash_buyer';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'cash_buyers_buyer_type_check'
  ) then
    alter table public.cash_buyers
      add constraint cash_buyers_buyer_type_check
      check (buyer_type in ('cash_buyer', 'investor', 'hedge_fund', 'landlord', 'builder'));
  end if;
end $$;

-- (f) ACQUISITION-CONTACT REVEAL — get_hedge_fund_acquisition_contact(uuid).
-- The /buyers directory may show a hedge fund's acquisition-team
-- contact ONLY when the box is published, its buyer_type is
-- 'hedge_fund', AND acquisition_contact_opt_in is true. The
-- contact lives on public.profiles, whose contact columns are
-- owner-only RLS — a plain read from the directory returns only
-- the viewer's own row, so without a reveal path the opt-in
-- could never show anything to a visiting wholesaler. This
-- SECURITY DEFINER RPC (same pattern as
-- get_buyer_contact_for_response, migration 20261117133000)
-- returns the box owner's profiles contact ONLY when all three
-- conditions hold. The opt-in IS the consent: any signed-in
-- (authenticated) caller may read it — that is what opting in
-- means — and nobody unsigned may (GRANT EXECUTE to
-- authenticated only). No flag, no contact: the function returns
-- zero rows and the card shows nothing, never a guessed address.
create or replace function public.get_hedge_fund_acquisition_contact(p_buy_box_id uuid)
returns table (contact_name text, contact_email text, contact_phone text)
language sql
security definer
set search_path = public
as $$
  select p.contact_name, p.email, p.contact_phone
  from public.wholesaler_buy_boxes b
  join public.profiles p on p.id = b.user_id
  where b.id = p_buy_box_id
    and b.published = true
    and b.buyer_type = 'hedge_fund'
    and b.acquisition_contact_opt_in = true;
$$;

grant execute on function public.get_hedge_fund_acquisition_contact(uuid) to authenticated;

-- Rollback (only if this migration itself must be undone):
--   drop function if exists public.get_hedge_fund_acquisition_contact(uuid);
--   alter table public.cash_buyers drop constraint if exists cash_buyers_buyer_type_check;
--   alter table public.cash_buyers drop column if exists buyer_type;
--   alter table public.wholesaler_buy_boxes drop column if exists acquisition_contact_opt_in;
--   alter table public.wholesaler_buy_boxes drop constraint if exists wholesaler_buy_boxes_buyer_type_check;
--   alter table public.wholesaler_buy_boxes drop column if exists buyer_type;
--   alter table public.buyers drop constraint if exists buyers_buyer_type_check;
--   alter table public.buyers add constraint buyers_buyer_type_check check (buyer_type in ('hedge_fund', 'cash_buyer', 'landlord', 'builder'));
--   alter table public.buyers alter column buyer_type set default 'cash';
