import { supabase, supabaseConfigured } from './supabase';
import { logOperatorAction } from './operator-audit';
import type { ScoutLead } from './scouts';
import type { Referral } from './portals';

// Slice 167 — Payout Records + W-9 paperwork.
//
// A payout record is HISTORY, not a payment: the founder pays
// people herself, outside this platform (at the closing table,
// by check, from her own accounts), and records here afterwards
// that the payment was made — the amount she types, the date,
// a plain-words method label, and a reference note. The
// platform never holds, moves, or disburses money, and no bank
// account, card, or routing number is collected or stored
// anywhere in this slice. Documents are records only — this is
// not tax advice.
//
// The payee is the existing scout identity: a record points at
// the scout_leads row it belongs to and carries that lead's
// scout_id. No parallel people table exists. The W-9 state is
// read from the Slice 130 gate's real storage — the
// scout_leads.w9_received / w9_received_at columns, which are a
// checkbox the claiming wholesaler or operator ticks when the
// paper W-9 is on file. There is no W-9 document upload in the
// platform and this slice does not invent one: "on file" here
// means exactly that checkbox, never a verified document, and
// no SSN/EIN value is ever collected or shown.
//
// Slice 175 — the same desk records SELLER-REFERRAL payments:
// a record with referral_id set (and scout_lead_id null)
// belongs to a public.referrals row, and its payee is the
// referrer (payee_user_id = referrals.referrer_id — which is
// also what lets the referrer SEE the record under the Slice
// 167 SELECT policy, unchanged). Same rules: amount + date
// typed fresh, method label only, void-with-reason, year-end
// totals count recorded rows only. Referrers have NO W-9 state
// in this platform — no checkbox exists for them — so nothing
// here reads or claims one for a referral payment; the desk
// says so plainly instead. referral_id exists only after
// migration 20261216220000; the loaders below retry without it
// so scout records keep loading pre-migration.

export type PayoutMethod = 'check' | 'ach_transfer' | 'wire' | 'cash_app' | 'other';
export type PayoutStatus = 'recorded' | 'voided';

export const PAYOUT_METHODS: { value: PayoutMethod; label: string }[] = [
  { value: 'check', label: 'Check' },
  { value: 'ach_transfer', label: 'ACH transfer' },
  { value: 'wire', label: 'Wire' },
  { value: 'cash_app', label: 'Cash app' },
  { value: 'other', label: 'Other' },
];

export const PAYOUT_METHOD_LABELS: Record<PayoutMethod, string> = {
  check: 'Check',
  ach_transfer: 'ACH transfer',
  wire: 'Wire',
  cash_app: 'Cash app',
  other: 'Other',
};

export const PAYOUT_YEAR_END_LABEL =
  'Payment records for your tax professional — 1099 preparation list. This is a record of payments you made; it is not a tax form and not tax advice.';

export const W9_MISSING_WARNING =
  'W-9 not on file — do not pay yet. Paying without a W-9 on file can create backup-withholding duties; ask your tax professional before you pay. You can still record a payment you already made — this record is history, not permission.';

export interface PayoutRecord {
  id?: string;
  created_at?: string;
  updated_at?: string;
  recorded_by?: string;
  scout_lead_id?: string | null;
  // Slice 175 — set instead of scout_lead_id on a seller-
  // referral payment. Absent on rows read from a pre-migration
  // database (the loader's fallback select omits the column).
  referral_id?: string | null;
  payee_user_id?: string | null;
  payee_label: string;
  amount: number;
  paid_on: string;
  method: PayoutMethod;
  reference_note?: string | null;
  status: PayoutStatus;
  void_reason?: string | null;
}

const PAYOUT_SELECT =
  'id, created_at, updated_at, recorded_by, scout_lead_id, payee_user_id, payee_label, amount, paid_on, method, reference_note, status, void_reason';
// Slice 175 — the same list plus referral_id. Used first; the
// loaders fall back to PAYOUT_SELECT when the column does not
// exist yet (migration 20261216220000 not applied), so the
// scout desk never breaks waiting on the referral column.
const PAYOUT_SELECT_V2 =
  'id, created_at, updated_at, recorded_by, scout_lead_id, referral_id, payee_user_id, payee_label, amount, paid_on, method, reference_note, status, void_reason';

function isMissingReferralColumn(error: unknown): boolean {
  const msg = (error as { message?: string } | null)?.message || '';
  return msg.includes('referral_id') || /42703/.test(msg);
}

function requireSupabase() {
  if (!supabaseConfigured || !supabase) {
    throw new Error(
      'Supabase is not configured on this deployment, so nothing was saved. No payment record was faked.'
    );
  }
  return supabase;
}

// ---- Pure helpers (the year-end math lives here, testable) ----

