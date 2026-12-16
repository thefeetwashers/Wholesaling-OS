import { supabase, supabaseConfigured } from './supabase';

// Slice 133 — buyer offers on a published deal.
//
// An offer is a real, structured bid: offer price (required),
// earnest-money amount (optional), closing date (optional), with
// a lifecycle pending -> accepted / declined / withdrawn. It lives
// in its own table, public.deal_offers — deal_responses (Slice
// 132) is NOT extended: a response is a free-text message with a
// mutual-opt-in contact flow, an offer is money with a decision,
// and one buyer may both respond to a deal and offer on it.
// Bolting money columns onto every message row would conflate the
// two flows; a separate table keeps them, their lifecycles, and
// their RLS apart, with no duplicate table.
//
// Money is never pre-filled: the offer form starts empty, and
// submitOffer rejects a missing or non-positive price rather than
// inventing one. Offers are visible only to the offering buyer,
// the deal owner, and the operator (RLS in migration
// 20261117140000) — never to other buyers, never to anon.
//
// Who may set which status is enforced here, by role — the same
// precedent as the Slice 132 contact-share flags, which RLS gates
// by row, not by value:
//   * decideOffer ('accepted' | 'declined') — the deal owner only.
//     The update selects its row back, so a refused save throws
//     instead of looking decided.
//   * withdrawOffer ('withdrawn') — the offering buyer only.
// Accepting one offer does NOT auto-decline the others; the owner
// declines each one. Nothing here files, sends, or signs anything:
// an accepted offer is a decision in the app, and the assignment
// contract is drafted separately (see the deal detail page,
// which hands the accepted offer to the existing generator).
//
// Slice 172 — the counter path + the two aggregate surfaces the
// homepage always promised (the Slice 168 journey audit's
// BUY-2/BUY-3/BUY-4/WHO-2):
//   * counterOffer ('countered') — the deal owner only, from
//     'pending', with a typed counter price (required, starts
//     empty — never pre-filled) and an optional note. The DB
//     guard (migration 20261216190000) gates it exactly like
//     accept/decline: owner only, deal Active + published,
//     counter_price present and above $0.
//   * acceptCounterOffer ('accepted') — the offering buyer only,
//     from 'countered'. The same write adopts the counter price
//     as the offer price (offer_price = counter_price), so the
//     accepted offer's price IS the counter price for every
//     downstream reader — the deal page's assignment draft reads
//     offer_price and needs no change. counter_price stays on
//     the row as the record of what was countered.
//   * withdrawOffer now also covers 'countered' — declining a
//     counter IS withdrawing the offer, the buyer's one path.
//   * fetchOffersForMyDeals powers the wholesaler's Offers
//     Inbox (every offer on the caller's own deals, one list);
//     fetchAllMyOffers powers the buyer's My Offers (every offer
//     the caller made, readable from their own rows even after
//     a deal is unpublished — the participants SELECT policy
//     keys on buyer_id, not on the deal's published state).
// The counter columns exist only after migration
// 20261216190000 is applied; every select below tries the full
// column list first and falls back to the Slice 133 list, so
// pre-migration the surfaces still load and simply carry no
// counter state (the counter writes then fail honestly at the
// database instead of looking sent).

export type DealOfferStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'countered';

