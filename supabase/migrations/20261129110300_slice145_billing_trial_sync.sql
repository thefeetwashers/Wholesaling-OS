-- Slice 145 (fix-first, audit Nov 29, 2026) — A17 + A18 + billing minors.
--
-- A17. stripe_customer_id / stripe_subscription_id /
-- trial_ends_at were still browser-writable. The Slice 141
-- guard trigger (20261119090300) blocked only
-- is_founder_exempt, plan_status, monthly_rate; the
-- wholesaler's own UPDATE policy allows updating every other
-- column on their own saas_subscriptions row. A wholesaler
-- could point stripe_subscription_id at someone else's
-- subscription (the webhook's resolveUserId /
-- updateByStripeSubscriptionId would then link that
-- subscription's events to the attacker) and could extend
-- their own trial_ends_at. The guard function is re-created
-- here in full (CREATE OR REPLACE) with five more guarded
-- columns: stripe_customer_id, stripe_subscription_id,
-- trial_ends_at, email, user_id. The operator-write allowance
-- is KEPT deliberately: AdminSaaSDashboard changeStatus() and
-- legitimate operator corrections write through the operator
-- UPDATE policy (20261119090300) and this trigger lets
-- operator writes pass — an operator direct API call can
-- still change an exempt row's plan (audit A24/G.3 notes this
-- as a standing gap; the DB-level exempt-row plan lock is a
-- founder decision, not taken here). Service-role writes pass
-- untouched (Stripe webhook + stripe-billing Edge Function).
-- Non-guarded columns (company_name / storefront_slug from the
-- storefront sync trigger) still pass through, as before.
--
-- A18. Trial / billing single source of truth.
-- saas_subscriptions is canonical (plan_status, trial_ends_at).
-- profiles.subscription_status / profiles.trial_ends_at are a
-- derived copy kept in sync by a DB trigger on
-- saas_subscriptions (INSERT/UPDATE): plan_status ->
-- subscription_status, trial_ends_at -> trial_ends_at, only
-- for the profiles row whose id matches the saas row's
-- user_id. Canonical direction is saas -> profiles ONLY;
-- nothing writes back from profiles to saas. All readers
-- (lib/access.ts, AdminConsole, ValueReceipt, SealedOffice,
-- SubscriptionBanner, AdminSaaSDashboard) now agree through
-- this sync. lib/access.ts is NOT edited here (another worker
-- verifies readers).
--   Caveat, recorded honestly: no committed migration creates
--   the profiles table (audit A1 — held for the parent's
--   live-DB check), so the profiles columns cannot be proven
--   from the repo. The trigger + backfill are therefore created
--   inside a DO block that checks information_schema first: if
--   profiles.subscription_status / trial_ends_at are missing,
--   the block raises a NOTICE and creates nothing, and the
--   migration still applies cleanly. When the A1 baseline
--   lands, re-running this file creates the trigger + backfill.
--   A one-time backfill aligns any existing profiles rows to
--   their saas row (only rows that differ are touched).
--
-- Minor #10 (saas_subscriptions GRANTs). The 20261115170000
-- file itself has zero GRANT statements — but the grants
-- ALREADY exist live via 20261117123500
-- (grant select, insert, update, delete on
-- public.saas_subscriptions to authenticated and to
-- service_role, lines 24 + 47). The audit's file-level
-- observation is true; the live gap is already closed. The
-- grants are re-issued here anyway (idempotent, harmless)
-- so the billing file no longer depends on the grants file
-- for its own table.
--
-- Minor #12 (storefront_profiles anon using(true)). The policy
-- "public reads storefront profiles" (20261115130000:84-88) is
-- NOT changed — by design, every column in that table is
-- meant public. DOCUMENTED RISK (this comment is the record):
-- any future column added to storefront_profiles is
-- auto-public the moment it is added, because the policy is
-- using(true) with no column list. Every future ALTER TABLE
-- ADD COLUMN on storefront_profiles MUST be accompanied by a
-- policy review — if the new column is not meant public, the
-- policy must be narrowed (or the column moved to another
-- table) in the same migration. Worker E adds the README
-- guard note; this comment is the in-migration record.
--
-- Idempotent: CREATE OR REPLACE for the guard function, DROP
-- TRIGGER IF EXISTS before CREATE TRIGGER, DO-block guards
-- for the A18 trigger/backfill, GRANTs are naturally
-- idempotent. No fake data. NOT APPLIED. NOT LIVE.
--
-- Rollback (only if this migration itself must be undone):
--   drop trigger if exists saas_subscriptions_sync_profiles on public.saas_subscriptions;
--   drop function if exists public.sync_profiles_subscription_from_saas();
--   -- guard_subscription_billing_fields() would need its
--   -- pre-Slice-145 body restored from migration
--   -- 20261119090300 (the five added columns removed); the
--   -- trigger name is unchanged.

