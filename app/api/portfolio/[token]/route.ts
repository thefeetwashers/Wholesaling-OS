// Slice 144 — token-gated portfolio read: GET /api/portfolio/[token].
//
// The share_token IS the credential: no sign-in is needed, and no
// other portfolio is reachable from this call. The portfolios
// table has no anon grant and no public policy by design, so this
// service-role route is the only public path in.
//
// Returns the portfolio + its deals' PUBLIC-SAFE fields only:
// city/state/ZIP, asking price, ARV when set, fund-ready badge.
// NEVER a street address, NEVER seller contact, NEVER the
// owner's identity. Deals that are no longer published do not
// appear. A bad token is an honest 404 — never a faked
// portfolio. is_published does not gate this route: a private
// portfolio is reachable by its link, and publishing only
// controls whether it may be listed.

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isFundReady, type FundReadyFlags } from '../../../../lib/fund-ready';
import type { PortfolioShareResponse } from '../../../../lib/portfolio';

const DEAL_SAFE_SELECT =
  'id, city, state, zip, asking_price, arv_low, arv_high, fund_ready_title_checked, fund_ready_comps_attached, fund_ready_assignment_friendly, fund_ready_arv_typed, fund_ready_price_typed, fund_ready_completed_at';

const DEAL_SAFE_SELECT_NO_FLAGS =
  'id, city, state, zip, asking_price, arv_low, arv_high';

function serviceClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return null;
  return createClient(supabaseUrl, serviceKey);
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const cleanToken = (token || '').trim();
  // A share_token is a uuid. Anything else-shaped is a bad link,
  // answered 404 without touching the database.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanToken)) {
    return NextResponse.json({ error: 'Portfolio not found.' }, { status: 404 });
  }
  const supabase = serviceClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Portfolio lookup is not configured on the server.' }, { status: 500 });
  }

  const { data: portfolio, error: portfolioError } = await supabase
    .from('portfolios')
    .select('id, name, share_token, is_published, created_at')
    .eq('share_token', cleanToken)
    .maybeSingle();
  if (portfolioError) {
    return NextResponse.json({ error: 'Portfolio lookup failed.' }, { status: 500 });
  }
  if (!portfolio) {
    return NextResponse.json({ error: 'Portfolio not found.' }, { status: 404 });
  }

  const { data: joins, error: joinsError } = await supabase
    .from('portfolio_deals')
    .select('deal_id')
    .eq('portfolio_id', portfolio.id)
    .order('added_at', { ascending: true });
  if (joinsError) {
    return NextResponse.json({ error: 'Portfolio lookup failed.' }, { status: 500 });
  }
  const dealIds = ((joins || []) as { deal_id: string }[])
    .map((j) => j.deal_id)
    .filter((d): d is string => typeof d === 'string' && d !== '');
  if (dealIds.length === 0) {
    const body: PortfolioShareResponse = {
      portfolio: {
        id: portfolio.id,
        name: portfolio.name,
        share_token: portfolio.share_token,
        is_published: portfolio.is_published === true,
        created_at: portfolio.created_at,
      },
      deals: [],
    };
    return NextResponse.json(body);
  }

  // Public-safe deal fields only. Published deals only: a deal
  // the owner later unpublished stops appearing on the link.
  // The fund-ready flags ride along when the Slice 144 columns
  // exist; pre-migration the select fails and we retry without
  // them, so fund_ready reads false rather than erroring.
  let rows: Record<string, unknown>[] | null = null;
  const withFlags = await supabase
    .from('published_deals')
    .select(DEAL_SAFE_SELECT)
    .in('id', dealIds)
    .eq('published', true);
  if (withFlags.error) {
    const withoutFlags = await supabase
      .from('published_deals')
      .select(DEAL_SAFE_SELECT_NO_FLAGS)
      .in('id', dealIds)
      .eq('published', true);
    if (withoutFlags.error) {
      return NextResponse.json({ error: 'Portfolio lookup failed.' }, { status: 500 });
    }
    rows = (withoutFlags.data || []) as Record<string, unknown>[];
  } else {
    rows = (withFlags.data || []) as Record<string, unknown>[];
  }

  // Keep the portfolio's own order (the join order above), not
  // the database's return order.
  const byId = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    if (typeof row.id === 'string') byId.set(row.id, row);
  }
  const deals = dealIds
    .map((id) => byId.get(id))
    .filter((r): r is Record<string, unknown> => !!r)
    .map((row) => {
      const flags: FundReadyFlags = {
        fund_ready_title_checked: row.fund_ready_title_checked === true,
        fund_ready_comps_attached: row.fund_ready_comps_attached === true,
        fund_ready_assignment_friendly: row.fund_ready_assignment_friendly === true,
        fund_ready_arv_typed: row.fund_ready_arv_typed === true,
        fund_ready_price_typed: row.fund_ready_price_typed === true,
        fund_ready_completed_at:
          typeof row.fund_ready_completed_at === 'string' ? row.fund_ready_completed_at : null,
      };
      return {
        id: row.id as string,
        city: typeof row.city === 'string' ? row.city : null,
        state: typeof row.state === 'string' ? row.state : null,
        zip: typeof row.zip === 'string' ? row.zip : null,
        asking_price: typeof row.asking_price === 'number' ? row.asking_price : null,
        arv_low: typeof row.arv_low === 'number' ? row.arv_low : null,
        arv_high: typeof row.arv_high === 'number' ? row.arv_high : null,
        fund_ready: isFundReady(flags),
        fund_ready_completed_at: flags.fund_ready_completed_at,
      };
    });

  const body: PortfolioShareResponse = {
    portfolio: {
      id: portfolio.id,
      name: portfolio.name,
      share_token: portfolio.share_token,
      is_published: portfolio.is_published === true,
      created_at: portfolio.created_at,
    },
    deals,
  };
  return NextResponse.json(body);
}
