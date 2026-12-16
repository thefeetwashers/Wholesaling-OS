import { loadLeads } from './leads';
import { fetchProbateLeads } from './probate-leads-api';
import { loadMyAcquisitionOffers } from './acquisition-offers';
import { loadOutreachIdentity } from './outreach-identity';

// Slice 161 — the First Deal Path checks. The path is the
// whole business in seven steps, and every check is computed
// from the wholesaler's OWN rows through the loaders the
// desks themselves use — owner-scoped, read-only, and never
// hand-checked: there is no "mark done" anywhere, so a step
// can only light up when the record that proves it exists.
//
//   1 identitySet    the outreach identity carries company
//                    AND name AND phone (Slice 163, G-NEW-5 —
//                    the step's own note demands all three;
//                    the identity loader already resolves the
//                    name/phone fallback pairs).
//   2 hasLeads       any row from loadLeads, or any probate
//                    lead (open or archived) on the probate
//                    desk — a lead found is a lead found.
//   3 boardWorked    any lead whose status has moved past
//                    'new', OR any probate lead whose
//                    outreach_status has moved past 'New'
//                    (Slice 163, G-NEW-6) — the board has been
//                    worked, not just filled.
//   4 ownerContacted any lead in a contacted-or-later stage
//                    (contacted / qualified / under_contract
//                    / assigned / closed), OR any probate lead
//                    whose outreach_status shows contact
//                    (Contacted / Offer Sent / Under Contract —
//                    Slice 163, G-NEW-6).
//
// Slice 163 (G-NEW-7): loadFailed is true only when EVERY
// loader failed — the component renders a distinct error
// state for it instead of a fake all-unchecked path. A
// partial failure still computes from what did load.
//   5 offerMade      any acquisition offer exists.
//   6 underContract  any offer accepted or further along
//                    (accepted / under_contract / assigned /
//                    closed) — further-along counts, so the
//                    path never un-checks itself as a deal
//                    advances.
//   7 buyerOrClosed  any offer assigned or closed.

export interface FirstDealPathState {
  identitySet: boolean;
  hasLeads: boolean;
  boardWorked: boolean;
  ownerContacted: boolean;
  offerMade: boolean;
  underContract: boolean;
  buyerOrClosed: boolean;
  doneCount: number;
  loadFailed: boolean;
}

const CONTACTED_STAGES: ReadonlySet<string> = new Set([
  'contacted',
  'qualified',
  'under_contract',
  'assigned',
  'closed',
]);

const CONTRACTED_STAGES: ReadonlySet<string> = new Set([
  'accepted',
  'under_contract',
  'assigned',
  'closed',
]);

// Slice 163 (G-NEW-6) — probate outreach_status values, exactly
// as typed in lib/probate-import.ts (ProbateOutreachStatus):
// 'New' is the untouched status; these three show contact.
const PROBATE_CONTACTED_STATUSES: ReadonlySet<string> = new Set([
  'Contacted',
  'Offer Sent',
  'Under Contract',
]);

function emptyState(loadFailed = false): FirstDealPathState {
  return {
    identitySet: false,
    hasLeads: false,
    boardWorked: false,
    ownerContacted: false,
    offerMade: false,
    underContract: false,
    buyerOrClosed: false,
    doneCount: 0,
    loadFailed,
  };
}

export async function loadFirstDealPath(userId: string): Promise<FirstDealPathState> {
  if (!userId) return emptyState(true);

  const [identity, leads, offersResult] = await Promise.all([
    loadOutreachIdentity(userId).catch(() => null),
    loadLeads(userId).catch(() => null),
    loadMyAcquisitionOffers(userId).catch(() => null),
  ]);
  const offers = offersResult || [];

  let probateCount = 0;
  let probateRows: Awaited<ReturnType<typeof fetchProbateLeads>> = null;
  let probateFailed = false;
  try {
    probateRows = await fetchProbateLeads(userId, { includeClosed: true });
    probateCount = probateRows ? probateRows.length : 0;
  } catch {
    probateCount = 0;
    probateFailed = true;
  }
  const probateList = probateRows || [];

  const leadRows = leads || [];
  const state: FirstDealPathState = {
    identitySet: Boolean(
      identity && identity.company.trim() && identity.name.trim() && identity.phone.trim()
    ),
    hasLeads: leadRows.length > 0 || probateCount > 0,
    boardWorked:
      leadRows.some((l) => l.status !== 'new') ||
      probateList.some((p) => p.outreach_status !== 'New'),
    ownerContacted:
      leadRows.some((l) => CONTACTED_STAGES.has(l.status)) ||
      probateList.some((p) => PROBATE_CONTACTED_STATUSES.has(p.outreach_status)),
    offerMade: offers.length > 0,
    underContract: offers.some((o) => CONTRACTED_STAGES.has(o.status || '')),
    buyerOrClosed: offers.some((o) => o.status === 'assigned' || o.status === 'closed'),
    doneCount: 0,
    loadFailed: identity === null && leads === null && offersResult === null && probateFailed,
  };
  state.doneCount = [
    state.identitySet,
    state.hasLeads,
    state.boardWorked,
    state.ownerContacted,
    state.offerMade,
    state.underContract,
    state.buyerOrClosed,
  ].filter(Boolean).length;
  return state;
}
