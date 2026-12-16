'use client';

// Slice 154 — Value & worksheet for one acquisition offer.
//
// Two sections, two very different rules:
//
//   Section A — Value estimate (RentCast AVM). DISPLAY ONLY.
//   The wholesaler taps to pull an automated estimate + range +
//   comparable listings for the offer's own property address,
//   on their OWN RentCast key (BYOK, via /api/listings/value).
//   The estimate is a model output: the panel labels it
//   "not an appraisal, and not your ARV" and it is NEVER
//   written into the offer — no state from this section is
//   passed to any save. The wholesaler's ARV stays the number
//   they type.
//
//   Section B — Offer worksheet. The wholesaler's own ARV math:
//   Maximum offer = ARV × percent − repairs − their assignment
//   fee. The inputs start from the offer's OWN saved numbers
//   (arv_high, repairs_estimate, target_assignment_fee) when
//   those were already typed; the percent always starts blank
//   because it is stored nowhere. There is NO default percent
//   and NO suggested fee anywhere in this component. The
//   computed line appears only when all four numbers are
//   present and valid, and "Save as my offer numbers" is the
//   only write in this file: it saves the worksheet's four
//   numbers back to the offer through the existing
//   lib/acquisition-offers update, with offer_amount set to the
//   computed maximum — stated plainly in the helper text
//   before the wholesaler taps it.

import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { updateAcquisitionOffer, type AcquisitionOffer } from '../lib/acquisition-offers';
import { money } from '../lib/deal-pricing';
import type {
  RentCastComparable,
  RentCastSubjectProperty,
  RentCastValueEstimate,
} from '../lib/listing-sources';

interface ValuePayload {
  ok?: boolean;
  verified?: boolean;
  code?: string;
  error?: string;
  estimate?: RentCastValueEstimate;
  subject?: RentCastSubjectProperty;
  comparables?: RentCastComparable[];
}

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

const clean = (v: string | null | undefined): string => (v || '').trim();

// Signed display for the worksheet result: a negative maximum
// is shown as-is (with the plain note next to it), never
// rounded away or hidden.
const fmtSigned = (n: number): string =>
  n < 0 ? `-$${Math.abs(Math.round(n)).toLocaleString()}` : `$${Math.round(n).toLocaleString()}`;

function subjectFacts(s: RentCastSubjectProperty): string {
  const bits: string[] = [];
  if (s.propertyType) bits.push(s.propertyType);
  if (s.bedrooms != null) bits.push(`${s.bedrooms} bed`);
  if (s.bathrooms != null) bits.push(`${s.bathrooms} bath`);
  if (s.squareFootage != null) bits.push(`${s.squareFootage.toLocaleString()} sq ft`);
  if (s.yearBuilt != null) bits.push(`built ${s.yearBuilt}`);
  const sale: string[] = [];
  if (s.lastSaleDate) sale.push(s.lastSaleDate.slice(0, 10));
  if (s.lastSalePrice != null) sale.push(`for ${money(s.lastSalePrice)}`);
  if (sale.length) bits.push(`last sold ${sale.join(' ')}`);
  return bits.join(' · ');
}

function compFacts(c: RentCastComparable): string {
  const bits: string[] = [];
  if (c.bedrooms != null) bits.push(`${c.bedrooms} bed`);
  if (c.bathrooms != null) bits.push(`${c.bathrooms} bath`);
  if (c.squareFootage != null) bits.push(`${c.squareFootage.toLocaleString()} sq ft`);
  if (c.yearBuilt != null) bits.push(`built ${c.yearBuilt}`);
  if (c.daysOnMarket != null) bits.push(`${c.daysOnMarket} days on market`);
  if (c.distance != null) bits.push(`${c.distance.toFixed(2)} mi away`);
  return bits.join(' · ');
}

