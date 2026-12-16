'use client';

// Slice 150 — Deal Sources Desk, on the Acquisition Desk
// (/acquire): every legitimate way to find a home or a deal,
// gathered in one place.
//
//   * Listing sites (Zillow / Redfin / Realtor.com): research
//     LINK-OUTS only. Those sites do not allow any platform to
//     copy their listings, so nothing is scraped, fetched, or
//     imported from them — the buttons open their own
//     foreclosure search in a new tab, and a listing reaches
//     this desk only when the wholesaler saves it by hand
//     below.
//   * Government homes & auctions: HUD Home Store, Fannie Mae
//     HomePath, and the Broward County foreclosure calendar —
//     official public sources, linked as-is — plus the
//     platform's own Distressed Finder and Probate Leads,
//     linked, not rebuilt.
//   * Slice 153 — the government card grows into two sections
//     transcribed from the verified National Deal-Sources
//     Registry v1: "Government properties — federal programs"
//     (all 11 federal programs) and "Foreclosure & tax sales
//     by state" (Florida + the registry's 15 state systems),
//     with the honest coverage line under the state section.
//     A program or state links out ONLY where the registry
//     verified a URL; anything the registry flagged
//     unverified renders as plain text with no link. No URL
//     exists in these sections that is not in the registry.
//   * Save a listing you found: the wholesaler pastes the
//     listing link and the address THEY verified; the saved
//     acquisition offer starts with every money field blank.
//   * Listings pulled in for you (RentCast): BYOK. The
//     wholesaler's own RentCast key (saved encrypted in My
//     Providers) pulls active sale listings through
//     /api/listings/search. A saved key alone is NOT
//     "connected" — the status stays "awaiting verification"
//     until a real search succeeds (the Slice 134 BatchData
//     precedent). Prices shown are the sellers' LISTED asking
//     prices, labeled as such — never offer numbers. Saving a
//     pulled listing to the desk copies its address facts only;
//     every money field on the saved offer stays blank.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase, supabaseConfigured } from '../lib/supabase';
import {
  realtorForeclosureUrl,
  redfinStateForeclosureUrl,
  redfinZipForeclosureUrl,
  zillowForeclosureUrl,
  type RentCastListing,
} from '../lib/listing-sources';
import { COVERAGE, FEDERAL_PROGRAMS, STATE_SALE_SYSTEMS } from '../lib/national-sources';
import { createAcquisitionOffer, type AcquisitionOffer } from '../lib/acquisition-offers';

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

const cardStyle: React.CSSProperties = {
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  padding: '12px 14px',
  background: '#f8fafc',
  marginTop: 14,
};

interface RentcastKeyStatus {
  // Optional on purpose: until the Slice 150 migration lands,
  // the get_provider_key_status() row has no such fields, and
  // undefined reads as "no key saved" — never a guessed state.
  has_rentcast_key?: boolean;
  rentcast_key_mask?: string | null;
}

