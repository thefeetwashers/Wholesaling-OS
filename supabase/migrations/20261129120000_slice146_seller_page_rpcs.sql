-- Slice 146 — seller-page RPC baseline: definitions for the four
-- live RPCs that had no definition in any committed migration.
-- The seller page is NOT broken — all four exist live; the
-- definitions were only missing from the repo, so the repo could
-- not prove they exist.
--
-- LIVE SOURCE: pg_get_functiondef, Nov 29, 2026 (parent). The
-- bodies below are copied VERBATIM — do not paraphrase, normalise,
-- or "fix" anything, including the quirks noted inline (the
-- p_website honeypot in submit_seller_lead, the 2-hour freshness
-- guard and the owner / list_source checks in
-- complete_seller_lead). The live definitions are the truth.
--
-- Order matters: submit_seller_lead is defined BEFORE
-- submit_seller_lead_v2, because v2 calls it.
--
-- GRANT DECISION — DIFFERENT from the A26 RPCs (20261129110600,
-- authenticated-only), verified from the call sites, not copied:
--   * get_seller_page — lib/portals.ts loadPublicSellerPage()
--     (line ~557), called by the PUBLIC seller page
--     app/sell/[slug]/page.tsx, which states "No account needed"
--     and has no auth code at all (no sign-in, no session check).
--   * submit_seller_lead — lib/portals.ts submitSellerLead() /
--     submitSellerLeadWithId() (lines ~576, ~599), same public
--     page, same anonymous visitor.
--   * submit_seller_lead_v2 — lib/storefront.ts
--     submitSellerLeadStep1() (line ~260), step 1 of the public
--     two-step seller form, same anonymous visitor.
--   * complete_seller_lead — lib/storefront.ts completeSellerLead()
--     (line ~309), step 2 of the same public form, same visitor.
--   All four are invoked through the single browser client in
--   lib/supabase.ts, built with NEXT_PUBLIC_SUPABASE_ANON_KEY —
--   there is no service-role client in browser code — so an
--   anonymous visitor reaches them as role anon. A SECURITY
--   DEFINER function still needs the caller to hold EXECUTE,
--   which is why the grant matters at all. GRANT EXECUTE to
--   anon AND authenticated (+ service_role, repo convention).
--   The functions themselves gate on the slug / owner /
--   list_source / 2-hour freshness; the anon grant does not
--   open any row the function would not already return or
--   write for that slug.
--
-- OPEN BASELINE GAP (same class as profiles was before Slice
-- 145): public.leads has NO committed DDL either — these four
-- functions read/write it, and the table exists live, but its
-- definition is not in any committed migration. It is NOT
-- invented here; a later slice baselines the leads table from
-- the live definition. Until then this migration only proves
-- the four RPCs exist; applying it against a database without
-- the live leads table will fail at the first call, not at
-- CREATE time (the bodies reference leads only inside the
-- function, so CREATE OR REPLACE itself succeeds).
--
-- All four are SECURITY DEFINER in the live definition and stay
-- that way. GRANTs are in this file (the Nov 17 lesson).
-- Idempotent: CREATE OR REPLACE. No fake data. NOT APPLIED.
-- NOT LIVE.
--
-- Rollback (only if this migration itself must be undone):
--   drop function if exists public.get_seller_page(text);
--   drop function if exists public.submit_seller_lead(text, text, text, text, text, text, text, text, text, text);
--   drop function if exists public.submit_seller_lead_v2(text, text, text, text, text, text, text, text, text, text, boolean, boolean, text, text, text, text, numeric, text);
--   drop function if exists public.complete_seller_lead(text, text, text, text, text, text, text, text, text, numeric, text, date, boolean, text, text, text, text, text);

