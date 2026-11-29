// Slice 129 — Subscription Banner (top of the dashboard).
//
// Reads the signed-in wholesaler's own saas_subscriptions row:
// trial → days left + "Activate Plan"; active → "Pro Active
// ($150/mo)" + "Manage Billing".
//
// Slice 145 (audit minor) — ONE billing path, the deployed app
// route: "Manage Billing" POSTs /api/billing-portal (the same
// server route SubscribeButton uses), and "Activate Plan" goes
// to the owner-pasted Payment Link (NEXT_PUBLIC_STRIPE_PAYMENT_LINK,
// client_reference_id = the user id, same as SubscribeButton).
// The stripe-billing Edge Function is file-only and NOT deployed,
// and is never called from the app — it remains file-only, so no
// banner button depends on a function that may not exist.
//
// Stripe is NOT configured yet (no account, founder researching
// providers): until the Payment Link is set / the portal answers
// with a URL, the button shows the honest message "Billing setup
// pending — the operator is setting up Stripe" and does NOT open
// a dead checkout. No alert() — the message lives in the banner
// itself. When the table does not exist yet (migration
// 20261115170000 not applied), the banner hides itself rather
// than erroring on the dashboard. Slice 141: when only the
// is_founder_exempt column is missing (migration 20261117190000
// not applied), the banner loads the row without the flag and
// renders normally instead of vanishing.

'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

interface SubRow {
  id: string;
  plan_status: string;
  trial_ends_at: string | null;
  stripe_customer_id: string | null;
  monthly_rate: number | null;
  // Slice 141 (audit #10) — optional: when the
  // is_founder_exempt column does not exist yet (migration
  // 20261117190000 not applied) the banner loads the row
  // without it and treats the account as not exempt, instead
  // of vanishing for every user.
  is_founder_exempt?: boolean;
}

function isMissingColumnError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /column .* does not exist|PGRST204/i.test(msg);
}

export default function SubscriptionBanner({ userId }: { userId: string }) {
  const [row, setRow] = useState<SubRow | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let live = true;
    async function load() {
      try {
        if (!supabase) return;
        const { data, error } = await supabase
          .from('saas_subscriptions')
          .select('id, plan_status, trial_ends_at, stripe_customer_id, monthly_rate, is_founder_exempt')
          .eq('user_id', userId)
          .maybeSingle();
        if (error) {
          // Slice 141 (audit #10) — deploy-order hazard: when the
          // is_founder_exempt column does not exist yet, retry
          // without it so the banner still renders (without the
          // exempt flag) instead of vanishing for every user.
          // Any other error still hides the banner, as before.
          if (!isMissingColumnError(error)) throw error;
          const { data: fallback, error: fallbackError } = await supabase
            .from('saas_subscriptions')
            .select('id, plan_status, trial_ends_at, stripe_customer_id, monthly_rate')
            .eq('user_id', userId)
            .maybeSingle();
          if (fallbackError) throw fallbackError;
          if (live) setRow(fallback ? ({ ...(fallback as Omit<SubRow, 'is_founder_exempt'>), is_founder_exempt: false } as SubRow) : null);
          return;
        }
        if (live) setRow((data as SubRow | null) || null);
      } catch {
        // Table missing (migration not applied yet) or no row —
        // the banner hides; the dashboard must not break.
        if (live) setRow(null);
      } finally {
        if (live) setLoaded(true);
      }
    }
    load();
    return () => {
      live = false;
    };
  }, [userId]);

  if (!loaded || !row) return null;

  const daysLeft =
    row.trial_ends_at != null
      ? Math.ceil((new Date(row.trial_ends_at).getTime() - Date.now()) / 86_400_000)
      : null;

  // Slice 145 (audit minor) — the single billing path: the
  // deployed /api/billing-portal app route for the Customer
  // Portal, and the owner-pasted Payment Link for checkout.
  // The stripe-billing Edge Function is file-only, NOT deployed,
  // and is never invoked from here.
  async function openPortal() {
    setBusy(true);
    setMessage('');
    try {
      if (!supabase) throw new Error('Supabase is not configured on this deployment.');
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token || '';
      const res = await fetch('/api/billing-portal', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const j = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (j.url) {
        window.location.href = j.url;
        return;
      }
      throw new Error(j.error || 'The billing portal could not be opened.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'The billing portal could not be opened.');
    } finally {
      setBusy(false);
    }
  }

  function activatePlan() {
    setBusy(true);
    setMessage('');
    const link = process.env.NEXT_PUBLIC_STRIPE_PAYMENT_LINK || '';
    if (!link) {
      setMessage('Billing setup pending — the operator is setting up Stripe.');
      setBusy(false);
      return;
    }
    window.location.href = `${link}?client_reference_id=${encodeURIComponent(userId)}`;
  }

  const isTrial = row.plan_status === 'trialing';
  const isActive = row.plan_status === 'active';
  // Slice 140 — founder billing exemption: an exempt row never
  // sees a trial countdown, an "Activate Plan" button, or a
  // "Manage Billing" button, whatever its plan_status says.
  const isFounderExempt = row.is_founder_exempt === true;

  return (
    <div
      style={{
        background: isFounderExempt ? '#ecfdf5' : isActive ? '#ecfdf5' : isTrial ? '#eff6ff' : '#fffbeb',
        border: `1px solid ${isFounderExempt ? '#a7f3d0' : isActive ? '#a7f3d0' : isTrial ? '#bfdbfe' : '#fde68a'}`,
        borderRadius: 8,
        color: '#0f172a',
        padding: '12px 16px',
        marginBottom: 16,
        display: 'flex',
        flexWrap: 'wrap',
        gap: 12,
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <div style={{ fontSize: 13 }}>
        {isFounderExempt && (
          <span>Founder account — no subscription fee. You never pay the $150/mo.</span>
        )}
        {!isFounderExempt && isTrial && (
          <span>
            <strong>Free trial</strong> —{' '}
            {daysLeft == null ? 'trial end date not set' : daysLeft > 0 ? `${daysLeft} days left of your 90 days free` : 'trial expired'} — then $150/mo.
          </span>
        )}
        {!isFounderExempt && isActive && (
          <span>
            <strong>Pro Active ($150/mo)</strong> — your subscription is current.
          </span>
        )}
        {!isFounderExempt && !isTrial && !isActive && (
          <span>
            <strong>Plan: {row.plan_status}</strong> — your subscription is not active.
          </span>
        )}
        {message && <div style={{ marginTop: 6, color: '#92400e' }}>{message}</div>}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        {!isFounderExempt && isTrial && (
          <button
            type="button"
            onClick={activatePlan}
            disabled={busy}
            style={{ padding: '8px 14px', borderRadius: 6, border: 'none', background: '#0f172a', color: '#fff', cursor: busy ? 'not-allowed' : 'pointer', fontWeight: 600, opacity: busy ? 0.6 : 1 }}
          >
            {busy ? 'Opening…' : 'Activate Plan'}
          </button>
        )}
        {!isFounderExempt && isActive && (
          <button
            type="button"
            onClick={openPortal}
            disabled={busy}
            style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid #059669', background: '#fff', color: '#059669', cursor: busy ? 'not-allowed' : 'pointer', fontWeight: 600, opacity: busy ? 0.6 : 1 }}
          >
            {busy ? 'Opening…' : 'Manage Billing'}
          </button>
        )}
      </div>
    </div>
  );
}
