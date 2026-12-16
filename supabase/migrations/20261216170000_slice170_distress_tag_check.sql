-- ============================================================================
-- WholesalingOS — Slice 170: widen the live lead_distress_tags tag
-- CHECK so the code's eviction tag can actually be saved.
-- Migration file ONLY. NOT APPLIED. NOT LIVE.
--
-- ⚠️ FOUNDER / REVIEWER: this is the ONE schema change Slice 170
-- needs, and it exists because of a defect the live CHECK readout
-- caught on Dec 16, 2026. Slice 162 added 'eviction' to the code
-- tag vocabulary (DISTRESS_TAGS in lib/distress.ts) believing no
-- CHECK existed — none exists in the COMMITTED migrations (the
-- leads.distress_tag column was added as plain text by migration
-- 20261115120000). The live database tells a different story: the
-- Dec 16, 2026 pg_get_constraintdef readout shows a live CHECK,
-- lead_distress_tags_tag_check on public.lead_distress_tags,
-- allowing ONLY these ten values:
--   tax_delinquency, code_violation, vacant, probate_inherited,
--   fire_damage, pre_foreclosure, auction, divorce_partition,
--   stale_listing, out_of_area_owner
-- (That constraint was evidently created outside the committed
-- migration history; this file records it as found, verbatim.)
--
-- Writer mapping (Slice 170, Step 0): the ONLY insert into
-- public.lead_distress_tags anywhere in the code is addTag() in
-- lib/distress.ts, whose only caller is components/LeadTags.tsx,
-- which passes a key picked from DISTRESS_TAGS. The emittable
-- values are therefore exactly the 11 DISTRESS_TAGS keys — the
-- ten live values plus 'eviction'. (Checked and NOT writers of
-- this table: lib/watchlist.ts's 'eviction' event type writes
-- lead_events under its own CHECK; the CsvLeadImporter's
-- 'eviction' writes the plain-text leads.distress_tag column,
-- which carries no CHECK.) So today, picking Eviction in the
-- LeadTags picker and saving is REJECTED by the live database.
--
-- This file drops and recreates the CHECK with the union: the
-- ten live values preserved EXACTLY (none renamed, none removed)
-- plus 'eviction'. No data changes; existing rows already satisfy
-- the wider list by construction.
--
-- Idempotent: re-running changes nothing (the constraint is
-- dropped if present and recreated with the same definition).
-- Run in the Supabase SQL editor against the WholesalingOS
-- project only.
-- ============================================================================

alter table public.lead_distress_tags
  drop constraint if exists lead_distress_tags_tag_check;

alter table public.lead_distress_tags
  add constraint lead_distress_tags_tag_check
  check (tag in (
    'tax_delinquency',
    'code_violation',
    'vacant',
    'probate_inherited',
    'fire_damage',
    'pre_foreclosure',
    'auction',
    'divorce_partition',
    'stale_listing',
    'out_of_area_owner',
    'eviction'
  ));

-- Rollback (restores the original live 10-value list exactly as
-- the Dec 16, 2026 readout found it — only safe once no
-- 'eviction' rows exist in lead_distress_tags):
--   alter table public.lead_distress_tags
--     drop constraint if exists lead_distress_tags_tag_check;
--   alter table public.lead_distress_tags
--     add constraint lead_distress_tags_tag_check
--     check (tag in (
--       'tax_delinquency',
--       'code_violation',
--       'vacant',
--       'probate_inherited',
--       'fire_damage',
--       'pre_foreclosure',
--       'auction',
--       'divorce_partition',
--       'stale_listing',
--       'out_of_area_owner'
--     ));
