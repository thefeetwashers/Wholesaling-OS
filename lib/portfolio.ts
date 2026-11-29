// Slice 144 — shareable deal portfolios (lib/portfolio.ts).
//
// A portfolio is a wholesaler's named bundle of their own
// published deals, shared by an unguessable link (share_token,
// migration 20261129100000). is_published = false (the default)
// means the portfolio is reachable ONLY by that private link;
// is_published = true means the wholesaler explicitly published
// it AND it may be listed — listing itself is the UI worker's
// job, and nothing here lists or shares anything. Portfolios are
// shared by explicit human tap only: the owner copies/sends the
// link. No portfolio, fund, or contact is seeded or invented
// here; no money is pre-filled.
//
// Owner writes go through the signed-in user's session only
// (the supabase client below, owner RLS on portfolios /
// portfolio_deals). The token read goes through the route the
// UI worker builds at app/api/portfolio/[token]/route.ts —
// this file does NOT read portfolios by token directly, because
// the portfolios table has no anon grant and no public policy
// by design. The route returns the portfolio + its deals'
// public-safe fields only: city/state/ZIP, asking price, ARV
// when set, fund-ready badge — NEVER street address or seller
// contact.
//
// Totals (portfolioTotals) compute ONLY from numbers already
// typed on those deals. Blanks stay blank (null), never
// 0-filled, never invented.

import { supabase, supabaseConfigured } from './supabase';
import { isFundReady, type FundReadyFlags } from './fund-ready';

export interface Portfolio {
  id?: string;
  owner_id?: string;
  name: string;
  share_token?: string;
  is_published?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface PortfolioDealRow {
  id?: string;
  portfolio_id: string;
  deal_id: string;
  added_at?: string;
}

// A deal as served to a token-link visitor: public-safe fields
// ONLY, per the route contract in the header. No street address
// and no seller contact exist on this shape at all — the route
// must not return them, and this type must not grow them.
export interface PortfolioPublicDeal {
  id: string;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  asking_price?: number | null;
  arv_low?: number | null;
  arv_high?: number | null;
  // Computed by the route from the deal's five fund-ready
  // flags (see lib/fund-ready.ts isFundReady). The route also
  // returns fund_ready_completed_at when set; neither field is
  // ever derived from anything but the wholesaler's own taps.
  fund_ready: boolean;
  fund_ready_completed_at?: string | null;
}

// What GET /api/portfolio/[token] returns (UI worker's route).
export interface PortfolioShareResponse {
  portfolio: {
    id: string;
    name: string;
    share_token: string;
    is_published: boolean;
    created_at?: string;
  };
  deals: PortfolioPublicDeal[];
}

const PORTFOLIO_SELECT =
  'id, owner_id, name, share_token, is_published, created_at, updated_at';

function requireSupabase() {
  if (!supabaseConfigured || !supabase) {
    throw new Error(
      'Supabase is not configured on this deployment, so nothing was saved. Set NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY and run the Slice 144 migration, then try again. No portfolio was faked.'
    );
  }
  return supabase;
}

// The portfolio row the caller owns, or null. Used to give an
// honest "not yours / does not exist" error before a join-row
// write, instead of surfacing a bare RLS refusal.
async function loadOwnedPortfolio(userId: string, portfolioId: string): Promise<Portfolio | null> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('portfolios')
    .select(PORTFOLIO_SELECT)
    .eq('id', portfolioId)
    .eq('owner_id', userId)
    .maybeSingle();
  if (error) throw error;
  return (data || null) as Portfolio | null;
}

// Create a portfolio for the signed-in wholesaler. The name is
// required (blank names are refused, never stored as empty);
// share_token and is_published take their database defaults —
// a fresh portfolio is private-link-only until the owner
// explicitly publishes it.
export async function createPortfolio(userId: string, name: string): Promise<Portfolio> {
  const client = requireSupabase();
  const cleanName = (name || '').trim();
  if (!cleanName) {
    throw new Error('Give the portfolio a name first — a blank name was not saved.');
  }
  const { data, error } = await client
    .from('portfolios')
    .insert({ owner_id: userId, name: cleanName })
    .select(PORTFOLIO_SELECT)
    .single();
  if (error) throw error;
  if (!data) throw new Error('The portfolio was not saved — nothing was written.');
  return data as Portfolio;
}

