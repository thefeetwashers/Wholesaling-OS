'use client';

// Slice 158 — My Data Export card. The export half of the
// audit's step 5: a signed-in wholesaler downloads their OWN
// records as CSV files, generated in the browser from the
// existing owner-scoped loaders — no new table reads, no
// widened queries, nothing leaves through a server. Your data
// is yours: leave whenever, take it with you.
//
// Datasets and the EXISTING owner-scoped loader behind each:
//   * Acquisition offers — loadMyAcquisitionOffers
//     (lib/acquisition-offers.ts)
//   * Cash buyers (your private list) — loadCashBuyers
//     (lib/cash-buyers.ts)
//   * My buy box — loadMyBuyBox (lib/buy-box.ts); one row at
//     most, so its CSV is a header plus that one row.
//   * Probate leads — fetchProbateLeads with includeClosed
//     (lib/probate-leads-api.ts), so the export is the
//     wholesaler's complete probate records, open and closed.
//   * Published deals — fetchMyPublishedDeals
//     (lib/published-deals.ts, added in Slice 159): the
//     owner-scoped list loader, scoped by user_id exactly the
//     way the owner edit/delete functions scope their writes.
//     The public marketplace read is never used here. The
//     export carries the owner's own deals, published and
//     unpublished, with the published flag on each row.
//     Published deals carry no street address by design, and
//     no address column appears — comps are not exported
//     either, because comp rows can carry addresses.
//
// Money the wholesaler never typed exports BLANK (the
// serializer in lib/data-export.ts turns null into an empty
// cell — never 0, never the text "null"). Contact details
// appear ONLY where they are the wholesaler's own data: their
// private cash-buyer CRM rows, their probate decision-makers,
// and the realtor contacts on their own offers. A dataset that
// fails to load says so and offers no download — a partial or
// wrong file is never dressed up as an export.

import { useEffect, useState } from 'react';
import {
  loadMyAcquisitionOffers,
  ACQUISITION_SOURCE_LABELS,
  ACQUISITION_STATUS_LABELS,
  type AcquisitionOffer,
} from '../lib/acquisition-offers';
import { loadCashBuyers, type CashBuyerRow } from '../lib/cash-buyers';
import { loadMyBuyBox, type BuyBox } from '../lib/buy-box';
import { fetchProbateLeads, type ProbateLeadRow } from '../lib/probate-leads-api';
import { fetchMyPublishedDeals, type PublishedDeal } from '../lib/published-deals';
import { downloadCsv, type CsvValue } from '../lib/data-export';

interface DatasetState<T> {
  status: 'loading' | 'ready' | 'error';
  rows: T[];
}

const LOADING = { status: 'loading', rows: [] } as DatasetState<never>;

const OFFER_HEADERS = [
  'Property address', 'City', 'State', 'ZIP', 'County', 'Source',
  'Lead name', 'Realtor name', 'Realtor email', 'Realtor phone',
  'Offer amount', 'ARV low', 'ARV high', 'Repairs estimate',
  'Target assignment fee', 'Status', 'Listing URL', 'Title company',
  'EMD amount', 'EMD held by', 'Closing date', 'Payout amount',
  'Payout date', 'Closing notes', 'Notes', 'Created', 'Last updated',
];

function offerRow(o: AcquisitionOffer): CsvValue[] {
  return [
    o.property_address, o.city, o.state, o.zip, o.county,
    o.source ? ACQUISITION_SOURCE_LABELS[o.source] || o.source : null,
    o.lead_name, o.realtor_name, o.realtor_email, o.realtor_phone,
    o.offer_amount, o.arv_low, o.arv_high, o.repairs_estimate,
    o.target_assignment_fee,
    o.status ? ACQUISITION_STATUS_LABELS[o.status] || o.status : null,
    o.listing_url, o.title_company_name, o.emd_amount, o.emd_held_by,
    o.closing_date, o.payout_amount, o.payout_date, o.closing_notes,
    o.notes, o.created_at, o.updated_at,
  ];
}

const BUYER_HEADERS = [
  'Name', 'Company', 'Email', 'Phone', 'Buyer type', 'Contact role',
  'Target counties', 'Max budget', 'Min beds', 'Property types',
  'Proof of funds verified', 'SMS opt-out', 'WhatsApp opt-out',
  'Notes', 'Added', 'Last updated',
];

function buyerRow(b: CashBuyerRow): CsvValue[] {
  return [
    b.name, b.company, b.email, b.phone, b.buyer_type, b.contact_role,
    b.target_counties, b.max_budget, b.min_beds, b.property_types,
    b.pof_verified, b.sms_opt_out, b.whatsapp_opt_out,
    b.notes, b.created_at, b.updated_at,
  ];
}

