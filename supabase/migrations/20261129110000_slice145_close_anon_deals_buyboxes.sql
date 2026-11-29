-- Slice 145 (fix-first, audit Nov 29, 2026) — A2 + A3.
--
-- A2. Anonymous users could read full legacy `deals` rows. Policy
-- "anyone reads deals behind public listings"
-- (20261119100600:52-57) granted SELECT TO anon on the whole row
-- (assignment_fee + documents jsonb carrying property_address)
-- whenever a public active marketplace_listings row pointed at
-- it, plus an anon SELECT grant on the table — so the API-docs
-- claim "legacy deals NEVER exposed" was false at the DB level.
--
-- App-code check first (this slice, Nov 29): grep of every
-- `from('deals')` call in the repo finds ONLY signed-in,
-- caller-scoped reads, all through the browser client with the
-- user's session — owner reads (lib/deals.ts loadDeals,
-- lib/portals.ts loadSellerDeals/loadBuyerDeals/accept flow,
-- lib/kpis.ts, lib/money.ts, lib/tax-export.ts,
-- lib/weekly-report.ts, all `eq('owner_id', userId)` or
-- `documents->>buyer_user` / `seller_user` = caller), the
-- wholesaler's own TitlePacket read (components/TitlePacket.tsx,
-- deals behind the wholesaler's own listings), and the
-- marketplace_listings -> deals join in lib/portals.ts (buyer
-- feed, signed-in). No API route reads `deals`, and no public /
-- signed-out page reads it. Public deal facts are served only
-- through `published_deals` (anon SELECT on published rows
-- only). So NO app-code rerouting was needed: dropping the anon
-- policy + anon SELECT grant breaks no read the app makes.
--
-- A3. Legacy `buy_boxes` readable by every signed-in user.
-- Policy "buy boxes readable by signed-in users" ... using (true)
-- (20261119100000:36-40). Grep this slice (Nov 29): the legacy
-- table has ZERO app readers — every buy-box read/write in the
-- app goes through public.wholesaler_buy_boxes (Slice 136 merge;
-- lib/buy-box.ts, lib/match-buy-box.ts, app/buyers/page.tsx).
-- The only remaining reference is the count inside
-- public.admin_aggregates() (20261119101200), which counts rows,
-- never exposes one. The table is truly dead — but it is NOT
-- dropped (rows may exist live; dropping is a separate founder
-- decision). The policy is restricted to owner-only
-- (user_id = auth.uid()), matching the "buyers manage own buy
-- boxes" policy already on the table.
--
-- Idempotent: DROP POLICY IF EXISTS before each CREATE POLICY;
-- REVOKE is a no-op when the privilege is already gone.
-- Grants: no new grants. The anon SELECT grant on `deals` is
-- revoked below; anon keeps REFERENCES / TRIGGER / TRUNCATE as
-- dumped (those grant no data access).
--
-- Rollback (only if this migration itself must be undone):
--   create policy "anyone reads deals behind public listings"
--     on public.deals for select to anon
--     using (exists (select 1 from marketplace_listings ml
--       where ml.deal_id = deals.id
--         and ml.visibility = 'public'
--         and ml.listing_status = 'active'));
--   grant select on public.deals to anon;
--   drop policy if exists "buy boxes readable by owner only"
--     on public.buy_boxes;
--   create policy "buy boxes readable by signed-in users"
--     on public.buy_boxes for select to authenticated using (true);

-- A2: close the anonymous read of legacy deals.
drop policy if exists "anyone reads deals behind public listings" on public.deals;
revoke select on public.deals from anon;

-- Verification (run live after applying; expect zero rows):
--   select grantee, privilege_type
--     from information_schema.role_table_grants
--    where table_schema = 'public' and table_name = 'deals'
--      and grantee = 'anon' and privilege_type = 'SELECT';
--   select policyname from pg_policies
--    where schemaname = 'public' and tablename = 'deals'
--      and policyname = 'anyone reads deals behind public listings';

-- A3: legacy buy_boxes becomes owner-only (table kept, not dropped).
drop policy if exists "buy boxes readable by signed-in users" on public.buy_boxes;
create policy "buy boxes readable by owner only"
  on public.buy_boxes
  for select
  to authenticated
  using (user_id = auth.uid());
