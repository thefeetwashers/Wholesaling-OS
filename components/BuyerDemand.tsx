'use client';

// Slice 156 — Buyer Demand panel for /buyers.
//
// Where the registered buyer demand actually is: real counts
// of PUBLISHED buy boxes grouped by state, then county within
// the state (aggregation in lib/buyer-demand.ts, fed from the
// same rows the page already loads — no new query, no new
// table read). Counts only: no names, no contact details, no
// email or phone anywhere in this panel — the same rule the
// /buyers cards follow. The price band on a group comes only
// from numbers buyers typed on their own boxes; a group where
// nobody typed a price reads "price not stated", never $0 and
// never a filled-in range. No dollar totals beyond the
// per-group band, no income language, no map, no pins — a
// clean grouped list only.

import { useMemo } from 'react';
import {
  aggregateBuyerDemand,
  type DemandPriceBand,
  type PublishedBuyBoxForDemand,
} from '../lib/buyer-demand';

function money(n: number): string {
  return `$${Number(n).toLocaleString()}`;
}

// The band renders only what buyers typed: both bounds, one
// bound, or "price not stated" when the band is null.
function bandText(band: DemandPriceBand | null): string {
  if (!band) return 'price not stated';
  if (band.low != null && band.high != null) return `${money(band.low)} – ${money(band.high)}`;
  if (band.low != null) return `from ${money(band.low)}`;
  if (band.high != null) return `up to ${money(band.high)}`;
  return 'price not stated';
}

function buyerWord(n: number): string {
  return n === 1 ? 'buyer' : 'buyers';
}

export default function BuyerDemand({ boxes }: { boxes: PublishedBuyBoxForDemand[] }) {
  const demand = useMemo(() => aggregateBuyerDemand(boxes), [boxes]);
  const { summary } = demand;

  return (
    <section style={{ background: '#0f172a', padding: 16, borderRadius: 12, marginTop: 16 }}>
      <h2 style={{ fontSize: 15, margin: '0 0 8px' }}>Where buyers want property</h2>
      <p style={{ fontSize: 13, color: '#94a3b8', margin: '0 0 10px', lineHeight: 1.6 }}>
        Counts come only from buy boxes buyers chose to publish here. A market with no buyers
        listed has none registered yet — that does not mean there is no demand there.
      </p>
      {summary.totalBoxes === 0 ? (
        <p style={{ fontSize: 13.5, color: '#94a3b8', margin: 0 }}>
          No published buy boxes yet — when buyers publish what they are looking for, their
          markets show up here.
        </p>
      ) : (
        <>
          <p style={{ fontSize: 13, color: '#cbd5e1', margin: '0 0 6px' }}>
            {summary.totalBoxes} published buy {summary.totalBoxes === 1 ? 'box' : 'boxes'} ·{' '}
            {summary.stateCount} {summary.stateCount === 1 ? 'state' : 'states'} ·{' '}
            {summary.countyCount} {summary.countyCount === 1 ? 'county' : 'counties'}
          </p>
          {demand.states.map((g) => (
            <div key={g.state ?? '__no_state__'} style={{ borderTop: '1px solid #1e293b', padding: '10px 0 2px' }}>
              <p style={{ fontSize: 14, fontWeight: 700, margin: '0 0 2px' }}>
                {g.state ?? 'State not stated'} — {g.buyerCount} {buyerWord(g.buyerCount)}
              </p>
              <p style={{ fontSize: 12.5, color: '#94a3b8', margin: '0 0 6px' }}>
                Price band: {bandText(g.priceBand)}
                {g.propertyTypes.length > 0 ? ` · Types: ${g.propertyTypes.join(', ')}` : ''}
              </p>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {g.counties.map((c) => (
                  <li
                    key={c.county ?? '__no_county__'}
                    style={{ fontSize: 13.5, padding: '5px 0 5px 14px', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'baseline' }}
                  >
                    <span style={{ minWidth: 170 }}>{c.county ?? 'County not stated'}</span>
                    <span>
                      {c.buyerCount} {buyerWord(c.buyerCount)}
                    </span>
                    <span style={{ color: '#94a3b8' }}>{bandText(c.priceBand)}</span>
                    {c.propertyTypes.length > 0 && (
                      <span style={{ color: '#94a3b8' }}>{c.propertyTypes.join(', ')}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
