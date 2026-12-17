'use client';

import { useState } from 'react';
import { loadCountyLinks, loadStateDirectories, type CountyLinkRow, type StateDirectoryRow } from '../lib/directories';
import { updateLeadFields, type Lead } from '../lib/leads';
import { CopyTextButton } from './FindProperty';

// Slice 36 — per-lead research links: the lawful answer to "skip
// tracing". One click from a lead to the OFFICIAL records a wholesaler
// checks by hand: the county property appraiser / tax & GIS portal
// and the clerk's deed & court records (Slice 22's verified county
// links), the state's official county directory, Florida's Sunbiz
// company search when the owner is an LLC, and a plain web search for
// the owner name. The platform fetches NOTHING and looks nobody up —
// the wholesaler opens the record and reads it themselves. No phone
// numbers are pulled, inferred, or promised anywhere in this panel.
//
// Slice 177 — the exits are now GUIDED out-and-back (the audit's
// P-WHO-3/4/5): every link that needs a value carries that value
// ready to copy beside it (owner name for Sunbiz and the web
// search, property address + parcel ID for the county portals —
// the same CopyTextButton the Slice 168 Find-the-Property panels
// use), and the panel ends with a save-back: what the wholesaler
// found is typed into the box and appended, dated, to THIS lead's
// notes through the owner-fenced updateLeadFields (the RollCheck
// stamp pattern), so the return leg lands on the record they came
// from instead of in a notebook off-platform.

const SUNBIZ_SEARCH = 'https://search.sunbiz.org/';

function normCounty(s: string): string {
  return s.toLowerCase().replace(/\s+county\s*$/, '').trim();
}

