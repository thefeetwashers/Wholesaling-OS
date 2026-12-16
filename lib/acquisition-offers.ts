import { supabase, supabaseConfigured } from './supabase';

// Slice 149 — Acquisition offers: offers a wholesaler makes TO
// sellers on distressed properties (foreclosure, pre-foreclosure,
// realtor pocket listings, manual finds). This is the opposite
// direction from deal_offers (Slice 133), which are offers BY
// buyers ON a published deal — a separate table on purpose.
//
// REAL ONLY rules that govern everything in this file:
//   * Every money field is number-or-null, typed by the
//     wholesaler. Nothing is defaulted, pre-filled, or suggested
//     — the target assignment fee included: it is the
//     wholesaler's own target, never a platform number and never
//     a promise.
//   * Rows are owner-only (RLS: owner_id = auth.uid()); lead
//     names and realtor contacts typed here are the owner's
//     private working notes and are never published from here.
//   * Nothing in this file sends anything. Sending a property to
//     matching buyers happens only through the published-deal
//     match-alert flow (lib/match-alerts.ts), user-tapped, for a
//     deal the wholesaler actually published.

export type AcquisitionSource = 'foreclosure' | 'pre_foreclosure' | 'realtor' | 'manual' | 'listing';

export const ACQUISITION_SOURCES: AcquisitionSource[] = [
  'foreclosure',
  'pre_foreclosure',
  'realtor',
  'manual',
  'listing',
];

export const ACQUISITION_SOURCE_LABELS: Record<AcquisitionSource, string> = {
  foreclosure: 'Foreclosure',
  pre_foreclosure: 'Pre-foreclosure',
  realtor: 'Realtor / pocket listing',
  manual: 'My own find',
  listing: 'Listing I found',
};

export type AcquisitionStatus =
  | 'draft'
  | 'sent'
  | 'accepted'
  | 'rejected'
  | 'countered'
  | 'under_contract'
  | 'assigned'
  | 'closed'
  | 'dead';

export const ACQUISITION_STATUSES: AcquisitionStatus[] = [
  'draft',
  'sent',
  'accepted',
  'rejected',
  'countered',
  'under_contract',
  'assigned',
  'closed',
  'dead',
];

export const ACQUISITION_STATUS_LABELS: Record<AcquisitionStatus, string> = {
  draft: 'Draft',
  sent: 'Sent',
  accepted: 'Accepted',
  rejected: 'Rejected',
  countered: 'Countered',
  under_contract: 'Under contract',
  assigned: 'Assigned',
  closed: 'Closed',
  dead: 'Dead',
};

export interface AcquisitionOffer {
  id?: string;
  owner_id?: string;
  property_address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  county?: string | null;
  source?: AcquisitionSource;
  lead_name?: string | null;
  realtor_name?: string | null;
  realtor_email?: string | null;
  realtor_phone?: string | null;
  offer_amount?: number | null;
  arv_low?: number | null;
  arv_high?: number | null;
  repairs_estimate?: number | null;
  target_assignment_fee?: number | null;
  status?: AcquisitionStatus;
  published_deal_id?: string | null;
  // Slice 150 — the link to the listing the wholesaler found on
  // a listing site and saved by hand (source 'listing'). Never
  // imported or scraped; the wholesaler pasted it themselves.
  listing_url?: string | null;
  notes?: string | null;
  // Slice 155 — the closing tracker: the deal-to-close facts
  // the wholesaler records once an offer is under contract.
  // Title company is the NAME as typed/selected (no FK — the
  // tracker is not a second title system); earnest money and
  // the payout are the wholesaler's own record of money the
  // platform never holds, moves, or verifies. Dates ride as
  // 'YYYY-MM-DD' strings or null. All nullable, no defaults.
  title_company_name?: string | null;
  emd_amount?: number | null;
  emd_held_by?: string | null;
  closing_date?: string | null;
  payout_amount?: number | null;
  payout_date?: string | null;
  closing_notes?: string | null;
  created_at?: string;
  updated_at?: string;
}