export interface DealOffer {
  id?: string;
  deal_id: string;
  buyer_id?: string;
  offer_price: number;
  emd_amount?: number | null;
  closing_date?: string | null;
  status?: DealOfferStatus;
  // Slice 172 — the owner's counter terms. Present only on a
  // countered offer (and kept on the row after the buyer accepts,
  // as the record of the counter). Absent entirely before the
  // Slice 172 migration is applied.
  counter_price?: number | null;
  counter_note?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface DealOfferInput {
  offer_price: number | null;
  emd_amount?: number | null;
  closing_date?: string | null;
}

export interface BuyerPublicName {
  display_name: string | null;
  company_name: string | null;
}

const OFFER_SELECT =
  'id, deal_id, buyer_id, offer_price, emd_amount, closing_date, status, created_at, updated_at';

// Slice 172 — the same list plus the counter columns. Used
// first everywhere; a select that names a column the database
// does not have yet (migration 20261216190000 not applied)
// errors, and the caller retries with OFFER_SELECT.
const OFFER_SELECT_FULL = `${OFFER_SELECT}, counter_price, counter_note`;

// The published-deal fields an offer list may show: exactly what
// the public deal itself shows (city/state/ZIP-level location,
// property facts, asking price) — a published deal holds no
// street address and no seller contact, so neither does this.
const DEAL_LABEL_SELECT =
  'id, user_id, city, state, zip, county, property_type, beds, baths, asking_price, published, status';

export interface OfferDealLabel {
  id: string;
  user_id?: string;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  county?: string | null;
  property_type?: string | null;
  beds?: number | null;
  baths?: number | null;
  asking_price?: number | null;
  published?: boolean;
  status?: string;
}

// A plain-words label for an offer's deal, built only from the
// published deal's own public fields. Null when the deal row
// could not be read at all (for a buyer: the deal was
// unpublished — the offer itself still stands).
export function offerDealLabel(deal: OfferDealLabel | null | undefined): string | null {
  if (!deal) return null;
  const kind = deal.property_type || 'Property';
  const place = [deal.city, deal.state].filter(Boolean).join(', ');
  const zip = deal.zip ? ` ${deal.zip}` : '';
  const label = place ? `${kind} · ${place}${zip}` : `${kind}${zip}`;
  return label.trim() || null;
}

function requireSupabase() {
  if (!supabaseConfigured || !supabase) {
    throw new Error(
      'Supabase is not configured on this deployment, so nothing was submitted. Set NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY and run the Slice 133 migration, then try again. No submission was faked.'
    );
  }
  return supabase;
}

function cleanOfferInput(input: DealOfferInput): { offer_price: number; emd_amount: number | null; closing_date: string | null } {
  const price =
    typeof input.offer_price === 'number' && Number.isFinite(input.offer_price) ? input.offer_price : null;
  if (price == null || price <= 0) {
    throw new Error('Enter an offer price above $0 — the price is never filled in for you.');
  }
  const emd =
    typeof input.emd_amount === 'number' && Number.isFinite(input.emd_amount) ? input.emd_amount : null;
  if (emd != null && emd < 0) {
    throw new Error('Earnest money cannot be negative.');
  }
  const closing =
    typeof input.closing_date === 'string' && input.closing_date.trim()
      ? input.closing_date.trim()
      : null;
  if (closing != null && Number.isNaN(new Date(`${closing}T12:00:00`).getTime())) {
    throw new Error('Enter a valid closing date, or leave it blank.');
  }
  return { offer_price: price, emd_amount: emd, closing_date: closing };
}

// A signed-in buyer submits an offer on a published deal. The
// buyer_id is the caller's own id — RLS refuses anything else.
//
// Slice 145 (audit minor) — lib-level status check, matching the
// deal page guard + the DB trigger: offers are open only while
// the deal is Active ('Active' | 'Under Contract' | 'Sold',
// migration 20261117144000). A missing status reads as Active,
// same as the page. If the status cannot be read at all, the
// insert still goes to the DB trigger, which refuses offers on
// non-Active deals — this check is the friendly early refusal,
// not the only gate.
export async function submitOffer(
  userId: string,
  dealId: string,
  input: DealOfferInput
): Promise<DealOffer> {
  const client = requireSupabase();
  const clean = cleanOfferInput(input);
  const { data: dealRow, error: dealErr } = await client
    .from('published_deals')
    .select('status')
    .eq('id', dealId)
    .maybeSingle();
  if (!dealErr) {
    if (!dealRow) {
      throw new Error('This deal could not be found — it may be unpublished, or the deal id is wrong.');
    }
    const dealStatus = (dealRow as { status?: string | null }).status || 'Active';
    if (dealStatus !== 'Active') {
      throw new Error(`This deal is ${dealStatus}, so offers are closed — offers are open only while a deal is Active.`);
    }
  }
  const { data, error } = await client
    .from('deal_offers')
    .insert({ deal_id: dealId, buyer_id: userId, status: 'pending', ...clean })
    .select(OFFER_SELECT)
    .single();
  if (error) throw error;
  return data as DealOffer;
}

// Offers on the caller's own deal (the owner reads them). RLS
// still enforces ownership — another wholesaler's offers never
// return. Slice 172: the counter columns ride along when the
// database has them (full select first, Slice 133 list as the
// pre-migration fallback — the fetchMyPublishedDeals pattern).
export async function fetchOffersForDeal(dealId: string): Promise<DealOffer[]> {
  if (!supabaseConfigured || !supabase) return [];
  const run = (cols: string) =>
    supabase!
      .from('deal_offers')
      .select(cols)
      .eq('deal_id', dealId)
      .order('created_at', { ascending: true });
  let { data, error } = await run(OFFER_SELECT_FULL);
  if (error) ({ data, error } = await run(OFFER_SELECT));
  if (error) throw error;
  return (data || []) as unknown as DealOffer[];
}

// Offers the signed-in user made on one deal.
export async function fetchMyOffersForDeal(userId: string, dealId: string): Promise<DealOffer[]> {
  if (!supabaseConfigured || !supabase) return [];
  const run = (cols: string) =>
    supabase!
      .from('deal_offers')
      .select(cols)
      .eq('deal_id', dealId)
      .eq('buyer_id', userId)
      .order('created_at', { ascending: true });
  let { data, error } = await run(OFFER_SELECT_FULL);
  if (error) ({ data, error } = await run(OFFER_SELECT));
  if (error) throw error;
  return (data || []) as unknown as DealOffer[];
}

// The deal owner accepts or declines a pending offer on their own
// deal. Only 'accepted' or 'declined' may be set here — a
// withdrawal goes through withdrawOffer, by the buyer.
export async function decideOffer(
  offerId: string,
  decision: 'accepted' | 'declined'
): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('deal_offers')
    .update({ status: decision })
    .eq('id', offerId)
    .eq('status', 'pending')
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error(
      'The offer could not be decided — it may already be decided or withdrawn, it may not be your deal, or the Slice 133 migration has not been applied yet.'
    );
  }
}

