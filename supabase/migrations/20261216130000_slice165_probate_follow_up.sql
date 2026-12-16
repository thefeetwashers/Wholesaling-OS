-- ============================================================================
-- WholesalingOS — Slice 165: Probate Power-Up — per-lead follow-up date.
-- Migration file ONLY. NOT APPLIED. NOT LIVE.
--
-- ⚠️ FOUNDER / REVIEWER: this is the ONE schema change Slice 165 needs.
-- probate_leads (Slice 127, migration 20261115150000) carries NO
-- follow-up date column — the probate desk had last-contact history
-- (probate_lead_activity) but nowhere to store "follow up on this
-- date", which the Probate Case File (Slice 165) sets per lead and
-- the desk list shows as a "Follow up: {date}" chip. public.leads
-- already has follow_up_date; probate_leads never got one.
--
-- This file adds exactly one nullable column, no default, no
-- backfill, no data created:
--   probate_leads.follow_up_date date
-- A NULL means "no follow-up set" — it is never defaulted to a
-- date the wholesaler did not choose.
--
-- Until this migration is applied, the Case File degrades
-- honestly: reads return no follow_up_date (the chip simply does
-- not render) and a save attempt surfaces the database error in
-- the UI instead of reporting success. Everything else in the
-- Case File (case, people, skip-trace, letters, activity notes
-- via the existing probate_lead_activity table) works without it.
--
-- Idempotent: re-running changes nothing. Run in the Supabase SQL
-- editor against the WholesalingOS project only, after
-- 20261115150000_probate_leads.sql.
-- ============================================================================

alter table public.probate_leads
  add column if not exists follow_up_date date;

comment on column public.probate_leads.follow_up_date is
  'Slice 165 — the wholesaler''s own follow-up date for this probate case. NULL = no follow-up set; never defaulted.';

-- Rollback (only if this migration itself must be undone):
--   alter table public.probate_leads drop column if exists follow_up_date;
