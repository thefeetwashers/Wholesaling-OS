// Slice 129 — cash buyers loader for the master search.
//
// components/CashBuyersDealBlast.tsx queries cash_buyers directly
// for its own table; the GlobalSearch needs the same rows without
// duplicating the query. Columns are the real ones from migration
// 20261115160000 (name, company, email, phone — NOT buyer_name /
// company_name, which do not exist on this table).

import { supabase, supabaseConfigured } from './supabase';

export interface CashBuyerRow {
  id?: string;
  user_id?: string;
  name: string;
  company?: string | null;
  email: string;
  phone?: string | null;
  target_counties?: string[];
  max_budget?: number | null;
  min_beds?: number | null;
  property_types?: string[];
  pof_verified: boolean;
  notes?: string;
  // Slice 142 — buyer type ('cash_buyer' | 'investor' |
  // 'hedge_fund' | 'landlord' | 'builder'). The explicit select
  // below names it, with a pre-migration fallback retry that
  // drops it; undefined before the migration lands. Hedge-fund
  // rows never receive a deal blast (components/CashBuyersDealBlast.tsx).
  buyer_type?: string | null;
  // Slice 144 — acquisition-contact role (cash_buyers.contact_role,
  // migration 20261129100000, text NULL, e.g. "Acquisitions
  // Manager"). One row = one acquisition-team contact; a fund
  // with several contacts gets several rows. Private to the row's
  // owner, never blasted.
  contact_role?: string | null;
  // Slice 134 — SMS opt-out (cash_buyers.sms_opt_out). A buyer
  // with sms_opt_out = true never receives an SMS broadcast.
  sms_opt_out?: boolean;
  // Slice 143 — WhatsApp opt-out (cash_buyers.whatsapp_opt_out,
  // Slice 143 migration). A buyer with whatsapp_opt_out = true
  // never receives a WhatsApp broadcast. Separate from SMS
  // opt-out — never conflated.
  whatsapp_opt_out?: boolean;
  created_at?: string;
  updated_at?: string;
}

// Slice 145 — explicit columns only (no select('*')): every
// column the CashBuyerRow type carries. buyer_type / contact_role
// / whatsapp_opt_out land with the Slice 142 / 144 / 143
// migrations; before any is applied the select errors, so retry
// without those columns (same pattern as lib/buy-box.ts) rather
// than failing the whole load.
const CASH_BUYER_SELECT =
  'id, user_id, name, company, email, phone, target_counties, max_budget, min_beds, property_types, pof_verified, notes, buyer_type, contact_role, sms_opt_out, whatsapp_opt_out, created_at, updated_at';
const CASH_BUYER_SELECT_FALLBACK =
  'id, user_id, name, company, email, phone, target_counties, max_budget, min_beds, property_types, pof_verified, notes, sms_opt_out, created_at, updated_at';

export async function loadCashBuyers(userId: string): Promise<CashBuyerRow[] | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('cash_buyers')
    .select(CASH_BUYER_SELECT)
    .eq('user_id', userId)
    .order('name', { ascending: true });
  if (error) {
    if (/buyer_type|contact_role|whatsapp_opt_out/.test(error.message || '')) {
      const fallback = await supabase
        .from('cash_buyers')
        .select(CASH_BUYER_SELECT_FALLBACK)
        .eq('user_id', userId)
        .order('name', { ascending: true });
      if (fallback.error) throw fallback.error;
      return (fallback.data || []) as CashBuyerRow[];
    }
    throw error;
  }
  return (data || []) as CashBuyerRow[];
}