const BUY_BOX_HEADERS = [
  'States', 'Markets (counties)', 'ZIP codes', 'Property types',
  'Min price', 'Max price', 'Max % of ARV', 'Min profit',
  'Condition preferences', 'Strategy preferences', 'Rehab tolerance',
  'Closing timeline', 'Buyer type', 'Homes per month',
  'Email alerts opt-in', 'SMS alerts opt-in',
  'Acquisition contact opt-in', 'Published', 'Notes',
  'Created', 'Last updated',
];

function buyBoxRow(box: BuyBox): CsvValue[] {
  return [
    box.states, box.markets, box.zip_codes, box.property_types,
    box.min_price, box.max_price, box.max_arv_pct, box.min_profit,
    box.condition_preferences, box.strategy_preferences,
    box.rehab_tolerance, box.closing_timeline, box.buyer_type,
    box.homes_per_month, box.email_alerts_opt_in, box.sms_opt_in,
    box.acquisition_contact_opt_in, box.published, box.notes,
    box.created_at, box.updated_at,
  ];
}

const PROBATE_HEADERS = [
  'County', 'Case number', 'Case status', 'Decedent',
  'Decedent aliases', 'Decision makers', 'Decision-maker phones',
  'Decision-maker emails', 'Decision-maker mailing addresses',
  'Has attorney', 'Attorney names', 'Pro se', 'Creditor claims',
  'Property address', 'Outreach status', 'Flags', 'My notes',
  'Court search link', 'Imported', 'Last updated',
];

function probateRow(lead: ProbateLeadRow): CsvValue[] {
  const makers = lead.decision_makers || [];
  return [
    lead.county, lead.case_number, lead.case_status, lead.decedent_name,
    lead.decedent_aliases,
    makers.map((m) => `${m.name} — ${m.role}`),
    makers.map((m) => m.phone || '').filter(Boolean),
    makers.map((m) => m.email || '').filter(Boolean),
    makers.map((m) => m.mailing_address || '').filter(Boolean),
    lead.has_attorney, lead.attorney_names, lead.is_pro_se,
    lead.creditor_claims, lead.property_address, lead.outreach_status,
    lead.notes_flags, lead.user_notes, lead.paslc_search_url,
    lead.created_at, lead.updated_at,
  ];
}

const DEAL_HEADERS = [
  'City', 'State', 'ZIP', 'County', 'Property type', 'Beds',
  'Baths', 'Sq ft', 'Year built', 'Lot size', 'Condition',
  'Occupancy', 'Strategy', 'Asking price', 'ARV low', 'ARV high',
  'Repair estimate', 'Status', 'Published', 'Close by',
  'Highlights', 'Notes', 'Created', 'Last updated',
];

function dealRow(d: PublishedDeal): CsvValue[] {
  return [
    d.city, d.state, d.zip, d.county, d.property_type, d.beds,
    d.baths, d.sqft, d.year_built, d.lot_size, d.condition,
    d.occupancy, d.strategy, d.asking_price, d.arv_low, d.arv_high,
    d.repair_estimate, d.status || 'Active', d.published,
    d.close_by, d.highlights, d.notes, d.created_at, d.updated_at,
  ];
}

