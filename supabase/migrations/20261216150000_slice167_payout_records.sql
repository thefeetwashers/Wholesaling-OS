-- ============================================================================
-- WholesalingOS — Slice 167: Payout Records + W-9 Paperwork.
-- Migration file ONLY. NOT APPLIED. NOT LIVE.
--
-- ⚠️ FOUNDER / REVIEWER: this migration is REQUIRED before the
-- Payouts & W-9 desk can save or show anything. Until it is
-- applied, the app degrades honestly: lib/payouts.ts surfaces
-- the missing-table error on the desk (never a fake empty list
-- presented as fact) and no payment record can be saved.
--
-- WHAT IT CREATES: public.payout_records — one row per payment
-- the OPERATOR (founder) made HERSELF, outside the platform,
-- and records here afterwards. The platform never holds, moves,
-- or disburses money and never stores bank account, card, or
-- routing numbers — this table holds amount, date, a plain-words
-- method LABEL, and a reference note only. There is deliberately
-- NO account/routing/card column.
--
-- PAYEE: the existing scout identity — scout_lead_id points at
-- the scout_leads row the payment belongs to and payee_user_id
-- is that lead's scout_id. No parallel people table is created.
-- payee_label is the payee name as the operator types it (the
-- name she paid, as on the W-9) — a label, never an SSN/EIN.
--
-- MONEY HONESTY: amount is numeric with NO default and a CHECK
-- amount > 0; the form starts empty and nothing prefills it.
-- status is 'recorded' or 'voided'; voiding keeps the row and
-- requires a typed void_reason (CHECK). Year-end totals count
-- 'recorded' rows only.
--
-- ACCESS: RLS enabled. INSERT and UPDATE are operator-only
-- (public.is_operator(), the existing helper) and an insert must
-- carry recorded_by = auth.uid(). SELECT is operator, OR the
-- scout the payment belongs to, OR the wholesaler who claimed
-- that scout lead (mirroring who can already see the lead).
-- No DELETE policy for anyone. No policy uses (true).
-- Idempotent: CREATE TABLE IF NOT EXISTS, DROP POLICY IF EXISTS
-- before each CREATE POLICY, grants re-issued.
-- ============================================================================

create table if not exists public.payout_records (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  recorded_by uuid not null,
  scout_lead_id uuid references public.scout_leads (id) on delete set null,
  payee_user_id uuid,
  payee_label text not null,
  amount numeric not null check (amount > 0),
  paid_on date not null,
  method text not null check (method in ('check', 'ach_transfer', 'wire', 'cash_app', 'other')),
  reference_note text,
  status text not null default 'recorded' check (status in ('recorded', 'voided')),
  void_reason text,
  check (status <> 'voided' or (void_reason is not null and length(trim(void_reason)) > 0))
);

create index if not exists idx_payout_records_lead on public.payout_records (scout_lead_id);
create index if not exists idx_payout_records_payee on public.payout_records (payee_user_id);
create index if not exists idx_payout_records_paid_on on public.payout_records (paid_on);

alter table public.payout_records enable row level security;

drop policy if exists "operator records payouts" on public.payout_records;
create policy "operator records payouts"
  on public.payout_records
  for insert
  to authenticated
  with check (public.is_operator() and recorded_by = auth.uid());

drop policy if exists "operator updates payouts" on public.payout_records;
create policy "operator updates payouts"
  on public.payout_records
  for update
  to authenticated
  using (public.is_operator())
  with check (public.is_operator());

drop policy if exists "payout visible to operator scout and claimer" on public.payout_records;
create policy "payout visible to operator scout and claimer"
  on public.payout_records
  for select
  to authenticated
  using (
    public.is_operator()
    or payee_user_id = auth.uid()
    or exists (
      select 1 from public.scout_leads sl
      where sl.id = payout_records.scout_lead_id
        and sl.claimed_by_wholesaler_id = auth.uid()
    )
  );

-- No DELETE policy is created for any role.

grant select, insert, update on public.payout_records to authenticated;

comment on table public.payout_records is
  'Slice 167 — records of payments the operator made herself outside the platform. Record only — the platform never holds, moves, or disburses money, and no bank/card/account numbers are stored.';

-- Rollback (only if this migration itself must be undone):
--   drop table if exists public.payout_records;