-- A17: extend the billing-field guard (full re-create of the
-- Slice 141 function with five more guarded columns).
create or replace function public.guard_subscription_billing_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Service-role writes (auth.uid() is NULL) and operator writes
  -- pass untouched. Operator allowance is deliberate (see
  -- header): AdminSaaSDashboard changeStatus() and legitimate
  -- operator corrections must be able to write; the exempt-row
  -- plan lock is a separate founder decision, not taken here.
  if auth.uid() is null or public.is_operator() then
    return new;
  end if;
  -- A signed-in non-operator may never change a billing field,
  -- a Stripe link, the trial end, the contact email, or the row
  -- owner. Other columns (company_name / storefront_slug from
  -- the storefront sync trigger) pass through unchanged.
  if new.is_founder_exempt is distinct from old.is_founder_exempt
    or new.plan_status is distinct from old.plan_status
    or new.monthly_rate is distinct from old.monthly_rate
    or new.stripe_customer_id is distinct from old.stripe_customer_id
    or new.stripe_subscription_id is distinct from old.stripe_subscription_id
    or new.trial_ends_at is distinct from old.trial_ends_at
    or new.email is distinct from old.email
    or new.user_id is distinct from old.user_id then
    raise exception 'Only the operator can change billing status, rate, Stripe IDs, trial end, email, owner, or the founder exemption.';
  end if;
  return new;
end;
$$;

drop trigger if exists saas_subscriptions_guard_billing on public.saas_subscriptions;
create trigger saas_subscriptions_guard_billing
  before update on public.saas_subscriptions
  for each row execute function public.guard_subscription_billing_fields();

grant execute on function public.guard_subscription_billing_fields() to authenticated;
grant execute on function public.guard_subscription_billing_fields() to service_role;

-- Minor #10: saas_subscriptions grants re-issued (already live
-- via 20261117123500; re-issued here so the billing file stands
-- on its own). RLS policies remain the gate.
grant select, insert, update, delete on public.saas_subscriptions to authenticated;
grant select, insert, update, delete on public.saas_subscriptions to service_role;

-- A18: keep profiles.subscription_status / trial_ends_at in sync
-- from saas_subscriptions (canonical direction saas -> profiles).
-- Guarded: profiles has no CREATE TABLE in any committed
-- migration (audit A1), so if the columns are absent live this
-- block notices and creates nothing instead of failing the
-- migration. Re-run this file once the A1 baseline lands.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'subscription_status'
  ) and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'trial_ends_at'
  ) then
    execute $fn$
      create or replace function public.sync_profiles_subscription_from_saas()
      returns trigger
      language plpgsql
      security definer
      set search_path = public
      as $body$
      begin
        -- INSERT always syncs (a new trial row must give the
        -- profile its trial at once); UPDATE syncs only when a
        -- canonical value actually changed. One direction only:
        -- nothing writes back from profiles to saas_subscriptions.
        if tg_op = 'INSERT'
          or new.plan_status is distinct from old.plan_status
          or new.trial_ends_at is distinct from old.trial_ends_at then
          update public.profiles
             set subscription_status = new.plan_status,
                 trial_ends_at = new.trial_ends_at
           where id = new.user_id;
        end if;
        return new;
      end;
      $body$;
    $fn$;

    execute $trg$
      drop trigger if exists saas_subscriptions_sync_profiles on public.saas_subscriptions
    $trg$;
    execute $trg$
      create trigger saas_subscriptions_sync_profiles
        after insert or update on public.saas_subscriptions
        for each row execute function public.sync_profiles_subscription_from_saas()
    $trg$;

    execute $grt$
      grant execute on function public.sync_profiles_subscription_from_saas() to authenticated
    $grt$;
    execute $grt$
      grant execute on function public.sync_profiles_subscription_from_saas() to service_role
    $grt$;

    -- One-time backfill: align existing profiles rows to their
    -- saas row. Only rows that differ are touched; rows with no
    -- saas row are untouched (a missing saas row is the A1
    -- backfill problem, not this trigger's job).
    execute $bf$
      update public.profiles p
         set subscription_status = s.plan_status,
             trial_ends_at = s.trial_ends_at
        from public.saas_subscriptions s
       where s.user_id = p.id
         and (p.subscription_status is distinct from s.plan_status
           or p.trial_ends_at is distinct from s.trial_ends_at)
    $bf$;
  else
    raise notice 'Slice 145 A18: profiles.subscription_status / trial_ends_at not present — sync trigger NOT created. Re-run this migration after the A1 profiles baseline lands.';
  end if;
end $$;
