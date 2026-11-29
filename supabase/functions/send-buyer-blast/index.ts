// Slice 134 — send-buyer-blast Edge Function.
//
// FILE ONLY, NOT DEPLOYED, NOT LIVE. Deploying is an OWNER step,
// never done by this file:
//   supabase functions deploy send-buyer-blast
// (deployed with the default JWT verification — verify_jwt is ON.
// Do NOT deploy with --no-verify-jwt: this function sends on a
// wholesaler's own paid provider accounts and must only ever run
// for a signed-in caller.)
// Until then this file is written, NOT deployed, and NOT live.
// Do not claim otherwise, and never report a send that did not
// happen.
//
// HUMAN-CLICK ONLY. This function is invoked ONLY when a
// wholesaler explicitly taps Send on a deal blast in the app.
// It is NEVER triggered by a deal insert — there is no database
// trigger, no insert hook, and no scheduled job that calls it.
// A deal being created, published, or edited sends nothing.
//
// BYOK ONLY — NO SHARED KEY. Each wholesaler brings their OWN
// SMS / email provider accounts, stored in their OWN row of
// public.wholesaler_provider_settings (Slice 134 migration
// 20261119140000 adds the SMS / email columns to the store Slice
// 137 created). The function reads the CALLER's own keys
// server-side with the service-role client and NEVER reads a
// global provider secret — no such secret exists, and no fallback
// to one is wired anywhere. No key is ever taken from a request
// param, never logged, and never returned to the caller. Keys in
// that store are AES-256-GCM ENCRYPTED (Slice 143 — the secret
// columns are *_encrypted, decrypted server-side with
// MSG_ENCRYPTION_KEY; see the decrypt block below). Non-secret
// identifiers (account SIDs, from numbers, device IDs, phone
// number IDs) stay plain text. No secret is ever logged.
// There is no user_channel_integrations table and this function
// never references one.
//
// AUTH (non-negotiable): verify_jwt is ON — Supabase verifies the
// caller's JWT on every invoke, so unauthenticated callers never
// reach this code. The code additionally resolves the caller with
// supabase.auth.getUser(token) and never trusts a user_id from
// the request body (the body carries { channel, to / to_number /
// to_numbers, subject?, body, dealId? } or { test: true,
// test_phone?, test_email? } — there is no user_id field to
// trust). Only the caller's OWN keys and OWN buyers are ever
// touched.
//
// PROVIDER CHOICE: the caller picks their SMS provider in My
// Providers — sms_provider ('twilio' | 'telnyx' | 'textbee' |
// 'httpsms' | 'smsgate') and email_provider ('resend' |
// 'sendgrid' | 'ses'), stored on their own settings row (Slice
// 134 migration 20261119140000; 'smsgate' joins the CHECK with
// the Slice 143 migration). WhatsApp is a SEPARATE channel,
// not an sms_provider value: it is gated by the
// whatsapp_enabled toggle on the same row (off until the
// wholesaler connects it and turns it on) and has no
// preference column — there is exactly one WhatsApp provider
// (Meta WhatsApp Business Cloud API). A send may also name
// its provider per-send in the body (`provider`) — that name
// only ever selects among the CALLER's own fully-keyed
// providers, and a named-but-unkeyed provider answers
// NOT_CONFIGURED, never a silent switch. When a preference is
// set, THAT provider is used: if it is not fully keyed the
// function answers NOT_CONFIGURED and sends NOTHING — it never
// silently sends through a different provider than the one the
// wholesaler picked. When no preference is set, the first
// FULLY KEYED provider for the channel is used, in this fixed
// order — SMS: Twilio, Telnyx, TextBee, httpSMS, SMSGate;
// Email: Resend, SendGrid, SES. "Fully keyed" means the key
// column(s) AND the sender column(s) for that provider are all
// present in the caller's own settings row. A provider with a
// key but no sender is skipped, never sent with a guessed
// sender. WhatsApp is "fully keyed" when its phone number ID
// + access token are present AND whatsapp_enabled is true.
//
// SENDER COLUMNS (verified against migration 20261119140000,
// plus the Slice 143 migration for the new providers — the
// *_encrypted secret columns below do not exist until it is
// applied; a missing column disables ONLY that provider):
//   Twilio: twilio_account_sid, twilio_auth_token_encrypted,
//     twilio_from_number — ALL EXIST (token moved to the
//     encrypted column in Slice 143). Twilio can send.
//   TextBee: textbee_api_key_encrypted, textbee_device_id —
//     BOTH EXIST (key encrypted in Slice 143). TextBee can send.
//   SES: ses_access_key_id, ses_secret_access_key_encrypted,
//     ses_region, ses_from_email — ALL EXIST (secret encrypted
//     in Slice 143). SES can send.
//   Telnyx: telnyx_api_key_encrypted, telnyx_from_number —
//     BOTH EXIST (key encrypted in Slice 143). Telnyx can send
//     once both are saved in My Providers.
//   httpSMS: httpsms_api_key_encrypted, httpsms_from_number —
//     BOTH EXIST (key encrypted in Slice 143). httpSMS can send
//     once both are saved in My Providers.
//   Resend: resend_api_key_encrypted, resend_from_email — BOTH
//     EXIST (key encrypted in Slice 143). Resend can send once
//     both are saved in My Providers.
//   SendGrid: sendgrid_api_key_encrypted, sendgrid_from_email —
//     BOTH EXIST (key encrypted in Slice 143). SendGrid can send
//     once both are saved.
//   SMSGate: smsgate_username, smsgate_password_encrypted,
//     smsgate_device_id — ALL land with the Slice 143
//     migration. SMSGate is fully keyed on username + password
//     (device ID is optional — it pins which phone sends).
//     There is NO smsgate_from_number column: the phone's own
//     number is not stored, so SMSGate log rows carry a null
//     from_number and SMSGate inbound resolves by device ID
//     only (see sms-inbound).
//   WhatsApp: whatsapp_phone_number_id,
//     whatsapp_access_token_encrypted, whatsapp_from_number,
//     whatsapp_enabled — ALL land with the Slice 143 migration.
//     WhatsApp is fully keyed on phone number ID + token, and
//     sends only while whatsapp_enabled is true; free-form text
//     only inside the 24-hour customer-service window (see the
//     template rule below).
// Each provider group is selected in its own guarded query, so
// a missing column disables ONLY that provider.
//
// ENDPOINTS (exact — no other provider URL is called):
//   Resend   POST https://api.resend.com/emails
//   SendGrid POST https://api.sendgrid.com/v3/mail/send
//   Twilio   POST https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json
//   Telnyx   POST https://api.telnyx.com/v2/messages
//   TextBee  POST https://api.textbee.dev/api/v1/gateway/send-sms
//            (header x-api-key, body { recipients: [...], message })
//   httpSMS  POST https://api.httpsms.com/v1/messages/send
//            (header x-api-key, body { content, from, to })
//   SES sends via the AWS SES SendEmail API
//     (POST https://email.{region}.amazonaws.com/, SigV4-signed
//     with the caller's ses_access_key_id / secret). The IAM
//     scope for that SES user is ses:SendEmail +
//     ses:SendRawEmail on the verified identity — NOT
//     AmazonSESFullAccess (that policy can send from any identity
//     and is never used here).
//   SMSGate  POST https://api.sms-gate.app/3rdparty/v1/messages
//            (Basic Auth username:password, body
//            { textMessage: { text }, phoneNumbers: [...] })
//            Source: https://docs.sms-gate.app/features/sending-messages/
//   WhatsApp POST https://graph.facebook.com/v21.0/
//            {phone_number_id}/messages (Bearer system-user
//            token, body { messaging_product: "whatsapp", to,
//            type: "template", template: { name, language } }
//            or type "text" inside the 24-hour window)
//            Source: developers.facebook.com/docs/whatsapp/cloud-api
//            (Meta's docs host returned 403 to this worker's
//            fetcher 2026-11-29; the endpoint is Meta's own
//            published send shape as carried in Meta's samples.)
//
// WHATSAPP HONEST TEMPLATE RULE (Slice 143, enforced in code
// below): business-initiated WhatsApp messages REQUIRE an
// approved Meta message template (template name + language in
// the send payload); free-form text is only allowed as a reply
// inside the 24-hour customer-service window. This dispatcher
// MUST refuse a business-initiated free-form send — it fails
// closed with a clear error, never silently converts free-form
// text into a template, and never sends free-form text outside
// a window verified against the wholesaler's own inbound
// WhatsApp rows. Accept a template name + language (+ optional
// body parameters) in the send payload as `whatsapp_template`;
// when the caller passes a template, send a template message;
// when they pass free-form text without an in-window reply
// context, refuse. No template name is ever invented here —
// the caller supplies the name of a template Meta approved
// for their number, or nothing is sent.
//
// SMS OPT-OUT RE-CHECK (non-negotiable, at send time): before
// any SMS is sent, the function re-reads the CALLER's own
// cash_buyers rows (phone, sms_opt_out — Slice 134 migration
// 20261119140000). Any recipient whose phone matches a row of
// THIS caller with sms_opt_out = true is SKIPPED and reported
// as skipped — never sent. Matching is on digits (last 10 for
// NANP numbers) so formatting differences cannot defeat an
// opt-out. If the opt-out lookup itself errors (column/table
// missing), the function FAILS CLOSED and sends nothing —
// an unverified opt-out list is never treated as "nobody opted
// out".
//
// Slice 145 — the same send-time re-check now also covers
// DNC leads, the platform blocklist, and the consent basis,
// for SMS and WhatsApp alike (see sendChannel): a recipient
// whose phone matches one of the caller's leads with
// do_not_contact = true or consent_status = 'opted_out' is
// SKIPPED; a recipient whose hashed phone is on
// privacy_blocklist is SKIPPED; and a one-to-one recipient
// with no consent basis on file — not one of the caller's
// cash buyers (not opted out), not one of their leads with
// consent (express_consent / requested_contact), and not a
// number that texted this wholesaler first (a recent inbound
// row in sms_messages, which is the consent basis for a
// reply) — is SKIPPED. A pasted number with no record is
// never sent. Test sends ({ test: true }) are exempt from the
// consent-basis check only — they go to the caller's own
// phone/email, and DNC / blocklist / opt-out still apply.
// Any of these lookups erroring fails closed and sends
// nothing. Email recipients are opt-out checked the same way
// (cash_buyers.email_opt_out — Slice 145 migration; before
// that column exists nothing can have opted out, so optedOut
// reads as empty while the on-file set is still read from
// email alone — same precedent as the Slice 142 buyer_type
// fallback).
//
// Slice 146 — matched-buyers audience (match-alert engine).
// A publish or price-drop edit invokes the function with
// { audience: 'matched-buyers', deal_id, event, old_price,
// new_price } ONLY — the client never supplies a recipient
// list (the Slice 145 A7 principle: the server verifies, the
// client never supplies the list). The function verifies the
// caller owns the deal, the deal is published + Active, loads
// published buy boxes with email_alerts_opt_in or sms_opt_in,
// matches them server-side with a port of
// lib/match-buy-box.ts dealMatchesBuyBox (see the port block
// below — the two must stay in sync), resolves each matched
// buyer's email + phone from profiles with the service-role
// client (the browser cannot read another buyer's profiles
// row — owner-only RLS), re-checks the opt-in flags at send
// time, and sends through the CALLER's (deal owner's) own
// BYOK providers: SMS through their sms_provider, email
// through their email_provider, via the existing sendChannel
// branches. No provider connected for a needed channel =
// NOT_CONFIGURED, nothing sent, publish/edit unaffected.
//   * Hedge funds are excluded twice (box buyer_type and the
//     sendChannel broadcast re-check): a fund's feed is the
//     in-app /vip feed, never a message.
//   * The deal owner's own boxes are excluded — never alert
//     yourself about your own deal.
//   * An empty buy box matches everything (no constraints) —
//     that is the buyer's own choice with opt-in on, so they
//     ARE alerted; the response reports emptyBuyBoxMatches so
//     the count is honest, never silent.
//   * STOP-BY-TEXT DOES NOT APPLY to these alerts: there is
//     no platform-level STOP for buy-box alerts in this slice.
//     Stopping is the /vip opt-in toggle (one tap) — the alert
//     message says so. Do not claim STOP-by-text works here.
//   * WhatsApp is NOT a channel in this slice: no buy-box
//     WhatsApp opt-in exists (deliberate, Slice 143) — do not
//     add one here.
//   * Cap: 100 matched recipients per invocation. A runaway
//     send is visible (capped: true + a function log line),
//     never silent.
//   * No cron, no background job, no scheduled sending: the
//     function runs only when the publish/edit action invokes
//     it. 'published' alerts once per publish (republish does
//     NOT invoke — the publish path owns that); 'price-drop'
//     alerts once per price-drop edit, only when new < old —
//     the function refuses a non-drop too (defense in depth).
//   * Message: city/state/ZIP + property type + price range
//     only — NEVER a street address (published_deals carries
//     none). Asking price and ARV only when the wholesaler
//     typed them. Price-drop shows old → new, both typed
//     numbers. Plus the deal link (/deals/<id>). NO invite
//     link in alerts — the recipient is already a registered
//     buyer.
//   * Every send/skip is logged to sms_messages with provider
//     + channel + reason, like the existing paths. A skip with
//     no address on file for that channel has nothing to log
//     against, so it is reported in the response results list
//     (and the function log) instead of a junk log row.
//
// HEDGE-FUND RE-CHECK (Slice 142, broadcasts only): a deal
// blast never goes to a hedge fund — they buy through their own
// acquisition teams, not from a shared list. For a broadcast
// (audience 'my-buyers') the function ALSO re-reads the
// caller's cash_buyers rows for buyer_type and SKIPS any
// recipient whose phone matches a row with buyer_type =
// 'hedge_fund', reported as skipped — never sent. The browser
// already filtered hedge funds out of the list it sent; this is
// the send-time re-check, same as opt-out. The buyer_type
// column lands with the Slice 142 migration: if the column does
// not exist yet the lookup falls back to "no type to check"
// (nothing can be a hedge fund before the column exists) and
// the opt-out check still governs; any OTHER lookup error
// fails closed and sends nothing. One-to-one sends (a quick
// reply from the SMS inbox, a BatchBlaster single send) are NOT
// deal blasts and are not type-checked — only the 'my-buyers'
// broadcast audience is.
//
// LOGGING: every send AND every skip is logged to
// public.sms_messages (direction 'outbound', provider, channel,
// status; columns per migration 20261119140000: user_id,
// direction, from_number, to_number, body, provider, status —
// the `channel` column ('sms' | 'whatsapp' | 'email') is NOT
// in the Slice 143 migration as written: the log insert
// carries it when the column exists and falls back to the
// pre-migration column set when it does not, so a missing
// column never loses the row) via the service-role client —
// the browser must NOT double-log. A log insert that fails is
// written to the function log and never changes the reported
// send result: the provider's answer is the truth about whether
// a message went out, and a failed log row must never be
// reported as a failed send (or vice versa).
//
// BODY SHAPES (the app's callers, all human-click only):
//   { channel, to: string[] | string, subject?, body, dealId? }
//   { channel, to_number: string, body } — one recipient
//     (BatchBlaster / SmsInbox quick reply, one invoke each).
//     The server re-checks opt-out, DNC leads, the blocklist,
//     and the consent basis at send time (Slice 145) — a
//     pasted number with no record is skipped, never sent.
//   { channel, to_numbers: string[], audience: 'my-buyers',
//     body } — broadcast to the caller's own buyers
//     (CashBuyersDealBlast); the explicit list is used, and the
//     server STILL re-checks opt-out at send time. Slice 142:
//     for this audience the server ALSO re-checks buyer_type
//     and skips hedge-fund rows (see the header note above).
//     Slice 145: for this audience the server ALSO intersects
//     the requested numbers with the caller's OWN cash_buyers
//     phones and skips any number not on file — the audience
//     marker is enforced, not a comment — and enforces
//     email_opt_out for email broadcasts the same way.
//   { test: true, test_phone?, test_email? } — My Providers
//     "Send Test": one message to the CALLER's own phone and/or
//     email via their own provider, same gates as a real send.
//     Answers mode 'test' on success, never a fake 'sent'.
//   { audience: 'matched-buyers', deal_id, event:
//     'published' | 'price-drop', old_price?, new_price? } —
//     Slice 146 match alert: the server verifies the caller
//     owns the deal, matches published opted-in buy boxes
//     server-side, resolves contacts from profiles, and sends
//     via the caller's own providers. No recipient list is
//     accepted from the client — any to/to_number/to_numbers
//     in the same request is ignored. See the Slice 146 header
//     note above for the full rules (cap 100, no STOP-by-text
//     — stopping is the /vip toggle — no WhatsApp).
//
// Slice 143 — WhatsApp template in the payload: a WhatsApp
// send may also carry `whatsapp_template: { name, language,
// parameters? }` (or the flat `template_name` /
// `template_language` / `template_parameters?` fields the
// browser blasters send) and/or `whatsapp_in_window_reply:
// true`. The body may also name its provider per-send
// (`provider` — the picked SMS provider, or 'whatsapp' for
// the WhatsApp channel). A template send uses the template; a
// free-form send is refused unless the caller asserts an
// in-window reply AND the wholesaler's own inbound WhatsApp
// rows prove a message from that recipient in the last 24
// hours. The template name/language are never invented here —
// they come from the caller, naming a template Meta approved
// for their number.
//
// Slice 143 — SMSGate + WhatsApp (BYOK, encrypted).
// SMSGate sends from the wholesaler's own Android phone + SIM
// (Basic Auth, see SMSGATE_URL below). WhatsApp sends through
// the wholesaler's own WhatsApp Business number + system-user
// token (see WHATSAPP_API_VERSION below) under the honest
// template rule above. All provider secrets are read ONLY from
// their *_encrypted columns and decrypted server-side with
// MSG_ENCRYPTION_KEY — the old plain-text secret columns are
// NEVER read here (see the decrypt block below). If
// MSG_ENCRYPTION_KEY is absent, every send answers
// NOT_CONFIGURED with encryption-not-configured — never a
// plaintext fallback, never a shared key. lib/msg-crypto.ts
// (Worker A, Slice 143) is the canonical encrypt/decrypt home;
// this file carries a verbatim decrypt copy because Edge
// Functions cannot import from lib/.
// Slice 143 migration dependency: the *_encrypted columns,
// the smsgate_* / whatsapp_* columns, and
// cash_buyers.whatsapp_opt_out must exist before these
// providers can send — until then each provider reads as
// not keyed (guarded selects) and sends fail closed. The
// sms_messages.channel column is NOT in the Slice 143
// migration as written: the log insert carries it and falls
// back to the pre-migration column set when it is missing, so
// a missing column never loses the row. The WhatsApp webhook
// secrets (app secret, verify token) and the SMSGate webhook
// signing key likewise have NO columns in that migration —
// see sms-inbound for how each channel behaves until they
// are added (WhatsApp inbound rejects; SMSGate inbound falls
// back to known-owner-only, logged as NOT signature-verified).
//
// NO FAKE SUCCESS: a provider HTTP error is reported per
// recipient as failed with the provider's status (and message
// when the provider gives one) — never swallowed, never
// reported as sent. No provider keys exist anywhere in the app
// today, so nothing here can send live yet.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const RESEND_URL = "https://api.resend.com/emails";
const SENDGRID_URL = "https://api.sendgrid.com/v3/mail/send";
const TELNYX_URL = "https://api.telnyx.com/v2/messages";
const TEXTBEE_URL = "https://api.textbee.dev/api/v1/gateway/send-sms";
const HTTPSMS_URL = "https://api.httpsms.com/v1/messages/send";
// SMSGate send endpoint — verified against SMSGate's official
// docs (https://docs.sms-gate.app/features/sending-messages/,
// read 2026-11-29): POST /3rdparty/v1/messages, Basic Auth,
// body { textMessage: { text }, phoneNumbers: [...] }.
const SMSGATE_URL = "https://api.sms-gate.app/3rdparty/v1/messages";
// WhatsApp Cloud API version, pinned. v21.0 is the version
// Meta's own send samples use (see the header note — Meta's
// docs host returned 403 to this worker's fetcher 2026-11-29).
const WHATSAPP_API_VERSION = "v21.0";

