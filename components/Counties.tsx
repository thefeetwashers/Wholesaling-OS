'use client';

import { useEffect, useState } from 'react';
import { supabaseConfigured } from '../lib/supabase';
import { loadCountyLinks, loadStateDirectories, loadUserCounties, saveUserCounty, deleteUserCounty, type CountyLinkRow, type StateDirectoryRow } from '../lib/directories';
import StateRecords from './StateRecords';
import RecordsRequestDesk from './RecordsRequestDesk';
import PublicNotices from './PublicNotices';
import PropertyLookup from './PropertyLookup';
import CsvLeadImporter from './CsvLeadImporter';
import CountyPresetBar from './CountyPresetBar';
import CountyPicker from './CountyPicker';
import { DEFAULT_FLORIDA_COUNTY_PRESET, presetForCountyLabel, type FloridaCountyPreset } from '../lib/floridaCountyPresets';
import { US_STATES as ALL_STATE_CODES } from '../lib/us-counties';
import { STATE_NAMES } from '../lib/listing-sources';

// County records (Slice 22). Two platform-verified layers, both read
// from Supabase — nothing here is guessed:
//  1. State directories: one official state-level directory per state
//     (state_directory_links) that lists/links the state's county
//     clerks, recorders, or county offices.
//  2. Florida counties: all 67 counties with their official Clerk of
//     Court and Property Appraiser sites verified by opening them
//     (Oct 31, 2026), plus sheriff sites where verified. Link types the
//     platform set does not cover for a county (code enforcement and
//     utility are usually city-level) are shown as not covered — never
//     filled with a plausible guess.
// St. Lucie keeps its original five-link seed (verified Oct 24, 2026).
// Slice 23: wholesalers save their OWN links for counties the platform
// set doesn't cover (schema v4.0 — one private row per user per
// county). Their rows are labeled "your links — unverified" and are
// visible only to them. Counties many wholesalers save surface in the
// owner's Verify Queue for a future platform verification batch.

interface LinkLine { label: string; url?: string | null; note: string }

function countyLines(c: CountyLinkRow): LinkLine[] {
  return [
    { label: 'Clerk of Court — official records (deeds, foreclosures, probate)', url: c.clerk_court_deeds_url, note: 'The county clerk’s own site.' },
    { label: 'Property Appraiser — parcel / GIS records', url: c.tax_assessor_gis_url, note: 'The county property appraiser’s own site.' },
    { label: 'Sheriff’s Office', url: c.arrest_logs_url, note: 'Caution: an arrest does not mean intent to sell.' },
    { label: 'Code enforcement', url: c.code_enforcement_url, note: 'Often a city page, not a county portal.' },
    { label: 'Utility records', url: c.utility_records_url, note: 'Records-request route only — shutoff lists are generally NOT published.' },
  ];
}

