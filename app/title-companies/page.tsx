'use client';

// Slice 157 — Public title company submission form (/title-companies).
//
// A real title company submits its own directory listing. The
// form calls the SECURITY DEFINER RPC submit_title_company()
// (migration 20261215224500) — the submitter never writes the
// table directly, and the row lands as listing_status =
// 'pending_review', forced server-side. It appears in the title
// directory only after the operator approves it; nothing
// submitted here is listed instantly, and the success state
// promises review only — not approval, not referrals, not
// business.
//
// Slice 171 — the success state now keeps the row id the RPC
// returns and shows it in a "Save this submission ID" panel:
// the table collects no contact column, so the id is the
// company's only way back to its outcome. The StatusLookup
// section under the form takes that id and shows the company's
// name + status in plain words (Waiting for review / Approved
// / Not approved) through the title_company_status() RPC,
// which returns nothing else about any row.
//
// This mirrors the /agents pocket-listing form (Slice 135) in
// shape and styling. Fields match the title_companies table
// exactly (legacy baseline 20261119100300): company name, phone,
// website, states, the assignment-friendly and double-close
// flags, and notes. The table has no contact name/email or city
// column, so the form collects none. REAL ONLY: every field
// starts empty, no example company or placeholder phone number
// is shown, and the two service checkboxes start unchecked —
// the company states its own facts.

import { useState } from 'react';
import Link from 'next/link';
import { supabase, supabaseConfigured } from '../../lib/supabase';
import { AdSenseScript } from '../../components/AdSense';
import { submitTitleCompany, lookupTitleCompanyStatus, type TitleCompanyStatusResult } from '../../lib/title-companies';

// Slice 171 — plain words for the three listing states, shared
// by the post-submit panel and the status lookup below. The
// wording promises nothing beyond the state itself.
function statusWords(r: TitleCompanyStatusResult): string {
  if (r.listing_status === 'approved') return `Approved — ${r.name} is listed in the title directory.`;
  if (r.listing_status === 'rejected') return `Not approved — ${r.name} was reviewed and is not approved for the directory.`;
  return `Waiting for review — ${r.name} has been received and is waiting for the operator to review it. It is not in the directory yet.`;
}

function isMissingSetup(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /could not find the function|PGRST202|does not exist/i.test(msg);
}

