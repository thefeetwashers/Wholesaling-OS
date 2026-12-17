'use client';

// Slice 155 — Closing Tracker for one acquisition offer.
//
// The deal-to-close chain once an offer is under contract:
// which title company, whether the earnest money is in, the
// closing date, and whether the assignment fee actually
// arrived. The tracker is a RECORD, nothing more:
//
//   * The checklist at the top is derived ONLY from facts
//     saved on the offer — a box is checked only when its
//     fact exists. Nothing is auto-checked, pre-checked, or
//     marked done by the platform.
//   * The form starts from the offer's OWN saved values, or
//     empty. No amount, date, name, or note is ever prefilled
//     from anywhere else — the earnest money especially: a
//     baked-in EMD figure was rejected on this platform
//     before and stays rejected.
//   * The platform does not hold funds, does not move money,
//     does not verify anything with the title company, and
//     does not pay anyone. The title company is stored as the
//     NAME the wholesaler typed or picked — the existing
//     title_companies directory and title packet are not
//     rebuilt or replaced here.
//   * The payout fields are separate from the Slice 149
//     target fee on purpose: the target is what the
//     wholesaler aimed for; the payout is what they record
//     as actually received. One never overwrites the other.

import { useEffect, useState } from 'react';
import { updateAcquisitionOffer, type AcquisitionOffer } from '../lib/acquisition-offers';
import { loadTitleCompanies, type TitleCompanyRow } from '../lib/directories';
import { money } from '../lib/deal-pricing';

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

// A date column comes back as 'YYYY-MM-DD' (possibly with a
// time part on some drivers); a date input wants the first 10.
const dateInput = (v: string | null | undefined): string => {
  const t = clean(v);
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : '';
};

