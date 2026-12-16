'use client';

// Slice 173 (VEN-1) — the vendor's office: the bid inbox
// VendorBidModal has promised since Slice 122 ("They will see it
// in their office and can accept it there").
//
// Until this slice the promise had no surface behind it:
// loadBidRequestsForVendor, loadMyBidRequests and
// setBidRequestStatus in lib/vendor-marketplace.ts had zero
// component callers, so a bid request landed nowhere anyone read.
//
// Where this mounts: PortalHome ("Your Portal", the dashboard a
// signed-in user lands on). There is no vendor role — a vendor is
// any signed-in account with a vendor_directory row (registered
// free from the Landing's VendorRegistrationModal) — so this
// section renders only when loadMyVendorRow finds the caller's own
// row, whatever their portal role is, and renders nothing at all
// for everyone else.
//
// Fencing: the requests load through loadBidRequestsForVendor with
// the caller's OWN directory-row id, and the "chosen vendor reads
// bid requests" / "chosen vendor updates bid request status" RLS
// policies match requests to the directory row whose
// vendor_user_id is the caller — a request sent to another vendor
// is never in this list and cannot be answered from here.
//
// The vendor's answers are 'accepted' / 'declined' (Slice 173);
// the database CHECK widening that allows them is migration
// 20261216200000_slice173_vendor_bid_statuses.sql (written, not
// applied with this code). Until it is applied, an answer is
// refused by the live CHECK and the refusal shows here in words —
// never as a saved answer that did not save.

import { useEffect, useState } from 'react';
import {
  loadMyVendorRow,
  loadBidRequestsForVendor,
  setBidRequestStatus,
  bidRequestStatusLabel,
  tradeLabel,
  type VendorDirectoryRow,
  type VendorBidRequest,
} from '../lib/vendor-marketplace';

const card: React.CSSProperties = {
  background: '#0f172a',
  border: '1px solid rgba(110,231,183,0.35)',
  borderRadius: 10,
  padding: '12px 14px',
  margin: '14px 0 0',
};

export default function VendorOffice({ userId }: { userId: string }) {
  const [row, setRow] = useState<VendorDirectoryRow | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [requests, setRequests] = useState<VendorBidRequest[]>([]);
  const [loadErr, setLoadErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadRequests = async (vendorRowId: string) => {
    try {
      const rows = await loadBidRequestsForVendor(vendorRowId);
      setRequests(rows);
      setLoadErr('');
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : 'Could not load your bid requests.');
      setRequests([]);
    }
  };

  useEffect(() => {
    let alive = true;
    loadMyVendorRow(userId)
      .then(async (r) => {
        if (!alive) return;
        setRow(r);
        setLoaded(true);
        if (r?.id) await loadRequests(r.id);
      })
      .catch(() => {
        if (!alive) return;
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  if (!loaded || !row) return null;

  const answer = async (req: VendorBidRequest, status: 'accepted' | 'declined' | 'bids_received') => {
    if (!req.id || !row.id) return;
    setBusyId(req.id);
    setMsg('');
    try {
      await setBidRequestStatus(req.id, status);
      setMsg(
        status === 'accepted'
          ? 'Accepted — the requester can see that you are preparing your bid.'
          : status === 'declined'
            ? 'Declined — the requester can see your answer.'
            : 'Marked as bid sent — the requester can see your bid is in.'
      );
      await loadRequests(row.id);
    } catch (e) {
      setMsg(
        (e instanceof Error ? e.message : 'That answer could not be saved.') +
          ' If this mentions a status check, the Slice 173 database update (migration 20261216200000) has not been applied yet — your answer did not save.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const waiting = requests.filter((r) => (r.status || 'open') === 'open').length;

  return (
    <div style={card}>
      <div style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>
        🏢 Your vendor office — {row.business_name || 'your listing'}
      </div>
      <p style={{ fontSize: 13, color: '#cbd5e1', margin: '4px 0 0' }}>
        {tradeLabel(row.trade_category)} · License {row.license_number}
        {(row.counties_covered || []).length ? ` · Counties: ${row.counties_covered.join(', ')}` : ''}
        {(row.states_covered || []).length ? ` · States: ${row.states_covered.join(', ')}` : ''}
      </p>
      <p style={{ fontSize: 13, color: row.is_verified ? '#6ee7b7' : '#fbbf24', margin: '4px 0 0' }}>
        {row.is_verified
          ? '✓ Verified by the operator — requesters can find your listing and send you bid requests.'
          : 'Waiting for operator verification — you will not appear in the list requesters choose from until the operator verifies your license. Bid requests can only reach you after that.'}
      </p>

      <h3 style={{ fontSize: 14, margin: '14px 0 6px', color: '#fff' }}>
        Bid requests sent to you{waiting > 0 ? ` — ${waiting} waiting for your answer` : ''}
      </h3>
      {loadErr ? (
        <p style={{ fontSize: 13, color: '#fca5a5' }}>{loadErr}</p>
      ) : requests.length === 0 ? (
        <p style={{ fontSize: 13, color: '#94a3b8' }}>
          No bid requests yet. When a requester picks your verified listing, their request — the property, the
          trade, and the scope they wrote — appears here, and only here.
        </p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {requests.map((r) => {
            const status = r.status || 'open';
            return (
              <li
                key={r.id}
                style={{ borderTop: '1px solid rgba(148,163,184,0.25)', padding: '10px 0' }}
              >
                <div style={{ fontSize: 13.5, color: '#fff' }}>
                  <strong>{r.property_address || 'Property address not given'}</strong>
                  {r.property_state ? ` · ${r.property_state}` : ''} · {tradeLabel(r.trade_needed)}
                </div>
                {r.scope_notes && (
                  <p style={{ fontSize: 13, color: '#cbd5e1', margin: '4px 0 0' }}>{r.scope_notes}</p>
                )}
                <p style={{ fontSize: 12.5, color: '#94a3b8', margin: '4px 0 0' }}>
                  {r.target_walkthrough_date ? `Target walkthrough: ${r.target_walkthrough_date} · ` : ''}
                  Sent {r.created_at ? new Date(r.created_at).toLocaleDateString() : ''} ·{' '}
                  <strong style={{ color: '#e2e8f0' }}>{bidRequestStatusLabel(status)}</strong>
                </p>
                {status === 'open' && (
                  <div style={{ marginTop: 6, display: 'flex', gap: 8 }}>
                    <button
                      disabled={busyId === r.id}
                      onClick={() => answer(r, 'accepted')}
                      style={{ padding: '6px 12px', borderRadius: 8, border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
                    >
                      Accept
                    </button>
                    <button
                      disabled={busyId === r.id}
                      onClick={() => answer(r, 'declined')}
                      style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #64748b', background: 'transparent', color: '#e2e8f0', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
                    >
                      Decline
                    </button>
                  </div>
                )}
                {status === 'accepted' && (
                  <div style={{ marginTop: 6 }}>
                    <button
                      disabled={busyId === r.id}
                      onClick={() => answer(r, 'bids_received')}
                      style={{ padding: '6px 12px', borderRadius: 8, border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
                    >
                      Mark bid sent
                    </button>
                    <span style={{ fontSize: 12.5, color: '#94a3b8', marginLeft: 8 }}>
                      Tap this once you have sent the requester your bid.
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {msg && <p style={{ fontSize: 13, color: '#e2e8f0' }}>{msg}</p>}
    </div>
  );
}
