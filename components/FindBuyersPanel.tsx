'use client';

// Slice 149 — Find Buyers & Funds panel, one per acquisition
// offer on the Acquisition Desk (/acquire).
//
// What it shows, and what it never does:
//   * Matching REGISTERED buyers and funds = published buy boxes
//     matched with the existing matcher (lib/match-buy-box.ts
//     findMatchingBuyers) against this offer's county / ZIP /
//     state / price. A buyer-type filter (the five Slice 142
//     types, hedge fund and cash buyer included) narrows the
//     list. Cards show the public-safe fields only — type badge,
//     markets, ZIPs, states, price range, rehab tolerance. A
//     matched buyer's email/phone is not on the buy box and is
//     never shown here — ONE exception (Slice 176, audit
//     FUND-5): a hedge fund that OPTED IN to showing its
//     acquisition-team contact gets a "Show acquisition
//     contact" button that calls the same Slice 142 RPC the
//     /buyers directory uses, and — when this offer is linked
//     to a published deal — a "Send this deal to this fund"
//     button that records the share inside the portal
//     (lib/fund-shares.ts). The opt-in IS the consent; a fund
//     that did not opt in shows no contact and no send button.
//   * A hedge fund appears here ONLY because the fund itself
//     published a buy box. Private fund rows in the owner's Cash
//     Buyers CRM are never listed and never contacted from this
//     panel — hedge funds are never blasted (Slices 142/144).
//   * A research link into the existing corporate-buyer finder
//     (dashboard → Counties & Title → Property Lookup) for this
//     property's county, with that finder's own caveats: public
//     records, research only, not opted-in buyers.
//   * When the offer is accepted or under contract AND the
//     property is a published deal, a user-tapped "Send to
//     matching buyers" button reuses the existing match-alert
//     flow (lib/match-alerts.ts invokeMatchAlert → the
//     dispatcher), which sends only to buyers who opted in to
//     alerts, through the owner's own providers. When the
//     property is NOT a published deal yet, the panel says so
//     plainly and points at the publish step / a link picker for
//     the owner's own published deals. Nothing here sends on its
//     own, and no send is ever claimed beyond what the
//     dispatcher reports back.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase, supabaseConfigured } from '../lib/supabase';
import { findMatchingBuyers, type BuyBoxForMatching } from '../lib/match-buy-box';
import { BUYER_TYPES, buyerTypeLabel, normalizeBuyerType, type BuyerType } from '../lib/buyer-types';
import { invokeMatchAlert } from '../lib/match-alerts';
import { buyerTotal, money as dealMoney } from '../lib/deal-pricing';
import { linkAcquisitionOfferDeal, type AcquisitionOffer } from '../lib/acquisition-offers';
import {
  loadShareForFundPair,
  sendDealToRegisteredFund,
  type FundShare,
} from '../lib/fund-shares';

interface AcquisitionContact {
  contact_name: string;
  contact_email: string;
  contact_phone: string;
}

const money = (n: number | null | undefined): string =>
  n == null ? 'not provided' : `$${Math.round(n).toLocaleString()}`;

interface MyDealLite {
  id: string;
  city: string | null;
  state: string | null;
  zip: string | null;
  asking_price: number | null;
  status: string | null;
}