export default function ListingSourcesDesk({
  userId,
  onOfferSaved,
}: {
  userId: string | null;
  onOfferSaved?: (offer: AcquisitionOffer) => void;
}) {
  // Listing-sites link-out location.
  const [zip, setZip] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');

  // Slice 153 — state sale-systems browser.
  const [saleStateCode, setSaleStateCode] = useState('FL');
  const saleState = STATE_SALE_SYSTEMS.find((s) => s.code === saleStateCode) || STATE_SALE_SYSTEMS[0];

  // Save-a-listing form.
  const [listingUrl, setListingUrl] = useState('');
  const [address, setAddress] = useState('');
  const [fCity, setFCity] = useState('');
  const [fState, setFState] = useState('');
  const [fZip, setFZip] = useState('');
  const [fCounty, setFCounty] = useState('');
  const [leadName, setLeadName] = useState('');
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  const [saveMsg, setSaveMsg] = useState('');

  // RentCast panel.
  const [keyStatus, setKeyStatus] = useState<RentcastKeyStatus | null>(null);
  const [rcZip, setRcZip] = useState('');
  const [rcCity, setRcCity] = useState('');
  const [rcState, setRcState] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState('');
  const [listings, setListings] = useState<RentCastListing[] | null>(null);
  const [verified, setVerified] = useState(false);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const [cardBusy, setCardBusy] = useState<string | null>(null);
  const [cardErr, setCardErr] = useState('');

  // Learn whether a RentCast key is saved the same way the My
  // Providers BatchData card does: the get_provider_key_status()
  // RPC returns presence + a mask over the ciphertext for the
  // caller only. The key itself never reaches the browser.
  useEffect(() => {
    if (!userId || !supabaseConfigured || !supabase) {
      setKeyStatus(null);
      return;
    }
    let cancelled = false;
    supabase
      .rpc('get_provider_key_status')
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setKeyStatus({});
          return;
        }
        const row = (Array.isArray(data) ? data[0] : data) as RentcastKeyStatus | null;
        setKeyStatus(row || {});
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const keySaved = keyStatus?.has_rentcast_key === true;

  const zillowUrl = zillowForeclosureUrl(city, stateCode, zip);
  const realtorUrl = realtorForeclosureUrl(city, stateCode, zip);
  const redfinUrl = redfinZipForeclosureUrl(zip) || redfinStateForeclosureUrl(stateCode);

  const siteButtons: { label: string; url: string | null }[] = [
    { label: 'Zillow foreclosure search ↗', url: zillowUrl },
    { label: 'Redfin foreclosure search ↗', url: redfinUrl },
    { label: 'Realtor.com foreclosure search ↗', url: realtorUrl },
  ];

  const submitSaveListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveErr('');
    setSaveMsg('');
    if (!userId) {
      setSaveErr('Sign in first — saved listings land on your own Acquisition Desk.');
      return;
    }
    const url = listingUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      setSaveErr('Paste the listing link first — it must start with http.');
      return;
    }
    if (!address.trim() && !fCity.trim() && !fZip.trim()) {
      setSaveErr('Add the property address, or at least the city or ZIP, from the listing you verified.');
      return;
    }
    if (fState.trim() !== '' && !/^[A-Za-z]{2}$/.test(fState.trim())) {
      setSaveErr('State must be exactly 2 letters.');
      return;
    }
    setSaveBusy(true);
    try {
      const row = await createAcquisitionOffer(userId, {
        property_address: address,
        city: fCity,
        state: fState,
        zip: fZip,
        county: fCounty,
        source: 'listing',
        lead_name: leadName,
        listingUrl: url,
      });
      onOfferSaved?.(row);
      setListingUrl(''); setAddress(''); setFCity(''); setFState(''); setFZip(''); setFCounty(''); setLeadName('');
      setSaveMsg('Saved to your Acquisition Desk as a draft — every money field is blank for you to fill in yourself.');
    } catch (ex) {
      setSaveErr(ex instanceof Error ? ex.message : 'The listing could not be saved.');
    } finally {
      setSaveBusy(false);
    }
  };

  const runSearch = async () => {
    setSearchErr('');
    setCardErr('');
    if (!supabase) {
      setSearchErr('Supabase is not configured on this deployment — listings cannot be pulled.');
      return;
    }
    const z = rcZip.trim();
    const c = rcCity.trim();
    const s = rcState.trim().toUpperCase();
    const byZip = /^\d{5}$/.test(z);
    const byCity = c !== '' && /^[A-Z]{2}$/.test(s);
    if (!byZip && !byCity) {
      setSearchErr('Search by a 5-digit ZIP, or by a city and a 2-letter state.');
      return;
    }
    setSearching(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error('Could not confirm your signed-in session — sign in again and retry.');
      const res = await fetch('/api/listings/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(byZip ? { zip: z } : { city: c, state: s }),
      });
      const payload = (await res.json().catch(() => null)) as
        | { ok?: boolean; verified?: boolean; listings?: RentCastListing[]; error?: string }
        | null;
      if (!res.ok || !payload || payload.ok !== true) {
        throw new Error(payload?.error || `Listings search failed (${res.status}).`);
      }
      setListings(Array.isArray(payload.listings) ? payload.listings : []);
      if (payload.verified) setVerified(true);
    } catch (ex) {
      setSearchErr(ex instanceof Error ? ex.message : 'The listings search failed.');
    } finally {
      setSearching(false);
    }
  };

  const savePulledListing = async (l: RentCastListing) => {
    if (!userId) return;
    const key = l.id || l.formattedAddress || l.addressLine1 || '';
    setCardErr('');
    setCardBusy(key);
    try {
      const row = await createAcquisitionOffer(userId, {
        property_address: l.addressLine1 || l.formattedAddress || undefined,
        city: l.city || undefined,
        state: l.state || undefined,
        zip: l.zipCode || undefined,
        county: l.county || undefined,
        source: 'listing',
        notes: l.id ? `RentCast listing ${l.id}` : undefined,
      });
      onOfferSaved?.(row);
      setSavedKeys((prev) => new Set(prev).add(key));
    } catch (ex) {
      setCardErr(ex instanceof Error ? ex.message : 'That listing could not be saved.');
    } finally {
      setCardBusy(null);
    }
  };

  const listingFacts = (l: RentCastListing): string => {
    const bits: string[] = [];
    if (l.propertyType) bits.push(l.propertyType);
    if (l.bedrooms != null) bits.push(`${l.bedrooms} bed`);
    if (l.bathrooms != null) bits.push(`${l.bathrooms} bath`);
    if (l.squareFootage != null) bits.push(`${l.squareFootage.toLocaleString()} sq ft`);
    if (l.yearBuilt != null) bits.push(`built ${l.yearBuilt}`);
    if (l.daysOnMarket != null) bits.push(`${l.daysOnMarket} days on market`);
    return bits.join(' · ');
  };

  return (
    <section style={{ background: '#fff', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16, marginTop: 20 }}>
      <h2 style={{ fontSize: 19, margin: '0 0 4px' }}>Deal Sources — every way to find a home or a deal</h2>
      <p style={{ fontSize: 13.5, color: '#475569', margin: '0 0 6px' }}>
        Listing sites, government homes and auctions, the platform&apos;s own distress and probate lanes, and —
        with your own data key — listings pulled in for you. Every road here is a legitimate one: public records,
        official sale calendars, and listings you find and save yourself.
      </p>

      <div style={cardStyle}>
        <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>Listing sites — Zillow, Redfin, Realtor.com</h3>
        <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 8px' }}>
          Type a ZIP, or a city and state, and open their foreclosure search in a new tab. These are research
          links — they open Zillow, Redfin and Realtor.com, and the listings there are theirs. Zillow, Redfin and
          Realtor.com do not allow any platform to copy their listings, so nothing is imported automatically:
          when you find one you want, save it below with the form and it lands on your Acquisition Desk.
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
          {siteButtons.map((b) =>
            b.url ? (
              <a key={b.label} href={b.url} target="_blank" rel="noreferrer" style={linkBtn}>
                {b.label}
              </a>
            ) : (
              <span key={b.label} style={{ ...linkBtn, background: '#e2e8f0', color: '#64748b' }}>
                {b.label}
              </span>
            )
          )}
          {!zillowUrl && !realtorUrl && !redfinUrl && (
            <span style={{ fontSize: 12.5, color: '#64748b', alignSelf: 'center' }}>
              Enter a 5-digit ZIP, or a city and a 2-letter state, to build the links.
            </span>
          )}
        </div>
      </div>

      <div style={cardStyle}>
        <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>Government properties — federal programs</h3>
        <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 8px' }}>
          Homes and land the federal government itself owns or sells, program by program. Every entry below
          comes from the platform&apos;s verified National Deal-Sources Registry — a program is linked only
          where its official page was verified; anything still being verified is named in plain text with
          no link.
        </p>
        <div style={{ display: 'grid', gap: 10 }}>
          {FEDERAL_PROGRAMS.map((p) => (
            <div key={p.name} style={{ borderTop: '1px solid #e2e8f0', paddingTop: 8 }}>
              <strong style={{ fontSize: 13.5 }}>{p.name}</strong>
              <p style={{ fontSize: 12.5, color: '#334155', margin: '2px 0 0' }}>{p.sells}</p>
              <p style={{ fontSize: 12.5, color: '#64748b', margin: '2px 0 0' }}>{p.runBy}</p>
              {p.url ? (
                <p style={{ margin: '6px 0 0' }}>
                  <a href={p.url} target="_blank" rel="noreferrer" style={linkBtn}>
                    Official page ↗
                  </a>
                </p>
              ) : (
                <p style={{ fontSize: 12.5, color: '#64748b', margin: '4px 0 0' }}>
                  Official link being verified — not linked yet.
                </p>
              )}
            </div>
          ))}
        </div>
        <p style={{ fontSize: 12.5, color: '#475569', margin: '10px 0 0' }}>
          On this platform, two more lanes are already built:{' '}
          <Link href="/distressed-finder" style={{ color: '#1d4ed8', fontWeight: 700 }}>
            Distressed Finder
          </Link>{' '}
          (verified government distress sources) and{' '}
          <Link href="/#probate" style={{ color: '#1d4ed8', fontWeight: 700 }}>
            Probate Leads
          </Link>{' '}
          (on your dashboard — estates and heirs, the people most likely to need to sell).
        </p>
      </div>

      <div style={cardStyle}>
        <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>Foreclosure &amp; tax sales by state</h3>
        <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 8px' }}>
          How foreclosure and tax sales actually run in each documented state — the sale type, who conducts
          the sale, whether there is one statewide platform or it is county-by-county, and the verified
          official link where the registry has one. Pick a state:
        </p>
        <label style={{ fontSize: 13, display: 'block', maxWidth: 320 }}>
          State
          <select value={saleStateCode} onChange={(e) => setSaleStateCode(e.target.value)} style={inputStyle}>
            {STATE_SALE_SYSTEMS.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
        </label>
        <div style={{ marginTop: 10 }}>
          <strong style={{ fontSize: 13.5 }}>{saleState.name}</strong>
          <p style={{ fontSize: 12.5, color: '#334155', margin: '2px 0 0' }}>
            <strong>Sale type:</strong> {saleState.foreclosureType}
          </p>
          <p style={{ fontSize: 12.5, color: '#334155', margin: '2px 0 0' }}>
            <strong>Who conducts it:</strong> {saleState.conductedBy}
          </p>
          <p style={{ fontSize: 12.5, color: '#475569', margin: '2px 0 0' }}>{saleState.platformNote}</p>
          {saleState.url ? (
            <p style={{ margin: '6px 0 0' }}>
              <a href={saleState.url} target="_blank" rel="noreferrer" style={linkBtn}>
                Official page ↗
              </a>
            </p>
          ) : (
            <p style={{ fontSize: 12.5, color: '#64748b', margin: '4px 0 0' }}>
              No verified official link yet for this state — a link is added only after an open-and-confirm
              pass.
            </p>
          )}
        </div>
        <p style={{ fontSize: 12.5, color: '#475569', margin: '10px 0 0' }}>
          Documented so far: {COVERAGE.federalPrograms} federal programs · {COVERAGE.stateSystems} state
          sale systems · Counties worked by hand: {COVERAGE.countiesWorked} ({COVERAGE.countiesNote}). The
          county library grows county by county — a county is only counted when its own sources are
          verified.
        </p>
      </div>

      <div style={cardStyle}>
        <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>Save a listing you found</h3>
        <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 8px' }}>
          Found a home on a listing site, a government page, or anywhere else? Paste its link and the address
          you verified, and it lands on your Acquisition Desk above as a draft offer. There are no money fields
          on this form — the saved offer starts with every number blank, yours to type.
        </p>
        {!userId ? (
          <p style={{ fontSize: 13.5, color: '#475569', margin: 0 }}>
            Sign in to save listings to your desk — your offers are private to your account.
          </p>
        ) : (
          <form onSubmit={submitSaveListing}>
            <label style={{ display: 'block', fontSize: 13, marginBottom: 10 }}>
              Listing link (required)
              <input value={listingUrl} onChange={(e) => setListingUrl(e.target.value)} placeholder="https://…" style={inputStyle} />
            </label>
            <label style={{ display: 'block', fontSize: 13, marginBottom: 10 }}>
              Property street address
              <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Property street address" style={inputStyle} />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10 }}>
              <label style={{ display: 'block', fontSize: 13, marginBottom: 10 }}>
                City
                <input value={fCity} onChange={(e) => setFCity(e.target.value)} placeholder="City" style={inputStyle} />
              </label>
              <label style={{ display: 'block', fontSize: 13, marginBottom: 10 }}>
                State (2 letters)
                <input
                  value={fState}
                  onChange={(e) => setFState(e.target.value.toUpperCase().replace(/[^A-Za-z]/g, '').slice(0, 2))}
                  placeholder="FL"
                  maxLength={2}
                  style={inputStyle}
                />
              </label>
              <label style={{ display: 'block', fontSize: 13, marginBottom: 10 }}>
                ZIP
                <input value={fZip} onChange={(e) => setFZip(e.target.value)} placeholder="ZIP code" style={inputStyle} />
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ display: 'block', fontSize: 13, marginBottom: 10 }}>
                County (optional)
                <input value={fCounty} onChange={(e) => setFCounty(e.target.value)} placeholder="County" style={inputStyle} />
              </label>
              <label style={{ display: 'block', fontSize: 13, marginBottom: 10 }}>
                Seller / lead name (optional — your private note, never published)
                <input value={leadName} onChange={(e) => setLeadName(e.target.value)} placeholder="Lead name" style={inputStyle} />
              </label>
            </div>
            {saveErr && <p style={{ fontSize: 13, color: '#b91c1c', margin: '0 0 8px' }}>{saveErr}</p>}
            {saveMsg && <p style={{ fontSize: 13, color: '#047857', margin: '0 0 8px' }}>{saveMsg}</p>}
            <button
              type="submit"
              disabled={saveBusy}
              style={{ padding: '9px 16px', borderRadius: 8, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, cursor: saveBusy ? 'wait' : 'pointer', fontSize: 13.5 }}
            >
              {saveBusy ? 'Saving…' : 'Save to my Acquisition Desk'}
            </button>
          </form>
        )}
      </div>

      <div style={cardStyle}>
        <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>Listings pulled in for you (RentCast)</h3>
        {!userId ? (
          <p style={{ fontSize: 13.5, color: '#475569', margin: 0 }}>
            Sign in to pull listings on your own RentCast key — listings pull per account, never on a shared key.
          </p>
        ) : !keySaved ? (
          <p style={{ fontSize: 13.5, color: '#475569', margin: 0 }}>
            Automatic listings need your own RentCast key (RentCast has a free plan); add it in My Providers
            under &ldquo;Listings data (RentCast)&rdquo;. Until then this panel stays empty — no listings are
            pulled on anyone else&apos;s key.
          </p>
        ) : (
          <>
            <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 8px' }}>
              {verified
                ? 'Connected — listing data by RentCast.'
                : 'Key saved — awaiting verification (the first successful search verifies the connection).'}
              {keyStatus?.rentcast_key_mask ? ` Key: ${keyStatus.rentcast_key_mask}.` : ''} Searches run on your
              own RentCast key and your plan&apos;s credits.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 1fr', gap: 10, maxWidth: 560 }}>
              <label style={{ fontSize: 13 }}>
                ZIP
                <input value={rcZip} onChange={(e) => setRcZip(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))} placeholder="ZIP code" style={inputStyle} />
              </label>
              <label style={{ fontSize: 13 }}>
                City
                <input value={rcCity} onChange={(e) => setRcCity(e.target.value)} placeholder="City" style={inputStyle} />
              </label>
              <label style={{ fontSize: 13 }}>
                State
                <input
                  value={rcState}
                  onChange={(e) => setRcState(e.target.value.toUpperCase().replace(/[^A-Za-z]/g, '').slice(0, 2))}
                  placeholder="FL"
                  maxLength={2}
                  style={inputStyle}
                />
              </label>
            </div>
            {searchErr && <p style={{ fontSize: 13, color: '#b91c1c', margin: '8px 0 0' }}>{searchErr}</p>}
            <div style={{ marginTop: 10 }}>
              <button
                type="button"
                onClick={runSearch}
                disabled={searching}
                style={{ padding: '9px 16px', borderRadius: 8, border: 'none', background: '#0f172a', color: '#fff', fontWeight: 700, cursor: searching ? 'wait' : 'pointer', fontSize: 13.5 }}
              >
                {searching ? 'Searching…' : 'Search active listings'}
              </button>
            </div>
            {cardErr && <p style={{ fontSize: 13, color: '#b91c1c', margin: '8px 0 0' }}>{cardErr}</p>}
            {listings !== null &&
              (listings.length === 0 ? (
                <p style={{ fontSize: 13.5, color: '#475569', margin: '12px 0 0' }}>
                  No active listings found for that search. Try another ZIP or city.
                </p>
              ) : (
                <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
                  {listings.map((l, i) => {
                    const key = l.id || l.formattedAddress || l.addressLine1 || String(i);
                    const saved = savedKeys.has(key);
                    return (
                      <div key={key} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 12px', background: '#fff' }}>
                        <strong style={{ fontSize: 14 }}>
                          {l.formattedAddress || l.addressLine1 || 'Address not provided'}
                        </strong>
                        <p style={{ fontSize: 12.5, color: '#475569', margin: '3px 0 0' }}>
                          {[l.city, l.state, l.zipCode].filter(Boolean).join(', ')}
                          {l.county ? ` · ${l.county} County` : ''}
                        </p>
                        {listingFacts(l) && (
                          <p style={{ fontSize: 12.5, color: '#475569', margin: '3px 0 0' }}>{listingFacts(l)}</p>
                        )}
                        {l.price != null && (
                          <p style={{ fontSize: 12.5, color: '#475569', margin: '3px 0 0' }}>
                            Listed price — the seller&apos;s asking price, not an offer number: $
                            {Math.round(l.price).toLocaleString()}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => savePulledListing(l)}
                          disabled={saved || cardBusy === key}
                          style={{
                            marginTop: 8,
                            padding: '7px 12px',
                            borderRadius: 8,
                            border: 'none',
                            background: saved ? '#e2e8f0' : '#059669',
                            color: saved ? '#64748b' : '#fff',
                            fontWeight: 700,
                            cursor: saved ? 'default' : 'pointer',
                            fontSize: 13,
                          }}
                        >
                          {saved ? 'Saved to your desk' : cardBusy === key ? 'Saving…' : 'Save to my Acquisition Desk'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
          </>
        )}
      </div>
    </section>
  );
}
