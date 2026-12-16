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
import { submitTitleCompany } from '../../lib/title-companies';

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
      await submitTitleCompany({
        name,
        phone,
        website: site || null,
        states,
        assignmentFriendly,
        doubleCloseFriendly,
        notes: notes.trim() || null,
      });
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
          <button
            onClick={() => {
              setSubmitted(false);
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
    </main>
  );
}
