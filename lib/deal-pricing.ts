import type { AcquisitionOffer } from './acquisition-offers';

// Slice 151 — Deal pricing helpers for the Acquisition Desk.
//
// REAL ONLY rules, same as everywhere on this desk:
//   * The end-buyer total is the wholesaler's contract price
//     (offer_amount) plus the wholesaler's own target assignment
//     fee (target_assignment_fee) — and it exists ONLY when the
//     wholesaler has typed BOTH numbers. One missing number
//     means there is no total: null, never a partial sum, never
//     a default, never a platform suggestion.
//   * money() formats a typed number for display, or returns
//     null for "not typed yet" — callers render those words,
//     never a $0 the wholesaler did not type.

export function buyerTotal(
  offer: Pick<AcquisitionOffer, 'offer_amount' | 'target_assignment_fee'>
): number | null {
  const price = offer.offer_amount;
  const fee = offer.target_assignment_fee;
  if (typeof price !== 'number' || !Number.isFinite(price)) return null;
  if (typeof fee !== 'number' || !Number.isFinite(fee)) return null;
  return price + fee;
}

export function money(n: number | null | undefined): string | null {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return `$${Math.round(n).toLocaleString()}`;
}
