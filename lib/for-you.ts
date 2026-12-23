// Slice 186 — the For You feed's reads (lib/for-you.ts).
//
// The feed is PERSONAL and REAL ONLY: every row comes from
// the signed-in wholesaler's own records, or from the public
// published_deals rows every member can already see on
// /deals. Nothing is curated, estimated, or pulled from
// another member's private data — published_deals stores no
// street address, and no other member's leads, buyers, or
// activity are read here at all.
//
// WHAT IS REUSED, NOT REBUILT:
//   * Matching — lib/match-buy-box.ts dealMatchesBuyBox, the
//     ONE match definition (Slice 132; Slice 146's match
//     alerts run a server port of the same function, marked
//     KEEP IN SYNC there). This file filters
//     fetchPublishedDeals() rows with that function — it does
//     not define a second matcher.
//   * The member's own buy box — lib/buy-box.ts
//     loadMyBuyBox (one row per wholesaler). Slice 146
//     alerts fire only for PUBLISHED boxes, so this feed's
//     match section keys off the same published state: no
//     box, or a box that is not published yet, is a teaching
//     state, not a silent empty list.
//   * Fund answers — public.fund_deal_shares, the Slice 176
//     store, read with the same select and the same
//     live-deal join loadSharesForFund performs, fenced to
//     the caller's own sent shares (wholesaler_id = caller).
//     fundShareOutcome (lib/fund-shares.ts) words the deal's
//     live state. Answers only: a share with no recorded
//     answer is not an answer, so it never appears here.
//   * Lead activity — public.lead_events, the Slice 178
//     store. lib/lead-events.ts loadLeadEvents reads ONE
//     lead's timeline; the feed needs the newest events
//     across the member's own leads, so this file reads the
//     same table with the same owner fence (.eq('owner_id',
//     caller), RLS backstops it) and the component labels
//     rows with leadEventTypeLabel, the timeline's own words.
//
// Follow-ups due are NOT read here: the feed component
// reuses FollowUpsDue's exact data path (loadLeads +
// loadMySequences + sequenceIsDue) and offers compose links
// only — mark done / skip / stop stay in Follow-ups Due.
//
// No table is added by this slice and nothing here writes.

import { supabase, supabaseConfigured } from './supabase';
import { loadMyBuyBox } from './buy-box';
import {
  dealMatchesBuyBox,
  isEmptyBuyBox,
  type BuyBoxForMatching,
  type DealForMatching,
} from './match-buy-box';
import { fetchPublishedDeals, type PublishedDeal } from './published-deals';
import type { LeadEvent } from './lead-events';
import { fundShareOutcome, type FundShare, type FundShareWithDeal } from './fund-shares';

// ----------------------------------------------------------------
// Section 1 — published deals matching the member's own buy box.
// ----------------------------------------------------------------

export type ForYouBoxState = 'none' | 'unpublished' | 'published';

export interface ForYouMatches {
  boxState: ForYouBoxState;
  // Slice 145 honesty: an empty buy box has no criterion set,
  // so it "matches" every deal — the feed labels that instead
  // of letting a match list speak for itself.
  boxEmpty: boolean;
  deals: PublishedDeal[];
}

const MATCH_LIMIT = 10;

export async function loadForYouMatches(userId: string): Promise<ForYouMatches> {
  const box = await loadMyBuyBox(userId);
  if (!box) return { boxState: 'none', boxEmpty: false, deals: [] };
  if (!box.published) return { boxState: 'unpublished', boxEmpty: false, deals: [] };
  const boxForMatching: BuyBoxForMatching = {
    user_id: userId,
    markets: box.markets || [],
    zip_codes: box.zip_codes || [],
    property_types: box.property_types || [],
    min_price: box.min_price ?? null,
    max_price: box.max_price ?? null,
    rehab_tolerance: box.rehab_tolerance ?? null,
    states: box.states || [],
    max_arv_pct: box.max_arv_pct ?? null,
    min_profit: box.min_profit ?? null,
    condition_preferences: box.condition_preferences || [],
    strategy_preferences: box.strategy_preferences || [],
    closing_timeline: box.closing_timeline ?? null,
    buyer_type: box.buyer_type ?? null,
    acquisition_contact_opt_in: box.acquisition_contact_opt_in === true,
    box_id: box.id ?? null,
  };
  // fetchPublishedDeals returns every published deal newest
  // first (created_at desc) with all the match fields; the
  // filter is the one shared definition. The member's OWN
  // listings are excluded — your own published deal is not
  // news to you, and this section is deals from the rest of
  // the marketplace that fit your box.
  const all = await fetchPublishedDeals();
  const deals = all
    .filter((d) => d.user_id !== userId)
    .filter((d) =>
      dealMatchesBuyBox(
        {
          county: d.county ?? null,
          zip: d.zip ?? null,
          property_type: d.property_type ?? null,
          asking_price: d.asking_price ?? null,
          condition: d.condition ?? null,
          state: d.state ?? null,
          arv_low: d.arv_low ?? null,
          arv_high: d.arv_high ?? null,
          repair_estimate: d.repair_estimate ?? null,
          strategy: d.strategy ?? null,
          close_by: d.close_by ?? null,
        } satisfies DealForMatching,
        boxForMatching,
      ),
    )
    .slice(0, MATCH_LIMIT);
  return { boxState: 'published', boxEmpty: isEmptyBuyBox(boxForMatching), deals };
}

