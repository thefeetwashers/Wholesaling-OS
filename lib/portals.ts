import { supabase, supabaseConfigured } from './supabase';
import { saveLead } from './leads';
import { logOperatorAction } from './operator-audit';

// Slice 9 — Full Portals foundation (schema v3). Roles live on profiles.role.
// Every query here is scoped by Supabase RLS; nothing is faked client-side.

export type PortalRole = 'wholesaler' | 'buyer' | 'seller' | 'title' | 'referrer' | 'lender';
export const PORTAL_ROLES: PortalRole[] = ['wholesaler', 'buyer', 'seller', 'title', 'referrer', 'lender'];
export const ROLE_LABELS: Record<PortalRole, string> = {
  wholesaler: 'Wholesaler',
  buyer: 'Cash Buyer',
  seller: 'Property owner',
  title: 'Title Company',
  referrer: 'Referrer',
  lender: 'Capital & Lending Partner',
};

export interface MyProfile {
  id: string;
  email: string;
  role: PortalRole;
}

export async function loadMyProfile(userId: string): Promise<MyProfile | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, role')
    .eq('id', userId)
    .single();
  if (error || !data) return null;
  return data as MyProfile;
}

export async function setMyRole(userId: string, role: PortalRole): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  const { error } = await supabase.from('profiles').update({ role }).eq('id', userId);
  if (error) throw error;
}

// Slice 136 — buy-box merge: the legacy public.buy_boxes table
// is retired from the app. Its BuyBox interface and functions
// (loadMyBuyBoxes, saveBuyBox, deleteBuyBox, confirmBuyBox,
// listingMatchesBox, loadAllBuyBoxes) lived here and are deleted;
// the live shape is lib/buy-box.ts on
// public.wholesaler_buy_boxes (one row per wholesaler,
// UNIQUE(user_id)). The table itself is NOT dropped — that needs
// a migration decision, so it stays in the database, unread.

export interface FeedDeal {
  contract_price?: number | null;
  assignment_fee?: number | null;
  status?: string;
  documents?: { property_address?: string; city?: string; state?: string } | null;
}

export interface FeedListing {
  id: string;
  owner_id: string;
  total_marketplace_cost: number;
  listing_status: string;
  created_at: string;
  deals: FeedDeal | null;
}

export async function loadFeed(): Promise<FeedListing[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('marketplace_listings')
    .select(
      'id, owner_id, total_marketplace_cost, listing_status, created_at, deals:deal_id ( contract_price, assignment_fee, status, documents )'
    )
    .eq('visibility', 'public')
    .eq('listing_status', 'active')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data || []) as unknown as FeedListing[];
}

export interface DashboardData {
  leadsTotal: number;
  leadsByStatus: Record<string, number>;
  followUpsDue: number;
  dealsCount: number;
  feesInPipeline: number;
  myActiveListings: number;
  offersReceived: number;
}

export async function loadDashboard(userId: string): Promise<DashboardData | null> {
  if (!supabaseConfigured || !supabase) return null;
  const today = new Date().toISOString().slice(0, 10);
  const [leadsRes, dealsRes, listingsRes, offersRes] = await Promise.all([
    supabase.from('leads').select('status, follow_up_date').eq('owner_id', userId).limit(1000),
    supabase.from('deals').select('assignment_fee, status').eq('owner_id', userId).limit(1000),
    supabase
      .from('marketplace_listings')
      .select('id', { count: 'exact', head: true })
      .eq('owner_id', userId)
      .eq('listing_status', 'active'),
    supabase
      .from('offers')
      .select('id', { count: 'exact', head: true })
      .eq('wholesaler_user', userId)
      .eq('status', 'sent'),
  ]);
  if (leadsRes.error) throw leadsRes.error;
  if (dealsRes.error) throw dealsRes.error;
  // Slice 145 (audit A19) — the listings/offers errors were never
  // checked, so a failed count query silently rendered as 0. Throw
  // like loadKpis does: an unknown count is never a zero.
  if (listingsRes.error) throw listingsRes.error;
  if (offersRes.error) throw offersRes.error;
  const leads = (leadsRes.data || []) as { status: string; follow_up_date?: string }[];
  const byStatus: Record<string, number> = {};
  let followUpsDue = 0;
  for (const l of leads) {
    byStatus[l.status] = (byStatus[l.status] || 0) + 1;
    if (l.follow_up_date && l.follow_up_date <= today && l.status !== 'closed' && l.status !== 'dead') {
      followUpsDue += 1;
    }
  }
  const deals = (dealsRes.data || []) as { assignment_fee?: number; status: string }[];
  const feesInPipeline = deals
    .filter((d) => d.status !== 'closed')
    .reduce((sum, d) => sum + Number(d.assignment_fee || 0), 0);
  return {
    leadsTotal: leads.length,
    leadsByStatus: byStatus,
    followUpsDue,
    dealsCount: deals.length,
    feesInPipeline,
    myActiveListings: listingsRes.count ?? 0,
    offersReceived: offersRes.count ?? 0,
  };
}