// --- AES-256-GCM secret decryption (Slice 143) ------------------
// VERBATIM COPY of the decrypt half of lib/msg-crypto.ts
// (Worker A, Slice 143). Edge Functions cannot import from
// lib/, so the decrypt logic is carried here in full — do not
// change it here without changing lib/msg-crypto.ts too.
// Format: key = SHA-256 of the MSG_ENCRYPTION_KEY env var;
// stored value = base64(iv 12 bytes || ciphertext || tag 16
// bytes). decryptSecret FAILS CLOSED: it throws when the key
// is absent, the value is malformed, or decryption fails.
// Callers treat a throw as "this provider is not keyed" —
// never as a reason to read a plain-text secret column, fall
// back to a shared key, or log the value. No secret is ever
// logged.
function readEnvVar(name: string): string | undefined {
  const g = globalThis as {
    Deno?: { env?: { get?: (n: string) => string | undefined } };
    process?: { env?: Record<string, string | undefined> };
  };
  const fromDeno = g.Deno?.env?.get?.(name);
  if (fromDeno !== undefined) return fromDeno;
  return g.process?.env?.[name];
}

async function deriveKey(): Promise<CryptoKey> {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.subtle) {
    throw new Error(
      "msg-crypto: Web Crypto (crypto.subtle) is not available in this runtime — cannot encrypt or decrypt a provider secret.",
    );
  }
  const keyString = readEnvVar("MSG_ENCRYPTION_KEY");
  if (keyString === undefined || keyString.trim() === "") {
    throw new Error(
      "msg-crypto: MSG_ENCRYPTION_KEY is not set — refusing to save or read a provider secret. Set it as a Vercel env var (Next.js) or a Supabase secret (Edge Functions). No secret was stored or returned.",
    );
  }
  const digest = await cryptoObj.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(keyString),
  );
  return cryptoObj.subtle.importKey("raw", digest, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function decryptSecret(enc: string): Promise<string> {
  if (typeof enc !== "string" || enc.trim() === "") {
    throw new Error("msg-crypto: decryptSecret expects a non-empty ciphertext string.");
  }
  const key = await deriveKey();
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(enc.trim());
  } catch {
    throw new Error("msg-crypto: stored provider secret is not valid base64 — refusing to decrypt.");
  }
  if (bytes.length < 28) {
    throw new Error("msg-crypto: stored provider secret is too short to be a valid ciphertext — refusing to decrypt.");
  }
  const iv = bytes.slice(0, 12);
  const ciphertext = bytes.slice(12);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  } catch {
    throw new Error(
      "msg-crypto: failed to decrypt provider secret — wrong MSG_ENCRYPTION_KEY, or the stored value was changed. No plaintext was returned.",
    );
  }
  return new TextDecoder().decode(plaintext);
}

// Decrypt one stored secret, or null when it cannot be
// decrypted (missing key, malformed value, wrong key). Never
// throws, never logs the value — the caller treats null as
// "not keyed".
async function decryptOrNull(enc: string | null): Promise<string | null> {
  if (!enc) return null;
  try {
    const plain = await decryptSecret(enc);
    return plain.trim() ? plain.trim() : null;
  } catch {
    return null;
  }
}

// --- WhatsApp template payload (Slice 143) ----------------------
// Mirrors lib/sms.ts parseWhatsAppTemplateFromBody — keep in
// sync. Two shapes are accepted, because two callers send
// them: the `whatsapp_template: { name, language, parameters? }`
// object, and the flat `template_name` / `template_language` /
// `template_parameters?` fields the browser blasters send.
// The template name + language come from the caller and must
// name a template Meta approved for their number; nothing is
// invented here. parameters are positional body values for the
// template's {{1}} {{2}} placeholders, in order.
interface WhatsAppTemplate {
  name: string;
  language: string;
  parameters: string[];
}

const WHATSAPP_TEMPLATE_REQUIRED_MESSAGE =
  "WhatsApp needs an approved Meta template for a business-initiated message — pass whatsapp_template { name, language } (a template Meta approved for this number), or reply inside the 24-hour customer-service window. Free-form text outside that window is refused, never sent.";