export default function FindBuyersPanel({
  offer,
  userId,
  onOfferUpdated,
}: {
  offer: AcquisitionOffer;
  userId: string;
  onOfferUpdated: (o: AcquisitionOffer) => void;
}) {
  const [matches, setMatches] = useState<BuyBoxForMatching[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<'all' | BuyerType>('all');
  const [myDeals, setMyDeals] = useState<MyDealLite[] | null>(null);
  const [pickedDealId, setPickedDealId] = useState('');
  const [linking, setLinking] = useState(false);
  const [linkMsg, setLinkMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [sendMsg, setSendMsg] = useState('');
  const [sendOk, setSendOk] = useState(false);
  // Slice 176 — opted-in fund doors, keyed by the fund's user
  // id: the RPC-revealed acquisition contact, the recorded
  // share for this offer's linked deal, and per-card state.
  const [fundContacts, setFundContacts] = useState<Record<string, AcquisitionContact | null>>({});
  const [revealingId, setRevealingId] = useState('');
  const [fundShares, setFundShares] = useState<Record<string, FundShare | null>>({});
  const [fundSendingId, setFundSendingId] = useState('');
  const [fundMsg, setFundMsg] = useState<Record<string, string>>({});

  const sendable = offer.status === 'accepted' || offer.status === 'under_contract';

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    findMatchingBuyers({
      county: offer.county ?? null,
      zip: offer.zip ?? null,
      state: offer.state ?? null,
      property_type: null,
      asking_price: offer.offer_amount ?? null,
      condition: null,
      arv_low: offer.arv_low ?? null,
      arv_high: offer.arv_high ?? null,
      repair_estimate: offer.repairs_estimate ?? null,
    })
      .then((rows) => {
        if (!cancelled) setMatches(rows);
      })
      .catch(() => {
        if (!cancelled) setMatches([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Re-match when the offer's geography or price changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offer.id, offer.county, offer.zip, offer.state, offer.offer_amount]);

  // The owner's own published deals, for the link picker — loaded
  // only when a send is possible but no deal is linked yet.
  useEffect(() => {
    if (!sendable || offer.published_deal_id || !supabaseConfigured || !supabase) return;
    let cancelled = false;
    supabase
      .from('published_deals')
      .select('id, city, state, zip, asking_price, status')
      .eq('user_id', userId)
      .eq('published', true)
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        if (!cancelled) setMyDeals((data || []) as MyDealLite[]);
      });
    return () => {
      cancelled = true;
    };
  }, [sendable, offer.published_deal_id, userId]);

  const linkDeal = async () => {
    if (!offer.id || !pickedDealId) return;
    setLinking(true);
    setLinkMsg('');
    try {
      const updated = await linkAcquisitionOfferDeal(userId, offer.id, pickedDealId);
      onOfferUpdated(updated);
      setLinkMsg('Published deal linked. You can send it to matching buyers below.');
    } catch (e) {
      setLinkMsg(e instanceof Error ? e.message : 'The deal could not be linked.');
    } finally {
      setLinking(false);
    }
  };

  const sendToBuyers = async () => {
    if (!offer.published_deal_id) return;
    setSending(true);
    setSendMsg('');
    setSendOk(false);
    const res = await invokeMatchAlert({ dealId: offer.published_deal_id, event: 'published' });
    if (res.ok) {
      setSendOk(true);
      setSendMsg(
        `Alert sent through your own providers — sent ${res.sent ?? 0}, skipped ${res.skipped ?? 0}, failed ${res.failed ?? 0}. Only matching buyers who opted in to alerts were contacted.`
      );
    } else {
      setSendMsg(res.error || 'The alert was not sent.');
    }
    setSending(false);
  };

  // Slice 176 — recorded shares for this offer's linked
  // published deal, for each matched fund that opted in. Loaded
  // once per (deal, matches) pair; a missing share reads null
  // (not sent yet) — never an invented state.
  useEffect(() => {
    if (!offer.published_deal_id || !matches) return;
    let cancelled = false;
    const optedIn = matches.filter(
      (b) => normalizeBuyerType(b.buyer_type) === 'hedge_fund' && b.acquisition_contact_opt_in === true,
    );
    if (optedIn.length === 0) return;
    Promise.all(
      optedIn.map(async (b) => ({
        fundUserId: b.user_id,
        share: await loadShareForFundPair(userId, offer.published_deal_id as string, b.user_id).catch(() => null),
      })),
    ).then((rows) => {
      if (cancelled) return;
      setFundShares((prev) => {
        const next = { ...prev };
        rows.forEach(({ fundUserId, share }) => {
          next[fundUserId] = share;
        });
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [matches, offer.published_deal_id, userId]);

  const revealFundContact = async (b: BuyBoxForMatching) => {
    if (!b.box_id || !supabaseConfigured || !supabase) return;
    setRevealingId(b.user_id);
    try {
      const { data } = await supabase.rpc('get_hedge_fund_acquisition_contact', {
        p_buy_box_id: b.box_id,
      });
      const row = (data as Record<string, unknown>[] | null)?.[0];
      setFundContacts((prev) => ({
        ...prev,
        [b.user_id]: row
          ? {
              contact_name: typeof row.contact_name === 'string' ? row.contact_name : '',
              contact_email: typeof row.contact_email === 'string' ? row.contact_email : '',
              contact_phone: typeof row.contact_phone === 'string' ? row.contact_phone : '',
            }
          : null,
      }));
    } catch {
      setFundContacts((prev) => ({ ...prev, [b.user_id]: null }));
    } finally {
      setRevealingId('');
    }
  };

  const sendToFund = async (b: BuyBoxForMatching) => {
    if (!offer.published_deal_id) return;
    setFundSendingId(b.user_id);
    setFundMsg((prev) => ({ ...prev, [b.user_id]: '' }));
    try {
      const res = await sendDealToRegisteredFund(userId, offer.published_deal_id, b.user_id);
      setFundShares((prev) => ({ ...prev, [b.user_id]: res.share }));
      setFundMsg((prev) => ({
        ...prev,
        [b.user_id]: res.alreadySent
          ? 'This deal was already sent to this fund — the existing share stands, no duplicate was written.'
          : 'Sent inside the portal — the fund sees this deal in its /vip portal and can mark itself Interested or Pass there. No email or blast was sent.',
      }));
    } catch (e) {
      setFundMsg((prev) => ({
        ...prev,
        [b.user_id]: e instanceof Error ? e.message : 'The share could not be recorded.',
      }));
    } finally {
      setFundSendingId('');
    }
  };

  const all = matches || [];
  const shown =
    typeFilter === 'all' ? all : all.filter((b) => normalizeBuyerType(b.buyer_type) === typeFilter);
  const countFor = (t: BuyerType) => all.filter((b) => normalizeBuyerType(b.buyer_type) === t).length;
  // Slice 151 — the full end-buyer price for this offer, from
  // the offer's own typed numbers only (null until both exist).
  const endBuyerTotal = buyerTotal(offer);

  const chip = (active: boolean): React.CSSProperties => ({
    padding: '5px 11px',
    borderRadius: 999,
    border: active ? '1px solid #059669' : '1px solid #cbd5e1',
    background: active ? '#059669' : '#fff',
    color: active ? '#fff' : '#0f172a',
    fontSize: 12.5,
    fontWeight: 700,
    cursor: 'pointer',
  });

  return (
    <div style={{ borderTop: '1px solid #e2e8f0', marginTop: 12, paddingTop: 12 }}>
      <h4 style={{ fontSize: 15, margin: '0 0 4px' }}>Find buyers &amp; funds for this property</h4>
      <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 10px' }}>
        Registered buyers and funds whose <strong>published</strong> buy boxes match this property&apos;s county, ZIP,
        state, and price. Contact details are never shown here — except a hedge fund that opted in to showing its
        acquisition-team contact, whose card carries a Show contact button below. A hedge fund appears only when the
        fund itself published a buy box — your private Cash Buyers CRM fund contacts are never listed or contacted
        from this panel, and funds are never blasted.
      </p>

      {sendable && (
        <p style={{ fontSize: 13, color: '#0f172a', background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 8, padding: '8px 10px', margin: '0 0 10px' }}>
          <strong>Full buyer price for this offer:</strong> Contract price:{' '}
          {dealMoney(offer.offer_amount) ?? 'not typed yet'} · Assignment fee:{' '}
          {dealMoney(offer.target_assignment_fee) ?? 'not typed yet'} · End buyer pays:{' '}
          {endBuyerTotal != null ? dealMoney(endBuyerTotal) : 'not typed yet'}
        </p>
      )}

      {loading ? (
        <p style={{ fontSize: 13, color: '#475569' }}>Checking published buy boxes…</p>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            <button type="button" style={chip(typeFilter === 'all')} onClick={() => setTypeFilter('all')}>
              All types ({all.length})
            </button>
            {BUYER_TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                style={chip(typeFilter === t.value)}
                onClick={() => setTypeFilter(t.value)}
              >
                {t.label} ({countFor(t.value)})
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p style={{ fontSize: 13, color: '#475569' }}>
              {all.length === 0
                ? 'No published buy boxes match this property yet. Buyers and funds join and publish their buy boxes on /buyers — when one matches, it shows up here. Nothing was sent to anyone.'
                : 'No matching buy box of this type. Try “All types” above.'}
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {shown.map((b, i) => {
                const typeLabel = buyerTypeLabel(b.buyer_type);
                const name = b.company_name || b.display_name || null;
                return (
                  <div
                    key={`${b.user_id}-${i}`}
                    style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 12px', background: '#f8fafc' }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                      <strong style={{ fontSize: 14 }}>{name || 'Registered buyer'}</strong>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          background: '#0f172a',
                          color: '#fff',
                          borderRadius: 999,
                          padding: '2px 8px',
                        }}
                      >
                        {typeLabel || 'Type not stated'}
                      </span>
                      {!name && (
                        <span style={{ fontSize: 12, color: '#64748b' }}>(no public name set)</span>
                      )}
                    </div>
                    <p style={{ fontSize: 12.5, color: '#475569', margin: '6px 0 0' }}>
                      Markets: {b.markets.length > 0 ? b.markets.join(', ') : 'not provided'}
                      {b.zip_codes.length > 0 ? ` · ZIPs: ${b.zip_codes.join(', ')}` : ''}
                      {b.states.length > 0 ? ` · States: ${b.states.join(', ')}` : ''}
                      <br />
                      Price range: {money(b.min_price)} – {money(b.max_price)}
                      {b.property_types.length > 0 ? ` · Types: ${b.property_types.join(', ')}` : ''}
                      {b.rehab_tolerance ? ` · Rehab: ${b.rehab_tolerance}` : ''}
                    </p>
                    {/* Slice 176 (audit FUND-5) — the door for a
                        hedge fund that OPTED IN: its acquisition
                        contact via the Slice 142 RPC, and — when
                        this offer is linked to a published deal —
                        a one-deal send recorded in the portal.
                        A fund that did not opt in gets neither. */}
                    {normalizeBuyerType(b.buyer_type) === 'hedge_fund' && b.acquisition_contact_opt_in === true && (
                      <div style={{ marginTop: 8, borderTop: '1px dashed #cbd5e1', paddingTop: 8 }}>
                        {!(b.user_id in fundContacts) ? (
                          <button
                            type="button"
                            onClick={() => revealFundContact(b)}
                            disabled={revealingId === b.user_id || !b.box_id}
                            style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #0f172a', background: '#0f172a', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 12.5 }}
                          >
                            {revealingId === b.user_id ? 'Loading contact…' : 'Show acquisition contact'}
                          </button>
                        ) : fundContacts[b.user_id] ? (
                          <p style={{ fontSize: 12.5, color: '#0f172a', margin: 0 }}>
                            Acquisition team contact:
                            {fundContacts[b.user_id]?.contact_name.trim() ? <> {fundContacts[b.user_id]?.contact_name.trim()}</> : null}
                            {fundContacts[b.user_id]?.contact_email.trim() ? (
                              <>
                                {' · '}
                                <a href={`mailto:${fundContacts[b.user_id]?.contact_email.trim()}`} style={{ color: '#1d4ed8', fontWeight: 700 }}>
                                  {fundContacts[b.user_id]?.contact_email.trim()}
                                </a>
                              </>
                            ) : null}
                            {fundContacts[b.user_id]?.contact_phone.trim() ? (
                              <>
                                {' · '}
                                <a href={`tel:${fundContacts[b.user_id]?.contact_phone.trim()}`} style={{ color: '#1d4ed8', fontWeight: 700 }}>
                                  {fundContacts[b.user_id]?.contact_phone.trim()}
                                </a>
                              </>
                            ) : null}
                          </p>
                        ) : (
                          <p style={{ fontSize: 12.5, color: '#64748b', margin: 0 }}>
                            This fund opted in, but no contact came back — nothing was shown rather than guessed.
                          </p>
                        )}
                        {offer.published_deal_id ? (
                          fundShares[b.user_id] ? (
                            <p style={{ fontSize: 12.5, color: '#0f766e', margin: '6px 0 0' }}>
                              ✓ Sent to this fund {new Date(fundShares[b.user_id]?.created_at || '').toLocaleDateString()} —{' '}
                              {fundShares[b.user_id]?.fund_interest === 'interested'
                                ? 'the fund marked it Interested.'
                                : fundShares[b.user_id]?.fund_interest === 'passed'
                                  ? 'the fund passed on it.'
                                  : 'no answer from the fund yet.'}
                            </p>
                          ) : (
                            <div style={{ marginTop: 6 }}>
                              <button
                                type="button"
                                onClick={() => sendToFund(b)}
                                disabled={fundSendingId === b.user_id}
                                style={{ padding: '6px 12px', borderRadius: 6, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, cursor: fundSendingId === b.user_id ? 'wait' : 'pointer', fontSize: 12.5 }}
                              >
                                {fundSendingId === b.user_id ? 'Sending…' : 'Send this deal to this fund'}
                              </button>
                            </div>
                          )
                        ) : (
                          <p style={{ fontSize: 12.5, color: '#64748b', margin: '6px 0 0' }}>
                            Link the published deal below to send it to this fund inside the portal — or reach
                            them on the contact above.
                          </p>
                        )}
                        {fundMsg[b.user_id] && (
                          <p style={{ fontSize: 12.5, color: '#92400e', margin: '6px 0 0' }}>{fundMsg[b.user_id]}</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Corporate-buyer research — the existing Slice 135/144
          finder in the dashboard. Research only: public records,
          not opted-in buyers, never auto-added or contacted. */}
      <div style={{ marginTop: 12, background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '10px 12px' }}>
        <strong style={{ fontSize: 13 }}>Research corporate buyers in {offer.county || 'this county'}</strong>
        <p style={{ fontSize: 12.5, color: '#475569', margin: '4px 0 8px' }}>
          The dashboard&apos;s Property Lookup searches public county records for companies that buy property
          {offer.county ? ` in ${offer.county}` : ''}. A name that bought 3+ properties within the results shown is
          flagged as a <em>possible</em> institutional buyer — a research lead to verify before approaching, never
          proof of a fund, and never someone this platform contacts for you. The records hold no emails or phones;
          you find contact details yourself (Sunbiz or the company&apos;s public site).
        </p>
        <Link href="/" style={{ fontSize: 13, fontWeight: 700, color: '#1d4ed8' }}>
          Open the dashboard → Counties &amp; Title → Property Lookup
        </Link>
      </div>

      {/* Send to matching buyers — accepted / under contract only,
          published deals only, existing match-alert flow only. */}
      <div style={{ marginTop: 12 }}>
        {!sendable ? (
          <p style={{ fontSize: 12.5, color: '#475569', margin: 0 }}>
            Sending opens when this offer is <strong>Accepted</strong> or <strong>Under contract</strong> — change the
            status above when that is true. Nothing is ever sent from this panel on its own.
          </p>
        ) : offer.published_deal_id ? (
          <>
            <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 8px' }}>
              This property is published as a deal.{' '}
              <Link href={`/deals/${offer.published_deal_id}`} style={{ color: '#1d4ed8', fontWeight: 700 }}>
                View the published deal
              </Link>{' '}
              — sending alerts the matching buyers above who opted in to alerts, through your own email/SMS
              providers. Hedge-fund buy boxes are excluded from alerts by the dispatcher, as always.
            </p>
            <button
              type="button"
              onClick={sendToBuyers}
              disabled={sending}
              style={{ padding: '9px 16px', borderRadius: 8, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, cursor: sending ? 'wait' : 'pointer', fontSize: 13.5 }}
            >
              {sending ? 'Sending…' : 'Send to matching buyers'}
            </button>
            {sendMsg && (
              <p style={{ fontSize: 12.5, color: sendOk ? '#0f766e' : '#b91c1c', margin: '8px 0 0' }}>{sendMsg}</p>
            )}
          </>
        ) : (
          <>
            <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 8px' }}>
              This property is <strong>not a published deal yet</strong>, so there is nothing to send. Alerts only go
              out for published deals. Publish this property from your Leads in the dashboard, or link the published
              deal below if you already published it.
            </p>
            {myDeals === null ? (
              <p style={{ fontSize: 12.5, color: '#475569' }}>Loading your published deals…</p>
            ) : myDeals.length === 0 ? (
              <p style={{ fontSize: 12.5, color: '#475569' }}>
                You have no published deals yet.{' '}
                <Link href="/deals" style={{ color: '#1d4ed8', fontWeight: 700 }}>
                  See how published deals look
                </Link>{' '}
                — yours are published from your Leads in the dashboard.
              </p>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <select
                  value={pickedDealId}
                  onChange={(e) => setPickedDealId(e.target.value)}
                  style={{ padding: 8, border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13.5 }}
                >
                  <option value="">Pick your published deal…</option>
                  {myDeals.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.city || '—'}, {d.state || ''} {d.zip || ''} — {money(d.asking_price)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={linkDeal}
                  disabled={linking || !pickedDealId}
                  style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#0f172a', color: '#fff', fontWeight: 700, cursor: linking ? 'wait' : 'pointer', fontSize: 13 }}
                >
                  {linking ? 'Linking…' : 'Link this deal'}
                </button>
              </div>
            )}
            {linkMsg && <p style={{ fontSize: 12.5, color: '#475569', margin: '8px 0 0' }}>{linkMsg}</p>}
          </>
        )}
      </div>
    </div>
  );
}
