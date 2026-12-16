import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

// Slice 125 — public seller tracker lookup. The seller opens
// /track/<token> with no login; this route is the only reader of
// the token. It returns ONLY what the seller is allowed to see:
// the property address, the seller-facing status, the offer
// receipt numbers (when an offer exists), the closing date the
// seller picked, and the company name. Never contact details,
// never the wholesaler's notes, never other leads. A token that
// matches nothing returns 404 with no detail.
//
// Slice 174 — the same token also fences the seller's moving-
// advance requests: GET returns this lead's own requests from
// the seller_advance_requests store the Escrow desk reads, and
// POST files a new one tied to this lead (requester_id NULL +
// lead_id set, per the Slice 174 migration). GET also reports
// whether the wholesaler has stopped working the lead (CRM
// status 'dead') so the page can say so plainly instead of
// presenting the last step as live progress. Until the Slice 174
// migration is applied, the advance read/write fails on the
// missing lead_id column and this route says exactly that —
// the tracker itself keeps working.

export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: 'Tracker is not configured.' }, { status: 503 });
  }
  const { token } = await ctx.params;
  const t = (token || '').trim();
  if (!t) return NextResponse.json({ error: 'Missing tracking link.' }, { status: 400 });

  const service = createClient(supabaseUrl, serviceKey);
  const { data: lead } = await service
    .from('leads')
    .select('id, property_address, city, state, status, seller_status, preferred_closing_date, offer_amount, offer_comp_low, offer_comp_high, offer_repairs, offer_resale_costs, offer_note, asking_price, owner_id')
    .eq('tracker_token', t)
    .maybeSingle();
  if (!lead) return NextResponse.json({ error: 'Tracking link not found.' }, { status: 404 });

  // Slice 174 — this lead's own advance requests, from the same
  // store the Escrow desk reads. A missing lead_id column means
  // the Slice 174 migration has not been applied yet: the panel
  // then says so in words (advance_available false) instead of
  // pretending there are no requests.
  let advanceRequests: { id: string; amount_requested: number; status: string; created_at: string | null }[] = [];
  let advanceAvailable = true;
  const { data: advanceRows, error: advanceError } = await service
    .from('seller_advance_requests')
    .select('id, amount_requested, status, created_at')
    .eq('lead_id', lead.id as string)
    .order('created_at', { ascending: false });
  if (advanceError) {
    advanceAvailable = false;
  } else {
    advanceRequests = (advanceRows || []) as typeof advanceRequests;
  }

  let company = '';
  let slug = '';
  const { data: profile } = await service
    .from('storefront_profiles')
    .select('company_name, public_slug')
    .eq('wholesaler_id', lead.owner_id as string)
    .maybeSingle();
  if (profile) {
    company = (profile.company_name as string) || '';
    slug = (profile.public_slug as string) || '';
  }
  if (!company) {
    const { data: page } = await service
      .from('profiles')
      .select('company, public_slug')
      .eq('id', lead.owner_id as string)
      .maybeSingle();
    company = (page?.company as string) || '';
    slug = (page?.public_slug as string) || '';
  }

  return NextResponse.json({
    lead: {
      property_address: lead.property_address,
      city: lead.city,
      state: lead.state,
      seller_status: lead.seller_status || 'received',
      preferred_closing_date: lead.preferred_closing_date,
      offer_amount: lead.offer_amount,
      offer_comp_low: lead.offer_comp_low,
      offer_comp_high: lead.offer_comp_high,
      offer_repairs: lead.offer_repairs,
      offer_resale_costs: lead.offer_resale_costs,
      offer_note: lead.offer_note,
      asking_price: lead.asking_price,
      company,
      slug,
      advance_requests: advanceRequests,
      advance_available: advanceAvailable,
      inactive: lead.status === 'dead',
    },
  });
}

// Slice 174 (SEL-5) — file a moving-advance request from the
// tracking link. The token resolves to exactly one lead; the row
// lands in seller_advance_requests (the store the Escrow desk
// reads and the operator moves), tied by lead_id, with the
// seller's name taken from the lead itself — nothing is typed
// twice and no deal ID is pasted. Amount range is the store's
// own CHECK ($1,500–$3,000), enforced here first so the seller
// gets words, not a database error. One open request per lead:
// while one is requested / under review, a second is refused
// with the reason. Attempts are rate-limited per token in
// memory (best-effort on a serverless runtime, stated as such).
const advanceAttempts = new Map<string, number[]>();
const ADVANCE_WINDOW_MS = 60 * 60 * 1000;
const ADVANCE_MAX_PER_WINDOW = 3;

export async function POST(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: 'Advance requests are not configured.' }, { status: 503 });
  }
  const { token } = await ctx.params;
  const t = (token || '').trim();
  if (!t) return NextResponse.json({ error: 'Missing tracking link.' }, { status: 400 });

  const now = Date.now();
  const kept = (advanceAttempts.get(t) || []).filter((x) => now - x < ADVANCE_WINDOW_MS);
  if (kept.length >= ADVANCE_MAX_PER_WINDOW) {
    return NextResponse.json({ error: 'Too many requests from this link — please wait and try again.' }, { status: 429 });
  }
  kept.push(now);
  advanceAttempts.set(t, kept);

  let body: { amount_requested?: unknown; reason?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Expected a JSON body.' }, { status: 400 });
  }
  const amount = Number(body.amount_requested);
  if (!Number.isFinite(amount) || amount < 1500 || amount > 3000) {
    return NextResponse.json(
      { error: 'The amount must be between $1,500 and $3,000 — that is the range this request program takes.' },
      { status: 400 },
    );
  }
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 1000) : '';
  if (!reason) return NextResponse.json({ error: 'Say briefly why you need the advance.' }, { status: 400 });

  const service = createClient(supabaseUrl, serviceKey);
  const { data: lead } = await service
    .from('leads')
    .select('id, owner_name')
    .eq('tracker_token', t)
    .maybeSingle();
  if (!lead) return NextResponse.json({ error: 'Tracking link not found.' }, { status: 404 });

  const migrationNeeded = () =>
    NextResponse.json(
      { error: 'Advance requests from this tracking link need the Slice 174 database update applied first. Your tracking page still works.' },
      { status: 503 },
    );

  const { data: openRows, error: openError } = await service
    .from('seller_advance_requests')
    .select('id')
    .eq('lead_id', lead.id as string)
    .in('status', ['requested', 'under_review'])
    .limit(1);
  if (openError) return migrationNeeded();
  if (openRows && openRows.length > 0) {
    return NextResponse.json(
      { error: 'You already have an advance request waiting for review. Its status is shown on this page.' },
      { status: 409 },
    );
  }

  const { data: inserted, error } = await service
    .from('seller_advance_requests')
    .insert({
      requester_id: null,
      deal_id: null,
      lead_id: lead.id as string,
      amount_requested: amount,
      seller_name: (lead.owner_name as string) || null,
      reason,
      status: 'requested',
    })
    .select('id, amount_requested, status, created_at')
    .single();
  if (error || !inserted) return migrationNeeded();
  return NextResponse.json({ request: inserted });
}