// The signed-in wholesaler's own portfolios, newest first.
export async function listMyPortfolios(userId: string): Promise<Portfolio[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('portfolios')
    .select(PORTFOLIO_SELECT)
    .eq('owner_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as Portfolio[];
}

// Add one of the caller's own published deals to one of their
// own portfolios. Idempotent: adding a deal that is already in
// the portfolio returns the existing join row instead of
// erroring. Throws when the portfolio is not the caller's, or
// when the deal does not exist.
export async function addDealToPortfolio(
  userId: string,
  portfolioId: string,
  dealId: string
): Promise<PortfolioDealRow> {
  const client = requireSupabase();
  const owned = await loadOwnedPortfolio(userId, portfolioId);
  if (!owned) {
    throw new Error('That portfolio was not found, or it is not yours — nothing was added.');
  }
  const { data, error } = await client
    .from('portfolio_deals')
    .insert({ portfolio_id: portfolioId, deal_id: dealId })
    .select('id, portfolio_id, deal_id, added_at')
    .single();
  if (error) {
    // UNIQUE(portfolio_id, deal_id): the deal is already in this
    // portfolio — return the existing row instead of failing.
    if ((error as { code?: string }).code === '23505') {
      const existing = await client
        .from('portfolio_deals')
        .select('id, portfolio_id, deal_id, added_at')
        .eq('portfolio_id', portfolioId)
        .eq('deal_id', dealId)
        .maybeSingle();
      if (existing.error) throw existing.error;
      if (existing.data) return existing.data as PortfolioDealRow;
    }
    throw error;
  }
  if (!data) throw new Error('The deal was not added to the portfolio — nothing was written.');
  return data as PortfolioDealRow;
}

// Remove a deal from one of the caller's own portfolios. The
// deal itself is untouched — only the join row is deleted.
// Throws when the portfolio is not the caller's, or when the
// deal was not in the portfolio.
export async function removeDealFromPortfolio(
  userId: string,
  portfolioId: string,
  dealId: string
): Promise<void> {
  const client = requireSupabase();
  const owned = await loadOwnedPortfolio(userId, portfolioId);
  if (!owned) {
    throw new Error('That portfolio was not found, or it is not yours — nothing was removed.');
  }
  const { data, error } = await client
    .from('portfolio_deals')
    .delete()
    .eq('portfolio_id', portfolioId)
    .eq('deal_id', dealId)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('That deal was not in the portfolio — nothing was removed.');
  }
}

// Load a portfolio by its share token, through the UI worker's
// route GET /api/portfolio/[token]. The token IS the credential:
// no sign-in is needed, and no other portfolio is reachable
// from this call. The route does not exist until the UI worker
// builds it — before then this throws an honest "not found"
// instead of returning a faked portfolio.
export async function loadPortfolioByToken(token: string): Promise<PortfolioShareResponse> {
  const cleanToken = (token || '').trim();
  if (!cleanToken) {
    throw new Error('No portfolio link was given — nothing was loaded.');
  }
  const res = await fetch(`/api/portfolio/${encodeURIComponent(cleanToken)}`);
  if (!res.ok) {
    if (res.status === 404) {
      throw new Error('That portfolio link did not match a portfolio — it may have been removed.');
    }
    throw new Error('The portfolio could not be loaded — try the link again.');
  }
  const body = (await res.json()) as PortfolioShareResponse;
  if (!body || !body.portfolio || !Array.isArray(body.deals)) {
    throw new Error('The portfolio link returned an unexpected response — nothing was loaded.');
  }
  return body;
}

// --- Totals (pure: no database, no fetch) ----------------------

