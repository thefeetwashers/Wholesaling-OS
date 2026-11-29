// Slice 146 — match-alert invoke helper (Worker B).
//
// PINNED CONTRACT (Worker A calls this; do not change the
// signature):
//   invokeMatchAlert(args: { dealId: string;
//     event: 'published' | 'price-drop';
//     oldPrice?: number | null; newPrice?: number | null })
//     : Promise<{ ok: boolean; sent?: number; skipped?: number;
//     failed?: number; error?: string }>
//
// It POSTs to send-buyer-blast with
//   { audience: 'matched-buyers', deal_id, event,
//     old_price, new_price }
// using the SAME session/invoke pattern as invokeSendBuyerBlast
// in lib/sms.ts (supabase.functions.invoke — the caller's JWT
// rides along, so the dispatcher can resolve the caller).
// The client passes deal_id + event ONLY: the server verifies
// the caller owns the deal, matches published opted-in buy
// boxes server-side, resolves contacts from profiles, and
// sends through the deal owner's own BYOK providers. The
// client never supplies a recipient list.
//
// It NEVER throws on a dispatcher error — it returns
// { ok: false, error }. A price-drop is checked here too
// (new must be lower than old) before invoking; the function
// refuses a non-drop as well (defense in depth). 'published'
// alerts once per publish (the publishDeal create path only —
// republish does NOT invoke; Worker A owns that).
//
// No send is ever reported unless the dispatcher says it
// happened. A missing (not yet deployed) function or an
// unconnected provider is reported honestly via the error
// string, never as a sent alert. The function is file-only
// until the owner deploys it — nothing here sends live.

import { invokeSendBuyerBlast } from './sms';

export interface MatchAlertArgs {
  dealId: string;
  event: 'published' | 'price-drop';
  oldPrice?: number | null;
  newPrice?: number | null;
}

export interface MatchAlertResult {
  ok: boolean;
  sent?: number;
  skipped?: number;
  failed?: number;
  error?: string;
}

export async function invokeMatchAlert(args: MatchAlertArgs): Promise<MatchAlertResult> {
  const dealId = (args?.dealId || '').trim();
  if (!dealId) return { ok: false, error: 'A match alert needs a deal.' };
  if (args.event !== 'published' && args.event !== 'price-drop') {
    return { ok: false, error: "A match alert needs event 'published' or 'price-drop'." };
  }
  const oldPrice =
    typeof args.oldPrice === 'number' && Number.isFinite(args.oldPrice) ? args.oldPrice : null;
  const newPrice =
    typeof args.newPrice === 'number' && Number.isFinite(args.newPrice) ? args.newPrice : null;
  if (args.event === 'price-drop') {
    if (oldPrice == null || newPrice == null) {
      return { ok: false, error: 'A price-drop alert needs both the old and new price.' };
    }
    if (!(newPrice < oldPrice)) {
      return {
        ok: false,
        error: 'A price-drop alert needs the new price lower than the old price — this price did not drop. Nothing was sent.',
      };
    }
  }
  try {
    const res = await invokeSendBuyerBlast({
      audience: 'matched-buyers',
      deal_id: dealId,
      event: args.event,
      old_price: oldPrice,
      new_price: newPrice,
    });
    if (!res.ok) return { ok: false, error: res.error || 'The match alert was not sent.' };
    return { ok: true, sent: res.sent, skipped: res.skipped, failed: res.failed };
  } catch {
    return { ok: false, error: 'The match alert did not complete — nothing was confirmed sent.' };
  }
}
