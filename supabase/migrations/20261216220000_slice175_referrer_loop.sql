-- ============================================================================
-- WholesalingOS — Slice 175: Close the Referrer Loop.
-- Migration file ONLY. NOT APPLIED. NOT LIVE.
--
-- ⚠️ FOUNDER / REVIEWER: this migration is REQUIRED before the
-- Slice 175 surfaces can save or show their new facts. Until it
-- is applied, the app degrades honestly, exactly like Slices
-- 167/170/174 did: the referral loaders retry without the new
-- column (converted_lead_id reads as absent, so no conversion
-- button is offered), the payout loaders retry without
-- referral_id (scout records keep working; referral payments
-- cannot be recorded yet), the referrer portal's converted-lead
-- status read returns nothing (the portal says "Converted to a
-- lead" without a status word), and the public /refer/<slug>
-- page reports that the link is not active — because its RPCs
-- do not exist yet. Nothing is faked in the meantime.
--
-- WHAT IT CHANGES (four narrow things, nothing else):
--   1. public.payout_records gains referral_id — a nullable FK
--      to public.referrals — so the SAME Slice 167 Payouts &
--      W-9 desk can record a seller-referral closing payment
--      against the referral it belongs to (payee = the
--      referrer). scout_lead_id is untouched; every existing
--      row keeps referral_id NULL and the scout path is
--      unchanged. NO new payout table, NO new money column,
--      NO default amount: amount stays numeric NOT NULL
--      CHECK (amount > 0) with no default, typed fresh on the
--      desk exactly as Slice 167 built it.
--      NO RLS CHANGE is needed for the referrer to see their
--      own referral payments: the Slice 167 SELECT policy
--      already admits payee_user_id = auth.uid(), and referral
--      payout rows carry payee_user_id = referrals.referrer_id.
--      INSERT/UPDATE stay operator-only, unchanged. There is
--      still no DELETE policy for anyone.
--   2. public.referrals gains converted_lead_id — a nullable
--      FK to public.leads — the marker the operator's
--      "Create lead from this referral" action writes ONCE.
--      A referral converts at most once: the app refuses when
--      the marker is already set, and the marker update itself
--      is guarded (only where converted_lead_id is null).
--   3. Two SECURITY DEFINER RPCs for the public referrer link,
--      modelled on the Slice 146 seller-page RPCs (the only
--      proven public-submission pattern in this repo):
--        * get_referral_page(p_slug) — returns the referrer's
--          display name (company, else full_name, else empty)
--          for a profile whose public_slug matches and who is
--          not admin-suspended. Unlike get_seller_page it does
--          NOT require seller_page_enabled: a referral link is
--          not a seller page, and gating it on the seller-page
--          switch would silently kill links for referrers who
--          never opened the seller-page settings. The slug
--          itself is the credential, exactly as on /sell.
--        * submit_referral_link(...) — the seller self-submits
--          a referral credited to that profile: honeypot field
--          (p_website) must be empty, property address and
--          seller name are required, every text value is
--          length-capped like submit_seller_lead, and the row
--          lands with referrer_id / referrer_email taken from
--          the resolved profile (never from the form) and
--          status 'received'. Returns the new referral id, or
--          null when the submission is refused. Granted to
--          anon because the public page has no session — the
--          same grant decision Slice 146 documented.
--   4. my_converted_referral_statuses() — SECURITY DEFINER,
--      authenticated only. Returns (referral_id, lead_status)
--      for the CALLER's own converted referrals, joining to
--      public.leads. This is the read-through that lets the
--      referrer's portal follow the converted lead's real CRM
--      status: leads RLS is owner-only, so the referrer cannot
--      read the lead row, and no mirrored status column is
--      kept anywhere — the portal asks this function for the
--      lead's live status word and nothing else (no address,
--      no numbers, no notes cross over).
--
-- CONSTRAINT PRESERVATION: this file creates, drops, or alters
-- NO check constraint. referrals_status_check keeps exactly
-- ('received','working','closed','dead'); payout_records keeps
-- amount > 0, the method list, status ('recorded','voided'),
-- and the voided-requires-reason CHECK — all untouched. The
-- only new constraints are the two foreign keys (both nullable,
-- both ON DELETE SET NULL, matching scout_lead_id's existing
-- behaviour) and two indexes.
--
-- W-9 HONESTY: referrers have NO W-9 state anywhere in this
-- platform (the only W-9 flag is scout_leads.w9_received, the
-- Slice 130 checkbox). This migration does NOT invent one for
-- referrals: the desk states plainly that no W-9 record exists
-- for referrers here, and nothing calls a referrer payment
-- "W-9 verified".
--
-- ACCESS: RLS is not changed on any table. The referrals
-- policies (insert own / select own / select owner / update
-- owner, recorded as-is in 20261119101000) already cover every
-- new read and write: the operator's conversion update runs
-- under referrals_update_owner, the referrer's list under
-- referrals_select_own. GRANTs for the new columns ride the
-- tables' existing grants (column adds need no new grant);
-- the RPC grants are in-file (the Nov 17 lesson).
-- Idempotent: ADD COLUMN IF NOT EXISTS, CREATE INDEX IF NOT
-- EXISTS, CREATE OR REPLACE FUNCTION.
-- ============================================================================