export interface SignatureEntry {
  party: string;
  name: string;
  document: string;
  signed_at: string;
}

export interface DealDocuments {
  property_address?: string;
  ab_status?: string;
  bc_status?: string;
  jv_status?: string;
  buyer_user?: string;
  accepted_offer_amount?: number;
  signatures?: SignatureEntry[];
  [key: string]: unknown;
}

export interface LinkedDeal {
  id: string;
  contract_price?: number | null;
  assignment_fee?: number | null;
  status: string;
  documents?: DealDocuments | null;
}

export async function loadSellerDeals(userId: string): Promise<LinkedDeal[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('deals')
    .select('id, contract_price, assignment_fee, status, documents')
    .eq('seller_user', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as unknown as LinkedDeal[];
}

export interface TitleLink {
  companies: { id: string; name: string }[];
  files: { id: string; file_status: string; emd_status: string; created_at: string; target_closing_date?: string | null; emd_amount_required?: number | null }[];
}

export async function loadTitleLink(userId: string): Promise<TitleLink> {
  if (!supabaseConfigured || !supabase) return { companies: [], files: [] };
  const { data: companies, error } = await supabase
    .from('title_companies')
    .select('id, name')
    .eq('portal_user', userId);
  if (error) throw error;
  const list = (companies || []) as { id: string; name: string }[];
  if (!list.length) return { companies: [], files: [] };
  const { data: files } = await supabase
    .from('escrow_files')
    .select('id, file_status, emd_status, created_at, target_closing_date, emd_amount_required')
    .in(
      'title_company_id',
      list.map((c) => c.id)
    )
    .order('created_at', { ascending: false });
  return { companies: list, files: (files || []) as TitleLink['files'] };
}

// ---- Slice 10: offers ----

export type OfferStatus = 'sent' | 'countered' | 'accepted' | 'declined' | 'withdrawn';

export interface OfferRow {
  id: string;
  listing_id: string;
  buyer_user: string;
  wholesaler_user: string;
  amount: number;
  message?: string | null;
  status: OfferStatus;
  counter_amount?: number | null;
  created_at: string;
  listing?: {
    deal_id?: string;
    total_marketplace_cost?: number;
    deals?: { documents?: { property_address?: string } | null; contract_price?: number | null } | null;
  } | null;
}

const OFFER_SELECT =
  'id, listing_id, buyer_user, wholesaler_user, amount, message, status, counter_amount, created_at';

// The nested PostgREST embed (offers -> listings -> deals) silently
// returned no listing in production (E2E, Oct 29), which broke both the
// address display and acceptOffer's deal write. Offers are therefore
// stitched from flat queries, which RLS handles predictably.
async function stitchOfferAddresses(rows: OfferRow[]): Promise<OfferRow[]> {
  if (!supabase || rows.length === 0) return rows;
  const listingIds = Array.from(new Set(rows.map((r) => r.listing_id)));
  const { data: listings } = await supabase
    .from('marketplace_listings')
    .select('id, deal_id, total_marketplace_cost')
    .in('id', listingIds);
  const dealIds = Array.from(
    new Set(((listings || []) as { deal_id?: string }[]).map((l) => l.deal_id).filter(Boolean) as string[])
  );
  const { data: deals } = dealIds.length
    ? await supabase.from('deals').select('id, documents, contract_price').in('id', dealIds)
    : { data: [] as { id: string; documents?: unknown; contract_price?: number | null }[] };
  const dealById = new Map(((deals || []) as { id: string; documents?: unknown; contract_price?: number | null }[]).map((d) => [d.id, d]));
  const listingById = new Map(((listings || []) as { id: string; deal_id?: string; total_marketplace_cost?: number }[]).map((l) => [l.id, l]));
  for (const r of rows) {
    const l = listingById.get(r.listing_id);
    if (!l) continue;
    const d = l.deal_id ? dealById.get(l.deal_id) : undefined;
    r.listing = {
      deal_id: l.deal_id,
      total_marketplace_cost: l.total_marketplace_cost,
      deals: d
        ? { documents: d.documents as { property_address?: string } | null, contract_price: d.contract_price }
        : null,
    };
  }
  return rows;
}

export async function createOffer(
  buyerId: string,
  listing: FeedListing,
  amount: number,
  message: string
): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  const { error } = await supabase.from('offers').insert({
    listing_id: listing.id,
    buyer_user: buyerId,
    wholesaler_user: listing.owner_id,
    amount,
    message: message || null,
    status: 'sent',
  });
  if (error) throw error;
}

