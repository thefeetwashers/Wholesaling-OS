-- Slice 145 (fix-first, audit Nov 29, 2026) — A26: baseline
-- definitions for three live RPCs that had no definition in any
-- committed migration.
--
-- LIVE SOURCE: pg_get_functiondef, Nov 29, 2026 (parent). The
-- bodies below are copied VERBATIM — do not paraphrase or
-- normalise them. The live definitions are the truth; the repo
-- previously had none of the three, so every caller (below) was
-- calling a function the repo could not prove exists.
--
--   * claim_deal — called from the signed-in browser session
--     by lib/portals.ts claimDeal() (SellerPortal "Link deal").
--     GRANT EXECUTE to authenticated (+ service_role, repo
--     convention). The A4 fix keeps claiming through this RPC
--     only: the raw direct-update RLS claim policy is dropped
--     in 20261129110100. Honest limit, stated in that file too:
--     the RPC claims any unlinked deal to whoever holds the
--     deal ID — the deal ID is the credential the wholesaler
--     shares with the seller (paste-the-ID flow).
--   * public_referrer_id — called by components/AuthPanel.tsx
--     ensureProfile (lines ~46-58) to resolve a stashed ?ref=
--     slug to a profile id at signup. The caller is AUTHENTICATED
--     only: ensureProfile runs only when a session user exists
--     (supabase.auth.getSession / onAuthStateChange, `if (u)`),
--     so the grant is authenticated (+ service_role), NOT anon —
--     an anonymous visitor never reaches this call. A SECURITY
--     DEFINER function still needs the caller to hold EXECUTE,
--     which is why the grant matters at all. The function
--     lower-cases and trims the slug itself, so Worker E's A25
--     stash (ws_ref / ws_invite_ref, passed raw) needs no
--     normalisation at the stash site — no flag.
--   * my_referral_stats — called by lib/referral.ts
--     loadMyReferralStats() from the signed-in referrer portal.
--     GRANT EXECUTE to authenticated (+ service_role). NOTE:
--     'paid' counts profiles with subscription_status =
--     'active' — that is the LIVE definition, kept verbatim;
--     it is NOT "fixed" into a payment check here.
--
-- All three are SECURITY DEFINER in the live definition and
-- stay that way. GRANTs are in this file (the Nov 17 lesson).
-- Idempotent: CREATE OR REPLACE. No fake data. NOT APPLIED.
-- NOT LIVE.
--
-- Rollback (only if this migration itself must be undone):
--   drop function if exists public.claim_deal(uuid);
--   drop function if exists public.public_referrer_id(text);
--   drop function if exists public.my_referral_stats();

CREATE OR REPLACE FUNCTION public.claim_deal(p_deal_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  n int;
begin
  update public.deals
    set seller_user = auth.uid()
    where id = p_deal_id and seller_user is null;
  get diagnostics n = row_count;
  return n > 0;
end;
$function$;

grant execute on function public.claim_deal(uuid) to authenticated;
grant execute on function public.claim_deal(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.public_referrer_id(p_slug text)
 RETURNS uuid
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select id from public.profiles where public_slug = lower(trim(p_slug)) limit 1; $function$;

grant execute on function public.public_referrer_id(text) to authenticated;
grant execute on function public.public_referrer_id(text) to service_role;

CREATE OR REPLACE FUNCTION public.my_referral_stats()
 RETURNS TABLE(signed_up bigint, paid bigint)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select count(*)::bigint, count(*) filter (where subscription_status = 'active')::bigint from public.profiles where referred_by = auth.uid(); $function$;

grant execute on function public.my_referral_stats() to authenticated;
grant execute on function public.my_referral_stats() to service_role;
