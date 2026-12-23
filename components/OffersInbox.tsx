'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  fetchOffersForMyDeals,
  fetchBuyerPublicNames,
  decideOffer,
  counterOffer,
  offerDealLabel,
  type DealOffer,
  type OfferDealLabel,
  type BuyerPublicName,
} from '../lib/deal-offers';
import { openCopilot } from '../lib/ai-copilot';

// Slice 172 — the Offers Inbox: every offer on the signed-in
// wholesaler's own published deals, in ONE list (the Slice 168
// journey audit's BUY-3/WHO-2 — before this surface, an owner
// learned about an offer only by re-opening that deal's page).
// The homepage promise names this surface: "The wholesaler sees
// it in their offers inbox and decides there — accept, counter
// at a new price, or decline."
//
// The loader (fetchOffersForMyDeals) is fenced to the caller's
// own deals twice over — it only ever queries the caller's own
// deal ids, and the deal_offers SELECT policy returns offers to
// a deal's owner only for that owner's deals. The header counts
// come from the same loaded rows the sidebar badge counts
// (fetchMyDealOfferCounts runs the same loader): pending =
// waiting on you; countered = waiting on the buyer. A load
// failure says the count could not be counted — never a number
// that was not counted, never a fake zero.
//
// Counter money starts EMPTY: the counter price input opens
// blank on every row, every time, and counterOffer rejects a
// missing or non-positive price instead of inventing one.

const money = (n: number | null | undefined): string =>
  n == null ? 'not provided' : `$${Math.round(n).toLocaleString()}`;

const STATUS_WORDS: Record<string, string> = {
  pending: 'Waiting on you',
  countered: 'Countered — waiting on the buyer',
  accepted: 'Accepted',
  declined: 'Declined',
  withdrawn: 'Withdrawn by the buyer',
};

// Slice 188 — Copilot help drafting a counter. The context is
// built ONLY from fields the Copilot practice already carries
// (the deal page's analyzeDeal is the model): the deal's public
// place fields (city, state, ZIP, county, property type), the
// owner's own asking price, and the negotiation numbers the
// owner is party to — the buyer's offer, earnest money, closing
// date, and the counter price the owner has typed into the open
// counter form. NEVER the buyer's name or company (a name is
// never Copilot context), NEVER the counter note (free text),
// NEVER a street address or phone number — a published deal
// holds none, and openCopilot redacts phone patterns again at
// the choke point. Flood zone is not included: this surface
// never loads it (the deal page computes it at the ZIP centroid
// for its own view); no new channel was built to fetch it.
const COPILOT_COUNTER_QUESTION =
  'Help me draft a counter-offer I can send this buyer — give me the exact wording and the reasoning, using only the numbers in my context. I will decide and send it myself; nothing is sent by the platform.';

function counterContext(o: DealOffer, deal: OfferDealLabel | undefined, typedCounter: string): string {
  const parts: string[] = ['Offer negotiation on my published deal'];
  const place = [deal?.city, deal?.state].filter(Boolean).join(', ');
  if (place) parts.push(deal?.zip ? `${place} ${deal.zip}` : place);
  if (deal?.county) parts.push(`${deal.county} County`);
  if (deal?.property_type) parts.push(deal.property_type);
  if (deal?.asking_price != null) parts.push(`my asking price ${money(deal.asking_price)}`);
  parts.push(`a buyer offered ${money(o.offer_price)}`);
  if (o.emd_amount != null) parts.push(`earnest money ${money(o.emd_amount)}`);
  if (o.closing_date) parts.push(`close by ${o.closing_date}`);
  const c = typedCounter.trim();
  if (c !== '') {
    const v = Number(c.replace(/[^0-9.]/g, ''));
    if (Number.isFinite(v) && v > 0) parts.push(`my counter so far ${money(v)}`);
  }
  parts.push('waiting on my decision');
  return parts.join(' — ');
}

const COPILOT_DOOR_NOTE =
  'The Copilot drafts — you decide and you send; nothing is sent by the platform. It sees only the city, county, property type, and the offer numbers on this row — never names, street addresses, or phone numbers.';

