// Slice 176 — fund deal shares (lib/fund-shares.ts).
//
// One row in public.fund_deal_shares = one wholesaler sending
// ONE of their own published deals to ONE fund, recorded inside
// the portal (migration 20261216230000, WRITTEN BUT NOT APPLIED
// — until it lands, the loaders below read as "no shares yet"
// and a send attempt answers honestly that the fund-share
// update has not been applied; nothing is recorded and no send
// is ever claimed).
//
// Two fund populations, kept apart by fund_source:
//   'crm'        — the wholesaler's OWN private Cash Buyers
//                  CRM rows with buyer_type 'hedge_fund'
//                  (lib/cash-buyers.ts). Never a platform-wide
//                  fund directory: this lib only ever reads the
//                  caller's own CRM rows. A CRM fund has no
//                  account here, so the share is the
//                  wholesaler's own record; the fund itself is
//                  reached through the contact on that CRM row
//                  (copy-link / mailto compose — the app never
//                  sends, and no delivery is ever claimed).
//   'registered' — a fund ACCOUNT whose published buy box is
//                  buyer_type 'hedge_fund' AND whose
//                  acquisition_contact_opt_in is true (the
//                  Slice 142 opt-in). The send re-verifies all
//                  three facts server-side-of-the-client (the
//                  published buy box read) before inserting;
//                  the fund then sees the share signed in on
//                  /vip and answers it there.
//
// FENCES (every write, in this file, before the insert):
//   * the deal must be the caller's OWN published deal
//     (published_deals read fenced .eq('user_id', caller)
//     .eq('published', true)) — you cannot send a deal that is
//     not yours or not published;
//   * a CRM fund must be the caller's OWN cash_buyers row with
//     buyer_type 'hedge_fund';
//   * a registered fund must have a published buy box with
//     buyer_type 'hedge_fund' and acquisition_contact_opt_in
//     true — a fund that did not opt in cannot be sent to.
// RLS on the table backstops the share rows themselves
// (wholesaler manages own; fund reads only fund_user_id =
// auth.uid()). One share per (wholesaler, deal, fund): the
// partial unique indexes refuse a duplicate, and sendDealTo*
// returns the existing row with alreadySent = true instead.
//
// The fund's answer (fund_interest 'interested' | 'passed') is
// written ONLY through the respond_to_fund_share RPC — the
// fund has no UPDATE policy on the table. There is NO 'viewed'
// state anywhere: nothing can prove a fund viewed a share, so
// none is stored or shown. The deal's outcome is never stored
// on the share — readers join the live published_deals row, so
// "Sold" / "no longer published" is always current truth.
//
// Broadcasts are untouched by this file: hedge funds are still
// skipped by the BCC + BYOK blast paths and by the matched-
// buyers dispatcher (Slices 142/144/146), exactly as before.

import { supabase, supabaseConfigured } from './supabase';
import { normalizeBuyerType } from './buyer-types';

export type FundShareSource = 'crm' | 'registered';
export type FundInterest = 'interested' | 'passed';

export interface FundShare {
  id: string;
  wholesaler_id: string;
  deal_id: string;
  fund_source: FundShareSource;
  fund_cash_buyer_id: string | null;
  fund_user_id: string | null;
  fund_label: string;
  fund_interest: FundInterest | null;
  fund_responded_at: string | null;
  created_at: string;
  updated_at: string;
}

// A share plus the LIVE public state of its deal. The deal
// fields are public-safe only (city/state/ZIP, price, status —
// the same fields /deals shows). deal is null when the deal is
// no longer published or was deleted: the outcome reads "no
// longer published", never a stale copy.
export interface FundShareWithDeal extends FundShare {
  deal: {
    id: string;
    city: string | null;
    state: string | null;
    zip: string | null;
    property_type: string | null;
    asking_price: number | null;
    status: string | null;
    published: boolean;
  } | null;
}

const SHARE_SELECT =
  'id, wholesaler_id, deal_id, fund_source, fund_cash_buyer_id, fund_user_id, fund_label, fund_interest, fund_responded_at, created_at, updated_at';

const NOT_APPLIED =
  'Fund shares are not switched on yet — the Slice 176 database update has not been applied, so nothing was recorded.';

function isMissingTable(error: { message?: string } | null | undefined): boolean {
  return !!error && /fund_deal_shares|respond_to_fund_share/i.test(error.message || '');
}

function requireSupabase() {
  if (!supabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured on this deployment, so nothing was recorded.');
  }
  return supabase;
}

