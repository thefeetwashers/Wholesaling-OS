'use client';

import { useEffect, useState } from 'react';
import type { SellerLoopCopy } from '../lib/seller-loop-i18n';

// Slice 174 (SEL-4) — the save-your-tracking-link card. Shown on
// step 2 of the seller form (the moment a step-1 submission
// exists, partial or not) and again on the thank-you screen, so
// the seller is told plainly to save the link instead of the link
// appearing once as a quiet line. The link itself is unchanged:
// /track/<tracker_token>, a permanent per-lead token.

export default function TrackingLinkCard({
  token,
  copy,
  onFinishLater,
}: {
  token: string;
  copy: SellerLoopCopy;
  onFinishLater?: () => void;
}) {
  const [origin, setOrigin] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  useEffect(() => {
    try {
      setOrigin(window.location.origin);
    } catch {
      setOrigin('');
    }
  }, []);
  const url = origin ? `${origin}/track/${token}` : `/track/${token}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setCopyFailed(false);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopyFailed(true);
    }
  };

  return (
    <div style={{ background: '#052e16', border: '1px solid #4ade80', borderRadius: 10, padding: 14, marginTop: 12 }}>
      <p style={{ fontSize: 15, fontWeight: 800, margin: '0 0 4px' }}>📍 {copy.saveLinkTitle}</p>
      <p style={{ fontSize: 13.5, margin: '0 0 8px' }}>{copy.saveLinkBody}</p>
      <p style={{ fontSize: 14, margin: '0 0 8px', wordBreak: 'break-all' }}>
        <a href={url} style={{ color: '#4ade80', fontWeight: 700 }}>{url}</a>
      </p>
      <button type="button" onClick={copyLink} style={{ padding: '8px 14px', fontSize: 13.5 }}>
        {copied ? copy.copied : copy.copyLink}
      </button>
      {onFinishLater && (
        <button type="button" onClick={onFinishLater} style={{ padding: '8px 14px', fontSize: 13.5, marginLeft: 8 }}>
          {copy.finishLater}
        </button>
      )}
      {copyFailed && <p style={{ fontSize: 13, color: '#fbbf24', margin: '6px 0 0' }}>{copy.copyFailed}</p>}
    </div>
  );
}
