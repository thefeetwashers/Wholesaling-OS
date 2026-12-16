-- ============================================================================
-- WholesalingOS — Slice 168: Find the Property — parcel / folio
-- number on probate leads.
-- Migration file ONLY. NOT APPLIED. NOT LIVE.
--
-- ⚠️ FOUNDER / REVIEWER: this is the ONE schema change Slice 168
-- needs. probate_leads (Slice 127, migration 20261115150000)
-- carries property_address — its own column comment says "null
-- until the wholesaler finds it on the [appraiser]" — but NO
-- parcel / folio column anywhere: not in the migration, not in
-- the ProbateLead type, not in the Case File. The founder's
-- Dec 16, 2026 question is exactly this gap: probate and
-- pipeline leads often show a PARCEL NUMBER instead of the
-- property address, and the county property appraiser is the
-- bridge between a name / parcel number and the house. The
-- pipeline board's table (public.leads) has carried parcel_id
-- since Slice 56; probate_leads never got one, so a parcel
-- number found on the appraiser for a probate case had nowhere
-- to be saved.
--
-- This file adds exactly one nullable column, no default, no
-- backfill, no data created:
--   probate_leads.parcel_id text
-- A NULL means "no parcel number saved yet" — it is never
-- defaulted to a number the wholesaler did not find.
--
-- Until this migration is applied, the Case File degrades
-- honestly: reads return no parcel_id (the row type reads it
-- defensively, so the field is simply absent), and a parcel
-- save attempt surfaces a plain "needs its Slice 168 database
-- update applied first — nothing was saved" message instead of
-- a bare database error or a fake success. Everything else in
-- Slice 168 (the appraiser search actions, the copy buttons,
-- the address save-back through the existing
-- updateProbatePropertyAddress, the explainer, the whole
-- Pipeline Board half) works without it.
--
-- Idempotent: re-running changes nothing. Run in the Supabase SQL
-- editor against the WholesalingOS project only, after
-- 20261115150000_probate_leads.sql.
-- ============================================================================

alter table public.probate_leads
  add column if not exists parcel_id text;

comment on column public.probate_leads.parcel_id is
  'Slice 168 — the parcel / folio number the wholesaler found on the county property appraiser for this case. NULL = not found yet; never defaulted.';

-- Rollback (only if this migration itself must be undone):
--   alter table public.probate_leads drop column if exists parcel_id;
