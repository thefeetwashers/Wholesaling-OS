// Slice 144 — the fund-ready checklist (lib/fund-ready.ts).

import { supabase, supabaseConfigured } from './supabase';
//
// A published deal is "fund-ready" ONLY when the wholesaler who
// owns it has ticked all five items below BY HAND in the UI.
// Every flag lives on public.published_deals (migration
// 20261129100000, all boolean NOT NULL DEFAULT false, plus
// fund_ready_completed_at timestamptz NULL). All empty/false by
// default — no deal is ever fund-ready until the wholesaler
// completes the checklist.
//
// NO AUTO-CHECKING ANYWHERE: no function here reads a title
// report, a comp, a contract, or a price and flips a flag.
// The UI sets a flag only on the wholesaler's tap, and the
// platform does NOT verify title or ARV — the badge copy below
// says so plainly wherever the badge is shown.

// The five checklist items, in the order the UI shows them.
// `column` is the exact public.published_deals column each item
// writes; `id` is the stable key the UI uses for the tap.
export interface FundReadyItem {
  id: 'title' | 'comps' | 'assignment' | 'arv' | 'price';
  column:
    | 'fund_ready_title_checked'
    | 'fund_ready_comps_attached'
    | 'fund_ready_assignment_friendly'
    | 'fund_ready_arv_typed'
    | 'fund_ready_price_typed';
  label: string;
  description: string;
}

export const FUND_READY_ITEMS: FundReadyItem[] = [
  {
    id: 'title',
    column: 'fund_ready_title_checked',
    label: 'Title checked',
    description:
      'The wholesaler looked at the title situation for this deal and is satisfied it is ready to show a fund buyer.',
  },
  {
    id: 'comps',
    column: 'fund_ready_comps_attached',
    label: 'Sold comps attached',
    description:
      'At least one real sold comparable the wholesaler entered is attached to the deal. Comps are never invented by the platform.',
  },
  {
    id: 'assignment',
    column: 'fund_ready_assignment_friendly',
    label: 'Assignment-friendly',
    description:
      'The wholesaler confirmed this deal can be assigned to a fund buyer under the contract as it is written.',
  },
  {
    id: 'arv',
    column: 'fund_ready_arv_typed',
    label: 'ARV typed in',
    description:
      'The wholesaler typed a real after-repair value for this deal. The platform does not estimate or verify ARV.',
  },
  {
    id: 'price',
    column: 'fund_ready_price_typed',
    label: 'Asking price typed in',
    description:
      'The wholesaler typed a real asking price for this deal. No price is ever pre-filled or guessed.',
  },
];

// The five flags as stored on a published deal, plus the
// completion timestamp (NULL until all five are true).
export interface FundReadyFlags {
  fund_ready_title_checked: boolean;
  fund_ready_comps_attached: boolean;
  fund_ready_assignment_friendly: boolean;
  fund_ready_arv_typed: boolean;
  fund_ready_price_typed: boolean;
  fund_ready_completed_at?: string | null;
}

// All five flags false, completed_at null — the state every deal
// starts in. The UI uses this when a deal has no flags yet
// (e.g. before migration 20261129100000 is applied).
export function emptyFundReadyFlags(): FundReadyFlags {
  return {
    fund_ready_title_checked: false,
    fund_ready_comps_attached: false,
    fund_ready_assignment_friendly: false,
    fund_ready_arv_typed: false,
    fund_ready_price_typed: false,
    fund_ready_completed_at: null,
  };
}

// A deal is fund-ready only when ALL FIVE flags are true.
// Missing/undefined flags read as false — never as ready.
export function isFundReady(flags: Partial<FundReadyFlags> | null | undefined): boolean {
  if (!flags) return false;
  return (
    flags.fund_ready_title_checked === true &&
    flags.fund_ready_comps_attached === true &&
    flags.fund_ready_assignment_friendly === true &&
    flags.fund_ready_arv_typed === true &&
    flags.fund_ready_price_typed === true
  );
}

// How many of the five items are done — for honest progress
// copy such as "3 of 5". Never presented as a score or a rating.
export function fundReadyCount(flags: Partial<FundReadyFlags> | null | undefined): number {
  if (!flags) return 0;
  return FUND_READY_ITEMS.filter((item) => flags[item.column] === true).length;
}

// The honest badge copy. Shown wherever the fund-ready badge
// appears, so a fund buyer never mistakes the wholesaler's own
// checklist for platform verification.
export const FUND_READY_BADGE_COPY =
  'Fund-ready means the wholesaler completed this checklist — the platform does not verify title or ARV.';

