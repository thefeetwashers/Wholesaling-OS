-- Slice 145 (fix-first, audit Nov 29, 2026) — disbursement
-- amount CHECK + buyer_record caller gate + cash_buyers
-- email_opt_out.
--
-- (1) Disbursement amount CHECK (minor, audit §A minor
-- "Title/escrow"). Disbursement amounts were unvalidated in
-- lib — no `amount > 0` CHECK, so a negative or zero amount
-- could be saved (lib/money.ts:56-60). Table/column verified
-- from 20261119100400: public.disbursements.amount numeric
-- NOT NULL (11 live columns, 0 live rows Nov 19, 2026 — so no
-- existing row can violate the new CHECK). Guarded with a
-- pg_constraint check so re-runs are safe. Name follows the
-- table's existing constraint pattern
-- (disbursements_method_check / disbursements_status_check).
--
-- (2) buyer_record caller gate (audit §A minor "Platform").
-- CORRECTION OF THE OLD NOTE. 20261119101200 recorded
-- buyer_record as "SECURITY DEFINER with NO caller-side email
-- gate — any authenticated caller can call it for any buyer
-- id. That fact is recorded here; do NOT add a gate." The
-- Nov 29 audit overruled that note: any signed-in user could
-- call it for any buyer UUID and receive pof_status, pof_note,
-- and deal counts. The gate is added HERE (the 20261119101200
-- file itself is not edited — it is a legacy-schema record).
-- The function is re-created in full (CREATE OR REPLACE); the
-- counting queries are verbatim from 20261119101200.
--
-- GATE DESIGN — and why the audit's literal formulation could
-- not be used. The audit suggested allowing the operator or
-- "whoever owns the buyer row (buyers.owner_id =
-- auth.uid())". That join does not exist in the schema: the
-- legacy public.buyers table (20261119100100) has NO column
-- identifying the buyer's auth user (id is the CRM row id,
-- owner_id is the wholesaler who entered the row, contact is
-- free jsonb) — p_buyer (a profiles/auth uuid) cannot be
-- joined to a buyers row. public.cash_buyers has no buyer
-- auth id either. So "owns the buyer row" is unimplementable
-- as written, and applying it would have broken real flows.
-- PROVEN REAL FLOWS that call buyer_record for ANOTHER
-- user's buyer (all greps, Nov 29):
--   * components/PortalHome.tsx:311 BuyerRecordLine — the
--     wholesaler's incoming-offers list renders the record of
--     each buyer who offered on their listing.
--   * components/PortalHome.tsx:346 — the incoming-offers
--     tier summary calls loadBuyerRecord(buyerUser) for each
--     distinct buyer who offered on my listings.
--   * lib/kpis.ts:112 — same: buyers who offered on my
--     listings, to count buyers with closings.
-- Own-record flows (unaffected by the gate):
--   * components/PortalHome.tsx:884 BuyerRecordCard and
--     components/BuyerProofCard.tsx:31 — the buyer reads their
--     own record (p_buyer = auth.uid()).
-- THE GATE, therefore: the call returns rows only when the
-- caller IS the buyer (p_buyer = auth.uid()), or is the
-- operator (public.is_operator()), or has RECEIVED an offer
-- from that buyer — a row in public.offers with
-- buyer_user = p_buyer and wholesaler_user = auth.uid()
-- (the legacy offer flow behind all three real flows above),
-- or a row in public.deal_offers for a deal the caller owns
-- (buyer_id = p_buyer, published_deals.user_id =
-- auth.uid(); the Slice 133 offer flow — no UI calls
-- buyer_record from it today, allowed now so the gate does
-- not have to be revisited when it does). Service-role calls
-- (auth.uid() NULL) pass, per repo convention. Anyone else
-- gets an exception, not an empty record — callers already
-- treat an RPC error as "unknown, not zero" (Slice 136), so
-- a refused probe renders as unknown, never as a zero record.
--
-- (3) email_opt_out (for Worker B's consent work, audit A6).
-- ALTER TABLE public.cash_buyers ADD COLUMN IF NOT EXISTS
-- email_opt_out boolean NOT NULL DEFAULT false. Worker B
-- enforces it in app code (exclude from matched/bccList,
-- dispatcher); this file owns only the column. Table/columns
-- verified from 20261115160000 (+ Slice 142 buyer_type,
-- Slice 143 whatsapp_opt_out). Default false: existing rows
-- are not opted out by the migration — opting out is the
-- buyer's act, never invented here.
--
-- Idempotent: pg_constraint guard for the CHECK, CREATE OR
-- REPLACE for buyer_record, ADD COLUMN IF NOT EXISTS.
-- Grants in-file for the re-created function (the Nov 17
-- lesson). No fake data. NOT APPLIED. NOT LIVE.
--
-- Rollback (only if this migration itself must be undone):
--   alter table public.disbursements drop constraint if exists disbursements_amount_positive;
--   alter table public.cash_buyers drop column if exists email_opt_out;
--   -- buyer_record() would need its pre-Slice-145 body
--   -- restored from migration 20261119101200 (the gate block
--   -- removed); the function signature is unchanged.

-- (1) Disbursement amount must be positive.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'disbursements_amount_positive'
  ) then
    alter table public.disbursements
      add constraint disbursements_amount_positive check (amount > 0);
  end if;
