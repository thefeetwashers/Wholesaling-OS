-- Slice 173 — Wire the Vendor Marketplace: vendor bid-request
-- statuses gain the vendor's answer (accepted / declined).
--
-- ⚠️ WRITTEN BUT NOT APPLIED — flagged in the Slice 173 ledger
-- entry. Apply in the Supabase SQL editor, in order, after the
-- Slice 172 migration.
--
-- Why this exists: vendor_bid_requests.status was created
-- (20261115110000_winwin_ecosystem.sql) with a CHECK allowing only
-- 'open' / 'bids_received' / 'awarded' — a vocabulary with no way
-- for the chosen vendor to answer a request. Slice 173 builds the
-- vendor's office (the bid inbox VendorBidModal has promised since
-- Slice 122), and the vendor's Accept / Decline there writes
-- 'accepted' / 'declined' through setBidRequestStatus. Without this
-- widening, the live CHECK refuses those two writes; the vendor
-- office surfaces that refusal honestly until this file is applied.
-- The three existing values are preserved exactly — none renamed,
-- none removed — and no row's stored status changes.
--
-- Idempotent: the constraint is dropped if present and recreated.

alter table public.vendor_bid_requests
  drop constraint if exists vendor_bid_requests_status_check;

alter table public.vendor_bid_requests
  add constraint vendor_bid_requests_status_check
  check (status in ('open', 'accepted', 'declined', 'bids_received', 'awarded'));

-- Rollback (commented out — restores the Slice 122 vocabulary;
-- refuses to run while any row carries 'accepted' or 'declined',
-- which is correct: narrow only after those answers are resolved):
-- alter table public.vendor_bid_requests
--   drop constraint if exists vendor_bid_requests_status_check;
-- alter table public.vendor_bid_requests
--   add constraint vendor_bid_requests_status_check
--   check (status in ('open', 'bids_received', 'awarded'));