export async function loadBuyerOffers(buyerId: string): Promise<OfferRow[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('offers')
    .select(OFFER_SELECT)
    .eq('buyer_user', buyerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return stitchOfferAddresses((data || []) as unknown as OfferRow[]);
}

export async function loadIncomingOffers(wholesalerId: string): Promise<OfferRow[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('offers')
    .select(OFFER_SELECT)
    .eq('wholesaler_user', wholesalerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return stitchOfferAddresses((data || []) as unknown as OfferRow[]);
}

export async function setOfferStatus(
  offerId: string,
  status: OfferStatus,
  counterAmount?: number | null
): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  const patch: Record<string, unknown> = { status };
  if (counterAmount !== undefined) patch.counter_amount = counterAmount;
  const { error } = await supabase.from('offers').update(patch).eq('id', offerId);
  if (error) throw error;
}

// Accepting an offer also writes the outcome into the underlying deal's
// documents (B–C status + accepted amount), so the Contracts section shows
// it. The wholesaler owns that deal, so RLS allows the update.
export async function acceptOffer(offer: OfferRow): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  // Slice 17: resolve the deal with flat queries and THROW on any
  // failure. The Slice 10 version read deal_id from a nested embed
  // that silently returned nothing, so the deal write was skipped
  // while the UI reported success (E2E, Oct 29 — offer showed
  // 'accepted' but the deal was never stamped). The deal is stamped
  // first; the offer status flips last, so a failure stays retryable.
  const { data: listing, error: lErr } = await supabase
    .from('marketplace_listings')
    .select('deal_id')
    .eq('id', offer.listing_id)
    .single();
  if (lErr || !listing?.deal_id) throw new Error('Accept failed: could not resolve the deal for this offer. The offer was not accepted.');
  const dealId = listing.deal_id as string;
  const { data: deal, error: dErr } = await supabase
    .from('deals')
    .select('documents')
    .eq('id', dealId)
    .single();
  if (dErr || !deal) throw new Error('Accept failed: could not load the deal for this offer. The offer was not accepted.');
  const docs = (deal.documents || {}) as Record<string, unknown>;
  const { error: uErr } = await supabase
    .from('deals')
    .update({
      documents: {
        ...docs,
        bc_status: 'offer_accepted',
        accepted_offer_amount: offer.amount,
        accepted_offer_id: offer.id,
        buyer_user: offer.buyer_user,
      },
    })
    .eq('id', dealId);
  if (uErr) throw uErr;
  await setOfferStatus(offer.id, 'accepted');
}

// ---- Slice 11: claiming + in-portal signing ----

// Claim-by-ID: the wholesaler reads the deal/company ID from their own
// lists and gives it to the other party, who claims it here. RLS (v3.3)
// only allows claiming rows that are still unlinked.
export async function claimDeal(dealId: string, userId: string): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  // Slice 16: claim via the claim_deal security-definer RPC (schema v3.5).
  // Claiming goes through this RPC only — the direct-update RLS
  // policy was removed in Slice 145 (audit A4); the RPC claims only
  // an unlinked deal, only to the caller, and returns whether the
  // claim actually landed. The deal ID is the credential: the
  // wholesaler shares it with the seller, who pastes it here.
  void userId;
  const { data, error } = await supabase.rpc('claim_deal', { p_deal_id: dealId.trim() });
  if (error) throw error;
  if (data !== true) {
    throw new Error('No unlinked deal found with that ID. Check the ID with your wholesaler.');
  }
}

export async function claimTitleCompany(companyId: string, userId: string): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  const { data, error } = await supabase
    .from('title_companies')
    .update({ portal_user: userId })
    .eq('id', companyId.trim())
    .is('portal_user', null)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('No unlinked title company found with that ID.');
  }
}