// Slice 171 — check a submission's status with its ID. The ID
// is an unguessable uuid handed to the company at submit time;
// the lookup returns only that company's name + status.
function StatusLookup() {
  const [lookupId, setLookupId] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TitleCompanyStatusResult | null>(null);
  const [note, setNote] = useState('');

  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    setResult(null);
    setNote('');
    if (!lookupId.trim()) {
      setNote('Paste your submission ID first.');
      return;
    }
    setBusy(true);
    try {
      const r = await lookupTitleCompanyStatus(lookupId);
      if (!r) setNote('No submission found with that ID — check the ID and try again.');
      else setResult(r);
    } catch (ex) {
      if (isMissingSetup(ex)) {
        setNote('Status lookup is not set up on this deployment yet — try again later.');
      } else {
        setNote(ex instanceof Error ? ex.message : 'The status could not be checked.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ background: '#fff', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16, marginTop: 16 }}>
      <div style={{ fontSize: 16, fontWeight: 700 }}>Already submitted? Check your status</div>
      <p style={{ fontSize: 13, color: '#475569', margin: '4px 0 10px' }}>
        Enter the submission ID you were given when you submitted. You do not need an account — the ID itself is
        what looks your submission up, and the check shows only your company&apos;s name and its status.
      </p>
      <form onSubmit={check}>
        <label style={labelStyle}>
          Submission ID
          <input value={lookupId} onChange={(e) => setLookupId(e.target.value)} placeholder="The ID from your submission" style={inputStyle} />
        </label>
        <button
          type="submit"
          disabled={busy}
          style={{ padding: '9px 16px', borderRadius: 8, border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: busy ? 'wait' : 'pointer' }}
        >
          {busy ? 'Checking…' : 'Check status'}
        </button>
      </form>
      {result && <p style={{ fontSize: 14, fontWeight: 600, margin: '12px 0 0' }}>{statusWords(result)}</p>}
      {note && <p style={{ fontSize: 13, color: '#b91c1c', margin: '12px 0 0' }}>{note}</p>}
    </div>
  );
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

export default function TitleCompaniesPage() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [website, setWebsite] = useState('');
  const [statesText, setStatesText] = useState('');
  const [assignmentFriendly, setAssignmentFriendly] = useState(false);
  const [doubleCloseFriendly, setDoubleCloseFriendly] = useState(false);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submittedId, setSubmittedId] = useState('');

  const parseStates = (raw: string): string[] =>
    Array.from(
      new Set(
        raw
          .split(/[\s,]+/)
          .map((s) => s.trim().toUpperCase())
          .filter((s) => s.length > 0),
      ),
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || !phone.trim()) {
      setError('Fill in the company name and a contact phone number before submitting.');
      return;
    }
    const states = parseStates(statesText);
    for (const s of states) {
      if (!/^[A-Z]{2}$/.test(s)) {
        setError(`"${s}" is not a state code — enter states as 2-letter codes, separated by commas.`);
        return;
      }
    }
    const site = website.trim();
    if (site && !/^https?:\/\//i.test(site)) {
      setError('Website must start with http:// or https://.');
      return;
    }
    if (!supabaseConfigured || !supabase) {
      setError('Submissions are not configured on this deployment yet — try again later.');
      return;
    }
    setBusy(true);
    try {
      const id = await submitTitleCompany({
        name,
        phone,
        website: site || null,
        states,
        assignmentFriendly,
        doubleCloseFriendly,
        notes: notes.trim() || null,
      });
      // Slice 171 — the RPC returns the new row's id. Keep it:
      // it is the company's only way back to its status (the
      // table collects no contact column to reach them with).
      setSubmittedId(id);
      setSubmitted(true);
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : 'The listing could not be submitted.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif', background: '#0f172a', color: '#e2e8f0', minHeight: '100vh' }}>
      <p style={{ fontSize: 13 }}>
        <Link href="/" style={{ color: '#93c5fd' }}>← WholesalingOS home</Link> ·{' '}
        <Link href="/join" style={{ color: '#93c5fd' }}>Join WholesalingOS</Link>
      </p>
      <h1 style={{ fontSize: 26, margin: '8px 0 4px' }}>Title Companies: List Your Company</h1>
      <p style={{ fontSize: 14, color: '#cbd5e1', marginTop: 0 }}>
        Submit your company for the WholesalingOS title directory that wholesalers use when they pick a title
        company for an escrow file. Every submission is reviewed by the operator first — your listing appears in
        the directory only after approval. Submitting does not promise approval, referrals, or business, and
        there is no fee to submit.
      </p>

      {submitted ? (
        <div style={{ background: '#fff', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: 10, padding: 24 }}>
          <div style={{ fontSize: 18, fontWeight: 700 }}>Received — thank you.</div>
          <p style={{ fontSize: 14, color: '#475569' }}>
            Your listing is pending review and appears in the directory only after approval. Nothing about your
            company is shown to wholesalers until then.
          </p>
          {submittedId && (
            <div style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: 8, padding: '12px 14px', margin: '0 0 14px' }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>Save this submission ID:</div>
              <div style={{ fontSize: 15, fontFamily: 'ui-monospace, monospace', wordBreak: 'break-all', margin: '4px 0' }}>{submittedId}</div>
              <p style={{ fontSize: 13, color: '#475569', margin: 0 }}>
                What happens next: the operator reviews your submission. If it is approved, your company appears
                in the title directory; if it is not approved, that is the final status. We have no email or
                contact on file for your company, so this ID is how you check the outcome — enter it in the
                status check below any time to see Waiting for review, Approved, or Not approved.
              </p>
            </div>
          )}
          <button
            onClick={() => {
              setSubmitted(false);
              setSubmittedId('');
              setName(''); setPhone(''); setWebsite(''); setStatesText('');
              setAssignmentFriendly(false); setDoubleCloseFriendly(false); setNotes('');
            }}
            style={{ padding: '9px 16px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#0f172a', fontWeight: 600, cursor: 'pointer' }}
          >
            Submit another company
          </button>
        </div>
      ) : (
        <form onSubmit={submit} style={{ background: '#fff', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
          {error && <p style={{ color: '#b91c1c', fontSize: 13, margin: '0 0 10px' }}>{error}</p>}
          <label style={labelStyle}>
            Company name *
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Your title company's legal name" style={inputStyle} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={labelStyle}>
              Contact phone *
              <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone number wholesalers should call" style={inputStyle} />
            </label>
            <label style={labelStyle}>
              Website (optional)
              <input type="url" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://…" style={inputStyle} />
            </label>
          </div>
          <label style={labelStyle}>
            States you serve (2-letter codes, separated by commas)
            <input value={statesText} onChange={(e) => setStatesText(e.target.value)} placeholder="FL, TX, GA" style={inputStyle} />
          </label>
          <label style={{ display: 'flex', gap: 8, fontSize: 13, marginBottom: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={assignmentFriendly} onChange={(e) => setAssignmentFriendly(e.target.checked)} />
            We handle assignment contracts
          </label>
          <label style={{ display: 'flex', gap: 8, fontSize: 13, marginBottom: 12, alignItems: 'center' }}>
            <input type="checkbox" checked={doubleCloseFriendly} onChange={(e) => setDoubleCloseFriendly(e.target.checked)} />
            We handle double closings
          </label>
          <label style={labelStyle}>
            Notes (optional — shown in the directory with your listing after approval)
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Anything a wholesaler should know about working with your company" style={inputStyle} />
          </label>
          <button
            type="submit"
            disabled={busy}
            style={{ padding: '10px 18px', borderRadius: 8, border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: busy ? 'wait' : 'pointer' }}
          >
            {busy ? 'Submitting…' : 'Submit for review'}
          </button>
          <p style={{ fontSize: 12, color: '#475569', margin: '10px 0 0' }}>
            By submitting, you confirm the details above are your company&apos;s own. Check only the services your
            company actually handles — the operator reviews every submission before it is listed.
          </p>
        </form>
      )}
      <StatusLookup />
      <AdSenseScript />
    </main>
  );
}