// The offering buyer withdraws their own offer. Only 'withdrawn'
// may be set here. Slice 172: a countered offer withdraws through
// this same path — declining a counter IS withdrawing the offer —
// so the status filter covers 'pending' and 'countered'. The DB
// guard allows exactly those two transitions to 'withdrawn',
// by the offering buyer only.
export async function withdrawOffer(offerId: string): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('deal_offers')
    .update({ status: 'withdrawn' })
    .eq('id', offerId)
    .in('status', ['pending', 'countered'])
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error(
      'The offer could not be withdrawn — it may already be decided, or the Slice 133 migration has not been applied yet.'
    );
  }
}

// Slice 172 — the deal owner counters a pending offer on their
// own deal: a counter price (required, typed by the owner — this
// function rejects a missing or non-positive price rather than
// inventing one) plus an optional note. One write sets status +
// counter_price + counter_note together, from 'pending' only;
// the DB guard re-checks all of it (owner only, deal Active +
// published, price present). A refused save throws instead of
// looking countered — pre-migration the update names columns
// that do not exist yet and fails the same honest way.
export async function counterOffer(
  offerId: string,
  counterPrice: number | null,
  counterNote?: string | null
): Promise<void> {
  const client = requireSupabase();
  if (typeof counterPrice !== 'number' || !Number.isFinite(counterPrice) || counterPrice <= 0) {
    throw new Error('Enter a counter price above $0 — the price is never filled in for you.');
  }
  const note =
    typeof counterNote === 'string' && counterNote.trim() ? counterNote.trim() : null;
  const { data, error } = await client
    .from('deal_offers')
    .update({ status: 'countered', counter_price: counterPrice, counter_note: note })
    .eq('id', offerId)
    .eq('status', 'pending')
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error(
      'The counter could not be sent — the offer may already be decided or withdrawn, it may not be your deal, or the Slice 172 migration has not been applied yet.'
    );
  }
}

// Slice 172 — the offering buyer accepts the owner's counter.
// The write adopts the counter price as the offer price
// (offer_price = counter_price, read from the row itself —
// never re-typed), so the accepted offer carries the counter
// price into the assignment draft, which reads offer_price.
// The DB guard permits exactly this adoption and nothing else
// changing in the same write.
export async function acceptCounterOffer(offerId: string): Promise<void> {
  const client = requireSupabase();
  const runRead = (cols: string) =>
    client.from('deal_offers').select(cols).eq('id', offerId).maybeSingle();
  let { data: row, error: readErr } = await runRead(OFFER_SELECT_FULL);
  if (readErr) ({ data: row, error: readErr } = await runRead(OFFER_SELECT));
  if (readErr) throw readErr;
  const current = row as unknown as DealOffer | null;
  if (!current || current.status !== 'countered') {
    throw new Error('This offer is not waiting on a counter decision — it may already be decided or withdrawn.');
  }
  if (typeof current.counter_price !== 'number' || !(current.counter_price > 0)) {
    throw new Error(
      'This counter carries no counter price to accept — the Slice 172 migration may not be applied yet.'
    );
  }
  const { data, error } = await client
    .from('deal_offers')
    .update({ status: 'accepted', offer_price: current.counter_price })
    .eq('id', offerId)
    .eq('status', 'countered')
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error(
      'The counter could not be accepted — it may already be decided or withdrawn, or the Slice 172 migration has not been applied yet.'
    );
  }
}

