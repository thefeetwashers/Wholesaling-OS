'use client';

import { openCopilot } from '../lib/ai-copilot';

// Slice 185 — the Three Powers panel on the dashboard home: three
// labeled doors to the three EXISTING surfaces the system is
// built on, in the Creative Deal Path's shape and mount (directly
// under it, wholesaler only). Entry points only — nothing is
// moved or re-mounted here:
//   - The AI Copilot door calls lib/ai-copilot's openCopilot(),
//     the Copilot's ONLY open mechanism (Slice 137); the widget
//     itself still lives in the root layout exactly as before.
//   - The Off-Market door is the Distressed Finder route.
//   - The Creative door is the Creative Finance Desk anchor on
//     /acquire (Slice 182).
// The Copilot copy keeps the standing honesty: it runs on the
// wholesaler's own key (BYOK), and with no key saved it says it
// is not connected rather than pretending to answer.

const linkBtn: React.CSSProperties = {
  display: 'inline-block', background: 'rgba(148,163,184,0.12)', color: '#fff',
  border: '1px solid rgba(148,163,184,0.35)', borderRadius: 999, padding: '7px 13px',
  fontSize: 13, fontWeight: 700, textDecoration: 'none', cursor: 'pointer',
};
const linkBtnPrimary: React.CSSProperties = { ...linkBtn, background: '#059669', border: '1px solid #059669' };

const card: React.CSSProperties = {
  background: '#0f172a', border: '1px solid #334155', borderRadius: 10, padding: '14px 16px',
};

export default function ThreePowersPanel() {
  return (
    <section style={{ background: '#1e293b', border: '1px solid rgba(13,148,136,0.4)', borderRadius: 14, padding: '18px 20px', marginTop: 16 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>⚡ Three Powers — one system</h2>
      <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: 0, maxWidth: 760 }}>
        The three powers every deal in this office runs on, each one a door to the desk that already does
        the work: find it off-market, structure it creative, and let the Copilot check your thinking.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10, marginTop: 14 }}>
        <div style={card}>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>🤖 The Power of AI</div>
          <p style={{ fontSize: 13, color: '#cbd5e1', margin: '6px 0 12px', lineHeight: 1.55 }}>
            The AI Deal Copilot, opened with a deal&rsquo;s context — its city, county, and flood zone.
            It runs on your own AI key, saved in My Providers and never shared; with no key saved it says
            it is not connected instead of pretending.
          </p>
          <button
            type="button"
            style={linkBtnPrimary}
            onClick={() => openCopilot('Opened from the dashboard Three Powers panel — check my thinking on a deal.')}
          >
            Open the AI Deal Copilot
          </button>
        </div>
        <div style={card}>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>🔎 Off-Market Deals</div>
          <p style={{ fontSize: 13, color: '#cbd5e1', margin: '6px 0 12px', lineHeight: 1.55 }}>
            The distress lanes — foreclosure, probate, eviction, and code violations — each pointing at
            the official source it came from, in the Distressed Finder.
          </p>
          <a href="/distressed-finder" style={linkBtn}>Open the Distressed Finder</a>
        </div>
        <div style={card}>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>🧮 Creative Financing</div>
          <p style={{ fontSize: 13, color: '#cbd5e1', margin: '6px 0 12px', lineHeight: 1.55 }}>
            The Creative Finance Desk on the Acquisition Desk: the analyzer that starts empty and runs on
            your own typed numbers, the closing workflow, and the contract kit.
          </p>
          <a href="/acquire#creative-finance" style={linkBtn}>Open the Creative Finance Desk</a>
        </div>
      </div>
    </section>
  );
}
