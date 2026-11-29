-- Slice 145 (fix-first, audit Nov 29, 2026) — public_slug uniqueness guard.
--
-- Live ground truth (parent, Nov 29): public.profiles has NO unique
-- constraint on public_slug, and the seller-page RPCs resolve a slug
-- with SELECT INTO (arbitrary first row on a duplicate). A duplicate
-- slug can therefore send /sell/[slug] visitors to the wrong seller.
-- No UNIQUE is added here (that would diverge from live ground truth
-- — a founder decision). Instead this SECURITY DEFINER helper lets
-- the seller-page save refuse a slug another profile already holds:
-- owner-only RLS cannot see other users' rows, so the check cannot
-- live in app code alone. Returns true when no OTHER profile holds
-- the slug (the caller's own row is excluded via auth.uid()).
-- The app call is in lib/portals.ts saveSellerPageSettings, which
-- proceeds without the check (pre-migration behavior) only when the
-- function does not exist yet; any other failure throws.
--
-- Idempotent: CREATE OR REPLACE. Grants in-file. No fake data.
-- NOT APPLIED. NOT LIVE.
--
-- Rollback (only if this migration itself must be undone):
--   drop function if exists public.check_slug_available(text);

CREATE OR REPLACE FUNCTION public.check_slug_available(p_slug text)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select not exists (select 1 from public.profiles where public_slug = lower(trim(p_slug)) and id is distinct from auth.uid()); $function$;

grant execute on function public.check_slug_available(text) to authenticated;
grant execute on function public.check_slug_available(text) to service_role;