export default function ClosingTracker({
  offer,
  userId,
  onOfferUpdated,
}: {
  offer: AcquisitionOffer;
  userId: string;
  onOfferUpdated?: (row: AcquisitionOffer) => void;
}) {
  // Form state starts from the offer's OWN saved values, or
  // empty — never from anywhere else.
  const [titleCompany, setTitleCompany] = useState(offer.title_company_name || '');
  const [emdAmount, setEmdAmount] = useState(offer.emd_amount != null ? String(offer.emd_amount) : '');
  const [emdHeldBy, setEmdHeldBy] = useState(offer.emd_held_by || '');
  const [closingDate, setClosingDate] = useState(dateInput(offer.closing_date));
  const [payoutAmount, setPayoutAmount] = useState(offer.payout_amount != null ? String(offer.payout_amount) : '');
  const [payoutDate, setPayoutDate] = useState(dateInput(offer.payout_date));
  const [closingNotes, setClosingNotes] = useState(offer.closing_notes || '');
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  // Slice 177 — the title directory return path (TIT-5): the
  // approved directory rows, so the title company can be picked
  // instead of re-typed from the directory page. The pick fills
  // the same title_company_name field the tracker already saves
  // (the tracker stores the NAME — Slice 155 — so no new store
  // is needed); free text stays available for companies not in
  // the directory.
  const [directory, setDirectory] = useState<TitleCompanyRow[]>([]);
  useEffect(() => {
    if (!userId) return;
    let on = true;
    loadTitleCompanies().then((rows) => { if (on) setDirectory(rows || []); }).catch(() => {});
    return () => { on = false; };
  }, [userId]);

  // The checklist reads the SAVED offer, not the form being
  // typed in — a box checks only when the fact is on record.
  const status = offer.status || 'draft';
  const checks: { label: string; done: boolean }[] = [
    { label: 'Under contract', done: status === 'under_contract' || status === 'assigned' || status === 'closed' },
    { label: 'Title company named', done: clean(offer.title_company_name) !== '' },
    { label: 'Earnest money entered', done: offer.emd_amount != null },
    { label: 'Closing date set', done: dateInput(offer.closing_date) !== '' },
    { label: 'Assignment fee paid', done: offer.payout_amount != null && dateInput(offer.payout_date) !== '' },
  ];
  const paidLine =
    offer.payout_amount != null && dateInput(offer.payout_date) !== ''
      ? `Assignment fee received: ${money(offer.payout_amount)} on ${dateInput(offer.payout_date)}`
      : null;

  const parseMoney = (v: string, label: string): number | null => {
    if (v.trim() === '') return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) {
      throw new Error(`${label} must be a number of 0 or more, or left blank.`);
    }
    return n;
  };

  const save = async () => {
    if (!offer.id || saving) return;
    setSaveErr('');
    setSavedMsg('');
    let emd: number | null;
    let payout: number | null;
    try {
      emd = parseMoney(emdAmount, 'Earnest money');
      payout = parseMoney(payoutAmount, 'Assignment fee received');
    } catch (ex) {
      setSaveErr(ex instanceof Error ? ex.message : 'Check the amounts and try again.');
      return;
    }
    setSaving(true);
    try {
      const updated = await updateAcquisitionOffer(userId, offer.id, {
        title_company_name: titleCompany,
        emd_amount: emd,
        emd_held_by: emdHeldBy,
        closing_date: closingDate || null,
        payout_amount: payout,
        payout_date: payoutDate || null,
        closing_notes: closingNotes,
      });
      onOfferUpdated?.(updated);
      setSavedMsg('Saved');
    } catch (ex) {
      setSaveErr(ex instanceof Error ? ex.message : 'The closing details could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ borderTop: '1px solid #e2e8f0', marginTop: 12, paddingTop: 12 }}>
      <h4 style={{ fontSize: 15, margin: '0 0 4px' }}>Closing tracker — from contract to your fee</h4>
      <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 12px' }}>
        This tracker records what you enter — nothing more. The platform does not hold earnest money or your
        assignment fee, does not move money, and does not check anything with the title company. Your closing
        happens at the title company; this is your own record of it.
      </p>

      <p style={{ fontSize: 12.5, fontWeight: 700, color: '#334155', margin: '0 0 6px' }}>
        This checklist fills in only from what you enter below — nothing is marked done for you.
      </p>
      <ul style={{ listStyle: 'none', margin: '0 0 6px', padding: 0, display: 'grid', gap: 4 }}>
        {checks.map((c) => (
          <li key={c.label} style={{ fontSize: 13.5, color: c.done ? '#0f172a' : '#64748b' }}>
            <span aria-hidden="true" style={{ display: 'inline-block', width: 18 }}>{c.done ? '☑' : '☐'}</span>
            {c.label}
          </li>
        ))}
      </ul>
      {paidLine && (
        <p style={{ fontSize: 13.5, margin: '0 0 10px' }}>
          <strong>{paidLine}</strong>
        </p>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, maxWidth: 640 }}>
        <label style={labelStyle}>
          Title company name
          {directory.length > 0 && (
            <>
              <select
                value=""
                onChange={(e) => { if (e.target.value) setTitleCompany(e.target.value); }}
                style={{ ...inputStyle, marginBottom: 6 }}
              >
                <option value="">Pick from the title directory…</option>
                {directory.map((t) => (
                  <option key={t.id || t.name} value={t.name}>
                    {t.name}{t.states.length ? ` — ${t.states.join(', ')}` : ''}
                  </option>
                ))}
              </select>
            </>
          )}
          <input value={titleCompany} onChange={(e) => setTitleCompany(e.target.value)} placeholder="Title company name" style={inputStyle} />
          {directory.length > 0 && (
            <span style={{ fontSize: 12, color: '#94a3b8' }}>Picking fills the name above; type by hand for a company that is not listed.</span>
          )}
        </label>
        <label style={labelStyle}>
          Earnest money held by
          <input value={emdHeldBy} onChange={(e) => setEmdHeldBy(e.target.value)} placeholder="Who holds the earnest money" style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Earnest money amount ($)
          <input type="number" min={0} step="any" value={emdAmount} onChange={(e) => setEmdAmount(e.target.value)} placeholder="Earnest money amount" style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Closing date
          <input type="date" value={closingDate} onChange={(e) => setClosingDate(e.target.value)} style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Assignment fee received ($)
          <input type="number" min={0} step="any" value={payoutAmount} onChange={(e) => setPayoutAmount(e.target.value)} placeholder="Fee you actually received" style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Fee received on
          <input type="date" value={payoutDate} onChange={(e) => setPayoutDate(e.target.value)} style={inputStyle} />
        </label>
      </div>
      <label style={{ ...labelStyle, maxWidth: 640 }}>
        Closing notes
        <textarea value={closingNotes} onChange={(e) => setClosingNotes(e.target.value)} rows={3} placeholder="Anything you want to remember about this closing" style={inputStyle} />
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, cursor: saving ? 'wait' : 'pointer', fontSize: 13 }}
        >
          {saving ? 'Saving…' : 'Save closing details'}
        </button>
        <span style={{ fontSize: 12.5, color: '#475569' }}>
          Saving writes these facts onto this offer — the checklist above reads them back.
        </span>
      </div>
      {saveErr && <p style={{ fontSize: 12.5, color: '#b91c1c', margin: '8px 0 0' }}>{saveErr}</p>}
      {savedMsg && <p style={{ fontSize: 12.5, color: '#0f766e', margin: '8px 0 0' }}>{savedMsg}</p>}
    </div>
  );
}
