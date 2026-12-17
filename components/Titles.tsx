'use client';

import { useEffect, useState } from 'react';
import { supabaseConfigured } from '../lib/supabase';
import { loadTitleCompanies, type TitleCompanyRow } from '../lib/directories';
import { CopyTextButton } from './FindProperty';

// Title directory, ported from the old prototype. The SEEDS below are
// built-in examples, shown only in the signed-out / unconfigured case
// and labelled per row as examples (Slice 163, G-DATA-4).
// Only CLOSED Title carries verified Handles badges in the prototype; all others are
// "advertises investor services — confirm directly." User additions are labeled unverified.
const SEEDS = [
  { name: 'CLOSED Title', states: 'FL, TN, TX, OH, OK, UT', website: 'https://www.closedtitle.com/investors', note: 'Advertises assignments, double closings, subject-to. Confirm directly.' },
  { name: 'Empora Title', states: 'OH, KY, IN, MI, MO, PA, FL', website: '', note: 'Investor-focused; confirm your transaction structure directly.' },
  { name: 'Marina Title', states: 'FL', website: 'https://marinatitle.com', note: 'Attorney-owned; serving wholesalers since 2014 per their site.' },
  { name: 'FL Title', states: 'FL', website: '', note: 'Advertises A-to-B / B-to-C back-to-back closings. Verify.' },
  { name: 'Shield Title Agency', states: 'AZ', website: '', note: 'Phoenix-based; investors-and-wholesalers desk per publisher listing. Verify.' },
  { name: 'Title One USA', states: '', website: 'https://titleoneusa.com/for-local-investors/', note: 'Investor-centric; assignments, double closings, subject-to per their site.' },
  { name: '24 Hour Closing', states: 'NC, SC', website: 'https://24hourclose.com/wholesaling-real-estate/4/', note: 'Closing law firm serving NC/SC; investor-friendly per their site.' },
];

export default function Titles({ userId }: { userId: string | null }) {
  const [added, setAdded] = useState<{ name: string; states: string }[]>([]);
  const [rows, setRows] = useState<TitleCompanyRow[] | null>(null);
  // Slice 163 (G-DATA-4): loading / error / loaded are separate
  // states. On error NO companies are shown — the seed examples
  // are never presented as the directory after a failed read.
  // The seeds remain only for the signed-out, unconfigured case.
  const [loadState, setLoadState] = useState<'loading' | 'error' | 'loaded' | 'seed'>('loading');
  useEffect(() => {
    if (userId && supabaseConfigured) {
      setLoadState('loading');
      loadTitleCompanies()
        .then((r) => {
          if (r) { setRows(r); setLoadState('loaded'); }
          else setLoadState('seed');
        })
        .catch(() => setLoadState('error'));
    } else {
      setLoadState('seed');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  const shown = loadState === 'loaded'
    ? (rows ?? [])
    : loadState === 'seed'
      ? SEEDS.map((s) => ({ name: s.name, states: s.states.split(',').map((x) => x.trim()).filter(Boolean), website: s.website || null, notes: s.note }))
      : [];
  const [name, setName] = useState(''); const [states, setStates] = useState('');

  return (
    <section style={{ background: '#1e293b', padding: 20, borderRadius: 12, marginTop: 24 }}>
      <h2>Title Companies</h2>
      {loadState === 'loading' && (
        <p style={{ fontSize: 13, color: '#94a3b8' }}>Loading title companies…</p>
      )}
      {loadState === 'error' && (
        <p style={{ fontSize: 13, color: '#fca5a5' }}>Title companies could not load — refresh to try again. No companies are shown rather than the wrong ones.</p>
      )}
      {loadState === 'loaded' && (
        <p style={{ fontSize: 13, color: '#94a3b8' }}>Source: Supabase title_companies (seed rows + your own)</p>
      )}
      {loadState === 'seed' && (
        <p style={{ fontSize: 13, color: '#94a3b8' }}>Source: Built-in example companies — sign in with Supabase configured to read the title companies saved in the database. These examples are not the database rows, and only CLOSED Title carries verified-handles badges in the prototype; the rest advertise investor services — confirm directly.</p>
      )}
      <p style={{ fontSize: 13, color: '#94a3b8' }}>
        Run a title company? <a href="/title-companies" style={{ color: '#93c5fd' }}>Submit your company for this directory</a> — a submission appears here only after operator review.
      </p>
      {userId && (
        <p style={{ fontSize: 13, color: '#94a3b8' }}>
          Working a closing? You don&apos;t have to re-type a company from here: on an offer&apos;s Closing
          tracker (Acquisition Desk), the title company field now has a directory picker that fills the
          name in for you — and the Copy name button on each row above carries it anywhere else.
        </p>
      )}
      <ul>
        {shown.map((t) => <li key={t.name}><strong>{t.name}</strong> {t.states.length ? `— ${t.states.join(', ')}` : ''} {t.website ? <a href={t.website} target="_blank" rel="noreferrer">{t.website}</a> : ''} — {t.notes}{' '}<CopyTextButton text={t.name} label="Copy name" style={{ fontSize: 12, padding: '2px 8px' }} />{loadState === 'seed' && <><br /><span style={{ fontSize: 12, color: '#fbbf24' }}>example — not a database record</span></>}{(t as { id?: string }).id ? <><br /><span style={{ fontSize: 12, color: '#94a3b8' }}>Database record ID: {(t as { id?: string }).id}</span></> : ''}</li>)}
        {added.map((t) => <li key={t.name}><strong>{t.name}</strong> — {t.states} — <em>unverified user addition</em></li>)}
      </ul>
      <input placeholder="Add a title company you verified yourself" value={name} onChange={(e) => setName(e.target.value)} style={{ marginRight: 8 }} />
      <input placeholder="States" value={states} onChange={(e) => setStates(e.target.value)} style={{ marginRight: 8 }} />
      <button onClick={() => { if (name.trim()) { setAdded([{ name, states }, ...added]); setName(''); setStates(''); } }}>Add (unverified)</button>
    </section>
  );
}
