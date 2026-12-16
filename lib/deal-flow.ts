import { supabase, supabaseConfigured } from './supabase';
import {
  loadMyAcquisitionOffers,
  ACQUISITION_STATUSES,
  type AcquisitionStatus,
} from './acquisition-offers';

// Slice 152 — Deal Flow counts: the signed-in wholesaler's own
// pipeline, counted from their own rows only. This lib is
// read-only — it never writes, never sends, and never invents a
// number: every count below is a real count of the caller's own
// acquisition_offers / published_deals / wholesaler_buy_boxes
// rows, or an honest zero when there are none.
//
// Offer counts come from lib/acquisition-offers'
// loadMyAcquisitionOffers (the same owner-scoped load the
// Acquisition Desk itself uses, RLS owner_id = auth.uid()).
// Published deals and the caller's own published buy box have no
// owner-scoped count helper in their libs (lib/published-deals
// reads the public marketplace; lib/buy-box loads the caller's
// single box row), so those two are minimal owner-scoped head
// counts here, in the same supabase pattern lib/kpis.ts uses.

export interface DealFlowCounts {
  // Every acquisition-offer status, counted from the caller's
  // own offers. All nine keys are always present (honest zeros).
  offersByStatus: Record<AcquisitionStatus, number>;
  totalOffers: number;
  // Stage rollups the Deal Flow strip displays:
  //   Offer stage        — draft + sent + countered (an offer
  //                        being prepared or out with the seller,
  //                        not yet accepted)
  //   Under Contract     — accepted + under_contract
  offerStage: number;
  underContractStage: number;
  assigned: number;
  closed: number;
  // Accepted / under-contract offers with NO linked published
  // deal yet — the ones buyers cannot be matched to until the
  // wholesaler publishes the deal. Drives the next-step line.
  activeWithoutPublishedDeal: number;
  // The caller's own published deals (published_deals rows with
  // published = true) — what buyers can see and respond to.
  myPublishedDeals: number;
  // The caller's own published buy boxes (wholesaler_buy_boxes
  // rows with published = true; one row per wholesaler at most).
  myPublishedBuyBoxes: number;
}

function zeroCounts(): DealFlowCounts {
  const offersByStatus = {} as Record<AcquisitionStatus, number>;
  for (const s of ACQUISITION_STATUSES) offersByStatus[s] = 0;
  return {
    offersByStatus,
    totalOffers: 0,
    offerStage: 0,
    underContractStage: 0,
    assigned: 0,
    closed: 0,
    activeWithoutPublishedDeal: 0,
    myPublishedDeals: 0,
    myPublishedBuyBoxes: 0,
  };
}

export async function loadDealFlowCounts(userId: string): Promise<DealFlowCounts> {
  if (!supabaseConfigured || !supabase) return zeroCounts();

  const offers = await loadMyAcquisitionOffers(userId);

  const counts = zeroCounts();
  counts.totalOffers = offers.length;
  for (const offer of offers) {
    const status = (offer.status || 'draft') as AcquisitionStatus;
    if (status in counts.offersByStatus) counts.offersByStatus[status] += 1;
    if (
      (status === 'accepted' || status === 'under_contract') &&
      !offer.published_deal_id
    ) {
      counts.activeWithoutPublishedDeal += 1;
    }
  }
  counts.offerStage =
    counts.offersByStatus.draft + counts.offersByStatus.sent + counts.offersByStatus.countered;
  counts.underContractStage =
    counts.offersByStatus.accepted + counts.offersByStatus.under_contract;
  counts.assigned = counts.offersByStatus.assigned;
  counts.closed = counts.offersByStatus.closed;

  const dealsRes = await supabase
    .from('published_deals')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('published', true);
  if (dealsRes.error) throw dealsRes.error;
  counts.myPublishedDeals = dealsRes.count ?? 0;

  const boxesRes = await supabase
    .from('wholesaler_buy_boxes')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('published', true);
  if (boxesRes.error) throw boxesRes.error;
  counts.myPublishedBuyBoxes = boxesRes.count ?? 0;

  return counts;
}

// The one next step, derived only from the counts above — plain,
// deterministic, no urgency and no earnings language. Branch
// order: work already drafted first, then deals buyers cannot
// see yet, then the empty pipeline, then the all-moving line.
export function dealFlowNextStep(counts: DealFlowCounts): string {
  const drafts = counts.offersByStatus.draft;
  if (drafts > 0) {
    return `You have ${drafts} draft offer${drafts === 1 ? '' : 's'} — send one or move it forward.`;
  }
  if (counts.activeWithoutPublishedDeal > 0) {
    return 'Publish an under-contract deal so buyers can be matched.';
  }
  if (counts.totalOffers === 0) {
    return "Start at Deal Sources: pull this week's foreclosure sales or save a listing you found.";
  }
  return 'Your pipeline is moving — check the stage counts above.';
}