function parseWhatsAppTemplateFromBody(
  body: Record<string, unknown> | null,
): { template: WhatsAppTemplate | null; error: string | null } {
  const raw = body?.whatsapp_template;
  let name = "";
  let language = "";
  let paramsRaw: unknown[] = [];
  if (raw !== undefined && raw !== null) {
    const t = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    name = typeof t.name === "string" ? t.name.trim() : "";
    language = typeof t.language === "string" ? t.language.trim() : "";
    paramsRaw = Array.isArray(t.parameters) ? t.parameters : [];
  } else if (body?.template_name !== undefined || body?.template_language !== undefined) {
    name = typeof body.template_name === "string" ? body.template_name.trim() : "";
    language = typeof body.template_language === "string" ? body.template_language.trim() : "";
    paramsRaw = Array.isArray(body.template_parameters) ? body.template_parameters : [];
  } else {
    return { template: null, error: null };
  }
  if (!name) return { template: null, error: "A WhatsApp template needs a name — the name of a template Meta approved for this number." };
  if (!/^[a-z]{2}(_[A-Z]{2})?$/.test(language)) {
    return { template: null, error: "A WhatsApp template needs a Meta language code such as en_US." };
  }
  const parameters = paramsRaw
    .filter((p): p is string => typeof p === "string")
    .map((p) => p.slice(0, 1024));
  return { template: { name, language, parameters }, error: null };
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function notConfigured(detail: string) {
  return json(
    {
      success: false,
      mode: "not_configured",
      error: `Sending is not set up yet — ${detail} Nothing was sent.`,
    },
    503,
  );
}

// Phone rules, same as lib/phone.ts (a Deno Edge Function cannot
// import the Next.js lib, so the rules are implemented inline
// here — do not vary them): US 10 digits, or 11 starting with 1,
// normalised to +1 E.164; international 8-15 digits to +<digits>.
// 555-01xx is the reserved fictional range and is rejected.
function normalizePhone(raw: string): { valid: boolean; e164: string | null; reason: string } {
  const input = (raw || "").trim();
  if (!input) return { valid: false, e164: null, reason: "empty" };
  const base = input.replace(/\s*(ext\.?|x)\s*\d+\s*$/i, "");
  const digits = base.replace(/\D/g, "");
  const hasPlus = base.trim().startsWith("+");
  if (hasPlus) {
    if (digits.length < 8 || digits.length > 15 || digits.startsWith("0")) {
      return { valid: false, e164: null, reason: "international number with an implausible length or country code" };
    }
    return { valid: true, e164: `+${digits}`, reason: "international format" };
  }
  let nanp = digits;
  if (digits.length === 11 && digits.startsWith("1")) nanp = digits.slice(1);
  if (nanp.length !== 10) {
    return { valid: false, e164: null, reason: `${digits.length} digits — a US number is 10 digits (or 11 starting with 1)` };
  }
  const area = nanp.slice(0, 3);
  const exchange = nanp.slice(3, 6);
  const line = nanp.slice(6);
  if (!/^[2-9]/.test(area)) return { valid: false, e164: null, reason: "area code cannot start with 0 or 1" };
  if (/^[2-9]11$/.test(area)) return { valid: false, e164: null, reason: `${area} is a service code (N11), not an area code` };
  if (!/^[2-9]/.test(exchange)) return { valid: false, e164: null, reason: "exchange cannot start with 0 or 1" };
  if (exchange === "555" && line >= "0100" && line <= "0199") {
    return { valid: false, e164: null, reason: "555-01xx numbers are the reserved fictional range (movies/ads)" };
  }
  return { valid: true, e164: `+1${nanp}`, reason: "US number, standard format" };
}

// Digits key for opt-out matching: NANP numbers compare on
// their last 10 digits, so "(772) 971-6129" and "+17729716129"
// are the same number. Non-NANP numbers compare on all digits.
function digitsKey(raw: string): string {
  const digits = (raw || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits;
}

// --- Buy-box matcher port (Slice 146) --------------------------
// PORT of lib/match-buy-box.ts dealMatchesBuyBox (+ the
// isEmptyBuyBox + closing-timeline helpers), ported
// 2026-11-29. A Deno Edge Function cannot import the Next.js
// lib/, so the pure matching rules are carried here in full.
// KEEP IN SYNC: any change to dealMatchesBuyBox in
// lib/match-buy-box.ts must be mirrored here, and vice versa —
// a drift here silently alerts the wrong buyers (or misses
// the right ones). The port is a line-for-line mirror of the
// source as of the port date, with only the names prefixed
// (match*) to avoid colliding with this file's helpers.
// Rules, exactly as in the source:
//   * Geography: deal county overlaps box markets OR deal ZIP
//     overlaps box zip_codes; both empty = no constraint.
//   * State: empty box.states = no constraint; otherwise the
//     deal state (uppercase 2-letter code, trimmed) must be
//     listed (case-insensitive).
//   * Property type: empty box list = no constraint.
//   * Price: min_price null, or asking_price >= min_price;
//     max_price null, or asking_price <= max_price. A null
//     asking_price passes.
//   * Rehab tolerance: 'any'/null/empty passes all; 'light'
//     passes Turnkey + Light rehab; 'moderate' passes those +
//     Moderate rehab; 'heavy' passes all. A null deal
//     condition passes. Any other tolerance value is treated
//     as no preference.
//   * Slice 133 criteria, each ONLY when the buyer set it;
//     empty is no constraint, and a deal missing the compared
//     value passes: condition preferences, strategy
//     preferences (case-insensitive), max ARV % (asking <=
//     pct% of deal ARV — arv_high when set, else arv_low),
//     min profit $ (ARV − asking − repair_estimate, repairs 0
//     when unknown), closing timeline (days until close_by
//     must be >= the timeline's max days: 7 / 14 / 30;
//     '30+ days' has no max; no/unparseable close_by passes).
//   * Comparisons are trimmed and case-insensitive throughout.
interface DealForMatchPort {
  county: string | null;
  zip: string | null;
  property_type: string | null;
  asking_price: number | null;
  condition: string | null;
  state: string | null;
  arv_low?: number | null;
  arv_high?: number | null;
  repair_estimate?: number | null;
  strategy?: string | null;
  close_by?: string | null;
}

interface BuyBoxForMatchPort {
  user_id: string;
  markets: string[];
  zip_codes: string[];
  property_types: string[];
  min_price: number | null;
  max_price: number | null;
  rehab_tolerance: string | null;
  states: string[];
  max_arv_pct?: number | null;
  min_profit?: number | null;
  condition_preferences?: string[];
  strategy_preferences?: string[];
  closing_timeline?: string | null;
}

const matchNorm = (v: string | null | undefined): string =>
  (v || "").trim().toLowerCase();
const matchNormList = (xs: string[] | null | undefined): string[] =>
  (xs || []).map((x) => matchNorm(x)).filter(Boolean);

// Deal condition values are exactly these five — do not vary them.
const MATCH_LIGHT_OK = ["turnkey", "light rehab"];
const MATCH_MODERATE_OK = ["turnkey", "light rehab", "moderate rehab"];

function matchRehabPasses(condition: string | null, tolerance: string | null): boolean {
  if (condition == null || matchNorm(condition) === "") return true;
  const t = matchNorm(tolerance);
  if (t === "" || t === "any" || t === "heavy") return true;
  if (t === "light") return MATCH_LIGHT_OK.includes(matchNorm(condition));
  if (t === "moderate") return MATCH_MODERATE_OK.includes(matchNorm(condition));
  // Unknown tolerance value: no preference, never silently exclude.
  return true;
}

// Max days to close for a timeline label ('30+ days' = no max).
// Unknown/empty timeline reads as no preference.
function matchClosingTimelineMaxDays(timeline: string | null | undefined): number | null {
  const t = matchNorm(timeline);
  if (t === "7 days or less") return 7;
  if (t === "8-14 days") return 14;
  if (t === "15-30 days") return 30;
  return null;
}

function matchClosingTimelinePasses(closeBy: string | null | undefined, timeline: string | null | undefined): boolean {
  const maxDays = matchClosingTimelineMaxDays(timeline);
  if (maxDays == null) return true;
  if (closeBy == null || matchNorm(closeBy) === "") return true;
  // close_by is a date (YYYY-MM-DD). Whole days from today
  // (midnight) until that date; an unparseable value passes.
  const close = new Date(`${closeBy.trim().slice(0, 10)}T00:00:00`);
  if (Number.isNaN(close.getTime())) return true;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysUntil = Math.round((close.getTime() - today.getTime()) / 86400000);
  return daysUntil >= maxDays;
}

function dealMatchesBuyBoxPort(deal: DealForMatchPort, box: BuyBoxForMatchPort): boolean {
  // Geography: county overlaps markets OR zip overlaps zip_codes;
  // both empty on the box side means no constraint.
  const markets = matchNormList(box.markets);
  const zips = matchNormList(box.zip_codes);
  const geoConstrained = markets.length > 0 || zips.length > 0;
  if (geoConstrained) {
    const countyHit = markets.length > 0 && markets.includes(matchNorm(deal.county));
    const zipHit = zips.length > 0 && zips.includes(matchNorm(deal.zip));
    if (!countyHit && !zipHit) return false;
  }

  // State: empty box.states means no constraint; otherwise the
  // deal state (uppercase 2-letter code, trimmed) must be listed.
  const states = (box.states || []).map((s) => (s || "").trim().toUpperCase()).filter(Boolean);
  if (states.length > 0) {
    const dealState = (deal.state || "").trim().toUpperCase();
    if (!dealState || !states.includes(dealState)) return false;
  }

  // Property type: empty box list means no constraint.
  const types = matchNormList(box.property_types);
  if (types.length > 0 && !types.includes(matchNorm(deal.property_type))) return false;

  // Price: a null asking price passes the price check.
  if (deal.asking_price != null) {
    if (box.min_price != null && deal.asking_price < box.min_price) return false;
    if (box.max_price != null && deal.asking_price > box.max_price) return false;
  }

  // Rehab tolerance.
  if (!matchRehabPasses(deal.condition, box.rehab_tolerance)) return false;

  // Slice 133 criteria — each only when the buyer set it.
  // Condition preferences: a stated deal condition must be one
  // the buyer picked; an unstated condition passes.
  const condPrefs = matchNormList(box.condition_preferences);
  if (condPrefs.length > 0 && matchNorm(deal.condition) !== "" && !condPrefs.includes(matchNorm(deal.condition))) return false;

  // Strategy preferences: a stated deal strategy must match one
  // the buyer picked (case-insensitive); unstated passes.
  const stratPrefs = matchNormList(box.strategy_preferences);
  if (stratPrefs.length > 0 && matchNorm(deal.strategy) !== "" && !stratPrefs.includes(matchNorm(deal.strategy))) return false;

  // Max ARV % and min profit: both need a deal ARV (arv_high
  // when set, else arv_low) and an asking price; a deal missing
  // either passes both checks.
  const dealArv = deal.arv_high != null ? deal.arv_high : deal.arv_low;
  if (dealArv != null && deal.asking_price != null) {
    if (box.max_arv_pct != null && deal.asking_price > (dealArv * box.max_arv_pct) / 100) return false;
    if (box.min_profit != null) {
      const repairs = deal.repair_estimate != null ? deal.repair_estimate : 0;
      if (dealArv - deal.asking_price - repairs < box.min_profit) return false;
    }
  }

  // Closing timeline: the buyer must be able to close by the
  // deal's close_by date. '30+ days' has no max and always
  // passes; a deal with no (or unparseable) close_by passes.
  if (!matchClosingTimelinePasses(deal.close_by, box.closing_timeline)) return false;

  return true;
}

// An empty buy box is a box with NO criterion set at all: no
// markets, ZIPs, states, property types, price bounds, rehab
// tolerance, or Slice 133 criteria. Every check above passes
// on an empty box, so it "matches" every deal — which reads
// as a match when it is really the absence of any constraint.
// The alert still goes out (the buyer opted in with no
// constraints — their own choice); this helper only names it
// so the response can report emptyBuyBoxMatches honestly.
function isEmptyBuyBoxPort(box: BuyBoxForMatchPort): boolean {
  const listsEmpty =
    matchNormList(box.markets).length === 0 &&
    matchNormList(box.zip_codes).length === 0 &&
    (box.states || []).filter(Boolean).length === 0 &&
    matchNormList(box.property_types).length === 0 &&
    matchNormList(box.condition_preferences).length === 0 &&
    matchNormList(box.strategy_preferences).length === 0;
  const scalarsEmpty =
    box.min_price == null &&
    box.max_price == null &&
    matchNorm(box.rehab_tolerance) === "" &&
    box.max_arv_pct == null &&
    box.min_profit == null &&
    matchNorm(box.closing_timeline) === "";
  return listsEmpty && scalarsEmpty;
}

// One narrow select per provider group, each in its own
// try/catch: a column that does not exist yet (migration not
// applied) disables ONLY that provider — it never breaks the
// lookup for the others, and never falls back to a shared key.
async function pickCols(
  admin: ReturnType<typeof createClient>,
  userId: string,
  columns: string,
): Promise<Record<string, string | null> | null> {
  try {
    const { data, error } = await admin
      .from("wholesaler_provider_settings")
      .select(columns)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as Record<string, unknown>;
    const out: Record<string, string | null> = {};
    for (const col of columns.split(",").map((c) => c.trim())) {
      const v = row[col];
      out[col] = typeof v === "string" && v.trim() ? v.trim() : null;
    }
    return out;
  } catch {
    return null;
  }
}

interface CallerSettings {
  smsProviderPref: string | null;
  emailProviderPref: string | null;
  twilio: { sid: string; token: string; from: string } | null;
  telnyx: { apiKey: string; from: string } | null;
  textbee: { apiKey: string; deviceId: string | null } | null;
  httpsms: { apiKey: string; from: string } | null;
  smsgate: { username: string; password: string; deviceId: string | null } | null;
  whatsapp: { phoneNumberId: string; token: string; from: string | null; enabled: boolean } | null;
  resend: { apiKey: string; from: string } | null;
  sendgrid: { apiKey: string; from: string } | null;
  ses: { accessKeyId: string; secret: string; region: string; from: string } | null;
}

const SMS_PROVIDERS = ["twilio", "telnyx", "textbee", "httpsms", "smsgate"] as const;
const EMAIL_PROVIDERS = ["resend", "sendgrid", "ses"] as const;

// The provider the caller picked in My Providers wins. When a
// preference is set but that provider is not fully keyed, the
// answer is NOT_CONFIGURED — never a silent switch to another
// provider. With no preference, the first fully keyed provider
// in the fixed order is used.
function chooseProvider(
  pref: string | null,
  fullyKeyedInOrder: string[],
): string | null {
  if (pref) return fullyKeyedInOrder.includes(pref) ? pref : null;
  return fullyKeyedInOrder[0] ?? null;
}

// Why a picked provider cannot send — names the missing piece
// so the caller can fix it instead of guessing.
function providerMissingDetail(provider: string): string {
  switch (provider) {
    case "twilio":
      return "Twilio needs an account SID, auth token, and from number in My Providers.";
    case "telnyx":
      return "Telnyx needs an API key and a sender number in My Providers.";
    case "textbee":
      return "TextBee needs an API key in My Providers (a device ID is optional — it pins which phone sends).";
    case "httpsms":
      return "httpSMS needs an API key and a sender number in My Providers.";
    case "smsgate":
      return "SMSGate needs a username and password in My Providers (a device ID is optional — it pins which phone sends).";
    case "whatsapp":
      return "WhatsApp needs a phone number ID and an access token in My Providers, and WhatsApp turned on.";
    case "resend":
      return "Resend needs an API key and a verified sender address in My Providers.";
    case "sendgrid":
      return "SendGrid needs an API key and a verified sender address in My Providers.";
    case "ses":
      return "SES needs an access key ID, secret, region, and from email in My Providers.";
    default:
      return "That provider is not fully keyed in My Providers.";
  }
}

async function getCallerSettings(
  admin: ReturnType<typeof createClient>,
  userId: string,
): Promise<CallerSettings> {
  const prefs = await pickCols(admin, userId, "sms_provider, email_provider");
  const smsPref = prefs?.sms_provider && (SMS_PROVIDERS as readonly string[]).includes(prefs.sms_provider) ? prefs.sms_provider : null;
  const emailPref = prefs?.email_provider && (EMAIL_PROVIDERS as readonly string[]).includes(prefs.email_provider) ? prefs.email_provider : null;
  // Slice 143 — secrets are read ONLY from their *_encrypted
  // columns and decrypted server-side. The old plain-text
  // secret columns are NEVER selected here. A value that does
  // not decrypt (wrong key, corrupt value) reads as not keyed
  // for that provider — never a plaintext fallback, never a
  // shared key. Identifiers (SIDs, from numbers, device IDs,
  // phone number IDs, regions) stay plain text.
  const twilio = await pickCols(admin, userId, "twilio_account_sid, twilio_auth_token_encrypted, twilio_from_number");
  const twilioToken = await decryptOrNull(twilio?.twilio_auth_token_encrypted ?? null);
  const telnyx = await pickCols(admin, userId, "telnyx_api_key_encrypted, telnyx_from_number");
  const telnyxKey = await decryptOrNull(telnyx?.telnyx_api_key_encrypted ?? null);
  const textbee = await pickCols(admin, userId, "textbee_api_key_encrypted, textbee_device_id");
  const textbeeKey = await decryptOrNull(textbee?.textbee_api_key_encrypted ?? null);
  const httpsms = await pickCols(admin, userId, "httpsms_api_key_encrypted, httpsms_from_number");
  const httpsmsKey = await decryptOrNull(httpsms?.httpsms_api_key_encrypted ?? null);
  const smsgate = await pickCols(admin, userId, "smsgate_username, smsgate_password_encrypted, smsgate_device_id");
  const smsgatePassword = await decryptOrNull(smsgate?.smsgate_password_encrypted ?? null);
  // SMSGate is fully keyed on username + password only — there
  // is no smsgate_from_number column (Slice 143 migration), so
  // SMSGate log rows carry a null from_number.
  const whatsapp = await pickCols(admin, userId, "whatsapp_phone_number_id, whatsapp_access_token_encrypted, whatsapp_from_number");
  const whatsappToken = await decryptOrNull(whatsapp?.whatsapp_access_token_encrypted ?? null);
  // whatsapp_enabled is a BOOLEAN, so pickCols (string-only)
  // cannot read it — it is selected on its own. A missing
  // column or a non-true value reads as disabled: WhatsApp
  // sends only while the toggle is on.
  let whatsappEnabled = false;
  try {
    const { data: waRow, error: waError } = await admin
      .from("wholesaler_provider_settings")
      .select("whatsapp_enabled")
      .eq("user_id", userId)
      .maybeSingle();
    if (!waError && waRow) {
      whatsappEnabled = (waRow as { whatsapp_enabled?: unknown }).whatsapp_enabled === true;
    }
  } catch {
    whatsappEnabled = false;
  }
  const resend = await pickCols(admin, userId, "resend_api_key_encrypted, resend_from_email");
  const resendKey = await decryptOrNull(resend?.resend_api_key_encrypted ?? null);
  const sendgrid = await pickCols(admin, userId, "sendgrid_api_key_encrypted, sendgrid_from_email");
  const sendgridKey = await decryptOrNull(sendgrid?.sendgrid_api_key_encrypted ?? null);
  const ses = await pickCols(admin, userId, "ses_access_key_id, ses_secret_access_key_encrypted, ses_region, ses_from_email");
  const sesSecret = await decryptOrNull(ses?.ses_secret_access_key_encrypted ?? null);
  return {
    smsProviderPref: smsPref,
    emailProviderPref: emailPref,
    twilio: twilio?.twilio_account_sid && twilioToken && twilio?.twilio_from_number
      ? { sid: twilio.twilio_account_sid, token: twilioToken, from: twilio.twilio_from_number }
      : null,
    telnyx: telnyxKey && telnyx?.telnyx_from_number
      ? { apiKey: telnyxKey, from: telnyx.telnyx_from_number }
      : null,
    textbee: textbeeKey
      ? { apiKey: textbeeKey, deviceId: textbee.textbee_device_id || null }
      : null,
    httpsms: httpsmsKey && httpsms?.httpsms_from_number
      ? { apiKey: httpsmsKey, from: httpsms.httpsms_from_number }
      : null,
    smsgate: smsgate?.smsgate_username && smsgatePassword
      ? { username: smsgate.smsgate_username, password: smsgatePassword, deviceId: smsgate.smsgate_device_id || null }
      : null,
    whatsapp: whatsapp?.whatsapp_phone_number_id && whatsappToken
      ? { phoneNumberId: whatsapp.whatsapp_phone_number_id, token: whatsappToken, from: whatsapp.whatsapp_from_number || null, enabled: whatsappEnabled }
      : null,
    resend: resendKey && resend?.resend_from_email
      ? { apiKey: resendKey, from: resend.resend_from_email }
      : null,
    sendgrid: sendgridKey && sendgrid?.sendgrid_from_email
      ? { apiKey: sendgridKey, from: sendgrid.sendgrid_from_email }
      : null,
    ses: ses?.ses_access_key_id && sesSecret && ses?.ses_region && ses?.ses_from_email
      ? { accessKeyId: ses.ses_access_key_id, secret: sesSecret, region: ses.ses_region, from: ses.ses_from_email }
      : null,
  };
}

// SMS opt-out re-check at send time, on the CALLER's rows only.
// Returns the set of opted-out digit keys, or { error: true }
// when the lookup itself failed — callers fail closed on error.
async function getOptedOutPhones(
  admin: ReturnType<typeof createClient>,
  userId: string,
): Promise<{ optedOut: Set<string>; error: boolean }> {
  try {
    const { data, error } = await admin
      .from("cash_buyers")
      .select("phone, sms_opt_out")
      .eq("user_id", userId);
    if (error) return { optedOut: new Set(), error: true };
    const optedOut = new Set<string>();
    for (const row of (data || []) as { phone?: unknown; sms_opt_out?: unknown }[]) {
      if (row.sms_opt_out === true && typeof row.phone === "string" && row.phone.trim()) {
        optedOut.add(digitsKey(row.phone));
      }
    }
    return { optedOut, error: false };
  } catch {
    return { optedOut: new Set(), error: true };
  }
}

// WhatsApp opt-out re-check at send time, on the CALLER's
// rows only — whatsapp_opt_out is a SEPARATE flag from
// sms_opt_out (Slice 143 migration adds it to cash_buyers): a
// STOP on WhatsApp opts the buyer out of WhatsApp only, and a
// STOP by SMS opts them out of SMS only. The two channels are
// never conflated. Any lookup error — including the column not
// existing yet — fails closed: the caller sends nothing.
async function getWhatsAppOptedOutPhones(
  admin: ReturnType<typeof createClient>,
  userId: string,
): Promise<{ optedOut: Set<string>; error: boolean }> {
  try {
    const { data, error } = await admin
      .from("cash_buyers")
      .select("phone, whatsapp_opt_out")
      .eq("user_id", userId);
    if (error) return { optedOut: new Set(), error: true };
    const optedOut = new Set<string>();
    for (const row of (data || []) as { phone?: unknown; whatsapp_opt_out?: unknown }[]) {
      if (row.whatsapp_opt_out === true && typeof row.phone === "string" && row.phone.trim()) {
        optedOut.add(digitsKey(row.phone));
      }
    }
    return { optedOut, error: false };
  } catch {
    return { optedOut: new Set(), error: true };
  }
}

// WhatsApp on-file check at send time (Slice 143, coordinator
// integration): a WhatsApp broadcast goes ONLY to numbers on
// the caller's own cash_buyers rows. The BatchBlaster UI
// enforces the same rule client-side; the dispatcher enforces
// it server-side, so a bypassed client cannot template-message
// a stranger. A number with no buyer row has no consent record
// and is skipped, never sent. An in-window REPLY is exempt —
// the customer messaged first, which is the consent — so the
// check applies to business-initiated template sends only.
// Any lookup error fails closed.
async function getWhatsAppOnFilePhones(
  admin: ReturnType<typeof createClient>,
  userId: string,
): Promise<{ onFile: Set<string>; error: boolean }> {
  try {
    const { data, error } = await admin
      .from("cash_buyers")
      .select("phone")
      .eq("user_id", userId);
    if (error) return { onFile: new Set(), error: true };
    const onFile = new Set<string>();
    for (const row of (data || []) as { phone?: unknown }[]) {
      if (typeof row.phone === "string" && row.phone.trim()) {
        onFile.add(digitsKey(row.phone));
      }
    }
    return { onFile, error: false };
  } catch {
    return { onFile: new Set(), error: true };
  }
}

// WhatsApp 24-hour customer-service window, verified against
// the CALLER's own inbound WhatsApp rows in sms_messages: a
// free-form text reply is allowed only when this recipient
// sent the wholesaler a WhatsApp message within the last 24
// hours. A lookup error fails closed (no window proven, no
// free-form send). The caller's whatsapp_in_window_reply flag
// alone never opens the window — it only says "I am replying
// in the inbox"; the rows are the proof. The most recent 200
// inbound WhatsApp rows are checked — enough for one office's
// day of replies; a busier office that outgrows it fails
// closed on the 201st reply, never open.
async function hasWhatsAppOpenWindow(
  admin: ReturnType<typeof createClient>,
  userId: string,
  toDigits: string,
): Promise<boolean> {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await admin
      .from("sms_messages")
      .select("from_number")
      .eq("user_id", userId)
      .eq("direction", "inbound")
      .eq("provider", "whatsapp")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error || !data) return false;
    const want = digitsKey(toDigits);
    return (data as { from_number?: unknown }[]).some(
      (r) => typeof r.from_number === "string" && digitsKey(r.from_number) === want,
    );
  } catch {
    return false;
  }
}

