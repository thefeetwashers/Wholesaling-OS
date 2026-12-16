'use client';

import { useEffect, useState } from 'react';
import { loadDeskSetup, type DeskSetupState } from '../lib/desk-setup';

// Slice 166 — "Set up your wholesaling desk": the newcomer
// onboarding checklist. Five setup steps, each checked from
// the wholesaler's OWN real records through lib/desk-setup
// (outreach identity, My Providers key status, own buy box,
// own leads / probate leads, own published deals / offers).
// There is no stored checklist state and no "mark done"
// anywhere — completion is computed on every load, and when
// all five are done the card collapses to one line with a
// reopen link (the reopen choice is this session's UI state
// only; nothing is saved).

const linkBtn: React.CSSProperties = {
  display: 'inline-block', background: 'rgba(148,163,184,0.12)', color: '#fff',
  border: '1px solid rgba(148,163,184,0.35)', borderRadius: 999, padding: '7px 13px',
  fontSize: 13, fontWeight: 700, textDecoration: 'none', cursor: 'pointer',
};
const linkBtnPrimary: React.CSSProperties = { ...linkBtn, background: '#059669', border: '1px solid #059669' };

export default function DeskSetupChecklist({
  userId,
  onNavigate,
}: {
  userId: string;
  onNavigate?: (view: string) => void;
}) {
  const [state, setState] = useState<DeskSetupState | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [reopened, setReopened] = useState(false);

  useEffect(() => {
    let live = true;
    loadDeskSetup(userId)
      .then((s) => { if (live) { setState(s); setLoadError(s.loadFailed); } })
      .catch(() => { if (live) setLoadError(true); });
    return () => { live = false; };
  }, [userId]);

  const viewBtn = (view: string, label: string, primary = false) =>
    onNavigate ? (
      <button key={view + label} type="button" style={primary ? linkBtnPrimary : linkBtn} onClick={() => onNavigate(view)}>
        {label}
      </button>
    ) : (
      <a key={view + label} href="/" style={primary ? linkBtnPrimary : linkBtn}>{label}</a>
    );
  const routeBtn = (href: string, label: string, primary = false) => (
    <a key={href + label} href={href} style={primary ? linkBtnPrimary : linkBtn}>{label}</a>
  );

  if (loadError) {
    return (
      <section style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 14, padding: '18px 20px', marginTop: 16 }}>
        <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>🧰 Set up your wholesaling desk</h2>
        <p style={{ fontSize: 13.5, color: '#fca5a5', marginTop: 8 }}>
          Your setup checklist could not load — refresh to try again. Your records are saved; nothing was lost.
        </p>
      </section>
    );
  }
  if (state === null) {
    return (
      <section style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 14, padding: '18px 20px', marginTop: 16 }}>
        <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>🧰 Set up your wholesaling desk</h2>
        <p style={{ fontSize: 13.5, color: '#94a3b8', marginTop: 8 }}>Loading your setup…</p>
      </section>
    );
  }

  if (state.allDone && !reopened) {
    return (
      <section style={{ background: '#1e293b', border: '1px solid rgba(16,185,129,0.35)', borderRadius: 14, padding: '14px 20px', marginTop: 16 }}>
        <p style={{ fontSize: 14.5, margin: 0 }}>
          <strong>Your desk is set up ✓</strong>{' '}
          <button type="button" onClick={() => setReopened(true)} style={{ background: 'none', border: 'none', color: '#4ade80', cursor: 'pointer', fontSize: 13.5, textDecoration: 'underline', padding: 0 }}>
            See the checklist
          </button>
        </p>
      </section>
    );
  }

  const rows: { title: string; done: boolean; line: string; action: React.ReactNode }[] = [
    {
      title: 'Save your outreach identity',
      done: state.identitySaved,
      line: 'Your company name, your name, and your phone — they ride on every first text and email you send a seller, so people know a real company is reaching out.',
      action: viewBtn('board', 'Open the Pipeline Board — the identity card is at the top', true),
    },
    {
      title: 'Save a provider key in My Providers',
      done: state.providerSaved,
      line: 'Your own keys power your texting, email, and listing lookups. Saving a key here only records that it is saved — it is not proof the provider is connected yet.',
      action: routeBtn('#my-providers', 'Open My Providers — just below on this dashboard', true),
    },
    {
      title: 'Save your buy box',
      done: state.buyBoxSaved,
      line: 'Your buy box says what you want to buy — areas, prices, property types — so matching deals can find you.',
      action: viewBtn('cashbuyers', 'Open Buyer Networks — your buy box is there', true),
    },
    {
      title: 'Add your first lead',
      done: state.firstLead,
      line: 'Every deal starts as a lead. Add one by hand in Field Capture, or import a list — it lands on your Pipeline Board as a New lead.',
      action: viewBtn('field', 'Open Field Capture — add a lead', true),
    },
    {
      title: 'Publish a deal or make an offer',
      done: state.dealOrOffer,
      line: 'Put your first deal on the marketplace, or put your first offer in writing on the Acquisition Desk — either one lights this step.',
      action: routeBtn('/acquire', 'Open the Acquisition Desk', true),
    },
  ];

  return (
    <section style={{ background: '#1e293b', border: '1px solid rgba(16,185,129,0.35)', borderRadius: 14, padding: '18px 20px', marginTop: 16 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>🧰 Set up your wholesaling desk</h2>
      <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: 0, maxWidth: 760 }}>
        Five one-time setup steps. Each one checks itself off from what is actually saved in your
        portal — nothing is marked done for you.
        <> You are at <strong style={{ color: '#fff' }}>{state.doneCount} of 5</strong> steps.</>
      </p>
      <ol style={{ listStyle: 'none', padding: 0, margin: '14px 0 0', display: 'grid', gap: 10 }}>
        {rows.map((row, i) => (
          <li
            key={row.title}
            style={{
              display: 'flex', gap: 12, alignItems: 'flex-start',
              background: '#0f172a', border: `1px solid ${row.done ? 'rgba(16,185,129,0.55)' : '#334155'}`,
              borderRadius: 10, padding: '12px 14px',
            }}
          >
            <span
              aria-hidden
              style={{
                flex: '0 0 auto', width: 30, height: 30, borderRadius: 999,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 15, fontWeight: 800,
                background: row.done ? '#059669' : '#334155', color: '#fff',
              }}
            >
              {row.done ? '✓' : i + 1}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>
                {row.title}
                {row.done && <span style={{ fontSize: 12.5, color: '#4ade80', fontWeight: 600 }}> · done — it is on your records</span>}
              </div>
              {!row.done && (
                <>
                  <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '4px 0 0', maxWidth: 720 }}>{row.line}</p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 9 }}>{row.action}</div>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
