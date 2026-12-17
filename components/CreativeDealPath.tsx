'use client';

import type { ReactNode } from 'react';
import { CREATIVE_DEAL_PATH, CREATIVE_PATH_INTRO } from '../lib/creative-deal-path';

// Slice 181 — the Creative Deal Path: the beginner's A-to-Z
// for creative finance, in the First Deal Path's shape and
// mount (dashboard, wholesaler only, directly under the First
// Deal Path). One deliberate difference, stated on its face:
// these steps carry NO check marks. The First Deal Path can
// compute its checks from the wholesaler's own records; the
// creative setup steps (an entity, a servicer account) happen
// outside the portal, so there is nothing truthful to check
// them against — numbered guidance instead of fake progress.
// Every action points at a real route or a real dashboard
// view; where no surface exists, the step's copy says so.

const linkBtn: React.CSSProperties = {
  display: 'inline-block', background: 'rgba(148,163,184,0.12)', color: '#fff',
  border: '1px solid rgba(148,163,184,0.35)', borderRadius: 999, padding: '7px 13px',
  fontSize: 13, fontWeight: 700, textDecoration: 'none', cursor: 'pointer',
};
const linkBtnPrimary: React.CSSProperties = { ...linkBtn, background: '#059669', border: '1px solid #059669' };

export default function CreativeDealPath({
  onNavigate,
}: {
  onNavigate?: (view: string) => void;
}) {
  const actionBtn = (a: { label: string; href?: string; view?: string }, primary: boolean): ReactNode => {
    if (a.view && onNavigate) {
      const view = a.view;
      return (
        <button key={a.label} type="button" style={primary ? linkBtnPrimary : linkBtn} onClick={() => onNavigate(view)}>
          {a.label}
        </button>
      );
    }
    return (
      <a key={a.label} href={a.href || '/'} style={primary ? linkBtnPrimary : linkBtn}>{a.label}</a>
    );
  };

  return (
    <section id="creative-deal-path" style={{ background: '#1e293b', border: '1px solid rgba(13,148,136,0.4)', borderRadius: 14, padding: '18px 20px', marginTop: 16 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>🧩 Creative Deal Path — from scratch to a closed creative deal</h2>
      <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: 0, maxWidth: 760 }}>{CREATIVE_PATH_INTRO}</p>

      <ol style={{ listStyle: 'none', padding: 0, margin: '14px 0 0', display: 'grid', gap: 10 }}>
        {CREATIVE_DEAL_PATH.map((step, i) => (
          <li
            key={step.title}
            style={{
              display: 'flex', gap: 12, alignItems: 'flex-start',
              background: '#0f172a', border: '1px solid #334155',
              borderRadius: 10, padding: '12px 14px',
            }}
          >
            <span
              aria-hidden
              style={{
                flex: '0 0 auto', width: 30, height: 30, borderRadius: 999,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 15, fontWeight: 800, background: '#0d9488', color: '#fff',
              }}
            >
              {i + 1}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{step.title}</div>
              <p style={{ fontSize: 13.5, color: '#fde68a', margin: '4px 0 0', maxWidth: 720 }}>{step.why}</p>
              {step.points.map((p) => (
                <p key={p.slice(0, 32)} style={{ fontSize: 13.5, color: '#cbd5e1', margin: '6px 0 0', maxWidth: 720 }}>{p}</p>
              ))}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 9 }}>
                {step.actions.map((a, j) => actionBtn(a, j === 0))}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
