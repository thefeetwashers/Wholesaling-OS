import { supabase, supabaseConfigured } from './supabase';

// Slice 71 — Subscriber Referral Engine data ("give a month, get a
// month"). This is the SUBSCRIBER referral: a wholesaler refers
// another wholesaler, and earns a one-month bill credit when the
// referred wholesaler starts paying. It is a DIFFERENT program
// from the SELLER referral (lib/portals.ts referrer lane): a
// referrer sends a seller to the company desk and earns $1,000
// when that deal closes and funds. Same word, two programs — the
// labels "Subscriber referral" and "Seller referral" are used
// everywhere each appears so the two are never confused.
// Attribution is first-touch: the ?ref=<slug> in a referral
// link is stashed locally, resolved to a profile id once at signup,
// and written to the new profile's referred_by — only while it is
// still empty. Stats come from the my_referral_stats() RPC, which is
// scoped to the signed-in user inside the database.

export interface ReferralStats {
  signedUp: number;
  paid: number;
}

export async function loadMyReferralStats(): Promise<ReferralStats> {
  if (!supabaseConfigured || !supabase) return { signedUp: 0, paid: 0 };
  const { data, error } = await supabase.rpc('my_referral_stats');
  if (error || !data || !data.length) return { signedUp: 0, paid: 0 };
  const row = data[0] as { signed_up: number | string; paid: number | string };
  return { signedUp: Number(row.signed_up) || 0, paid: Number(row.paid) || 0 };
}