// Slice 142 — hedge-fund phone re-check at send time, for
// broadcasts only. Returns the set of digit keys belonging to
// the CALLER's own cash_buyers rows with buyer_type =
// 'hedge_fund'. The buyer_type column lands with the Slice 142
// migration: if the column does not exist yet the lookup falls
// back to an empty set — before that migration no row can be a
// hedge fund, and the browser already filtered hedge funds out
// of the list it sent, so there is nothing to skip. Any OTHER
// lookup error returns error: true and the caller fails closed
// (same as the opt-out check above).
async function getHedgeFundPhones(
  admin: ReturnType<typeof createClient>,
  userId: string,
): Promise<{ hedgeFunds: Set<string>; error: boolean }> {
  try {
    const { data, error } = await admin
      .from("cash_buyers")
      .select("phone, buyer_type")
      .eq("user_id", userId);
    if (error) {
      if (/buyer_type/i.test(error.message || "")) return { hedgeFunds: new Set(), error: false };
      return { hedgeFunds: new Set(), error: true };
    }
    const hedgeFunds = new Set<string>();
    for (const row of (data || []) as { phone?: unknown; buyer_type?: unknown }[]) {
      if (row.buyer_type === "hedge_fund" && typeof row.phone === "string" && row.phone.trim()) {
        hedgeFunds.add(digitsKey(row.phone));
      }
    }
    return { hedgeFunds, error: false };
  } catch {
    return { hedgeFunds: new Set(), error: true };
  }
}

// Slice 145 — DNC / consent lookup on the CALLER's own
// leads. Returns the DNC digit keys (do_not_contact = true
// OR consent_status = 'opted_out') and the consented digit
// keys (consent_status 'express_consent' or
// 'requested_contact', never DNC). Phones come from the
// phones[] array and the skip-traced owner_phone. Any lookup
// error returns error: true and the caller fails closed — an
// unreadable DNC list is never treated as "nobody is DNC".
async function getLeadConsentPhones(
  admin: ReturnType<typeof createClient>,
  userId: string,
): Promise<{ dnc: Set<string>; consented: Set<string>; error: boolean }> {
  try {
    const { data, error } = await admin
      .from("leads")
      .select("phones, owner_phone, do_not_contact, consent_status")
      .eq("owner_id", userId);
    if (error) return { dnc: new Set(), consented: new Set(), error: true };
    const dnc = new Set<string>();
    const consented = new Set<string>();
    for (const row of (data || []) as {
      phones?: unknown;
      owner_phone?: unknown;
      do_not_contact?: unknown;
      consent_status?: unknown;
    }[]) {
      const phones: string[] = [];
      if (Array.isArray(row.phones)) {
        for (const p of row.phones) if (typeof p === "string" && p.trim()) phones.push(p.trim());
      }
      if (typeof row.owner_phone === "string" && row.owner_phone.trim()) phones.push(row.owner_phone.trim());
      if (phones.length === 0) continue;
      const isDnc = row.do_not_contact === true || row.consent_status === "opted_out";
      const hasConsent = row.consent_status === "express_consent" || row.consent_status === "requested_contact";
      for (const p of phones) {
        if (isDnc) dnc.add(digitsKey(p));
        else if (hasConsent) consented.add(digitsKey(p));
      }
    }
    return { dnc, consented, error: false };
  } catch {
    return { dnc: new Set(), consented: new Set(), error: true };
  }
}

// Slice 145 — every phone on the CALLER's own cash_buyers
// rows, as digit keys. Used for the 'my-buyers' broadcast
// intersection (A7) and the one-to-one consent basis. Any
// lookup error fails closed.
async function getBuyerPhoneSet(
  admin: ReturnType<typeof createClient>,
  userId: string,
): Promise<{ phones: Set<string>; error: boolean }> {
  try {
    const { data, error } = await admin
      .from("cash_buyers")
      .select("phone")
      .eq("user_id", userId);
    if (error) return { phones: new Set(), error: true };
    const phones = new Set<string>();
    for (const row of (data || []) as { phone?: unknown }[]) {
      if (typeof row.phone === "string" && row.phone.trim()) phones.add(digitsKey(row.phone));
    }
    return { phones, error: false };
  } catch {
    return { phones: new Set(), error: true };
  }
}

// Slice 145 — email opt-out re-check at send time, on the
// CALLER's rows only. Returns opted-out emails (lowercased,
// trimmed) and every buyer email on file. The email_opt_out
// column lands with the Slice 145 migration: if the column
// does not exist yet the lookup falls back to empty sets —
// before that migration no buyer can have opted out of email,
// and the browser already filtered opted-out addresses out of
// the list it sent — same precedent as the Slice 142
// buyer_type fallback. Any OTHER lookup error returns
// error: true and the caller fails closed.
async function getEmailOptOuts(
  admin: ReturnType<typeof createClient>,
  userId: string,
): Promise<{ optedOut: Set<string>; onFile: Set<string>; error: boolean }> {
  try {
    const { data, error } = await admin
      .from("cash_buyers")
      .select("email, email_opt_out")
      .eq("user_id", userId);
    if (error) {
      // Before the Slice 145 migration the column does not
      // exist: no buyer can have opted out, so optedOut is
      // empty — but the on-file set is still read (email
      // alone), so the audience check keeps working instead
      // of skipping every email as "not on file".
      if (/email_opt_out/i.test(error.message || "")) {
        const retry = await admin
          .from("cash_buyers")
          .select("email")
          .eq("user_id", userId);
        if (retry.error) return { optedOut: new Set(), onFile: new Set(), error: true };
        const onFile = new Set<string>();
        for (const row of (retry.data || []) as { email?: unknown }[]) {
          if (typeof row.email === "string" && row.email.trim()) onFile.add(row.email.trim().toLowerCase());
        }
        return { optedOut: new Set(), onFile, error: false };
      }
      return { optedOut: new Set(), onFile: new Set(), error: true };
    }
    const optedOut = new Set<string>();
    const onFile = new Set<string>();
    for (const row of (data || []) as { email?: unknown; email_opt_out?: unknown }[]) {
      if (typeof row.email !== "string" || !row.email.trim()) continue;
      const email = row.email.trim().toLowerCase();
      onFile.add(email);
      if (row.email_opt_out === true) optedOut.add(email);
    }
    return { optedOut, onFile, error: false };
  } catch {
    return { optedOut: new Set(), onFile: new Set(), error: true };
  }
}

// Slice 145 — recent inbound senders for the CALLER: the
// numbers that texted this wholesaler first (most recent 200
// inbound sms_messages rows). A reply to one of these numbers
// has a consent basis — they initiated contact — so the
// one-to-one consent-basis check exempts them. This exempts
// ONLY the consent-basis check: DNC, blocklist, and opt-out
// still apply to replies, and a broadcast is never a reply.
// A lookup error fails closed (no reply basis proven).
async function getInboundSenders(
  admin: ReturnType<typeof createClient>,
  userId: string,
): Promise<{ senders: Set<string>; error: boolean }> {
  try {
    const { data, error } = await admin
      .from("sms_messages")
      .select("from_number")
      .eq("user_id", userId)
      .eq("direction", "inbound")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) return { senders: new Set(), error: true };
    const senders = new Set<string>();
    for (const row of (data || []) as { from_number?: unknown }[]) {
      if (typeof row.from_number === "string" && row.from_number.trim()) {
        senders.add(digitsKey(row.from_number));
      }
    }
    return { senders, error: false };
  } catch {
    return { senders: new Set(), error: true };
  }
}

// Slice 145 — platform-blocklist check for one hashed phone
// (SHA-256 hex of the digits-only phone — the same hash
// /api/check-blocklist and /api/send use). Returns blocked
// true when a row matches, error true when the lookup itself
// failed — the caller fails closed on error, same as
// /api/send.
async function isBlocklistedPhone(
  admin: ReturnType<typeof createClient>,
  hashedPhone: string,
): Promise<{ blocked: boolean; error: boolean }> {
  try {
    const { data, error } = await admin
      .from("privacy_blocklist")
      .select("id")
      .eq("hashed_phone", hashedPhone)
      .limit(1);
    if (error) return { blocked: false, error: true };
    return { blocked: (data || []).length > 0, error: false };
  } catch {
    return { blocked: false, error: true };
  }
}

// Log one outbound send/skip to public.sms_messages. The
// browser must NOT double-log. Columns are the migration
// 20261119140000 set — user_id, direction, provider, channel
// (Slice 143 — 'sms' | 'whatsapp' | 'email'; the column does
// not exist until the Slice 143 migration applies, so the
// insert is retried without it when the column is missing, and
// the row still lands), to_number, from_number, body, status.
// A failed insert is written to the function log only — it
// never changes the reported result.
async function logMessage(
  admin: ReturnType<typeof createClient>,
  row: {
    user_id: string;
    provider: string;
    channel: string;
    to_number: string;
    from_number: string | null;
    body: string;
    status: string;
  },
): Promise<void> {
  try {
    const { error } = await admin.from("sms_messages").insert({
      user_id: row.user_id,
      direction: "outbound",
      provider: row.provider,
      channel: row.channel,
      to_number: row.to_number,
      from_number: row.from_number,
      body: row.body,
      status: row.status,
    });
    if (error) {
      if (/channel/i.test(error.message || "")) {
        // Pre-Slice-143-migration database: retry without the
        // channel column so the row still lands.
        const { error: retryError } = await admin.from("sms_messages").insert({
          user_id: row.user_id,
          direction: "outbound",
          provider: row.provider,
          to_number: row.to_number,
          from_number: row.from_number,
          body: row.body,
          status: row.status,
        });
        if (retryError) console.log("[send-buyer-blast] sms_messages insert failed — send result stands, log row lost:", retryError.message);
        return;
      }
      console.log("[send-buyer-blast] sms_messages insert failed — send result stands, log row lost:", error.message);
    }
  } catch (e) {
    console.log("[send-buyer-blast] sms_messages insert threw — send result stands, log row lost:", e instanceof Error ? e.message : "unknown");
  }
}

