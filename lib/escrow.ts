import { supabase, supabaseConfigured } from './supabase';

// Escrow data model, matching schema-v2-additions.sql exactly:
// deals -> marketplace_listings -> escrow_files -> escrow_milestones.
// Milestones are append-only: insert only, never update or delete.
// privacy_blocklist is deliberately NOT touched here (service role only).
export interface EscrowFileRow {
  id?: string;
  owner_id?: string;
  listing_id: string;
  title_company_id?: string | null;
  emd_amount_required?: number;
  emd_status?: string;
  emd_deadline?: string | null;
  title_search_status?: string;
  file_status?: string;
  target_closing_date?: string | null;
  outcome?: string;
  outcome_at?: string | null;
}

export type EscrowOutcome = 'open' | 'closed' | 'fell_through';

// Slice 145 (audit A13/A15 + minor) — allowed values, from the
// escrow_files CHECKs in migration 20261119100800. These are
// app-side guards; the database CHECKs are the backstop.
export const ESCROW_OUTCOMES: EscrowOutcome[] = ['open', 'closed', 'fell_through'];
export const ESCROW_EMD_STATUSES = ['awaiting_wire', 'received_verified', 'deficient_cancelled'] as const;
export const ESCROW_TITLE_SEARCH_STATUSES = ['not_started', 'in_progress', 'issues_found', 'clear_title'] as const;

// The wholesaler who owns the escrow file records how it ended. This
// outcome feeds the buyer's earned record (buyer_record, schema v3.8).
export async function setEscrowOutcome(fileId: string, outcome: EscrowOutcome): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  if (!ESCROW_OUTCOMES.includes(outcome)) {
    throw new Error(`"${outcome}" is not a valid escrow outcome — allowed: ${ESCROW_OUTCOMES.join(', ')}.`);
  }
  const { error } = await supabase
    .from('escrow_files')
    .update({ outcome, outcome_at: outcome === 'open' ? null : new Date().toISOString() })
    .eq('id', fileId);
  if (error) throw error;
}

// Slice 145 (audit A14) — reuse the existing listing for the deal
// instead of inserting a new one on every escrow save. The live
// marketplace_listings table (migration 20261119100500) has NO
// unique constraint on (owner_id, deal_id), so a true upsert is
// impossible from here — this is select-then-insert. A concurrent
// double-save could still create a second row; closing that race
// needs a unique index on (owner_id, deal_id), which is a
// migration (Worker A), not added here.
export async function createListingForDeal(
  userId: string,
  dealId: string,
  totalMarketplaceCost: number,
): Promise<{ id: string } | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data: existing, error: selErr } = await supabase
    .from('marketplace_listings')
    .select('id')
    .eq('owner_id', userId)
    .eq('deal_id', dealId)
    .order('created_at', { ascending: true })
    .limit(1);
  if (selErr) throw selErr;
  if (existing && existing.length > 0) return existing[0] as { id: string };
  const { data, error } = await supabase
    .from('marketplace_listings')
    .insert({ owner_id: userId, deal_id: dealId, total_marketplace_cost: totalMarketplaceCost, visibility: 'public', listing_status: 'draft' })
    .select('id')
    .single();
  if (error) throw error;
  return data as { id: string };
}

// Slice 145 (audit A13/A15) — the EMD amount is required and must
// be above $0: an escrow file is never saved with "EMD required
// $0". The caller (Escrow.tsx) blocks the save and asks the user
// to type the EMD when the deal carries none; this throw is the
// lib-side backstop. titleCompanyId persists the title-company
// link (escrow_files.title_company_id, migration 20261119100800)
// so the "title users read own company escrow files" policy can
// fire for UI-created files. Null means no title company linked.
export async function createEscrowFile(
  userId: string,
  listingId: string,
  emdAmountRequired: number,
  emdDeadline: string | null,
  opts?: { titleCompanyId?: string | null },
): Promise<EscrowFileRow | null> {
  if (!supabaseConfigured || !supabase) return null;
  if (!Number.isFinite(emdAmountRequired) || emdAmountRequired <= 0) {
    throw new Error('Enter the EMD amount for this deal — an escrow file is never saved with EMD $0.');
  }
  const { data, error } = await supabase
    .from('escrow_files')
    .insert({ owner_id: userId, listing_id: listingId, title_company_id: opts?.titleCompanyId || null, emd_amount_required: emdAmountRequired, emd_deadline: emdDeadline, file_status: 'opened' })
    .select()
    .single();
  if (error) throw error;
  return data as EscrowFileRow;
}

export async function loadEscrowFilesForDeal(
  userId: string,
  dealId: string,
): Promise<EscrowFileRow[] | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data: listings, error: lErr } = await supabase
    .from('marketplace_listings')
    .select('id')
    .eq('owner_id', userId)
    .eq('deal_id', dealId);
  if (lErr) throw lErr;
  const ids = (listings || []).map((l: { id: string }) => l.id);
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from('escrow_files')
    .select('*')
    .eq('owner_id', userId)
    .in('listing_id', ids)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as EscrowFileRow[];
}

// Slice 39: milestones for a set of files, grouped by file id, so the
// closing checklist can be derived on load (before Slice 39 the
// milestones were only visible in the session that created them).
export async function loadMilestonesForFiles(
  userId: string,
  fileIds: string[],
): Promise<Record<string, string[]> | null> {
  if (!supabaseConfigured || !supabase) return null;
  if (fileIds.length === 0) return {};
  const { data, error } = await supabase
    .from('escrow_milestones')
    .select('file_id, milestone_name')
    .eq('owner_id', userId)
    .in('file_id', fileIds)
    .order('logged_at', { ascending: true });
  if (error) throw error;
  const out: Record<string, string[]> = {};
  for (const r of (data || []) as { file_id: string; milestone_name: string }[]) {
    if (!out[r.file_id]) out[r.file_id] = [];
    out[r.file_id].push(r.milestone_name);
  }
  return out;
}

// Slice 39: the wholesaler updates the file's own status fields as
// reality changes (EMD lands, title search moves). Check constraints
// in schema v2 own the allowed values — and this function refuses
// anything outside them first, with the reason, instead of letting
// a bad value travel to the database and fail there.
export async function updateEscrowFileStatus(
  fileId: string,
  patch: { emd_status?: string; title_search_status?: string },
): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  if (patch.emd_status !== undefined && !(ESCROW_EMD_STATUSES as readonly string[]).includes(patch.emd_status)) {
    throw new Error(`"${patch.emd_status}" is not a valid EMD status — allowed: ${ESCROW_EMD_STATUSES.join(', ')}.`);
  }
  if (patch.title_search_status !== undefined && !(ESCROW_TITLE_SEARCH_STATUSES as readonly string[]).includes(patch.title_search_status)) {
    throw new Error(`"${patch.title_search_status}" is not a valid title search status — allowed: ${ESCROW_TITLE_SEARCH_STATUSES.join(', ')}.`);
  }
  if (patch.emd_status === undefined && patch.title_search_status === undefined) {
    throw new Error('Nothing to update — no escrow status was given.');
  }
  const { error } = await supabase.from('escrow_files').update(patch).eq('id', fileId);
  if (error) throw error;
}

export async function addEscrowMilestone(
  userId: string,
  fileId: string,
  milestoneName: string,
): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  const { error } = await supabase
    .from('escrow_milestones')
    .insert({ owner_id: userId, file_id: fileId, milestone_name: milestoneName });
  if (error) throw error;
}