export default function OfferValuation({
  offer,
  userId,
  onOfferUpdated,
}: {
  offer: AcquisitionOffer;
  userId: string;
  onOfferUpdated?: (row: AcquisitionOffer) => void;
}) {
  // ---- Section A: the estimate pull (display only) ----
  const [pulling, setPulling] = useState(false);
  const [pullErr, setPullErr] = useState('');
  const [notConnected, setNotConnected] = useState(false);
  const [estimate, setEstimate] = useState<RentCastValueEstimate | null>(null);
  const [subject, setSubject] = useState<RentCastSubjectProperty | null>(null);
  const [comparables, setComparables] = useState<RentCastComparable[]>([]);

  const street = clean(offer.property_address);
  const cityState = [clean(offer.city), clean(offer.state)].filter(Boolean).join(', ');
  const tail = [cityState, clean(offer.zip)].filter(Boolean).join(' ');
  const fullAddress = tail ? `${street}, ${tail}` : street;

  const pullEstimate = async () => {
    setPullErr('');
    setNotConnected(false);
    if (!supabase) {
      setPullErr('Supabase is not configured on this deployment — estimates cannot be pulled.');
      return;
    }
    setPulling(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error('Could not confirm your signed-in session — sign in again and retry.');
      const res = await fetch('/api/listings/value', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ address: fullAddress }),
      });
      const payload = (await res.json().catch(() => null)) as ValuePayload | null;
      if (!res.ok || !payload || payload.ok !== true) {
        if (payload?.code === 'not_connected') {
          setNotConnected(true);
          return;
        }
        throw new Error(payload?.error || `Value estimate failed (${res.status}).`);
      }
      setEstimate(payload.estimate || null);
      setSubject(payload.subject || null);
      setComparables(Array.isArray(payload.comparables) ? payload.comparables : []);
    } catch (ex) {
      setPullErr(ex instanceof Error ? ex.message : 'The value estimate failed.');
    } finally {
      setPulling(false);
    }
  };

  // ---- Section B: the worksheet (the only write) ----
  // Inputs start from the offer's OWN saved numbers when typed;
  // the percent starts blank — it is stored nowhere and is
  // never defaulted here.
  const [wsArv, setWsArv] = useState(offer.arv_high != null ? String(offer.arv_high) : '');
  const [wsPct, setWsPct] = useState('');
  const [wsRepairs, setWsRepairs] = useState(offer.repairs_estimate != null ? String(offer.repairs_estimate) : '');
  const [wsFee, setWsFee] = useState(offer.target_assignment_fee != null ? String(offer.target_assignment_fee) : '');
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const parseField = (v: string): number | null => {
    if (v.trim() === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const arv = parseField(wsArv);
  const pct = parseField(wsPct);
  const repairs = parseField(wsRepairs);
  const fee = parseField(wsFee);
  const worksheetValid =
    arv != null && arv > 0 && pct != null && pct > 0 && pct <= 100 && repairs != null && repairs >= 0 && fee != null && fee >= 0;
  const maxOffer = worksheetValid ? (arv * pct) / 100 - repairs - fee : null;
  const anyTyped = wsArv.trim() !== '' || wsPct.trim() !== '' || wsRepairs.trim() !== '' || wsFee.trim() !== '';
  // Offer amounts are never negative anywhere on this platform
  // (the offer form and lib/acquisition-offers both hold money
  // at 0 or more), so a negative maximum is shown as-is with
  // its note but cannot be saved as an offer amount.
  const saveBlocked = saving || maxOffer == null || maxOffer < 0;

  const saveWorksheet = async () => {
    if (!offer.id || saveBlocked || arv == null || repairs == null || fee == null || maxOffer == null) return;
    setSaveErr('');
    setSavedMsg('');
    setSaving(true);
    try {
      const updated = await updateAcquisitionOffer(userId, offer.id, {
        arv_high: arv,
        repairs_estimate: repairs,
        target_assignment_fee: fee,
        offer_amount: maxOffer,
      });
      onOfferUpdated?.(updated);
      setSavedMsg('Saved to your offer.');
    } catch (ex) {
      setSaveErr(ex instanceof Error ? ex.message : 'The worksheet numbers could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ borderTop: '1px solid #e2e8f0', marginTop: 12, paddingTop: 12 }}>
      <h4 style={{ fontSize: 15, margin: '0 0 4px' }}>Value &amp; worksheet — your numbers, checked</h4>
      <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 12px' }}>
        An automated value estimate with comparable listings, pulled on your own data key — then your own offer
        worksheet. The estimate never fills in any number for you: your ARV and your offer stay the numbers you
        type.
      </p>

      <h5 style={{ fontSize: 13.5, margin: '0 0 6px' }}>Value estimate (RentCast)</h5>
      {!street ? (
        <p style={{ fontSize: 13, color: '#475569', margin: '0 0 14px' }}>
          Add the property&apos;s street address on the offer to pull a value estimate.
        </p>
      ) : (
        <div style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              onClick={pullEstimate}
              disabled={pulling}
              style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#0f172a', color: '#fff', fontWeight: 700, cursor: pulling ? 'wait' : 'pointer', fontSize: 13 }}
            >
              {pulling ? 'Pulling…' : 'Pull value estimate (RentCast)'}
            </button>
            <span style={{ fontSize: 12.5, color: '#475569' }}>Each pull uses one of your RentCast requests.</span>
          </div>
          {notConnected && (
            <p style={{ fontSize: 13, color: '#92400e', margin: '8px 0 0' }}>
              Add your RentCast key in My Providers to pull estimates.
            </p>
          )}
          {pullErr && <p style={{ fontSize: 13, color: '#b91c1c', margin: '8px 0 0' }}>{pullErr}</p>}
          {estimate && (
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, marginTop: 10, background: '#f8fafc' }}>
              <p style={{ fontSize: 15, margin: '0 0 2px' }}>
                <strong>RentCast estimate: {money(estimate.price) ?? 'not provided'}</strong>
                {estimate.priceRangeLow != null && estimate.priceRangeHigh != null && (
                  <span style={{ fontSize: 13, color: '#475569' }}>
                    {' '}
                    · Range: {money(estimate.priceRangeLow)} – {money(estimate.priceRangeHigh)}
                  </span>
                )}
              </p>
              <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 8px' }}>
                Automated estimate from RentCast — not an appraisal, and not your ARV. Your ARV stays the number
                you type.
              </p>
              {subject && subjectFacts(subject) && (
                <p style={{ fontSize: 13, color: '#334155', margin: '0 0 8px' }}>
                  {subject.formattedAddress ? `${subject.formattedAddress} — ` : ''}
                  {subjectFacts(subject)}
                </p>
              )}
              {comparables.length > 0 ? (
                <>
                  <p style={{ fontSize: 12.5, fontWeight: 700, color: '#334155', margin: '0 0 6px' }}>
                    Comparable listings ({comparables.length})
                  </p>
                  <div style={{ display: 'grid', gap: 8 }}>
                    {comparables.map((c, i) => (
                      <div key={i} style={{ borderTop: '1px solid #e2e8f0', paddingTop: 6 }}>
                        <p style={{ fontSize: 13, margin: 0 }}>
                          <strong>{c.formattedAddress || 'Address not provided'}</strong> ·{' '}
                          {c.price != null ? money(c.price) : 'price not provided'}
                          {c.status ? ` · ${c.status}` : ''}
                          {c.listingType ? ` · ${c.listingType}` : ''}
                        </p>
                        {compFacts(c) && (
                          <p style={{ fontSize: 12.5, color: '#475569', margin: '2px 0 0' }}>{compFacts(c)}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p style={{ fontSize: 12.5, color: '#475569', margin: 0 }}>
                  RentCast returned no comparable listings for this property.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <h5 style={{ fontSize: 13.5, margin: '0 0 6px' }}>Offer worksheet — your numbers</h5>
      <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 8px' }}>
        The standard wholesaler check, run on numbers you type: maximum offer = ARV × your percent − repairs −
        your assignment fee. The percent is yours — this worksheet never picks one for you.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, maxWidth: 560 }}>
        <label style={labelStyle}>
          ARV ($)
          <input type="number" min={0} step="any" value={wsArv} onChange={(e) => setWsArv(e.target.value)} placeholder="ARV" style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Percent of ARV (%)
          <input type="number" min={0} step="any" value={wsPct} onChange={(e) => setWsPct(e.target.value)} placeholder="Percent" style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Repairs ($)
          <input type="number" min={0} step="any" value={wsRepairs} onChange={(e) => setWsRepairs(e.target.value)} placeholder="Repairs" style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Your assignment fee ($)
          <input type="number" min={0} step="any" value={wsFee} onChange={(e) => setWsFee(e.target.value)} placeholder="Your assignment fee" style={inputStyle} />
        </label>
      </div>
      {maxOffer != null ? (
        <p style={{ fontSize: 14, margin: '2px 0 8px' }}>
          <strong>
            Maximum offer = ARV × {pct}% − repairs − your fee = {fmtSigned(maxOffer)}
          </strong>
          {maxOffer < 0 && (
            <span style={{ display: 'block', fontSize: 12.5, color: '#b91c1c', fontWeight: 400, marginTop: 2 }}>
              That math comes out negative — on these numbers the deal does not work at that fee.
            </span>
          )}
        </p>
      ) : (
        anyTyped && (
          <p style={{ fontSize: 12.5, color: '#475569', margin: '2px 0 8px' }}>
            Fill in all four with valid numbers to see the maximum offer.
          </p>
        )
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <button
          type="button"
          onClick={saveWorksheet}
          disabled={saveBlocked}
          style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, cursor: saveBlocked ? 'not-allowed' : 'pointer', opacity: saveBlocked ? 0.5 : 1, fontSize: 13 }}
        >
          {saving ? 'Saving…' : 'Save as my offer numbers'}
        </button>
        <span style={{ fontSize: 12.5, color: '#475569' }}>
          Saving writes these numbers onto this offer — and your offer amount becomes the maximum offer above.
        </span>
      </div>
      {saveErr && <p style={{ fontSize: 12.5, color: '#b91c1c', margin: '8px 0 0' }}>{saveErr}</p>}
      {savedMsg && <p style={{ fontSize: 12.5, color: '#0f766e', margin: '8px 0 0' }}>{savedMsg}</p>}
    </div>
  );
}
