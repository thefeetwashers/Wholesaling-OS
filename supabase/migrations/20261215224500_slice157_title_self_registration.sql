-- Slice 157 — Title company self-registration with operator approval.
--
-- The title directory (public.title_companies, legacy baseline
-- 20261119100300, 7 rows live) is read by the Titles directory
-- view and the escrow title picker through ONE client read
-- (lib/directories.ts loadTitleCompanies, select *) gated purely
-- by RLS: the "seed title companies readable" policy exposes
-- owner_id IS NULL rows to every signed-in user, and "owners
-- manage own title companies" exposes a user's own rows to them.
-- Until now a real title company had no way to submit itself —
-- rows were only added by hand. This slice adds self-registration
-- with operator approval, mirroring Slice 135's realtor pocket
-- listings (20261117150000) exactly:
--
--   * Submissions go through a SECURITY DEFINER RPC,
--     submit_title_company(), which validates server-side and
--     forces listing_status = 'pending_review' in the INSERT —
--     the status is never a caller input, so no submitter can
--     approve their own listing.
--   * There is NO direct INSERT policy and NO anon/authenticated
--     INSERT grant path around the RPC, and no policy anywhere
--     uses USING (true) / WITH CHECK (true).
--   * The operator reads, approves, and removes rows under
--     public.is_operator() policies — the same helper Slice 135
--     uses. public.is_operator() already exists; no second
--     function is created.
--
-- listing_status CHOICE (stated per the build spec): the column
-- DEFAULT is 'approved', deliberately NOT 'pending_review'.
-- Every existing insert path (the operator's hand-added seed
-- rows, a wholesaler's own rows under "owners manage own") is
-- directory-visible today exactly as inserted; a 'pending_review'
-- default would silently hide rows from those paths and change
-- their behavior. With DEFAULT 'approved', existing paths behave
-- exactly as before, the backfill below brings all 7 live rows
-- to 'approved', and the ONLY writer of 'pending_review' is the
-- submission RPC, which sets it explicitly.
--
-- DIRECTORY READS: the picker/directory read path does not
-- change in code — it changes here, in the one policy that feeds
-- it. "seed title companies readable" gains
-- AND listing_status = 'approved', so a pending row (owner_id
-- NULL, like a seed row) is never returned to a non-operator,
-- while approved rows read exactly as today. The operator's new
-- SELECT policy returns every row for the review queue.
--
-- CLAIM-POLICY HARDENING: the pre-existing "title users claim
-- unlinked companies" UPDATE policy (portal_user IS NULL ->
-- portal_user = auth.uid()) would otherwise become a
-- self-approval hole the day listing_status exists: a claim
-- UPDATE could set listing_status = 'approved' in the same
-- statement. The rewritten policy requires the OLD row to
-- already be 'approved' (USING) and the NEW row to stay
-- 'approved' (WITH CHECK), so claiming works exactly as today
-- for approved rows and can never approve a pending one.
--
-- GRANTS: authenticated holds NO delete grant on this table in
-- the legacy baseline. The operator Remove action needs one, so
-- this file grants DELETE to authenticated; the only DELETE
-- policies are the pre-existing "owners manage own" FOR ALL
-- policy (a user's own rows — the grant also makes that
-- policy's delete arm effective for a user's own row, which is
-- what the policy already declares) and the new operator policy.
-- RLS remains the real gate. No other grant changes: the RPC is
-- SECURITY DEFINER, so submissions need no table grant at all.
--
-- This file is idempotent and re-runs cleanly: ADD COLUMN IF NOT
-- EXISTS, a backfill that only touches NULL rows, the CHECK
-- added inside a DO block that checks pg_constraint first (no
-- exception handler, nothing that can roll back the file's own
-- DDL), SET DEFAULT / SET NOT NULL (both safe to repeat), and
-- policies dropped before creation. No fake data is seeded.

alter table public.title_companies
  add column if not exists listing_status text default 'approved';

-- Belt-and-braces for a column left behind by a partial earlier
-- run without the default: the default is part of the design.
alter table public.title_companies
  alter column listing_status set default 'approved';

-- Every existing row (the 7 live directory rows and any
-- user-added rows) reads as approved — visible exactly as today.
update public.title_companies
  set listing_status = 'approved'
  where listing_status is null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'title_companies_listing_status_check'
      and conrelid = 'public.title_companies'::regclass
  ) then
    alter table public.title_companies
      add constraint title_companies_listing_status_check
      check (listing_status in ('approved', 'pending_review'));
  end if;
end $$;

