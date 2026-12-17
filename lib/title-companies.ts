import { supabase, supabaseConfigured } from './supabase';
import { logOperatorAction } from './operator-audit';

// Slice 177 — the operator's verification-note save-back
// (audit P-OPR-1): a note typed in the review desk after
// checking a submission is saved as an operator_audit_log row
// (see saveTitleCompanyVerificationNote below) — the audit log
// is the operator's own record; the public title_companies
// .notes column stays the listing's public blurb, never the
// place for operator evidence.
//
// Slice 157 — Title company self-registration + operator review.
//
// The directory read itself stays in lib/directories.ts
// (loadTitleCompanies): it selects from public.title_companies
// under RLS, and migration 20261215224500 tightened the one
// policy that feeds it so pending submissions are never returned
// to non-operators. This file holds the two NEW paths:
//
//   * submitTitleCompany — the public submission. It calls the
//     SECURITY DEFINER RPC submit_title_company() (the Slice 135
//     pattern), which validates server-side and forces
//     listing_status = 'pending_review' in the INSERT. There is
//     no direct table insert from the client, and the status is
//     never a caller input — a submitter cannot approve their
//     own listing.
//   * The operator review set — list by status, approve, remove.
//     These are plain client reads/writes whose ONLY gate is
//     RLS: the operator policies in migration 20261215224500
//     (public.is_operator()). A non-operator calling them gets
//     back only the rows their own policies already allow and
//     can update/delete nothing outside them; the review
//     component additionally checks is_operator() before it
//     renders a single row, mirroring RealtorPocketListings.
//
// Slice 171 adds the loop-closing paths (migration
// 20261216180000, written — NOT applied until the founder runs
// it; until then the two RPCs do not exist and the reject write
// is refused by the old CHECK, and every caller surfaces that
// error honestly):
//
//   * lookupTitleCompanyStatus — the submitter's status check.
//     It calls the SECURITY DEFINER RPC title_company_status(),
//     which returns ONLY name + listing_status for the one exact
//     submission id (an unguessable uuid — the id is the
//     credential). No table policy was widened for it.
//   * rejectTitleCompany — rejection is a STATUS, not a delete:
//     the row flips to 'rejected', the record is kept, and the
//     submitter's lookup honestly shows Not approved. The same
//     action unlists an approved company (TIT-5).
//   * loadMyTitleCompanies / updateMyTitleCompany — the claimed
//     company's own listing (TIT-3). The read selects the rows
//     whose portal_user is the signed-in user (the Slice 171
//     SELECT policy); the write calls the SECURITY DEFINER RPC
//     update_my_title_company(), which fences on
//     portal_user = auth.uid() server-side and can only write
//     the listing's own fields — never listing_status.
//
// Field truth (legacy baseline 20261119100300, verified live
// Nov 19, 2026): title_companies holds id, owner_id, name,
// states (text[]), phone, website, assignment_friendly,
// double_close_friendly, notes, portal_user — plus listing_status
// from this slice. There is NO contact name/email column and NO
// city column, so neither the form nor this lib invents one:
// phone and website are the contact fields the table has, and
// states is the coverage field.

export interface TitleCompanySubmissionInput {
  name: string;
  phone: string;
  website?: string | null;
  states: string[];
  assignmentFriendly: boolean;
  doubleCloseFriendly: boolean;
  notes?: string | null;
}

const cleanText = (v?: string | null): string | null => {
  const t = (v || '').trim();
  return t ? t : null;
};

