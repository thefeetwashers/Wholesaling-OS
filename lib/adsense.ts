// Slice 184 — Google AdSense readiness, PUBLIC PAGES ONLY.
//
// Founder decision (Dec 18, 2026): prepare AdSense for the public
// pages only. Nothing inside the member portals or any signed-in
// surface — no ad code there at all, not even dormant. The founder
// has NOT applied for AdSense yet and there is NO publisher ID
// today. This module is the site-side readiness only: the day an
// approved account exists, ONE environment variable turns the
// loader on. Until then every gate below returns null and the
// site renders exactly as it did before this slice — no ad slots,
// no placeholders, no empty boxes, nothing.
//
// ============================================================
// OWNER STEPS (the founder's, in her own accounts — the build
// does not apply for anything, and nothing here is approved by
// Google; no approval is claimed anywhere in this slice):
//   1. Apply at adsense.google.com under the business's own
//      Google account and complete Google's site review there.
//   2. When Google issues the publisher ID (ca-pub- followed by
//      digits), set NEXT_PUBLIC_ADSENSE_CLIENT to that exact
//      value in the Vercel project's environment variables and
//      redeploy. The loader script and /ads.txt switch on from
//      that one value — no code change.
//   3. To show an actual ad unit, create the unit in the AdSense
//      dashboard, copy its numeric slot ID, and pass it as the
//      slot prop where a PublicAdSlot is placed (the landing has
//      two placements wired, both currently slot-less, so they
//      render nothing until a real slot ID is passed).
// ============================================================
//
// The publisher ID is validated against the real format —
// 'ca-pub-' followed by digits only. Unset, empty, or malformed
// values are treated as not configured, everywhere, so a typo in
// the dashboard can never put a broken or wrong ad script on a
// public page.

const PUBLISHER_PATTERN = /^ca-pub-\d+$/;

export function adsenseClientId(): string | null {
  const raw = (process.env.NEXT_PUBLIC_ADSENSE_CLIENT || '').trim();
  return PUBLISHER_PATTERN.test(raw) ? raw : null;
}

export function adsenseConfigured(): boolean {
  return adsenseClientId() !== null;
}

// The /ads.txt line for this publisher, or null while
// unconfigured (the route then answers 404 — no placeholder
// ads.txt is ever served). Format per Google's ads.txt spec:
// google.com, pub-<digits>, DIRECT, f08c47fec0942fa0 — the
// publisher id in ads.txt drops the 'ca-' prefix.
export function adsenseTxtLine(): string | null {
  const id = adsenseClientId();
  if (!id) return null;
  return 'google.com, ' + id.replace('ca-pub-', 'pub-') + ', DIRECT, f08c47fec0942fa0';
}

// A slot ID is real only as digits from the AdSense dashboard.
// Anything else (unset, empty, pasted text) renders nothing.
export function adsenseSlotId(slot?: string | null): string | null {
  const raw = (slot || '').trim();
  return /^\d+$/.test(raw) ? raw : null;
}
