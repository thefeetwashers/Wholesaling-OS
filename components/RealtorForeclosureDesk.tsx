'use client';

// Slice 149 — Realtor Foreclosure Desk, on the Acquisition Desk
// (/acquire). It EXTENDS the Slice 135 realtor surface
// (realtor_pocket_listings + /agents + the operator's promote
// step) — it is not a parallel system:
//
//   * Agent-posted listings a wholesaler can act on are the ones
//     that went through the existing review: an agent submits a
//     pocket listing on /agents, the operator approves it, and it
//     is published to /deals with city/ZIP only. This desk lists
//     those published deals (identified by the exact note the
//     promote step writes) — nothing unreviewed is shown, and the
//     street address, the agent's contact, and the commission are
//     never published, here or anywhere.
//   * Research link-outs to Zillow and Realtor.com foreclosure
//     search, built from a ZIP or a city/state the wholesaler
//     types. Link-out ONLY: these open their sites in a new tab.
//     Nothing is scraped, imported, or copied from them, and no
//     listing from those sites is ever shown as ours.
//   * Contacting a realtor happens only through the existing
//     flows: the agent registered on /agents, and the deal page's
//     Respond flow shares contact details only when BOTH sides
//     opt in. There is no cold-email list and no invented realtor
//     anywhere in this desk.
//   * "Start an acquisition offer" prefills the offer form with
//     the location and the 'realtor' source ONLY — never money,
//     and never an address or agent contact (published deals do
//     not carry them; the wholesaler fills those in from their
//     own conversation with the agent).
//   * Slice 177 (P-WHO-2) adds the research return leg: a
//     "Found one out there?" form where the wholesaler types
//     the address THEY verified on the research sites and
//     starts the offer with it (source 'foreclosure', location
//     from the desk's own search fields). The address is
//     user-typed — still nothing is read off those sites.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase, supabaseConfigured } from '../lib/supabase';

// The prefill the desk hands to the Acquisition Desk's offer
// form. Location + source only — money is never prefilled, and
// the realtor fields are set only when a real listing actually
// carries them (published deals never do).
export interface AcquirePrefill {
  property_address?: string;
  city?: string;
  state?: string;
  zip?: string;
  county?: string;
  source: 'realtor' | 'foreclosure' | 'pre_foreclosure' | 'manual';
  realtor_name?: string;
  realtor_email?: string;
  realtor_phone?: string;
}

interface AgentDeal {
  id: string;
  city: string | null;
  state: string | null;
  zip: string | null;
  county: string | null;
  property_type: string | null;
  asking_price: number | null;
  arv_low: number | null;
  arv_high: number | null;
  created_at: string;
}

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

// Zillow foreclosure search for a city/state:
//   zillow.com/{city}-{st}/foreclosure/
// and for a ZIP: zillow.com/homes/foreclosure/{zip}_rb/
function zillowForeclosureUrl(city: string, state: string, zip: string): string | null {
  const z = zip.trim();
  const c = city.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const s = state.trim().toLowerCase();
  if (c && /^[a-z]{2}$/.test(s)) return `https://www.zillow.com/${c}-${s}/foreclosure/`;
  if (/^\d{5}$/.test(z)) return `https://www.zillow.com/homes/foreclosure/${z}_rb/`;
  return null;
}

// Realtor.com foreclosure search for a city/state:
//   realtor.com/realestateandhomes-search/{City}_{ST}/show-foreclosure
// and for a ZIP: realtor.com/realestateandhomes-search/{zip}/show-foreclosure
function realtorForeclosureUrl(city: string, state: string, zip: string): string | null {
  const z = zip.trim();
  const c = city
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w))
    .join('-');
  const s = state.trim().toUpperCase();
  if (c && /^[A-Z]{2}$/.test(s)) return `https://www.realtor.com/realestateandhomes-search/${c}_${s}/show-foreclosure`;
  if (/^\d{5}$/.test(z)) return `https://www.realtor.com/realestateandhomes-search/${z}/show-foreclosure`;
  return null;
}

