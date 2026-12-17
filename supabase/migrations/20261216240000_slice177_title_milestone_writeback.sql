-- Slice 177 — Title-side milestone write-back (P-TIT-1).
--
-- ⚠️ WRITTEN, NOT APPLIED. This file is committed with the
-- Slice 177 code and takes effect only when the founder applies
-- it in the Supabase SQL editor. Until then the RPC below does
-- not exist and the Title Portal's milestone buttons answer
-- with the plain "not set up yet" message — nothing is faked.
--
-- The gap (Slice 168 journey audit, P-TIT-1): escrow milestones
-- are append-only rows the WHOLESALER records by hand
-- (lib/escrow.ts addEscrowMilestone), while the title company
-- whose work the milestones describe can only READ its files:
-- the legacy policies (20261119100800 / 20261119100900) give a
-- claimed title user SELECT on its company's escrow_files and
-- escrow_milestones, but the only milestone INSERT policy is
-- "owners insert own milestones" (auth.uid() = owner_id, and
-- owner_id on a milestone is the wholesaler). The tie itself
-- already exists in the data: escrow_files.title_company_id →
-- title_companies, claimed via title_companies.portal_user =
-- auth.uid() (the Slice 157/171 claim model).
--
-- This file makes ONE narrow change: a SECURITY DEFINER RPC in
-- the exact Slice 171 shape (update_my_title_company), fenced
-- on the claim:
--
--   add_my_title_milestone(p_file_id, p_milestone_name, p_notes)
--
--   * The caller must be signed in.
--   * The escrow file's title_company_id must be a company the
--     CALLER has claimed (portal_user = auth.uid()). A file
--     assigned to any other company — or to none — is refused.
--   * The milestone name must be one of the exact names the
--     closing checklist reads (lib/closing-checklist.ts
--     CLOSING_STEPS + 'Insurance bound' from Escrow.tsx) — the
--     title company records real steps, never free text that
--     the checklist could not read back.
--   * The insert carries owner_id = the escrow file's owner
--     (the wholesaler), so every existing wholesaler reader
--     (loadMilestonesForFiles, the closing checklist, the
--     title-side milestone list) sees the row with no read
--     change anywhere.
--   * The notes column gets a server-stamped attribution —
--     "Recorded by <company name> (title company) via the
--     Title Portal." — appended to any note the title user
--     typed, so the wholesaler can always tell who recorded a
--     step. The company name comes from the claimed row, never
--     from the caller.
--
-- Milestones stay append-only: this RPC inserts, never updates
-- or deletes, matching the table's model. The escrow file's
-- own status fields (emd_status, title_search_status,
-- file_status, outcome) are NOT touched — those stay the
-- wholesaler's record in this slice.
--
-- Idempotent: CREATE OR REPLACE. No policy is added, widened,
-- or removed; no existing row is modified; grants are in-file.

create or replace function public.add_my_title_milestone(
  p_file_id uuid,
  p_milestone_name text,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_file record;
  v_company record;
  v_note text;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in required.';
  end if;
  if p_milestone_name is null or p_milestone_name not in (
    'Contract signed',
    'EMD received',
    'Title search ordered',
    'Title commitment received',
    'Insurance bound',
    'Closing scheduled',
    'Closed / funded'
  ) then
    raise exception 'That is not a closing milestone this portal records.';
  end if;

  select ef.id, ef.owner_id, ef.title_company_id
    into v_file
    from public.escrow_files ef
   where ef.id = p_file_id;
  if not found then
    raise exception 'That escrow file was not found.';
  end if;

  -- THE FENCE (the Slice 171 pattern): the file's title company
  -- must be claimed by the caller — portal_user = auth.uid() on
  -- that exact company row.
  select tc.id, tc.name
    into v_company
    from public.title_companies tc
   where tc.id = v_file.title_company_id
     and tc.portal_user = auth.uid();
  if not found then
    raise exception 'That escrow file is not assigned to a title company linked to your account.';
  end if;

  v_note := nullif(btrim(coalesce(p_notes, '')), '');
  v_note := case
    when v_note is null
      then format('Recorded by %s (title company) via the Title Portal.', v_company.name)
    else format('%s — recorded by %s (title company) via the Title Portal.', v_note, v_company.name)
  end;

  insert into public.escrow_milestones (owner_id, file_id, milestone_name, notes)
  values (v_file.owner_id, p_file_id, p_milestone_name, v_note)
  returning id into v_id;

  return v_id;
end;
$$;

grant execute on function public.add_my_title_milestone(uuid, text, text) to authenticated;

-- Rollback (only if this migration itself must be undone):
--   drop function if exists public.add_my_title_milestone(uuid, text, text);