// ----------------------------------------------------------------
// Section 2 — recent activity on the member's own leads.
// ----------------------------------------------------------------

const EVENT_LIMIT = 12;
const LEAD_EVENT_SELECT = 'id, owner_id, lead_id, event_type, event_date, source_url, notes, created_at';

// The newest lead_events across ALL of the caller's own
// leads, newest recorded first. Same table, same columns,
// same owner fence as lib/lead-events.ts loadLeadEvents —
// that reader is per-lead (the lead card's timeline); this
// one is the cross-lead feed read. On any read failure it
// returns [] and the section shows its honest empty state,
// never a faked event.
export async function loadRecentLeadEvents(userId: string): Promise<LeadEvent[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('lead_events')
    .select(LEAD_EVENT_SELECT)
    .eq('owner_id', userId)
    .order('created_at', { ascending: false })
    .limit(EVENT_LIMIT);
  if (error) return [];
  return (data || []) as LeadEvent[];
}

// ----------------------------------------------------------------
// Section 4 — fund answers on deals the member sent.
// ----------------------------------------------------------------

const SHARE_SELECT =
  'id, wholesaler_id, deal_id, fund_source, fund_cash_buyer_id, fund_user_id, fund_label, fund_interest, fund_responded_at, created_at, updated_at';

const ANSWER_LIMIT = 10;

export interface ForYouFundAnswer {
  share: FundShare;
  // The deal's LIVE public state, joined the way
  // loadSharesForFund joins it; null when the deal is no
  // longer published — fundShareOutcome says exactly that.
  shareWithDeal: FundShareWithDeal;
}

// Every share the caller SENT that a fund has ANSWERED
// (fund_interest recorded), newest answer first. Pre-
// migration (the Slice 176 table not applied yet) or on any
// read failure this returns [] — the section shows its
// honest empty state, never an error wall and never a
// faked answer, exactly Slice 176's read posture.
export async function loadMyFundAnswers(userId: string): Promise<ForYouFundAnswer[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('fund_deal_shares')
    .select(SHARE_SELECT)
    .eq('wholesaler_id', userId)
    .not('fund_interest', 'is', null)
    .order('fund_responded_at', { ascending: false, nullsFirst: false })
    .limit(ANSWER_LIMIT);
  if (error) return [];
  const shares = (data || []) as FundShare[];
  if (shares.length === 0) return [];
  const dealIds = [...new Set(shares.map((s) => s.deal_id))];
  const byId = new Map<string, NonNullable<FundShareWithDeal['deal']>>();
  try {
    const { data: deals } = await supabase
      .from('published_deals')
      .select('id, city, state, zip, property_type, asking_price, status, published')
      .in('id', dealIds);
    for (const d of (deals || []) as Record<string, unknown>[]) {
      if (typeof d.id === 'string') {
        byId.set(d.id, {
          id: d.id,
          city: typeof d.city === 'string' ? d.city : null,
          state: typeof d.state === 'string' ? d.state : null,
          zip: typeof d.zip === 'string' ? d.zip : null,
          property_type: typeof d.property_type === 'string' ? d.property_type : null,
          asking_price: typeof d.asking_price === 'number' ? d.asking_price : null,
          status: typeof d.status === 'string' ? d.status : null,
          published: d.published === true,
        });
      }
    }
  } catch {
    // Deals stay null; each answer then reads as no longer
    // published rather than inventing a state.
  }
  return shares.map((share) => {
    const deal = byId.get(share.deal_id) || null;
    const liveDeal = deal && deal.published ? deal : null;
    const shareWithDeal: FundShareWithDeal = { ...share, deal: liveDeal };
    return { share, shareWithDeal };
  });
}

// The deal-state line for a fund answer row — the Slice 176
// wording, reused rather than rephrased.
export function forYouFundDealLine(answer: ForYouFundAnswer): string {
  return fundShareOutcome(answer.shareWithDeal);
}
