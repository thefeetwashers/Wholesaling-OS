-- ============================================================================
-- WholesalingOS — Slice 174: Close the Seller Loop.
-- Migration file ONLY. WRITTEN BUT NOT APPLIED. NOT LIVE.
--
-- Two changes, both additive in effect:
--   1. public.leads.seller_status becomes a DERIVED value. A BEFORE
--      INSERT OR UPDATE trigger recomputes it from the CRM status
--      (public.leads.status) and the offer amount on EVERY write —
--      dashboard edits, board moves, RPCs, imports, direct API
--      writes — so the seller's /track/<token> page can never again
--      sit at "Received" while the wholesaler's board says the deal
--      is under contract. A lib-level sync was rejected for this:
--      status is written through updateLead, updateLeadFields, the
--      boards, and database functions, and any one missed path
--      would silently desync the tracker again.
--   2. public.seller_advance_requests gains a lead tie so a seller
--      can file an advance request from their own tracking link
--      (no account, token-fenced) into the SAME store the Escrow
--      desk reads. requester_id becomes nullable: a token-origin
--      row carries requester_id NULL + lead_id set; an account-
--      origin row keeps requester_id set exactly as before.
--
-- The mapping (seller_status has exactly five values; the CHECK
-- from Slice 125 is NOT touched and every value below is in it):
--   status closed                    -> closed
--   status under_contract / assigned -> closing_scheduled
--   offer_amount present (any other
--     live status)                   -> offer_made
--   status contacted / qualified     -> reviewed
--   status new                       -> received
--   status dead                      -> UNCHANGED on update (the
--     seller's tracker keeps the last step reached and the page
--     adds a plain "no longer being worked" notice — dead never
--     displays as closed and never advances the steps)
-- "qualified" maps to reviewed, NOT offer_made: qualifying a lead
-- is not making an offer. offer_made is reached only when an
-- offer amount actually exists on the lead (the same fact that
-- makes the Offer Receipt appear).
--
-- No CHECK constraint is created, dropped, or altered by this
-- file. The only constraint change is the new lead_id foreign key
-- and the requester_id NOT NULL drop.
--
-- Idempotent: CREATE OR REPLACE + DROP TRIGGER IF EXISTS +
-- ADD COLUMN IF NOT EXISTS. No data is invented; the backfill
-- below only recomputes seller_status from each row's own real
-- status/offer_amount, and leaves dead rows untouched.
--
-- Until this file is applied: the tracker keeps showing the last
-- manually saved seller_status (the manual dropdown is removed
-- by the Slice 174 code — seller progress waits for this trigger),
-- and advance requests from a tracking link answer honestly that
-- the database update has not been applied yet.
--
-- Rollback (owner only, after a backup):
--   drop trigger if exists leads_sync_seller_status on public.leads;
--   drop function if exists public.sync_lead_seller_status();
--   alter table public.seller_advance_requests
--     drop column if exists lead_id;
--   -- requester_id can only be made NOT NULL again once no
--   -- token-origin (NULL requester) rows exist:
--   -- alter table public.seller_advance_requests
--   --   alter column requester_id set not null;
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The seller_status sync trigger.
-- ----------------------------------------------------------------------------
create or replace function public.sync_lead_seller_status()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and new.status = 'dead' then
    -- Dead never advances and never closes the seller's tracker:
    -- the last step reached stays exactly as it was.
    new.seller_status := old.seller_status;
  elsif new.status = 'dead' then
    -- A lead inserted already dead keeps whatever seller_status
    -- it arrived with (the column default is 'received').
    new.seller_status := coalesce(new.seller_status, 'received');
  elsif new.status = 'closed' then
    new.seller_status := 'closed';
  elsif new.status in ('under_contract', 'assigned') then
    new.seller_status := 'closing_scheduled';
  elsif new.offer_amount is not null then
    new.seller_status := 'offer_made';
  elsif new.status in ('contacted', 'qualified') then
    new.seller_status := 'reviewed';
  else
    new.seller_status := 'received';
  end if;
  return new;
end;
$$;

drop trigger if exists leads_sync_seller_status on public.leads;
create trigger leads_sync_seller_status
  before insert or update on public.leads
  for each row execute function public.sync_lead_seller_status();

-- Backfill: recompute every live row from its own real status and
-- offer amount. The no-op status assignment fires the trigger;
-- dead rows are excluded so their last seller step is preserved.
update public.leads
  set status = status
  where status <> 'dead';

-- ----------------------------------------------------------------------------
-- 2. Advance requests tied to a lead (token-origin seller requests).
-- ----------------------------------------------------------------------------
alter table public.seller_advance_requests
  alter column requester_id drop not null;

alter table public.seller_advance_requests
  add column if not exists lead_id uuid references public.leads (id) on delete set null;

create index if not exists seller_advance_requests_lead_idx
  on public.seller_advance_requests (lead_id);
