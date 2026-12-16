-- ============================================================================
-- WholesalingOS — Slice 166: Operator Audit Log.
-- Migration file ONLY. NOT APPLIED. NOT LIVE.
--
-- ⚠️ FOUNDER / REVIEWER: this migration is REQUIRED before the
-- Audit Log section in Operator Stats can show or record
-- anything. Until it is applied, the app degrades honestly: the
-- logger (lib/operator-audit.ts) swallows the missing-table
-- error so every operator action still works exactly as before,
-- and the Audit Log section shows its own error state instead
-- of a fake empty log. Run it in the Supabase SQL editor against
-- the WholesalingOS project only.
--
-- WHAT IT CREATES: public.operator_audit_log — one append-only
-- row per OPERATOR action (title-company approve/remove, lender
-- verified-mark set/unset, proof-of-funds decisions, problem
-- report status moves, managed-dispo status moves, funding fee /
-- rate-term / fee-received / operator status moves, seller
-- advance status moves, vendor verify/subscription changes, and
-- SaaS plan-status overrides). This is NOT probate_lead_activity
-- (that table is per-lead USER activity on one wholesaler's own
-- probate lead) and it does not overload it.
--
-- ACCESS: RLS is enabled. The ONLY read policy and the ONLY
-- insert policy both require public.is_operator() (the existing
-- helper, Slice 118 — it checks the signed-in user's own
-- profiles row for the operator email; no second identity
-- function is created). There is NO update or delete policy for
-- anyone: log rows are append-only from the client. An insert
-- additionally requires operator_user_id = auth.uid(), so the
-- operator can only log under their own id. No policy anywhere
-- uses USING (true) / WITH CHECK (true).
--
-- No rows are seeded and nothing is backfilled: actions taken
-- before this migration are not in the log, and the view's
-- empty state says the log starts now.
--
-- Idempotent: CREATE TABLE IF NOT EXISTS, DROP POLICY IF EXISTS
-- before each CREATE POLICY, grants re-issued. Re-running
-- changes nothing.
-- ============================================================================

create table if not exists public.operator_audit_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  operator_user_id uuid not null,
  action text not null,
  target_type text,
  target_id text,
  detail jsonb not null default '{}'::jsonb
);

create index if not exists idx_operator_audit_log_created
  on public.operator_audit_log (created_at desc);

alter table public.operator_audit_log enable row level security;

drop policy if exists "operator reads audit log" on public.operator_audit_log;
create policy "operator reads audit log"
  on public.operator_audit_log
  for select
  to authenticated
  using (public.is_operator());

drop policy if exists "operator writes own audit log rows" on public.operator_audit_log;
create policy "operator writes own audit log rows"
  on public.operator_audit_log
  for insert
  to authenticated
  with check (public.is_operator() and operator_user_id = auth.uid());

-- No UPDATE or DELETE policy is created for any role: rows are
-- append-only from the client.

grant select, insert on public.operator_audit_log to authenticated;

comment on table public.operator_audit_log is
  'Slice 166 — append-only log of operator actions. Operator-only read/insert via public.is_operator(); no client update or delete. Starts empty; nothing is backfilled.';

-- Rollback (only if this migration itself must be undone):
--   drop table if exists public.operator_audit_log;
