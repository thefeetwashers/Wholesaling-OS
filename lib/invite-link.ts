// Slice 133 — one-click buyer invite link (founder, Nov 17).
//
// HONEST SCOPE FIRST: no button can register ANOTHER platform's
// buyers for them — registration is always the buyer's own
// action. What one click CAN do is the buyer's tap on an invite
// link. This file builds that link, nothing more.
//
// Canonical link: /join?role=buyer — the join page reads the
// role from the URL query and pre-selects Buyer (it also still
// accepts the localStorage stash). When the wholesaler has a
// public_slug saved on their own storefront profile
// (loadMyStorefront — the same slug the /sell/<slug> page uses),
// the link carries ?ref=<slug> so the invite is attributable
// to them; otherwise it is the plain link. The ref is carried
// in the URL and stashed by /join as 'ws_invite_ref' — no
// attribution system reads it yet, and none is claimed.
//
// The QR code is generated LOCALLY by the in-repo `qrcode`
// package (Slice 177 — it replaces the old goqr.me image URL,
// so showing a QR makes no outside service call;
// the encoded data is exactly the same invite link). No OBL
// buyer data is copied or used anywhere in this flow, and no
// email is sent: the wholesaler pastes the link into their
// own texts, emails, social posts, or OBL deal notes.

export const BUYER_INVITE_BASE =
  'https://wholesalingos.thefeetwashers.com/join?role=buyer';

// The wholesaler's invite link. A missing/blank slug reads as
// the plain link — never a guessed slug.
export function buildBuyerInviteLink(publicSlug?: string | null): string {
  const slug = (publicSlug || '').trim().toLowerCase();
  return slug ? `${BUYER_INVITE_BASE}&ref=${encodeURIComponent(slug)}` : BUYER_INVITE_BASE;
}

// QR image for an invite link, generated in the browser by
// the `qrcode` package — a data URL, not a remote image. The
// code encodes exactly the invite link, nothing else. The
// caller always shows the text URL under the QR as fallback,
// and an empty string (generation failed) reads as "no QR —
// use the link".
export async function buyerInviteQrDataUrl(inviteLink: string): Promise<string> {
  try {
    const QRCode = (await import('qrcode')).default;
    return await QRCode.toDataURL(inviteLink, { width: 400, margin: 2 });
  } catch {
    return '';
  }
}
