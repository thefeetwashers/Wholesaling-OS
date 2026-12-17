// Slice 144 — public portfolio page (/portfolio/[token]).
//
// No sign-in is needed to view via the link — the share_token
// IS the credential. Shows the portfolio name and its deals'
// public-safe fields only: city/state/ZIP, asking price, ARV
// when set, fund-ready badge. NEVER a street address, NEVER
// seller contact. Totals compute only from numbers already
// typed on those deals; blanks stay blank, never 0. A bad token
// is an honest "not found" — never a faked portfolio.

'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  loadPortfolioByToken,
  portfolioTotals,
  type PortfolioShareResponse,
} from '../../../lib/portfolio';
import FundReadyBadge from '../../../components/FundReadyBadge';

const money = (n: number | null | undefined): string =>
  n == null ? 'not provided' : `$${Math.round(n).toLocaleString()}`;

export default function PortfolioPage() {
  const params = useParams();
  const token = typeof params?.token === 'string' ? params.token : '';
  const [data, setData] = useState<PortfolioShareResponse | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    let live = true;
    loadPortfolioByToken(token)
      .then((res) => {
        if (live) setData(res);
      })
      .catch((e) => {
        if (!live) return;
        const msg = (e as Error)?.message || '';
        if (/did not match a portfolio/i.test(msg)) setNotFound(true);
        else setError(msg || 'This portfolio could not be loaded.');
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [token]);

  if (loading) {
    return (
      <main style={{ maxWidth: 900, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
        <p style={{ fontSize: 14, color: '#cbd5e1' }}>Loading portfolio…</p>
      </main>
    );
  }

  if (notFound || !data) {
    return (
      <main style={{ maxWidth: 900, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
        <h1 style={{ fontSize: 24 }}>Portfolio not found.</h1>
        <p style={{ fontSize: 14, color: '#cbd5e1' }}>
          This link did not match a portfolio — it may have been removed, or the link is wrong.{' '}
          {error}
        </p>
        <p style={{ fontSize: 14 }}>
          <Link href="/deals">Browse published deals</Link>
        </p>
      </main>
    );
  }

  const totals = portfolioTotals(data.deals);

  return (
    <main style={{ maxWidth: 900, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <p style={{ fontSize: 13 }}>
        <Link href="/deals">← All deals</Link>
      </p>
      <h1 style={{ fontSize: 26, margin: '8px 0 4px' }}>{data.portfolio.name}</h1>
      <p style={{ fontSize: 14, color: '#cbd5e1', marginTop: 0 }}>
        A portfolio of off-market deals, shared by private link. Locations show the ZIP area only —
        street addresses are hidden. Details are submitter-provided — confirm the property&apos;s
        condition and supporting estimates with the submitter before making a decision.
      </p>
      <p style={{ fontSize: 14 }}>
        {totals.dealCount} {totals.dealCount === 1 ? 'home' : 'homes'}
        {' · '}Asking prices total:{' '}
        {totals.askingPriceSum != null ? `$${Math.round(totals.askingPriceSum).toLocaleString()}` : 'not provided'}
        {totals.askingPriceCount > 0 ? ` (${totals.askingPriceCount} of ${totals.dealCount} priced)` : ''}
        {' · '}Average ARV:{' '}
        {totals.averageArv != null ? `$${Math.round(totals.averageArv).toLocaleString()}` : 'not provided'}
        {totals.arvCount > 0 ? ` (${totals.arvCount} of ${totals.dealCount} with an ARV)` : ''}
      </p>
      {data.deals.length === 0 ? (
        <p style={{ fontSize: 14, color: '#cbd5e1' }}>
          This portfolio has no deals in it yet.
        </p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))', gap: 14 }}>
          {data.deals.map((d) => (
            <article
              key={d.id}
              style={{ background: '#fff', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}
            >
              <div style={{ fontSize: 16, fontWeight: 700 }}>
                {d.city || 'City not given'}
                {d.state ? `, ${d.state}` : ''} {d.zip || ''}
              </div>
              <p style={{ fontSize: 13.5, color: '#475569', margin: '6px 0' }}>
                Asking price: {money(d.asking_price)}
              </p>
              <p style={{ fontSize: 13.5, color: '#475569', margin: '6px 0' }}>
                Est. ARV:{' '}
                {d.arv_low == null && d.arv_high == null
                  ? 'not provided'
                  : d.arv_low != null && d.arv_high != null
                    ? `${money(d.arv_low)}–${money(d.arv_high)}`
                    : money(d.arv_low ?? d.arv_high)}
              </p>
              <FundReadyBadge fundReady={d.fund_ready} />
              {/* Slice 176 (audit FUND-6) — the card is a door,
                  not a dead end: the deal page is where a
                  visitor responds, makes an offer, and — when
                  both sides agree — shares contact. */}
              <p style={{ fontSize: 13.5, margin: '10px 0 0' }}>
                <Link href={`/deals/${d.id}`} style={{ color: '#1d4ed8', fontWeight: 700 }}>
                  View this deal — respond or make an offer
                </Link>
              </p>
              <p style={{ fontSize: 12.5, color: '#475569', margin: '4px 0 0' }}>
                Contact works through the deal page: respond there, and the wholesaler&apos;s contact is
                shared when you both agree to share.
              </p>
            </article>
          ))}
        </div>
      )}
      <p style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 24 }}>
        WholesalingOS is a connection platform, not a broker, lender, title company, or legal advisor.
      </p>
    </main>
  );
}