// What the add form submits. Money arrives already converted to
// number-or-null by the caller (blank input = null, never 0).
// Slice 150: callers may pass the listing link as listingUrl
// (camelCase) instead of the column-named listing_url; create
// accepts either and stores listing_url.
export type AcquisitionOfferInput = Omit<
  AcquisitionOffer,
  'id' | 'owner_id' | 'status' | 'published_deal_id' | 'created_at' | 'updated_at'
> & { listingUrl?: string | null };

const OFFER_SELECT =
  'id, owner_id, property_address, city, state, zip, county, source, lead_name, realtor_name, realtor_email, realtor_phone, offer_amount, arv_low, arv_high, repairs_estimate, target_assignment_fee, status, published_deal_id, listing_url, notes, title_company_name, emd_amount, emd_held_by, closing_date, payout_amount, payout_date, closing_notes, created_at, updated_at';

function requireSupabase() {
  if (!supabaseConfigured || !supabase) {
    throw new Error(
      'Supabase is not configured on this deployment, so nothing was saved. Set NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY and run the Slice 149 migration, then try again. No offer was faked.'
    );
  }
  return supabase;
}

const cleanText = (v: string | null | undefined): string | null => {
  const t = (v || '').trim();
  return t === '' ? null : t;
};

const cleanMoney = (v: number | null | undefined): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;

// Date columns ride as 'YYYY-MM-DD' strings (what a date
// input produces and what PostgREST returns for a date
// column). Blank becomes null; anything not in that shape
// becomes null too — a malformed date is never stored.
const cleanDate = (v: string | null | undefined): string | null => {
  const t = (v || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null;
};

const cleanSource = (v: string | null | undefined): AcquisitionSource =>
  v === 'foreclosure' || v === 'pre_foreclosure' || v === 'realtor' || v === 'manual' || v === 'listing'
    ? v
    : 'manual';

export async function createAcquisitionOffer(
  userId: string,
  input: AcquisitionOfferInput
): Promise<AcquisitionOffer> {
  const client = requireSupabase();
  if (!cleanText(input.property_address) && !cleanText(input.city) && !cleanText(input.zip)) {
    throw new Error('Add the property address, or at least the city or ZIP — an offer needs to say which property it is for.');
  }
  const { data, error } = await client
    .from('acquisition_offers')
    .insert({
      owner_id: userId,
      property_address: cleanText(input.property_address),
      city: cleanText(input.city),
      state: cleanText(input.state)?.toUpperCase() ?? null,
      zip: cleanText(input.zip),
      county: cleanText(input.county),
      source: cleanSource(input.source),
      lead_name: cleanText(input.lead_name),
      realtor_name: cleanText(input.realtor_name),
      realtor_email: cleanText(input.realtor_email),
      realtor_phone: cleanText(input.realtor_phone),
      offer_amount: cleanMoney(input.offer_amount),
      arv_low: cleanMoney(input.arv_low),
      arv_high: cleanMoney(input.arv_high),
      repairs_estimate: cleanMoney(input.repairs_estimate),
      target_assignment_fee: cleanMoney(input.target_assignment_fee),
      status: 'draft',
      listing_url: cleanText(input.listing_url ?? input.listingUrl),
      notes: cleanText(input.notes),
      title_company_name: cleanText(input.title_company_name),
      emd_amount: cleanMoney(input.emd_amount),
      emd_held_by: cleanText(input.emd_held_by),
      closing_date: cleanDate(input.closing_date),
      payout_amount: cleanMoney(input.payout_amount),
      payout_date: cleanDate(input.payout_date),
      closing_notes: cleanText(input.closing_notes),
    })
    .select(OFFER_SELECT)
    .single();
  if (error) throw error;
  return data as AcquisitionOffer;
}

export async function loadMyAcquisitionOffers(userId: string): Promise<AcquisitionOffer[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('acquisition_offers')
    .select(OFFER_SELECT)
    .eq('owner_id', userId)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data || []) as AcquisitionOffer[];
}