export default function DataExport({ userId }: { userId: string }) {
  const [offers, setOffers] = useState<DatasetState<AcquisitionOffer>>(LOADING);
  const [buyers, setBuyers] = useState<DatasetState<CashBuyerRow>>(LOADING);
  const [buyBox, setBuyBox] = useState<DatasetState<BuyBox>>(LOADING);
  const [probate, setProbate] = useState<DatasetState<ProbateLeadRow>>(LOADING);
  const [deals, setDeals] = useState<DatasetState<PublishedDeal>>(LOADING);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      try {
        const rows = await loadMyAcquisitionOffers(userId);
        if (!cancelled) setOffers({ status: 'ready', rows });
      } catch {
        if (!cancelled) setOffers({ status: 'error', rows: [] });
      }
      try {
        const rows = (await loadCashBuyers(userId)) || [];
        if (!cancelled) setBuyers({ status: 'ready', rows });
      } catch {
        if (!cancelled) setBuyers({ status: 'error', rows: [] });
      }
      try {
        const box = await loadMyBuyBox(userId);
        if (!cancelled) setBuyBox({ status: 'ready', rows: box ? [box] : [] });
      } catch {
        if (!cancelled) setBuyBox({ status: 'error', rows: [] });
      }
      try {
        const rows = (await fetchProbateLeads(userId, { includeClosed: true })) || [];
        if (!cancelled) setProbate({ status: 'ready', rows });
      } catch {
        if (!cancelled) setProbate({ status: 'error', rows: [] });
      }
      try {
        const rows = (await fetchMyPublishedDeals(userId)) || [];
        if (!cancelled) setDeals({ status: 'ready', rows });
      } catch {
        if (!cancelled) setDeals({ status: 'error', rows: [] });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const countLine = <T,>(state: DatasetState<T>, emptyText: string, noun: string): string => {
    if (state.status === 'loading') return 'Loading your records…';
    if (state.status === 'error') return 'Could not load — refresh the page and try again.';
    if (state.rows.length === 0) return emptyText;
    return `${state.rows.length} ${noun}${state.rows.length === 1 ? '' : 's'} in the file`;
  };

  const canDownload = <T,>(state: DatasetState<T>): boolean =>
    state.status === 'ready' && state.rows.length > 0;

  const rowStyle: React.CSSProperties = {
    display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center',
    justifyContent: 'space-between', borderTop: '1px solid #1e293b', padding: '10px 0',
  };
  const labelStyle: React.CSSProperties = { fontSize: 14, fontWeight: 700, margin: '0 0 2px' };
  const subStyle: React.CSSProperties = { fontSize: 12.5, color: '#94a3b8', margin: 0 };
  const buttonStyle = (enabled: boolean): React.CSSProperties => ({
    background: '#059669', color: '#fff', border: 'none', borderRadius: 999,
    padding: '8px 14px', fontSize: 13.5, fontWeight: 700,
    cursor: enabled ? 'pointer' : 'default', opacity: enabled ? 1 : 0.45,
  });

  return (
    <section style={{ background: '#0f172a', padding: 16, borderRadius: 12, marginTop: 16 }}>
      <h2 style={{ fontSize: 15, margin: '0 0 8px' }}>Your data — export a copy</h2>
      <p style={{ fontSize: 13, color: '#94a3b8', margin: '0 0 6px', lineHeight: 1.6 }}>
        These files are your records, pulled from your account only. Keep them somewhere
        safe — they include contact details for your own buyers and leads.
      </p>

      <div style={rowStyle}>
        <div>
          <p style={labelStyle}>Acquisition offers</p>
          <p style={subStyle}>{countLine(offers, 'No offers yet — nothing to export', 'offer')}</p>
        </div>
        <button
          type="button"
          style={buttonStyle(canDownload(offers))}
          disabled={!canDownload(offers)}
          onClick={() => downloadCsv('acquisition-offers', OFFER_HEADERS, offers.rows.map(offerRow))}
        >
          Download CSV
        </button>
      </div>

      <div style={rowStyle}>
        <div>
          <p style={labelStyle}>Cash buyers (your private list)</p>
          <p style={subStyle}>{countLine(buyers, 'No cash buyers yet — nothing to export', 'buyer')}</p>
        </div>
        <button
          type="button"
          style={buttonStyle(canDownload(buyers))}
          disabled={!canDownload(buyers)}
          onClick={() => downloadCsv('cash-buyers', BUYER_HEADERS, buyers.rows.map(buyerRow))}
        >
          Download CSV
        </button>
      </div>

      <div style={rowStyle}>
        <div>
          <p style={labelStyle}>My buy box</p>
          <p style={subStyle}>{countLine(buyBox, 'No buy box saved yet — nothing to export', 'buy box')}</p>
        </div>
        <button
          type="button"
          style={buttonStyle(canDownload(buyBox))}
          disabled={!canDownload(buyBox)}
          onClick={() => downloadCsv('buy-box', BUY_BOX_HEADERS, buyBox.rows.map(buyBoxRow))}
        >
          Download CSV
        </button>
      </div>

      <div style={rowStyle}>
        <div>
          <p style={labelStyle}>Probate leads</p>
          <p style={subStyle}>{countLine(probate, 'No probate leads yet — nothing to export', 'lead')}</p>
        </div>
        <button
          type="button"
          style={buttonStyle(canDownload(probate))}
          disabled={!canDownload(probate)}
          onClick={() => downloadCsv('probate-leads', PROBATE_HEADERS, probate.rows.map(probateRow))}
        >
          Download CSV
        </button>
      </div>

      <div style={rowStyle}>
        <div>
          <p style={labelStyle}>Published deals</p>
          <p style={subStyle}>{countLine(deals, 'No published deals yet — nothing to export', 'deal')}</p>
        </div>
        <button
          type="button"
          style={buttonStyle(canDownload(deals))}
          disabled={!canDownload(deals)}
          onClick={() => downloadCsv('published-deals', DEAL_HEADERS, deals.rows.map(dealRow))}
        >
          Download CSV
        </button>
      </div>
    </section>
  );
}