end $$;

-- (3) Email opt-out flag on the CRM buyer store (Worker B
-- enforces it; this file owns only the column).
alter table public.cash_buyers
  add column if not exists email_opt_out boolean not null default false;

-- (2) buyer_record with a caller-side gate. Counting queries
-- verbatim from 20261119101200; only the gate block at the top
-- is new. The old in-file note in 20261119101200 ("do NOT add
-- a gate") is overruled by the Nov 29 audit — see header.
CREATE OR REPLACE FUNCTION public.buyer_record(p_buyer uuid)
 RETURNS TABLE(accepted_deals integer, bc_signed integer, closed_deals integer, fell_through integer, pof_status text, pof_note text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- Caller-side gate (Slice 145, audit Nov 29, 2026). A buyer
  -- record is visible only to the buyer themselves, the
  -- operator, or a wholesaler who has received an offer from
  -- this buyer (legacy offers, or Slice 133 deal_offers on a
  -- deal they own). Service-role calls pass (auth.uid() NULL).
  -- Anyone else gets an exception — never a zero record.
  if auth.uid() is not null
    and p_buyer is distinct from auth.uid()
    and not public.is_operator()
    and not exists (
      select 1 from public.offers o
      where o.buyer_user = p_buyer
        and o.wholesaler_user = auth.uid()
    )
    and not exists (
      select 1 from public.deal_offers d
      join public.published_deals pd on pd.id = d.deal_id
      where d.buyer_id = p_buyer
        and pd.user_id = auth.uid()
    ) then
    raise exception 'That buyer record is not shared with you.';
  end if;
  return query
  select (select count(*)::int from public.deals d where d.documents->>'buyer_user' = p_buyer::text),
    (select count(*)::int from public.deals d where d.documents->>'buyer_user' = p_buyer::text and d.documents->>'bc_status' = 'Signed'),
    (select count(*)::int from public.escrow_files e join public.marketplace_listings l on l.id = e.listing_id join public.deals d on d.id = l.deal_id where d.documents->>'buyer_user' = p_buyer::text and e.outcome = 'closed'),
    (select count(*)::int from public.escrow_files e join public.marketplace_listings l on l.id = e.listing_id join public.deals d on d.id = l.deal_id where d.documents->>'buyer_user' = p_buyer::text and e.outcome = 'fell_through'),
    (select pr.pof_status from public.profiles pr where pr.id = p_buyer),
    (select pr.pof_note from public.profiles pr where pr.id = p_buyer);
end;
$function$;

grant execute on function public.buyer_record(uuid) to authenticated;
grant execute on function public.buyer_record(uuid) to service_role;