export default function ResearchLinks({
  lead,
  userId,
  onNotesChanged,
}: {
  lead: Lead;
  userId?: string | null;
  onNotesChanged?: (notes: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [county, setCounty] = useState<CountyLinkRow | null>(null);
  const [stateDir, setStateDir] = useState<StateDirectoryRow | null>(null);
  const [loaded, setLoaded] = useState(false);
  // Save-back state: the lead's notes as this panel last saved
  // them (starting from the lead's own), the new finding (starts
  // EMPTY — a finding is typed, never pre-filled), and the
  // save state.
  const [notes, setNotes] = useState(lead.notes || '');
  const [finding, setFinding] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (!next || loaded) return;
    setLoaded(true);
    try {
      const stateCode = (lead.state || 'FL').trim().toUpperCase().slice(0, 2);
      const [counties, states] = await Promise.all([loadCountyLinks(), loadStateDirectories()]);
      if (counties && lead.county) {
        const want = normCounty(lead.county);
        const hit = counties.find(
          (c) => c.state_code === stateCode && normCounty(c.county_name) === want,
        );
        if (hit) setCounty(hit);
      }
      if (states) {
        const sd = states.find((s) => s.state_code === stateCode);
        if (sd) setStateDir(sd);
      }
    } catch {
      // Directories unavailable (offline/local mode) — the Sunbiz and
      // web-search links below still render; nothing is faked.
    }
  }

  const isFL = (lead.state || 'FL').trim().toUpperCase().startsWith('FL');
  const ownerQ = lead.owner_name
    ? `https://www.google.com/search?q=${encodeURIComponent(`"${lead.owner_name}" ${lead.city || ''} ${lead.state || ''}`.trim())}`
    : '';
  const canSaveBack = !!(userId && lead.id && !lead.id.startsWith('local-'));
  const chipStyle: React.CSSProperties = { fontSize: 11.5, padding: '1px 7px', marginLeft: 8 };

  async function saveFinding() {
    const text = finding.trim();
    if (!text || !canSaveBack || !lead.id) return;
    setSaving(true);
    setSaveMsg('');
    try {
      const stamp = `[Research ${new Date().toISOString().slice(0, 10)}] ${text}`;
      const nextNotes = notes.trim() ? `${notes.replace(/\s+$/, '')}\n${stamp}` : stamp;
      await updateLeadFields(userId as string, lead.id, { notes: nextNotes });
      setNotes(nextNotes);
      setFinding('');
      // Refresh the parent list's copy of this lead in-session,
      // so an edit opened right after cannot overwrite the
      // save-back with stale notes (the Slice 114 fix).
      onNotesChanged?.(nextNotes);
      setSaveMsg('Saved to this lead\'s notes.');
    } catch {
      setSaveMsg('That finding could not be saved — check the connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <span style={{ fontSize: 12.5 }}>
      {' '}
      <button onClick={toggle} style={{ fontSize: 12.5, padding: '2px 8px' }}>
        {open ? 'Hide research' : 'Research'}
      </button>
      {open && (
        <span style={{ display: 'block', marginTop: 6, background: '#0f172a', padding: 10, borderRadius: 8 }}>
          <span style={{ display: 'block', color: '#94a3b8', marginBottom: 6 }}>
            Official records — opened by you. The platform pulls no one's phone number;
            each search below carries the exact name, address, or parcel to copy into it,
            and what you find saves back into this lead's notes at the bottom of this panel.
          </span>
          {(lead.property_address || lead.parcel_id) && (
            <span style={{ display: 'block', marginBottom: 4 }}>
              {lead.property_address && (
                <>
                  Property: {lead.property_address}{' '}
                  <CopyTextButton text={lead.property_address} label="Copy address" style={chipStyle} />
                </>
              )}
              {lead.parcel_id && (
                <>
                  {' '}Parcel: {lead.parcel_id}{' '}
                  <CopyTextButton text={lead.parcel_id} label="Copy parcel" style={chipStyle} />
                </>
              )}
            </span>
          )}
          {county?.tax_assessor_gis_url && (
            <a href={county.tax_assessor_gis_url} target="_blank" rel="noreferrer" style={{ display: 'block' }}>
              🏛️ Property appraiser / tax &amp; GIS — {county.county_name} County{county.verified ? '' : ' (your saved link, unverified)'}
            </a>
          )}
          {county?.clerk_court_deeds_url && (
            <a href={county.clerk_court_deeds_url} target="_blank" rel="noreferrer" style={{ display: 'block' }}>
              📜 Clerk — deeds &amp; court records — {county.county_name} County{county.verified ? '' : ' (your saved link, unverified)'}
            </a>
          )}
          {county?.code_enforcement_url && (
            <a href={county.code_enforcement_url} target="_blank" rel="noreferrer" style={{ display: 'block' }}>
              🚧 Code enforcement — {county.county_name} County
            </a>
          )}
          {!county && (
            <span style={{ display: 'block' }}>
              No verified county portal on file for {lead.county || 'this county'} yet — the state directory below lists every county office.
            </span>
          )}
          {stateDir && (
            <a href={stateDir.directory_url} target="_blank" rel="noreferrer" style={{ display: 'block' }}>
              🗂️ {stateDir.state_name} official county directory{stateDir.run_by ? ` (${stateDir.run_by})` : ''}
            </a>
          )}
          {isFL && (
            <span style={{ display: 'block' }}>
              <a href={SUNBIZ_SEARCH} target="_blank" rel="noreferrer">
                🏢 Sunbiz — search a company / LLC name (owner is an LLC? start here)
              </a>
              {lead.owner_name && (
                <CopyTextButton text={lead.owner_name} label={`Copy "${lead.owner_name}" for the Sunbiz search`} style={chipStyle} />
              )}
            </span>
          )}
          {ownerQ && (
            <span style={{ display: 'block' }}>
              <a href={ownerQ} target="_blank" rel="noreferrer">
                🔎 Web search for "{lead.owner_name}" (you review what comes up)
              </a>
              <CopyTextButton text={lead.owner_name || ''} label="Copy owner name" style={chipStyle} />
            </span>
          )}
          {canSaveBack && (
            <span style={{ display: 'block', marginTop: 8, borderTop: '1px solid rgba(148,163,184,0.3)', paddingTop: 8 }}>
              <label style={{ display: 'block', color: '#cbd5e1', marginBottom: 4 }}>
                Save back what you found — it is added, dated, to this lead's notes:
                <textarea
                  value={finding}
                  onChange={(e) => setFinding(e.target.value)}
                  rows={2}
                  placeholder="e.g. Sunbiz: the LLC is active, registered agent is… / Appraiser: mailing address is…"
                  style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 4, background: '#1e293b', color: '#e2e8f0', border: '1px solid rgba(148,163,184,0.35)', borderRadius: 6, padding: '6px 8px', fontSize: 12.5 }}
                />
              </label>
              <button
                type="button"
                onClick={() => void saveFinding()}
                disabled={saving || !finding.trim()}
                style={{ fontSize: 12.5, padding: '3px 10px' }}
              >
                {saving ? 'Saving…' : 'Save to this lead'}
              </button>
              {saveMsg && <span style={{ marginLeft: 8, color: '#94a3b8' }}>{saveMsg}</span>}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