// Year-end totals derive ONLY from recorded, non-void rows:
// this filter is the single gate every total below passes
// through.
export function recordedOnly(rows: PayoutRecord[]): PayoutRecord[] {
  return rows.filter((r) => r.status === 'recorded');
}

export function payoutsInYear(rows: PayoutRecord[], year: number): PayoutRecord[] {
  return recordedOnly(rows).filter((r) => Number(String(r.paid_on).slice(0, 4)) === year);
}

export function totalForLead(rows: PayoutRecord[], leadId: string): number {
  return recordedOnly(rows)
    .filter((r) => r.scout_lead_id === leadId)
    .reduce((sum, r) => sum + Number(r.amount || 0), 0);
}

// Slice 175 — the same recorded-only math for a seller
// referral: the ONLY numbers a referrer ever sees as "paid"
// come through this gate (recorded rows, never voided ones,
// never the referral's status word).
export function payoutsForReferral(rows: PayoutRecord[], referralId: string): PayoutRecord[] {
  return recordedOnly(rows).filter((r) => r.referral_id === referralId);
}

export function totalForReferral(rows: PayoutRecord[], referralId: string): number {
  return payoutsForReferral(rows, referralId).reduce((sum, r) => sum + Number(r.amount || 0), 0);
}

export interface PayeeYearTotal {
  payeeKey: string;
  payeeLabel: string;
  payeeUserId: string | null;
  payments: number;
  total: number;
}

export function totalsByPayee(rows: PayoutRecord[], year: number): PayeeYearTotal[] {
  const byKey = new Map<string, PayeeYearTotal>();
  for (const r of payoutsInYear(rows, year)) {
    const key = r.payee_user_id || `label:${r.payee_label.trim().toLowerCase()}`;
    const cur =
      byKey.get(key) ||
      ({ payeeKey: key, payeeLabel: r.payee_label, payeeUserId: r.payee_user_id ?? null, payments: 0, total: 0 } as PayeeYearTotal);
    cur.payments += 1;
    cur.total += Number(r.amount || 0);
    byKey.set(key, cur);
  }
  return [...byKey.values()].sort((a, b) => a.payeeLabel.localeCompare(b.payeeLabel));
}

// The scout readiness line, from real state only: the Slice 130
// W-9 checkbox on the lead plus the recorded total for the lead.
// "Ready to pay" is stated only when the W-9 is on file.
export function scoutReadiness(lead: ScoutLead, rows: PayoutRecord[]): { w9OnFile: boolean; paidToDate: number; readyToPay: boolean; line: string } {
  const w9OnFile = lead.w9_received === true;
  const paidToDate = lead.id ? totalForLead(rows, lead.id) : 0;
  const readyToPay = w9OnFile;
  const paidText = paidToDate > 0 ? `$${paidToDate.toLocaleString('en-US', { minimumFractionDigits: 2 })} recorded paid to date` : 'Nothing recorded paid yet';
  const line = w9OnFile
    ? `W-9 on file · ${paidText} · Ready to pay`
    : `W-9 not on file — do not pay yet · ${paidText}`;
  return { w9OnFile, paidToDate, readyToPay, line };
}

// ---- Reads ----

export async function loadPayoutRecords(): Promise<PayoutRecord[]> {
  if (!supabaseConfigured || !supabase) return [];
  const first = await supabase
    .from('payout_records')
    .select(PAYOUT_SELECT_V2)
    .order('paid_on', { ascending: false });
  if (!first.error) return (first.data || []) as PayoutRecord[];
  if (!isMissingReferralColumn(first.error)) throw first.error;
  const { data, error } = await supabase
    .from('payout_records')
    .select(PAYOUT_SELECT)
    .order('paid_on', { ascending: false });
  if (error) throw error;
  return (data || []) as PayoutRecord[];
}

export async function loadPayoutsForLead(leadId: string): Promise<PayoutRecord[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('payout_records')
    .select(PAYOUT_SELECT)
    .eq('scout_lead_id', leadId)
    .order('paid_on', { ascending: false });
  if (error) throw error;
  return (data || []) as PayoutRecord[];
}

// Slice 175 — every recorded payment against ONE referral
// (the referrer's own money view; RLS returns the rows to the
// operator and to the payee — payee_user_id = the referrer).
export async function loadPayoutsForReferral(referralId: string): Promise<PayoutRecord[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('payout_records')
    .select(PAYOUT_SELECT_V2)
    .eq('referral_id', referralId)
    .order('paid_on', { ascending: false });
  if (error) throw error;
  return (data || []) as PayoutRecord[];
}

