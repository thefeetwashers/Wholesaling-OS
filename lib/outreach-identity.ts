import { supabase, supabaseConfigured } from './supabase';

// Slice 160 — the wholesaler's OUTREACH identity: the company
// name, their name, phone, and email that ride on every first
// text and email they send a seller from the Pipeline Board,
// Route Board, and Field Capture lists. It lives on the
// signed-in user's OWN public.profiles row — the columns all
// already exist (company, full_name, phone, contact_name,
// contact_phone, email; see the profiles baseline) — and every
// read and write here is fenced to that one row by
// .eq('id', userId), the same own-profile pattern as
// lib/portals.ts saveSellerPageSettings, lib/buyer-profile.ts
// saveMyBuyerProfile, and lib/my-states.ts. There is no other
// user's row this code can touch, and nothing is invented:
// blank fields stay blank and the compose text simply leaves
// the missing pieces out.
//
// Display prefill prefers the general profile fields
// (full_name, phone) and falls back to the contact fields
// (contact_name, contact_phone) the VIP buyer portal writes,
// so a name saved in either place shows here. Saving writes
// BOTH pairs, so the two surfaces never disagree about whose
// name and number a seller sees. The account email is only
// written when the field is non-empty — saving can never blank
// the email the account signs in with (the saveMyBuyerProfile
// rule).

export interface OutreachIdentity {
  company: string;
  name: string;
  phone: string;
  email: string;
}

export const EMPTY_IDENTITY: OutreachIdentity = { company: '', name: '', phone: '', email: '' };

const IDENTITY_SELECT = 'company, full_name, phone, contact_name, contact_phone, email';

export async function loadOutreachIdentity(userId: string): Promise<OutreachIdentity | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select(IDENTITY_SELECT)
    .eq('id', userId)
    .maybeSingle();
  if (error || !data) return null;
  const d = data as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  return {
    company: str(d.company),
    name: str(d.full_name) || str(d.contact_name),
    phone: str(d.phone) || str(d.contact_phone),
    email: str(d.email),
  };
}

export async function saveOutreachIdentity(userId: string, v: OutreachIdentity): Promise<void> {
  if (!supabaseConfigured || !supabase) {
    throw new Error('Not connected — the identity was not saved.');
  }
  const name = v.name.trim();
  const phone = v.phone.trim();
  const payload: Record<string, unknown> = {
    company: v.company.trim() || null,
    full_name: name || null,
    contact_name: name,
    phone: phone || null,
    contact_phone: phone,
  };
  const email = v.email.trim();
  if (email) payload.email = email;
  const { error } = await supabase.from('profiles').update(payload).eq('id', userId);
  if (error) throw error;
}