// Typed-name signature with a timestamp audit trail in documents.signatures.
// The contract status vocabulary ('Signed') matches lib/contracts.ts.
export async function signDealDocument(
  dealId: string,
  currentDocs: DealDocuments | null | undefined,
  which: 'ab' | 'bc',
  signerName: string,
  party: string
): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  const docs: DealDocuments = { ...(currentDocs || {}) };
  const entry: SignatureEntry = {
    party,
    name: signerName,
    document: which === 'ab' ? 'A-B purchase agreement' : 'B-C assignment',
    signed_at: new Date().toISOString(),
  };
  docs.signatures = [...(docs.signatures || []), entry];
  if (which === 'ab') docs.ab_status = 'Signed';
  else docs.bc_status = 'Signed';
  const { error } = await supabase.from('deals').update({ documents: docs }).eq('id', dealId);
  if (error) throw error;
}

// Deals where this buyer had an offer accepted (Slice 10 accept flow stamps
// documents.buyer_user). The B-C assignment can only be signed after the
// seller's A-B is 'Signed' — the gate lib/contracts.ts enforces wholesaler-side.
export async function loadBuyerDeals(userId: string): Promise<LinkedDeal[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('deals')
    .select('id, contract_price, assignment_fee, status, documents')
    .filter('documents->>buyer_user', 'eq', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as unknown as LinkedDeal[];
}

export interface MilestoneRow {
  milestone_name: string;
  logged_at: string;
}

export async function loadFileMilestones(fileId: string): Promise<MilestoneRow[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('escrow_milestones')
    .select('milestone_name, logged_at')
    .eq('file_id', fileId)
    .order('logged_at', { ascending: true });
  if (error) throw error;
  return (data || []) as MilestoneRow[];
}

// Slice 177 — the claimed title company's milestone write-back
// (P-TIT-1). The write runs through the SECURITY DEFINER RPC
// add_my_title_milestone (migration 20261216240000, flagged in
// its header as written-not-applied until the founder runs it):
// the RPC fences on the file's title_company_id being a company
// the CALLER has claimed (portal_user = auth.uid()), accepts
// only the milestone names the closing checklist reads, and
// stamps the row with the file's owner_id plus a server-side
// attribution naming the company. Until the migration lands
// the RPC does not exist and this throws — the portal shows
// the honest not-set-up message, and no milestone is faked.
export async function addTitleMilestone(
  fileId: string,
  milestoneName: string,
  notes?: string | null,
): Promise<void> {
  if (!supabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured on this deployment, so nothing was recorded.');
  }
  const { error } = await supabase.rpc('add_my_title_milestone', {
    p_file_id: fileId,
    p_milestone_name: milestoneName,
    p_notes: notes?.trim() ? notes.trim() : null,
  });
  if (error) throw error;
}

// ---- Slice 15: listing activation (found missing by the Oct 29 E2E test) ----
// Escrow creates listings as visibility 'public' + status 'draft', and
// nothing could activate them — so the buyer feed and public page could
// never show a listing. The wholesaler activates/pauses their own
// listings here (owners-manage RLS covers the update).

export interface MyListing {
  id: string;
  deal_id: string;
  listing_status: string;
  visibility: string;
  total_marketplace_cost: number;
  deals?: { documents?: { property_address?: string } | null } | null;
}

export async function loadMyListings(userId: string): Promise<MyListing[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('marketplace_listings')
    .select('id, deal_id, listing_status, visibility, total_marketplace_cost, deals:deal_id ( documents )')
    .eq('owner_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as unknown as MyListing[];
}

export async function setListingStatus(listingId: string, status: 'active' | 'draft'): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  const { error } = await supabase
    .from('marketplace_listings')
    .update({ listing_status: status })
    .eq('id', listingId);
  if (error) throw error;
}


// ---------- Public seller pages (schema v3.7, Slice 20) ----------
// Each wholesaler can publish a "sell your house" page at /sell/<slug>
// under their own company name. Settings live on their own profiles row
// (updated through the existing own-profile policy). The public side
// reads and submits ONLY through security-definer functions — profiles
// are never exposed to anonymous visitors.
export interface SellerPageSettings {
  company: string;
  public_slug: string;
  seller_page_enabled: boolean;
  seller_page_headline: string;
  seller_page_about: string;
}

export async function loadSellerPageSettings(userId: string): Promise<SellerPageSettings | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('company, public_slug, seller_page_enabled, seller_page_headline, seller_page_about')
    .eq('id', userId)
    .single();
  if (error || !data) return null;
  const d = data as Record<string, unknown>;
  return {
    company: (d.company as string) || '',
    public_slug: (d.public_slug as string) || '',
    seller_page_enabled: !!d.seller_page_enabled,
    seller_page_headline: (d.seller_page_headline as string) || '',
    seller_page_about: (d.seller_page_about as string) || '',
  };
}

