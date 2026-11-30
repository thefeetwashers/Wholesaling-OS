-- Slice 147 (client-ready fix, Nov 30, 2026) — JV Board RLS infinite-recursion fix.
--
-- Found live Nov 30, 2026, 03:29 EST, dashboard re-check: opening the JV Board
-- shows "infinite recursion detected in policy for relation \"jv_listings\"" and
-- no JV listings load.
--
-- Root cause (verified in migration 20261115110000_winwin_ecosystem.sql): the
-- jv_listings policy "accepted partner reads partnered listing" queries
-- public.jv_interests, while the jv_interests policies "originator reads
-- interests on own listings" and "originator answers jv interest" query
-- public.jv_listings. Evaluating any JV Board read walks
-- jv_listings -> jv_interests -> jv_listings -> ... until Postgres aborts.
--
-- Fix (same SECURITY DEFINER helper pattern as is_operator() /
-- is_wholesaler()): the two cross-table checks move into SECURITY DEFINER
-- functions, which run with the function owner's rights and do NOT re-enter
-- RLS, breaking the cycle. No policy meaning changes: the same rows are
-- visible to the same callers, only the check no longer recurses.
--
-- Idempotent: CREATE OR REPLACE for the functions, DROP POLICY IF EXISTS +
-- CREATE POLICY for the three policies. Grants in-file. No fake data.
-- NOT APPLIED. NOT LIVE.

create or replace function public.is_jv_listing_originator(p_listing_id uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from public.jv_listings
    where id = p_listing_id
      and originating_wholesaler_id = auth.uid()
  );
$$;

create or replace function public.has_accepted_jv_interest(p_listing_id uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from public.jv_interests
    where jv_listing_id = p_listing_id
      and wholesaler_id = auth.uid()
      and status = 'accepted'
  );
$$;

revoke execute on function public.is_jv_listing_originator(uuid) from public;
revoke execute on function public.has_accepted_jv_interest(uuid) from public;
grant execute on function public.is_jv_listing_originator(uuid) to authenticated, service_role;
grant execute on function public.has_accepted_jv_interest(uuid) to authenticated, service_role;

-- jv_interests: the originator reads interests on their own listings.
drop policy if exists "originator reads interests on own listings" on public.jv_interests;
create policy "originator reads interests on own listings"
  on public.jv_interests
  for select
  to authenticated
  using (public.is_jv_listing_originator(jv_listing_id));

-- jv_interests: the originator accepts or declines an interest.
drop policy if exists "originator answers jv interest" on public.jv_interests;
create policy "originator answers jv interest"
  on public.jv_interests
  for update
  to authenticated
  using (public.is_jv_listing_originator(jv_listing_id))
  with check (
    status in ('accepted', 'declined')
    and public.is_jv_listing_originator(jv_listing_id)
  );

-- jv_listings: a partner whose interest was accepted reads the partnered listing.
drop policy if exists "accepted partner reads partnered listing" on public.jv_listings;
create policy "accepted partner reads partnered listing"
  on public.jv_listings
  for select
  to authenticated
  using (
    status = 'partnered'
    and public.has_accepted_jv_interest(id)
  );
