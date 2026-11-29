// Slice 144 — the Fund-ready badge.
//
// Renders ONLY when the deal really is fund-ready (all five
// checklist flags true, set by hand by the wholesaler who owns
// the deal). The exact honest copy always rides with the badge
// so a fund buyer never mistakes the wholesaler's own checklist
// for platform verification. Renders nothing when not
// fund-ready — never a "not fund-ready" label.

import { FUND_READY_BADGE_COPY } from '../lib/fund-ready';

export default function FundReadyBadge({ fundReady }: { fundReady: boolean }) {
  if (!fundReady) return null;
  return (
    <span style={{ display: 'block', marginTop: 6 }}>
      <span
        style={{
          display: 'inline-block',
          background: '#0f766e',
          color: '#fff',
          fontSize: 12,
          fontWeight: 700,
          padding: '3px 9px',
          borderRadius: 999,
        }}
      >
        ✓ Fund-ready
      </span>
      <span style={{ display: 'block', fontSize: 12, color: '#64748b', marginTop: 4 }}>
        {FUND_READY_BADGE_COPY}
      </span>
    </span>
  );
}