export async function submitTitleCompany(input: TitleCompanySubmissionInput): Promise<string> {
  if (!supabaseConfigured || !supabase) {
    throw new Error('Submissions are not configured on this deployment yet.');
  }
  const name = (input.name || '').trim();
  if (!name) throw new Error('Company name is required.');
  const phone = (input.phone || '').trim();
  if (!phone) throw new Error('A contact phone number is required.');
  const states = Array.from(
    new Set(
      (input.states || [])
        .map((s) => (s || '').trim().toUpperCase())
        .filter((s) => s.length > 0),
    ),
  );
  for (const s of states) {
    if (!/^[A-Z]{2}$/.test(s)) throw new Error('Each state must be exactly 2 letters.');
  }
  const { data, error } = await supabase.rpc('submit_title_company', {
    p_name: name,
    p_phone: phone,
    p_website: cleanText(input.website),
    p_states: states,
    p_assignment_friendly: !!input.assignmentFriendly,
    p_double_close_friendly: !!input.doubleCloseFriendly,
    p_notes: cleanText(input.notes),
  });
  if (error) throw error;
  return data as string;
}

// ---------- Operator review (RLS-gated by public.is_operator()) ----------

export interface TitleCompanyAdminRow {
  id: string;
  owner_id: string | null;
  name: string;
  states: string[];
  phone: string | null;
  website: string | null;
  assignment_friendly: boolean;
  double_close_friendly: boolean;
  notes: string | null;
  portal_user: string | null;
  listing_status: string;
}

export async function loadTitleCompaniesByStatus(
  status: 'pending_review' | 'approved' | 'rejected',
): Promise<TitleCompanyAdminRow[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('title_companies')
    .select('*')
    .eq('listing_status', status)
    .order('name');
  if (error) throw error;
  return (data || []) as TitleCompanyAdminRow[];
}

// Approve = flip the row to 'approved'. From that moment the
// directory policy ("seed title companies readable") returns it
// to every signed-in user, exactly like the 7 legacy rows.
export async function approveTitleCompany(id: string): Promise<void> {
  if (!supabaseConfigured || !supabase) throw new Error('Database is not configured.');
  const { error } = await supabase
    .from('title_companies')
    .update({ listing_status: 'approved' })
    .eq('id', id);
  if (error) throw error;
  // Slice 166 — audit log, after success only; never throws.
  await logOperatorAction({ action: 'title_company_approved', targetType: 'title_company', targetId: id });
}

// Reject / unlist = flip the row to 'rejected' (Slice 171).
// This is the operator's reject path for a pending submission
// AND the remove control for an approved directory row: the
// record is kept, the directory policy stops returning it (it
// only ever returns 'approved'), and the submitter's status
// lookup honestly shows Not approved. It is never a delete.
// Needs migration 20261216180000 (the widened CHECK); against
// the old CHECK the update errors and the caller shows it.
export async function rejectTitleCompany(id: string): Promise<void> {
  if (!supabaseConfigured || !supabase) throw new Error('Database is not configured.');
  const { error } = await supabase
    .from('title_companies')
    .update({ listing_status: 'rejected' })
    .eq('id', id);
  if (error) throw error;
  // Slice 166 — audit log, after success only; never throws.
  await logOperatorAction({ action: 'title_company_rejected', targetType: 'title_company', targetId: id });
}

// Remove = delete the row outright. Since Slice 171 the review
// queue no longer calls this — rejection is the 'rejected'
// status above, so a submitter can always learn the outcome.
// This stays only as an explicit operator hard-delete (RLS
// allows the delete only for the operator or for a row's own
// owner) and is still audit-logged when used.
export async function removeTitleCompany(id: string): Promise<void> {
  if (!supabaseConfigured || !supabase) throw new Error('Database is not configured.');
  const { error } = await supabase.from('title_companies').delete().eq('id', id);
  if (error) throw error;
  // Slice 166 — audit log, after success only; never throws.
  await logOperatorAction({ action: 'title_company_removed', targetType: 'title_company', targetId: id });
}

// ---------- Slice 171 — the submitter's status lookup (TIT-1) ----------

