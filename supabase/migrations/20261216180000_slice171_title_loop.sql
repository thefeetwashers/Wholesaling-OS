-- Slice 171 — Close the Title Company Loop.
--
-- WRITTEN, NOT APPLIED. This file is committed with the Slice 171
-- code and takes effect only when the founder applies it in the
-- Supabase SQL editor. Until then the new status lookup and the
-- listing-edit RPC do not exist, and the operator reject action
-- fails honestly against the old CHECK (the UI surfaces the
-- database error; nothing is faked).
--
-- The Slice 168 journey audit found the title loop open at both
-- ends (TIT-1/2/3/5):
--
--   * TIT-1 — a company that submits itself on /title-companies
--     can never learn its status: the submission RPC inserts with
--     owner_id NULL / portal_user NULL, the table collects no
--     contact column, and the page discarded the returned row id.
--   * TIT-2 — operator rejection was a silent DELETE: the
--     listing_status CHECK (Slice 157) allows only 'approved' and
--     'pending_review', so no 'rejected' state existed to show.
--   * TIT-3 — a claimed company cannot edit its own listing: the
--     claim model keys ownership on portal_user = auth.uid(), but
--     no policy lets that user UPDATE the row afterwards (the
--     "owners manage own" policy is owner_id-based and claimed
--     rows have owner_id NULL; the claim policy only covers the
--     portal_user NULL -> auth.uid() transition).
--   * TIT-5 — the operator's approved list had no remove control.
--
-- This file makes four narrow changes and nothing else:
--
--   1. The listing_status CHECK gains 'rejected'. The two
--      existing values are preserved exactly, none renamed or
--      removed. 'rejected' rows are NOT directory-visible: the
--      "seed title companies readable" policy still requires
--      listing_status = 'approved', so the public directory keeps
--      showing approved listings only, with no policy change.
--   2. A SELECT policy lets a signed-in user read the rows they
--      have claimed (portal_user = auth.uid()) — their own row
--      only, so a claimed company that the operator unlists does
--      not silently vanish from its own TitlePortal. No public or
--      cross-user read is added.
--   3. title_company_status(uuid) — a SECURITY DEFINER lookup
--      returning ONLY name + listing_status for the one exact row
--      id. A submission id is an unguessable uuid, so the id is
--      the credential; the function returns no other column and
--      no other row, and no table policy is widened for it.
--   4. update_my_title_company(...) — a SECURITY DEFINER edit
--      path for a claimed company. It updates ONLY the fields
--      the table actually holds for a listing (name, phone,
--      website, states, assignment_friendly,
--      double_close_friendly, notes) on the row whose
--      portal_user = auth.uid(). It can never touch
--      listing_status, owner_id, or portal_user — approval stays
--      the operator's act alone. It validates exactly like
--      submit_title_company and raises when no claimed row
--      matches, so a save that did not land can never look saved.
--
-- Idempotent: the CHECK is dropped/recreated, policies are
-- dropped before creation, functions are CREATE OR REPLACE.
-- No data is seeded and no existing row is modified.

alter table public.title_companies
  drop constraint if exists title_companies_listing_status_check;

alter table public.title_companies
  add constraint title_companies_listing_status_check
  check (listing_status in ('approved', 'pending_review', 'rejected'));

-- A claimed company can always read its own row (and only its
-- own), whatever its status — including after an unlist.
drop policy if exists "portal users read own claimed companies" on public.title_companies;
create policy "portal users read own claimed companies"
  on public.title_companies
  for select
  to authenticated
  using (portal_user = auth.uid());

-- ----------------------------------------------------------------------------
-- title_company_status — the submitter's status lookup (TIT-1).
-- Returns name + listing_status for the exact id, or no row.
-- ----------------------------------------------------------------------------
create or replace function public.title_company_status(p_id uuid)
returns table (name text, listing_status text)
language sql
security definer
set search_path = public
as $$
  select t.name, t.listing_status
  from public.title_companies t
  where t.id = p_id;
$$;

grant execute on function public.title_company_status(uuid) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- update_my_title_company — the claimed company's listing edit (TIT-3).
-- Fenced on portal_user = auth.uid(); listing_status, owner_id,
-- and portal_user are not parameters and are never written here.
-- ----------------------------------------------------------------------------
create or replace function public.update_my_title_company(
  p_id uuid,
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
  v_website text;
  v_states text[] := '{}';
  v_state text;
  v_updated uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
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

  update public.title_companies
  set name = trim(p_name),
      phone = trim(p_phone),
      website = v_website,
      states = v_states,
      assignment_friendly = coalesce(p_assignment_friendly, false),
      double_close_friendly = coalesce(p_double_close_friendly, false),
      notes = nullif(trim(coalesce(p_notes, '')), '')
  where id = p_id
    and portal_user = auth.uid()
  returning id into v_updated;

  if v_updated is null then
    raise exception 'No linked title company found with that ID.';
  end if;

  return v_updated;
end;
$$;

grant execute on function public.update_my_title_company(uuid, text, text, text, text[], boolean, boolean, text) to authenticated;

-- Rollback (only if this migration itself must be undone):
--   drop function if exists public.update_my_title_company(uuid, text, text, text, text[], boolean, boolean, text);
--   drop function if exists public.title_company_status(uuid);
--   drop policy if exists "portal users read own claimed companies" on public.title_companies;
--   update public.title_companies set listing_status = 'pending_review' where listing_status = 'rejected';
--   alter table public.title_companies drop constraint if exists title_companies_listing_status_check;
--   alter table public.title_companies add constraint title_companies_listing_status_check
--     check (listing_status in ('approved', 'pending_review'));