export default function Counties({ userId }: { userId: string | null }) {
  const [states, setStates] = useState<StateDirectoryRow[]>([]);
  const [counties, setCounties] = useState<CountyLinkRow[]>([]);
  const [stateCode, setStateCode] = useState('FL');
  const [countyName, setCountyName] = useState('St. Lucie');
  const [loadErr, setLoadErr] = useState('');
  const [mine, setMine] = useState<CountyLinkRow[]>([]);
  const [fState, setFState] = useState('FL');
  const [fCounty, setFCounty] = useState('');
  const [fClerk, setFClerk] = useState('');
  const [fAppraiser, setFAppraiser] = useState('');
  const [fSheriff, setFSheriff] = useState('');
  const [fCode, setFCode] = useState('');
  const [fUtility, setFUtility] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formMsg, setFormMsg] = useState('');
  const [formBusy, setFormBusy] = useState(false);
  // Slice 129 — the active county preset (default St. Lucie) for
  // the distress importer area: the clerk + appraiser links above
  // the importer, and the county the imported rows belong to.
  const [selectedCounty, setSelectedCounty] = useState<FloridaCountyPreset>(DEFAULT_FLORIDA_COUNTY_PRESET);
  // Slice 161 — the any-county picker next to the preset bar:
  // every state and county in the country (lib/us-counties).
  // Picking a county pre-fills the "your own county links" form
  // below with it, and when the pick is one of the seven preset
  // counties it selects that preset too, so its verified links
  // show in the bar. Any other county honestly has no platform
  // links until the wholesaler saves their own in section 3.
  const [deskCounty, setDeskCounty] = useState<{ state: string; county: string }>({ state: 'FL', county: 'St. Lucie' });
  const pickDeskCounty = (state: string, county: string) => {
    setDeskCounty({ state, county });
    setFState(state);
    setFCounty(county);
    if (state === 'FL') {
      const preset = presetForCountyLabel(`${county} County, FL`);
      if (preset) setSelectedCounty(preset);
    }
  };
  const deskPlatformRow = counties.find(
    (c) => !c.added_by && c.state_code === deskCounty.state && c.county_name === deskCounty.county,
  );
  const deskPreset = deskCounty.state === 'FL' ? presetForCountyLabel(`${deskCounty.county} County, FL`) : null;

  const refreshMine = () => {
    if (userId) loadUserCounties(userId).then(setMine).catch(() => {});
  };

  useEffect(() => {
    if (userId && supabaseConfigured) {
      loadStateDirectories().then((rows) => { if (rows) setStates(rows); }).catch(() => setLoadErr('State directories could not be loaded — check the connection.'));
      loadCountyLinks().then((rows) => { if (rows) setCounties(rows.filter((r) => !r.added_by)); }).catch(() => {});
      refreshMine();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const resetForm = () => {
    setFCounty(''); setFClerk(''); setFAppraiser(''); setFSheriff(''); setFCode(''); setFUtility('');
    setEditingId(null);
  };

  const startEdit = (r: CountyLinkRow) => {
    setFState(r.state_code);
    setFCounty(r.county_name);
    setFClerk(r.clerk_court_deeds_url || '');
    setFAppraiser(r.tax_assessor_gis_url || '');
    setFSheriff(r.arrest_logs_url || '');
    setFCode(r.code_enforcement_url || '');
    setFUtility(r.utility_records_url || '');
    setEditingId(r.id || null);
    setFormMsg(`Editing your saved links for ${r.county_name} County, ${r.state_code}.`);
  };

  const saveMine = async () => {
    if (!userId) return;
    setFormBusy(true);
    setFormMsg('');
    try {
      await saveUserCounty(userId, {
        state_code: fState,
        county_name: fCounty,
        clerk_court_deeds_url: fClerk,
        tax_assessor_gis_url: fAppraiser,
        arrest_logs_url: fSheriff,
        code_enforcement_url: fCode,
        utility_records_url: fUtility,
      });
      setFormMsg(`Saved. ${fCounty.trim()} County, ${fState} is now in your list below — your links, unverified.`);
      resetForm();
      refreshMine();
    } catch {
      setFormMsg('That save failed — check the connection and that the county name is filled in, then try again.');
    }
    setFormBusy(false);
  };

  const removeMine = async (r: CountyLinkRow) => {
    if (!r.id) return;
    try {
      await deleteUserCounty(r.id);
      if (editingId === r.id) resetForm();
      refreshMine();
    } catch {
      setFormMsg('Delete failed — check the connection and try again.');
    }
  };

  const selState = states.find((s) => s.state_code === stateCode);
  const flCounties = counties.filter((c) => c.state_code === 'FL');
  const selCounty = flCounties.find((c) => c.county_name === countyName) || flCounties[0];

  return (
    <section style={{ background: '#1e293b', padding: 20, borderRadius: 12, marginTop: 24 }}>
      <h2>County Records — state directories & verified Florida counties</h2>
      {!userId && <p style={{ fontSize: 13 }}>Sign in to load the verified directories from the database.</p>}
      {loadErr && <p style={{ fontSize: 13, color: '#fbbf24' }}>{loadErr}</p>}

      <h3 style={{ marginBottom: 6 }}>1 · Your state’s official county directory</h3>
      <p style={{ fontSize: 13, color: '#94a3b8' }}>
        Every state below has one verified directory — run by the state or its county clerks’/counties’ association —
        that lists or links the county records offices in that state. Pick your state, open the directory, find your county.
      </p>
      <select value={stateCode} onChange={(e) => setStateCode(e.target.value)}>
        {states.map((s) => <option key={s.state_code} value={s.state_code}>{s.state_name}</option>)}
      </select>
      {selState ? (
        <p style={{ fontSize: 13.5 }}>
          <a href={selState.directory_url} target="_blank" rel="noreferrer">{selState.state_name} county directory</a>
          {selState.run_by ? <> — run by {selState.run_by}</> : null} · <span style={{ color: '#4ade80' }}>Platform verified</span>
        </p>
      ) : (
        <p style={{ fontSize: 13 }}>{states.length === 0 ? 'Directories are loading from the database…' : 'No verified directory for this state yet.'}</p>
      )}

      <h3 style={{ marginBottom: 6 }}>2 · Florida counties — platform verified, county by county</h3>
      <p style={{ fontSize: 13, color: '#94a3b8' }}>
        All 67 Florida counties with the Clerk of Court and Property Appraiser sites the platform verified by opening them.
        Where a link type isn’t in the platform set for a county, it says so — nothing is guessed.
      </p>
      <select value={selCounty?.county_name || ''} onChange={(e) => setCountyName(e.target.value)}>
        {flCounties.map((c) => <option key={c.county_name} value={c.county_name}>{c.county_name} County</option>)}
      </select>
      {selCounty && (
        <ul>
          {countyLines(selCounty).map((l) => (
            <li key={l.label} style={{ fontSize: 13.5 }}>
              {l.url
                ? <><a href={l.url} target="_blank" rel="noreferrer">{l.label}</a> — {l.note}</>
                : <span style={{ color: '#94a3b8' }}>{l.label} — not in the platform set for this county yet.</span>}
            </li>
          ))}
        </ul>
      )}
      <p style={{ fontSize: 13 }}>Extraction guide: use the county links above, then import the list yourself. Import gives owner name + mailing address only — never phones or emails.</p>

      {/* Slice 123 — the lookup bar and the distress-list importer
          live on this desk, next to the doors the lists come from:
          look a parcel up on the roll, or drop a county list in.
          Slice 129 — the county preset bar sits above the importer:
          pick the county the list came from and the clerk +
          appraiser links for it are right there. */}
      <PropertyLookup userId={userId} />
      <CountyPresetBar selectedCounty={selectedCounty} onSelectCounty={setSelectedCounty} />
      {/* Slice 161 — any county, any state, beside the presets:
          the picker covers the whole country (lib/us-counties);
          the status line says plainly which verified links, if
          any, the platform has for the picked county. */}
      <div style={{ background: '#fff', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, marginBottom: 16 }}>
        <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: '#64748b' }}>
          Any county, any state
        </div>
        <p style={{ fontSize: 13, color: '#334155', margin: '6px 0 10px', maxWidth: 720 }}>
          Working a county with no preset? Pick it here — every state and every county. The pick
          fills in the “your own county links” form in section 3, so you can save the offices you
          find through the state directory in section 1.
        </p>
        <CountyPicker
          idPrefix="county-desk"
          stateCode={deskCounty.state}
          county={deskCounty.county}
          onChange={pickDeskCounty}
        />
        <p style={{ fontSize: 12.5, color: '#334155', margin: '8px 0 0' }}>
          {deskPlatformRow
            ? `${deskCounty.county} County, ${deskCounty.state} is in the platform's verified set — its links are in the county list for its state.`
            : deskPreset
              ? `${deskCounty.county} County, ${deskCounty.state} is one of the seven preset counties — its verified clerk and appraiser links are in the preset bar above.`
              : `No platform-verified links for ${deskCounty.county} County, ${deskCounty.state} yet — find its offices through the state directory in section 1 and save them as your own links in section 3.`}
        </p>
      </div>
      <CsvLeadImporter userId={userId} />

      <StateRecords userId={userId} />

      <h3 style={{ marginBottom: 6 }}>3 · Your own county links — saved to your office</h3>
      <p style={{ fontSize: 13, color: '#94a3b8' }}>
        Work a county the platform set doesn’t cover yet? Find its offices through your state directory above,
        paste the links here, and they’re saved to YOUR office only — labeled unverified, never shown to any other wholesaler.
        When many wholesalers save the same county, it moves up the platform’s verification list.
      </p>
      {!userId ? (
        <p style={{ fontSize: 13 }}>Sign in to save your own county links.</p>
      ) : (
        <>
          <div style={{ display: 'grid', gap: 6, maxWidth: 560 }}>
            <label style={{ fontSize: 13 }}>
              State{' '}
              <select value={fState} onChange={(e) => setFState(e.target.value)}>
                {/* Slice 161 — every state + DC + territories, from
                    lib/us-counties (the list here stopped at the 50
                    states). Values stay the 2-letter codes the
                    saved rows have always carried. */}
                {ALL_STATE_CODES.map((code) => <option key={code} value={code}>{STATE_NAMES[code] || code} ({code})</option>)}
              </select>
            </label>
            <input placeholder="County name (e.g. Cook)" value={fCounty} onChange={(e) => setFCounty(e.target.value)} />
            <input placeholder="Clerk of Court URL" value={fClerk} onChange={(e) => setFClerk(e.target.value)} />
            <input placeholder="Property Appraiser URL" value={fAppraiser} onChange={(e) => setFAppraiser(e.target.value)} />
            <input placeholder="Sheriff's Office URL" value={fSheriff} onChange={(e) => setFSheriff(e.target.value)} />
            <input placeholder="Code enforcement URL" value={fCode} onChange={(e) => setFCode(e.target.value)} />
            <input placeholder="Utility records URL" value={fUtility} onChange={(e) => setFUtility(e.target.value)} />
          </div>
          <p style={{ marginTop: 8 }}>
            <button onClick={saveMine} disabled={formBusy || !fCounty.trim()}>
              {formBusy ? 'Saving…' : editingId ? 'Update my links' : 'Save my links'}
            </button>
            {editingId && <button onClick={resetForm} style={{ marginLeft: 8 }}>Cancel edit</button>}
          </p>
          {formMsg && <p style={{ fontSize: 13 }}>{formMsg}</p>}
          {mine.length > 0 && (
            <>
              <h4 style={{ marginBottom: 6 }}>Your saved counties</h4>
              {mine.map((r) => (
                <div key={r.id} style={{ borderTop: '1px solid #334155', paddingTop: 8, marginTop: 8 }}>
                  <p style={{ fontSize: 13.5, margin: 0 }}>
                    <strong>{r.county_name} County, {r.state_code}</strong>{' '}
                    <span style={{ color: '#fbbf24' }}>Your links — unverified</span>{' '}
                    <button onClick={() => startEdit(r)}>Edit</button>{' '}
                    <button onClick={() => removeMine(r)}>Delete</button>
                  </p>
                  <ul style={{ marginTop: 4 }}>
                    {countyLines(r).map((l) => (
                      <li key={l.label} style={{ fontSize: 13.5 }}>
                        {l.url
                          ? <a href={l.url} target="_blank" rel="noreferrer">{l.label}</a>
                          : <span style={{ color: '#94a3b8' }}>{l.label} — not saved yet.</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </>
          )}
        </>
      )}

      <RecordsRequestDesk userId={userId} />
      <PublicNotices userId={userId} />
    </section>
  );
}