export interface TitleCompanyStatusResult {
  name: string;
  listing_status: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Returns ONLY the name + status of the one submission with
// this exact id, through the SECURITY DEFINER RPC
// title_company_status() — the id is an unguessable uuid, so
// holding it is the credential. Returns null when no row has
// that id. Throws on a malformed id and when the RPC does not
// exist yet (migration 20261216180000 not applied) so the page
// can say so plainly instead of guessing.
export async function lookupTitleCompanyStatus(id: string): Promise<TitleCompanyStatusResult | null> {
  if (!supabaseConfigured || !supabase) {
    throw new Error('Status lookup is not configured on this deployment yet.');
  }
  const clean = (id || '').trim();
  if (!UUID_RE.test(clean)) throw new Error('That does not look like a submission ID — check the ID and try again.');
  const { data, error } = await supabase.rpc('title_company_status', { p_id: clean });
  if (error) throw error;
  const rows = (data || []) as TitleCompanyStatusResult[];
  return rows.length ? rows[0] : null;
}

// ---------- Slice 171 — the claimed company's own listing (TIT-3) ----------

// The listings claimed by this signed-in user (portal_user =
// userId), read under the Slice 171 SELECT policy. Before that
// migration an approved claimed row still reads through the
// directory policy; a not-approved one simply does not load,
// and the portal shows its honest not-linked state.
// Slice 177 — save the operator's verification note for one
// title company submission. Writes ONE append-only row into
// public.operator_audit_log (action
// 'title_company_verification_note', target = the company row),
// so the note lives with the operator's audit trail and can be
// read back from the Operator Audit Log desk. Unlike
// logOperatorAction this THROWS on failure — the review desk
// must never show "saved" for a note that did not land.
export async function saveTitleCompanyVerificationNote(
  operatorUserId: string,
  companyId: string,
  note: string,
): Promise<void> {
  if (!supabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured on this deployment, so the note was not saved.');
  }
  const trimmed = note.trim();
  if (!trimmed) throw new Error('Type the note first — an empty note is not saved.');
  const { error } = await supabase.from('operator_audit_log').insert({
    operator_user_id: operatorUserId,
    action: 'title_company_verification_note',
    target_type: 'title_company',
    target_id: companyId,
    detail: { note: trimmed, via: 'Title company review desk (Slice 177)' },
  });
  if (error) throw error;
}

export async function loadMyTitleCompanies(userId: string): Promise<TitleCompanyAdminRow[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('title_companies')
    .select('*')
    .eq('portal_user', userId)
    .order('name');
  if (error) throw error;
  return (data || []) as TitleCompanyAdminRow[];
}

export interface TitleCompanyEditInput {
  id: string;
  name: string;
  phone: string;
  website?: string | null;
  states: string[];
  assignmentFriendly: boolean;
  doubleCloseFriendly: boolean;
  notes?: string | null;
}

// Save a claimed company's own listing details through the
// SECURITY DEFINER RPC update_my_title_company(). The RPC
// fences on portal_user = auth.uid() and writes ONLY these
// fields — listing_status, owner_id, and portal_user are not
// inputs and can never change here, so editing can never
// approve or unlist the company. The RPC raises when no
// claimed row matches, so a refused save throws instead of
// looking saved.
export async function updateMyTitleCompany(input: TitleCompanyEditInput): Promise<void> {
  if (!supabaseConfigured || !supabase) {
    throw new Error('Listing edits are not configured on this deployment yet.');
  }
  const name = (input.name || '').trim();
  if (!name) throw new Error('Company name is required.');
  const phone = (input.phone || '').trim();
  if (!phone) throw new Error('A contact phone number is required.');
  const states = Array.from(
    new Set(
      (input.states || [])
        .map((s) => (s || '').trim().toUpperCase())
        .filter((s) => s.length > 0),
    ),
  );
  for (const s of states) {
    if (!/^[A-Z]{2}$/.test(s)) throw new Error('Each state must be exactly 2 letters.');
  }
  const { error } = await supabase.rpc('update_my_title_company', {
    p_id: input.id,
    p_name: name,
    p_phone: phone,
    p_website: cleanText(input.website),
    p_states: states,
    p_assignment_friendly: !!input.assignmentFriendly,
    p_double_close_friendly: !!input.doubleCloseFriendly,
    p_notes: cleanText(input.notes),
  });
  if (error) throw error;
}