// What fund_ready_completed_at should be after the wholesaler's
// tap leaves the flags in the given state. Called by the UI and
// ONLY by the UI, with flags the wholesaler just set by hand:
//   - all five true  -> keep the previous timestamp when one is
//     already set, otherwise stamp now (the moment it completed).
//   - anything false -> null (the deal is no longer fund-ready).
// This computes a value; it never flips a flag and never runs
// on its own.
export function fundReadyCompletedAt(
  flags: Partial<FundReadyFlags>,
  previousCompletedAt?: string | null
): string | null {
  if (!isFundReady(flags)) return null;
  const prev = (previousCompletedAt || '').trim();
  return prev || new Date().toISOString();
}

// --- Store (Slice 144 UI) -------------------------------------
//
// Reads and writes of the five flags on public.published_deals.
// Defensive by design: pre-migration the columns do not exist,
// so every read degrades to "unavailable" (null / empty map)
// and the UI hides the checklist instead of erroring or
// claiming fund-ready. Writes throw an honest error when the
// columns are missing — the caller shows it rather than
// pretending the tap saved. NO function here ever auto-checks
// an item: flags change only through setFundReadyFlag, called
// from the owner's tap.

const FUND_READY_SELECT =
  'id, fund_ready_title_checked, fund_ready_comps_attached, fund_ready_assignment_friendly, fund_ready_arv_typed, fund_ready_price_typed, fund_ready_completed_at';

function rowToFlags(row: Record<string, unknown> | null): FundReadyFlags | null {
  if (!row) return null;
  return {
    fund_ready_title_checked: row.fund_ready_title_checked === true,
    fund_ready_comps_attached: row.fund_ready_comps_attached === true,
    fund_ready_assignment_friendly: row.fund_ready_assignment_friendly === true,
    fund_ready_arv_typed: row.fund_ready_arv_typed === true,
    fund_ready_price_typed: row.fund_ready_price_typed === true,
    fund_ready_completed_at:
      typeof row.fund_ready_completed_at === 'string' ? row.fund_ready_completed_at : null,
  };
}

// One deal's checklist, or null when the columns do not exist
// yet, the row is missing, or the read fails. Null means
// "checklist unavailable" — never fund-ready, never an error.
export async function fetchFundReady(dealId: string): Promise<FundReadyFlags | null> {
  if (!supabaseConfigured || !supabase) return null;
  try {
    const { data, error } = await supabase
      .from('published_deals')
      .select(FUND_READY_SELECT)
      .eq('id', dealId)
      .maybeSingle();
    if (error || !data) return null;
    return rowToFlags(data as Record<string, unknown>);
  } catch {
    return null;
  }
}

// Fund-ready (all five true) for a batch of deal ids.
// Pre-migration or on any error this is an empty map — callers
// show no badge rather than a wrong one.
export async function fetchFundReadyMap(dealIds: string[]): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  const ids = [...new Set((dealIds || []).filter(Boolean))];
  if (ids.length === 0 || !supabaseConfigured || !supabase) return out;
  try {
    const { data, error } = await supabase
      .from('published_deals')
      .select(FUND_READY_SELECT)
      .in('id', ids);
    if (error || !data) return out;
    for (const row of data as Record<string, unknown>[]) {
      if (typeof row.id === 'string') out.set(row.id, isFundReady(rowToFlags(row)));
    }
  } catch {
    // Empty map — no badges, never a wrong badge.
  }
  return out;
}

// The owner taps one item by hand. Writes ONLY that flag, plus
// fund_ready_completed_at = now() when all five become true
// and null again if any is later unchecked.
export async function setFundReadyFlag(
  dealId: string,
  userId: string,
  itemId: FundReadyItem['id'],
  value: boolean,
): Promise<FundReadyFlags> {
  if (!supabaseConfigured || !supabase) {
    throw new Error(
      'Supabase is not configured on this deployment, so the checklist could not be saved.',
    );
  }
  const item = FUND_READY_ITEMS.find((i) => i.id === itemId);
  if (!item) throw new Error('Unknown checklist item — nothing was saved.');
  const current = await fetchFundReady(dealId);
  if (!current) {
    throw new Error(
      'The fund-ready checklist is not available yet — the Slice 144 update has not been applied, so nothing was saved.',
    );
  }
  const next: FundReadyFlags = { ...current, [item.column]: value };
  const patch: Record<string, unknown> = {
    [item.column]: value,
    fund_ready_completed_at: isFundReady(next) ? new Date().toISOString() : null,
  };
  const { data, error } = await supabase
    .from('published_deals')
    .update(patch)
    .eq('id', dealId)
    .eq('user_id', userId)
    .select(FUND_READY_SELECT)
    .single();
  if (error) {
    if (/fund_ready/.test(error.message || '')) {
      throw new Error(
        'The fund-ready checklist is not available yet — the Slice 144 update has not been applied, so nothing was saved.',
      );
    }
    throw error;
  }
  const saved = rowToFlags(data as Record<string, unknown>);
  if (!saved) throw new Error('The checklist change was not saved — nothing was written.');
  return saved;
}
