// Slice 144 — fund-ready checklist on the deal detail page.
//
// Owner-only checkboxes, each tapped BY HAND by the wholesaler
// who owns the deal. NO item is ever auto-checked — not even
// when the deal already has comps or prices typed; the checklist
// is the wholesaler's own attestation, and checking an item
// writes only that flag (plus fund_ready_completed_at when all
// five become true, cleared if any is later unchecked).
//
// The badge shows to EVERY viewer once all five are true, with
// the exact honest copy. Pre-migration (the fund-ready columns
// absent) the whole section hides gracefully — never an error,
// never a fund-ready claim. Non-owners see the badge only, and
// only when the deal is fund-ready.

'use client';

import { useEffect, useState } from 'react';
import {
  FUND_READY_ITEMS,
  fundReadyCount,
  isFundReady,
  fetchFundReady,
  setFundReadyFlag,
  type FundReadyFlags,
  type FundReadyItem,
} from '../lib/fund-ready';
import FundReadyBadge from './FundReadyBadge';

export default function FundReadyChecklist({
  dealId,
  userId,
  isOwner,
}: {
  dealId: string;
  userId: string | null;
  isOwner: boolean;
}) {
  const [flags, setFlags] = useState<FundReadyFlags | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    fetchFundReady(dealId)
      .then((f) => {
        if (!live) return;
        if (f) setFlags(f);
        else setUnavailable(true);
      })
      .catch(() => {
        if (live) setUnavailable(true);
      });
    return () => {
      live = false;
    };
  }, [dealId]);

  // Pre-migration (or unreadable): hide the whole section.
  if (unavailable || flags === null) return null;
  // A non-owner sees nothing until the deal is fund-ready —
  // then the badge below.
  if (!isOwner && !isFundReady(flags)) return null;

  const done = fundReadyCount(flags);

  const toggle = async (item: FundReadyItem, next: boolean) => {
    if (!userId || savingId) return;
    setError('');
    setSavingId(item.id);
    const prev = flags;
    setFlags({ ...flags, [item.column]: next });
    try {
      const saved = await setFundReadyFlag(dealId, userId, item.id, next);
      setFlags(saved);
    } catch (e) {
      setFlags(prev);
      setError((e as Error)?.message || 'That checklist change could not be saved.');
    } finally {
      setSavingId('');
    }
  };

  return (
    <div
      style={{
        background: '#fff',
        color: '#0f172a',
        border: '1px solid #e2e8f0',
        borderRadius: 10,
        padding: 16,
        marginTop: 16,
      }}
    >
      <FundReadyBadge fundReady={isFundReady(flags)} />
      {isOwner && (
        <>
          <h2 style={{ fontSize: 16, margin: isFundReady(flags) ? '14px 0 4px' : '0 0 4px' }}>
            Fund-ready checklist — your attestation ({done} of 5)
          </h2>
          <p style={{ fontSize: 13, color: '#64748b', margin: '0 0 10px' }}>
            Tick each item by hand when you have done it. Nothing here is checked for you — not even
            when the deal already has comps or prices typed. This checklist is your own attestation;
            the platform does not verify title or ARV.
          </p>
          {error && <p style={{ fontSize: 13, color: '#b91c1c' }}>{error}</p>}
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {FUND_READY_ITEMS.map((item) => (
              <li key={item.id} style={{ marginBottom: 10 }}>
                <label style={{ display: 'flex', gap: 8, fontSize: 14, alignItems: 'flex-start', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={flags[item.column] === true}
                    disabled={savingId === item.id}
                    onChange={(e) => toggle(item, e.target.checked)}
                    style={{ marginTop: 3 }}
                  />
                  <span>
                    <strong>{item.label}</strong>
                    <span style={{ display: 'block', fontSize: 13, color: '#64748b' }}>{item.description}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {savingId && <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>Saving…</p>}
        </>
      )}
    </div>
  );
}