// The caller's own published deal, or null. The write fence
// for every send: not yours or not published → no share.
async function loadOwnPublishedDeal(
  userId: string,
  dealId: string,
): Promise<{ id: string; city: string | null; state: string | null; zip: string | null } | null> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('published_deals')
    .select('id, city, state, zip')
    .eq('id', dealId)
    .eq('user_id', userId)
    .eq('published', true)
    .maybeSingle();
  if (error) throw error;
  return (data as { id: string; city: string | null; state: string | null; zip: string | null } | null) || null;
}

export interface SendResult {
  share: FundShare;
  alreadySent: boolean;
}

// Send one of the caller's own published deals to one of the
// caller's OWN private CRM fund rows. fundLabel snapshots the
// row's company or name — never its email or phone.
export async function sendDealToCrmFund(
  userId: string,
  dealId: string,
  cashBuyerId: string,
): Promise<SendResult> {
  const client = requireSupabase();
  const deal = await loadOwnPublishedDeal(userId, dealId);
  if (!deal) {
    throw new Error('That deal is not one of your published deals — nothing was sent or recorded.');
  }
  const { data: fund, error: fundError } = await client
    .from('cash_buyers')
    .select('id, user_id, name, company, buyer_type')
    .eq('id', cashBuyerId)
    .eq('user_id', userId)
    .maybeSingle();
  if (fundError) throw fundError;
  if (!fund || normalizeBuyerType((fund as { buyer_type?: string | null }).buyer_type) !== 'hedge_fund') {
    throw new Error('That fund is not one of your own Cash Buyers fund rows — nothing was sent or recorded.');
  }
  const row = fund as { name?: string | null; company?: string | null };
  const label = (row.company || '').trim() || (row.name || '').trim() || 'Your fund contact';
  return insertShare(userId, {
    deal_id: deal.id,
    fund_source: 'crm',
    fund_cash_buyer_id: cashBuyerId,
    fund_user_id: null,
    fund_label: label,
  });
}

// Send one of the caller's own published deals to a REGISTERED
// fund that opted in: its published buy box must be
// buyer_type 'hedge_fund' with acquisition_contact_opt_in true
// at send time. fundLabel snapshots the fund's PUBLIC name
// (storefront display/company name — the same public-safe
// fields the /buyers directory shows), falling back to
// 'Registered hedge fund' — never a contact detail.
export async function sendDealToRegisteredFund(
  userId: string,
  dealId: string,
  fundUserId: string,
): Promise<SendResult> {
  const client = requireSupabase();
  const deal = await loadOwnPublishedDeal(userId, dealId);
  if (!deal) {
    throw new Error('That deal is not one of your published deals — nothing was sent or recorded.');
  }
  const { data: box, error: boxError } = await client
    .from('wholesaler_buy_boxes')
    .select('user_id, buyer_type, acquisition_contact_opt_in, published')
    .eq('user_id', fundUserId)
    .eq('published', true)
    .maybeSingle();
  if (boxError) throw boxError;
  const b = box as {
    buyer_type?: string | null;
    acquisition_contact_opt_in?: boolean | null;
  } | null;
  if (
    !b ||
    normalizeBuyerType(b.buyer_type) !== 'hedge_fund' ||
    b.acquisition_contact_opt_in !== true
  ) {
    throw new Error(
      'That fund has not opted in to being contacted — it has no published hedge-fund buy box with the acquisition-contact opt-in on. Nothing was sent or recorded.',
    );
  }
  let label = 'Registered hedge fund';
  try {
    const { data: prof } = await client
      .from('storefront_profiles')
      .select('display_name, company_name')
      .eq('wholesaler_id', fundUserId)
      .maybeSingle();
    const p = prof as { display_name?: string | null; company_name?: string | null } | null;
    label = (p?.company_name || '').trim() || (p?.display_name || '').trim() || label;
  } catch {
    // The public name is a label nicety; the send still stands.
  }
  return insertShare(userId, {
    deal_id: deal.id,
    fund_source: 'registered',
    fund_cash_buyer_id: null,
    fund_user_id: fundUserId,
    fund_label: label,
  });
}