// Send one channel's recipients through one provider: SMS
// opt-out re-check first (fail closed on lookup error), then
// one provider call per recipient with per-recipient results.
// Returns a fatal error string when nothing may be sent at all
// (opt-out list unreadable) instead of results.
// Slice 142 — skipHedgeFunds is true only for the 'my-buyers'
// broadcast audience: a deal blast never goes to a hedge fund.
// When true, hedge-fund phones are re-checked at send time
// (fail closed on lookup error, same as opt-out) and skipped.
// One-to-one sends pass false — they are not deal blasts.
// Slice 145 — the same gate now enforces, for SMS and
// WhatsApp, the caller's DNC leads, the platform blocklist,
// and the consent basis, and for broadcasts the audience
// intersection with the caller's OWN cash buyers (A7); for
// email it enforces email_opt_out. opts.enforceConsentBasis
// defaults true; test sends pass false (the test goes to the
// caller's own phone/email — DNC / blocklist / opt-out still
// apply, only the on-file requirement is lifted).
// Slice 146 — opts.matchedBuyBoxAlert is true only for the
// 'matched-buyers' audience: the consent basis there is the
// matched buy box's own email_alerts_opt_in / sms_opt_in
// (verified by handleMatchedBuyers before this is called),
// NOT membership in the caller's cash_buyers — a platform
// buyer who published a buy box is not in the caller's CRM.
// So the cash_buyers on-file / consent-basis check is
// skipped for that audience, while opt-out, DNC leads, the
// platform blocklist, and the hedge-fund re-check still
// apply. Never pass this flag for any other audience.
async function sendChannel(
  admin: ReturnType<typeof createClient>,
  callerId: string,
  settings: CallerSettings,
  provider: string,
  channel: "sms" | "email" | "whatsapp",
  recipients: string[],
  text: string,
  subject: string,
  skipHedgeFunds = false,
  opts: { whatsappTemplate?: WhatsAppTemplate | null; whatsappInWindowReply?: boolean; enforceConsentBasis?: boolean; matchedBuyBoxAlert?: boolean } = {},
): Promise<
  | { fatal: string }
  | { results: RecipientResult[]; sent: number; skipped: number; failed: number }
> {
  // Slice 146 — matched-buyers alerts carry their own consent
  // basis (the buy box opt-ins, verified before this call), so
  // the cash_buyers on-file / consent-basis check does not
  // apply to them. Opt-out, DNC, blocklist, and hedge-fund
  // checks below still run.
  const enforceConsentBasis = opts.enforceConsentBasis !== false && !opts.matchedBuyBoxAlert;
  // The channel recorded on the sms_messages row: WhatsApp
  // sends are channel 'whatsapp' even though they ride the sms
  // job; email stays 'email'; every other SMS provider is
  // channel 'sms'.
  const logChannel = provider === "whatsapp" ? "whatsapp" : channel;
  let optedOut = new Set<string>();
  let hedgeFunds = new Set<string>();
  let whatsappOnFile = new Set<string>();
  // Slice 145 — DNC leads, consented leads, buyer phones,
  // and (one-to-one only) numbers that texted first.
  let dncLeads = new Set<string>();
  let consentedLeads = new Set<string>();
  let buyerPhones = new Set<string>();
  let inboundSenders = new Set<string>();
  // Slice 145 — email opt-outs + buyer emails on file.
  let emailOptedOut = new Set<string>();
  let buyerEmails = new Set<string>();
  if (channel === "sms" || channel === "whatsapp") {
    // WhatsApp checks whatsapp_opt_out; every SMS provider
    // checks sms_opt_out. The two flags are never conflated.
    if (provider === "whatsapp") {
      const check = await getWhatsAppOptedOutPhones(admin, callerId);
      if (check.error) {
        return { fatal: "Could not verify WhatsApp opt-outs, so nothing was sent — try again once the opt-out list reads cleanly." };
      }
      optedOut = check.optedOut;
      // Slice 143 (coordinator integration) — business-initiated
      // WhatsApp sends go only to numbers on file (see
      // getWhatsAppOnFilePhones). In-window replies skip this
      // check: the customer messaged first.
      if (!opts.whatsappInWindowReply) {
        const onFileCheck = await getWhatsAppOnFilePhones(admin, callerId);
        if (onFileCheck.error) {
          return { fatal: "Could not verify your buyer list, so nothing was sent on WhatsApp — try again once the buyer list reads cleanly." };
        }
        whatsappOnFile = onFileCheck.onFile;
      }
    } else {
      const check = await getOptedOutPhones(admin, callerId);
      if (check.error) {
        return { fatal: "Could not verify SMS opt-outs, so nothing was sent — try again once the opt-out list reads cleanly." };
      }
      optedOut = check.optedOut;
    }
    // Slice 145 — DNC leads + consent basis, for every SMS /
    // WhatsApp send (broadcast and one-to-one alike). A
    // lookup error fails closed, same as opt-out.
    const leadCheck = await getLeadConsentPhones(admin, callerId);
    if (leadCheck.error) {
      return { fatal: "Could not verify your do-not-contact leads, so nothing was sent — try again once the lead list reads cleanly." };
    }
    dncLeads = leadCheck.dnc;
    consentedLeads = leadCheck.consented;
    // Slice 146 — the caller's cash_buyers phone set is only
    // needed for the consent-basis / audience check, which
    // matched-buyers alerts skip (their basis is the buy box
    // opt-in). Not fetching it here keeps a matched alert from
    // failing closed on an unrelated table.
    if (enforceConsentBasis) {
      const buyerCheck = await getBuyerPhoneSet(admin, callerId);
      if (buyerCheck.error) {
        return { fatal: "Could not verify your buyer list, so nothing was sent — try again once the buyer list reads cleanly." };
      }
      buyerPhones = buyerCheck.phones;
    }
    // Slice 145 — one-to-one only: a number that texted this
    // wholesaler first is a reply, not a cold send, so it has
    // a consent basis. Broadcasts never use this exemption.
    if (enforceConsentBasis && !skipHedgeFunds) {
      const inboundCheck = await getInboundSenders(admin, callerId);
      if (inboundCheck.error) {
        return { fatal: "Could not verify your inbound messages, so nothing was sent — try again once the inbox reads cleanly." };
      }
      inboundSenders = inboundCheck.senders;
    }
    if (skipHedgeFunds) {
      const typeCheck = await getHedgeFundPhones(admin, callerId);
      if (typeCheck.error) {
        return { fatal: "Could not verify buyer types, so nothing was sent — try again once the buyer list reads cleanly." };
      }
      hedgeFunds = typeCheck.hedgeFunds;
    }
  }
  if (channel === "email") {
    // Slice 145 — email opt-out re-check at send time.
    // A lookup error fails closed; a missing email_opt_out
    // column reads optedOut as empty with the on-file set
    // still read (see getEmailOptOuts).
    const emailCheck = await getEmailOptOuts(admin, callerId);
    if (emailCheck.error) {
      return { fatal: "Could not verify email opt-outs, so nothing was sent — try again once the buyer list reads cleanly." };
    }
    emailOptedOut = emailCheck.optedOut;
    buyerEmails = emailCheck.onFile;
  }

  const results: RecipientResult[] = [];
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  const fromNumber =
    provider === "twilio"
      ? (settings.twilio as NonNullable<CallerSettings["twilio"]>).from
      : provider === "telnyx"
        ? (settings.telnyx as NonNullable<CallerSettings["telnyx"]>).from
        : provider === "httpsms"
          ? (settings.httpsms as NonNullable<CallerSettings["httpsms"]>).from
          : provider === "textbee"
            ? (settings.textbee as NonNullable<CallerSettings["textbee"]>).deviceId ?? null
            : provider === "smsgate"
              ? null
              : provider === "whatsapp"
                ? (settings.whatsapp as NonNullable<CallerSettings["whatsapp"]>).from
                : provider === "resend"
                  ? (settings.resend as NonNullable<CallerSettings["resend"]>).from
                  : provider === "sendgrid"
                    ? (settings.sendgrid as NonNullable<CallerSettings["sendgrid"]>).from
                    : (settings.ses as NonNullable<CallerSettings["ses"]>).from;

  for (const recipient of recipients) {
    if (channel === "sms" || channel === "whatsapp") {
      const check = normalizePhone(recipient);
      if (!check.valid || !check.e164) {
        results.push({ to: recipient, status: "failed", reason: `That phone number fails the format check: ${check.reason}.` });
        failed += 1;
        await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: recipient, from_number: fromNumber, body: text, status: "failed" });
        continue;
      }
      const e164 = check.e164;
      if (optedOut.has(digitsKey(e164))) {
        results.push({ to: recipient, status: "skipped", reason: provider === "whatsapp" ? "This buyer opted out of WhatsApp (STOP) — skipped, never sent." : "This buyer opted out of texts (STOP) — skipped, never sent." });
        skipped += 1;
        await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: e164, from_number: fromNumber, body: text, status: "skipped" });
        continue;
      }
      // Slice 145 — DNC leads: a number on one of the caller's
      // do-not-contact leads is never texted, on any path.
      if (dncLeads.has(digitsKey(e164))) {
        results.push({ to: recipient, status: "skipped", reason: "This number is on your do-not-contact list — skipped, never sent." });
        skipped += 1;
        await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: e164, from_number: fromNumber, body: text, status: "skipped" });
        continue;
      }
      // Slice 145 — platform blocklist, checked per recipient
      // on the hashed phone (same hash /api/check-blocklist
      // uses). A lookup error fails this recipient closed —
      // it is reported failed, never sent unverified.
      {
        const hashed = await sha256Hex(digitsKey(e164));
        const blockCheck = await isBlocklistedPhone(admin, hashed);
        if (blockCheck.error) {
          results.push({ to: recipient, status: "failed", reason: "The blocklist check did not complete, so nothing was sent to this number." });
          failed += 1;
          await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: e164, from_number: fromNumber, body: text, status: "failed" });
          continue;
        }
        if (blockCheck.blocked) {
          results.push({ to: recipient, status: "skipped", reason: "This number is on the do-not-contact blocklist — skipped, never sent." });
          skipped += 1;
          await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: e164, from_number: fromNumber, body: text, status: "skipped" });
          continue;
        }
      }
      // Slice 145 — audience verification (A7) + consent
      // basis (A5). A broadcast goes ONLY to the caller's own
      // cash buyers: any requested number not on file is
      // skipped, never sent. A one-to-one send needs a consent
      // basis on file: a buyer on file, a lead with consent
      // recorded, or a number that texted this wholesaler
      // first (a reply). A pasted number with no record is
      // skipped, never sent. Test sends skip this check (the
      // test goes to the caller's own phone).
      if (enforceConsentBasis) {
        const key = digitsKey(e164);
        if (skipHedgeFunds) {
          if (!buyerPhones.has(key)) {
            results.push({ to: recipient, status: "skipped", reason: "This number is not in your cash buyers — broadcasts go only to your own buyers. Nothing was sent." });
            skipped += 1;
            await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: e164, from_number: fromNumber, body: text, status: "skipped" });
            continue;
          }
        } else if (!buyerPhones.has(key) && !consentedLeads.has(key) && !inboundSenders.has(key)) {
          results.push({ to: recipient, status: "skipped", reason: "This number has no consent on file — it is not one of your cash buyers, not one of your leads with consent recorded, and never texted you first. Nothing was sent." });
          skipped += 1;
          await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: e164, from_number: fromNumber, body: text, status: "skipped" });
          continue;
        }
      }
      // Slice 143 (coordinator integration) — WhatsApp
      // broadcasts go only to numbers on file in the caller's
      // cash buyers. In-window replies are exempt (the customer
      // messaged first). Skipped and logged as skipped, never
      // sent.
      if (provider === "whatsapp" && !opts.whatsappInWindowReply && !whatsappOnFile.has(digitsKey(e164))) {
        results.push({ to: recipient, status: "skipped", reason: "This number is not on file in your cash buyers — WhatsApp broadcasts go only to buyers you have on file. Nothing was sent." });
        skipped += 1;
        await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: e164, from_number: fromNumber, body: text, status: "skipped" });
        continue;
      }
      // Slice 142 — broadcasts only: a hedge fund never receives
      // a deal blast. Skipped and logged as skipped, never sent.
      if (skipHedgeFunds && hedgeFunds.has(digitsKey(e164))) {
        results.push({ to: recipient, status: "skipped", reason: "This buyer is a hedge fund — hedge funds never receive deal blasts." });
        skipped += 1;
        await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: e164, from_number: fromNumber, body: text, status: "skipped" });
        continue;
      }
      // Slice 143 — WhatsApp takes its own branch: the honest
      // template rule is decided per recipient (template, or a
      // verified in-window reply) before anything is sent. A
      // refusal is a per-recipient failure, logged as failed —
      // never silently converted, never sent.
      if (provider === "whatsapp") {
        const wa = await resolveWhatsAppSend(admin, callerId, e164, text, opts);
        if ("refused" in wa) {
          results.push({ to: recipient, status: "failed", reason: wa.refused });
          failed += 1;
          await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: e164, from_number: fromNumber, body: text, status: "failed" });
          continue;
        }
        const waResult = await sendViaWhatsApp(
          settings.whatsapp as NonNullable<CallerSettings["whatsapp"]>,
          e164.replace(/^\+/, ""),
          wa.template,
          wa.text,
        );
        if (waResult.ok) {
          results.push({ to: recipient, status: "sent" });
          sent += 1;
          await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: e164, from_number: fromNumber, body: wa.logBody, status: "sent" });
        } else {
          results.push({ to: recipient, status: "failed", reason: waResult.error || "Send failed." });
          failed += 1;
          await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: e164, from_number: fromNumber, body: wa.logBody, status: "failed" });
        }
        continue;
      }
      const sendResult =
        provider === "twilio"
          ? await sendViaTwilio(settings.twilio as NonNullable<CallerSettings["twilio"]>, e164, text)
          : provider === "telnyx"
            ? await sendViaTelnyx(settings.telnyx as NonNullable<CallerSettings["telnyx"]>, e164, text)
            : provider === "textbee"
              ? await sendViaTextBee(settings.textbee as NonNullable<CallerSettings["textbee"]>, e164, text)
              : provider === "smsgate"
                ? await sendViaSMSGate(settings.smsgate as NonNullable<CallerSettings["smsgate"]>, e164, text)
                : await sendViaHttpSms(settings.httpsms as NonNullable<CallerSettings["httpsms"]>, e164, text);
      if (sendResult.ok) {
        results.push({ to: recipient, status: "sent" });
        sent += 1;
        await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: e164, from_number: fromNumber, body: text, status: "sent" });
      } else {
        results.push({ to: recipient, status: "failed", reason: sendResult.error || "Send failed." });
        failed += 1;
        await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: e164, from_number: fromNumber, body: text, status: "failed" });
      }
    } else {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
        results.push({ to: recipient, status: "failed", reason: "That is not a valid email address." });
        failed += 1;
        await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: recipient, from_number: fromNumber, body: text, status: "failed" });
        continue;
      }
      // Slice 145 — email opt-out + audience, at send time.
      // An opted-out address is skipped and logged as skipped,
      // never sent. A non-test email goes only to a buyer on
      // file in the caller's own cash buyers (test sends are
      // exempt — they go to the caller's own email).
      const emailKey = recipient.trim().toLowerCase();
      if (emailOptedOut.has(emailKey)) {
        results.push({ to: recipient, status: "skipped", reason: "This buyer opted out of email — skipped, never sent." });
        skipped += 1;
        await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: recipient, from_number: fromNumber, body: text, status: "skipped" });
        continue;
      }
      if (enforceConsentBasis && !buyerEmails.has(emailKey)) {
        results.push({ to: recipient, status: "skipped", reason: "This email is not in your cash buyers — email sends go only to your own buyers. Nothing was sent." });
        skipped += 1;
        await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: recipient, from_number: fromNumber, body: text, status: "skipped" });
        continue;
      }
      const sendResult =
        provider === "resend"
          ? await sendViaResend(settings.resend as NonNullable<CallerSettings["resend"]>, recipient, subject, text)
          : provider === "sendgrid"
            ? await sendViaSendGrid(settings.sendgrid as NonNullable<CallerSettings["sendgrid"]>, recipient, subject, text)
            : await sendViaSes(settings.ses as NonNullable<CallerSettings["ses"]>, recipient, subject, text);
      if (sendResult.ok) {
        results.push({ to: recipient, status: "sent" });
        sent += 1;
        await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: recipient, from_number: fromNumber, body: text, status: "sent" });
      } else {
        results.push({ to: recipient, status: "failed", reason: sendResult.error || "Send failed." });
        failed += 1;
        await logMessage(admin, { user_id: callerId, provider, channel: logChannel, to_number: recipient, from_number: fromNumber, body: text, status: "failed" });
      }
    }
  }
  return { results, sent, skipped, failed };
}