// Patch any editable field. Money in the patch is number-or-null
// (null clears the value back to "not typed"); text is trimmed,
// blank becomes null. owner_id / id / timestamps are never
// patchable from here.
export async function updateAcquisitionOffer(
  userId: string,
  offerId: string,
  patch: Partial<AcquisitionOfferInput>
): Promise<AcquisitionOffer> {
  const client = requireSupabase();
  const clean: Record<string, unknown> = {};
  if (patch.property_address !== undefined) clean.property_address = cleanText(patch.property_address);
  if (patch.city !== undefined) clean.city = cleanText(patch.city);
  if (patch.state !== undefined) clean.state = cleanText(patch.state)?.toUpperCase() ?? null;
  if (patch.zip !== undefined) clean.zip = cleanText(patch.zip);
  if (patch.county !== undefined) clean.county = cleanText(patch.county);
  if (patch.source !== undefined) clean.source = cleanSource(patch.source);
  if (patch.lead_name !== undefined) clean.lead_name = cleanText(patch.lead_name);
  if (patch.realtor_name !== undefined) clean.realtor_name = cleanText(patch.realtor_name);
  if (patch.realtor_email !== undefined) clean.realtor_email = cleanText(patch.realtor_email);
  if (patch.realtor_phone !== undefined) clean.realtor_phone = cleanText(patch.realtor_phone);
  if (patch.offer_amount !== undefined) clean.offer_amount = cleanMoney(patch.offer_amount);
  if (patch.arv_low !== undefined) clean.arv_low = cleanMoney(patch.arv_low);
  if (patch.arv_high !== undefined) clean.arv_high = cleanMoney(patch.arv_high);
  if (patch.repairs_estimate !== undefined) clean.repairs_estimate = cleanMoney(patch.repairs_estimate);
  if (patch.target_assignment_fee !== undefined) clean.target_assignment_fee = cleanMoney(patch.target_assignment_fee);
  if (patch.listing_url !== undefined || patch.listingUrl !== undefined) {
    clean.listing_url = cleanText(patch.listing_url ?? patch.listingUrl);
  }
  if (patch.notes !== undefined) clean.notes = cleanText(patch.notes);
  if (patch.title_company_name !== undefined) clean.title_company_name = cleanText(patch.title_company_name);
  if (patch.emd_amount !== undefined) clean.emd_amount = cleanMoney(patch.emd_amount);
  if (patch.emd_held_by !== undefined) clean.emd_held_by = cleanText(patch.emd_held_by);
  if (patch.closing_date !== undefined) clean.closing_date = cleanDate(patch.closing_date);
  if (patch.payout_amount !== undefined) clean.payout_amount = cleanMoney(patch.payout_amount);
  if (patch.payout_date !== undefined) clean.payout_date = cleanDate(patch.payout_date);
  if (patch.closing_notes !== undefined) clean.closing_notes = cleanText(patch.closing_notes);
  const { data, error } = await client
    .from('acquisition_offers')
    .update(clean)
    .eq('id', offerId)
    .eq('owner_id', userId)
    .select(OFFER_SELECT)
    .single();
  if (error) throw error;
  return data as AcquisitionOffer;
}

// Status moves only when the wholesaler changes it by hand —
// nothing in the app sets a status automatically.
export async function setAcquisitionOfferStatus(
  userId: string,
  offerId: string,
  status: AcquisitionStatus
): Promise<AcquisitionOffer> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('acquisition_offers')
    .update({ status })
    .eq('id', offerId)
    .eq('owner_id', userId)
    .select(OFFER_SELECT)
    .single();
  if (error) throw error;
  return data as AcquisitionOffer;
}

// Link (or unlink, with null) the published deal this offer
// became. Only the wholesaler's own published deals can be
// linked — the Find Buyers panel only offers their own, and the
// dispatcher re-verifies ownership before anything sends.
export async function linkAcquisitionOfferDeal(
  userId: string,
  offerId: string,
  publishedDealId: string | null
): Promise<AcquisitionOffer> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('acquisition_offers')
    .update({ published_deal_id: publishedDealId })
    .eq('id', offerId)
    .eq('owner_id', userId)
    .select(OFFER_SELECT)
    .single();
  if (error) throw error;
  return data as AcquisitionOffer;
}

export async function deleteAcquisitionOffer(userId: string, offerId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('acquisition_offers')
    .delete()
    .eq('id', offerId)
    .eq('owner_id', userId);
  if (error) throw error;
}
