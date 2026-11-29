-- Slice 145 (fix-first, audit Nov 29, 2026) — A10 + A11.
--
-- A10. No self-offer ban at DB level. Nothing in
-- 20261117140000 or the Slice 141 guard forbids buyer_id = deal
-- owner: the UI hides the form for owners, but a direct
-- PostgREST INSERT by the owner on their own deal passed RLS,
-- and the owner could then accept their own offer (the accept
-- check passes trivially). New BEFORE INSERT trigger below
-- raises when NEW.buyer_id is the deal owner's user_id
-- (SELECT user_id FROM published_deals WHERE id = NEW.deal_id).
-- Naming / conventions follow 20261117140000 +
-- 20261117144000 (reject_offer_on_inactive_deal): SECURITY
-- DEFINER, SET search_path = public, trigger name
-- deal_offers_<verb>. No service-role exemption, matching the
-- existing INSERT trigger. A missing deal row (impossible under
-- the FK, defensive only) resolves to NULL and does not raise.
--
-- A11. Offer money was mutable after acceptance.
-- guard_deal_offer_status() (20261119090100) returned early
-- when new.status IS NOT DISTINCT FROM old.status, so a price /
-- EMD / closing-date edit on an accepted offer was ungated — a
-- buyer could UPDATE offer_price on their own accepted offer,
-- and an owner on any offer on their deal, via direct
-- PostgREST, changing the accepted price feeding
-- draftAssignmentFromOffer. The function is re-created here in
-- full (CREATE OR REPLACE) with one addition, before the
-- status-change early return: once old.status <> 'pending',
-- offer_price / emd_amount / closing_date are frozen — any
-- change to them raises. The existing status-transition logic
-- is otherwise untouched (terminal states final, withdraw only
-- by the offering buyer or operator, accept/decline only by
-- the deal owner or operator while the deal is Active and
-- published). Pending offers can still be edited — a buyer
-- correcting their own pending offer is legitimate; a revision
-- after acceptance is a NEW offer row, never an edit.
-- Service-role writes pass untouched, as before.
--
-- Idempotent: CREATE OR REPLACE for both functions, DROP
-- TRIGGER IF EXISTS before each CREATE TRIGGER. Grants in-file
-- (the Nov 17 lesson). No fake data. NOT APPLIED. NOT LIVE.
--
-- Rollback (only if this migration itself must be undone):
--   drop trigger if exists deal_offers_reject_self_offer on public.deal_offers;
--   drop function if exists public.reject_self_offer();
--   -- guard_deal_offer_status() would need its pre-Slice-145
--   -- body restored from migration 20261119090100 (the money
--   -- freeze block removed); the trigger name is unchanged.

-- A10: self-offer ban.
create or replace function public.reject_self_offer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  deal_owner uuid;
begin
  select d.user_id into deal_owner
    from public.published_deals d
   where d.id = new.deal_id;
  if new.buyer_id = deal_owner then
    raise exception 'You cannot make an offer on your own deal.';
  end if;
  return new;
end;
$$;

drop trigger if exists deal_offers_reject_self_offer on public.deal_offers;
create trigger deal_offers_reject_self_offer
  before insert on public.deal_offers
  for each row execute function public.reject_self_offer();

grant execute on function public.reject_self_offer() to authenticated;
grant execute on function public.reject_self_offer() to service_role;

-- A11: money freeze on decided offers (full re-create of the
-- Slice 141 function with the freeze block added; everything
-- else is verbatim from 20261119090100).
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
  -- A11: once an offer is decided or withdrawn, its money is
  -- frozen. A price / EMD / closing-date change on a
  -- non-pending offer raises, even when the status itself does
  -- not change (the old early return below used to let exactly
  -- this edit through ungated). A revision after acceptance is
  -- a new offer row, never an edit of the decided one.
  if old.status is distinct from 'pending'
    and (new.offer_price is distinct from old.offer_price
      or new.emd_amount is distinct from old.emd_amount
      or new.closing_date is distinct from old.closing_date) then
    raise exception 'This offer has already been decided or withdrawn; its price, earnest money, and closing date cannot be changed.';
  end if;
  -- Only a status change is gated below.
  if new.status is not distinct from old.status then
    return new;
  end if;
  -- Terminal states are final.
  if old.status is distinct from 'pending' then
    raise exception 'This offer has already been decided or withdrawn.';
  end if;
  select d.user_id, d.status, d.published
    into deal_owner, deal_status, deal_published
    from public.published_deals d
   where d.id = new.deal_id;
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