// Provider error text, quoted when the provider gives one;
// otherwise the HTTP status. Never invented.
async function providerErrorText(res: Response): Promise<string> {
  const detail = await res.text().catch(() => "");
  let msg = "";
  if (detail) {
    try {
      const parsed = JSON.parse(detail) as unknown;
      if (parsed && typeof parsed === "object") {
        const err = (parsed as { error?: unknown }).error;
        if (typeof err === "string" && err.trim()) msg = err.trim();
        else if (err && typeof err === "object") {
          const m = (err as { message?: unknown }).message;
          if (typeof m === "string" && m.trim()) msg = m.trim();
        }
        if (!msg) {
          const m = (parsed as { message?: unknown }).message;
          if (typeof m === "string" && m.trim()) msg = m.trim();
        }
      }
    } catch {
      msg = detail.slice(0, 200);
    }
  }
  return `The provider refused the request (HTTP ${res.status})${msg ? `: ${msg.slice(0, 200)}` : ""}.`;
}

async function sendViaTwilio(
  s: NonNullable<CallerSettings["twilio"]>,
  to: string,
  body: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(s.sid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${btoa(`${s.sid}:${s.token}`)}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ From: s.from, To: to, Body: body }).toString(),
      },
    );
    if (!res.ok) return { ok: false, error: await providerErrorText(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Twilio request failed." };
  }
}

async function sendViaTelnyx(
  s: NonNullable<CallerSettings["telnyx"]>,
  to: string,
  body: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(TELNYX_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${s.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: s.from, to, text: body }),
    });
    if (!res.ok) return { ok: false, error: await providerErrorText(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Telnyx request failed." };
  }
}

async function sendViaTextBee(
  s: NonNullable<CallerSettings["textbee"]>,
  to: string,
  body: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(TEXTBEE_URL, {
      method: "POST",
      headers: { "x-api-key": s.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        recipients: [to],
        message: body,
        ...(s.deviceId ? { deviceId: s.deviceId } : {}),
      }),
    });
    if (!res.ok) return { ok: false, error: await providerErrorText(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "TextBee request failed." };
  }
}

async function sendViaHttpSms(
  s: NonNullable<CallerSettings["httpsms"]>,
  to: string,
  body: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(HTTPSMS_URL, {
      method: "POST",
      headers: { "x-api-key": s.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ content: body, from: s.from, to }),
    });
    if (!res.ok) return { ok: false, error: await providerErrorText(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "httpSMS request failed." };
  }
}

// --- SMSGate (Slice 143) ----------------------------------------
// POST https://api.sms-gate.app/3rdparty/v1/messages, Basic
// Auth with the wholesaler's own username + password, body
// { textMessage: { text }, phoneNumbers: [E.164], deviceId? }.
// Verified against SMSGate's official docs:
// https://docs.sms-gate.app/features/sending-messages/
// (read 2026-11-29). Texts go out from the wholesaler's own
// Android phone + SIM — there is no SMSGate-owned sender
// number. No skipPhoneValidation is passed: numbers are
// validated to E.164 in this function first. A 2xx answer
// means SMSGate accepted the message for the device; final
// delivery is reported later via the sms:delivered webhook.
async function sendViaSMSGate(
  s: NonNullable<CallerSettings["smsgate"]>,
  to: string,
  body: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(SMSGATE_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${s.username}:${s.password}`)}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        textMessage: { text: body },
        phoneNumbers: [to],
        ...(s.deviceId ? { deviceId: s.deviceId } : {}),
      }),
    });
    if (!res.ok) return { ok: false, error: await providerErrorText(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "SMSGate request failed." };
  }
}

// --- WhatsApp Business Cloud API (Slice 143) --------------------
// POST https://graph.facebook.com/v21.0/{phone-number-id}/
// messages, Bearer system-user access token. Two shapes only:
//   template: { messaging_product: "whatsapp",
//     recipient_type: "individual", to: "<digits, no +>",
//     type: "template", template: { name,
//     language: { code }, components? } }
//   text (in-window reply only): { messaging_product:
//     "whatsapp", recipient_type: "individual", to,
//     type: "text", text: { preview_url: false, body } }
// A 200 with messages[0].id means Meta ACCEPTED the message,
// not that it was delivered — delivery arrives via webhook.
// The `to` number is digits only, no "+": Meta takes the
// number without the plus. resolveWhatsAppSend below decides
// WHICH shape may be used — this function never decides that,
// and never converts free-form text into a template.
async function sendViaWhatsApp(
  s: NonNullable<CallerSettings["whatsapp"]>,
  toDigits: string,
  template: WhatsAppTemplate | null,
  text: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const payload: Record<string, unknown> = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: toDigits,
    };
    if (template) {
      payload.type = "template";
      payload.template = {
        name: template.name,
        language: { code: template.language },
        ...(template.parameters.length > 0
          ? {
              components: [
                {
                  type: "body",
                  parameters: template.parameters.map((p) => ({ type: "text", text: p })),
                },
              ],
            }
          : {}),
      };
    } else {
      payload.type = "text";
      payload.text = { preview_url: false, body: text };
    }
    const res = await fetch(
      `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${encodeURIComponent(s.phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${s.token}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    if (!res.ok) return { ok: false, error: await providerErrorText(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "WhatsApp request failed." };
  }
}

// HONEST TEMPLATE RULE, enforced here (Slice 143): a
// business-initiated WhatsApp message REQUIRES an approved
// Meta template. When the caller passes a template, the send
// is a template message and the log body records the template
// reference (name + language + parameters) — never the
// free-form text as if it had been sent. When the caller
// passes free-form text, it is sent ONLY as a reply inside a
// 24-hour customer-service window VERIFIED against the
// wholesaler's own inbound WhatsApp rows; otherwise the send
// is REFUSED with a clear reason. Free-form text is never
// silently converted into a template.
async function resolveWhatsAppSend(
  admin: ReturnType<typeof createClient>,
  callerId: string,
  e164: string,
  text: string,
  opts: { whatsappTemplate?: WhatsAppTemplate | null; whatsappInWindowReply?: boolean },
): Promise<
  | { refused: string }
  | { template: WhatsAppTemplate | null; text: string; logBody: string }
> {
  if (opts.whatsappTemplate) {
    const t = opts.whatsappTemplate;
    const logBody = `WhatsApp template "${t.name}" (${t.language})${t.parameters.length ? ": " + t.parameters.join(", ") : ""}`;
    return { template: t, text, logBody };
  }
  if (!opts.whatsappInWindowReply) {
    return { refused: WHATSAPP_TEMPLATE_REQUIRED_MESSAGE };
  }
  const open = await hasWhatsAppOpenWindow(admin, callerId, e164);
  if (!open) {
    return {
      refused:
        "WhatsApp free-form text is only allowed inside the 24-hour customer-service window — no WhatsApp message from this number arrived in the last 24 hours, so this was refused. Send an approved Meta template instead (whatsapp_template { name, language }).",
    };
  }
  return { template: null, text, logBody: text };
}

async function sendViaResend(
  s: NonNullable<CallerSettings["resend"]>,
  to: string,
  subject: string,
  body: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(RESEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${s.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: s.from, to: [to], subject, text: body }),
    });
    if (!res.ok) return { ok: false, error: await providerErrorText(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Resend request failed." };
  }
}

async function sendViaSendGrid(
  s: NonNullable<CallerSettings["sendgrid"]>,
  to: string,
  subject: string,
  body: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(SENDGRID_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${s.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: to }] }],
        from: { email: s.from },
        subject,
        content: [{ type: "text/plain", value: body }],
      }),
    });
    if (!res.ok) return { ok: false, error: await providerErrorText(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "SendGrid request failed." };
  }
}

// --- AWS SES SendEmail (SigV4) ---------------------------------
// The caller's ses_access_key_id / secret sign the request with
// HMAC-SHA256 (WebCrypto). No AWS SDK is imported. The IAM scope
// for the SES user is ses:SendEmail + ses:SendRawEmail on the
// verified identity — NOT AmazonSESFullAccess.

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256(key: string | ArrayBuffer, data: string): Promise<ArrayBuffer> {
  const keyData = typeof key === "string" ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey("raw", keyData, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(data));
}

async function sha256Hex(data: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data));
  return hex(digest);
}

