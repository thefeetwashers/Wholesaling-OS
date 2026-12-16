-- Slice 150 — Deal Sources Desk: every legitimate way to find a
-- home or a deal, gathered on the Acquisition Desk (/acquire).
--
-- What this migration does — three small, additive changes, each
-- idempotent, none guarded by anything that can roll back its
-- own DDL:
--
--   1. public.acquisition_offers gains listing_url (text,
--      nullable, NO default): the link to the listing a
--      wholesaler found on a listing site (Zillow, Redfin,
--      Realtor.com, RentCast, anywhere) and saved BY HAND. The
--      platform never scrapes those sites and never imports a
--      listing — the wholesaler pastes the link themselves, and
--      the offer it lands on starts with every money field NULL,
--      exactly like every other acquisition offer.
--
--   2. The acquisition_offers source CHECK gains 'listing' as a
--      fifth source (foreclosure / pre_foreclosure / realtor /
--      manual / listing). The Slice 149 migration wrote the
--      CHECK inline on the column, so PostgreSQL named it
--      acquisition_offers_source_check; it is dropped IF EXISTS
--      and re-added under the same name with the extended list,
--      so this file re-runs cleanly. No existing value changes:
--      every live row already satisfies the wider list.
--
--   3. public.wholesaler_provider_settings gains
--      rentcast_api_key_encrypted (text, nullable, NO default):
--      the wholesaler's OWN RentCast API key, stored ONLY as
--      AES-256-GCM ciphertext written server-side by
--      /api/provider-secrets (Slice 143 pattern — the browser
--      never writes a secret). BYOK like every other provider
--      on this platform: never a shared key, never the
--      operator's key. A saved key alone is NOT "connected":
--      the connection is verified only when a real listings
--      search through /api/listings/search succeeds on it
--      (the Slice 134 BatchData precedent).
--
--   4. get_provider_key_status() is re-created with two outputs
--      APPENDED (has_rentcast_key, rentcast_key_mask), following
--      the Slice 143 extension exactly: the mask is computed
--      over the stored CIPHERTEXT (first 4 + '…' + last 4) — a
--      presence indicator only; the database never sees the
--      plaintext and never sees MSG_ENCRYPTION_KEY. PostgreSQL
--      refuses CREATE OR REPLACE when the return type changes
--      (42P13 — the Slice 143 fix), so the function is dropped
--      first and its GRANT re-issued in the same run. No view
--      depends on it; it is called only via RPC from the app,
--      which reads the row by column name.
--
-- No fake data is seeded. No listing, price, partner, or key is
-- invented anywhere in this slice.

-- 1. The listing link on an acquisition offer.
alter table public.acquisition_offers
  add column if not exists listing_url text;

-- 2. 'listing' becomes a valid acquisition offer source.
alter table public.acquisition_offers
  drop constraint if exists acquisition_offers_source_check;
alter table public.acquisition_offers
  add constraint acquisition_offers_source_check
  check (source in ('foreclosure', 'pre_foreclosure', 'realtor', 'manual', 'listing'));

-- 3. The wholesaler's own RentCast key (ciphertext only).
alter table public.wholesaler_provider_settings
  add column if not exists rentcast_api_key_encrypted text;

-- 4. get_provider_key_status(): same contract as Slices 134/143
-- — one row for the CALLER only, each key MASKED over the stored
-- ciphertext — with the RentCast presence outputs appended at
-- the end (existing columns keep their names and order).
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
  has_smsgate_webhook_key boolean,
  has_rentcast_key boolean,
  rentcast_key_mask text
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
    coalesce(nullif(trim(s.smsgate_webhook_signing_key_encrypted), '') is not null, false) as has_smsgate_webhook_key,
    coalesce(nullif(trim(s.rentcast_api_key_encrypted), '') is not null, false) as has_rentcast_key,
    case
      when nullif(trim(s.rentcast_api_key_encrypted), '') is not null
      then left(trim(s.rentcast_api_key_encrypted), 4) || '…' || right(trim(s.rentcast_api_key_encrypted), 4)
      else null
    end as rentcast_key_mask
  from (select 1) as dummy
  left join public.wholesaler_provider_settings s on s.user_id = auth.uid();
$$;

grant execute on function public.get_provider_key_status() to authenticated;

-- Rollback (only if this migration itself must be undone — run
-- by hand, never automatically):
--   alter table public.acquisition_offers drop column if exists listing_url;
--   alter table public.acquisition_offers drop constraint if exists acquisition_offers_source_check;
--   alter table public.acquisition_offers add constraint acquisition_offers_source_check
--     check (source in ('foreclosure', 'pre_foreclosure', 'realtor', 'manual'));
--   alter table public.wholesaler_provider_settings drop column if exists rentcast_api_key_encrypted;
--   (get_provider_key_status() would then need its Slice 143
--    definition restored from 20261129090000.)