// Every scout lead the operator can see (the operator scout-leads
// policy already allows this read), for the desk's payee list.
export async function loadAllScoutLeadsForPayouts(): Promise<ScoutLead[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('scout_leads')
    .select(
      'id, scout_id, property_address, city, state, zip_code, distress_tags, photo_urls, seller_notes, claimed_by_wholesaler_id, status, payout_amount, w9_received, w9_received_at, created_at, updated_at'
    )
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as unknown as ScoutLead[];
}

// ---- Writes (operator-level; audit-logged via Slice 166) ----

export async function recordPayout(input: {
  operatorUserId: string;
  lead: ScoutLead;
  payeeLabel: string;
  amount: number;
  paidOn: string;
  method: PayoutMethod;
  referenceNote?: string;
}): Promise<PayoutRecord> {
  const client = requireSupabase();
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Type the amount that was actually paid — it must be above $0. Nothing is prefilled.');
  }
  if (!input.paidOn) throw new Error('Add the date the payment was made.');
  if (!input.payeeLabel.trim()) throw new Error('Type the payee name — the name you paid, as on their W-9.');
  if (!input.lead.id) throw new Error('That scout lead has no id yet, so no payment can be recorded against it.');
  const { data, error } = await client
    .from('payout_records')
    .insert({
      recorded_by: input.operatorUserId,
      scout_lead_id: input.lead.id,
      payee_user_id: input.lead.scout_id || null,
      payee_label: input.payeeLabel.trim(),
      amount,
      paid_on: input.paidOn,
      method: input.method,
      reference_note: input.referenceNote?.trim() || null,
      status: 'recorded',
    })
    .select(PAYOUT_SELECT)
    .single();
  if (error) throw error;
  await logOperatorAction({
    action: 'payout_recorded',
    targetType: 'payout_record',
    targetId: (data as PayoutRecord).id ?? null,
    detail: { amount, paid_on: input.paidOn, method: input.method, scout_lead_id: input.lead.id },
    operatorUserId: input.operatorUserId,
  });
  return data as PayoutRecord;
}

// Slice 175 — record a seller-referral closing payment the
// operator made outside the platform. The mirror of
// recordPayout with the referral as the payee source:
// scout_lead_id stays null, referral_id points at the
// referral, and payee_user_id is the referrer — the value the
// Slice 167 SELECT policy already admits, so the referrer sees
// this record in their own portal with no policy change.
// Same money honesty: the amount is typed fresh (never the
// $1,000 program figure), the date is typed, the method is a
// label only. Audit-logged like every payout write.
export async function recordReferralPayout(input: {
  operatorUserId: string;
  referral: Referral;
  payeeLabel: string;
  amount: number;
  paidOn: string;
  method: PayoutMethod;
  referenceNote?: string;
}): Promise<PayoutRecord> {
  const client = requireSupabase();
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Type the amount that was actually paid — it must be above $0. Nothing is prefilled.');
  }
  if (!input.paidOn) throw new Error('Add the date the payment was made.');
  if (!input.payeeLabel.trim()) throw new Error('Type the payee name — the name you paid, as on their W-9.');
  if (!input.referral.id) throw new Error('That referral has no id yet, so no payment can be recorded against it.');
  const { data, error } = await client
    .from('payout_records')
    .insert({
      recorded_by: input.operatorUserId,
      scout_lead_id: null,
      referral_id: input.referral.id,
      payee_user_id: input.referral.referrer_id || null,
      payee_label: input.payeeLabel.trim(),
      amount,
      paid_on: input.paidOn,
      method: input.method,
      reference_note: input.referenceNote?.trim() || null,
      status: 'recorded',
    })
    .select(PAYOUT_SELECT_V2)
    .single();
  if (error) {
    if (isMissingReferralColumn(error)) {
      throw new Error('Referral payments cannot be recorded yet — the Slice 175 migration (20261216220000) has not been applied. Nothing was saved.');
    }
    throw error;
  }
  await logOperatorAction({
    action: 'payout_recorded',
    targetType: 'payout_record',
    targetId: (data as PayoutRecord).id ?? null,
    detail: { amount, paid_on: input.paidOn, method: input.method, referral_id: input.referral.id },
    operatorUserId: input.operatorUserId,
  });
  return data as PayoutRecord;
}

export async function voidPayout(payoutId: string, reason: string, operatorUserId?: string): Promise<void> {
  const client = requireSupabase();
  if (!reason.trim()) throw new Error('Type the reason this record is being voided — the row is kept, marked void.');
  const { data, error } = await client
    .from('payout_records')
    .update({ status: 'voided', void_reason: reason.trim() })
    .eq('id', payoutId)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('The void did not save — the record may not be yours to update, or the Slice 167 migration has not been applied yet.');
  }
  await logOperatorAction({
    action: 'payout_voided',
    targetType: 'payout_record',
    targetId: payoutId,
    detail: { void_reason: reason.trim() },
    operatorUserId: operatorUserId || null,
  });
}