async function sendViaSes(
  s: NonNullable<CallerSettings["ses"]>,
  to: string,
  subject: string,
  body: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const host = `email.${s.region}.amazonaws.com`;
    const now = new Date();
    const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const dateStamp = amzDate.slice(0, 8);
    const params = new URLSearchParams();
    params.set("Action", "SendEmail");
    params.set("Version", "2010-12-01");
    params.set("Source", s.from);
    params.set("Destination.ToAddresses.member.1", to);
    params.set("Message.Subject.Data", subject);
    params.set("Message.Body.Text.Data", body);
    const payload = params.toString();
    const payloadHash = await sha256Hex(payload);
    const canonicalHeaders = `host:${host}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = "host;x-amz-date";
    const canonicalRequest = ["POST", "/", "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
    const scope = `${dateStamp}/${s.region}/ses/aws4_request`;
    const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256Hex(canonicalRequest)].join("\n");
    const kDate = await hmacSha256(`AWS4${s.secret}`, dateStamp);
    const kRegion = await hmacSha256(kDate, s.region);
    const kService = await hmacSha256(kRegion, "ses");
    const kSigning = await hmacSha256(kService, "aws4_request");
    const signature = hex(await hmacSha256(kSigning, stringToSign));
    const res = await fetch(`https://${host}/`, {
      method: "POST",
      headers: {
        Authorization: `AWS4-HMAC-SHA256 Credential=${s.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
        "Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
        "X-Amz-Date": amzDate,
      },
      body: payload,
    });
    if (!res.ok) return { ok: false, error: await providerErrorText(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "SES request failed." };
  }
}

// --- Matched-buyers alerts (Slice 146) ------------------------
// Server-computed match alerts. The client passes deal_id +
// event ONLY; everything else is computed here. See the Slice
// 146 header note for the full rules.

const MATCH_ALERT_MAX_RECIPIENTS = 100;
const MATCH_ALERT_DEAL_LINK_BASE = "https://wholesalingos.thefeetwashers.com";

interface MatchedDeal {
  id: string;
  user_id: string;
  city: string | null;
  state: string | null;
  zip: string | null;
  county: string | null;
  property_type: string | null;
  asking_price: number | null;
  arv_low: number | null;
  arv_high: number | null;
  repair_estimate: number | null;
  condition: string | null;
  strategy: string | null;
  close_by: string | null;
  published: boolean;
  status: string | null;
}

const MATCHED_DEAL_SELECT =
  "id, user_id, city, state, zip, county, property_type, asking_price, arv_low, arv_high, repair_estimate, condition, strategy, close_by, published, status";

const matchNum = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const matchStr = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim() : null;
const matchList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

// Load one deal by id. The status column lands with the Slice
// 133 migration (20261117144000); a missing column reads as
// Active (the same defensive read lib/published-deals.ts
// uses), never as a reason to drop a real deal.
async function loadMatchedDeal(
  admin: ReturnType<typeof createClient>,
  dealId: string,
): Promise<{ deal: MatchedDeal | null; error?: string }> {
  try {
    const run = async (withStatus: boolean) => {
      const select = withStatus ? MATCHED_DEAL_SELECT : MATCHED_DEAL_SELECT.replace(", status", "");
      return await admin.from("published_deals").select(select).eq("id", dealId).maybeSingle();
    };
    let { data, error } = await run(true);
    if (error && /status/i.test(error.message || "")) {
      ({ data, error } = await run(false));
    }
    if (error) return { deal: null, error: "The deal could not be read, so nothing was sent — try again once the deal reads cleanly." };
    if (!data) return { deal: null };
    const row = data as Record<string, unknown>;
    return {
      deal: {
        id: typeof row.id === "string" ? row.id : dealId,
        user_id: typeof row.user_id === "string" ? row.user_id : "",
        city: matchStr(row.city),
        state: matchStr(row.state),
        zip: matchStr(row.zip),
        county: matchStr(row.county),
        property_type: matchStr(row.property_type),
        asking_price: matchNum(row.asking_price),
        arv_low: matchNum(row.arv_low),
        arv_high: matchNum(row.arv_high),
        repair_estimate: matchNum(row.repair_estimate),
        condition: matchStr(row.condition),
        strategy: matchStr(row.strategy),
        close_by: matchStr(row.close_by),
        published: row.published === true,
        status: matchStr(row.status),
      },
    };
  } catch {
    return { deal: null, error: "The deal could not be read, so nothing was sent — try again once the deal reads cleanly." };
  }
}

interface MatchedBox extends BuyBoxForMatchPort {
  email_alerts_opt_in: boolean;
  sms_opt_in: boolean;
  buyer_type: string | null;
}

const MATCH_BOX_SELECT =
  "user_id, markets, zip_codes, property_types, min_price, max_price, rehab_tolerance, states, max_arv_pct, min_profit, condition_preferences, strategy_preferences, closing_timeline, email_alerts_opt_in, sms_opt_in, buyer_type";

// Published buy boxes that opted into at least one alert
// channel. The buyer_type column lands with the Slice 142
// migration: if it does not exist yet the lookup retries
// without it and reads every box as no type (nothing can be
// a hedge fund before the column exists — the same precedent
// as the Slice 142 fallback in getHedgeFundPhones). Any OTHER
// lookup error fails closed: an unreadable opt-in list is
// never treated as "nobody opted in" or "everybody opted in".
async function loadMatchedBoxes(
  admin: ReturnType<typeof createClient>,
): Promise<{ boxes: MatchedBox[]; error?: string }> {
  const toBox = (row: Record<string, unknown>): MatchedBox => ({
    user_id: typeof row.user_id === "string" ? row.user_id : "",
    markets: matchList(row.markets),
    zip_codes: matchList(row.zip_codes),
    property_types: matchList(row.property_types),
    min_price: matchNum(row.min_price),
    max_price: matchNum(row.max_price),
    rehab_tolerance: matchStr(row.rehab_tolerance),
    states: matchList(row.states),
    max_arv_pct: matchNum(row.max_arv_pct),
    min_profit: matchNum(row.min_profit),
    condition_preferences: matchList(row.condition_preferences),
    strategy_preferences: matchList(row.strategy_preferences),
    closing_timeline: matchStr(row.closing_timeline),
    email_alerts_opt_in: row.email_alerts_opt_in === true,
    sms_opt_in: row.sms_opt_in === true,
    buyer_type: matchStr(row.buyer_type),
  });
  try {
    let { data, error } = await admin
      .from("wholesaler_buy_boxes")
      .select(MATCH_BOX_SELECT)
      .eq("published", true);
    if (error && /buyer_type/i.test(error.message || "")) {
      const retry = await admin
        .from("wholesaler_buy_boxes")
        .select(MATCH_BOX_SELECT.replace(", buyer_type", ""))
        .eq("published", true);
      if (retry.error) return { boxes: [], error: "Buy boxes could not be read, so nothing was sent — try again once the buy boxes read cleanly." };
      return { boxes: ((retry.data || []) as Record<string, unknown>[]).map(toBox) };
    }
    if (error) return { boxes: [], error: "Buy boxes could not be read, so nothing was sent — try again once the buy boxes read cleanly." };
    return { boxes: ((data || []) as Record<string, unknown>[]).map(toBox) };
  } catch {
    return { boxes: [], error: "Buy boxes could not be read, so nothing was sent — try again once the buy boxes read cleanly." };
  }
}

function matchAlertMoney(n: number | null | undefined): string | null {
  return n == null ? null : `$${Math.round(n).toLocaleString()}`;
}

// Alert copy, both channels, same content: city/state/ZIP +
// property type + price range only — NEVER a street address
// (published_deals carries none). Asking price and ARV only
// when the wholesaler typed them (omitted when unset, never
// guessed). Price-drop shows old → new, both typed numbers.
// Plus the deal link so the buyer can open it. NO invite link
// — the recipient is already a registered buyer. Stopping is
// the /vip opt-in toggle (one tap); there is no STOP-by-text
// for buy-box alerts in this slice, and the message says so
// instead of claiming otherwise.
function buildMatchAlertMessage(
  deal: MatchedDeal,
  event: "published" | "price-drop",
  oldPrice: number | null,
  newPrice: number | null,
): string {
  const lines: string[] = [];
  const place = [deal.city || "", deal.state || "", deal.zip || ""]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" ");
  const headline = event === "price-drop" ? "Price drop" : "New wholesale deal";
  lines.push(place ? `${headline} — ${place}` : headline);
  if (deal.property_type) lines.push(`Property type: ${deal.property_type}`);
  if (event === "price-drop") {
    lines.push(`Asking: ${matchAlertMoney(oldPrice)} → ${matchAlertMoney(newPrice)}`);
  } else {
    const asking = matchAlertMoney(newPrice ?? deal.asking_price);
    if (asking) lines.push(`Asking: ${asking}`);
  }
  const arvLow = matchAlertMoney(deal.arv_low);
  const arvHigh = matchAlertMoney(deal.arv_high);
  if (arvLow && arvHigh && arvLow !== arvHigh) lines.push(`ARV: ${arvLow}–${arvHigh}`);
  else if (arvHigh) lines.push(`ARV: ${arvHigh}`);
  else if (arvLow) lines.push(`ARV: ${arvLow}`);
  lines.push(`View the deal: ${MATCH_ALERT_DEAL_LINK_BASE}/deals/${deal.id}`);
  lines.push("To stop these alerts, turn off deal alerts in your buy box on the VIP page.");
  return lines.join("\n");
}

function matchAlertSubject(
  deal: MatchedDeal,
  event: "published" | "price-drop",
): string {
  const place = [deal.city || "", deal.state || "", deal.zip || ""]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" ");
  const label = place || "a wholesale deal";
  return event === "price-drop" ? `Price drop — ${label}` : `New wholesale deal — ${label}`;
}

async function handleMatchedBuyers(
  admin: ReturnType<typeof createClient>,
  callerId: string,
  body: Record<string, unknown> | null,
): Promise<Response> {
  // Test sends never use this audience.
  if (body?.test === true) {
    return json({ success: false, error: "Test sends do not use the matched-buyers audience." }, 400);
  }
  const dealId =
    typeof body?.deal_id === "string" && body.deal_id.trim()
      ? body.deal_id.trim()
      : typeof body?.dealId === "string"
        ? body.dealId.trim()
        : "";
  const eventRaw = typeof body?.event === "string" ? body.event.trim() : "";
  if (!dealId) {
    return json({ success: false, error: "deal_id is required for the matched-buyers audience." }, 400);
  }
  if (eventRaw !== "published" && eventRaw !== "price-drop") {
    return json({ success: false, error: "event must be 'published' or 'price-drop' for the matched-buyers audience." }, 400);
  }
  const event = eventRaw as "published" | "price-drop";
  const oldPrice = matchNum(body?.old_price);
  const newPrice = matchNum(body?.new_price);
  if (event === "price-drop") {
    if (oldPrice == null || newPrice == null) {
      return json({ success: false, error: "A price-drop alert needs both old_price and new_price — both typed numbers. Nothing was sent." }, 400);
    }
    // Defense in depth: the caller checks the direction before
    // invoking, and this function refuses a non-drop too —
    // never trust the caller on the direction.
    if (!(newPrice < oldPrice)) {
      return json({ success: false, error: "A price-drop alert needs new_price lower than old_price — this price did not drop. Nothing was sent." }, 400);
    }
  }

  // Same encryption gate as the generic path: without
  // MSG_ENCRYPTION_KEY no provider secret can be decrypted,
  // so nothing can send. Fail closed as NOT_CONFIGURED.
  if (!readEnvVar("MSG_ENCRYPTION_KEY")) {
    return notConfigured("message encryption is not configured on this project yet (MSG_ENCRYPTION_KEY is missing) — provider secrets cannot be read until it is set.");
  }

  // 1. The caller must own the deal, and the deal must be
  // published + Active. Anything else is an honest error and
  // nothing is sent.
  const { deal, error: dealError } = await loadMatchedDeal(admin, dealId);
  if (dealError) return json({ success: false, error: dealError }, 503);
  if (!deal) return json({ success: false, error: "That deal was not found. Nothing was sent." }, 404);
  if (deal.user_id !== callerId) {
    return json({ success: false, error: "That deal is not yours — only the deal owner can alert buyers about it. Nothing was sent." }, 403);
  }
  if (deal.published !== true) {
    return json({ success: false, error: "That deal is not published — alerts go out only for published deals. Nothing was sent." }, 400);
  }
  const dealStatus = (deal.status || "Active").trim();
  if (dealStatus !== "Active") {
    return json({ success: false, error: `That deal is ${dealStatus} — alerts go out only while a deal is Active. Nothing was sent.` }, 400);
  }

  // 2. Candidate boxes: published, opted into email and/or SMS
  // alerts, not the deal owner's own, never a hedge fund.
  const { boxes, error: boxesError } = await loadMatchedBoxes(admin);
  if (boxesError) return json({ success: false, error: boxesError }, 503);
  const candidates = boxes.filter(
    (b) =>
      b.user_id &&
      b.user_id !== callerId &&
      b.buyer_type !== "hedge_fund" &&
      (b.email_alerts_opt_in === true || b.sms_opt_in === true),
  );
  const dealForMatch: DealForMatchPort = {
    county: deal.county,
    zip: deal.zip,
    property_type: deal.property_type,
    asking_price: event === "price-drop" ? newPrice : deal.asking_price,
    condition: deal.condition,
    state: deal.state,
    arv_low: deal.arv_low,
    arv_high: deal.arv_high,
    repair_estimate: deal.repair_estimate,
    strategy: deal.strategy,
    close_by: deal.close_by,
  };
  const matchedAll = candidates.filter((b) => dealMatchesBuyBoxPort(dealForMatch, b));
  const capped = matchedAll.length > MATCH_ALERT_MAX_RECIPIENTS;
  const matched = matchedAll.slice(0, MATCH_ALERT_MAX_RECIPIENTS);
  if (capped) {
    console.log(`[send-buyer-blast] matched-buyers cap hit: ${matchedAll.length} matched buyers for deal ${dealId}, alerting the first ${MATCH_ALERT_MAX_RECIPIENTS} only.`);
  }
  const emptyBuyBoxMatches = matched.filter((b) => isEmptyBuyBoxPort(b)).length;
  if (matched.length === 0) {
    return json({
      success: true,
      mode: "matched-buyers",
      audience: "matched-buyers",
      dealId,
      event,
      sent: 0,
      skipped: 0,
      failed: 0,
      matched: 0,
      emptyBuyBoxMatches: 0,
      capped: false,
      results: [],
    });
  }

  // 3. Resolve contacts via service-role profiles reads — the
  // browser cannot read another buyer's profiles row
  // (owner-only RLS), so this MUST happen here. Email + phone
  // on profiles; the VIP contact phone (contact_phone) is
  // used only when the account phone is blank — same table,
  // never another table's contact, never guessed. No contact
  // for a channel = skip + report with reason.
  const ids = [...new Set(matched.map((b) => b.user_id))];
  let profileRows: { id?: unknown; email?: unknown; phone?: unknown; contact_phone?: unknown }[];
  try {
    const { data, error } = await admin
      .from("profiles")
      .select("id, email, phone, contact_phone")
      .in("id", ids);
    if (error) {
      return json({ success: false, error: "Buyer contact details could not be read, so nothing was sent — try again once the buyer list reads cleanly." }, 503);
    }
    profileRows = (data || []) as { id?: unknown; email?: unknown; phone?: unknown; contact_phone?: unknown }[];
  } catch {
    return json({ success: false, error: "Buyer contact details could not be read, so nothing was sent — try again once the buyer list reads cleanly." }, 503);
  }
  const contactById = new Map<string, { email: string; phone: string }>();
  for (const row of profileRows) {
    if (typeof row.id !== "string") continue;
    const email = typeof row.email === "string" ? row.email.trim() : "";
    const phone = typeof row.phone === "string" ? row.phone.trim() : "";
    const contactPhone = typeof row.contact_phone === "string" ? row.contact_phone.trim() : "";
    contactById.set(row.id, { email, phone: phone || contactPhone });
  }

  // 4. Consent re-check at send time: re-read the opt-in
  // flags for the matched boxes. A flag that flipped off
  // since matching means skip + log. A box that cannot be
  // re-read fails closed for that buyer (skip, never send
  // on an unverified flag).
  let optById = new Map<string, { email: boolean; sms: boolean }>();
  try {
    const { data, error } = await admin
      .from("wholesaler_buy_boxes")
      .select("user_id, email_alerts_opt_in, sms_opt_in")
      .in("user_id", ids);
    if (error) {
      return json({ success: false, error: "Buy-box alert opt-ins could not be re-checked, so nothing was sent — try again once the buy boxes read cleanly." }, 503);
    }
    for (const row of (data || []) as { user_id?: unknown; email_alerts_opt_in?: unknown; sms_opt_in?: unknown }[]) {
      if (typeof row.user_id !== "string") continue;
      optById.set(row.user_id, {
        email: row.email_alerts_opt_in === true,
        sms: row.sms_opt_in === true,
      });
    }
  } catch {
    return json({ success: false, error: "Buy-box alert opt-ins could not be re-checked, so nothing was sent — try again once the buy boxes read cleanly." }, 503);
  }

  // 5. Build the per-channel recipient lists and the pre-send
  // skips (opt-in flipped off, or no contact on file for the
  // channel). A pre-send skip WITH an address on file is
  // logged to sms_messages below (opt-in flipped off); a skip
  // with NO address has nothing to log against, so it is
  // reported in the response results list (and the function
  // log) instead of a junk log row.
  const text = buildMatchAlertMessage(deal, event, oldPrice, newPrice);
  const subject = matchAlertSubject(deal, event);
  const smsRecipients: string[] = [];
  const emailRecipients: string[] = [];
  const seenSms = new Set<string>();
  const seenEmail = new Set<string>();
  const preSendResults: RecipientResult[] = [];
  const loggableSkips: { channel: string; to_number: string }[] = [];
  for (const box of matched) {
    const contact = contactById.get(box.user_id);
    const opt = optById.get(box.user_id);
    if (!opt) {
      preSendResults.push({ to: box.user_id, status: "skipped", reason: "This buyer's alert opt-ins could not be re-checked — skipped, never sent." });
      continue;
    }
    if (box.email_alerts_opt_in) {
      if (!opt.email) {
        preSendResults.push({ to: contact?.email || box.user_id, status: "skipped", reason: "Email alerts were turned off for this buyer since matching — skipped, never sent." });
        if (contact?.email) loggableSkips.push({ channel: "email", to_number: contact.email });
      } else if (!contact?.email) {
        preSendResults.push({ to: box.user_id, status: "skipped", reason: "No email on file for this buyer — skipped, never sent." });
      } else {
        const key = contact.email.trim().toLowerCase();
        if (!seenEmail.has(key)) {
          seenEmail.add(key);
          emailRecipients.push(contact.email);
        }
      }
    }
    if (box.sms_opt_in) {
      if (!opt.sms) {
        preSendResults.push({ to: contact?.phone || box.user_id, status: "skipped", reason: "SMS alerts were turned off for this buyer since matching — skipped, never sent." });
        if (contact?.phone) loggableSkips.push({ channel: "sms", to_number: contact.phone });
      } else if (!contact?.phone) {
        preSendResults.push({ to: box.user_id, status: "skipped", reason: "No phone on file for this buyer — skipped, never sent." });
      } else {
        const key = digitsKey(contact.phone);
        if (!seenSms.has(key)) {
          seenSms.add(key);
          smsRecipients.push(contact.phone);
        }
      }
    }
  }

  // 6. Resolve the CALLER's providers BEFORE sending anything,
  // so a needed channel with no provider aborts the whole run
  // and nothing goes out. Only channels with recipients need
  // a provider; a channel with nobody to reach does not block
  // the other. A picked provider that is not fully keyed
  // answers NOT_CONFIGURED — never a silent switch.
  const settings = await getCallerSettings(admin, callerId);
  const smsKeyed = [
    settings.twilio ? "twilio" : null,
    settings.telnyx ? "telnyx" : null,
    settings.textbee ? "textbee" : null,
    settings.httpsms ? "httpsms" : null,
    settings.smsgate ? "smsgate" : null,
  ].filter((x): x is string => x !== null);
  const emailKeyed = [
    settings.resend ? "resend" : null,
    settings.sendgrid ? "sendgrid" : null,
    settings.ses ? "ses" : null,
  ].filter((x): x is string => x !== null);
  const smsProvider = smsRecipients.length > 0 ? chooseProvider(settings.smsProviderPref, smsKeyed) : null;
  const emailProvider = emailRecipients.length > 0 ? chooseProvider(settings.emailProviderPref, emailKeyed) : null;
  if (smsRecipients.length > 0 && !smsProvider) {
    if (settings.smsProviderPref) {
      return notConfigured(`You picked ${settings.smsProviderPref} for SMS, but it is not fully keyed — ${providerMissingDetail(settings.smsProviderPref)}`);
    }
    return notConfigured("No SMS provider is fully keyed for this account — Twilio, Telnyx, TextBee, httpSMS, or SMSGate can send once fully keyed in My Providers.");
  }
  if (emailRecipients.length > 0 && !emailProvider) {
    if (settings.emailProviderPref) {
      return notConfigured(`You picked ${settings.emailProviderPref} for email, but it is not fully keyed — ${providerMissingDetail(settings.emailProviderPref)}`);
    }
    return notConfigured("No email provider is fully keyed for this account — Resend, SendGrid, or SES can send once fully keyed in My Providers.");
  }

  // Log the opt-in-flipped skips now that the real providers
  // are known. A channel with no recipients has no provider —
  // its flipped-off skips stay in the response results list
  // only (nothing to log a provider against, and no provider
  // row to invent).
  for (const skip of loggableSkips) {
    const provider = skip.channel === "email" ? emailProvider : smsProvider;
    if (!provider) continue;
    const fromNumber =
      provider === "twilio"
        ? (settings.twilio as NonNullable<CallerSettings["twilio"]>).from
        : provider === "telnyx"
          ? (settings.telnyx as NonNullable<CallerSettings["telnyx"]>).from
          : provider === "httpsms"
            ? (settings.httpsms as NonNullable<CallerSettings["httpsms"]>).from
            : provider === "textbee"
              ? (settings.textbee as NonNullable<CallerSettings["textbee"]>).deviceId ?? null
              : provider === "smsgate"
                ? null
                : provider === "resend"
                  ? (settings.resend as NonNullable<CallerSettings["resend"]>).from
                  : provider === "sendgrid"
                    ? (settings.sendgrid as NonNullable<CallerSettings["sendgrid"]>).from
                    : (settings.ses as NonNullable<CallerSettings["ses"]>).from;
    await logMessage(admin, { user_id: callerId, provider, channel: skip.channel, to_number: skip.to_number, from_number: fromNumber, body: text, status: "skipped" });
  }

  // 7. Send each channel through sendChannel (skipHedgeFunds
  // true — a deal alert never goes to a hedge fund, re-checked
  // at send time; matchedBuyBoxAlert true — the consent basis
  // is the buy box opt-in verified above, not cash_buyers
  // membership). Opt-out, DNC leads, the platform blocklist,
  // and the hedge-fund re-check still apply inside.
  const allResults: RecipientResult[] = [...preSendResults];
  let sent = 0;
  let skipped = preSendResults.length;
  let failed = 0;
  const providersUsed: string[] = [];
  if (smsRecipients.length > 0) {
    providersUsed.push(smsProvider as string);
    const outcome = await sendChannel(admin, callerId, settings, smsProvider as string, "sms", smsRecipients, text, "", true, { matchedBuyBoxAlert: true });
    if ("fatal" in outcome) {
      return json({ success: false, error: outcome.fatal, sent, skipped, failed, results: allResults }, 503);
    }
    allResults.push(...outcome.results);
    sent += outcome.sent;
    skipped += outcome.skipped;
    failed += outcome.failed;
  }
  if (emailRecipients.length > 0) {
    providersUsed.push(emailProvider as string);
    const outcome = await sendChannel(admin, callerId, settings, emailProvider as string, "email", emailRecipients, text, subject, true, { matchedBuyBoxAlert: true });
    if ("fatal" in outcome) {
      return json({ success: false, error: outcome.fatal, sent, skipped, failed, results: allResults }, 503);
    }
    allResults.push(...outcome.results);
    sent += outcome.sent;
    skipped += outcome.skipped;
    failed += outcome.failed;
  }

  return json({
    success: true,
    mode: "matched-buyers",
    audience: "matched-buyers",
    dealId,
    event,
    provider: providersUsed[0] ?? null,
    providers: providersUsed,
    sent,
    skipped,
    failed,
    matched: matched.length,
    matchedTotal: matchedAll.length,
    emptyBuyBoxMatches,
    capped,
    results: allResults,
  });
}

type RecipientResult = { to: string; status: "sent" | "skipped" | "failed"; reason?: string };

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    if (!supabaseUrl || !serviceKey || !anonKey) {
      return json({ success: false, error: "Buyer blast service is not configured on this project." }, 500);
    }

    // Caller check: verify the JWT Supabase passes on invoke.
    // The token is resolved with getUser(token) — never a
    // user_id from the request body (there is no such field).
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.toLowerCase().startsWith("bearer ")) {
      return json({ success: false, error: "Sign in required." }, 401);
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      return json({ success: false, error: "Sign in required." }, 401);
    }
    const authed = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await authed.auth.getUser(token);
    const caller = userData?.user;
    if (userError || !caller) {
      return json({ success: false, error: "Sign in required." }, 401);
    }

    const body = (await req.json().catch(() => null)) as {
      channel?: unknown;
      to?: unknown;
      to_number?: unknown;
      to_numbers?: unknown;
      audience?: unknown;
      deal_id?: unknown;
      event?: unknown;
      old_price?: unknown;
      new_price?: unknown;
      subject?: unknown;
      body?: unknown;
      dealId?: unknown;
      test?: unknown;
      test_email?: unknown;
      test_phone?: unknown;
      whatsapp_template?: unknown;
      whatsapp_in_window_reply?: unknown;
      provider?: unknown;
      template_name?: unknown;
      template_language?: unknown;
      template_parameters?: unknown;
    } | null;

    // Slice 143 — WhatsApp template, parsed once for the whole
    // request. A malformed template is a 400 before anything
    // is resolved or sent.
    const waParse = parseWhatsAppTemplateFromBody(body);
    if (waParse.error) return json({ success: false, error: waParse.error }, 400);
    const whatsappTemplate = waParse.template;
    const whatsappInWindowReply = body?.whatsapp_in_window_reply === true;
    // Slice 143 — per-send provider name from the browser
    // callers (they pass the picked provider with every send).
    // It only ever selects among the CALLER's own fully-keyed
    // providers (resolved below); an unknown name is a 400.
    // 'whatsapp' here means the WhatsApp channel, not an SMS
    // provider — WhatsApp is a separate channel gated by
    // whatsapp_enabled (see the header).
    const bodyProvider = typeof body?.provider === "string" ? body.provider.trim() : "";
    const knownProviders = [...SMS_PROVIDERS, ...EMAIL_PROVIDERS, "whatsapp"];
    if (bodyProvider && !(knownProviders as readonly string[]).includes(bodyProvider)) {
      return json({ success: false, error: `Unknown provider '${bodyProvider}'.` }, 400);
    }
    const wantsWhatsApp = body?.channel === "whatsapp" || bodyProvider === "whatsapp";

    // Slice 146 — matched-buyers audience: server-computed
    // match alerts (see handleMatchedBuyers). The client passes
    // deal_id + event only; the server verifies ownership,
    // matches, resolves contacts, and sends. This branches
    // before the generic jobs path, which requires a channel
    // and an explicit recipient list — neither exists here —
    // and before the test path, which never uses this audience.
    if (body?.audience === "matched-buyers") {
      const matchedAdmin = createClient(supabaseUrl, serviceKey);
      return await handleMatchedBuyers(matchedAdmin, caller.id, body);
    }

    // Recipient shapes the app actually sends (all human-click
    // only): `to` as one string or a list, `to_number` for one
    // recipient (BatchBlaster / SmsInbox reply, one invoke
    // each), `to_numbers` with audience 'my-buyers' for a
    // broadcast (CashBuyersDealBlast). The explicit list is
    // always used — and the server re-checks opt-out, DNC
    // leads, the blocklist, and the consent basis at send time.
    // Slice 142: for the 'my-buyers' broadcast the server
    // ALSO re-checks buyer_type at send time and skips
    // hedge-fund rows. Slice 145: for that audience the server
    // ALSO intersects the requested numbers with the caller's
    // OWN cash_buyers phones and skips any number not on file
    // — the audience marker is enforced, not a comment.
    const collectRecipients = (): string[] => {
      const raw: unknown[] = [];
      if (typeof body?.to === "string") raw.push(body.to);
      else if (Array.isArray(body?.to)) raw.push(...body.to);
      if (typeof body?.to_number === "string") raw.push(body.to_number);
      if (Array.isArray(body?.to_numbers)) raw.push(...body.to_numbers);
      return [...new Set(raw.filter((t): t is string => typeof t === "string" && t.trim() !== "").map((t) => t.trim()))];
    };

    // Jobs: one per channel to send on. Normal mode is a single
    // channel job. Test mode ({ test: true, test_phone?,
    // test_email? } — My Providers "Send Test") is one job per
    // test destination, to the CALLER's own phone/email only,
    // through the same provider gates as a real send.
    const isTest = body?.test === true;
    const dealId = typeof body?.dealId === "string" ? body.dealId.trim() : "";
    // Slice 142 — the 'my-buyers' audience marks a deal-blast
    // broadcast (CashBuyersDealBlast). Only that audience gets
    // the send-time hedge-fund re-check: a deal blast never goes
    // to a hedge fund. One-to-one sends and test sends are not
    // deal blasts and are not type-checked.
    const isBroadcast = !isTest && body?.audience === "my-buyers";
    const jobs: { channel: "sms" | "email" | "whatsapp"; recipients: string[]; text: string; subject: string; whatsappTemplate: WhatsAppTemplate | null; whatsappInWindowReply: boolean; bodyProvider: string | null }[] = [];
    if (isTest) {
      const testPhone = typeof body?.test_phone === "string" ? body.test_phone.trim() : "";
      const testEmail = typeof body?.test_email === "string" ? body.test_email.trim() : "";
      if (!testPhone && !testEmail) {
        return json({ success: false, error: "A test needs a test_phone or a test_email." }, 400);
      }
      if (testPhone) {
        jobs.push({ channel: wantsWhatsApp ? "whatsapp" : "sms", recipients: [testPhone], text: "WholesalingOS test — your own SMS provider is connected.", subject: "", whatsappTemplate, whatsappInWindowReply, bodyProvider: bodyProvider || null });
      }
      if (testEmail) {
        jobs.push({ channel: "email", recipients: [testEmail], text: "WholesalingOS test — your own email provider is connected.", subject: "WholesalingOS test email", whatsappTemplate, whatsappInWindowReply, bodyProvider: bodyProvider || null });
      }
    } else {
      const channel = body?.channel === "email" ? "email" : body?.channel === "whatsapp" || bodyProvider === "whatsapp" ? "whatsapp" : body?.channel === "sms" ? "sms" : "";
      const toList = collectRecipients();
      const text = typeof body?.body === "string" ? body.body.trim() : "";
      const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
      if (!channel) return json({ success: false, error: "channel must be 'sms', 'email', or 'whatsapp'." }, 400);
      if (toList.length === 0) return json({ success: false, error: "Give at least one recipient (to, to_number, or to_numbers)." }, 400);
      if (!text) return json({ success: false, error: "body is required." }, 400);
      if (channel === "email" && !subject) {
        return json({ success: false, error: "subject is required for email." }, 400);
      }
      jobs.push({ channel, recipients: toList, text, subject, whatsappTemplate, whatsappInWindowReply, bodyProvider: bodyProvider || null });
    }

    const admin = createClient(supabaseUrl, serviceKey);

    // Slice 143 — without MSG_ENCRYPTION_KEY no provider
    // secret can be decrypted, so nothing can send. Fail
    // closed as NOT_CONFIGURED — never a plaintext fallback.
    if (!Deno.env.get("MSG_ENCRYPTION_KEY")) {
      return notConfigured("message encryption is not configured on this project yet (MSG_ENCRYPTION_KEY is missing) — provider secrets cannot be read until it is set.");
    }

    // BYOK: resolve the CALLER's own provider keys. No global
    // secret exists — until the caller adds their own provider
    // keys in My Providers, every provider is null and the
    // function answers NOT_CONFIGURED and sends NOTHING.
    const settings = await getCallerSettings(admin, caller.id);
    const smsKeyed = [
      settings.twilio ? "twilio" : null,
      settings.telnyx ? "telnyx" : null,
      settings.textbee ? "textbee" : null,
      settings.httpsms ? "httpsms" : null,
      settings.smsgate ? "smsgate" : null,
    ].filter((x): x is string => x !== null);
    const emailKeyed = [
      settings.resend ? "resend" : null,
      settings.sendgrid ? "sendgrid" : null,
      settings.ses ? "ses" : null,
    ].filter((x): x is string => x !== null);

    // Resolve one provider per job channel BEFORE sending
    // anything, honouring the caller's picked provider — so a
    // NOT_CONFIGURED job can never follow a send that already
    // went out. A picked provider that is not fully keyed
    // answers NOT_CONFIGURED with the missing piece named —
    // never a silent switch to another provider.
    const providersUsed: string[] = [];
    for (const job of jobs) {
      // WhatsApp is a separate channel, not an SMS provider
      // pick: it sends only when fully keyed AND the
      // whatsapp_enabled toggle is on. Either failure is
      // NOT_CONFIGURED — never a silent switch to SMS.
      if (job.channel === "whatsapp") {
        if (!settings.whatsapp) {
          return notConfigured(`WhatsApp is not fully keyed for this account — ${providerMissingDetail("whatsapp")}`);
        }
        if (!settings.whatsapp.enabled) {
          return notConfigured("WhatsApp is turned off for this account — turn it on in My Providers first. Nothing was sent.");
        }
        providersUsed.push("whatsapp");
        continue;
      }
      // A per-send provider name in the body wins over the
      // stored preference for THIS send only — it still only
      // ever selects among the caller's own fully-keyed
      // providers, and a named-but-unkeyed provider answers
      // NOT_CONFIGURED, never a silent switch.
      const pref = job.channel === "sms"
        ? (job.bodyProvider && (SMS_PROVIDERS as readonly string[]).includes(job.bodyProvider) ? job.bodyProvider : settings.smsProviderPref)
        : settings.emailProviderPref;
      const keyed = job.channel === "sms" ? smsKeyed : emailKeyed;
      const provider = chooseProvider(pref, keyed);
      if (!provider) {
        if (pref) {
          return notConfigured(`You picked ${pref} for ${job.channel}, but it is not fully keyed — ${providerMissingDetail(pref)}`);
        }
        return notConfigured(
          job.channel === "sms"
            ? "No SMS provider is fully keyed for this account — Twilio, Telnyx, TextBee, httpSMS, or SMSGate can send once fully keyed in My Providers."
            : "No email provider is fully keyed for this account — Resend, SendGrid, or SES can send once fully keyed in My Providers.",
        );
      }
      providersUsed.push(provider);
    }

    const allResults: RecipientResult[] = [];
    let sent = 0;
    let skipped = 0;
    let failed = 0;
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      const provider = providersUsed[i];
      // Slice 145 — test sends are exempt from the
      // consent-basis / on-file check only (the test goes to
      // the caller's own phone/email); DNC, blocklist, and
      // opt-out still apply inside sendChannel.
      const outcome = await sendChannel(admin, caller.id, settings, provider, job.channel, job.recipients, job.text, job.subject, isBroadcast, { whatsappTemplate: job.whatsappTemplate, whatsappInWindowReply: job.whatsappInWindowReply, enforceConsentBasis: !isTest });
      if ("fatal" in outcome) {
        return json({ success: false, error: outcome.fatal }, 503);
      }
      allResults.push(...outcome.results);
      sent += outcome.sent;
      skipped += outcome.skipped;
      failed += outcome.failed;
    }

    return json({
      success: true,
      mode: isTest ? "test" : "sent",
      provider: providersUsed[0] ?? null,
      providers: providersUsed,
      ...(jobs.length === 1 ? { channel: jobs[0].channel } : {}),
      ...(dealId ? { dealId } : {}),
      sent,
      skipped,
      failed,
      results: allResults,
    });
  } catch (e) {
    return json({ success: false, error: e instanceof Error ? e.message : "Buyer blast failed." }, 500);
  }
});
