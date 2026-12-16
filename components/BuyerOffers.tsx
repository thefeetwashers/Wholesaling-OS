'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  fetchAllMyOffers,
  acceptCounterOffer,
  withdrawOffer,
  offerDealLabel,
  type DealOffer,
  type OfferDealLabel,
} from '../lib/deal-offers';

// Slice 172 — the buyer's My Offers: every offer the signed-in
// buyer has made on published deals, in one place on their
// portal home (the Slice 168 journey audit's BUY-4 — before
// this surface, a buyer learned an offer's outcome only by
// reloading that deal's page, and could not at all once the
// owner unpublished it).
//
// The offers load from the buyer's OWN rows (fetchAllMyOffers
// filters buyer_id = the caller, and the deal_offers SELECT
// policy keys on buyer_id with no published-state condition),
// so an offer's outcome stays visible here even when its deal
// is later unpublished. The deal's label is read separately and
// can come back missing for an unpublished deal — the row then
// says so plainly instead of hiding the offer. When the owner
// counters, the counter price + note render here with the
// buyer's two moves: Accept counter (the accepted price becomes
// the counter price — acceptCounterOffer adopts it in the same
// write) or Withdraw (declining a counter is withdrawing the
// offer, the buyer's one path).

const money = (n: number | null | undefined): string =>
  n == null ? 'not provided' : `$${Math.round(n).toLocaleString()}`;

const STATUS_WORDS: Record<string, string> = {
  pending: 'Waiting for the wholesaler’s decision',
  countered: 'The wholesaler countered',
  accepted: 'Accepted',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
};

const card: React.CSSProperties = {
  background: '#1e293b',
  border: '1px solid rgba(148,163,184,0.25)',
  padding: 20,
  borderRadius: 14,
  marginTop: 16,
};

export default function BuyerOffers({ userId }: { userId: string }) {
  const [offers, setOffers] = useState<DealOffer[]>([]);
  const [dealsById, setDealsById] = useState<Record<string, OfferDealLabel>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState('');

  const load = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { offers: rows, dealsById: deals } = await fetchAllMyOffers(userId);
      setOffers(rows);
      setDealsById(deals);
    } catch (e) {
      setLoadError((e as Error)?.message || 'Your offers could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const acceptCounter = async (offer: DealOffer) => {
    if (!offer.id || busyId) return;
    setMsg('');
    setErr('');
    setBusyId(offer.id);
    try {
      await acceptCounterOffer(offer.id);
      setOffers((prev) =>
        prev.map((o) =>
          o.id === offer.id
            ? { ...o, status: 'accepted', offer_price: o.counter_price ?? o.offer_price }
            : o
        )
      );
      setMsg('Counter accepted — the accepted price is the counter price. The wholesaler can draft the assignment from the deal page.');
    } catch (e) {
      setErr((e as Error)?.message || 'The counter could not be accepted.');
    } finally {
      setBusyId('');
    }
  };

  const withdraw = async (offer: DealOffer) => {
    if (!offer.id || busyId) return;
    setMsg('');
    setErr('');
    setBusyId(offer.id);
    try {
      await withdrawOffer(offer.id);
      setOffers((prev) => prev.map((o) => (o.id === offer.id ? { ...o, status: 'withdrawn' } : o)));
      setMsg('Offer withdrawn.');
    } catch (e) {
      setErr((e as Error)?.message || 'The offer could not be withdrawn.');
    } finally {
      setBusyId('');
    }
  };

  // A buyer with no published-deal offers sees nothing at all —
  // this section exists for buyers who have offered, and an
  // always-empty card would be noise on every buyer home. A load
  // FAILURE still renders, so a buyer whose offers exist but
  // could not load is told so instead of seeing silence.
  if (!loading && !loadError && offers.length === 0) return null;

  return (
    <section style={card}>
      <h3 style={{ marginTop: 0 }}>My offers on published deals</h3>
      <p style={{ fontSize: 13, color: '#94a3b8', marginTop: 0 }}>
        Every offer you have made on a published deal, with its outcome. Your offers stay visible here even
        if a deal is later unpublished.
      </p>
      {loading ? (
        <p style={{ fontSize: 14 }}>Loading your offers…</p>
      ) : loadError ? (
        <p style={{ fontSize: 14, color: '#f87171' }}>Your offers could not be loaded. {loadError}</p>
      ) : (
        <>
          {msg && <p style={{ fontSize: 13, color: '#34d399' }}>{msg}</p>}
          {err && <p style={{ fontSize: 13, color: '#f87171' }}>{err}</p>}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {offers.map((o) => {
              const deal = dealsById[o.deal_id];
              const label = offerDealLabel(deal);
              const status = o.status || 'pending';
              return (
                <li key={o.id} style={{ borderTop: '1px solid rgba(148,163,184,0.2)', padding: '12px 0' }}>
                  <div style={{ fontSize: 14 }}>
                    <strong>{money(o.offer_price)}</strong>
                    {' · '}EMD: {o.emd_amount != null ? money(o.emd_amount) : 'not provided'}
                    {' · '}Close by: {o.closing_date || 'not provided'}
                  </div>
                  <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 2 }}>
                    {label ? (
                      deal?.published ? (
                        <Link href={`/deals/${o.deal_id}`} style={{ color: '#6ee7b7' }}>
                          {label}
                        </Link>
                      ) : (
                        label
                      )
                    ) : (
                      'A deal that is no longer published'
                    )}
                    {o.created_at ? ` · ${new Date(o.created_at).toLocaleDateString()}` : ''}
                    {' · '}
                    <span style={{ color: '#e2e8f0' }}>{STATUS_WORDS[status] || status}</span>
                  </div>
                  {status === 'countered' && (
                    <div style={{ fontSize: 13.5, marginTop: 6 }}>
                      Countered at <strong>{money(o.counter_price)}</strong>
                      {o.counter_note ? (
                        <>
                          {' '}— “{o.counter_note}”
                        </>
                      ) : (
                        ''
                      )}
                      <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          onClick={() => acceptCounter(o)}
                          disabled={busyId === o.id}
                          style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                        >
                          Accept counter at {money(o.counter_price)}
                        </button>
                        <button
                          onClick={() => withdraw(o)}
                          disabled={busyId === o.id}
                          style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid rgba(148,163,184,0.4)', background: 'transparent', color: '#e2e8f0', cursor: 'pointer' }}
                        >
                          Withdraw offer
                        </button>
                      </div>
                    </div>
                  )}
                  {status === 'pending' && (
                    <div style={{ marginTop: 8 }}>
                      <button
                        onClick={() => withdraw(o)}
                        disabled={busyId === o.id}
                        style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid rgba(148,163,184,0.4)', background: 'transparent', color: '#e2e8f0', cursor: 'pointer', fontSize: 12 }}
                      >
                        Withdraw
                      </button>
                    </div>
                  )}
                  {status === 'accepted' && (
                    <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 4 }}>
                      Accepted at {money(o.offer_price)}
                      {o.counter_price != null ? ' — the counter price you accepted' : ''}. An accepted offer
                      is a decision in the app; the assignment contract is drafted separately by the
                      wholesaler.
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
