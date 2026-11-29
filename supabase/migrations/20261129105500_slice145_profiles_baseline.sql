-- Slice 145 (fix-first, audit Nov 29, 2026) — A1: profiles baseline.
--
-- The live public.profiles table had NO CREATE TABLE in any
-- committed migration (audit A1): handle_new_wholesaler_signup()
-- (20261115170000:86-102, re-created 20261119090300:112-124)
-- inserted only into saas_subscriptions, and the only profiles
-- creation was a client-side upsert in components/AuthPanel.tsx
-- (ensureProfile). Accounts created on any path that never mounts
-- AuthPanel therefore have a billing row but no profile row, and
-- lib/access.ts getProfileAccess returns null on the missing row,
-- which the homepage reads as "still loading" forever.
--
-- LIVE SOURCE (parent, read-only live-DB check Nov 29, 2026):
-- public.profiles has exactly the 22 columns below, in this
-- order, with these types, NOT NULLs, defaults and constraints.
-- This file reproduces that live shape verbatim as a committed
-- baseline. Do NOT "improve" it here: role has NO 'agent' or
-- 'scout' value (agent maps to referrer in the app); pof_status
-- allows ONLY 'none' / 'self_reported' (NO 'verified' — the
-- Slice 133 verified flow lives on buyer_pof_documents, and
-- writing 'verified' into profiles.pof_status is rejected by
-- this CHECK); there is NO unique constraint on email or on
-- public_slug (slug uniqueness is an app-side guard — see the
-- report; do not add a UNIQUE here without a founder decision).
-- Live row counts Nov 29: profiles 1, saas_subscriptions 1,
-- title_companies 7.
--
-- A18 ORDERING NOTE: this file is 20261129105500 — it applies
-- BEFORE 20261129110300 (Worker A, billing/trial sync). That
-- file's A18 sync trigger + backfill live inside a DO block
-- that checks information_schema for profiles.subscription_status
-- / trial_ends_at first and creates nothing when they are
-- absent. With this baseline applied first, the columns exist
-- and the DO block creates the trigger on its first run; do NOT
-- renumber this file later than 110300.
--
-- RLS / ANON: the public seller page does NOT read profiles as
-- anon. /sell/[slug] reads the storefront through
-- storefront_profiles (which has its own anon SELECT policy,
-- 20261115130000:84-88) and the seller-page company/headline/
-- about through the security-definer seller RPCs
-- (submit_seller_lead_v2 / complete_seller_lead read profiles
-- by public_slug inside SECURITY DEFINER functions, bypassing
-- RLS). There is therefore NO anon policy and NO anon grant on
-- profiles — email / phone / billing columns stay sealed from
-- anonymous visitors. Owner manages own row; operator reads all
-- (the operator cross-user read is real: lib/funding.ts
-- loadAllLenderBoxesForOperator reads profiles id/email for
-- lender ids, operator-gated in code). No DELETE policy: no
-- code deletes a profiles row.
--
-- GRANTs are in this file (the Nov 17 lesson). RLS remains the
-- gate. No pre-filled money, no fake data. NOT APPLIED. NOT LIVE.
--
-- Idempotent: CREATE TABLE IF NOT EXISTS, DROP POLICY IF EXISTS
-- before each CREATE POLICY, CREATE OR REPLACE for the signup
-- function, ON CONFLICT DO NOTHING on both inserts, NOT EXISTS
-- guard on the backfill.
--
-- Rollback (only if this migration itself must be undone):
--   drop policy if exists "operator reads all profiles" on public.profiles;
--   drop policy if exists "owner manages own profile" on public.profiles;
--   -- handle_new_wholesaler_signup() would need its pre-Slice-145
--   -- body restored from migration 20261119090300 (the profiles
--   -- insert removed); the trigger on_auth_user_created_subscription
--   -- is untouched by this file and keeps calling the function.
--   drop table if exists public.profiles;
--   -- WARNING: dropping the table destroys the live profiles
--   -- rows; do not run the drop outside a restore plan.

