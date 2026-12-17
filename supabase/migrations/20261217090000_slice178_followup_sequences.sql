-- ============================================================================
-- WholesalingOS — Slice 178: Follow-Up Sequences + Lead Activity Timeline.
-- Migration file ONLY. NOT APPLIED. NOT LIVE.
--
-- ⚠️ FOUNDER / REVIEWER: this migration is REQUIRED before the
-- Slice 178 follow-up sequences can be started or shown. Until
-- it is applied, the app degrades honestly, exactly like
-- Slices 167/170/174/175/176 did: the sequence loaders read as
-- "no sequence yet", a start attempt answers in words that
-- the follow-up update has not been applied (nothing is
-- recorded and no step is ever claimed scheduled), the
-- Follow-ups Due view shows its honest not-set-up state, and
-- every pre-existing surface keeps working exactly as before.
-- The Lead Activity Timeline does NOT depend on this file —
-- public.lead_events already exists live; the timeline only
-- reads it.
-- Nothing is faked in the meantime.
--
-- WHY A NEW TABLE (Step 0, read from the live baseline
-- supabase/baseline/live-schema-baseline-2026-12-16.md and the
-- code before building): a running sequence needs a current
-- step, a sequence status, a start date, and a next-due date.
-- public.leads carries exactly ONE date (follow_up_date) and
-- no step or sequence-status column; leads.mctp is owned by
-- the enricher (lib/enrich.ts writes the whole object);
-- public.lead_events' event_type CHECK (foreclosure,
-- eviction, lien, code_violation, other) cannot name sequence
-- steps; public.outreach logs prepared/sent messages but
-- carries no due date or step state. So the sequence state
-- gets ONE small table of its own:
--
-- WHAT IT CHANGES (one new table, nothing else):
--   public.lead_followup_sequences — one row = one
--   wholesaler's follow-up sequence on ONE of their own
--   leads. The step WORDING and day offsets are NOT stored
--   here and NOT duplicated in the database: they live in the
--   Scripts desk (lib/scripts-data.ts — the follow-up drip
--   templates), and this row stores only the position:
--     sequence_key  — which scripts-desk sequence this is
--                     ('seller_followup_drip', the only one
--                     the desk carries today).
--     current_step  — 0-based index into that sequence's
--                     steps; the step the wholesaler owes next.
--     status        — 'active' | 'completed' | 'stopped'.
--     started_on    — the date the sequence was started;
--                     every step's due date is computed as
--                     started_on + the template's own day
--                     offset, never re-anchored.
--     next_due      — the stored due date of the current
--                     step (started_on + its offset), kept on
--                     the row so due-ness is read from stored
--                     dates only; NULL once the sequence is
--                     completed or stopped.
--   The row mirrors its next_due onto the lead's own
--   leads.follow_up_date through the app (the boards' next-
--   step lines already read that column), and clears the
--   mirror when the sequence ends — only when the lead's
--   follow_up_date still equals the sequence's next_due, so
--   a date the wholesaler set by hand is never wiped.
--   Sequence history is NOT stored here: starting, each
--   done/skipped step, completion, and stopping are written
--   as public.lead_events rows (event_type 'other', the only
--   value the live CHECK offers for them, with the words in
--   notes) and read back by the Lead Activity Timeline.
--   NO money column exists on this table at all.
--
-- UNIQUENESS: one ACTIVE sequence per (owner, lead) — a
-- partial unique index, because a plain UNIQUE would also
-- block a fresh sequence after an old one completed. A
-- second start while one is active is refused by the index
-- and the app reports the running sequence instead.
--
-- ACCESS: RLS enabled. The owner manages ONLY their own rows
-- (owner_id = auth.uid() for SELECT/INSERT/UPDATE/DELETE).
-- The app re-fences every read and write the same way, and
-- refuses to start a sequence on a do-not-contact lead
-- (leads.do_not_contact or consent_status 'opted_out') or a
-- dead lead before it ever reaches this table. No anon
-- grant, no policy uses (true), no operator access.
--
-- WHAT IT DOES NOT TOUCH: no existing table, column, CHECK,
-- or policy is added, altered, or dropped. leads,
-- lead_events (its CHECK keeps exactly its five live
-- values), and outreach are exactly as they were. The only
-- CHECKs in this file are on the NEW table itself.
-- Idempotent: CREATE TABLE IF NOT EXISTS, CREATE UNIQUE
-- INDEX IF NOT EXISTS, DROP POLICY IF EXISTS before CREATE
-- POLICY, grants re-issued.
--
-- Commented rollback (do NOT run as part of applying):
--   drop table if exists public.lead_followup_sequences;
-- ============================================================================

create table if not exists public.lead_followup_sequences (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  owner_id uuid not null,
  lead_id uuid not null references public.leads (id) on delete cascade,
  sequence_key text not null default 'seller_followup_drip',
  current_step integer not null default 0 check (current_step >= 0),
  status text not null default 'active' check (status in ('active', 'completed', 'stopped')),
  started_on date not null,
  next_due date
);

create unique index if not exists lead_followup_sequences_one_active
  on public.lead_followup_sequences (owner_id, lead_id)
  where status = 'active';

create index if not exists lead_followup_sequences_owner_due_idx
  on public.lead_followup_sequences (owner_id, next_due)
  where status = 'active';

alter table public.lead_followup_sequences enable row level security;

drop policy if exists "owner manages own followup sequences" on public.lead_followup_sequences;
create policy "owner manages own followup sequences"
  on public.lead_followup_sequences
  for all
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

grant select, insert, update, delete on public.lead_followup_sequences to authenticated;