export default function RealtorForeclosureDesk({
  onStartOffer,
}: {
  onStartOffer: (prefill: AcquirePrefill) => void;
}) {
  const [zip, setZip] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  // Slice 177 — the research return leg (P-WHO-2): the address
  // of a property found on the research sites, typed by the
  // wholesaler (starts EMPTY — nothing is ever read off those
  // sites) and handed to the offer form through the desk's own
  // onStartOffer prefill.
  const [foundAddress, setFoundAddress] = useState('');
  const [deals, setDeals] = useState<AgentDeal[] | null>(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!supabaseConfigured || !supabase) {
      setDeals([]);
      return;
    }
    let cancelled = false;
    // The promote step (components/RealtorPocketListings.tsx)
    // writes exactly this note on every deal it publishes — that
    // note is how a published deal is known to have come from a
    // licensed agent's pocket listing.
    supabase
      .from('published_deals')
      .select('id, city, state, zip, county, property_type, asking_price, arv_low, arv_high, created_at')
      .eq('published', true)
      .ilike('notes', '%pocket listing via licensed agent%')
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setLoadError('Agent-posted listings could not load right now.');
          setDeals([]);
          return;
        }
        setDeals((data || []) as AgentDeal[]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const zillowUrl = zillowForeclosureUrl(city, stateCode, zip);
  const realtorUrl = realtorForeclosureUrl(city, stateCode, zip);

  const linkBtn: React.CSSProperties = {
    display: 'inline-block',
    padding: '8px 14px',
    borderRadius: 8,
    background: '#0f172a',
    color: '#fff',
    fontWeight: 700,
    fontSize: 13,
    textDecoration: 'none',
  };

  return (
    <section style={{ background: '#fff', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16, marginTop: 20 }}>
      <h2 style={{ fontSize: 19, margin: '0 0 4px' }}>Realtor Foreclosure Desk</h2>
      <p style={{ fontSize: 13.5, color: '#475569', margin: '0 0 14px' }}>
        Two ways to work foreclosure and pre-foreclosure properties with realtors: research them on Zillow and
        Realtor.com (their sites, their listings), and work the pocket listings licensed agents posted here on
        WholesalingOS. Agents register and post on{' '}
        <Link href="/agents" style={{ color: '#1d4ed8', fontWeight: 700 }}>
          /agents
        </Link>
        ; an agent&apos;s contact details are never published — reach an agent through a deal&apos;s Respond button,
        where contact is shared only when both sides opt in.
      </p>

      <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>Research foreclosures by area</h3>
      <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 8px' }}>
        Type a ZIP, or a city and state. These are research links — they open Zillow and Realtor.com foreclosure
        search in a new tab. Nothing is copied or imported from those sites; when you find one, come back and
        start your offer with it below — you verify what you found, and the address you type is the only thing
        that carries over.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 1fr', gap: 10, maxWidth: 560 }}>
        <label style={{ fontSize: 13 }}>
          ZIP
          <input value={zip} onChange={(e) => setZip(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))} placeholder="ZIP code" style={inputStyle} />
        </label>
        <label style={{ fontSize: 13 }}>
          City
          <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" style={inputStyle} />
        </label>
        <label style={{ fontSize: 13 }}>
          State
          <input
            value={stateCode}
            onChange={(e) => setStateCode(e.target.value.toUpperCase().replace(/[^A-Za-z]/g, '').slice(0, 2))}
            placeholder="FL"
            maxLength={2}
            style={inputStyle}
          />
        </label>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
        {zillowUrl ? (
          <a href={zillowUrl} target="_blank" rel="noreferrer" style={linkBtn}>
            Zillow foreclosure search ↗
          </a>
        ) : (
          <span style={{ ...linkBtn, background: '#e2e8f0', color: '#64748b' }}>Zillow foreclosure search ↗</span>
        )}
        {realtorUrl ? (
          <a href={realtorUrl} target="_blank" rel="noreferrer" style={linkBtn}>
            Realtor.com foreclosure search ↗
          </a>
        ) : (
          <span style={{ ...linkBtn, background: '#e2e8f0', color: '#64748b' }}>Realtor.com foreclosure search ↗</span>
        )}
        {!zillowUrl && !realtorUrl && (
          <span style={{ fontSize: 12.5, color: '#64748b', alignSelf: 'center' }}>
            Enter a 5-digit ZIP, or a city and a 2-letter state, to build the links.
          </span>
        )}
      </div>

      {/* Slice 177 — the return leg: a property found on the
          research sites starts its offer from here, through the
          same onStartOffer door the pocket listings use. */}
      <div style={{ marginTop: 12, borderTop: '1px solid #e2e8f0', paddingTop: 10 }}>
        <strong style={{ fontSize: 13.5 }}>Found one out there?</strong>
        <p style={{ fontSize: 12.5, color: '#475569', margin: '4px 0 8px' }}>
          Type the property&apos;s address as you verified it and start the offer — the address and the area
          above land in the offer form, marked as a foreclosure lead. Nothing is pulled from the research
          sites themselves, and no money is ever pre-filled.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <input
            value={foundAddress}
            onChange={(e) => setFoundAddress(e.target.value)}
            placeholder="Property address you found (e.g. 123 Main St)"
            style={{ ...inputStyle, flex: '1 1 260px', maxWidth: 420 }}
          />
          <button
            type="button"
            disabled={!foundAddress.trim()}
            onClick={() =>
              onStartOffer({
                property_address: foundAddress.trim(),
                city: city.trim() || undefined,
                state: stateCode.trim() || undefined,
                zip: zip.trim() || undefined,
                source: 'foreclosure',
              })
            }
            style={{ ...linkBtn, border: 'none', cursor: foundAddress.trim() ? 'pointer' : 'not-allowed', opacity: foundAddress.trim() ? 1 : 0.55 }}
          >
            Start an offer with this property
          </button>
        </div>
      </div>

      <h3 style={{ fontSize: 15, margin: '18px 0 6px' }}>Agent-posted pocket listings (live)</h3>
      <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 8px' }}>
        Pocket listings a licensed agent posted on /agents that were reviewed and published. City and ZIP only —
        a published deal never carries a street address or the agent&apos;s contact, so starting an offer fills in
        the location and the source, and the address and agent fields stay blank for you to fill from your own
        conversation with the agent. No money is ever pre-filled.
      </p>
      {loadError && <p style={{ fontSize: 13, color: '#b91c1c' }}>{loadError}</p>}
      {deals === null ? (
        <p style={{ fontSize: 13.5, color: '#475569' }}>Loading agent-posted listings…</p>
      ) : deals.length === 0 ? (
        <p style={{ fontSize: 13.5, color: '#475569' }}>
          No agent-posted listings are live right now. When an agent&apos;s pocket listing is approved, it appears
          here and on /deals.
        </p>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {deals.map((d) => (
            <div
              key={d.id}
              style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 12px', background: '#f8fafc', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}
            >
              <div style={{ flex: '1 1 220px' }}>
                <strong style={{ fontSize: 14 }}>
                  {d.city || '—'}, {d.state || ''} {d.zip || ''}
                  {d.county ? ` · ${d.county}` : ''}
                </strong>
                <p style={{ fontSize: 12.5, color: '#475569', margin: '3px 0 0' }}>
                  Asking {money(d.asking_price)} · ARV {money(d.arv_low)}
                  {d.arv_high != null && d.arv_high !== d.arv_low ? ` – ${money(d.arv_high)}` : ''}
                  {d.property_type ? ` · ${d.property_type}` : ''}
                </p>
              </div>
              <Link href={`/deals/${d.id}`} style={{ fontSize: 13, fontWeight: 700, color: '#1d4ed8' }}>
                View deal / Respond
              </Link>
              <button
                type="button"
                onClick={() =>
                  onStartOffer({
                    city: d.city || undefined,
                    state: d.state || undefined,
                    zip: d.zip || undefined,
                    county: d.county || undefined,
                    source: 'realtor',
                  })
                }
                style={{ padding: '8px 12px', borderRadius: 8, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
              >
                Start an acquisition offer
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
