'use client';

// Slice 176 — "Send to a fund" for ONE of the wholesaler's own
// published deals, listing ONLY the funds in the wholesaler's
// OWN private Cash Buyers CRM (cash_buyers rows with
// buyer_type 'hedge_fund'). Never a platform-wide fund
// directory: registered funds that opted in are reached from
// the Find Buyers panel and the /buyers directory instead,
// where their opt-in lives.
//
// Sending RECORDS the share inside the portal
// (lib/fund-shares.ts → public.fund_deal_shares, one row per
// deal + fund; a re-send returns the existing row, never a
// duplicate). A CRM fund has no account here, so the record is
// the wholesaler's own — the fund itself is reached through
// the contact on their own CRM row: copy the deal link, or the
// mailto compose beside it. The app never sends anything
// itself and no copy here claims a delivery. Funds are never
// blasted from this panel (Slices 142/144 — unchanged).

import { useEffect, useState } from 'react';
import { loadCashBuyers, type CashBuyerRow } from '../lib/cash-buyers';
import { normalizeBuyerType } from '../lib/buyer-types';
import {
  loadSharesForDeal,
  sendDealToCrmFund,
  type FundShare,
} from '../lib/fund-shares';

const money = (n: number | null | undefined): string =>
  n == null ? 'not provided' : `$${Math.round(n).toLocaleString()}`;