// A deal's ARV for averaging: the published deal stores a range
// (arv_low / arv_high). Both set -> the midpoint; one set ->
// that one; neither set -> null (blank stays blank, never 0).
export function dealArv(deal: {
  arv_low?: number | null;
  arv_high?: number | null;
}): number | null {
  const low = typeof deal.arv_low === 'number' && Number.isFinite(deal.arv_low) ? deal.arv_low : null;
  const high =
    typeof deal.arv_high === 'number' && Number.isFinite(deal.arv_high) ? deal.arv_high : null;
  if (low != null && high != null) return (low + high) / 2;
  if (low != null) return low;
  if (high != null) return high;
  return null;
}

export interface PortfolioTotals {
  dealCount: number;
  // Sum of asking prices where an asking price was actually
  // typed. NULL when no deal in the portfolio has one — never 0,
  // so an empty total is never mistaken for a $0 portfolio.
  askingPriceSum: number | null;
  askingPriceCount: number;
  // Mean of per-deal ARVs where an ARV was actually typed
  // (see dealArv). NULL when no deal has one.
  averageArv: number | null;
  arvCount: number;
}

// Sums ONLY from numbers already typed on the deals passed in.
// Blanks stay blank (null), never 0-filled, never invented.
export function portfolioTotals(
  deals: ReadonlyArray<{
    asking_price?: number | null;
    arv_low?: number | null;
    arv_high?: number | null;
  }>
): PortfolioTotals {
  const list = Array.isArray(deals) ? deals : [];
  let askingSum = 0;
  let askingCount = 0;
  let arvSum = 0;
  let arvCount = 0;
  for (const deal of list) {
    const asking =
      typeof deal.asking_price === 'number' && Number.isFinite(deal.asking_price)
        ? deal.asking_price
        : null;
    if (asking != null) {
      askingSum += asking;
      askingCount += 1;
    }
    const arv = dealArv(deal);
    if (arv != null) {
      arvSum += arv;
      arvCount += 1;
    }
  }
  return {
    dealCount: list.length,
    askingPriceSum: askingCount > 0 ? askingSum : null,
    askingPriceCount: askingCount,
    averageArv: arvCount > 0 ? arvSum / arvCount : null,
    arvCount,
  };
}

// Convenience for the UI: the fund-ready badge for a deal whose
// flags are in hand (owner views). Token-link views use the
// precomputed `fund_ready` on PortfolioPublicDeal instead.
export function portfolioDealIsFundReady(flags: Partial<FundReadyFlags> | null | undefined): boolean {
  return isFundReady(flags);
}

// --- UI additions (Slice 144 UI worker) ------------------------

// The deal ids in one of the caller's own portfolios, in the
// order they were added. Throws when the portfolio is not the
// caller's; an empty portfolio reads as [].
export async function listPortfolioDealIds(
  userId: string,
  portfolioId: string,
): Promise<string[]> {
  const client = requireSupabase();
  const owned = await loadOwnedPortfolio(userId, portfolioId);
  if (!owned) {
    throw new Error('That portfolio was not found, or it is not yours.');
  }
  const { data, error } = await client
    .from('portfolio_deals')
    .select('deal_id')
    .eq('portfolio_id', portfolioId)
    .order('added_at', { ascending: true });
  if (error) throw error;
  return ((data || []) as { deal_id: string }[])
    .map((r) => r.deal_id)
    .filter((d): d is string => typeof d === 'string' && d !== '');
}

// Publish or unlist one of the caller's own portfolios.
// Publishing is an explicit tap only: is_published = true means
// the portfolio may be listed publicly; false (the default)
// means it is reachable ONLY by its private link. The tap
// writes the flag and selects the row back, so a refused save
// throws instead of looking published.
export async function setPortfolioPublished(
  userId: string,
  portfolioId: string,
  published: boolean,
): Promise<Portfolio> {
  const client = requireSupabase();
  const owned = await loadOwnedPortfolio(userId, portfolioId);
  if (!owned) {
    throw new Error('That portfolio was not found, or it is not yours — nothing was changed.');
  }
  const { data, error } = await client
    .from('portfolios')
    .update({ is_published: published === true })
    .eq('id', portfolioId)
    .eq('owner_id', userId)
    .select(PORTFOLIO_SELECT)
    .single();
  if (error) throw error;
  if (!data) throw new Error('The portfolio was not changed — nothing was written.');
  return data as Portfolio;
}
