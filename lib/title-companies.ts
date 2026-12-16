import { supabase, supabaseConfigured } from './supabase';
import { logOperatorAction } from './operator-audit';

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
  status: 'pending_review' | 'approved',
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

// Remove = delete the row outright (the operator's reject path
// for a pending submission; RLS allows the delete only for the
// operator or for a row's own owner).
export async function removeTitleCompany(id: string): Promise<void> {
  if (!supabaseConfigured || !supabase) throw new Error('Database is not configured.');
  const { error } = await supabase.from('title_companies').delete().eq('id', id);
  if (error) throw error;
  // Slice 166 — audit log, after success only; never throws.
  await logOperatorAction({ action: 'title_company_removed', targetType: 'title_company', targetId: id });
}
