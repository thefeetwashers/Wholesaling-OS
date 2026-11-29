'use client';

import { useEffect, useState } from 'react';
import { loadDashboardBand, type DashboardBandData } from '../lib/kpis';
import ProofCaption from './ProofCaption';

// Slice 43 — the dashboard headline band: the wholesaler's four
// numbers plus the pipeline stage tracker. Definitions are printed
// on the panel because a number without its definition is marketing.
// Revenue counts only deals marked closed; buyers are counted, never
// labeled "vetted" — the platform verifies closings, not people.

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

export default function DashboardBand({ userId }: { userId: string }) {
  const [band, setBand] = useState<DashboardBandData | null>(null);
  const [failed, setFailed] = useState(false);
  // Slice 136 — loading / error / unavailable stay distinct: a null
  // band after loading means "sign-in not configured", not "loading".
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let live = true;
    loadDashboardBand(userId)
      .then((b) => { if (live) { setBand(b); setLoaded(true); } })
      .catch(() => { if (live) { setFailed(true); setLoaded(true); } });
    return () => { live = false; };
  }, [userId]);

  if (failed) {
    return (
      <section style={{ background: '#1e293b', padding: 20, borderRadius: 12, marginBottom: 16 }}>
        <h2 style={{ marginTop: 0 }}>Your numbers</h2>
        <p style={{ fontSize: 13.5, color: '#fca5a5', margin: 0 }}>
          Your numbers could not be loaded — the counts are unknown right now, not zero.
          Check your connection and reload the page to try again.
        </p>
      </section>
    );
  }
  if (!band) {
    if (!loaded) {
      return (
        <section style={{ background: '#1e293b', padding: 20, borderRadius: 12, marginBottom: 16 }}>
          <p style={{ fontSize: 13.5, color: '#94a3b8', margin: 0 }}>Loading your numbers…</p>
        </section>
      );
    }
    return (
      <section style={{ background: '#1e293b', padding: 20, borderRadius: 12, marginBottom: 16 }}>
        <h2 style={{ marginTop: 0 }}>Your numbers</h2>
        <p style={{ fontSize: 13.5, color: '#94a3b8', margin: 0 }}>
          Your numbers are unavailable — sign-in is not configured on this deployment, so nothing is counted here.
        </p>
      </section>
    );
  }

  const stages = [
    { label: 'Leads in play', value: band.stages.leadsInPlay },
    { label: 'In negotiation — open offers', value: band.stages.inNegotiation },
    { label: 'Under contract — A–B signed', value: band.stages.underContract },
    { label: 'Ready to close — closing scheduled', value: band.stages.readyToClose },
  ];
  const maxStage = Math.max(1, ...stages.map((s) => s.value));

  const card = (title: string, big: string, sub: string) => (
    <div style={{ background: '#0f172a', borderRadius: 10, padding: '12px 14px', minWidth: 180, flex: '1 1 180px' }}>
      <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.4 }}>{title}</div>
      <div style={{ fontSize: 24, fontWeight: 700, margin: '2px 0' }}>{big}</div>
      <div style={{ fontSize: 12.5, color: '#94a3b8' }}>{sub}</div>
    </div>
  );

  return (
    <section style={{ background: '#1e293b', padding: 20, borderRadius: 12, marginBottom: 16 }}>
      <h2 style={{ marginTop: 0 }}>Your numbers</h2>
      <ProofCaption>Counted from your own records — your leads, your offers, your signed deals, and your recorded closings. Nothing here is estimated, projected, or borrowed from anyone else’s office.</ProofCaption>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {card('Revenue — this month', money(band.revenueMonth),
          `${band.revenueMonthCount} closing${band.revenueMonthCount === 1 ? '' : 's'} recorded · ${money(band.revenueYear)} this year (${band.revenueYearCount})`)}
        {card('Active contracts locked up', String(band.activeContracts),
          `A–B signed, not yet closed · ${money(band.feesInPipeline)} in assignment fees riding on them`)}
        {card('Cash buyers', String(band.buyersTotal),
          `on your list · ${band.buyersWithClosings} portal buyer${band.buyersWithClosings === 1 ? '' : 's'} with closing records here`)}
        {card('Follow-ups due', String(band.overdueFollowUps + band.dueToday),
          `${band.overdueFollowUps} overdue · ${band.dueToday} due today — work them from the call queue in Leads`)}
      </div>

      <h3 style={{ marginBottom: 6 }}>Pipeline</h3>
      {stages.map((s) => (
        // Slice 145 — 320px overflow: the row wraps, the label
        // shrinks instead of holding a fixed 250px, and the bar
        // caps at the row width. No render check was run — this
        // is a defensive style fix only, verified by reading.
        <div key={s.label} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 5, fontSize: 13.5 }}>
          <span style={{ flex: '0 1 250px', minWidth: 0, maxWidth: '100%', color: '#cbd5e1' }}>{s.label}</span>
          <span style={{ background: '#2563eb', height: 14, borderRadius: 4, width: `${Math.max(2, (s.value / maxStage) * 320)}px`, maxWidth: '100%', minWidth: 0, flexShrink: 1 }} />
          <strong>{s.value}</strong>
        </div>
      ))}
      <p style={{ fontSize: 12.5, color: '#94a3b8', marginBottom: 0 }}>
        Revenue counts assignment fees on deals you marked closed — nothing projected, nothing estimated.
        Buyer closings are counted from platform records (accepted offers, B–C signings, escrow outcomes);
        proof-of-funds claims stay labeled self-reported in the Buyers view.
      </p>
    </section>
  );
}
