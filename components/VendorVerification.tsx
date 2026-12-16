'use client';

// Slice 173 (VEN-2 / OPR-2) — the operator's vendor-verification
// desk, mounted inside Operator Stats.
//
// Until this slice, vendor registrations (written by
// registerVendor from the Landing's VendorRegistrationModal)
// arrived nowhere decidable: loadAllVendorRowsForOperator,
// setVendorVerified and setVendorSubscription in
// lib/vendor-marketplace.ts had zero component callers, so no
// vendor could ever be verified — and because loadVerifiedVendors
// only returns verified rows, the bid modal's vendor list was
// permanently empty and the whole marketplace chain was dead at
// its second step.
//
// Nothing here is forked: the list loads through the existing
// loadAllVendorRowsForOperator and the buttons call the existing
// setVendorVerified / setVendorSubscription. Both already write
// the Slice 166 operator audit log after a successful change
// (actions vendor_verified / vendor_unverified /
// vendor_subscription), so an action taken from this desk is
// logged exactly like the lib was designed for. The lib's
// operator-email check is a UI guard; the database trigger
// (enforce_vendor_verification) plus the "operator verifies
// vendor rows" policy are what actually allow the change.
//
// Subscription is a status the operator flips by hand — the
// platform charges no vendor subscription in this program, so no
// price is shown or implied anywhere on this desk.

import { useEffect, useState } from 'react';
import {
  loadAllVendorRowsForOperator,
  setVendorVerified,
  setVendorSubscription,
  tradeLabel,
  type VendorDirectoryRow,
} from '../lib/vendor-marketplace';

export default function VendorVerification({ operatorEmail }: { operatorEmail: string | null }) {
  const [rows, setRows] = useState<VendorDirectoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const all = await loadAllVendorRowsForOperator(operatorEmail);
      setRows(all);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load vendor rows for verification.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [operatorEmail]);

  const pendingCount = rows.filter((r) => !r.is_verified).length;

  const toggleVerified = async (r: VendorDirectoryRow) => {
    if (!r.id) return;
    setBusyId(r.id);
    setMsg('');
    try {
      await setVendorVerified(r.id, !r.is_verified, operatorEmail);
      setMsg(
        r.is_verified
          ? 'Verification removed — this vendor no longer appears in the list requesters choose from.'
          : 'Vendor verified — requesters can now find this listing and send it bid requests.'
      );
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Verification update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const toggleSubscription = async (r: VendorDirectoryRow) => {
    if (!r.id) return;
    const next = r.subscription_status === 'active' ? 'inactive' : 'active';
    setBusyId(r.id);
    setMsg('');
    try {
      await setVendorSubscription(r.id, next, operatorEmail);
      setMsg(`Subscription status set to ${next}. No charge is made by the platform — this is a status flag only.`);
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Subscription update failed.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <p style={{ fontSize: 13, color: '#cbd5e1' }}>Loading vendor rows…</p>;
  if (error) return <p style={{ fontSize: 13, color: '#fca5a5' }}>{error}</p>;

  return (
    <div>
      <p style={{ fontSize: 13, color: '#94a3b8', marginTop: 0 }}>
        {rows.length === 0
          ? 'No vendors have registered yet. Registrations from the vendor sign-up on the home page land here for verification.'
          : pendingCount > 0
            ? `${pendingCount} vendor(s) waiting for verification. Only verified vendors appear in the list requesters choose from when sending a bid request.`
            : 'Every registered vendor is verified. Verified vendors appear in the list requesters choose from when sending a bid request.'}
      </p>
      {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
      {rows.length > 0 && (
        <ul style={{ fontSize: 13, listStyle: 'none', padding: 0 }}>
          {rows.map((r) => (
            <li
              key={r.id}
              style={{
                marginBottom: 10,
                padding: '8px 10px',
                borderRadius: 8,
                border: r.is_verified
                  ? '1px solid rgba(110,231,183,0.4)'
                  : '1px solid rgba(251,191,36,0.55)',
                background: r.is_verified ? 'transparent' : 'rgba(251,191,36,0.07)',
              }}
            >
              <strong>{r.business_name || '(no business name)'}</strong> · {tradeLabel(r.trade_category)} ·
              License {r.license_number || 'not given'}
              {(r.states_covered || []).length ? ` · States: ${r.states_covered.join(', ')}` : ''}
              {(r.counties_covered || []).length ? ` · Counties: ${r.counties_covered.join(', ')}` : ''}
              <br />
              <span style={{ color: r.is_verified ? '#6ee7b7' : '#fbbf24', fontWeight: 700 }}>
                {r.is_verified ? '✓ Verified' : 'Waiting for verification'}
              </span>
              {' · '}Subscription: {r.subscription_status === 'active' ? 'Active' : 'Inactive'} (status only — no platform charge)
              {' '}
              <button disabled={busyId === r.id} onClick={() => toggleVerified(r)}>
                {r.is_verified ? 'Remove verification' : 'Verify vendor'}
              </button>{' '}
              <button disabled={busyId === r.id} onClick={() => toggleSubscription(r)}>
                {r.subscription_status === 'active' ? 'Mark subscription inactive' : 'Mark subscription active'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