// Slice 172 — the Offers Inbox loader: every offer on the
// caller's OWN published deals, newest first, with the deals'
// public labels. Fenced twice: the deals are read with
// user_id = the caller (only their own deals' ids are ever
// queried), and the deal_offers SELECT policy returns an offer
// to the deal owner only for deals that owner owns — another
// wholesaler's offers cannot come back either way.
export async function fetchOffersForMyDeals(
  userId: string
): Promise<{ offers: DealOffer[]; dealsById: Record<string, OfferDealLabel> }> {
  const client = requireSupabase();
  const { data: dealRows, error: dealErr } = await client
    .from('published_deals')
    .select(DEAL_LABEL_SELECT)
    .eq('user_id', userId);
  if (dealErr) throw dealErr;
  const dealsById: Record<string, OfferDealLabel> = {};
  for (const d of (dealRows || []) as unknown as OfferDealLabel[]) {
    if (d && d.id) dealsById[d.id] = d;
  }
  const dealIds = Object.keys(dealsById);
  if (dealIds.length === 0) return { offers: [], dealsById };
  const run = (cols: string) =>
    client
      .from('deal_offers')
      .select(cols)
      .in('deal_id', dealIds)
      .order('created_at', { ascending: false });
  let { data, error } = await run(OFFER_SELECT_FULL);
  if (error) ({ data, error } = await run(OFFER_SELECT));
  if (error) throw error;
  return { offers: (data || []) as unknown as DealOffer[], dealsById };
}

// Slice 172 — the buyer's My Offers loader: every offer the
// caller made, newest first, with the deals' public labels
// where the deal rows can still be read. The offers themselves
// come from the caller's own rows (buyer_id = the caller, and
// the participants SELECT policy keys on buyer_id with no
// published-state condition), so an outcome stays visible even
// after the owner unpublishes the deal — the label for such a
// deal simply comes back missing and the surface says so.
export async function fetchAllMyOffers(
  userId: string
): Promise<{ offers: DealOffer[]; dealsById: Record<string, OfferDealLabel> }> {
  const client = requireSupabase();
  const run = (cols: string) =>
    client
      .from('deal_offers')
      .select(cols)
      .eq('buyer_id', userId)
      .order('created_at', { ascending: false });
  let { data, error } = await run(OFFER_SELECT_FULL);
  if (error) ({ data, error } = await run(OFFER_SELECT));
  if (error) throw error;
  const offers = (data || []) as unknown as DealOffer[];
  const dealsById: Record<string, OfferDealLabel> = {};
  const dealIds = [...new Set(offers.map((o) => o.deal_id).filter(Boolean))];
  if (dealIds.length > 0) {
    const { data: dealRows } = await client
      .from('published_deals')
      .select(DEAL_LABEL_SELECT)
      .in('id', dealIds);
    for (const d of (dealRows || []) as unknown as OfferDealLabel[]) {
      if (d && d.id) dealsById[d.id] = d;
    }
  }
  return { offers, dealsById };
}

// Slice 172 — the wholesaler's waiting counts, counted from the
// SAME inbox loader the Offers Inbox renders (never a second,
// divergent count): 'pending' offers are waiting on the
// wholesaler's decision; 'countered' offers are waiting on the
// buyer. Throws on a load failure — callers show "could not be
// counted" rather than a number that was never counted.
export async function fetchMyDealOfferCounts(
  userId: string
): Promise<{ waitingOnYou: number; waitingOnBuyer: number }> {
  const { offers } = await fetchOffersForMyDeals(userId);
  return {
    waitingOnYou: offers.filter((o) => (o.status || 'pending') === 'pending').length,
    waitingOnBuyer: offers.filter((o) => o.status === 'countered').length,
  };
}

// Public-safe names for offer makers: display name + company from
// each buyer's storefront_profiles row — the same public fields
// the /buyers directory shows. The table's key is wholesaler_id
// (Slice 124 migration), not user_id. A missing profile leaves
// both fields null — never invented, and never a reason to drop a
// real offer from the list.
export async function fetchBuyerPublicNames(
  buyerIds: string[]
): Promise<Record<string, BuyerPublicName>> {
  const out: Record<string, BuyerPublicName> = {};
  const ids = [...new Set((buyerIds || []).filter(Boolean))];
  if (ids.length === 0 || !supabaseConfigured || !supabase) return out;
  try {
    const { data, error } = await supabase
      .from('storefront_profiles')
      .select('wholesaler_id, display_name, company_name')
      .in('wholesaler_id', ids);
    if (error || !data) return out;
    for (const p of data as Record<string, unknown>[]) {
      if (typeof p.wholesaler_id === 'string') {
        out[p.wholesaler_id] = {
          display_name: typeof p.display_name === 'string' ? p.display_name : null,
          company_name: typeof p.company_name === 'string' ? p.company_name : null,
        };
      }
    }
  } catch {
    // Names stay blank; the offers themselves still stand.
  }
  return out;
}

// LocalStorage key carrying an accepted offer from the deal detail
// page (/deals/[id]) to the dashboard contracts view. The payload
// is a ContractPrefill plus the deal + offer ids, so the dashboard
// can check the signed-in user still owns that deal before it
// opens the generator. The key is consumed (removed) on read.
export const CONTRACT_PREFILL_HANDOFF_KEY = 'ws_contract_prefill';