export async function saveSellerPageSettings(userId: string, s: SellerPageSettings): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  const slug = s.public_slug.trim().toLowerCase();
  // Slice 145 (audit minor, slug uniqueness) — refuse a slug another
  // profile already holds. The check runs through the SECURITY
  // DEFINER check_slug_available() RPC (migration 20261129110700):
  // owner-only RLS cannot see other users' rows, so app code alone
  // cannot test it. Pre-migration the function does not exist yet —
  // only that error is swallowed (the save proceeds unchecked, as
  // before); any other failure throws.
  if (slug) {
    const { data: available, error: slugErr } = await supabase.rpc('check_slug_available', { p_slug: slug });
    if (slugErr) {
      const msg = (slugErr as { message?: string }).message || '';
      if (!/function .* does not exist|42883/i.test(msg)) throw slugErr;
    } else if (available === false) {
      throw new Error('That page address is already taken by another wholesaler. Pick a different one.');
    }
  }
  const { error } = await supabase
    .from('profiles')
    .update({
      company: s.company.trim() || null,
      public_slug: slug || null,
      seller_page_enabled: s.seller_page_enabled && !!slug,
      seller_page_headline: s.seller_page_headline.trim() || null,
      seller_page_about: s.seller_page_about.trim() || null,
    })
    .eq('id', userId);
  if (error) throw error;
  // Slice 124 — keep the storefront profile's slug in sync: the
  // public page finds the profile by slug, so a slug change here
  // must follow or the header/trust blocks would fall back to
  // defaults. Best-effort and silent — the row may not exist yet
  // and the table may not exist yet (pre-migration); the old
  // settings must still save either way.
  try {
    await supabase.from('storefront_profiles').update({ public_slug: slug }).eq('wholesaler_id', userId);
  } catch { /* storefront row absent or table not yet migrated */ }
}

export interface PublicSellerPage {
  company: string;
  headline?: string | null;
  about?: string | null;
}

export async function loadPublicSellerPage(slug: string): Promise<PublicSellerPage | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data, error } = await supabase.rpc('get_seller_page', { p_slug: slug });
  if (error || !data || (data as unknown[]).length === 0) return null;
  return (data as PublicSellerPage[])[0];
}

export interface SellerLeadForm {
  owner_name: string;
  property_address: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  email: string;
  notes: string;
  website: string; // honeypot — real sellers leave this empty
}

export async function submitSellerLead(slug: string, f: SellerLeadForm): Promise<boolean> {
  if (!supabaseConfigured || !supabase) return false;
  const { data, error } = await supabase.rpc('submit_seller_lead', {
    p_slug: slug,
    p_owner_name: f.owner_name,
    p_property_address: f.property_address,
    p_city: f.city,
    p_state: f.state,
    p_zip: f.zip,
    p_phone: f.phone,
    p_email: f.email,
    p_notes: f.notes,
    p_website: f.website,
  });
  if (error) return false;
  return !!data;
}

// Slice 84 — same submission, but returns the created lead's id
// (schema v5.2 made submit_seller_lead return the id) so the
// seller page can offer the optional photo step for that exact
// lead. Returns null on any failure, exactly like the boolean
// version's false.
export async function submitSellerLeadWithId(slug: string, f: SellerLeadForm): Promise<string | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data, error } = await supabase.rpc('submit_seller_lead', {
    p_slug: slug,
    p_owner_name: f.owner_name,
    p_property_address: f.property_address,
    p_city: f.city,
    p_state: f.state,
    p_zip: f.zip,
    p_phone: f.phone,
    p_email: f.email,
    p_notes: f.notes,
    p_website: f.website,
  });
  if (error || !data) return null;
  return String(data);
}


// ---------- Verified-buyer trust layer (schema v3.8, Slice 21) ----------
// The record is counted by the database from real events only:
// accepted offers (documents.buyer_user), B-C signings (bc_status), and
// escrow outcomes the wholesaler marked. Proof of funds is the buyer's
// own attestation and is labeled self-reported wherever it is shown.
export interface BuyerRecord {
  accepted_deals: number;
  bc_signed: number;
  closed_deals: number;
  fell_through: number;
  pof_status: string;
  pof_note?: string | null;
}