async function insertShare(
  userId: string,
  payload: {
    deal_id: string;
    fund_source: FundShareSource;
    fund_cash_buyer_id: string | null;
    fund_user_id: string | null;
    fund_label: string;
  },
): Promise<SendResult> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('fund_deal_shares')
    .insert({ wholesaler_id: userId, ...payload })
    .select(SHARE_SELECT)
    .single();
  if (error) {
    if (isMissingTable(error)) throw new Error(NOT_APPLIED);
    // Unique violation: this deal was already sent to this
    // fund — return the existing share, never a second row.
    if ((error as { code?: string }).code === '23505') {
      const existing = await findShare(userId, payload);
      if (existing) return { share: existing, alreadySent: true };
    }
    throw error;
  }
  if (!data) throw new Error('The share was not recorded — nothing was written.');
  return { share: data as FundShare, alreadySent: false };
}

async function findShare(
  userId: string,
  payload: { deal_id: string; fund_cash_buyer_id: string | null; fund_user_id: string | null },
): Promise<FundShare | null> {
  const client = requireSupabase();
  let q = client
    .from('fund_deal_shares')
    .select(SHARE_SELECT)
    .eq('wholesaler_id', userId)
    .eq('deal_id', payload.deal_id);
  q = payload.fund_cash_buyer_id
    ? q.eq('fund_cash_buyer_id', payload.fund_cash_buyer_id)
    : q.eq('fund_user_id', payload.fund_user_id as string);
  const { data, error } = await q.maybeSingle();
  if (error) {
    if (isMissingTable(error)) return null;
    throw error;
  }
  return (data as FundShare | null) || null;
}

// Every share the caller sent for one of their deals, newest
// first. Pre-migration (or on any read failure of the new
// table) reads as [] — the surface shows its honest empty
// state, never an error wall and never a faked share.
export async function loadSharesForDeal(userId: string, dealId: string): Promise<FundShare[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('fund_deal_shares')
    .select(SHARE_SELECT)
    .eq('wholesaler_id', userId)
    .eq('deal_id', dealId)
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data || []) as FundShare[];
}

// The share between the caller and one fund for one deal, or
// null (used by the Find Buyers panel to show the sent state
// and the fund's answer on the fund's card).
export async function loadShareForFundPair(
  userId: string,
  dealId: string,
  fundUserId: string,
): Promise<FundShare | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('fund_deal_shares')
    .select(SHARE_SELECT)
    .eq('wholesaler_id', userId)
    .eq('deal_id', dealId)
    .eq('fund_user_id', fundUserId)
    .maybeSingle();
  if (error) return null;
  return (data as FundShare | null) || null;
}

// The fund side: every share sent to the signed-in fund's
// account, newest first, each joined to its deal's LIVE public
// state. RLS admits only fund_user_id = auth.uid() rows. The
// deal read uses the public published-deals read: a deal that
// has been unpublished or deleted comes back absent, and the
// share's outcome reads "no longer published" — derived from
// the live row, never stored on the share.
export async function loadSharesForFund(fundUserId: string): Promise<FundShareWithDeal[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('fund_deal_shares')
    .select(SHARE_SELECT)
    .eq('fund_user_id', fundUserId)
    .order('created_at', { ascending: false });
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
    // Deals stay null; each share then reads as no longer
    // published rather than inventing a state.
  }
  return shares.map((s) => {
    const deal = byId.get(s.deal_id) || null;
    return { ...s, deal: deal && deal.published ? deal : null };
  });
}

// The fund's answer, through the respond_to_fund_share RPC —
// the only write path for fund_interest. Returns the updated
// share. Pre-migration the RPC does not exist and this throws
// the honest not-applied message.
export async function respondToFundShare(
  shareId: string,
  interest: FundInterest,
): Promise<FundShare> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('respond_to_fund_share', {
    p_share_id: shareId,
    p_interest: interest,
  });
  if (error) {
    if (isMissingTable(error)) throw new Error(NOT_APPLIED);
    throw error;
  }
  if (!data) throw new Error('Your answer was not recorded — nothing was written.');
  return data as FundShare;
}

// Plain-words outcome for a fund-side share, derived ONLY from
// the live deal row + the fund's own recorded answer. Never a
// 'viewed' state — the data cannot back one.
export function fundShareOutcome(share: FundShareWithDeal): string {
  if (!share.deal) return 'This deal is no longer published.';
  if (share.deal.status === 'Sold') return 'This deal is marked Sold.';
  if (share.deal.status === 'Under Contract') return 'This deal is Under Contract.';
  return 'This deal is still Active.';
}

export function fundInterestWords(interest: FundInterest | null): string {
  if (interest === 'interested') return 'You marked this Interested.';
  if (interest === 'passed') return 'You passed on this deal.';
  return 'You have not answered yet.';
}