-- 1. payout_records: the referral a payment belongs to (nullable).
alter table public.payout_records
  add column if not exists referral_id uuid references public.referrals (id) on delete set null;

create index if not exists idx_payout_records_referral on public.payout_records (referral_id);

comment on column public.payout_records.referral_id is
  'Slice 175 — when set, this payment record belongs to a seller referral (payee = the referrer, payee_user_id = referrals.referrer_id). NULL on every scout payment. Record only: the platform never holds, moves, or disburses money.';

-- 2. referrals: the lead a referral was converted into (nullable, set once).
alter table public.referrals
  add column if not exists converted_lead_id uuid references public.leads (id) on delete set null;

create index if not exists idx_referrals_converted_lead on public.referrals (converted_lead_id);

comment on column public.referrals.converted_lead_id is
  'Slice 175 — the public.leads row the operator created from this referral (one conversion only). The referrer-facing status is read through from that lead via my_converted_referral_statuses(); referrals.status stays the operator''s hand-set word for unconverted referrals.';

-- 3a. Public referral page lookup (display name only).
create or replace function public.get_referral_page(p_slug text)
 returns table(display_name text)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  return query
    select coalesce(nullif(p.company, ''), nullif(p.full_name, ''), '')
    from public.profiles p
    where p.public_slug = lower(trim(p_slug))
      and coalesce(p.admin_suspended, false) = false
    limit 1;
end;
$function$;

grant execute on function public.get_referral_page(text) to anon;
grant execute on function public.get_referral_page(text) to authenticated;
grant execute on function public.get_referral_page(text) to service_role;

-- 3b. Public referral submission, credited to the slug's profile.
create or replace function public.submit_referral_link(
  p_slug text,
  p_seller_name text,
  p_property_address text,
  p_city text,
  p_state text,
  p_zip text,
  p_seller_phone text,
  p_seller_email text,
  p_relationship text,
  p_notes text,
  p_website text
)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_referrer uuid;
  v_email text;
  v_id uuid;
begin
  if coalesce(p_website, '') <> '' then return null; end if;
  if coalesce(trim(p_property_address), '') = '' then return null; end if;
  if coalesce(trim(p_seller_name), '') = '' then return null; end if;
  select p.id, p.email into v_referrer, v_email
  from public.profiles p
  where p.public_slug = lower(trim(p_slug))
    and coalesce(p.admin_suspended, false) = false
  limit 1;
  if v_referrer is null then return null; end if;
  insert into public.referrals
    (referrer_id, referrer_email, seller_name, property_address, city, state, zip,
     seller_phone, seller_email, relationship, notes, status)
  values (
    v_referrer,
    v_email,
    left(trim(p_seller_name), 200),
    left(trim(p_property_address), 300),
    left(coalesce(trim(p_city), ''), 100),
    left(coalesce(trim(p_state), ''), 100),
    left(coalesce(trim(p_zip), ''), 20),
    left(coalesce(trim(p_seller_phone), ''), 50),
    left(coalesce(trim(p_seller_email), ''), 200),
    left(nullif(trim(coalesce(p_relationship, '')), ''), 200),
    left(coalesce(trim(p_notes), ''), 2000),
    'received'
  )
  returning id into v_id;
  return v_id;
end;
$function$;

grant execute on function public.submit_referral_link(text, text, text, text, text, text, text, text, text, text, text) to anon;
grant execute on function public.submit_referral_link(text, text, text, text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.submit_referral_link(text, text, text, text, text, text, text, text, text, text, text) to service_role;

-- 4. The referrer's read-through to their converted leads' statuses.
create or replace function public.my_converted_referral_statuses()
 returns table(referral_id uuid, lead_status text)
 language sql
 security definer
 set search_path to 'public'
as $function$
  select r.id, l.status
  from public.referrals r
  join public.leads l on l.id = r.converted_lead_id
  where r.referrer_id = auth.uid();
$function$;

grant execute on function public.my_converted_referral_statuses() to authenticated;
grant execute on function public.my_converted_referral_statuses() to service_role;

-- Rollback (only if this migration itself must be undone):
--   drop function if exists public.my_converted_referral_statuses();
--   drop function if exists public.submit_referral_link(text, text, text, text, text, text, text, text, text, text, text);
--   drop function if exists public.get_referral_page(text);
--   drop index if exists public.idx_referrals_converted_lead;
--   alter table public.referrals drop column if exists converted_lead_id;
--   drop index if exists public.idx_payout_records_referral;
--   alter table public.payout_records drop column if exists referral_id;