export async function loadBuyerRecord(buyerUser: string): Promise<BuyerRecord | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data, error } = await supabase.rpc('buyer_record', { p_buyer: buyerUser });
  // Slice 136 — an RPC error throws instead of returning null: null
  // means "no record row for this buyer" only. Callers that used to
  // treat a failed RPC as a zero record rendered phantom zeros.
  if (error) throw error;
  if (!data || (data as unknown[]).length === 0) return null;
  return (data as BuyerRecord[])[0];
}

export async function loadMyProofOfFunds(userId: string): Promise<{ status: string; note: string }> {
  if (!supabaseConfigured || !supabase) return { status: 'none', note: '' };
  const { data, error } = await supabase
    .from('profiles')
    .select('pof_status, pof_note')
    .eq('id', userId)
    .single();
  if (error || !data) return { status: 'none', note: '' };
  const d = data as Record<string, unknown>;
  return { status: (d.pof_status as string) || 'none', note: (d.pof_note as string) || '' };
}

export async function setMyProofOfFunds(userId: string, status: 'none' | 'self_reported', note: string): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  const { error } = await supabase
    .from('profiles')
    .update({ pof_status: status, pof_note: note.trim() || null })
    .eq('id', userId);
  if (error) throw error;
}

// Slice 64 — Seller-referral lane (schema v4.7). A referrer reports a seller TO
// the platform owner and sees only their own submissions and a status
// word. The $1,000 is earned when the referred deal closes and funds;
// the owner records the payment on the Payouts & W-9 desk
// (lib/payouts.ts, Slice 167; referrals attached in Slice 175) and
// the referrer sees it there — "earned" is displayed only from a
// recorded payment row, never from the status word alone.
// This is the SELLER referral — not the subscriber referral
// ("give a month, get a month", lib/referral.ts), which credits a
// month of subscription when a referred wholesaler starts paying.
//
// Slice 175 — closing the loop (audit REF-1..REF-4):
//   * REF-3: the referrer's own shareable link, /refer/<slug>,
//     where the slug is the SAME profiles.public_slug the invite
//     machinery already uses (no second code). A seller who opens
//     it self-submits through the submit_referral_link RPC and
//     the referral lands credited to that profile.
//   * REF-1: convertReferralToLead — the operator turns a
//     referral into a real public.leads row (her own lead,
//     referral attribution carried) and the referral row is
//     marked with converted_lead_id, once. After conversion the
//     referrer-facing status is READ THROUGH from the lead via
//     my_converted_referral_statuses() — no second hand-kept
//     status anywhere.
//   * REF-2: payments ride payout_records.referral_id (see
//     lib/payouts.ts recordReferralPayout).
// converted_lead_id exists only after migration
// 20261216220000 is applied; the loaders below retry without it
// (the Slice 133/142 defensive-read pattern) so every surface
// keeps working pre-migration and simply shows no conversion
// state yet.

export type ReferralStatus = 'received' | 'working' | 'closed' | 'dead';

export interface Referral {
  id?: string;
  referrer_id?: string;
  referrer_email: string;
  seller_name: string;
  property_address: string;
  city: string;
  state: string;
  zip: string;
  seller_phone: string;
  seller_email: string;
  relationship: string;
  notes: string;
  status: ReferralStatus;
  created_at?: string;
  // Slice 175 — the lead this referral was converted into, once.
  // Absent/null until the operator converts it (and always absent
  // on a pre-migration database, where the column does not exist).
  converted_lead_id?: string | null;
}

const REFERRAL_COLS_BASE =
  'id, referrer_id, referrer_email, seller_name, property_address, city, state, zip, seller_phone, seller_email, relationship, notes, status, created_at';
const REFERRAL_COLS = `${REFERRAL_COLS_BASE}, converted_lead_id`;

function isMissingColumn(error: unknown, column: string): boolean {
  const msg = (error as { message?: string } | null)?.message || '';
  return msg.includes(column) || /42703|does not exist/i.test(msg);
}

export async function submitReferral(userId: string, email: string, form: Omit<Referral, 'status' | 'converted_lead_id'>): Promise<boolean> {
  if (!supabaseConfigured || !supabase) return false;
  const { error } = await supabase.from('referrals').insert({ ...form, referrer_id: userId, referrer_email: email, status: 'received' });
  return !error;
}

