-- Slice 172 — The Offers Inbox + Counter-Offers.
--
-- WRITTEN, NOT APPLIED. This file is committed with the Slice 172
-- code and takes effect only when the founder applies it in the
-- Supabase SQL editor. Until then public.deal_offers has no
-- counter columns and its status CHECK rejects 'countered': the
-- app degrades honestly (the counter controls surface the
-- database refusal; the inbox and the buyer's offers list read
-- the pre-migration columns through a fallback select and show
-- no counter state). Nothing is faked.
--
-- The Slice 168 journey audit found the published-deal offer
-- loop open at both ends (BUY-2 / BUY-3 / BUY-4 / WHO-2):
--
--   * BUY-2 — the homepage promises the wholesaler "sees it in
--     their offers inbox and replies there — accept, counter,
--     or decline", but deal_offers knew exactly four statuses
--     (pending / accepted / declined / withdrawn) and no counter
--     existed anywhere in the flow.
--   * BUY-3 — the promised "offers inbox" did not exist:
--     fetchOffersForDeal was called only from the deal detail
--     page, so an owner learned about an offer only by
--     re-opening that one deal's page.
--   * BUY-4 — the buyer learned an offer's outcome only by
--     reloading the same deal page (and could not, if the owner
--     unpublished it). The read policy was never the problem —
--     "deal offer participants read offers" keys on
--     buyer_id = auth.uid() with no published-state condition —
--     the missing piece was an aggregate surface, which the app
--     side of this slice builds.
--
-- This file makes three narrow changes and nothing else:
--
--   1. deal_offers gains counter_price numeric (nullable, NO
--      default — a counter price is typed by the wholesaler,
--      never pre-filled; CHECK counter_price IS NULL OR
--      counter_price > 0) and counter_note text (nullable — the
--      wholesaler's optional note that travels with the counter).
--   2. The status CHECK (deal_offers_status_check, created
--      inline by migration 20261117140000) gains 'countered'.
--      Every pre-existing value is preserved exactly:
--      'pending', 'accepted', 'declined', 'withdrawn'.
--   3. public.guard_deal_offer_status() is re-created in full
--      (the Slice 145 body, migration 20261129110200, is the
--      base — it is the latest version) with the counter
--      transitions added:
--        - pending -> countered: only the deal owner (or the
--          operator), only while the deal is Active and
--          published (the same gate accept/decline carry), and
--          only with a counter_price set above $0 in the same
--          write.
--        - countered -> accepted: only the offering buyer (or
--          the operator), only while the deal is Active and
--          published, and the write must adopt the counter
--          price as the offer price (new.offer_price =
--          old.counter_price) in the same update — so the
--          accepted offer's price IS the counter price for
--          every downstream reader, including the assignment
--          draft on the deal page, which reads offer_price.
--        - countered -> withdrawn: only the offering buyer (or
--          the operator) — the buyer's decline path; no
--          deal-state gate, exactly like withdrawing a pending
--          offer.
--      The Slice 145 money freeze is extended to the counter
--      fields: outside the two transitions above, a decided or
--      countered offer's offer_price / emd_amount /
--      closing_date / counter_price / counter_note cannot
--      change. Terminal states stay final — nothing moves out
--      of 'accepted', 'declined', or 'withdrawn'. No RLS policy
--      changes: the Slice 133 row gates already cover these
--      writes (the owner-decides policy gates the counter by
--      row, the buyer-withdraw policy gates the buyer's
--      accept/withdraw by row); this trigger remains the value
--      gate, the same split as Slices 141/145.
--
-- Idempotent: ADD COLUMN IF NOT EXISTS, DROP CONSTRAINT IF
-- EXISTS before the CHECK is re-added, CREATE OR REPLACE for
-- the function, DROP TRIGGER IF EXISTS before CREATE TRIGGER.
-- Grants are in this file (the Nov 17 lesson). No fake data is
-- seeded. Money is never pre-filled anywhere in the app; the
-- counter form starts empty.
--
-- Rollback (only if this migration itself must be undone):
--   -- restore the Slice 145 guard body from migration
--   -- 20261129110200 (the counter branches and the counter
--   -- freeze lines removed; the trigger name is unchanged);
--   alter table public.deal_offers
--     drop constraint if exists deal_offers_status_check;
--   alter table public.deal_offers
--     add constraint deal_offers_status_check
--     check (status in ('pending', 'accepted', 'declined', 'withdrawn'));
--   alter table public.deal_offers
--     drop column if exists counter_price,
--     drop column if exists counter_note;
--   (Any row left status = 'countered' must be moved back to a
--   four-value status by hand before the CHECK rollback runs.)

-- 1. Counter columns. Nullable, no defaults — the wholesaler
-- types the counter price; nothing invents one.
alter table public.deal_offers
  add column if not exists counter_price numeric
    check (counter_price is null or counter_price > 0);
alter table public.deal_offers
  add column if not exists counter_note text;

-- 2. The status vocabulary gains 'countered'; the four existing
-- values are preserved exactly.
alter table public.deal_offers
  drop constraint if exists deal_offers_status_check;
alter table public.deal_offers
  add constraint deal_offers_status_check
  check (status in ('pending', 'accepted', 'declined', 'withdrawn', 'countered'));

-- 3. The status guard, re-created in full from the Slice 145
-- body with the counter transitions added.
create or replace function public.guard_deal_offer_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  deal_owner uuid;
  deal_status text;
  deal_published boolean;
begin
  -- Service-role writes pass untouched.
  if auth.uid() is null then
    return new;
  end if;
  -- Money freeze (Slice 145 A11, extended by Slice 172 to the
  -- counter fields). Once an offer leaves 'pending', its money
  -- cannot change — with ONE exception: the buyer accepting a
  -- counter adopts the counter price as the offer price in the
  -- same write (countered -> accepted below), and only that
  -- exact adoption is allowed. A revision after a decision is
  -- a new offer row, never an edit of the decided one.
  if old.status = 'countered'
    and new.status = 'accepted'
    and (new.buyer_id = auth.uid() or public.is_operator()) then
    if new.offer_price is distinct from old.counter_price
      or new.emd_amount is distinct from old.emd_amount
      or new.closing_date is distinct from old.closing_date
      or new.counter_price is distinct from old.counter_price
      or new.counter_note is distinct from old.counter_note then
      raise exception 'Accepting a counter sets the price to the counter price; no other term of the offer can change in that write.';
    end if;
  elsif old.status is distinct from 'pending'
    and (new.offer_price is distinct from old.offer_price
      or new.emd_amount is distinct from old.emd_amount
      or new.closing_date is distinct from old.closing_date
      or new.counter_price is distinct from old.counter_price
      or new.counter_note is distinct from old.counter_note) then
    raise exception 'This offer has already been decided, countered, or withdrawn; its price, earnest money, closing date, and counter terms cannot be changed.';
  end if;
  -- Only a status change is gated below.
  if new.status is not distinct from old.status then
    return new;
  end if;
  -- Terminal states are final. 'countered' is NOT terminal —
  -- it resolves only through the buyer's two moves below.
  if old.status not in ('pending', 'countered') then
    raise exception 'This offer has already been decided or withdrawn.';
  end if;
  select d.user_id, d.status, d.published
    into deal_owner, deal_status, deal_published
    from public.published_deals d
   where d.id = new.deal_id;
  if old.status = 'countered' then
    -- A countered offer is waiting on the buyer. Only the
    -- offering buyer (or the operator) can move it, and only
    -- to 'accepted' (adopting the counter price — checked
    -- above) or 'withdrawn' (the buyer's decline).
    if new.status = 'accepted' then
      if not (new.buyer_id = auth.uid() or public.is_operator()) then
        raise exception 'Only the offering buyer can accept this counter.';
      end if;
      if deal_status is distinct from 'Active' or deal_published is distinct from true then
        raise exception 'Offers are closed for this deal.';
      end if;
      return new;
    elsif new.status = 'withdrawn' then
      if new.buyer_id = auth.uid() or public.is_operator() then
        return new;
      end if;
      raise exception 'Only the offering buyer can withdraw this offer.';
    end if;
    raise exception 'A countered offer can only be accepted or withdrawn by the buyer who made it.';
  end if;
  -- old.status = 'pending' from here (the Slice 141/145 gates,
  -- plus the Slice 172 counter).
  if new.status = 'withdrawn' then
    if new.buyer_id = auth.uid() or public.is_operator() then
      return new;
    end if;
    raise exception 'Only the offering buyer can withdraw this offer.';
  elsif new.status in ('accepted', 'declined') then
    if not (deal_owner = auth.uid() or public.is_operator()) then
      raise exception 'Only the deal owner can accept or decline this offer.';
    end if;
    -- The deal must still be open: the INSERT trigger only
    -- checks this at insert time, so a deal that went Under
    -- Contract / Sold or unpublished after the offer was made
    -- refuses a late accept / decline here.
    if deal_status is distinct from 'Active' or deal_published is distinct from true then
      raise exception 'Offers are closed for this deal.';
    end if;
    return new;
  elsif new.status = 'countered' then
    if not (deal_owner = auth.uid() or public.is_operator()) then
      raise exception 'Only the deal owner can counter this offer.';
    end if;
    if deal_status is distinct from 'Active' or deal_published is distinct from true then
      raise exception 'Offers are closed for this deal.';
    end if;
    -- A counter IS a price: the same write must carry one,
    -- above $0 (the column CHECK also enforces > 0; this is
    -- the not-null half).
    if new.counter_price is null then
      raise exception 'A counter must carry a counter price.';
    end if;
    return new;
  else
    -- Unreachable under the status CHECK, but refuse anything
    -- that is not a known transition rather than passing it.
    raise exception 'That offer status change is not allowed.';
  end if;
end;
$$;

drop trigger if exists deal_offers_guard_status on public.deal_offers;
create trigger deal_offers_guard_status
  before update on public.deal_offers
  for each row execute function public.guard_deal_offer_status();

grant execute on function public.guard_deal_offer_status() to authenticated;
grant execute on function public.guard_deal_offer_status() to service_role;
