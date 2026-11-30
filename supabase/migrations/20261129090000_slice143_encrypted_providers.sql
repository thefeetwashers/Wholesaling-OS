-- Slice 143 — BYOK messaging, part A (Worker A: migration + encryption):
-- SMSGate + WhatsApp provider columns, and encryption of EVERY
-- provider secret on the unified store.
--
-- WHAT THIS SLICE ADDS (new columns on
-- public.wholesaler_provider_settings — the unified per-wholesaler
-- provider store from Slice 137, extended by Slice 134):
--   SMSGate (SMS, via the wholesaler's own Android phone):
--     smsgate_username           TEXT (plain identifier — see below)
--     smsgate_password_encrypted TEXT (ENCRYPTED — see below)
--     smsgate_device_id          TEXT (plain, OPTIONAL pin — see below)
--   WhatsApp (Meta WhatsApp Business Cloud API):
--     whatsapp_phone_number_id         TEXT (plain identifier)
--     whatsapp_access_token_encrypted  TEXT (ENCRYPTED — see below)
--     whatsapp_from_number             TEXT (plain display number)
--     whatsapp_enabled                 BOOLEAN NOT NULL DEFAULT false
--   Plus one ENCRYPTED companion column (*_encrypted) for EVERY
--   secret already on the store (section 2), and the plain-text
--   secret columns are DROPPED — but only behind the fail-closed
--   guard in section 5, which proves them empty at apply time.
--
-- WHAT IS ENCRYPTED AFTER THIS SLICE (AES-256-GCM, lib/msg-crypto.ts):
--   batchdata_api_key_encrypted, resend_api_key_encrypted,
--   sendgrid_api_key_encrypted, ses_secret_access_key_encrypted,
--   twilio_auth_token_encrypted, telnyx_api_key_encrypted,
--   textbee_api_key_encrypted, httpsms_api_key_encrypted,
--   gemini_api_key_encrypted, groq_api_key_encrypted,
--   smsgate_password_encrypted, whatsapp_access_token_encrypted.
--   Twelve encrypted secret columns. Ciphertext format (stable —
--   Worker B copies it verbatim into the Edge Functions, which
--   cannot import from lib/): base64 of
--   iv (12 random bytes) || ciphertext || auth tag (16 bytes),
--   AES-256-GCM, key = SHA-256 of the MSG_ENCRYPTION_KEY env var
--   string. See lib/msg-crypto.ts for the exact helpers.
--
-- WHAT IS *NOT* ENCRYPTED (identifiers and display values — these
-- are not secrets, and encrypting them would break lookups and
-- masking without adding security):
--   smsgate_username (Basic Auth login name, like a username),
--   smsgate_device_id (optional device pin),
--   whatsapp_phone_number_id (Meta's ID for the business number),
--   whatsapp_from_number (display number shown to staff),
--   ses_access_key_id (AWS access-key ID — the public half of the
--   pair; only the secret is encrypted),
--   twilio_account_sid (Twilio SID — the public account half;
--   only the auth token is encrypted),
--   ses_region, all *_from_email / *_from_number columns,
--   textbee_device_id, httpsms_device_id, telnyx_public_key
--   (a PUBLIC key — exposed as plain text, never masked).
--
-- MSG_ENCRYPTION_KEY ARRANGEMENT: the key itself is NEVER
-- generated, committed, or pasted in this repo. It is a
-- founder-set Vercel env var (MSG_ENCRYPTION_KEY) for the Next.js
-- /api routes, and a Supabase secret of the same name for the
-- Edge Functions. lib/msg-crypto.ts reads it from Deno.env
-- (Edge) or process.env (Node) — whichever exists — and FAILS
-- CLOSED when it is absent or empty: no provider secret can be
-- saved or read without it, there is no fallback to plain
-- storage, and neither the key nor any secret is ever logged.
-- Rotating the key invalidates every stored ciphertext (there is
-- no re-encryption migration in this slice — a rotation is a
-- founder decision that must re-enter every key).
--
-- ZERO-KEYS EVIDENCE (why the plain columns may be dropped):
-- the live table holds ZERO provider keys today. Verified
-- repeatedly, most recently Nov 21, 2026 — zero keys; the
-- founder is the only user and has entered none since. The
-- plain-text secret columns are therefore dropped ONLY because
-- the fail-closed guard in section 5 proves them empty at
-- apply time: the guard RAISES an exception (aborting the whole
-- migration, dropping nothing) if ANY row holds a non-empty
-- value in ANY plain-text secret column. The zero-keys fact is
-- the recorded live state as of Nov 21, 2026; the guard is the
-- proof mechanism at apply time. If a key has been entered
-- between that check and this migration, the migration FAILS
-- LOUDLY instead of destroying it — the operator then re-enters
-- the key through the encrypted path and re-runs.
--
-- SMSGATE DEVICE ID — VERIFIED FROM THE OFFICIAL DOCS
-- (checked Nov 29, 2026, https://sms-gate.app/): the official
-- quick-start sends with Basic Auth (username + password from
-- the app's Home screen) to
-- POST https://api.sms-gate.app/3rdparty/v1/messages with body
-- { textMessage: { text }, phoneNumbers: [...] }. NO device
-- identifier is required to send. The API's Sending Messages
-- reference documents an OPTIONAL per-message `deviceId` request
-- field (pins which linked Android device sends, when several
-- are linked) plus an optional `deviceActiveWithin` query
-- parameter. So a device column IS warranted — as an OPTIONAL
-- plain-TEXT pin, following the TextBee textbee_device_id
-- precedent exactly: smsgate_device_id TEXT, nullable, never
-- required for "fully keyed". Worker B: include it in the send
-- body only when set.
--
-- WHATSAPP CHOICE: WhatsApp is a SEPARATE channel, not an SMS
-- provider, so 'whatsapp' is NOT added to the sms_provider
-- CHECK. Instead whatsapp_enabled BOOLEAN NOT NULL DEFAULT false
-- gates the channel (off until the wholesaler connects it and
-- turns it on), and there is no whatsapp_provider preference
-- column — there is exactly one WhatsApp provider (Meta
-- WhatsApp Business Cloud API). Worker B sends via that API
-- using whatsapp_phone_number_id as the path ID and the
-- decrypted whatsapp_access_token_encrypted as the Bearer token;
-- whatsapp_from_number is the display number. Opt-out is
-- channel-separate: cash_buyers.whatsapp_opt_out (section 4) is
-- never conflated with sms_opt_out, and
-- wholesaler_buy_boxes.whatsapp_opt_in mirrors sms_opt_in.
--
-- EXTENSION BEYOND THE SLICE 134 LIST (documented, not silent):
-- the task lists the eight Slice 134 secrets. This migration
-- ALSO encrypts the two Slice 137 AI secrets (gemini_api_key,
-- groq_api_key) and updates get_ai_key_status() to read the
-- encrypted columns — because "every existing secret column"
-- includes them, and leaving two plain-text secrets on the same
-- table while claiming the store is encrypted would be false.
-- The ai-wholesale-copilot Edge Function reads gemini_api_key /
-- groq_api_key today; after this migration it must read the
-- *_encrypted columns and decrypt server-side, exactly like
-- send-buyer-blast must for the eight Slice 134 secrets
-- (Worker B / coordinator scope — no reader is updated here).
--
-- No new tables. No seed data. No anon access (no anon policy,
-- no anon grant). No new RLS policies: the new columns ride on
-- the existing owner-only policies on
-- wholesaler_provider_settings, and the new booleans ride on
-- the existing policies on cash_buyers / wholesaler_buy_boxes.
-- No GRANTs are needed for new columns (columns ride on the
-- existing table grants); the two RPCs keep their GRANT EXECUTE
-- to authenticated, re-issued below after replacement.
-- Idempotent: IF NOT EXISTS / IF EXISTS / pg_constraint and
-- information_schema guards throughout — a re-run after a
-- partial apply is a no-op for the parts already applied
-- (the guard in section 5 skips plain columns that no longer
-- exist, so it never errors on a missing column).

-- 1. SMSGate + WhatsApp columns on the unified store. All plain
-- TEXT, nullable, no defaults — except whatsapp_enabled, which
-- is BOOLEAN NOT NULL DEFAULT false (off until connected).
alter table public.wholesaler_provider_settings
  add column if not exists smsgate_username text,
  add column if not exists smsgate_password_encrypted text,
  add column if not exists smsgate_device_id text,
  add column if not exists whatsapp_phone_number_id text,
  add column if not exists whatsapp_access_token_encrypted text,
  add column if not exists whatsapp_from_number text,
  add column if not exists whatsapp_enabled boolean not null default false;

-- 1b. Webhook verification secrets (Slice 143, coordinator
-- integration — added after the workers reported, so inbound
-- verification has somewhere to read from). The per-wholesaler
-- secrets sms-inbound needs to verify inbound webhooks: Meta's
-- app secret + verify token for WhatsApp (POSTs signed with
-- X-Hub-Signature-256, HMAC-SHA256 over the raw body keyed on
-- the app secret; GET hub.mode/hub.verify_token/hub.challenge
-- handshake answers the challenge only when the token matches)
-- and the SMSGate webhook signing key (HMAC-SHA256 over the raw
-- body + X-Timestamp). ENCRYPTED like every other secret; the
-- RPC below reports presence only. Until a wholesaler saves
-- them, sms-inbound REJECTS WhatsApp webhooks outright (fail
-- closed) and accepts SMSGate delivery only on a known
-- owner+number match, logged as NOT signature-verified.
alter table public.wholesaler_provider_settings
  add column if not exists whatsapp_app_secret_encrypted text,
  add column if not exists whatsapp_verify_token_encrypted text,
  add column if not exists smsgate_webhook_signing_key_encrypted text;

-- 2. Encrypted companion columns for EVERY existing secret on
-- the store. Ten columns: the eight Slice 134 secrets plus the
-- two Slice 137 AI secrets (see header — extension documented).
-- All TEXT, nullable, no defaults. The ciphertext stored here
-- is base64(iv || ciphertext || tag) per lib/msg-crypto.ts.
-- Nothing is copied into these columns by this migration: the
-- live table holds zero keys (header), so there is nothing to
-- migrate, and a migration must never invent a key.
alter table public.wholesaler_provider_settings
  add column if not exists batchdata_api_key_encrypted text,
  add column if not exists resend_api_key_encrypted text,
  add column if not exists sendgrid_api_key_encrypted text,
  add column if not exists ses_secret_access_key_encrypted text,
  add column if not exists twilio_auth_token_encrypted text,
  add column if not exists telnyx_api_key_encrypted text,
  add column if not exists textbee_api_key_encrypted text,
  add column if not exists httpsms_api_key_encrypted text,
  add column if not exists gemini_api_key_encrypted text,
  add column if not exists groq_api_key_encrypted text;

-- 3. Extend the sms_provider CHECK to include 'smsgate'.
-- Slice 134 created this CHECK inline, so Postgres auto-named
-- it wholesaler_provider_settings_sms_provider_check; the DO
-- block below drops ANY check constraint mentioning
-- sms_provider (whatever its name) and re-adds it under that
-- one canonical name with the five values. Guarded on the
-- column existing, so a database without Slice 134 applied
-- does not fail here. 'whatsapp' is deliberately NOT in this
-- list — WhatsApp is a separate channel (see header).
do $$
declare
  r record;
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'wholesaler_provider_settings'
      and column_name = 'sms_provider'
  ) then
    for r in
      select conname
      from pg_constraint
      where conrelid = 'public.wholesaler_provider_settings'::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) like '%sms_provider%'
    loop
      execute 'alter table public.wholesaler_provider_settings drop constraint ' || quote_ident(r.conname);
    end loop;

    if not exists (
      select 1 from pg_constraint
      where conrelid = 'public.wholesaler_provider_settings'::regclass
        and conname = 'wholesaler_provider_settings_sms_provider_check'
    ) then
      alter table public.wholesaler_provider_settings
        add constraint wholesaler_provider_settings_sms_provider_check
        check (sms_provider in ('twilio', 'telnyx', 'textbee', 'httpsms', 'smsgate'));
    end if;
  end if;
end $$;

-- 4. WhatsApp opt-out / opt-in — channel-separate from SMS.
-- cash_buyers.whatsapp_opt_out is never conflated with
-- sms_opt_out; wholesaler_buy_boxes.whatsapp_opt_in mirrors
-- the existing sms_opt_in (false by default).
alter table public.cash_buyers
  add column if not exists whatsapp_opt_out boolean not null default false;

alter table public.wholesaler_buy_boxes
  add column if not exists whatsapp_opt_in boolean not null default false;

-- 4b. Channel on the message log (Slice 143, coordinator
-- integration — added after the workers reported, so the inbox
-- can show SMS vs WhatsApp per message). The dispatchers and
-- sms-inbound already write `channel` with a fallback retry
-- when the column is missing; after this migration it is always
-- present. Values: 'sms' | 'whatsapp' | 'email'.
alter table public.sms_messages
  add column if not exists channel text;

-- 5. FAIL-CLOSED GUARD — the proof mechanism for the drop in
-- section 6. For each plain-text secret column that STILL
-- EXISTS, count rows holding a non-empty value (a value that
-- is not null and not blank after trimming). If ANY such row
-- exists, RAISE an exception: the whole migration aborts and
-- NOTHING is dropped, so a real key can never be destroyed by
-- this migration. Columns already dropped by an earlier
-- (partial) run are skipped, so a re-run never errors on a
-- missing column. Expected result on the live database: zero
-- rows (zero keys, verified Nov 21, 2026 — see header).
do $$
declare
  v_col text;
  v_count integer := 0;
  v_bad text := '';
begin
  for v_col in
    select column_name
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'wholesaler_provider_settings'
      and column_name in (
        'batchdata_api_key', 'resend_api_key', 'sendgrid_api_key',
        'ses_secret_access_key', 'twilio_auth_token', 'telnyx_api_key',
        'textbee_api_key', 'httpsms_api_key',
        'gemini_api_key', 'groq_api_key'
      )
  loop
    execute format(
      'select count(*) from public.wholesaler_provider_settings where trim(%I) <> %L',
      v_col, ''
    ) into v_count;
    if v_count > 0 then
      v_bad := v_bad || format('%s (%s row(s)); ', v_col, v_count);
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'Slice 143 refuses to drop plain-text provider secret columns: non-empty values remain in: %. Re-enter each key through the encrypted path (lib/msg-crypto.ts) and re-run this migration. Nothing was dropped.', v_bad;
  end if;
end $$;

-- 6. DROP the plain-text secret columns. Safe ONLY because the
-- guard in section 5 just proved every one of them empty at
-- apply time. After this, readers must use the *_encrypted
-- columns only — any code still selecting a plain secret
-- column fails loudly instead of silently reading nothing.
alter table public.wholesaler_provider_settings
  drop column if exists batchdata_api_key,
  drop column if exists resend_api_key,
  drop column if exists sendgrid_api_key,
  drop column if exists ses_secret_access_key,
  drop column if exists twilio_auth_token,
  drop column if exists telnyx_api_key,
  drop column if exists textbee_api_key,
  drop column if exists httpsms_api_key,
  drop column if exists gemini_api_key,
  drop column if exists groq_api_key;

-- 7. get_provider_key_status(): same contract as Slice 134 —
-- one row for the CALLER only, each key MASKED (first 4 chars
-- + '…' + last 4 chars, or null when no key) — now reading the
-- ENCRYPTED columns. The mask is computed over the stored
-- CIPHERTEXT: a presence indicator only, NEVER a decrypted
-- value (the database never sees the plaintext and never sees
-- MSG_ENCRYPTION_KEY). The has_*_keys flags still require the
-- key AND its sender identity, exactly as before. New outputs
-- appended at the end (existing columns keep their names and
-- order): SMSGate (password + username = fully keyed; the
-- device ID is an optional pin, never required) and WhatsApp
-- (token + phone_number_id = fully keyed; whatsapp_enabled is
-- reported separately and is NOT part of "fully keyed" — Worker
-- B decides whether the toggle gates sending).
-- FIX 2026-11-29: PostgreSQL refuses CREATE OR REPLACE when the
-- return type changes (42P13) — the new SMSGate/WhatsApp OUT
-- columns below change the row type, so the old function must be
-- dropped first. No view depends on it (called only via RPC from
-- the app); the re-created function below restores it in the same
-- run, and its GRANT is re-issued after.
drop function if exists public.get_provider_key_status();
create or replace function public.get_provider_key_status()
returns table (
  email_provider text,
  sms_provider text,
  has_batchdata_key boolean,
  batchdata_key_mask text,
  has_resend_key boolean,
  resend_key_mask text,
  resend_from_email text,
  has_resend_keys boolean,
  has_sendgrid_key boolean,
  sendgrid_key_mask text,
  sendgrid_from_email text,
  has_sendgrid_keys boolean,
  has_ses_keys boolean,
  ses_region text,
  ses_from_email text,
  has_twilio_keys boolean,
  twilio_from_number text,
  has_telnyx_key boolean,
  telnyx_key_mask text,
  telnyx_from_number text,
  telnyx_public_key text,
  has_telnyx_keys boolean,
  has_textbee_key boolean,
  textbee_key_mask text,
  textbee_device_id text,
  has_httpsms_key boolean,
  httpsms_key_mask text,
  httpsms_from_number text,
  httpsms_device_id text,
  has_httpsms_keys boolean,
  has_smsgate_key boolean,
  smsgate_password_mask text,
  smsgate_username text,
  smsgate_device_id text,
  has_smsgate_keys boolean,
  whatsapp_enabled boolean,
  has_whatsapp_key boolean,
  whatsapp_access_token_mask text,
  whatsapp_phone_number_id text,
  whatsapp_from_number text,
  has_whatsapp_keys boolean,
  has_whatsapp_app_secret boolean,
  has_whatsapp_verify_token boolean,
  has_smsgate_webhook_key boolean
)
language sql
security definer
set search_path = public
as $$
  select
    s.email_provider as email_provider,
    s.sms_provider as sms_provider,
    coalesce(nullif(trim(s.batchdata_api_key_encrypted), '') is not null, false) as has_batchdata_key,
    case
      when nullif(trim(s.batchdata_api_key_encrypted), '') is not null
      then left(trim(s.batchdata_api_key_encrypted), 4) || '…' || right(trim(s.batchdata_api_key_encrypted), 4)
      else null
    end as batchdata_key_mask,
    coalesce(nullif(trim(s.resend_api_key_encrypted), '') is not null, false) as has_resend_key,
    case
      when nullif(trim(s.resend_api_key_encrypted), '') is not null
      then left(trim(s.resend_api_key_encrypted), 4) || '…' || right(trim(s.resend_api_key_encrypted), 4)
      else null
    end as resend_key_mask,
    s.resend_from_email as resend_from_email,
    coalesce(nullif(trim(s.resend_api_key_encrypted), '') is not null and nullif(trim(s.resend_from_email), '') is not null, false) as has_resend_keys,
    coalesce(nullif(trim(s.sendgrid_api_key_encrypted), '') is not null, false) as has_sendgrid_key,
    case
      when nullif(trim(s.sendgrid_api_key_encrypted), '') is not null
      then left(trim(s.sendgrid_api_key_encrypted), 4) || '…' || right(trim(s.sendgrid_api_key_encrypted), 4)
      else null
    end as sendgrid_key_mask,
    s.sendgrid_from_email as sendgrid_from_email,
    coalesce(nullif(trim(s.sendgrid_api_key_encrypted), '') is not null and nullif(trim(s.sendgrid_from_email), '') is not null, false) as has_sendgrid_keys,
    coalesce(nullif(trim(s.ses_access_key_id), '') is not null and nullif(trim(s.ses_secret_access_key_encrypted), '') is not null and nullif(trim(s.ses_region), '') is not null and nullif(trim(s.ses_from_email), '') is not null, false) as has_ses_keys,
    s.ses_region as ses_region,
    s.ses_from_email as ses_from_email,
    coalesce(nullif(trim(s.twilio_account_sid), '') is not null and nullif(trim(s.twilio_auth_token_encrypted), '') is not null and nullif(trim(s.twilio_from_number), '') is not null, false) as has_twilio_keys,
    s.twilio_from_number as twilio_from_number,
    coalesce(nullif(trim(s.telnyx_api_key_encrypted), '') is not null, false) as has_telnyx_key,
    case
      when nullif(trim(s.telnyx_api_key_encrypted), '') is not null
      then left(trim(s.telnyx_api_key_encrypted), 4) || '…' || right(trim(s.telnyx_api_key_encrypted), 4)
      else null
    end as telnyx_key_mask,
    s.telnyx_from_number as telnyx_from_number,
    s.telnyx_public_key as telnyx_public_key,
    coalesce(nullif(trim(s.telnyx_api_key_encrypted), '') is not null and nullif(trim(s.telnyx_from_number), '') is not null, false) as has_telnyx_keys,
    coalesce(nullif(trim(s.textbee_api_key_encrypted), '') is not null, false) as has_textbee_key,
    case
      when nullif(trim(s.textbee_api_key_encrypted), '') is not null
      then left(trim(s.textbee_api_key_encrypted), 4) || '…' || right(trim(s.textbee_api_key_encrypted), 4)
      else null
    end as textbee_key_mask,
    s.textbee_device_id as textbee_device_id,
    coalesce(nullif(trim(s.httpsms_api_key_encrypted), '') is not null, false) as has_httpsms_key,
    case
      when nullif(trim(s.httpsms_api_key_encrypted), '') is not null
      then left(trim(s.httpsms_api_key_encrypted), 4) || '…' || right(trim(s.httpsms_api_key_encrypted), 4)
      else null
    end as httpsms_key_mask,
    s.httpsms_from_number as httpsms_from_number,
    s.httpsms_device_id as httpsms_device_id,
    coalesce(nullif(trim(s.httpsms_api_key_encrypted), '') is not null and nullif(trim(s.httpsms_from_number), '') is not null, false) as has_httpsms_keys,
    coalesce(nullif(trim(s.smsgate_password_encrypted), '') is not null, false) as has_smsgate_key,
    case
      when nullif(trim(s.smsgate_password_encrypted), '') is not null
      then left(trim(s.smsgate_password_encrypted), 4) || '…' || right(trim(s.smsgate_password_encrypted), 4)
      else null
    end as smsgate_password_mask,
    s.smsgate_username as smsgate_username,
    s.smsgate_device_id as smsgate_device_id,
    coalesce(nullif(trim(s.smsgate_password_encrypted), '') is not null and nullif(trim(s.smsgate_username), '') is not null, false) as has_smsgate_keys,
    coalesce(s.whatsapp_enabled, false) as whatsapp_enabled,
    coalesce(nullif(trim(s.whatsapp_access_token_encrypted), '') is not null, false) as has_whatsapp_key,
    case
      when nullif(trim(s.whatsapp_access_token_encrypted), '') is not null
      then left(trim(s.whatsapp_access_token_encrypted), 4) || '…' || right(trim(s.whatsapp_access_token_encrypted), 4)
      else null
    end as whatsapp_access_token_mask,
    s.whatsapp_phone_number_id as whatsapp_phone_number_id,
    s.whatsapp_from_number as whatsapp_from_number,
    coalesce(nullif(trim(s.whatsapp_access_token_encrypted), '') is not null and nullif(trim(s.whatsapp_phone_number_id), '') is not null, false) as has_whatsapp_keys,
    coalesce(nullif(trim(s.whatsapp_app_secret_encrypted), '') is not null, false) as has_whatsapp_app_secret,
    coalesce(nullif(trim(s.whatsapp_verify_token_encrypted), '') is not null, false) as has_whatsapp_verify_token,
    coalesce(nullif(trim(s.smsgate_webhook_signing_key_encrypted), '') is not null, false) as has_smsgate_webhook_key
  from (select 1) as dummy
  left join public.wholesaler_provider_settings s on s.user_id = auth.uid();
$$;

grant execute on function public.get_provider_key_status() to authenticated;

-- 8. get_ai_key_status(): same contract as Slice 137 — one row
-- for the CALLER only, each key MASKED — now reading the
-- ENCRYPTED columns. The mask is over the stored CIPHERTEXT
-- (a presence indicator only, NEVER a decrypted value).
create or replace function public.get_ai_key_status()
returns table (
  ai_provider text,
  has_gemini_key boolean,
  has_groq_key boolean,
  gemini_key_mask text,
  groq_key_mask text
)
language sql
security definer
set search_path = public
as $$
  select
    coalesce(s.ai_provider, 'gemini') as ai_provider,
    coalesce(nullif(trim(s.gemini_api_key_encrypted), '') is not null, false) as has_gemini_key,
    coalesce(nullif(trim(s.groq_api_key_encrypted), '') is not null, false) as has_groq_key,
    case
      when nullif(trim(s.gemini_api_key_encrypted), '') is not null
      then left(trim(s.gemini_api_key_encrypted), 4) || '…' || right(trim(s.gemini_api_key_encrypted), 4)
      else null
    end as gemini_key_mask,
    case
      when nullif(trim(s.groq_api_key_encrypted), '') is not null
      then left(trim(s.groq_api_key_encrypted), 4) || '…' || right(trim(s.groq_api_key_encrypted), 4)
      else null
    end as groq_key_mask
  from (select 1) as dummy
  left join public.wholesaler_provider_settings s on s.user_id = auth.uid();
$$;

grant execute on function public.get_ai_key_status() to authenticated;

-- Rollback (only if this migration itself must be undone).
-- NOTE: the plain-text secret columns dropped in section 6 were
-- PROVEN EMPTY by the guard in section 5, so there is no secret
-- data to restore — the rollback re-creates them empty. The
-- encrypted columns dropped here hold ciphertext that cannot be
-- decrypted without MSG_ENCRYPTION_KEY; dropping them destroys
-- those stored secrets (re-enter them afterwards if needed).
--   -- Restore the plain-text secret columns (empty):
--   alter table public.wholesaler_provider_settings
--     add column if not exists batchdata_api_key text,
--     add column if not exists resend_api_key text,
--     add column if not exists sendgrid_api_key text,
--     add column if not exists ses_secret_access_key text,
--     add column if not exists twilio_auth_token text,
--     add column if not exists telnyx_api_key text,
--     add column if not exists textbee_api_key text,
--     add column if not exists httpsms_api_key text,
--     add column if not exists gemini_api_key text,
--     add column if not exists groq_api_key text;
--   -- Restore the pre-Slice-143 RPC bodies from their source
--   -- migrations (plain-column versions):
--   --   get_provider_key_status(): supabase/migrations/20261119140000_slice134_provider_store.sql
--   --   get_ai_key_status():      supabase/migrations/20261117160000_slice137_provider_settings.sql
--   -- Restore the sms_provider CHECK without 'smsgate':
--   --   alter table public.wholesaler_provider_settings drop constraint if exists wholesaler_provider_settings_sms_provider_check;
--   --   alter table public.wholesaler_provider_settings add constraint wholesaler_provider_settings_sms_provider_check check (sms_provider in ('twilio', 'telnyx', 'textbee', 'httpsms'));
--   -- Drop the Slice 143 columns:
--   alter table public.wholesaler_provider_settings
--     drop column if exists batchdata_api_key_encrypted,
--     drop column if exists resend_api_key_encrypted,
--     drop column if exists sendgrid_api_key_encrypted,
--     drop column if exists ses_secret_access_key_encrypted,
--     drop column if exists twilio_auth_token_encrypted,
--     drop column if exists telnyx_api_key_encrypted,
--     drop column if exists textbee_api_key_encrypted,
--     drop column if exists httpsms_api_key_encrypted,
--     drop column if exists gemini_api_key_encrypted,
--     drop column if exists groq_api_key_encrypted,
--     drop column if exists smsgate_username,
--     drop column if exists smsgate_password_encrypted,
--     drop column if exists smsgate_device_id,
--     drop column if exists whatsapp_phone_number_id,
--     drop column if exists whatsapp_access_token_encrypted,
--     drop column if exists whatsapp_from_number,
--     drop column if exists whatsapp_enabled,
--     drop column if exists whatsapp_app_secret_encrypted,
--     drop column if exists whatsapp_verify_token_encrypted,
--     drop column if exists smsgate_webhook_signing_key_encrypted;
--   alter table public.cash_buyers drop column if exists whatsapp_opt_out;
--   alter table public.wholesaler_buy_boxes drop column if exists whatsapp_opt_in;
--   alter table public.sms_messages drop column if exists channel;