-- (a) Baseline table — exactly the 22 live columns, in live order.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  company text,
  phone text,
  trial_ends_at timestamptz not null default (now() + interval '90 days'),
  subscription_status text not null default 'trialing'
    constraint profiles_subscription_status_check
    check (subscription_status in ('trialing', 'active', 'past_due', 'canceled', 'expired')),
  stripe_customer_id text unique,
  created_at timestamptz not null default now(),
  role text not null default 'wholesaler'
    constraint profiles_role_check
    check (role in ('wholesaler', 'buyer', 'cash_buyer', 'seller', 'title', 'title_company', 'referrer', 'lender')),
  admin_suspended boolean not null default false,
  public_slug text,
  seller_page_enabled boolean not null default false,
  seller_page_headline text,
  seller_page_about text,
  pof_status text not null default 'none'
    constraint profiles_pof_status_check
    check (pof_status in ('none', 'self_reported')),
  pof_note text,
  referred_by uuid references public.profiles (id),
  my_states text[] not null default '{}',
  contact_name text,
  contact_phone text,
  contact_private boolean not null default true
);

alter table public.profiles enable row level security;

-- Owner manages their own row only (id = auth.uid()).
drop policy if exists "owner manages own profile" on public.profiles;
create policy "owner manages own profile"
  on public.profiles
  for all
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- The operator reads all profiles (Sealed Office: the operator
-- is the only other reader). No operator UPDATE policy: no
-- operator flow writes profiles from the browser — the A18 sync
-- trigger writes as SECURITY DEFINER and bypasses RLS.
drop policy if exists "operator reads all profiles" on public.profiles;
create policy "operator reads all profiles"
  on public.profiles
  for select
  to authenticated
  using (public.is_operator());

-- (b) GRANTs in-file. Authenticated + service_role only — no anon
-- grant: profiles is never exposed to anonymous visitors (see
-- header). RLS remains the gate.
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;

-- (c) Signup trigger function, re-created: the LIVE body VERBATIM
-- (pg_get_functiondef, Nov 29, 2026 — this confirms A1 exactly:
-- the live trigger inserts ONLY into saas_subscriptions) plus ONE
-- added profiles insert. The saas insert and the founder-exempt
-- expression (new.email = 'thefeetwashers@gmail.com') are
-- byte-identical to live; the founder-exempt logic is untouched.
-- subscription_status / trial_ends_at are NOT set here: the
-- column defaults ('trialing', now() + 90 days) do that job, and
-- the A18 sync trigger (20261129110300) is the only later writer
-- of those two columns. ON CONFLICT (id) DO NOTHING so a re-run
-- or double trigger never duplicates the row. The trigger itself
-- (on_auth_user_created_subscription on auth.users) already
-- exists and is NOT dropped or re-created — the function
-- signature is unchanged.
CREATE OR REPLACE FUNCTION public.handle_new_wholesaler_signup()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into public.saas_subscriptions (user_id, email, is_founder_exempt)
  values (new.id, new.email, new.email = 'thefeetwashers@gmail.com')
  on conflict (user_id) do nothing;
  -- Slice 145 (A1) addition: a new account also gets its profiles
  -- row here — the trigger is the only DB-side creation path, so
  -- without this insert a signup has a billing row but no profile
  -- row (audit A1).
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$function$;

grant execute on function public.handle_new_wholesaler_signup() to authenticated;
grant execute on function public.handle_new_wholesaler_signup() to service_role;

-- (d) Backfill: a profiles row for every auth.users id that has
-- a saas_subscriptions row but no profiles row — the exact A1
-- gap (one live account exists). Email from the saas row where
-- available, else auth.users.email. Idempotent: NOT EXISTS guard
-- plus ON CONFLICT (id) DO NOTHING. Only (id, email) are set;
-- every other column takes its default (role 'wholesaler',
-- subscription_status 'trialing', trial_ends_at now() + 90 days).
-- The A18 backfill in 20261129110300 then aligns
-- subscription_status / trial_ends_at to the saas row when it
-- applies after this file. Guarded on the saas table existing
-- so this file still applies cleanly out of order.
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'saas_subscriptions'
  ) then
    insert into public.profiles (id, email)
    select s.user_id, coalesce(nullif(s.email, ''), u.email)
      from public.saas_subscriptions s
      join auth.users u on u.id = s.user_id
     where not exists (select 1 from public.profiles p where p.id = s.user_id)
    on conflict (id) do nothing;
  else
    raise notice 'Slice 145 A1: saas_subscriptions not present — profiles backfill skipped.';
  end if;
end $$;
