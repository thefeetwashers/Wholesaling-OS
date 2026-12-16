'use client';

import { useState } from 'react';
import {
  requestAdvanceFromTracker,
  type PublicAdvanceRequest,
  type PublicAdvanceStatus,
} from '../lib/tracker';
import type { SellerLoopCopy } from '../lib/seller-loop-i18n';
import type { StorefrontLang } from '../lib/storefront-i18n';

// Slice 174 (SEL-5 + SEL-6) — the moving-advance request on the
// seller's own tracking page. The token fences everything: the
// form files into the same seller_advance_requests store the
// Escrow desk reads (tied to this lead server-side — no deal ID
// is pasted, no account is needed), and the seller's own requests
// and their real statuses are listed right here, so the outcome
// of the operator's review reaches the person it is for. A
// REQUEST only: nothing here promises an amount or an approval,
// and no money moves through the page. The amount field starts
// EMPTY — the store's $1,500–$3,000 range is stated as text and
// enforced by the route, never pre-filled.

const inputStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  marginTop: 3,
  padding: 8,
  border: '1px solid #334155',
  borderRadius: 6,
  fontSize: 14,
  boxSizing: 'border-box',
  background: '#0f172a',
  color: '#e2e8f0',
};

export default function SellerAdvancePanel({
  token,
  initialRequests,
  available,
  copy,
  lang,
}: {
  token: string;
  initialRequests: PublicAdvanceRequest[];
  available: boolean;
  copy: SellerLoopCopy;
  lang: StorefrontLang;
}) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [requests, setRequests] = useState<PublicAdvanceRequest[]>(initialRequests);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const statusLabel = (s: PublicAdvanceStatus): string => {
    switch (s) {
      case 'requested': return copy.statusRequested;
      case 'under_review': return copy.statusUnderReview;
      case 'approved': return copy.statusApproved;
      case 'declined': return copy.statusDeclined;
      case 'repaid': return copy.statusRepaid;
      default: return s;
    }
  };
  const locale = lang === 'es' ? 'es' : lang === 'ht' ? 'ht' : 'en-US';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    const value = Number(amount.replace(/[$,]/g, ''));
    if (!amount.trim() || !Number.isFinite(value)) {
      setErr(copy.advanceAmountRequired);
      return;
    }
    if (!reason.trim()) {
      setErr(copy.advanceReasonRequired);
      return;
    }
    setBusy(true);
    const result = await requestAdvanceFromTracker(token, value, reason.trim());
    setBusy(false);
    if (result.ok && result.request) {
      setRequests([result.request, ...requests]);
      setAmount('');
      setReason('');
      setMsg(copy.advanceSent);
    } else {
      setErr(result.error || copy.advanceLoadError);
    }
  };

  return (
    <section style={{ background: '#16213a', padding: 20, borderRadius: 12, marginBottom: 16 }}>
      <h2>{copy.advanceTitle}</h2>
      <p style={{ fontSize: 14, margin: '0 0 10px' }}>{copy.advanceBody}</p>
      {!available ? (
        <p style={{ fontSize: 14, color: '#fbbf24', margin: 0 }}>{copy.advanceUnavailable}</p>
      ) : (
        <>
          <form onSubmit={submit}>
            <label style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
              {copy.advanceAmount} ($1,500–$3,000)
              <input
                type="number"
                min={1500}
                max={3000}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
              {copy.advanceReason}
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                placeholder={copy.advanceReasonPlaceholder}
                style={inputStyle}
              />
            </label>
            {err && <p style={{ color: '#f87171', fontSize: 13 }}>{err}</p>}
            {msg && <p style={{ color: '#4ade80', fontSize: 13 }}>{msg}</p>}
            <button
              type="submit"
              disabled={busy}
              style={{ padding: '10px 18px', borderRadius: 8, border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: busy ? 'wait' : 'pointer' }}
            >
              {busy ? copy.advanceSubmitting : copy.advanceSubmit}
            </button>
          </form>
          <div style={{ marginTop: 14 }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>{copy.advanceYours}</h3>
            {requests.length === 0 ? (
              <p style={{ fontSize: 13.5, color: '#94a3b8', margin: 0 }}>{copy.advanceNone}</p>
            ) : (
              requests.map((r) => (
                <p key={r.id} style={{ fontSize: 13.5, margin: '6px 0' }}>
                  <strong>${Number(r.amount_requested).toLocaleString(locale)}</strong> — {statusLabel(r.status)}
                  {r.created_at ? ` · ${new Date(r.created_at).toLocaleDateString(locale)}` : ''}
                </p>
              ))
            )}
          </div>
        </>
      )}
    </section>
  );
}
