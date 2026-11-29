-- Slice 145 (fix-first, audit Nov 29, 2026) — A14: close the
-- concurrent double-save race on marketplace_listings.
--
-- THE APP-CODE FIX (normal path, Worker C, lib/escrow.ts
-- createListingForDeal): select-then-insert — reuse the existing
-- listing for the (owner_id, deal_id) instead of inserting a new
-- one on every escrow save. That fixes the ordinary double-save.
-- THIS MIGRATION closes only the remaining race: two concurrent
-- saves can both SELECT, both find nothing, and both INSERT,
-- because public.marketplace_listings has NO unique constraint
-- on (owner_id, deal_id) (20261119100500: 10 live columns, no
-- FKs, no indexes — the Nov 19 live dump lists none). The unique
-- index below makes the second concurrent INSERT fail instead
-- of creating a second row.
--
-- REFERENCE CHECK (read before writing; the order matters):
--   * public.escrow_files.listing_id (uuid NOT NULL,
--     20261119100800) — NO database FK, but a LOGICAL reference
--     to marketplace_listings(id): lib/escrow.ts, lib/calendar.ts,
--     lib/deadlines.ts and components/TitlePacket.tsx all join
--     escrow files to listings by that id, and buyer_record
--     (20261119101200:108-109, 20261129110400:144-145) joins
--     escrow_files -> marketplace_listings -> deals on it.
--     Re-pointed to the keeper below before any delete.
--   * public.offers.listing_id (uuid NOT NULL, 20261119100700)
--     — likewise NO database FK, but a LOGICAL reference to
--     marketplace_listings(id): lib/portals.ts:222-266 loads
--     offers and joins them to listings by id, and :324 looks
--     a listing up by offer.listing_id. An offers row left
--     pointing at a deleted duplicate would dangle (its listing
--     join misses). Re-pointed to the keeper below as well —
--     this is an extension of the briefed step (a), which named
--     only escrow_files; the re-point path exists for offers
--     too, so deleting without it would have been unsafe.
--   * public.deals policies (20261119100600) reference
--     marketplace_listings only by deal_id in EXISTS subqueries
--     (read-only) — unaffected by which listing row survives,
--     since the keeper carries the same owner_id + deal_id.
--   * No other table references marketplace_listings (grep of
--     all migrations + app code, Nov 29).
-- No database FK exists on either referencing column, so the
-- delete cannot fail on a constraint — but the re-points above
-- are what keep the logical references intact.
--
-- KEEPER: the earliest row per (owner_id, deal_id), by
-- (created_at, id) — the same earliest-first order Worker C's
-- select-then-insert uses (created_at asc, limit 1), with id
-- as the deterministic tiebreak. Expected case: NO duplicates
-- exist (marketplace_listings was 0 rows on Nov 19, 2026), so
-- steps (a) + (b) are no-ops and only the index lands. Every
-- step is guarded on the tables existing, so the migration
-- applies cleanly on a database without the tables too.
--
-- Idempotent: the re-points touch only rows whose listing_id is
-- a non-keeper duplicate; the delete removes only non-keeper
-- duplicates; CREATE UNIQUE INDEX IF NOT EXISTS. No fake data.
-- NOT APPLIED. NOT LIVE.
--
-- Rollback (only if this migration itself must be undone):
--   drop index if exists public.marketplace_listings_owner_deal_unique;
--   -- The re-points and the duplicate delete cannot be un-run
--   -- without knowing which rows they touched (expected: none —
--   -- the table was empty Nov 19, 2026).

-- (a1) Re-point escrow files off duplicate listings, onto the
-- keeper (earliest (created_at, id) per (owner_id, deal_id)).
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'marketplace_listings')
     and exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'escrow_files') then
    with keepers as (
      select distinct on (owner_id, deal_id) id as keeper_id, owner_id, deal_id
        from public.marketplace_listings
       order by owner_id, deal_id, created_at asc, id asc
    )
    update public.escrow_files ef
       set listing_id = k.keeper_id
      from public.marketplace_listings ml
      join keepers k on k.owner_id = ml.owner_id and k.deal_id = ml.deal_id
     where ef.listing_id = ml.id
       and ml.id <> k.keeper_id;
  else
    raise notice 'Slice 145 A14: marketplace_listings / escrow_files not present — escrow re-point skipped.';
  end if;
end $$;

-- (a2) Re-point offers off duplicate listings, onto the keeper.
-- Same pattern as (a1): offers.listing_id is a logical reference
-- to marketplace_listings(id) with no database FK (see header).
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'marketplace_listings')
     and exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'offers') then
    with keepers as (
      select distinct on (owner_id, deal_id) id as keeper_id, owner_id, deal_id
        from public.marketplace_listings
       order by owner_id, deal_id, created_at asc, id asc
    )
    update public.offers o
       set listing_id = k.keeper_id
      from public.marketplace_listings ml
      join keepers k on k.owner_id = ml.owner_id and k.deal_id = ml.deal_id
     where o.listing_id = ml.id
       and ml.id <> k.keeper_id;
  else
    raise notice 'Slice 145 A14: marketplace_listings / offers not present — offers re-point skipped.';
  end if;
end $$;

-- (b) Delete the duplicate listings, keeping the earliest
-- (created_at, id) per (owner_id, deal_id). No-op when no
-- duplicates exist (the expected case).
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'marketplace_listings') then
    delete from public.marketplace_listings ml
     using (
       select distinct on (owner_id, deal_id) id as keeper_id, owner_id, deal_id
         from public.marketplace_listings
        order by owner_id, deal_id, created_at asc, id asc
     ) k
     where ml.owner_id = k.owner_id
       and ml.deal_id = k.deal_id
       and ml.id <> k.keeper_id;
  else
    raise notice 'Slice 145 A14: marketplace_listings not present — duplicate delete skipped.';
  end if;
end $$;

-- (c) The race closer: one listing per (owner, deal). A
-- concurrent second INSERT now fails on the unique index instead
-- of creating a second row; the app's select-then-insert is the
-- normal path and this index is the backstop only.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'marketplace_listings') then
    execute 'create unique index if not exists marketplace_listings_owner_deal_unique on public.marketplace_listings (owner_id, deal_id)';
  else
    raise notice 'Slice 145 A14: marketplace_listings not present — unique index NOT created.';
  end if;
end $$;
