'use client';

import { useState } from 'react';
import { appraiserUrlForCounty } from '../lib/floridaCountyPresets';
import { formatPersonName } from '../lib/probate-import';
import {
  updateProbateParcelId,
  updateProbatePropertyAddress,
  type ProbateLeadRow,
} from '../lib/probate-leads-api';
import { updateLeadFields, type Lead } from '../lib/leads';
import { FIND_PROPERTY_EXPLAINER, appraiserUrlForBoardLead } from '../lib/find-property';

// Slice 168 — Find the Property (the appraiser bridge), the UI
// half. Two panels, one per surface, sharing the explainer and
// the copy button:
//
//   ProbateFindProperty — the Probate Case File (light drawer).
//     Shown while the lead's property address (or its parcel
//     number) is missing: the explainer card, the "Search the
//     appraiser" action with the decedent's name ready to copy,
//     and the save-back (property address + parcel / folio
//     number) through the owner-fenced probate writes.
//
//   LeadFindProperty — the Pipeline Board card (dark card),
//     rendered inside LeadContactBlock while the lead has no
//     property address: the parcel variant ("Find the address
//     from this parcel number") when the record carries a
//     parcel_id, the name variant ("Find the property from the
//     owner's name") when it carries only an owner name, and
//     the save-back through updateLeadFields.
//
// Link resolution is the platform's ONE verified source —
// appraiserUrlForCounty (the seven FL presets) for probate,
// appraiserUrlForBoardLead (the same presets, label-resolved)
// for board leads. NO URL is built or guessed here. A county
// with no preset gets NO appraiser link: the panel routes to
// the Counties desk (Counties & Title — state directory +
// county links) through onOpenCounties when the host wired it,
// and otherwise says so in plain text. Nothing is scraped;
// the wholesaler reads the appraiser and saves what they
// found. These are research tools on the wholesaler's own
// record — not contact actions — so they stay available on
// do-not-contact leads exactly like the address field itself
// does; every call / text / email rule is untouched.

export function CopyTextButton({
  text,
  label,
  style,
}: {
  text: string;
  label: string;
  style?: React.CSSProperties;
}) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  function copy() {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => { setCopied(true); setFailed(false); setTimeout(() => setCopied(false), 3000); },
        () => setFailed(true),
      );
    } else {
      setFailed(true);
    }
  }
  return (
    <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <button type="button" onClick={copy} style={style}>
        {copied ? 'Copied ✓' : label}
      </button>
      {failed && <span style={{ fontSize: 12 }}>Copy failed — select the text and copy it by hand.</span>}
    </span>
  );
}

const lightBtn: React.CSSProperties = {
  fontSize: 12.5, padding: '5px 10px', borderRadius: 6, border: '1px solid #cbd5e1',
  background: '#fff', color: '#0f172a', cursor: 'pointer',
};
const lightLinkBtn: React.CSSProperties = {
  ...lightBtn, background: '#0f172a', color: '#fff', border: '1px solid #0f172a', fontWeight: 600,
};
const darkBtn: React.CSSProperties = {
  display: 'inline-block', fontSize: 12, fontWeight: 600, textDecoration: 'none',
  background: '#334155', color: '#e2e8f0', borderRadius: 6, padding: '4px 9px', border: 'none', cursor: 'pointer',
};
const darkLinkBtn: React.CSSProperties = { ...darkBtn, background: '#065f46', color: '#fff', padding: '6px 11px', fontSize: 12.5 };

