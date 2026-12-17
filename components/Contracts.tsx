'use client';

import { useEffect, useState } from 'react';
import { supabaseConfigured } from '../lib/supabase';
import { dealFromContract, loadDeals, saveDeal, type DealRow } from '../lib/deals';
import { sellerView, buyerView, titlePackage, canSignBC, buildTransactionalNote, buildTitleEscrowLetter, buildReferralFeeNotice, buildTermSheet, addBusinessDays, referralFeeAmount, FUNDING_MERGE_TAGS, type DealContract, type SigStatus, type FundingPacketFields } from '../lib/contracts';
import { loadMyFundingRequests, loadDirectFundingRequests, loadFundingRequestHistory, countMatchedLenders, setFundingRequestStatus, setFundingFee, setFundingRateTerm, markFeePaid, OPERATOR_EMAIL, FUNDING_STATUSES, type FundingRequest, type FundingStatus, type FundingStatusHistory } from '../lib/funding';
import { documentEmailConfigured, sendDocumentEmail, DOCUMENT_PROVIDER_LABELS } from '../lib/document-send';

const EMPTY: DealContract = {
  property_address: '', city: '', state: '', seller_name: '', buyer_name: '',
  // Slice 136 — money fields start blank (null), never pre-filled:
  // the old 150000 / 300000 / 50000 / 10000 / 1000 defaults showed
  // up in the pipeline as if they were a real deal's money.
  contract_price: null, arv: null, repairs: null,
  assignment_fee: null, emd_amount: null,
  ab_status: 'Draft', jv_status: 'Not a JV deal', bc_status: 'Draft',
};

// Slice 120, item 5 — the status history of one funding request:
// new status, who moved it (requester / operator / lender), when,
// and any note. Read from the real history rows; RLS decides what
// this account may see, so an empty list can also mean "not yours".
export function FundingHistoryList({ requestId, version }: { requestId: string; version?: number }) {
  const [rows, setRows] = useState<FundingStatusHistory[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    loadFundingRequestHistory(requestId)
      .then((r) => { setRows(r); setLoaded(true); })
      .catch(() => setLoaded(true));
  }, [requestId, version]);
  if (!loaded) return null;
  if (rows.length === 0) {
    return <p style={{ fontSize: 12, color: '#94a3b8', margin: '4px 0 0' }}>No status history recorded yet.</p>;
  }
  return (
    <div style={{ marginTop: 6 }}>
      <p style={{ fontSize: 12, color: '#94a3b8', margin: '0 0 2px' }}>Status history:</p>
      <ul style={{ fontSize: 12, color: '#cbd5e1', margin: 0, paddingLeft: 16 }}>
        {rows.map((h) => (
          <li key={h.id}>
            {h.created_at ? new Date(h.created_at).toLocaleString() : ''} — {h.actor_role || '—'}: {h.old_status || '(new)'} → {h.new_status || '—'}{h.note ? ` — ${h.note}` : ''}
          </li>
        ))}
      </ul>
    </div>
  );
}

function feeReceivedBadge(r: FundingRequest): string | null {
  if (!r.fee_paid) return null;
  const amount = r.fee_paid_amount != null ? `$${Number(r.fee_paid_amount).toLocaleString()}` : 'amount not recorded';
  const when = r.fee_paid_at ? new Date(r.fee_paid_at).toLocaleDateString() : 'date not recorded';
  return `✅ Fee received: ${amount} on ${when}`;
}