export async function loadMyReferrals(userId: string): Promise<Referral[]> {
  if (!supabaseConfigured || !supabase) return [];
  const first = await supabase.from('referrals').select(REFERRAL_COLS).eq('referrer_id', userId).order('created_at', { ascending: false });
  if (!first.error) return (first.data || []) as Referral[];
  if (!isMissingColumn(first.error, 'converted_lead_id')) throw first.error;
  const { data, error } = await supabase.from('referrals').select(REFERRAL_COLS_BASE).eq('referrer_id', userId).order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as Referral[];
}

export async function loadAllReferrals(): Promise<Referral[]> {
  if (!supabaseConfigured || !supabase) return [];
  const first = await supabase.from('referrals').select(REFERRAL_COLS).order('created_at', { ascending: false });
  if (!first.error) return (first.data || []) as Referral[];
  if (!isMissingColumn(first.error, 'converted_lead_id')) throw first.error;
  const { data, error } = await supabase.from('referrals').select(REFERRAL_COLS_BASE).order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as Referral[];
}

export async function setReferralStatus(id: string, status: ReferralStatus): Promise<boolean> {
  if (!supabaseConfigured || !supabase) return false;
  const { error } = await supabase.from('referrals').update({ status }).eq('id', id);
  return !error;
}

// ---- Slice 175, REF-3: the referrer's own link ----

// The public referral link for a profile slug — the same slug
// the subscriber-referral and seller-page machinery uses. A
// blank slug yields a blank link (never a guessed one).
export function buildReferralLink(publicSlug?: string | null): string {
  const slug = (publicSlug || '').trim().toLowerCase();
  return slug ? `https://wholesalingos.thefeetwashers.com/refer/${slug}` : '';
}

// Save ONLY the caller's public_slug on their own profile row —
// the narrow write behind the referrer's link. Deliberately not
// saveSellerPageSettings: that function also writes company and
// the seller-page fields, and a referrer setting a referral slug
// must not clobber (or be forced through) seller-page settings.
// The slug-availability guard is the same check_slug_available
// RPC; a missing function (pre-Slice-145 database) is swallowed
// exactly as there, any other failure throws. The storefront
// sync is the same best-effort mirror saveSellerPageSettings
// performs.
export async function saveMyPublicSlug(userId: string, rawSlug: string): Promise<void> {
  if (!supabaseConfigured || !supabase) throw new Error('Supabase is not configured on this deployment, so the slug was not saved.');
  const slug = rawSlug.trim().toLowerCase();
  if (slug) {
    const { data: available, error: slugErr } = await supabase.rpc('check_slug_available', { p_slug: slug });
    if (slugErr) {
      const msg = (slugErr as { message?: string }).message || '';
      if (!/function .* does not exist|42883/i.test(msg)) throw slugErr;
    } else if (available === false) {
      throw new Error('That link address is already taken by another account. Pick a different one.');
    }
  }
  const { error } = await supabase.from('profiles').update({ public_slug: slug || null }).eq('id', userId);
  if (error) throw error;
  try {
    await supabase.from('storefront_profiles').update({ public_slug: slug }).eq('wholesaler_id', userId);
  } catch { /* storefront row absent or table not yet migrated — the profile slug is the one the RPCs read */ }
}

export interface ReferralPageInfo {
  display_name: string;
}

// The public /refer/<slug> page's only read: the referrer's
// display name, through the security-definer RPC. Null means
// the link is not active (no such slug, a suspended account, or
// the Slice 175 migration has not been applied yet).
export async function loadReferralPage(slug: string): Promise<ReferralPageInfo | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data, error } = await supabase.rpc('get_referral_page', { p_slug: slug });
  if (error || !data || (data as unknown[]).length === 0) return null;
  return (data as ReferralPageInfo[])[0];
}

export interface ReferralLinkForm {
  seller_name: string;
  property_address: string;
  city: string;
  state: string;
  zip: string;
  seller_phone: string;
  seller_email: string;
  relationship: string;
  notes: string;
  website: string; // honeypot — real sellers leave this empty
}

// A seller self-submitting through a referrer's link. The RPC
// resolves the slug to the referrer and stamps referrer_id /
// referrer_email from the profile — the form can never name a
// different referrer. False means the submission was refused
// (bad link, honeypot, missing address or name).
export async function submitReferralLink(slug: string, f: ReferralLinkForm): Promise<boolean> {
  if (!supabaseConfigured || !supabase) return false;
  const { data, error } = await supabase.rpc('submit_referral_link', {
    p_slug: slug,
    p_seller_name: f.seller_name,
    p_property_address: f.property_address,
    p_city: f.city,
    p_state: f.state,
    p_zip: f.zip,
    p_seller_phone: f.seller_phone,
    p_seller_email: f.seller_email,
    p_relationship: f.relationship,
    p_notes: f.notes,
    p_website: f.website,
  });
  if (error) return false;
  return !!data;
}

