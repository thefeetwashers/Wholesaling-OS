import { supabase, supabaseConfigured } from './supabase';

// Slice 166 — the Operator Audit Log logger + reader.
//
// One row in public.operator_audit_log per operator action,
// written by logOperatorAction AFTER the action itself has
// succeeded. Logging is audit, never the action: every failure
// inside the logger (table not migrated yet, RLS refusal,
// network error) is swallowed, so a logging failure can never
// break the operator action it records — the same
// log-and-continue pattern setFundingRequestStatus already
// uses for funding_request_history (Slice 120).
//
// The insert runs on the caller's own signed-in session. RLS
// (migration 20261216140000) allows the insert only when
// public.is_operator() is true AND operator_user_id =
// auth.uid() — a non-operator calling this writes nothing.
// The operator id is resolved from the live session unless the
// caller already holds it (setPofStatus passes its
// operatorUserId through).
//
// Reads are operator-only the same way: loadOperatorAuditLog
// returns rows only under the operator's session; RLS returns
// nothing to anyone else.

export interface OperatorAuditEntry {
  id: string;
  created_at: string;
  operator_user_id: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  detail: Record<string, unknown> | null;
}

const AUDIT_SELECT =
  'id, created_at, operator_user_id, action, target_type, target_id, detail';

// Plain-words labels for the actions the wired operator paths
// record. Unknown action strings render as-is in the view —
// a label is display only, never a filter.
export const OPERATOR_ACTION_LABELS: Record<string, string> = {
  title_company_approved: 'Approved a title company listing',
  title_company_rejected: 'Set a title company listing to Not approved',
  title_company_removed: 'Removed a title company listing',
  title_company_verification_note: 'Saved a title company verification note',
  lender_verified: 'Marked a lender verified',
  lender_unverified: 'Removed a lender verified mark',
  pof_verified: 'Verified a proof-of-funds document',
  pof_rejected: 'Rejected a proof-of-funds document',
  problem_report_status: 'Moved a problem report',
  managed_dispo_status: 'Moved a managed disposition request',
  funding_status_operator: 'Moved a funding request (operator)',
  funding_fee_set: 'Set the agreed funding fee',
  funding_fee_paid: 'Marked a funding fee received',
  funding_rate_term_set: 'Set a funding term-sheet rate / term',
  seller_advance_status: 'Moved a seller advance request',
  vendor_verified: 'Marked a vendor verified',
  vendor_unverified: 'Removed a vendor verified mark',
  vendor_subscription: 'Changed a vendor subscription status',
  saas_plan_status: 'Changed a subscription plan status',
  payout_recorded: 'Recorded a payout payment',
  payout_voided: 'Voided a payout record',
  referral_converted: 'Converted a seller referral into a lead',
  scout_lead_status: 'Moved a scout lead status',
  scout_lead_w9: 'Changed a scout lead W-9 flag',
};

export async function logOperatorAction(input: {
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  detail?: Record<string, unknown> | null;
  operatorUserId?: string | null;
}): Promise<void> {
  try {
    if (!supabaseConfigured || !supabase) return;
    let operatorUserId = input.operatorUserId || null;
    if (!operatorUserId) {
      const { data } = await supabase.auth.getUser();
      operatorUserId = data?.user?.id || null;
    }
    if (!operatorUserId) return;
    await supabase.from('operator_audit_log').insert({
      operator_user_id: operatorUserId,
      action: input.action,
      target_type: input.targetType ?? null,
      target_id: input.targetId ?? null,
      detail: input.detail ?? {},
    });
  } catch {
    // Audit only — a failed log write never fails the action.
  }
}

export async function loadOperatorAuditLog(limit = 100): Promise<OperatorAuditEntry[]> {
  if (!supabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured on this deployment.');
  }
  const { data, error } = await supabase
    .from('operator_audit_log')
    .select(AUDIT_SELECT)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as OperatorAuditEntry[];
}