export default function Contracts({ userId, userEmail }: { userId: string | null; userEmail?: string | null }) {
  const [c, setC] = useState<DealContract>(EMPTY);
  const [deals, setDeals] = useState<DealRow[]>([]);
  const [mode, setMode] = useState<'local' | 'synced'>('local');
  const [savedMsg, setSavedMsg] = useState('');
  const [fundingRequests, setFundingRequests] = useState<FundingRequest[]>([]);
  // Slice 120 — the requester's own ISO-network requests (not in the
  // direct-track packet list above) and the matched-lender count for
  // each, plus the operator's per-request fee inputs.
  const [myIsoRequests, setMyIsoRequests] = useState<FundingRequest[]>([]);
  // Slice 163 (G-DATA-2): a stored null means the count FAILED
  // (unknown) — distinct from a true 0 and from not-yet-counted.
  const [matchedCounts, setMatchedCounts] = useState<Record<string, number | null>>({});
  const [feePctInput, setFeePctInput] = useState<Record<string, string>>({});
  const [feePaidAmtInput, setFeePaidAmtInput] = useState<Record<string, string>>({});
  const [feePaidDateInput, setFeePaidDateInput] = useState<Record<string, string>>({});
  // Slice 130 — term sheet rate/term inputs (operator only, empty
  // by default — a blank input clears the stored value back to
  // NULL and the term sheet shows "TO BE AGREED" for it).
  const [rateInput, setRateInput] = useState<Record<string, string>>({});
  const [termInput, setTermInput] = useState<Record<string, string>>({});
  const [feeMsg, setFeeMsg] = useState('');
  const [historyVersion, setHistoryVersion] = useState(0);
  const [packetFor, setPacketFor] = useState<string | null>(null);
  const [packetText, setPacketText] = useState('');
  const [packetTags, setPacketTags] = useState<{ tag: string; value: string }[]>([]);
  // Slice 177 — packet delivery: the request the open packet was
  // generated from, the recipient (prefilled from that request's
  // stored title_officer_email at Generate time, editable before
  // sending), whether the caller's own email provider is keyed
  // for document sends, and the send state.
  const [packetRequest, setPacketRequest] = useState<FundingRequest | null>(null);
  const [packetRecipient, setPacketRecipient] = useState('');
  const [packetEmailCfg, setPacketEmailCfg] = useState<boolean | null>(null);
  const [packetSending, setPacketSending] = useState(false);
  const [packetSendMsg, setPacketSendMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    documentEmailConfigured().then((v) => { if (!cancelled) setPacketEmailCfg(v); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  const isOperator = userEmail === OPERATOR_EMAIL;

  useEffect(() => {
    if (userId && supabaseConfigured) {
      loadDeals(userId).then((rows) => { if (rows) { setDeals(rows); setMode('synced'); } }).catch(() => {});
      // Transactional funding packets: the operator sees every direct-track
      // packet; anyone else sees only their own direct-track requests in
      // this list. The requester's own ISO-network packets load into
      // myIsoRequests below and render in their own section (Slice 170,
      // LEN-1) — they never join this direct-track list.
      if (isOperator) {
        loadDirectFundingRequests().then((rows) => setFundingRequests(rows)).catch(() => {});
      } else {
        loadMyFundingRequests(userId)
          .then((rows) => {
            setFundingRequests(rows.filter((r) => r.routing_track === 'direct_feet_washers'));
            // Slice 120, item 4: the requester's ISO-network packets,
            // with a matched-lender COUNT only — never names or
            // contacts. Counted per packet from the real lender boxes.
            const iso = rows.filter((r) => r.routing_track === 'wholesale_iso_network');
            setMyIsoRequests(iso);
            iso.forEach((r) => {
              if (!r.id) return;
              countMatchedLenders(r.property_state, r.financing_type)
                .then((n) => setMatchedCounts((prev) => ({ ...prev, [r.id as string]: n })))
                .catch(() => {});
            });
          })
          .catch(() => {});
      }
    }
    // Slice 13: one-click prefill from Stale Listings / Driving for Dollars.
    try {
      const raw = localStorage.getItem('ws_prefill_lead');
      if (raw) {
        const pf = JSON.parse(raw) as { property_address?: string; seller_name?: string };
        setC((prev) => ({
          ...prev,
          property_address: pf.property_address || prev.property_address,
          seller_name: pf.seller_name || prev.seller_name,
        }));
        localStorage.removeItem('ws_prefill_lead');
        setSavedMsg('Contract prefilled from the lead you picked below.');
      }
    } catch { /* prefill is best-effort */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const saveCurrentDeal = async () => {
    if (!c.property_address.trim()) { setSavedMsg('Enter a property address first.'); return; }
    if (!userId || !supabaseConfigured) { setSavedMsg('Sign in with Supabase configured to save this deal.'); return; }
    const row = await saveDeal(dealFromContract(userId, c)).catch(() => null);
    if (row) { setDeals([row, ...deals]); setSavedMsg('Deal saved to Supabase.'); } else { setSavedMsg('Save failed — check sign-in and try again.'); }
  };
  const [view, setView] = useState<'seller' | 'buyer' | 'title' | null>(null);
  const bcLocked = !canSignBC(c);
  // Slice 145 (audit minor) — the old pipeline's print gate, the
  // same gate the generator uses: no contract view is shown (and
  // nothing can be printed or shared from it) until the contract
  // price and the assignment fee are entered. A blank figure is
  // never shown as a contract term.
  const pipelineMoneyReady = c.contract_price != null && c.assignment_fee != null;

  const setStatus = (key: 'ab_status' | 'bc_status', v: SigStatus) => setC({ ...c, [key]: v });

  // Slice 136 — money inputs stay blank until the user types an
  // amount; clearing a field back to empty means "not provided",
  // never $0.
  const setMoney = (key: 'contract_price' | 'arv' | 'repairs' | 'assignment_fee' | 'emd_amount', raw: string) =>
    setC({ ...c, [key]: raw.trim() === '' ? null : Number(raw) });

  return (
    <section style={{ background: '#1e293b', padding: 20, borderRadius: 12, marginTop: 24 }}>
      <h2>Contracts — Signature Pipeline</h2>
      <p style={{ fontSize: 13, color: '#94a3b8' }}>
        Step 1 A-B to seller at verbal agreement (price only). Step 2 JV between wholesalers BEFORE marketing.
        Step 3 B-C to buyer ONLY after A-B is Signed. Step 4 title package via email handoff.
        Contract sending is a copy/mailto composer + manual status — no auto-send. The transactional
        funding packet below is the one exception: it can be emailed to the title officer from inside
        this page, through your own email provider, when you tap Send. Sign by typed name inside your portal,
        with a timestamped record.
        <strong> Attorney review required before use.</strong>
      </p>
      <div style={{ display: 'grid', gap: 8, maxWidth: 520 }}>
        <input placeholder="Property address" value={c.property_address} onChange={(e) => setC({ ...c, property_address: e.target.value })} />
        <input placeholder="Seller name" value={c.seller_name} onChange={(e) => setC({ ...c, seller_name: e.target.value })} />
        <input placeholder="City" value={c.city || ''} onChange={(e) => setC({ ...c, city: e.target.value })} />
        <input placeholder="State" value={c.state || ''} onChange={(e) => setC({ ...c, state: e.target.value })} />
        <input placeholder="Buyer name" value={c.buyer_name} onChange={(e) => setC({ ...c, buyer_name: e.target.value })} />
        <label>Contract price $ <input type="number" placeholder="Not provided" value={c.contract_price ?? ''} onChange={(e) => setMoney('contract_price', e.target.value)} /></label>
        <label>ARV $ <input type="number" placeholder="Not provided" value={c.arv ?? ''} onChange={(e) => setMoney('arv', e.target.value)} /></label>
        <label>Repairs $ <input type="number" placeholder="Not provided" value={c.repairs ?? ''} onChange={(e) => setMoney('repairs', e.target.value)} /></label>
        <label>Assignment fee $ <input type="number" placeholder="Not provided" value={c.assignment_fee ?? ''} onChange={(e) => setMoney('assignment_fee', e.target.value)} /></label>
        <label>EMD $ <input type="number" placeholder="Not provided" value={c.emd_amount ?? ''} onChange={(e) => setMoney('emd_amount', e.target.value)} /></label>
        <p style={{ fontSize: 12.5, color: '#94a3b8', margin: 0 }}>Money fields start blank — enter the agreed amounts. A blank field means “not provided”, never $0, and nothing here is pre-filled.</p>
        <input placeholder="JV partner (leave blank if solo deal)" value={c.jv_partner || ''} onChange={(e) => setC({ ...c, jv_partner: e.target.value, jv_status: e.target.value ? 'Draft' : 'Not a JV deal' })} />
      </div>
      <div style={{ marginTop: 12 }}>
        <p>A-B status: {c.ab_status} — <button onClick={() => setStatus('ab_status', 'Sent')}>Mark Sent</button> <button onClick={() => setStatus('ab_status', 'Signed')}>Mark Signed</button></p>
        <p>JV status: {c.jv_status}</p>
        <p>B-C status: {c.bc_status} {bcLocked && '(locked until A-B is Signed)'} — <button disabled={bcLocked} onClick={() => setStatus('bc_status', 'Sent')}>Mark Sent</button> <button disabled={bcLocked} onClick={() => setStatus('bc_status', 'Signed')}>Mark Signed</button></p>
      </div>
      <div style={{ marginTop: 12 }}>
        <button onClick={saveCurrentDeal}>Save deal to Supabase</button>{' '}
        <button onClick={() => setView('seller')} disabled={!pipelineMoneyReady}>Show A-B (seller view)</button>{' '}
        <button onClick={() => setView('buyer')} disabled={bcLocked || !pipelineMoneyReady}>Show B-C (buyer view)</button>{' '}
        <button onClick={() => setView('title')} disabled={!pipelineMoneyReady}>Show title package</button>
        {!pipelineMoneyReady && (
          <p style={{ fontSize: 12.5, color: '#fbbf24', margin: '6px 0 0' }}>
            Enter the contract price and the assignment fee before showing or printing a contract — a blank figure is never shown as a contract term.
          </p>
        )}
      </div>
      {view && !pipelineMoneyReady && (
        <p style={{ fontSize: 13, color: '#fbbf24' }}>Enter the contract price and the assignment fee before showing a contract — a blank figure is never shown as a contract term.</p>
      )}
      {view === 'seller' && pipelineMoneyReady && <pre style={{ whiteSpace: 'pre-wrap', background: '#0f172a', padding: 12, borderRadius: 8 }}>{sellerView(c)}</pre>}
      {view === 'buyer' && pipelineMoneyReady && <pre style={{ whiteSpace: 'pre-wrap', background: '#0f172a', padding: 12, borderRadius: 8 }}>{buyerView(c)}</pre>}
      {view === 'title' && pipelineMoneyReady && <pre style={{ whiteSpace: 'pre-wrap', background: '#0f172a', padding: 12, borderRadius: 8 }}>{titlePackage(c)}</pre>}
      <p style={{ fontSize: 13, color: '#94a3b8' }}>Mode: {mode === 'synced' ? 'Deals synced to Supabase (your rows only, RLS)' : 'Local only — sign in with Supabase configured to save deals.'}{savedMsg ? ` ${savedMsg}` : ''}</p>
      {deals.length > 0 && <ul>{deals.map((d) => <li key={d.id || ''}>{(d.documents as { property_address?: string } | undefined)?.property_address || 'Deal'} — {d.contract_type}, {d.contract_price != null ? `$${d.contract_price}` : 'price not given'}, fee {d.assignment_fee != null ? `$${d.assignment_fee}` : 'not given'}, status {d.status}<br /><span style={{ fontSize: 12, color: '#94a3b8' }}>Deal ID: {d.id} — share this with your seller so they can link and sign by typed name in their portal, with a timestamped record.</span></li>)}</ul>}

      {(isOperator || fundingRequests.length > 0) && (
        <section style={{ background: '#0f172a', padding: 16, borderRadius: 10, marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>Transactional Funding Packet — direct track only</h3>
          <p style={{ fontSize: 13, color: '#94a3b8' }}>
            {isOperator
              ? 'Operator view: direct-track funding requests (transactional, routed to The Feet Washers, Inc.). ISO-network packets are not listed here — they belong to the matched lenders.'
              : 'Your direct-track funding requests (transactional, routed to The Feet Washers, Inc.).'}
            {' '}Generating a packet renders the four documents below — the Transactional
            Promissory Note, the Title Escrow &amp; Wire Instruction Letter, the
            Commission / Referral Fee Disbursement Notice, and the Commercial Funding
            Term Sheet (labelled DRAFT until the request reaches term_sheet_issued) —
            populated from the request. It does not fund anything, sign anything, or
            confirm any funding.
          </p>
          {fundingRequests.length === 0 ? (
            <p style={{ fontSize: 13 }}>No direct-track funding requests yet.</p>
          ) : (
            <ul style={{ fontSize: 13 }}>
              {fundingRequests.map((r) => (
                <li key={r.id} style={{ marginBottom: 8 }}>
                  <strong>{r.property_address || 'Property address not given'}</strong> · {r.financing_type} ·
                  loan requested {r.loan_amount_requested != null ? `$${Number(r.loan_amount_requested).toLocaleString()}` : '—'} ·
                  target closing {r.target_closing_date || '—'} · status: {r.status}{' '}
                  <button
                    onClick={() => {
                      const fields: FundingPacketFields = {
                        loan_amount: r.loan_amount_requested ?? null,
                        effective_date: r.created_at ? r.created_at.slice(0, 10) : new Date().toISOString().slice(0, 10),
                        closing_date: r.target_closing_date || '',
                        property_address: r.property_address || '',
                        borrower_entity: r.borrowing_entity_name || '',
                        borrower_state: r.entity_state || '',
                        title_company: r.title_company_name || '',
                        title_officer_email: r.title_officer_email || '',
                        purchase_price: r.purchase_price ?? null,
                        estimated_arv: r.estimated_arv ?? null,
                        financing_type: r.financing_type,
                        // Slice 120, item 1: the exact agreed percent
                        // when the operator set one; otherwise the
                        // notice keeps the 1.5%–2.0% range.
                        referral_fee_percent: r.fee_percentage ?? null,
                        // Slice 130: the stored rate/term when the
                        // operator set them; otherwise the term
                        // sheet keeps "TO BE AGREED" for each.
                        interest_rate: r.interest_rate != null ? `${r.interest_rate}% per year` : null,
                        loan_term_months: r.loan_term_months != null ? `${r.loan_term_months} months` : null,
                        // Slice 120, item 2: DRAFT until the request
                        // reaches term_sheet_issued (or later).
                        term_sheet_draft: !['term_sheet_issued', 'clear_to_close', 'funded'].includes(r.status),
                        // Direct track: the lender is The Feet Washers, Inc.
                        // itself, so the fee notice is addressed to it
                        // alongside the title company.
                        lender_company: 'The Feet Washers, Inc.',
                      };
                      const note = buildTransactionalNote(fields);
                      const letter = buildTitleEscrowLetter(fields);
                      const feeNotice = buildReferralFeeNotice(fields);
                      const termSheet = buildTermSheet(fields);
                      setPacketText(`${note}\n\n----------------------------------------\n\n${letter}\n\n----------------------------------------\n\n${feeNotice}\n\n----------------------------------------\n\n${termSheet}`);
                      setPacketTags([
                        { tag: '{{loan_amount}}', value: fields.loan_amount != null ? `$${Number(fields.loan_amount).toLocaleString()}` : '[amount not given]' },
                        { tag: '{{effective_date}}', value: fields.effective_date },
                        { tag: '{{closing_date}}', value: fields.closing_date || '[date not given]' },
                        { tag: '{{property_address}}', value: fields.property_address || '[address not given]' },
                        { tag: '{{borrower_entity}}', value: fields.borrower_entity || '[entity not given]' },
                        { tag: '{{borrower_state}}', value: fields.borrower_state || '[state not given]' },
                        { tag: '{{title_company}}', value: fields.title_company || '[title company not given]' },
                        { tag: '{{title_officer_email}}', value: fields.title_officer_email || '[email not given]' },
                        { tag: '{{lender_company}}', value: fields.lender_company || '[lender company not given]' },
                        { tag: '{{fee_percentage}}', value: fields.referral_fee_percent != null ? `${fields.referral_fee_percent}%` : '1.5%–2.0% (exact percent agreed before closing)' },
                        { tag: '{{fee_amount}}', value: referralFeeAmount(fields.loan_amount, fields.referral_fee_percent) },
                        { tag: '{{financing_type}}', value: fields.financing_type || '[type not given]' },
                        { tag: '{{interest_rate}}', value: r.interest_rate != null ? `${r.interest_rate}% per year` : 'TO BE AGREED — no rate is stated in the term sheet' },
                        { tag: '{{loan_term_months}}', value: r.loan_term_months != null ? `${r.loan_term_months} months` : 'TO BE AGREED — no term is stated in the term sheet' },
                        { tag: '{{maturity_date}}', value: fields.financing_type === 'transactional' ? addBusinessDays(fields.closing_date, 3) : 'to be agreed with the lender' },
                      ]);
                      setPacketFor(r.id || null);
                      setPacketRequest(r);
                      setPacketRecipient(r.title_officer_email || '');
                      setPacketSendMsg('');
                    }}
                  >
                    Generate Transactional Funding Packet
                  </button>
                  {/* Slice 120, item 3 — the requester sees the badge only once the fee is recorded. */}
                  {feeReceivedBadge(r) && <><br /><span>{feeReceivedBadge(r)}</span></>}
                  {r.fee_percentage != null && (
                    <><br /><span>Agreed fee: {r.fee_percentage}%{r.fee_amount != null ? ` = $${Number(r.fee_amount).toLocaleString()}` : ''}</span></>
                  )}
                  {isOperator && userId && (
                    <div style={{ marginTop: 8, display: 'grid', gap: 6, maxWidth: 520 }}>
                      <label style={{ fontSize: 12.5 }}>
                        Status:{' '}
                        <select
                          value={r.status}
                          onChange={async (e) => {
                            const next = e.target.value as FundingStatus;
                            try {
                              await setFundingRequestStatus(r.id!, next, { oldStatus: r.status, actorRole: 'operator', userId });
                              setFundingRequests((prev) => prev.map((x) => (x.id === r.id ? { ...x, status: next } : x)));
                              setHistoryVersion((v) => v + 1);
                              setFeeMsg(`Status set to ${next} — logged in the history below.`);
                            } catch (err2) {
                              setFeeMsg(err2 instanceof Error ? err2.message : 'Status update failed.');
                            }
                          }}
                        >
                          {FUNDING_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </label>
                      <label style={{ fontSize: 12.5 }}>
                        Agreed fee % (1.5–2.0):{' '}
                        <input
                          inputMode="decimal"
                          placeholder={r.fee_percentage != null ? String(r.fee_percentage) : 'e.g. 1.75'}
                          value={feePctInput[r.id || ''] ?? ''}
                          onChange={(e) => setFeePctInput((prev) => ({ ...prev, [r.id as string]: e.target.value }))}
                          style={{ width: 90 }}
                        />{' '}
                        <button
                          onClick={async () => {
                            const pct = parseFloat((feePctInput[r.id || ''] || '').replace(/[%]/g, ''));
                            try {
                              const amount = await setFundingFee(r.id!, pct, userEmail ?? null);
                              setFundingRequests((prev) => prev.map((x) => (x.id === r.id ? { ...x, fee_percentage: pct, fee_amount: amount } : x)));
                              setFeeMsg(`Agreed fee set to ${pct}%${amount ? ` = $${amount.toLocaleString()}` : ' — no loan amount on the request, so no dollar amount was computed'}.`);
                            } catch (err2) {
                              setFeeMsg(err2 instanceof Error ? err2.message : 'Setting the fee failed.');
                            }
                          }}
                        >
                          Set agreed fee %
                        </button>
                      </label>
                      {/* Slice 130 — term sheet rate/term (operator
                          only). Empty by default; a blank field
                          clears the stored value back to NULL and
                          the term sheet shows TO BE AGREED for it. */}
                      <label style={{ fontSize: 12.5 }}>
                        Term sheet — interest rate % per year:{' '}
                        <input
                          inputMode="decimal"
                          placeholder={r.interest_rate != null ? String(r.interest_rate) : 'e.g. 12'}
                          value={rateInput[r.id || ''] ?? ''}
                          onChange={(e) => setRateInput((prev) => ({ ...prev, [r.id as string]: e.target.value }))}
                          style={{ width: 80 }}
                        />{' '}
                        loan term (months):{' '}
                        <input
                          inputMode="numeric"
                          placeholder={r.loan_term_months != null ? String(r.loan_term_months) : 'e.g. 6'}
                          value={termInput[r.id || ''] ?? ''}
                          onChange={(e) => setTermInput((prev) => ({ ...prev, [r.id as string]: e.target.value }))}
                          style={{ width: 80 }}
                        />{' '}
                        <button
                          onClick={async () => {
                            const rawRate = (rateInput[r.id || ''] || '').replace(/[%]/g, '').trim();
                            const rawTerm = (termInput[r.id || ''] || '').trim();
                            const rate = rawRate === '' ? null : parseFloat(rawRate);
                            const term = rawTerm === '' ? null : parseInt(rawTerm, 10);
                            try {
                              await setFundingRateTerm(r.id!, rate, term, userEmail ?? null);
                              setFundingRequests((prev) => prev.map((x) => (x.id === r.id ? { ...x, interest_rate: rate, loan_term_months: term } : x)));
                              setFeeMsg(
                                rate == null && term == null
                                  ? 'Rate and term cleared — the term sheet shows TO BE AGREED for both.'
                                  : `Rate and term saved${rate != null ? ` — ${rate}% per year` : ''}${term != null ? `, ${term} months` : ''}.`
                              );
                            } catch (err2) {
                              setFeeMsg(err2 instanceof Error ? err2.message : 'Saving the rate and term failed.');
                            }
                          }}
                        >
                          Save rate &amp; term
                        </button>
                        <br />
                        <span style={{ color: '#94a3b8' }}>
                          Now: {r.interest_rate != null ? `${r.interest_rate}% per year` : 'rate not set'} · {r.loan_term_months != null ? `${r.loan_term_months} months` : 'term not set'}.
                          Leave a field blank to clear it.
                        </span>
                      </label>
                      {!r.fee_paid && (
                        <label style={{ fontSize: 12.5 }}>
                          Mark referral fee received — amount ${' '}
                          <input
                            inputMode="numeric"
                            placeholder={r.fee_amount != null ? String(Math.round(Number(r.fee_amount))) : 'amount received'}
                            value={feePaidAmtInput[r.id || ''] ?? ''}
                            onChange={(e) => setFeePaidAmtInput((prev) => ({ ...prev, [r.id as string]: e.target.value }))}
                            style={{ width: 110 }}
                          />{' '}
                          date{' '}
                          <input
                            type="date"
                            value={feePaidDateInput[r.id || ''] ?? ''}
                            onChange={(e) => setFeePaidDateInput((prev) => ({ ...prev, [r.id as string]: e.target.value }))}
                          />{' '}
                          <button
                            onClick={async () => {
                              const amount = parseFloat((feePaidAmtInput[r.id || ''] || '').replace(/[$,]/g, '')) || (r.fee_amount != null ? Number(r.fee_amount) : null);
                              const date = feePaidDateInput[r.id || ''] || new Date().toISOString().slice(0, 10);
                              try {
                                await markFeePaid(r.id!, amount, date ? `${date}T12:00:00` : null, userEmail ?? null);
                                setFundingRequests((prev) => prev.map((x) => (x.id === r.id ? { ...x, fee_paid: true, fee_paid_amount: amount, fee_paid_at: date ? `${date}T12:00:00` : null } : x)));
                                setFeeMsg('Referral fee marked received.');
                              } catch (err2) {
                                setFeeMsg(err2 instanceof Error ? err2.message : 'Marking the fee received failed.');
                              }
                            }}
                          >
                            Mark referral fee received
                          </button>
                        </label>
                      )}
                      {feeMsg && <p style={{ fontSize: 12, margin: 0 }}>{feeMsg}</p>}
                    </div>
                  )}
                  {r.id && <FundingHistoryList requestId={r.id} version={historyVersion} />}
                </li>
              ))}
            </ul>
          )}
          {packetFor && packetText && (
            <div>
              <p style={{ fontSize: 13 }}>Merge tags used — what each tag was filled with for this packet:</p>
              <ul style={{ fontSize: 12.5, color: '#cbd5e1' }}>
                {packetTags.map((t) => <li key={t.tag}>{t.tag} → {t.value}</li>)}
                <li>All merge tags: {FUNDING_MERGE_TAGS.join(', ')}</li>
              </ul>
              <pre style={{ whiteSpace: 'pre-wrap', background: '#0f172a', padding: 12, borderRadius: 8, border: '1px solid rgba(148,163,184,0.3)' }}>{packetText}</pre>
              <button onClick={() => window.print()}>Print / save as PDF (browser print)</button>{' '}
              <button
                onClick={() => {
                  const blob = new Blob([packetText], { type: 'text/plain' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `transactional-funding-packet-${packetFor}.txt`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
              >
                Download packet (.txt)
              </button>
              <p style={{ fontSize: 12, color: '#94a3b8' }}>
                This is a template packet, not a signed note and not a funding confirmation. No
                signature is rendered here — signatures happen on paper, after attorney review.
              </p>
              {/* Slice 177 — deliver the packet from inside the
                  portal: the server rebuilds it from the stored
                  request and sends it through the SENDER's own
                  email provider to the title officer. The
                  recipient starts as the request's stored title
                  officer email and can be corrected before
                  sending; the address actually used is written
                  into the request's status history by the route. */}
              <div style={{ marginTop: 12, borderTop: '1px solid rgba(148,163,184,0.3)', paddingTop: 12 }}>
                <p style={{ fontSize: 13, margin: '0 0 6px' }}>
                  <strong>Email this packet to the title officer</strong> — sent through your own email
                  provider (Resend, SendGrid, or SES from My Providers), never a shared account. The
                  packet is rebuilt from the saved request when you send, so it always matches the
                  record — edits typed into the preview above are not what is sent.
                </p>
                {packetEmailCfg === false ? (
                  <p style={{ fontSize: 13, color: '#94a3b8', margin: 0 }}>
                    Email sending from inside the portal is not connected for your account yet — connect
                    your own email provider in My Providers and this packet can be sent from here. Until
                    then, use Print or Download above and email it from your own mail app.
                  </p>
                ) : (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      type="email"
                      value={packetRecipient}
                      onChange={(e) => setPacketRecipient(e.target.value)}
                      placeholder="Title officer email"
                      style={{ minWidth: 260 }}
                    />
                    <button
                      disabled={packetSending || !packetFor || !packetRecipient.trim()}
                      onClick={async () => {
                        if (!packetFor) return;
                        setPacketSending(true);
                        setPacketSendMsg('');
                        const result = await sendDocumentEmail({
                          kind: 'funding_packet',
                          recordId: packetFor,
                          recipient: packetRecipient.trim(),
                        });
                        if (!result.ok) {
                          setPacketSendMsg(`Not sent: ${result.error || 'the send did not complete.'}`);
                        } else {
                          const provider = result.provider ? DOCUMENT_PROVIDER_LABELS[result.provider] || result.provider : 'your email provider';
                          setPacketSendMsg(
                            `Sent to ${result.to || packetRecipient.trim()} through your own ${provider} account.` +
                            (result.logged
                              ? ' The send is recorded in this request\'s status history below.'
                              : ' The email went out, but the history note could not be saved — the send itself is real; note it in the history by hand if you need it there.'),
                          );
                          if (result.logged) setHistoryVersion((v) => v + 1);
                        }
                        setPacketSending(false);
                      }}
                    >
                      {packetSending ? 'Sending…' : 'Send packet to title officer'}
                    </button>
                    {packetRequest && !packetRequest.title_officer_email && (
                      <span style={{ fontSize: 12, color: '#fbbf24' }}>
                        This request has no title officer email saved — the address you type is used for
                        this send only and is recorded in the history; it is not saved back onto the request.
                      </span>
                    )}
                  </div>
                )}
                {packetSendMsg && <p style={{ fontSize: 13, margin: '8px 0 0' }}>{packetSendMsg}</p>}
              </div>
            </div>
          )}
        </section>
      )}
      {/* Slice 170 (LEN-1) — the requester's own ISO-network packets
          get their OWN section, gated on the ISO list itself. Until
          this slice this block was nested inside the direct-track
          section above, whose gate is (isOperator ||
          fundingRequests.length > 0) with fundingRequests holding
          direct-track rows only — so a requester whose only requests
          are ISO (the normal /funding fix-and-flip / DSCR / bridge
          applicant) never saw their own requests, statuses, or
          history at all, while a matched lender could move the
          packet. RLS always allowed the read: the policy
          "requester manages own funding requests" (migration
          20261115090000) is requester_id = auth.uid() with no
          routing_track restriction, and loadMyFundingRequests
          already returns both tracks. Slice 120, item 4 content is
          unchanged: status, matched-lender COUNT only (never names
          or contacts), the fee-received badge, and the status
          history. */}
      {!isOperator && myIsoRequests.length > 0 && (
        <section style={{ background: '#0f172a', padding: 16, borderRadius: 10, marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>My ISO-network funding requests</h3>
          <p style={{ fontSize: 12.5, color: '#94a3b8', margin: '0 0 8px' }}>
            Lenders the operator has marked verified in this platform can open this packet in
            their lender dashboard. The count below is how many such lenders cover this state
            and program — their names, companies, and criteria are never shown to you.
          </p>
          <ul style={{ fontSize: 13 }}>
            {myIsoRequests.map((r) => (
              <li key={r.id} style={{ marginBottom: 10 }}>
                <strong>{r.property_address || 'Property address not given'}</strong> · {r.financing_type} · {r.property_state || '—'} · status: {r.status}
                <br />
                {r.id && matchedCounts[r.id] === undefined
                  ? 'Counting lenders the operator has marked verified in this platform that cover this state and program…'
                  : r.id && matchedCounts[r.id] === null
                    ? 'The matched-lender count could not be counted — try refreshing.'
                    : `${matchedCounts[r.id as string]} lender(s) the operator has marked verified in this platform cover this state and program.`}
                {feeReceivedBadge(r) && <><br /><span>{feeReceivedBadge(r)}</span></>}
                {r.id && <FundingHistoryList requestId={r.id} />}
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
