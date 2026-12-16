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
//   1 identitySet    profiles.company is non-empty (the
//                    outreach identity the cards compose
//                    from, via lib/outreach-identity).
//   2 hasLeads       any row from loadLeads, or any probate
//                    lead (open or archived) on the probate
//                    desk — a lead found is a lead found.
//   3 boardWorked    any lead whose status has moved past
//                    'new' — the board has been worked, not
//                    just filled.
//   4 ownerContacted any lead in a contacted-or-later stage
//                    (contacted / qualified / under_contract
//                    / assigned / closed).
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

function emptyState(): FirstDealPathState {
  return {
    identitySet: false,
    hasLeads: false,
    boardWorked: false,
    ownerContacted: false,
    offerMade: false,
    underContract: false,
    buyerOrClosed: false,
    doneCount: 0,
  };
}

export async function loadFirstDealPath(userId: string): Promise<FirstDealPathState> {
  if (!userId) return emptyState();

  const [identity, leads, offers] = await Promise.all([
    loadOutreachIdentity(userId).catch(() => null),
    loadLeads(userId).catch(() => null),
    loadMyAcquisitionOffers(userId).catch(() => []),
  ]);

  let probateCount = 0;
  try {
    const probate = await fetchProbateLeads(userId, { includeClosed: true });
    probateCount = probate ? probate.length : 0;
  } catch {
    probateCount = 0;
  }

  const leadRows = leads || [];
  const state: FirstDealPathState = {
    identitySet: Boolean(identity && identity.company.trim()),
    hasLeads: leadRows.length > 0 || probateCount > 0,
    boardWorked: leadRows.some((l) => l.status !== 'new'),
    ownerContacted: leadRows.some((l) => CONTACTED_STAGES.has(l.status)),
    offerMade: offers.length > 0,
    underContract: offers.some((o) => CONTRACTED_STAGES.has(o.status || '')),
    buyerOrClosed: offers.some((o) => o.status === 'assigned' || o.status === 'closed'),
    doneCount: 0,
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
