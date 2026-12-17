'use client';

// Slice 149 — Acquisition Desk (/acquire).
//
// Where a wholesaler works the offers they make TO sellers on
// distressed properties — foreclosure, pre-foreclosure, realtor
// pocket listings, and their own finds — from first draft to
// assigned or closed. This is the opposite direction from
// deal_offers (Slice 133: buyers offering on a published deal);
// the two flows share nothing but the word "offer".
//
// Honest rules, stated in the UI and kept in the code:
//   * Every money field starts EMPTY and stays the wholesaler's
//     own number. The target assignment fee is a field the
//     wholesaler types their own target into — the platform does
//     not set it, suggest a number, or promise any fee, buyer,
//     or closing.
//   * Status moves only when the wholesaler changes it by hand.
//   * The Find Buyers & Funds panel per offer matches PUBLISHED
//     buy boxes only (registered buyers/funds who opted in),
//     shows no contact details, and sends only through the
//     existing published-deal match-alert flow, user-tapped.
//   * The Realtor Foreclosure Desk below extends the Slice 135
//     realtor surface: reviewed agent pocket listings (published
//     deals, city/ZIP only) + labeled research link-outs to
//     Zillow / Realtor.com. Nothing is scraped or imported, no
//     realtor is invented, and no cold contact happens here.
//   * Rows are owner-only (migration 20261215194500, RLS
//     owner_id = auth.uid()). Before that migration is applied
//     the page says so plainly instead of breaking.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import {
  ACQUISITION_SOURCES,
  ACQUISITION_SOURCE_LABELS,
  ACQUISITION_STATUSES,
  ACQUISITION_STATUS_LABELS,
  createAcquisitionOffer,
  deleteAcquisitionOffer,
  loadMyAcquisitionOffers,
  setAcquisitionOfferStatus,
  type AcquisitionOffer,
  type AcquisitionSource,
  type AcquisitionStatus,
} from '../../lib/acquisition-offers';
import FindBuyersPanel from '../../components/FindBuyersPanel';
import OfferDocuments from '../../components/OfferDocuments';
import OfferValuation from '../../components/OfferValuation';
import ClosingTracker from '../../components/ClosingTracker';
import { buyerTotal, money as dealMoney } from '../../lib/deal-pricing';
import RealtorForeclosureDesk, { type AcquirePrefill } from '../../components/RealtorForeclosureDesk';
import ListingSourcesDesk from '../../components/ListingSourcesDesk';
import CreativeFinanceDesk from '../../components/CreativeFinanceDesk';

const money = (n: number | null | undefined): string =>
  n == null ? 'not provided' : `$${Math.round(n).toLocaleString()}`;

const inputStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  marginTop: 3,
  padding: 8,
  border: '1px solid #cbd5e1',
  borderRadius: 6,
  fontSize: 14,
  boxSizing: 'border-box',
};

const labelStyle: React.CSSProperties = { display: 'block', fontSize: 13, marginBottom: 10 };

function isMissingTable(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /does not exist|relation .* does not exist|PGRST205|column .* does not exist|PGRST204/i.test(msg);
}

