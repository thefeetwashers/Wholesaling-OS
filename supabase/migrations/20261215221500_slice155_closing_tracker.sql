-- Slice 155 — Closing Tracker: the deal-to-close chain on an
-- acquisition offer, once it is under contract.
--
-- What this migration does — ONE small, additive change,
-- idempotent, guarded by nothing that can roll back its own
-- DDL:
--
--   public.acquisition_offers gains seven nullable columns,
--   every one with NO default, so a blank means "not entered
--   yet", never zero and never a platform suggestion:
--
--     title_company_name text  — the title company the
--       wholesaler is closing with, stored as the NAME they
--       typed or picked. The title_companies directory (the
--       legacy table, 7 rows) and the title packet concept
--       already exist from earlier slices; this slice does NOT
--       build a second title system and adds NO foreign key —
--       the name on the offer is the wholesaler's own record
--       of who is closing their deal.
--     emd_amount numeric       — the earnest money amount the
--       wholesaler records. CHECK: null or >= 0.
--     emd_held_by text         — who holds that earnest money,
--       as the wholesaler typed it (usually the title company).
--     closing_date date        — the scheduled closing date.
--     payout_amount numeric    — the assignment fee the
--       wholesaler records as actually received. CHECK: null
--       or >= 0. Deliberately separate from
--       target_assignment_fee (Slice 149): the target is what
--       the wholesaler aimed for; this is what they say
--       arrived. One never overwrites the other.
--     payout_date date         — the date that fee arrived.
--     closing_notes text       — the wholesaler's own closing
--       notes.
--
--   The two money CHECKs are added in DO blocks that skip
--   creation when the constraint already exists (PostgreSQL
--   has no ADD CONSTRAINT IF NOT EXISTS), so this file
--   re-runs cleanly end to end.
--
-- MONEY TRUTH, printed here because this slice touches money:
-- this tracker RECORDS what the wholesaler enters. The
-- platform does not hold earnest money, does not hold or move
-- the assignment fee, does not verify anything with the title
-- company, and does not pay anyone. Every figure below is the
-- wholesaler's own record of their own deal — the same REAL
-- ONLY rule as every other column on this table.
--
-- RLS: NO change. The owner-only policies from Slice 149
-- (insert / select / update / delete, each gated on
-- owner_id = auth.uid(), no operator read, no anon access)
-- cover these columns exactly as they cover the existing
-- ones — a closing record is the owner's private working
-- data, never published from this table.
--
-- GRANTS: none needed, and that is true here for a specific
-- reason: Slice 149 granted select / insert / update /
-- delete ON THE TABLE public.acquisition_offers to
-- authenticated and to service_role. Table-level grants in
-- PostgreSQL cover every column of the table, including
-- columns added later — unlike a table CREATED without
-- grants (the Nov 17 lesson), an ALTER that only adds
-- columns needs no new grant. (Column-level grants, if any
-- existed, would be a different story; none do on this
-- table.)
--
-- No fake data is seeded. No title company, amount, date, or
-- closing is invented anywhere in this slice.

-- The seven closing-tracker columns. Each ADD COLUMN is
-- IF NOT EXISTS, nullable, and carries NO default.
alter table public.acquisition_offers
  add column if not exists title_company_name text;
alter table public.acquisition_offers
  add column if not exists emd_amount numeric;
alter table public.acquisition_offers
  add column if not exists emd_held_by text;
alter table public.acquisition_offers
  add column if not exists closing_date date;
alter table public.acquisition_offers
  add column if not exists payout_amount numeric;
alter table public.acquisition_offers
  add column if not exists payout_date date;
alter table public.acquisition_offers
  add column if not exists closing_notes text;

-- Money CHECKs: earnest money and the recorded payout are
-- either not entered (null) or a number of 0 or more — the
-- same >= 0 rule as every money column Slice 149 put on this
-- table. Named explicitly (not left to an inline auto-name)
-- and created only when missing, so the file re-runs.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'acquisition_offers_emd_amount_check'
      and conrelid = 'public.acquisition_offers'::regclass
  ) then
    alter table public.acquisition_offers
      add constraint acquisition_offers_emd_amount_check
      check (emd_amount is null or emd_amount >= 0);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'acquisition_offers_payout_amount_check'
      and conrelid = 'public.acquisition_offers'::regclass
  ) then
    alter table public.acquisition_offers
      add constraint acquisition_offers_payout_amount_check
      check (payout_amount is null or payout_amount >= 0);
  end if;
end $$;

-- Rollback (only if this migration itself must be undone —
-- run by hand, never automatically):
--   alter table public.acquisition_offers
--     drop constraint if exists acquisition_offers_emd_amount_check;
--   alter table public.acquisition_offers
--     drop constraint if exists acquisition_offers_payout_amount_check;
--   alter table public.acquisition_offers
--     drop column if exists title_company_name,
--     drop column if exists emd_amount,
--     drop column if exists emd_held_by,
--     drop column if exists closing_date,
--     drop column if exists payout_amount,
--     drop column if exists payout_date,
--     drop column if exists closing_notes;