// ---- Slice 175, REF-1: conversion + status read-through ----

// The referrer's view of their converted referrals' REAL lead
// statuses, from the security-definer read-through (leads RLS
// is owner-only; the function returns the status word and
// nothing else, for the caller's own referrals only). An empty
// map pre-migration or when nothing is converted yet.
export async function loadMyConvertedLeadStatuses(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!supabaseConfigured || !supabase) return out;
  const { data, error } = await supabase.rpc('my_converted_referral_statuses');
  if (error || !data) return out;
  for (const row of data as { referral_id: string; lead_status: string }[]) {
    if (row.referral_id && row.lead_status) out.set(row.referral_id, row.lead_status);
  }
  return out;
}

// Operator action: turn a referral into a real lead on the
// OPERATOR's own board (owner_id = the operator — referrals are
// addressed to the platform owner, whose Owner Deal Desk works
// her own leads; no wholesaler is ever assigned by invention),
// carrying the referral's property/person facts and its
// attribution, then mark the referral converted — once. The
// guarded marker update (.is converted_lead_id null + a
// verified returned row) is what makes a second conversion
// impossible even if two clicks race. Consent is NOT carried:
// a referral is not consent, so the lead keeps the default
// consent_status 'unknown' like any hand-entered lead.
export async function convertReferralToLead(operatorUserId: string, referral: Referral): Promise<string> {
  if (!supabaseConfigured || !supabase) throw new Error('Supabase is not configured on this deployment, so nothing was converted.');
  if (!referral.id) throw new Error('That referral has no id yet, so it cannot be converted.');
  if (referral.converted_lead_id) throw new Error('This referral was already converted — one referral becomes one lead.');
  if (!(referral.property_address || '').trim()) throw new Error('This referral has no property address — a lead needs one. Add the address to the referral first.');
  // The referrer's display name for the lead's attribution, from
  // their profile; the referral's own email is the fallback (it
  // is the identifier every operator surface already shows).
  let partnerName = referral.referrer_email;
  if (referral.referrer_id) {
    const { data } = await supabase.from('profiles').select('company, full_name, email').eq('id', referral.referrer_id).single();
    if (data) {
      const d = data as Record<string, unknown>;
      partnerName = ((d.company as string) || (d.full_name as string) || (d.email as string) || partnerName).trim() || partnerName;
    }
  }
  const noteParts = [
    `Seller referral from ${partnerName}${referral.relationship ? ` — how they know the seller: ${referral.relationship}` : ''}.`,
    referral.notes || '',
  ].filter(Boolean);
  const lead = await saveLead(operatorUserId, {
    property_address: referral.property_address,
    city: referral.city || undefined,
    state: referral.state || undefined,
    zip: referral.zip || undefined,
    owner_name: referral.seller_name || undefined,
    phones: referral.seller_phone ? [referral.seller_phone] : [],
    emails: referral.seller_email ? [referral.seller_email] : [],
    list_source: 'Seller referral',
    status: 'new',
    notes: noteParts.join(' '),
    referral_partner_name: partnerName,
  });
  if (!lead || !lead.id) throw new Error('The lead was not created — nothing was converted.');
  const { data: marked, error: markErr } = await supabase
    .from('referrals')
    .update({ converted_lead_id: lead.id })
    .eq('id', referral.id)
    .is('converted_lead_id', null)
    .select('id');
  if (markErr) {
    if (isMissingColumn(markErr, 'converted_lead_id')) {
      throw new Error('The lead was created, but the referral could not be marked converted — the Slice 175 migration (20261216220000) has not been applied yet. The lead is on your board; do not convert this referral again until the migration is in.');
    }
    throw markErr;
  }
  if (!marked || marked.length === 0) {
    throw new Error('The lead was created, but this referral was already marked converted by another action — do not convert it again. The new lead is on your board.');
  }
  await logOperatorAction({
    action: 'referral_converted',
    targetType: 'referral',
    targetId: referral.id,
    detail: { lead_id: lead.id, referrer_id: referral.referrer_id || null },
    operatorUserId,
  });
  return lead.id;
}