export default function AcquirePage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [offers, setOffers] = useState<AcquisitionOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [docsId, setDocsId] = useState<string | null>(null);
  const [valId, setValId] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  // Add-offer form state. Every money field is a string that
  // starts EMPTY — blank converts to null on save, never to 0
  // and never to a suggested number.
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [zip, setZip] = useState('');
  const [county, setCounty] = useState('');
  const [source, setSource] = useState<AcquisitionSource>('manual');
  const [leadName, setLeadName] = useState('');
  const [realtorName, setRealtorName] = useState('');
  const [realtorEmail, setRealtorEmail] = useState('');
  const [realtorPhone, setRealtorPhone] = useState('');
  const [offerAmount, setOfferAmount] = useState('');
  const [arvLow, setArvLow] = useState('');
  const [arvHigh, setArvHigh] = useState('');
  const [repairs, setRepairs] = useState('');
  const [targetFee, setTargetFee] = useState('');
  const [notes, setNotes] = useState('');

  const load = async (uid: string) => {
    setLoading(true);
    try {
      const rows = await loadMyAcquisitionOffers(uid);
      setOffers(rows);
      setMissing(false);
    } catch (e) {
      if (isMissingTable(e)) {
        setMissing(true);
        setOffers([]);
      } else {
        setErr(e instanceof Error ? e.message : 'Your offers could not load.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!supabase) {
      setAuthChecked(true);
      setLoading(false);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      const uid = data.session?.user?.id || null;
      setUserId(uid);
      setAuthChecked(true);
      if (uid) {
        load(uid);
      } else {
        setLoading(false);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Prefill from the URL (another page — e.g. the operator's
  // Agent Pocket Listings table — links here with the listing's
  // location + realtor). Location and realtor fields ONLY: money
  // is never read from the URL, so a link can never carry a price
  // or a fee into this form.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const src = q.get('source');
    const prefill: AcquirePrefill = {
      source:
        src === 'realtor' || src === 'foreclosure' || src === 'pre_foreclosure' || src === 'manual'
          ? src
          : 'manual',
    };
    let any = false;
    const take = (key: string, set: (v: string) => void) => {
      const v = q.get(key);
      if (v && v.trim()) {
        set(v.trim());
        any = true;
      }
    };
    take('address', setAddress);
    take('city', setCity);
    take('state', (v) => setStateCode(v.toUpperCase().slice(0, 2)));
    take('zip', setZip);
    take('county', setCounty);
    take('realtor_name', setRealtorName);
    take('realtor_email', setRealtorEmail);
    take('realtor_phone', setRealtorPhone);
    take('lead_name', setLeadName);
    if (src) {
      setSource(prefill.source);
      any = true;
    }
    if (any) {
      setMsg('The form below was filled in from the listing you came from — location and source only. Every money field is still blank: those numbers are yours to type.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Prefill from the Realtor Foreclosure Desk on this page.
  // Location + source (+ realtor, when a real listing carries it)
  // only — never money.
  const applyPrefill = (p: AcquirePrefill) => {
    if (p.property_address !== undefined) setAddress(p.property_address);
    if (p.city !== undefined) setCity(p.city);
    if (p.state !== undefined) setStateCode(p.state.toUpperCase().slice(0, 2));
    if (p.zip !== undefined) setZip(p.zip);
    if (p.county !== undefined) setCounty(p.county);
    if (p.realtor_name !== undefined) setRealtorName(p.realtor_name);
    if (p.realtor_email !== undefined) setRealtorEmail(p.realtor_email);
    if (p.realtor_phone !== undefined) setRealtorPhone(p.realtor_phone);
    setSource(p.source);
    setErr('');
    setMsg(
      userId
        ? 'The form below was filled in from that listing — location and source only. A published deal never carries a street address or the agent’s contact, so those stay blank for you to fill in. Every money field is blank too: those numbers are yours to type.'
        : 'Sign in first — then the form below keeps this listing’s location and source. Money is never pre-filled.'
    );
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const parseMoney = (v: string, label: string): number | null => {
    if (v.trim() === '') return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) {
      throw new Error(`${label} must be a number of 0 or more, or left blank.`);
    }
    return n;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    setErr('');
    setMsg('');
    if (!address.trim() && !city.trim() && !zip.trim()) {
      setErr('Add the property address, or at least the city or ZIP.');
      return;
    }
    if (stateCode.trim() !== '' && !/^[A-Za-z]{2}$/.test(stateCode.trim())) {
      setErr('State must be exactly 2 letters.');
      return;
    }
    if (realtorEmail.trim() !== '' && !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(realtorEmail.trim())) {
      setErr('Realtor email does not look like an email address — fix it or leave it blank.');
      return;
    }
    setBusy(true);
    try {
      const row = await createAcquisitionOffer(userId, {
        property_address: address,
        city,
        state: stateCode,
        zip,
        county,
        source,
        lead_name: leadName,
        realtor_name: realtorName,
        realtor_email: realtorEmail,
        realtor_phone: realtorPhone,
        offer_amount: parseMoney(offerAmount, 'Offer amount'),
        arv_low: parseMoney(arvLow, 'ARV low'),
        arv_high: parseMoney(arvHigh, 'ARV high'),
        repairs_estimate: parseMoney(repairs, 'Repairs estimate'),
        target_assignment_fee: parseMoney(targetFee, 'Target assignment fee'),
        notes,
      });
      setOffers((prev) => [row, ...prev]);
      setAddress(''); setCity(''); setStateCode(''); setZip(''); setCounty('');
      setSource('manual'); setLeadName(''); setRealtorName(''); setRealtorEmail(''); setRealtorPhone('');
      setOfferAmount(''); setArvLow(''); setArvHigh(''); setRepairs(''); setTargetFee(''); setNotes('');
      setMsg('Offer saved as a draft. Move its status by hand as it progresses — nothing here changes or sends on its own.');
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'The offer could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (offer: AcquisitionOffer, status: AcquisitionStatus) => {
    if (!userId || !offer.id) return;
    setStatusBusyId(offer.id);
    setErr('');
    try {
      const updated = await setAcquisitionOfferStatus(userId, offer.id, status);
      setOffers((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'The status could not be changed.');
    } finally {
      setStatusBusyId(null);
    }
  };

  const remove = async (offer: AcquisitionOffer) => {
    if (!userId || !offer.id) return;
    try {
      await deleteAcquisitionOffer(userId, offer.id);
      setOffers((prev) => prev.filter((o) => o.id !== offer.id));
      setConfirmDeleteId(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'The offer could not be deleted.');
    }
  };

  const replaceOffer = (updated: AcquisitionOffer) => {
    setOffers((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
  };

  const countFor = (s: AcquisitionStatus) => offers.filter((o) => (o.status || 'draft') === s).length;

  return (
    <main style={{ maxWidth: 860, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif', background: '#0f172a', color: '#e2e8f0', minHeight: '100vh' }}>
      <p style={{ fontSize: 13 }}>
        <Link href="/" style={{ color: '#93c5fd' }}>← WholesalingOS home</Link> ·{' '}
        <Link href="/deals" style={{ color: '#93c5fd' }}>Off-market deals</Link> ·{' '}
        <Link href="/buyers" style={{ color: '#93c5fd' }}>Cash Buyers</Link> ·{' '}
        <Link href="/#signin" style={{ color: '#93c5fd' }}>Sign in</Link>
      </p>
      <h1 style={{ fontSize: 26, margin: '8px 0 4px' }}>Acquisition Desk — Offers You Make</h1>
      <p style={{ fontSize: 14, color: '#cbd5e1', marginTop: 0, maxWidth: 720 }}>
        Track the offers you make on distressed properties — foreclosure, pre-foreclosure, realtor pocket listings,
        and your own finds — from first draft to assigned or closed. When an offer is accepted, find the registered
        cash buyers and funds whose published buy boxes match, and send the deal to the ones who opted in. Nothing
        here promises a buyer, a fee, or a closing: every number on this page is one you typed.
      </p>

      {!authChecked ? (
        <p style={{ fontSize: 14, color: '#cbd5e1' }}>Loading…</p>
      ) : !userId ? (
        <div style={{ background: '#fff', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16, fontSize: 14 }}>
          <strong>Sign in to use your Acquisition Desk.</strong>
          <p style={{ color: '#475569', margin: '6px 0 0' }}>
            Your offers are private to your account — nobody else can see them.{' '}
            <Link href="/#signin" style={{ color: '#1d4ed8', fontWeight: 700 }}>
              Sign in
            </Link>{' '}
            or{' '}
            <Link href="/join" style={{ color: '#1d4ed8', fontWeight: 700 }}>
              join
            </Link>
            . The Realtor Foreclosure Desk below works without an account — it only reads published deals and
            builds research links.
          </p>
        </div>
      ) : missing ? (
        <p style={{ fontSize: 14, color: '#cbd5e1' }}>
          The Acquisition Desk is not set up yet — run migration 20261215194500_slice149_acquisition_pipeline.sql,
          then reload.
        </p>
      ) : (
        <>
          {err && <p style={{ color: '#fca5a5', fontSize: 13.5 }}>{err}</p>}
          {msg && <p style={{ color: '#6ee7b7', fontSize: 13.5 }}>{msg}</p>}

          <form ref={formRef} onSubmit={submit} style={{ background: '#fff', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16, scrollMarginTop: 16 }}>
            <h2 style={{ fontSize: 17, margin: '0 0 10px' }}>Add an offer</h2>
            <label style={labelStyle}>
              Property street address (optional — leave blank if you only have the area)
              <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Property street address" style={inputStyle} />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10 }}>
              <label style={labelStyle}>
                City
                <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" style={inputStyle} />
              </label>
              <label style={labelStyle}>
                State (2 letters)
                <input
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value.toUpperCase().replace(/[^A-Za-z]/g, '').slice(0, 2))}
                  placeholder="FL"
                  maxLength={2}
                  style={inputStyle}
                />
              </label>
              <label style={labelStyle}>
                ZIP
                <input value={zip} onChange={(e) => setZip(e.target.value)} placeholder="ZIP code" style={inputStyle} />
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={labelStyle}>
                County
                <input value={county} onChange={(e) => setCounty(e.target.value)} placeholder="County" style={inputStyle} />
              </label>
              <label style={labelStyle}>
                Source
                <select value={source} onChange={(e) => setSource(e.target.value as AcquisitionSource)} style={inputStyle}>
                  {ACQUISITION_SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {ACQUISITION_SOURCE_LABELS[s]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label style={labelStyle}>
              Seller / lead name (optional — your private note, never published)
              <input value={leadName} onChange={(e) => setLeadName(e.target.value)} placeholder="Lead name" style={inputStyle} />
            </label>
            {source === 'realtor' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                <label style={labelStyle}>
                  Realtor name (optional)
                  <input value={realtorName} onChange={(e) => setRealtorName(e.target.value)} placeholder="Realtor name" style={inputStyle} />
                </label>
                <label style={labelStyle}>
                  Realtor email (optional)
                  <input type="email" value={realtorEmail} onChange={(e) => setRealtorEmail(e.target.value)} placeholder="Realtor email" style={inputStyle} />
                </label>
                <label style={labelStyle}>
                  Realtor phone (optional)
                  <input type="tel" value={realtorPhone} onChange={(e) => setRealtorPhone(e.target.value)} placeholder="Realtor phone" style={inputStyle} />
                </label>
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <label style={labelStyle}>
                Your offer amount ($)
                <input type="number" min={0} step="any" value={offerAmount} onChange={(e) => setOfferAmount(e.target.value)} placeholder="Offer amount" style={inputStyle} />
              </label>
              <label style={labelStyle}>
                ARV low ($)
                <input type="number" min={0} step="any" value={arvLow} onChange={(e) => setArvLow(e.target.value)} placeholder="ARV low" style={inputStyle} />
              </label>
              <label style={labelStyle}>
                ARV high ($)
                <input type="number" min={0} step="any" value={arvHigh} onChange={(e) => setArvHigh(e.target.value)} placeholder="ARV high" style={inputStyle} />
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={labelStyle}>
                Repairs estimate ($)
                <input type="number" min={0} step="any" value={repairs} onChange={(e) => setRepairs(e.target.value)} placeholder="Repairs estimate" style={inputStyle} />
              </label>
              <label style={labelStyle}>
                Your target assignment fee ($)
                <input type="number" min={0} step="any" value={targetFee} onChange={(e) => setTargetFee(e.target.value)} placeholder="Target assignment fee" style={inputStyle} />
              </label>
            </div>
            <p style={{ fontSize: 12, color: '#475569', margin: '-4px 0 10px' }}>
              The target assignment fee is your own target, typed by you. The platform does not set it, suggest a
              number, or promise you will earn it — what a property actually earns depends on the deal you negotiate
              and the buyer who closes.
            </p>
            <label style={labelStyle}>
              Notes (optional)
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Anything you want to remember about this offer" style={inputStyle} />
            </label>
            <button
              type="submit"
              disabled={busy}
              style={{ padding: '10px 18px', borderRadius: 8, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, cursor: busy ? 'wait' : 'pointer' }}
            >
              {busy ? 'Saving…' : 'Save offer as draft'}
            </button>
          </form>

          <h2 style={{ fontSize: 19, margin: '22px 0 4px' }}>Your offers</h2>
          {offers.length > 0 && (
            <p style={{ fontSize: 12.5, color: '#94a3b8', margin: '0 0 10px' }}>
              {ACQUISITION_STATUSES.map((s) => `${ACQUISITION_STATUS_LABELS[s]}: ${countFor(s)}`).join(' · ')}
            </p>
          )}
          {loading ? (
            <p style={{ fontSize: 14, color: '#cbd5e1' }}>Loading your offers…</p>
          ) : offers.length === 0 ? (
            <p style={{ fontSize: 14, color: '#cbd5e1' }}>
              No offers yet. Add your first one above, or start one from the Realtor Foreclosure Desk below.
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {offers.map((o) => {
                const status = (o.status || 'draft') as AcquisitionStatus;
                const expanded = expandedId === o.id;
                const docsOpen = docsId === o.id;
                const valOpen = valId === o.id;
                const closingOpen = closingId === o.id;
                const endTotal = buyerTotal(o);
                return (
                  <div key={o.id} style={{ background: '#fff', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: 10, padding: 14 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                      <strong style={{ fontSize: 15.5 }}>
                        {o.property_address || `${o.city || '—'}, ${o.state || ''} ${o.zip || ''}`}
                      </strong>
                      <span style={{ fontSize: 11.5, fontWeight: 700, background: '#0f172a', color: '#fff', borderRadius: 999, padding: '2px 8px' }}>
                        {ACQUISITION_STATUS_LABELS[status]}
                      </span>
                      <span style={{ fontSize: 12, color: '#64748b' }}>
                        {ACQUISITION_SOURCE_LABELS[(o.source || 'manual') as AcquisitionSource]}
                        {o.county ? ` · ${o.county}` : ''}
                      </span>
                    </div>
                    <p style={{ fontSize: 13, color: '#475569', margin: '6px 0 0' }}>
                      Offer {money(o.offer_amount)} · ARV {money(o.arv_low)}
                      {o.arv_high != null && o.arv_high !== o.arv_low ? ` – ${money(o.arv_high)}` : ''} · Repairs{' '}
                      {money(o.repairs_estimate)} · Your target fee {money(o.target_assignment_fee)}
                      {o.lead_name ? ` · Lead: ${o.lead_name}` : ''}
                      {o.realtor_name ? ` · Realtor: ${o.realtor_name}` : ''}
                    </p>
                    <p style={{ fontSize: 13, color: '#475569', margin: '4px 0 0' }}>
                      Contract price: {dealMoney(o.offer_amount) ?? 'not typed yet'} · Assignment fee:{' '}
                      {dealMoney(o.target_assignment_fee) ?? 'not typed yet'} · End buyer pays:{' '}
                      {endTotal != null ? dealMoney(endTotal) : 'not typed yet'}
                    </p>
                    {o.notes && <p style={{ fontSize: 13, color: '#475569', margin: '4px 0 0' }}>{o.notes}</p>}
                    {o.listing_url && (
                      <p style={{ fontSize: 13, margin: '4px 0 0' }}>
                        <a href={o.listing_url} target="_blank" rel="noreferrer" style={{ color: '#1d4ed8', fontWeight: 700 }}>
                          View listing ↗
                        </a>
                      </p>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 10 }}>
                      <label style={{ fontSize: 12.5, color: '#475569' }}>
                        Status{' '}
                        <select
                          value={status}
                          disabled={statusBusyId === o.id}
                          onChange={(e) => changeStatus(o, e.target.value as AcquisitionStatus)}
                          style={{ padding: 6, border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }}
                        >
                          {ACQUISITION_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {ACQUISITION_STATUS_LABELS[s]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : o.id || null)}
                        style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #0f172a', background: expanded ? '#0f172a' : '#fff', color: expanded ? '#fff' : '#0f172a', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
                      >
                        {expanded ? 'Hide buyers & funds' : 'Find buyers & funds'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDocsId(docsOpen ? null : o.id || null)}
                        style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #0f172a', background: docsOpen ? '#0f172a' : '#fff', color: docsOpen ? '#fff' : '#0f172a', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
                      >
                        {docsOpen ? 'Hide papers' : 'Under Contract Kit'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setValId(valOpen ? null : o.id || null)}
                        style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #0f172a', background: valOpen ? '#0f172a' : '#fff', color: valOpen ? '#fff' : '#0f172a', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
                      >
                        {valOpen ? 'Hide value & worksheet' : 'Value & worksheet'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setClosingId(closingOpen ? null : o.id || null)}
                        style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #0f172a', background: closingOpen ? '#0f172a' : '#fff', color: closingOpen ? '#fff' : '#0f172a', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
                      >
                        {closingOpen ? 'Hide closing tracker' : 'Closing tracker'}
                      </button>
                      {confirmDeleteId === o.id ? (
                        <>
                          <span style={{ fontSize: 12.5, color: '#b91c1c' }}>Delete this offer?</span>
                          <button
                            type="button"
                            onClick={() => remove(o)}
                            style={{ padding: '7px 12px', borderRadius: 8, border: 'none', background: '#b91c1c', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
                          >
                            Confirm delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#0f172a', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
                          >
                            Keep it
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(o.id || null)}
                          style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #fecaca', background: '#fff', color: '#b91c1c', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                    {expanded && userId && (
                      <FindBuyersPanel offer={o} userId={userId} onOfferUpdated={replaceOffer} />
                    )}
                    {docsOpen && userId && <OfferDocuments offer={o} userId={userId} onOfferUpdated={replaceOffer} />}
                    {valOpen && userId && (
                      <OfferValuation offer={o} userId={userId} onOfferUpdated={replaceOffer} />
                    )}
                    {closingOpen && userId && (
                      <ClosingTracker offer={o} userId={userId} onOfferUpdated={replaceOffer} />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      <CreativeFinanceDesk />

      <RealtorForeclosureDesk onStartOffer={applyPrefill} />

      <ListingSourcesDesk
        userId={userId}
        onOfferSaved={(row) => {
          setOffers((prev) => [row, ...prev]);
          setMsg('Listing saved to your Acquisition Desk as a draft — every money field is blank for you to fill in yourself.');
        }}
      />
    </main>
  );
}
