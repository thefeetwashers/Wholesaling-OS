'use client';

import { useEffect, useState } from 'react';
import { loadDealFlowCounts, dealFlowNextStep, type DealFlowCounts } from '../lib/deal-flow';

// Slice 152 — the Deal Flow Command Center strip: the wholesaler's
// whole pipeline in six stages, on the dashboard, above everything
// else. EVERY number is counted live from the wholesaler's own
// rows by lib/deal-flow (their acquisition offers, their published
// deals, their published buy boxes) — honest zeros when there are
// none, nothing projected, nothing decorative dressed up as data.
// Each stage links to the desk that does that stage's work; the
// routes are the app's real routes (/acquire, /buyers, /deals).
// The "Your next step" line is computed from those same counts by
// dealFlowNextStep — plain, deterministic, no urgency, no
// earnings language anywhere in this panel.

interface Stage {
  name: string;
  count: number | null; // null = the entry stage, no count shown
  countLabel?: string;
  line: string;
  links: { href: string; label: string }[];
}

function stagesFor(counts: DealFlowCounts): Stage[] {
  return [
    {
      name: 'Find',
      count: null,
      line: 'Pull foreclosure sales, save a listing you found, or work the distressed and probate lists.',
      links: [{ href: '/acquire', label: 'Open Deal Sources' }],
    },
    {
      name: 'Offer',
      count: counts.offerStage,
      countLabel: 'offers in play',
      line: 'Draft offers and send them to sellers from your Acquisition Desk.',
      links: [{ href: '/acquire', label: 'Acquisition Desk' }],
    },
    {
      name: 'Under Contract',
      count: counts.underContractStage,
      countLabel: 'accepted or under contract',
      line: 'Get the draft contract signed — the Under Contract Kit on each offer drafts the agreement, the assignment, and the realtor note.',
      links: [{ href: '/acquire', label: 'Acquisition Desk' }],
    },
    {
      name: 'Buyers',
      count: counts.myPublishedDeals,
      countLabel: 'published deals',
      line: 'Publish the deal so cash buyers and funds with matching buy boxes can see it and be matched.',
      links: [
        { href: '/buyers', label: 'Cash Buyers' },
        { href: '/acquire', label: 'Find Buyers panel' },
      ],
    },
    {
      name: 'Assigned',
      count: counts.assigned,
      countLabel: 'offers assigned',
      line: 'Your buyer takes over the contract — follow the deal to closing on the marketplace.',
      links: [{ href: '/deals', label: 'Off-Market Deals' }],
    },
    {
      name: 'Closed/Paid',
      count: counts.closed,
      countLabel: 'offers closed',
      line: 'Closed offers on your Acquisition Desk — the end of the flow.',
      links: [{ href: '/acquire', label: 'Acquisition Desk' }],
    },
  ];
}

const cardStyle: React.CSSProperties = {
  flex: '1 1 150px',
  minWidth: 150,
  background: 'rgba(2,6,23,0.55)',
  border: '1px solid rgba(148,163,184,0.25)',
  borderRadius: 12,
  padding: '12px 14px',
};

const linkStyle: React.CSSProperties = {
  display: 'inline-block',
  marginTop: 10,
  marginRight: 8,
  background: 'rgba(16,185,129,0.15)',
  color: '#a7f3d0',
  border: '1px solid rgba(16,185,129,0.45)',
  borderRadius: 999,
  padding: '6px 12px',
  fontSize: 12.5,
  fontWeight: 700,
  textDecoration: 'none',
};

export default function DealFlow({ userId }: { userId: string }) {
  const [counts, setCounts] = useState<DealFlowCounts | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    loadDealFlowCounts(userId)
      .then((c) => {
        if (live) setCounts(c);
      })
      .catch((e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : 'The pipeline counts could not be loaded.');
      });
    return () => {
      live = false;
    };
  }, [userId]);

  return (
    <section
      id="deal-flow"
      style={{
        background: 'linear-gradient(135deg, #064e3b 0%, #0b2e26 55%, #0b1220 100%)',
        border: '1px solid rgba(16,185,129,0.35)',
        borderRadius: 14,
        padding: '18px 20px',
        marginBottom: 16,
      }}
    >
      <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>Deal Flow</h2>
      <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '0 0 14px', maxWidth: 720 }}>
        Your whole pipeline in one strip — every count below is counted from your own offers and deals, nothing else.
      </p>
      {error ? (
        <p style={{ fontSize: 13.5, color: '#fca5a5', margin: 0 }}>
          Your pipeline counts could not be loaded ({error}). Your offers and deals are unchanged — reload the page to try again.
        </p>
      ) : !counts ? (
        <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: 0 }}>Loading your pipeline…</p>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'stretch' }}>
            {stagesFor(counts).map((stage, i, all) => (
              <div key={stage.name} style={{ display: 'flex', gap: 8, alignItems: 'stretch', flex: '1 1 150px' }}>
                <div style={cardStyle}>
                  <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: '#6ee7b7' }}>
                    {i + 1}. {stage.name}
                  </div>
                  {stage.count !== null && (
                    <div style={{ marginTop: 6 }}>
                      <span style={{ fontSize: 26, fontWeight: 800, color: '#fff' }}>{stage.count}</span>{' '}
                      <span style={{ fontSize: 12, color: '#cbd5e1' }}>{stage.countLabel}</span>
                    </div>
                  )}
                  <p style={{ fontSize: 12.5, color: '#cbd5e1', margin: '6px 0 0' }}>{stage.line}</p>
                  <div>
                    {stage.links.map((l) => (
                      <a key={l.label} href={l.href} style={linkStyle}>
                        {l.label}
                      </a>
                    ))}
                  </div>
                </div>
                {i < all.length - 1 && (
                  <div aria-hidden style={{ alignSelf: 'center', color: '#6ee7b7', fontWeight: 800 }}>
                    →
                  </div>
                )}
              </div>
            ))}
          </div>
          <p style={{ fontSize: 14, color: '#fff', margin: '14px 0 0' }}>
            <strong>Your next step:</strong> {dealFlowNextStep(counts)}
          </p>
        </>
      )}
    </section>
  );
}
