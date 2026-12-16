'use client';

// Slice 173 (VEN-1) — the requester's sent bid requests, with the
// vendor's answer on each.
//
// Until this slice, sendBidRequest (via VendorBidModal on the
// public calculator) was a write into the void: loadMyBidRequests
// in lib/vendor-marketplace.ts had zero component callers, so the
// wholesaler who sent a request never saw whether the vendor
// accepted, declined, or sent a bid. This list mounts on the
// calculator — the bid modal's home — and reloads whenever the
// modal closes, so a fresh request appears here immediately.
//
// Read-only by design: the vendor decides. The fencing is the
// loader's own — loadMyBidRequests reads only rows whose
// requester_id is the caller, and the "requester manages own bid
// requests" RLS policy enforces the same at the database.
// Vendor names resolve from loadVerifiedVendors (the same
// verified list the modal chooses from); if a vendor has since
// been unverified, the row falls back to its trade in plain words
// rather than inventing a name.

import { useEffect, useState } from 'react';
import {
  loadMyBidRequests,
  loadVerifiedVendors,
  bidRequestStatusLabel,
  tradeLabel,
  type VendorBidRequest,
} from '../lib/vendor-marketplace';

export default function MyBidRequests({ userId, refreshKey }: { userId: string; refreshKey?: unknown }) {
  const [requests, setRequests] = useState<VendorBidRequest[]>([]);
  const [vendorNames, setVendorNames] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [loadErr, setLoadErr] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all([
      loadMyBidRequests(userId),
      loadVerifiedVendors().catch(() => []),
    ])
      .then(([rows, vendors]) => {
        if (!alive) return;
        setRequests(rows);
        const names: Record<string, string> = {};
        for (const v of vendors) {
          if (v.id) names[v.id] = v.business_name || 'Unnamed vendor';
        }
        setVendorNames(names);
        setLoadErr('');
        setLoaded(true);
      })
      .catch((e) => {
        if (!alive) return;
        setLoadErr(e instanceof Error ? e.message : 'Could not load your bid requests.');
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [userId, refreshKey]);

  if (!loaded) return null;
  if (loadErr) {
    return (
      <div style={{ marginTop: 12 }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>My bid requests</h3>
        <p style={{ fontSize: 13, color: '#fca5a5' }}>{loadErr}</p>
      </div>
    );
  }
  if (requests.length === 0) return null;

  return (
    <div style={{ marginTop: 12, background: '#16213a', border: '1px solid rgba(148,163,184,0.28)', borderRadius: 14, padding: '16px 18px' }}>
      <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>My bid requests</h3>
      <p style={{ fontSize: 13, color: '#94a3b8', margin: '0 0 10px' }}>
        Every request you sent from the bid form above, with the vendor&apos;s answer. The vendor decides — this
        list is yours to watch, not to change.
      </p>
      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {requests.map((r) => (
          <li key={r.id} style={{ borderTop: '1px solid rgba(148,163,184,0.25)', padding: '8px 0', fontSize: 13.5 }}>
            <strong>{r.property_address || 'Property address not given'}</strong>
            {r.property_state ? ` · ${r.property_state}` : ''} · {tradeLabel(r.trade_needed)} ·{' '}
            {r.vendor_id ? vendorNames[r.vendor_id] || 'A verified vendor' : 'Vendor no longer listed'}
            <br />
            <span style={{ color: '#94a3b8', fontSize: 12.5 }}>
              Sent {r.created_at ? new Date(r.created_at).toLocaleDateString() : ''}
              {r.target_walkthrough_date ? ` · Target walkthrough: ${r.target_walkthrough_date}` : ''} ·{' '}
            </span>
            <strong>{bidRequestStatusLabel(r.status)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