alter table public.title_companies
  alter column listing_status set not null;

-- Directory read: seed rows are public only once approved.
drop policy if exists "seed title companies readable" on public.title_companies;
create policy "seed title companies readable"
  on public.title_companies
  for select
  to public
  using (owner_id is null and listing_status = 'approved');

-- Claim flow: approved rows only, and a claim can never change
-- the status (see the header — this closes the self-approval
-- hole through the claim path).
drop policy if exists "title users claim unlinked companies" on public.title_companies;
create policy "title users claim unlinked companies"
  on public.title_companies
  for update
  to authenticated
  using (portal_user is null and listing_status = 'approved')
  with check (portal_user = auth.uid() and listing_status = 'approved');

-- The operator reads every row (the review queue + the full
-- directory), approves pending rows, and removes rows.
drop policy if exists "operator reads all title companies" on public.title_companies;
create policy "operator reads all title companies"
  on public.title_companies
  for select
  to authenticated
  using (public.is_operator());

drop policy if exists "operator updates title companies" on public.title_companies;
create policy "operator updates title companies"
  on public.title_companies
  for update
  to authenticated
  using (public.is_operator())
  with check (public.is_operator());

drop policy if exists "operator deletes title companies" on public.title_companies;
create policy "operator deletes title companies"
  on public.title_companies
  for delete
  to authenticated
  using (public.is_operator());

grant delete on public.title_companies to authenticated;

-- ----------------------------------------------------------------------------
-- submit_title_company — the public submission path.
--
-- Same pattern as submit_realtor_pocket_listing (Slice 135): a
-- SECURITY DEFINER function, so anon + authenticated callers can
-- submit without any direct table privilege. It validates
-- server-side and rejects invalid input with a plain error:
-- company name and contact phone required (the table's only
-- contact columns are phone and website — there is no contact
-- name/email column, so the form collects neither), website
-- optional but must start with http:// or https:// when given,
-- and every state exactly 2 letters (uppercased and de-duplicated
-- server-side). On success it inserts ONE row with owner_id NULL,
-- portal_user NULL, and listing_status 'pending_review' FORCED
-- here — never taken from the caller — and returns only the new
-- row id, never any other row.
-- ----------------------------------------------------------------------------
create or replace function public.submit_title_company(
  p_name text,
  p_phone text,
  p_website text default null,
  p_states text[] default null,
  p_assignment_friendly boolean default false,
  p_double_close_friendly boolean default false,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_website text;
  v_states text[] := '{}';
  v_state text;
begin
  if nullif(trim(coalesce(p_name, '')), '') is null then
    raise exception 'Company name is required.';
  end if;
  if nullif(trim(coalesce(p_phone, '')), '') is null then
    raise exception 'A contact phone number is required.';
  end if;
  v_website := nullif(trim(coalesce(p_website, '')), '');
  if v_website is not null and v_website !~* '^https?://' then
    raise exception 'Website must start with http:// or https://.';
  end if;
  if p_states is not null then
    foreach v_state in array p_states loop
      v_state := upper(trim(coalesce(v_state, '')));
      if v_state !~ '^[A-Z]{2}$' then
        raise exception 'Each state must be exactly 2 letters.';
      end if;
      if not (v_state = any (v_states)) then
        v_states := v_states || v_state;
      end if;
    end loop;
  end if;

  insert into public.title_companies (
    owner_id,
    name,
    states,
    phone,
    website,
    assignment_friendly,
    double_close_friendly,
    notes,
    portal_user,
    listing_status
  ) values (
    null,
    trim(p_name),
    v_states,
    trim(p_phone),
    v_website,
    coalesce(p_assignment_friendly, false),
    coalesce(p_double_close_friendly, false),
    nullif(trim(coalesce(p_notes, '')), ''),
    null,
    'pending_review'
  )
  returning id into v_id;

  return v_id;
end;
$$;

grant execute on function public.submit_title_company(text, text, text, text[], boolean, boolean, text) to anon, authenticated;

-- Rollback (only if this migration itself must be undone):
--   drop function if exists public.submit_title_company(text, text, text, text[], boolean, boolean, text);
--   drop policy if exists "operator deletes title companies" on public.title_companies;
--   drop policy if exists "operator updates title companies" on public.title_companies;
--   drop policy if exists "operator reads all title companies" on public.title_companies;
--   -- restore the two legacy policies verbatim from 20261119100300_legacy_title_companies.sql
--   alter table public.title_companies drop constraint if exists title_companies_listing_status_check;
--   alter table public.title_companies drop column if exists listing_status;