export default function SendDealToFund({
  userId,
  deal,
}: {
  userId: string;
  deal: { id: string; city?: string | null; state?: string | null; zip?: string | null; asking_price?: number | null };
}) {
  const [funds, setFunds] = useState<CashBuyerRow[] | null>(null);
  const [shares, setShares] = useState<FundShare[]>([]);
  const [sendingId, setSendingId] = useState('');
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);

  const dealUrl = () =>
    typeof window !== 'undefined' ? `${window.location.origin}/deals/${deal.id}` : `/deals/${deal.id}`;

  useEffect(() => {
    let cancelled = false;
    loadCashBuyers(userId)
      .then((rows) => {
        if (cancelled) return;
        setFunds((rows || []).filter((r) => normalizeBuyerType(r.buyer_type) === 'hedge_fund'));
      })
      .catch(() => {
        if (!cancelled) setFunds([]);
      });
    loadSharesForDeal(userId, deal.id)
      .then((rows) => {
        if (!cancelled) setShares(rows);
      })
      .catch(() => {
        if (!cancelled) setShares([]);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, deal.id]);

  const shareFor = (fund: CashBuyerRow): FundShare | undefined =>
    shares.find((s) => s.fund_source === 'crm' && s.fund_cash_buyer_id === fund.id);

  const send = async (fund: CashBuyerRow) => {
    if (!fund.id) return;
    setSendingId(fund.id);
    setMsg('');
    try {
      const res = await sendDealToCrmFund(userId, deal.id, fund.id);
      setShares((prev) => {
        const rest = prev.filter((s) => s.id !== res.share.id);
        return [res.share, ...rest];
      });
      setMsg(
        res.alreadySent
          ? 'This deal was already recorded as sent to that fund — no second copy was written.'
          : 'Recorded. Now reach the fund with the deal link — copy it or use the email compose beside their name. The app does not send it for you.',
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'The share could not be recorded.');
    } finally {
      setSendingId('');
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(dealUrl());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMsg(`Copy this deal link: ${dealUrl()}`);
    }
  };

  const dealLine = `${deal.city || 'Property'}${deal.state ? `, ${deal.state}` : ''} ${deal.zip || ''} — asking ${money(deal.asking_price)}`;

  return (
    <div style={{ borderTop: '1px solid #334155', marginTop: 10, paddingTop: 10 }}>
      <strong style={{ fontSize: 13.5 }}>Send this deal to a fund</strong>
      <p style={{ fontSize: 12.5, color: '#94a3b8', margin: '4px 0 8px' }}>
        Only funds from <strong>your own</strong> Cash Buyers list are shown — your private rows, never a
        platform directory. Sending records the share here; the fund itself is reached through the contact
        on your own row (copy the deal link or use the email compose). Funds are never blasted.
        Registered funds that opted in to contact are reached from the Find Buyers panel on the
        Acquisition Desk, or the Buyers directory.
      </p>
      {funds === null ? (
        <p style={{ fontSize: 12.5, color: '#94a3b8' }}>Loading your fund contacts…</p>
      ) : funds.length === 0 ? (
        <p style={{ fontSize: 12.5, color: '#94a3b8' }}>
          No hedge-fund contacts in your Cash Buyers list yet. Add one there (buyer type: Hedge fund) and it
          will appear here. Nothing was sent to anyone.
        </p>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {funds.map((f) => {
            const share = shareFor(f);
            const subject = encodeURIComponent(`Deal for your fund — ${dealLine}`);
            const body = encodeURIComponent(
              `I have a published deal that may fit your fund:\n${dealLine}\n${dealUrl()}\n\nDetails, photos, and the offer form are on the deal page.`,
            );
            return (
              <div key={f.id || f.email} style={{ border: '1px solid #334155', borderRadius: 8, padding: '8px 10px', fontSize: 13 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <strong>{(f.company || '').trim() || f.name}</strong>
                  {(f.company || '').trim() && f.name ? <span style={{ color: '#94a3b8' }}>{f.name}</span> : null}
                  {f.contact_role ? <span style={{ color: '#94a3b8' }}>· {f.contact_role}</span> : null}
                </div>
                <p style={{ margin: '4px 0', color: '#cbd5e1', fontSize: 12.5 }}>
                  {f.email ? (
                    <>
                      <a href={`mailto:${f.email}`} style={{ color: '#7dd3fc' }}>{f.email}</a>{' '}
                    </>
                  ) : null}
                  {f.phone ? (
                    <a href={`tel:${f.phone}`} style={{ color: '#7dd3fc' }}>{f.phone}</a>
                  ) : null}
                  {!f.email && !f.phone ? 'No email or phone on this row — add it in Cash Buyers to reach them.' : null}
                </p>
                {share ? (
                  <p style={{ margin: '4px 0', fontSize: 12.5, color: '#6ee7b7' }}>
                    ✓ Recorded as sent {new Date(share.created_at).toLocaleDateString()}. This fund has no
                    account here, so there is no in-portal reply — they answer through the contact above.
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => send(f)}
                    disabled={sendingId === f.id}
                    style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, cursor: sendingId === f.id ? 'wait' : 'pointer', fontSize: 12.5 }}
                  >
                    {sendingId === f.id ? 'Recording…' : 'Record send to this fund'}
                  </button>
                )}
                {' '}
                <button
                  type="button"
                  onClick={copyLink}
                  style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #475569', background: 'transparent', color: '#e2e8f0', fontWeight: 700, cursor: 'pointer', fontSize: 12.5 }}
                >
                  {copied ? 'Link copied' : 'Copy deal link'}
                </button>
                {share && f.email ? (
                  <>
                    {' '}
                    <a
                      href={`mailto:${f.email}?subject=${subject}&body=${body}`}
                      style={{ fontSize: 12.5, color: '#7dd3fc', fontWeight: 700 }}
                    >
                      Email the fund (your mail app)
                    </a>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      {msg && <p style={{ fontSize: 12.5, color: '#fcd34d', margin: '8px 0 0' }}>{msg}</p>}
      {/* Slice 176 — registered-fund shares for this same deal
          (sent from the Find Buyers panel) read back here, with
          the fund's own answer. This is where the wholesaler
          sees fund interest on their deal. */}
      {shares.filter((s) => s.fund_source === 'registered').length > 0 && (
        <div style={{ marginTop: 10 }}>
          <strong style={{ fontSize: 13 }}>Sent to registered funds</strong>
          <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0 0', fontSize: 12.5, color: '#cbd5e1' }}>
            {shares
              .filter((s) => s.fund_source === 'registered')
              .map((s) => (
                <li key={s.id} style={{ padding: '4px 0', borderTop: '1px solid #1e293b' }}>
                  {s.fund_label} — sent {new Date(s.created_at).toLocaleDateString()} ·{' '}
                  {s.fund_interest === 'interested'
                    ? 'The fund marked this Interested.'
                    : s.fund_interest === 'passed'
                      ? 'The fund passed on this deal.'
                      : 'No answer from the fund yet.'}
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}