export default function OffersInbox({ userId }: { userId: string }) {
  const [offers, setOffers] = useState<DealOffer[]>([]);
  const [dealsById, setDealsById] = useState<Record<string, OfferDealLabel>>({});
  const [names, setNames] = useState<Record<string, BuyerPublicName>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState('');
  const [counterOpenId, setCounterOpenId] = useState('');
  const [counterPrice, setCounterPrice] = useState('');
  const [counterNote, setCounterNote] = useState('');

  const load = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { offers: rows, dealsById: deals } = await fetchOffersForMyDeals(userId);
      setOffers(rows);
      setDealsById(deals);
      const ids = [...new Set(rows.map((o) => o.buyer_id).filter(Boolean))] as string[];
      if (ids.length > 0) setNames(await fetchBuyerPublicNames(ids));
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

  const decide = async (offer: DealOffer, decision: 'accepted' | 'declined') => {
    if (!offer.id || busyId) return;
    setMsg('');
    setErr('');
    setBusyId(offer.id);
    try {
      await decideOffer(offer.id, decision);
      setOffers((prev) => prev.map((o) => (o.id === offer.id ? { ...o, status: decision } : o)));
      setMsg(
        decision === 'accepted'
          ? 'Offer accepted — open the deal page to draft the assignment contract from it.'
          : 'Offer declined.'
      );
    } catch (e) {
      setErr((e as Error)?.message || 'The offer could not be decided.');
    } finally {
      setBusyId('');
    }
  };

  const openCounter = (offer: DealOffer) => {
    // The counter form always opens with an EMPTY price — the
    // owner types the number; nothing is carried in for them.
    setCounterOpenId(offer.id || '');
    setCounterPrice('');
    setCounterNote('');
    setMsg('');
    setErr('');
  };

  const sendCounter = async (offer: DealOffer) => {
    if (!offer.id || busyId) return;
    setMsg('');
    setErr('');
    setBusyId(offer.id);
    try {
      const price = counterPrice.trim() === '' ? null : Number(counterPrice.replace(/[^0-9.]/g, ''));
      await counterOffer(offer.id, price, counterNote);
      setOffers((prev) =>
        prev.map((o) =>
          o.id === offer.id
            ? { ...o, status: 'countered', counter_price: price, counter_note: counterNote.trim() || null }
            : o
        )
      );
      setCounterOpenId('');
      setCounterPrice('');
      setCounterNote('');
      setMsg('Counter sent — the buyer can accept it or withdraw in their own offers list.');
    } catch (e) {
      setErr((e as Error)?.message || 'The counter could not be sent.');
    } finally {
      setBusyId('');
    }
  };

  const waitingOnYou = offers.filter((o) => (o.status || 'pending') === 'pending').length;
  const waitingOnBuyer = offers.filter((o) => o.status === 'countered').length;

  return (
    <div
      style={{
        background: '#0f172a',
        border: '1px solid #334155',
        borderRadius: 10,
        padding: 16,
        marginTop: 16,
        color: '#e2e8f0',
      }}
    >
      <h2 style={{ fontSize: 19, margin: '0 0 4px' }}>Offers Inbox</h2>
      <p style={{ fontSize: 13, color: '#94a3b8', margin: '0 0 12px' }}>
        Every offer buyers have made on your published deals, in one place. Offers are visible only to you,
        the buyer who made each one, and the operator.
      </p>

      {loading ? (
        <p style={{ fontSize: 14 }}>Loading your offers…</p>
      ) : loadError ? (
        <p style={{ fontSize: 14, color: '#f87171' }}>
          Your offers could not be loaded, so the waiting count could not be counted. {loadError}
        </p>
      ) : (
        <>
          <p style={{ fontSize: 14, margin: '0 0 12px' }}>
            <strong>{waitingOnYou}</strong> waiting on you · <strong>{waitingOnBuyer}</strong> waiting on the buyer
          </p>
          {msg && <p style={{ fontSize: 13.5, color: '#34d399' }}>{msg}</p>}
          {err && <p style={{ fontSize: 13.5, color: '#f87171' }}>{err}</p>}
          {offers.length === 0 ? (
            <p style={{ fontSize: 14, margin: 0 }}>
              No offers yet. When a buyer offers on one of your published deals, it lands here.
            </p>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {offers.map((o) => {
                const deal = dealsById[o.deal_id];
                const label = offerDealLabel(deal) || 'Your published deal';
                const name = o.buyer_id ? names[o.buyer_id] : undefined;
                const buyerLabel = name?.display_name
                  ? `${name.display_name}${name.company_name ? ` — ${name.company_name}` : ''}`
                  : 'Buyer (no public profile)';
                const status = o.status || 'pending';
                return (
                  <li
                    key={o.id}
                    style={{ borderTop: '1px solid #1e293b', padding: '12px 0' }}
                  >
                    <div style={{ fontSize: 14 }}>
                      <strong>{money(o.offer_price)}</strong>
                      {' · '}EMD: {o.emd_amount != null ? money(o.emd_amount) : 'not provided'}
                      {' · '}Close by: {o.closing_date || 'not provided'}
                    </div>
                    <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 2 }}>
                      {label}
                      {' · '}
                      {buyerLabel}
                      {o.created_at ? ` · ${new Date(o.created_at).toLocaleDateString()}` : ''}
                      {' · '}
                      <span style={{ color: '#e2e8f0' }}>{STATUS_WORDS[status] || status}</span>
                    </div>
                    {status === 'countered' && (
                      <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 2 }}>
                        Your counter: <strong style={{ color: '#e2e8f0' }}>{money(o.counter_price)}</strong>
                        {o.counter_note ? ` · “${o.counter_note}”` : ''}
                      </div>
                    )}
                    {status === 'pending' && counterOpenId !== o.id && (
                      <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          onClick={() => decide(o, 'accepted')}
                          disabled={busyId === o.id}
                          style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                        >
                          Accept offer
                        </button>
                        <button
                          onClick={() => openCounter(o)}
                          disabled={busyId === o.id}
                          style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #475569', background: 'transparent', color: '#e2e8f0', cursor: 'pointer' }}
                        >
                          Counter
                        </button>
                        <button
                          onClick={() => decide(o, 'declined')}
                          disabled={busyId === o.id}
                          style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #475569', background: 'transparent', color: '#e2e8f0', cursor: 'pointer' }}
                        >
                          Decline
                        </button>
                      </div>
                    )}
                    {status === 'pending' && counterOpenId !== o.id && (
                      <div style={{ marginTop: 8 }}>
                        <button
                          onClick={() => openCopilot(counterContext(o, deal, ''), COPILOT_COUNTER_QUESTION)}
                          style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #475569', background: 'transparent', color: '#e2e8f0', cursor: 'pointer' }}
                        >
                          Get the Copilot&apos;s help drafting a counter
                        </button>
                        <p style={{ fontSize: 12, color: '#94a3b8', margin: '6px 0 0' }}>{COPILOT_DOOR_NOTE}</p>
                      </div>
                    )}
                    {status === 'pending' && counterOpenId === o.id && (
                      <div style={{ marginTop: 8, background: '#1e293b', border: '1px solid #334155', borderRadius: 8, padding: 12 }}>
                        <label style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
                          Your counter price ($) *
                          <input
                            value={counterPrice}
                            onChange={(e) => setCounterPrice(e.target.value)}
                            placeholder=""
                            inputMode="decimal"
                            style={{ display: 'block', width: '100%', marginTop: 3, padding: 8, border: '1px solid #475569', borderRadius: 6, fontSize: 14, boxSizing: 'border-box', background: '#0f172a', color: '#e2e8f0' }}
                          />
                        </label>
                        <label style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
                          Note to the buyer — optional
                          <input
                            value={counterNote}
                            onChange={(e) => setCounterNote(e.target.value)}
                            placeholder=""
                            style={{ display: 'block', width: '100%', marginTop: 3, padding: 8, border: '1px solid #475569', borderRadius: 6, fontSize: 14, boxSizing: 'border-box', background: '#0f172a', color: '#e2e8f0' }}
                          />
                        </label>
                        <div style={{ marginBottom: 8 }}>
                          <button
                            onClick={() => openCopilot(counterContext(o, deal, counterPrice), COPILOT_COUNTER_QUESTION)}
                            style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #475569', background: 'transparent', color: '#e2e8f0', cursor: 'pointer' }}
                          >
                            Get the Copilot&apos;s help drafting a counter
                          </button>
                          <p style={{ fontSize: 12, color: '#94a3b8', margin: '6px 0 0' }}>{COPILOT_DOOR_NOTE}</p>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            onClick={() => sendCounter(o)}
                            disabled={busyId === o.id || counterPrice.trim() === ''}
                            style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: counterPrice.trim() === '' ? 'not-allowed' : 'pointer', opacity: counterPrice.trim() === '' ? 0.5 : 1 }}
                          >
                            Send counter
                          </button>
                          <button
                            onClick={() => setCounterOpenId('')}
                            disabled={busyId === o.id}
                            style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #475569', background: 'transparent', color: '#e2e8f0', cursor: 'pointer' }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                    {status === 'accepted' && (
                      <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 6 }}>
                        <Link href={`/deals/${o.deal_id}`} style={{ color: '#6ee7b7' }}>
                          Open the deal page to draft the assignment contract
                        </Link>{' '}
                        — the draft carries this offer&apos;s price
                        {o.counter_price != null ? ' (the counter price the buyer accepted)' : ''}.
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
