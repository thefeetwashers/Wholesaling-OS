'use client';

import { useState } from 'react';
import type { SellerLoopCopy } from '../lib/seller-loop-i18n';

// Slice 174 (SEL-4) — "Get my tracking link" on a wholesaler's
// seller page. The seller types the email or phone they submitted
// with; /api/track-recovery returns the link only on an exact
// match to that page's own submissions, and otherwise shows one
// plain no-match sentence — never a hint about what exists.

interface RecoveryMatch {
  property_address: string;
  city: string | null;
  state: string | null;
  token: string;
}

export default function TrackingLinkRecovery({
  slug,
  copy,
}: {
  slug: string;
  copy: SellerLoopCopy;
}) {
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [matches, setMatches] = useState<RecoveryMatch[] | null>(null);
  const [note, setNote] = useState('');

  const find = async () => {
    const value = contact.trim();
    if (!value || busy) return;
    setBusy(true);
    setNote('');
    setMatches(null);
    try {
      const res = await fetch('/api/track-recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, contact: value }),
      });
      const json = (await res.json().catch(() => null)) as { matches?: RecoveryMatch[] } | null;
      if (res.ok && json && Array.isArray(json.matches) && json.matches.length > 0) {
        setMatches(json.matches);
      } else if (res.status === 404) {
        setNote(copy.recoveryNoMatch);
      } else {
        setNote(copy.recoveryUnavailable);
      }
    } catch {
      setNote(copy.recoveryUnavailable);
    }
    setBusy(false);
  };

  return (
    <section style={{ background: '#16213a', padding: 20, borderRadius: 12, marginTop: 16 }}>
      <h2 style={{ marginTop: 0 }}>{copy.recoveryTitle}</h2>
      <p style={{ fontSize: 14, color: '#94a3b8' }}>{copy.recoveryBody}</p>
      <label style={{ fontSize: 13, display: 'block' }}>
        {copy.recoveryLabel}
        <input
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          placeholder={copy.recoveryPlaceholder}
          autoComplete="email"
          style={{ display: 'block', width: '100%', maxWidth: 320, boxSizing: 'border-box', marginTop: 4 }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void find();
            }
          }}
        />
      </label>
      <div style={{ marginTop: 10 }}>
        <button type="button" onClick={find} disabled={busy || !contact.trim()} style={{ fontSize: 14, padding: '9px 18px' }}>
          {busy ? copy.recoverySearching : copy.recoveryButton}
        </button>
      </div>
      {note && <p style={{ fontSize: 13.5, color: '#fbbf24' }}>{note}</p>}
      {matches && (
        <div style={{ marginTop: 10 }}>
          <p style={{ fontSize: 14, margin: '0 0 6px' }}>
            {matches.length > 1 ? copy.recoveryFoundMultiple : copy.recoveryFound}
          </p>
          {matches.map((m) => (
            <p key={m.token} style={{ fontSize: 14, margin: '4px 0', wordBreak: 'break-all' }}>
              <strong>{m.property_address}</strong>
              {m.city ? `, ${m.city}` : ''}
              {m.state ? `, ${m.state}` : ''} —{' '}
              <a href={`/track/${m.token}`} style={{ color: '#4ade80', fontWeight: 700 }}>
                {`/track/${m.token}`}
              </a>
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
