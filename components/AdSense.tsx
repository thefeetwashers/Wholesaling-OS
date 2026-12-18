'use client';

// Slice 184 — the ONE AdSense integration point (see
// lib/adsense.ts for the founder decision and the owner steps).
//
// AdSenseScript renders the AdSense loader ONLY when
// NEXT_PUBLIC_ADSENSE_CLIENT holds a real-format publisher ID
// (ca-pub- + digits). Unset, empty, or malformed, it renders
// null — zero bytes of ad code reach the page.
//
// This component is mounted PER PUBLIC SURFACE ONLY: the
// signed-out landing (components/Landing.tsx, which app/page.tsx
// renders only when nobody is signed in) and the public page
// routes. It is deliberately NOT in app/layout.tsx — the root
// layout wraps the wholesaler dashboard and every role portal,
// and no ad code may be reachable from any signed-in surface.
// The dashboard tree contains no import of this file.

import React, { useEffect } from 'react';
import Script from 'next/script';
import { adsenseClientId, adsenseSlotId } from '../lib/adsense';

export function AdSenseScript() {
  const client = adsenseClientId();
  if (!client) return null;
  return (
    <Script
      id="ws-adsense-loader"
      src={'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + client}
      strategy="afterInteractive"
      crossOrigin="anonymous"
    />
  );
}

// One restrained ad unit for a public page. Renders NOTHING
// unless BOTH gates pass: a valid publisher ID is configured
// AND a real numeric slot ID is passed as a prop. No slot ID is
// invented anywhere in the codebase, so every placement renders
// nothing today — including on the day a publisher ID alone is
// set. Placements live on the landing only (after the service
// index, and at the end of the landing before the footer) —
// never in a hero, never inside the signup flow.
export function PublicAdSlot({ slot }: { slot?: string }) {
  const client = adsenseClientId();
  const slotId = adsenseSlotId(slot);

  useEffect(() => {
    if (!client || !slotId) return;
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      w.adsbygoogle = w.adsbygoogle || [];
      w.adsbygoogle.push({});
    } catch {
      // An ad that fails to fill is not the reader's problem:
      // the slot simply stays empty and the page is unaffected.
    }
  }, [client, slotId]);

  if (!client || !slotId) return null;
  return (
    <ins
      className="adsbygoogle"
      style={{ display: 'block' }}
      data-ad-client={client}
      data-ad-slot={slotId}
      data-ad-format="auto"
      data-full-width-responsive="true"
    />
  );
}
