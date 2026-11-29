// Slice 142 — the five buyer types: the ONE shared list.
//
// Every buyer-type picker and filter in this slice imports from
// here — no copies anywhere. The values and the one-line
// descriptions are pinned by the slice contract; a type means
// the same thing on every store (wholesaler_buy_boxes,
// cash_buyers, legacy buyers).
//
// Where each type lives:
//   wholesaler_buy_boxes.buyer_type — NULLABLE: a buy box with
//     no type set means "no type stated", never an invented one.
//   cash_buyers.buyer_type — NOT NULL DEFAULT 'cash_buyer'
//     (migration 20261128140000): a CRM row always carries a
//     type, so the add form requires a pick before saving.
//   buyers.buyer_type (legacy) — NOT NULL DEFAULT 'cash_buyer',
//     same five-value CHECK: the legacy form also requires a
//     pick before saving; blank means "no buyer added yet".
// No type is ever pre-selected in any picker; blank stays blank.

export const BUYER_TYPES = [
  { value: 'cash_buyer', label: 'Cash buyer', description: 'Buys with cash, closes fast' },
  { value: 'investor', label: 'Investor', description: 'Buys to hold or flip' },
  { value: 'hedge_fund', label: 'Hedge fund', description: 'Buys through its own acquisition team, never from a blast' },
  { value: 'landlord', label: 'Landlord', description: 'Buys to rent' },
  { value: 'builder', label: 'Builder', description: 'Buys land or teardowns to build' },
] as const;

export type BuyerType = (typeof BUYER_TYPES)[number]['value'];

export function isBuyerType(v: string | null | undefined): v is BuyerType {
  return (
    typeof v === 'string' &&
    (BUYER_TYPES as readonly { value: string }[]).some((t) => t.value === v)
  );
}

// Anything that is not one of the five values reads as "no type
// stated" — never a guessed type, never a stored junk string.
export function normalizeBuyerType(v: string | null | undefined): BuyerType | null {
  return isBuyerType(v) ? v : null;
}

// Display label for a stored value, or null when unset/invalid
// — callers render nothing in that case, never a guessed label.
export function buyerTypeLabel(v: string | null | undefined): string | null {
  const hit = (BUYER_TYPES as readonly { value: string; label: string }[]).find(
    (t) => t.value === v,
  );
  return hit ? hit.label : null;
}

// /join stash key (same localStorage pattern as ws_pending_role
// and ws_contract_prefill): the buyer type picked on the Join
// card, consumed once by /vip to prefill its picker. Nothing is
// written to the database from /join — an account is needed
// first, and the type is saved with the buy box on /vip.
export const PENDING_BUYER_TYPE_KEY = 'ws_pending_buyer_type';