// ----------------------------------------------------------------
// Probate — the Case File panel (light theme).
// ----------------------------------------------------------------
export function ProbateFindProperty({
  lead,
  userId,
  onPropertySaved,
  onOpenCounties,
}: {
  lead: ProbateLeadRow;
  userId: string;
  onPropertySaved: (leadId: string, propertyAddress: string | null, parcelId: string | null) => void;
  onOpenCounties?: () => void;
}) {
  const addressMissing = !(lead.property_address || '').trim();
  const appraiserUrl = appraiserUrlForCounty(lead.county);
  const decedentDisplay = lead.decedent_name ? formatPersonName(lead.decedent_name) : 'the decedent';
  const [addrDraft, setAddrDraft] = useState(lead.property_address || '');
  const [parcelDraft, setParcelDraft] = useState(lead.parcel_id || '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function save() {
    const addr = addrDraft.trim();
    const parcel = parcelDraft.trim();
    const curAddr = (lead.property_address || '').trim();
    const curParcel = (lead.parcel_id || '').trim();
    if (addr === curAddr && parcel === curParcel) {
      setMsg('Nothing changed yet — type what the appraiser showed.');
      return;
    }
    setBusy(true);
    setMsg('');
    let savedAddr: string | null = lead.property_address;
    let savedParcel: string | null = lead.parcel_id;
    let addrSavedNow = false;
    try {
      if (addr !== curAddr) {
        await updateProbatePropertyAddress(userId, lead.id, addr);
        savedAddr = addr || null;
        addrSavedNow = true;
      }
      if (parcel !== curParcel) {
        try {
          await updateProbateParcelId(userId, lead.id, parcel);
          savedParcel = parcel || null;
        } catch (e) {
          const m = e instanceof Error ? e.message : '';
          // Honest degradation until migration 20261216160000
          // is applied: probate_leads has no parcel_id column
          // yet, so say exactly that instead of a bare database
          // error or a fake success. The address (if it changed)
          // DID save — the message says which half landed.
          setMsg(
            /parcel_id/.test(m)
              ? `${addrSavedNow ? 'The address saved. ' : ''}The parcel number could not be saved yet — it needs its Slice 168 database update applied first. Nothing about the parcel was saved.`
              : `${addrSavedNow ? 'The address saved, but the parcel number did not: ' : 'The parcel number did not save: '}${m || 'unknown error'}`,
          );
          onPropertySaved(lead.id, savedAddr, savedParcel);
          setBusy(false);
          return;
        }
      }
      onPropertySaved(lead.id, savedAddr, savedParcel);
      setMsg('Saved to this lead.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'That did not save — check your connection and try again.');
    }
    setBusy(false);
  }

  return (
    <div style={{ border: '1px solid #bfdbfe', background: '#eff6ff', borderRadius: 8, padding: 12, marginTop: 10 }}>
      <div style={{ fontWeight: 700, fontSize: 13.5 }}>Find the property</div>
      {addressMissing && (
        <p style={{ fontSize: 12.5, color: '#334155', margin: '6px 0 0' }}>{FIND_PROPERTY_EXPLAINER}</p>
      )}
      {addressMissing && (
        <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
          <span>
            Search for: <strong>{decedentDisplay}</strong>
          </span>
          {lead.decedent_name && (
            <CopyTextButton text={decedentDisplay} label="Copy name" style={lightBtn} />
          )}
          {appraiserUrl ? (
            <a href={appraiserUrl} target="_blank" rel="noreferrer" style={{ ...lightLinkBtn, textDecoration: 'none' }}>
              Search the appraiser ↗
            </a>
          ) : onOpenCounties ? (
            <button type="button" onClick={onOpenCounties} style={lightLinkBtn}>
              Open Counties &amp; Title — find this county&apos;s appraiser
            </button>
          ) : (
            <span style={{ color: '#475569' }}>
              No verified appraiser link for {lead.county} yet — find this county&apos;s appraiser in Counties &amp; Title (the Records desk).
            </span>
          )}
        </div>
      )}
      <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
        <label style={{ fontSize: 12.5, color: '#334155' }}>
          Property address — what the appraiser showed
          <input
            type="text"
            value={addrDraft}
            onChange={(e) => setAddrDraft(e.target.value)}
            placeholder="e.g. 123 Main St, Fort Pierce, FL"
            style={{ display: 'block', width: '100%', fontSize: 13, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 6, marginTop: 4, boxSizing: 'border-box' }}
            aria-label={`Property address for case ${lead.case_number}`}
          />
        </label>
        <label style={{ fontSize: 12.5, color: '#334155' }}>
          Parcel / folio number
          <input
            type="text"
            value={parcelDraft}
            onChange={(e) => setParcelDraft(e.target.value)}
            placeholder="The parcel number from the appraiser or the list"
            style={{ display: 'block', width: '100%', fontSize: 13, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 6, marginTop: 4, boxSizing: 'border-box' }}
            aria-label={`Parcel number for case ${lead.case_number}`}
          />
        </label>
        <div>
          <button type="button" onClick={save} disabled={busy} style={{ ...lightLinkBtn, opacity: busy ? 0.6 : 1 }}>
            {busy ? 'Saving…' : 'Save to this lead'}
          </button>
        </div>
        {msg && <p style={{ fontSize: 12.5, color: '#334155', margin: 0 }}>{msg}</p>}
      </div>
    </div>
  );
}

// ----------------------------------------------------------------
// Pipeline Board — the LeadCard panel (dark theme).
// ----------------------------------------------------------------
export function LeadFindProperty({
  lead,
  userId,
  onLeadUpdated,
  onOpenCounties,
}: {
  lead: Lead;
  userId?: string;
  onLeadUpdated?: (lead: Lead) => void;
  onOpenCounties?: () => void;
}) {
  const parcel = (lead.parcel_id || '').trim();
  const ownerName = (lead.owner_name || '').trim();
  const url = appraiserUrlForBoardLead(lead);
  const canSave = Boolean(userId && lead.id && onLeadUpdated);
  const [addrDraft, setAddrDraft] = useState('');
  const [parcelDraft, setParcelDraft] = useState(parcel);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function save() {
    const addr = addrDraft.trim();
    if (!addr) {
      setMsg('Type the property address the appraiser showed first.');
      return;
    }
    if (!userId || !lead.id || !onLeadUpdated) return;
    setBusy(true);
    setMsg('');
    try {
      const patch: Partial<Lead> = { property_address: addr };
      const foundParcel = parcelDraft.trim();
      if (foundParcel) patch.parcel_id = foundParcel;
      await updateLeadFields(userId, lead.id, patch);
      onLeadUpdated({ ...lead, property_address: addr, ...(foundParcel ? { parcel_id: foundParcel } : {}) });
      setMsg('Saved to this lead.');
    } catch {
      setMsg('That did not save — check your connection and try again.');
    }
    setBusy(false);
  }

  const countiesFallback = onOpenCounties ? (
    <button type="button" onClick={onOpenCounties} style={darkLinkBtn}>
      Open Counties &amp; Title — find this county&apos;s appraiser
    </button>
  ) : (
    <span style={{ color: '#94a3b8' }}>
      No verified appraiser link for this county yet — find it in Counties &amp; Title (the Records desk).
    </span>
  );

  return (
    <div style={{ marginTop: 8, background: '#1e293b', border: '1px solid #334155', borderRadius: 8, padding: '9px 10px' }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: '#e2e8f0' }}>Find the property</div>
      <p style={{ fontSize: 12, color: '#94a3b8', margin: '4px 0 0' }}>{FIND_PROPERTY_EXPLAINER}</p>
      {parcel ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 13, marginTop: 8 }}>
          <span style={{ color: '#e2e8f0' }}>
            Parcel number: <strong>{parcel}</strong>
          </span>
          <CopyTextButton text={parcel} label="Copy parcel number" style={darkBtn} />
          {url ? (
            <a href={url} target="_blank" rel="noreferrer" style={darkLinkBtn}>
              Find the address from this parcel number ↗
            </a>
          ) : (
            countiesFallback
          )}
        </div>
      ) : ownerName ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 13, marginTop: 8 }}>
          <CopyTextButton text={ownerName} label="Copy owner name" style={darkBtn} />
          {url ? (
            <a href={url} target="_blank" rel="noreferrer" style={darkLinkBtn}>
              Find the property from the owner&apos;s name ↗
            </a>
          ) : (
            countiesFallback
          )}
        </div>
      ) : (
        <p style={{ fontSize: 12.5, color: '#fbbf24', margin: '6px 0 0' }}>
          This lead has no owner name and no parcel number yet — add one in Leads, then search the appraiser.
        </p>
      )}
      {canSave && (
        <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>
          <input
            type="text"
            value={addrDraft}
            onChange={(e) => setAddrDraft(e.target.value)}
            placeholder="Property address — what the appraiser showed"
            style={{ fontSize: 13, padding: '6px 8px', borderRadius: 6, border: '1px solid #475569', background: '#0f172a', color: '#e2e8f0', width: '100%', boxSizing: 'border-box' }}
            aria-label="Property address found on the appraiser"
          />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              value={parcelDraft}
              onChange={(e) => setParcelDraft(e.target.value)}
              placeholder="Parcel / folio number"
              style={{ fontSize: 13, padding: '6px 8px', borderRadius: 6, border: '1px solid #475569', background: '#0f172a', color: '#e2e8f0', minWidth: 170 }}
              aria-label="Parcel number found on the appraiser"
            />
            <button
              type="button"
              onClick={save}
              disabled={busy || !addrDraft.trim()}
              style={{ ...darkBtn, background: '#065f46', color: '#fff', padding: '6px 11px', fontSize: 12.5, opacity: busy || !addrDraft.trim() ? 0.55 : 1, cursor: busy || !addrDraft.trim() ? 'not-allowed' : 'pointer' }}
            >
              {busy ? 'Saving…' : 'Save to this lead'}
            </button>
          </div>
          {msg && <p style={{ fontSize: 12, color: '#94a3b8', margin: 0 }}>{msg}</p>}
        </div>
      )}
    </div>
  );
}