CREATE OR REPLACE FUNCTION public.get_seller_page(p_slug text)
 RETURNS TABLE(company text, headline text, about text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  return query
    select coalesce(nullif(p.company, ''), 'A local home buyer'),
      p.seller_page_headline,
      p.seller_page_about
    from public.profiles p
    where p.public_slug = lower(p_slug)
      and p.seller_page_enabled = true
      and coalesce(p.admin_suspended, false) = false
    limit 1;
end;
$function$;

grant execute on function public.get_seller_page(text) to anon;
grant execute on function public.get_seller_page(text) to authenticated;
grant execute on function public.get_seller_page(text) to service_role;

CREATE OR REPLACE FUNCTION public.submit_seller_lead(p_slug text, p_owner_name text, p_property_address text, p_city text, p_state text, p_zip text, p_phone text, p_email text, p_notes text, p_website text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_owner uuid;
  v_lead uuid;
begin
  if coalesce(p_website, '') <> '' then return null; end if;
  if coalesce(trim(p_property_address), '') = '' then return null; end if;
  if coalesce(trim(p_owner_name), '') = '' then return null; end if;
  select p.id into v_owner
  from public.profiles p
  where p.public_slug = lower(p_slug)
    and p.seller_page_enabled = true
    and coalesce(p.admin_suspended, false) = false
  limit 1;
  if v_owner is null then return null; end if;
  insert into public.leads
  (owner_id, property_address, city, state, zip, owner_name, phones, emails, list_source, status, notes)
  values (
    v_owner,
    left(trim(p_property_address), 300),
    left(nullif(trim(coalesce(p_city, '')), ''), 100),
    left(nullif(trim(coalesce(p_state, '')), ''), 100),
    left(nullif(trim(coalesce(p_zip, '')), ''), 20),
    left(trim(p_owner_name), 200),
    case when coalesce(trim(p_phone), '') = ''
      then '[]'::jsonb else jsonb_build_array(left(trim(p_phone), 50)) end,
    case when coalesce(trim(p_email), '') = ''
      then '[]'::jsonb else jsonb_build_array(left(trim(p_email), 200)) end,
    'Seller landing page',
    'new',
    left(nullif(trim(coalesce(p_notes, '')), ''), 2000)
  ) returning id into v_lead;
  return v_lead;
end;
$function$;

grant execute on function public.submit_seller_lead(text, text, text, text, text, text, text, text, text, text) to anon;
grant execute on function public.submit_seller_lead(text, text, text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.submit_seller_lead(text, text, text, text, text, text, text, text, text, text) to service_role;

CREATE OR REPLACE FUNCTION public.submit_seller_lead_v2(p_slug text, p_owner_name text, p_property_address text, p_city text, p_state text, p_zip text, p_phone text, p_email text, p_notes text, p_website text, p_is_partial boolean DEFAULT false, p_consent boolean DEFAULT false, p_property_type text DEFAULT NULL::text, p_condition text DEFAULT NULL::text, p_occupancy text DEFAULT NULL::text, p_timeline text DEFAULT NULL::text, p_asking_price numeric DEFAULT NULL::numeric, p_probate_case_number text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id text;
begin
  v_id := (public.submit_seller_lead(
    p_slug, p_owner_name, p_property_address, p_city, p_state, p_zip,
    p_phone, p_email, p_notes, p_website
  ))::text;
  if v_id is null or v_id = '' then
    return null;
  end if;
  update public.leads
    set is_partial = p_is_partial,
      property_type = coalesce(p_property_type, property_type),
      condition = coalesce(p_condition, condition),
      occupancy = coalesce(p_occupancy, occupancy),
      timeline = coalesce(p_timeline, timeline),
      asking_price = coalesce(p_asking_price, asking_price),
      probate_case_number = coalesce(nullif(trim(coalesce(p_probate_case_number, '')), ''), probate_case_number),
      consent_status = case when p_consent then 'express_consent' else consent_status end,
      consent_at = case when p_consent then now() else consent_at end,
      consent_source = case when p_consent then 'Seller page (call/text consent)' else consent_source end
    where id = v_id::uuid;
  return v_id;
end;
$function$;

grant execute on function public.submit_seller_lead_v2(text, text, text, text, text, text, text, text, text, text, boolean, boolean, text, text, text, text, numeric, text) to anon;
grant execute on function public.submit_seller_lead_v2(text, text, text, text, text, text, text, text, text, text, boolean, boolean, text, text, text, text, numeric, text) to authenticated;
grant execute on function public.submit_seller_lead_v2(text, text, text, text, text, text, text, text, text, text, boolean, boolean, text, text, text, text, numeric, text) to service_role;

CREATE OR REPLACE FUNCTION public.complete_seller_lead(p_slug text, p_lead_id text, p_city text, p_state text, p_zip text, p_property_type text, p_condition text, p_occupancy text, p_timeline text, p_asking_price numeric, p_notes text, p_preferred_closing_date date DEFAULT NULL::date, p_inherited_home boolean DEFAULT false, p_estate_role text DEFAULT NULL::text, p_letters_issued text DEFAULT NULL::text, p_court_approval text DEFAULT NULL::text, p_estate_notes text DEFAULT NULL::text, p_probate_case_number text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_owner uuid;
  v_lead_owner uuid;
  v_source text;
  v_created timestamptz;
begin
  if p_lead_id is null or p_lead_id = '' then
    return false;
  end if;
  select id into v_owner
  from public.profiles
  where public_slug = lower(trim(p_slug))
    and seller_page_enabled = true
    and admin_suspended = false;
  if v_owner is null then
    return false;
  end if;
  select owner_id, list_source, created_at
  into v_lead_owner, v_source, v_created
  from public.leads
  where id = p_lead_id::uuid;
  if v_lead_owner is null or v_lead_owner <> v_owner then
    return false;
  end if;
  if v_source <> 'Seller landing page' then
    return false;
  end if;
  if now() - v_created > interval '2 hours' then
    return false;
  end if;
  update public.leads
    set city = nullif(trim(coalesce(p_city, '')), ''),
      state = nullif(trim(coalesce(p_state, '')), ''),
      zip = nullif(trim(coalesce(p_zip, '')), ''),
      property_type = nullif(trim(coalesce(p_property_type, '')), ''),
      condition = nullif(trim(coalesce(p_condition, '')), ''),
      occupancy = nullif(trim(coalesce(p_occupancy, '')), ''),
      timeline = nullif(trim(coalesce(p_timeline, '')), ''),
      asking_price = p_asking_price,
      notes = p_notes,
      is_partial = false,
      preferred_closing_date = p_preferred_closing_date,
      inherited_home = coalesce(p_inherited_home, false),
      estate_role = case when coalesce(p_inherited_home, false) then nullif(trim(coalesce(p_estate_role, '')), '') else null end,
      letters_issued = case when coalesce(p_inherited_home, false) then nullif(trim(coalesce(p_letters_issued, '')), '') else null end,
      court_approval = case when coalesce(p_inherited_home, false) then nullif(trim(coalesce(p_court_approval, '')), '') else null end,
      estate_notes = case when coalesce(p_inherited_home, false) then nullif(trim(coalesce(p_estate_notes, '')), '') else null end,
      probate_case_number = coalesce(nullif(trim(coalesce(p_probate_case_number, '')), ''), probate_case_number)
    where id = p_lead_id::uuid;
  return found;
end;
$function$;

grant execute on function public.complete_seller_lead(text, text, text, text, text, text, text, text, text, numeric, text, date, boolean, text, text, text, text, text) to anon;
grant execute on function public.complete_seller_lead(text, text, text, text, text, text, text, text, text, numeric, text, date, boolean, text, text, text, text, text) to authenticated;
grant execute on function public.complete_seller_lead(text, text, text, text, text, text, text, text, text, numeric, text, date, boolean, text, text, text, text, text) to service_role;
