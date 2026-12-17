-- ============================================================================
-- WholesalingOS — Slice 176: Close the Fund Loop.
-- Migration file ONLY. NOT APPLIED. NOT LIVE.
--
-- ⚠️ FOUNDER / REVIEWER: this migration is REQUIRED before the
-- Slice 176 fund-share surfaces can record or show anything.
-- Until it is applied, the app degrades honestly, exactly like
-- Slices 167/170/174/175 did: the fund-share loaders read as
-- "no shares yet", a send attempt answers in words that the
-- fund-share update has not been applied (nothing is recorded
-- and no send is ever claimed), the fund's /vip section shows
-- its honest empty state, and every pre-existing surface —
-- the /vip matched feed, the Find Buyers panel, the /buyers
-- directory, portfolios — keeps working exactly as before.
-- Nothing is faked in the meantime.
--
-- WHAT IT CHANGES (one new table + one narrow RPC, nothing
-- else):
--   1. public.fund_deal_shares — NEW table. One row = one
--      wholesaler sending ONE of their own published deals to
--      ONE fund, recorded inside the portal (Slice 176 FUND-4).
--      Two fund populations, kept apart by fund_source:
--        'crm'        — the wholesaler's OWN private Cash
--                       Buyers CRM row (fund_cash_buyer_id →
--                       public.cash_buyers). That fund has no
--                       account here; the row is the
--                       wholesaler's own record of the send,
--                       and the fund is reached through the
--                       contact on their own CRM row (copy-link
--                       / mailto compose — the app never sends).
--        'registered' — a fund ACCOUNT whose published buy box
--                       is buyer_type 'hedge_fund' AND whose
--                       acquisition_contact_opt_in is true
--                       (fund_user_id → public.profiles). That
--                       fund sees the share when signed in on
--                       /vip and answers it there.
--      fund_label is a snapshot of the fund's name as the
--      sender saw it (CRM row name/company, or the registered
--      fund's public display/company name) — a label, never a
--      contact: NO email or phone is copied onto this table.
--      fund_interest is the fund's own answer — NULL until the
--      fund answers, then 'interested' or 'passed', with
--      fund_responded_at stamped by the RPC below. There is
--      deliberately NO 'viewed' state: nothing in the platform
--      can prove a fund viewed a share, so none is stored or
--      shown. The deal's outcome is NEVER stored here either —
--      both portals read it live from public.published_deals
--      (published flag + status), so it cannot go stale.
--      NO money column exists on this table at all.
--   2. public.respond_to_fund_share(uuid, text) — SECURITY
--      DEFINER RPC, the ONLY write path for a fund's answer.
--      It verifies auth.uid() = the share's fund_user_id
--      (a CRM share has no account and can never be answered
--      through it), accepts only 'interested' / 'passed',
--      stamps fund_responded_at, and returns the updated row.
--      A fund cannot touch any other column or anyone else's
--      share — there is no fund UPDATE policy on the table.
--
-- UNIQUENESS: one share per (wholesaler, deal, fund) — two
-- partial unique indexes, one per source, because a plain
-- UNIQUE would treat the other source's NULL as distinct and
-- allow duplicates. Re-sending the same pair is refused by
-- the index and the app reports the existing share instead of
-- writing a second row.
--
-- ACCESS: RLS enabled. The wholesaler manages ONLY their own
-- rows (wholesaler_id = auth.uid() for SELECT/INSERT/UPDATE/
-- DELETE, and an insert must name a deal + fund the app has
-- already fenced to them — the lib re-checks deal ownership,
-- CRM-row ownership, and the registered fund's published +
-- opted-in state before inserting; RLS here fences the share
-- rows themselves). A registered fund SELECTs only rows where
-- fund_user_id = auth.uid(). The operator gets NO special
-- access to this table. No anon grant, no policy uses (true).
--
-- WHAT IT DOES NOT TOUCH: no existing table, column, CHECK,
-- or policy is added, altered, or dropped. published_deals,
-- cash_buyers, wholesaler_buy_boxes, deal_offers and their
-- guards, portfolios, and the send-buyer-blast dispatcher
-- (whose hedge-fund broadcast exclusion is deliberate and
-- stays) are all exactly as they were. The only CHECKs in
-- this file are on the NEW table itself.
-- Idempotent: CREATE TABLE IF NOT EXISTS, CREATE UNIQUE INDEX
-- IF NOT EXISTS, DROP POLICY IF EXISTS before each CREATE
-- POLICY, CREATE OR REPLACE FUNCTION, grants re-issued.
--
-- Commented rollback (do NOT run as part of applying):
--   drop function if exists public.respond_to_fund_share(uuid, text);
--   drop table if exists public.fund_deal_shares;
-- ============================================================================

create table if not exists public.fund_deal_shares (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  wholesaler_id uuid not null references public.profiles (id) on delete cascade,
  deal_id uuid not null references public.published_deals (id) on delete cascade,
  fund_source text not null check (fund_source in ('crm', 'registered')),
  fund_cash_buyer_id uuid references public.cash_buyers (id) on delete set null,
  fund_user_id uuid references public.profiles (id) on delete set null,
  fund_label text not null,
  fund_interest text check (fund_interest in ('interested', 'passed')),
  fund_responded_at timestamptz,
  check (
    (fund_source = 'crm' and fund_cash_buyer_id is not null and fund_user_id is null)
    or
    (fund_source = 'registered' and fund_user_id is not null and fund_cash_buyer_id is null)
  )
);

create unique index if not exists fund_deal_shares_crm_unique
  on public.fund_deal_shares (wholesaler_id, deal_id, fund_cash_buyer_id)
  where fund_cash_buyer_id is not null;

create unique index if not exists fund_deal_shares_registered_unique
  on public.fund_deal_shares (wholesaler_id, deal_id, fund_user_id)
  where fund_user_id is not null;

create index if not exists fund_deal_shares_fund_idx
  on public.fund_deal_shares (fund_user_id);

create index if not exists fund_deal_shares_deal_idx
  on public.fund_deal_shares (deal_id);

alter table public.fund_deal_shares enable row level security;

drop policy if exists "wholesaler manages own fund shares" on public.fund_deal_shares;
create policy "wholesaler manages own fund shares"
  on public.fund_deal_shares
  for all
  to authenticated
  using (wholesaler_id = auth.uid())
  with check (wholesaler_id = auth.uid());

drop policy if exists "fund reads shares sent to it" on public.fund_deal_shares;
create policy "fund reads shares sent to it"
  on public.fund_deal_shares
  for select
  to authenticated
  using (fund_user_id = auth.uid());

grant select, insert, update, delete on public.fund_deal_shares to authenticated;

-- The fund's answer. SECURITY DEFINER so the fund needs no
-- UPDATE policy on the table: this function is the only way
-- fund_interest can be written, it can only ever touch the
-- caller's own share, and it validates the value itself.
create or replace function public.respond_to_fund_share(p_share_id uuid, p_interest text)
returns public.fund_deal_shares
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.fund_deal_shares;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
  if p_interest not in ('interested', 'passed') then
    raise exception 'Interest must be interested or passed.';
  end if;
  update public.fund_deal_shares
     set fund_interest = p_interest,
         fund_responded_at = now(),
         updated_at = now()
   where id = p_share_id
     and fund_user_id = auth.uid()
  returning * into v_row;
  if v_row.id is null then
    raise exception 'That share was not sent to your fund account.';
  end if;
  return v_row;
end;
$$;

grant execute on function public.respond_to_fund_share(uuid, text) to authenticated;
