// Slice 134 — send-invite-blast Edge Function.
//
// FILE ONLY, NOT DEPLOYED, NOT LIVE. Deploying is an OWNER step,
// never done by this file:
//   supabase functions deploy send-invite-blast
// (deployed with the default JWT verification — verify_jwt is ON.
// Do NOT deploy with --no-verify-jwt: this function sends on a
// wholesaler's own paid provider accounts and must only ever run
// for a signed-in caller.)
// Until then this file is written, NOT deployed, and NOT live.
// Do not claim otherwise, and never report a send that did not
// happen.
//
// WHAT IT IS: the same dispatcher pattern as send-buyer-blast,
// for buyer INVITES (not deal blasts): a wholesaler taps Send in
// the app and each listed buyer gets one invite message carrying
// the app's BuyerInviteLink URL. HUMAN-CLICK ONLY — it is never
// triggered by a signup, a deal insert, or any other event:
// there is no database trigger, no insert hook, and no scheduled
// job that calls it.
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
// the request body (the body carries only { channel, to /
// to_number / to_numbers, inviteUrl, message? } — there is no
// user_id field to trust). Only the caller's OWN keys and OWN
// buyers are ever touched.
//
// THE INVITE URL comes from the caller in the body (the app's
// BuyerInviteLink) — it is NEVER invented here. If the caller
// supplies a message that does not already contain the URL, the
// URL is appended on its own line so the invite actually lands;
// if no message is supplied, a short default carrying the URL is
// used. The URL itself is never altered, shortened, or guessed.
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
//     from_number.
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
// body parameters) in the send payload as `whatsapp_template`
// (or the flat `template_name` / `template_language` fields);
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
// out". Email opt-out does not apply here: invitees are new people
// by definition, not existing buyers — there is no opt-out record
// to check. Once they register, cash_buyers.email_opt_out governs
// later blasts.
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
// BODY SHAPES: { channel, to: string[] | string, inviteUrl,
// message? } — `to` may also be given as `to_number` (one
// recipient) or `to_numbers` (a list), the same recipient
// shapes send-buyer-blast accepts. Slice 143: the body may
// also carry `provider` (per-send provider name), a WhatsApp
// template (`whatsapp_template` object or the flat
// `template_name` / `template_language` fields), and/or
// `whatsapp_in_window_reply: true` — see send-buyer-blast
// for the template rule.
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
// sms_messages.channel column and the webhook secret columns
// (WhatsApp app secret / verify token, SMSGate signing key)
// are NOT in the Slice 143 migration as written — see
// sms-inbound for how each channel behaves until they are
// added.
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

// Log one outbound send/skip to public.sms_messages. The
// browser must NOT double-log. Columns are the migration
// 20261119140000 set — user_id, direction, provider, channel
// (Slice 143 — 'sms' | 'whatsapp' | 'email'; the column does
// not exist until a later migration adds it, so the insert is
// retried without it when the column is missing, and the row
// still lands), to_number, from_number, body, status. A failed
// insert is written to the function log only — it never
// changes the reported result.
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
        // Pre-channel-column database: retry without the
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
        if (retryError) console.log("[send-invite-blast] sms_messages insert failed — send result stands, log row lost:", retryError.message);
        return;
      }
      console.log("[send-invite-blast] sms_messages insert failed — send result stands, log row lost:", error.message);
    }
  } catch (e) {
    console.log("[send-invite-blast] sms_messages insert threw — send result stands, log row lost:", e instanceof Error ? e.message : "unknown");
  }
}

// Send one channel's recipients through one provider: SMS
// opt-out re-check first (fail closed on lookup error), then
// one provider call per recipient with per-recipient results.
// Returns a fatal error string when nothing may be sent at all
// (opt-out list unreadable) instead of results.
async function sendChannel(
  admin: ReturnType<typeof createClient>,
  callerId: string,
  settings: CallerSettings,
  provider: string,
  channel: "sms" | "email" | "whatsapp",
  recipients: string[],
  text: string,
  subject: string,
  opts: { whatsappTemplate?: WhatsAppTemplate | null; whatsappInWindowReply?: boolean } = {},
): Promise<
  | { fatal: string }
  | { results: RecipientResult[]; sent: number; skipped: number; failed: number }
> {
  // The channel recorded on the sms_messages row: WhatsApp
  // sends are channel 'whatsapp' even though they ride the sms
  // job; email stays 'email'; every other SMS provider is
  // channel 'sms'.
  const logChannel = provider === "whatsapp" ? "whatsapp" : channel;
  let optedOut = new Set<string>();
  if (channel === "sms" || channel === "whatsapp") {
    // WhatsApp checks whatsapp_opt_out; every SMS provider
    // checks sms_opt_out. The two flags are never conflated.
    if (provider === "whatsapp") {
      const check = await getWhatsAppOptedOutPhones(admin, callerId);
      if (check.error) {
        return { fatal: "Could not verify WhatsApp opt-outs, so nothing was sent — try again once the opt-out list reads cleanly." };
      }
      optedOut = check.optedOut;
    } else {
      const check = await getOptedOutPhones(admin, callerId);
      if (check.error) {
        return { fatal: "Could not verify SMS opt-outs, so nothing was sent — try again once the opt-out list reads cleanly." };
      }
      optedOut = check.optedOut;
    }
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
      return json({ success: false, error: "Invite blast service is not configured on this project." }, 500);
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
      inviteUrl?: unknown;
      message?: unknown;
      provider?: unknown;
      whatsapp_template?: unknown;
      whatsapp_in_window_reply?: unknown;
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
    const channel = body?.channel === "email" ? "email" : body?.channel === "whatsapp" || bodyProvider === "whatsapp" ? "whatsapp" : body?.channel === "sms" ? "sms" : "";
    // Same recipient shapes as send-buyer-blast: `to` as one
    // string or a list, `to_number` for one recipient,
    // `to_numbers` for a list.
    const rawTo: unknown[] = [];
    if (typeof body?.to === "string") rawTo.push(body.to);
    else if (Array.isArray(body?.to)) rawTo.push(...body.to);
    if (typeof body?.to_number === "string") rawTo.push(body.to_number);
    if (Array.isArray(body?.to_numbers)) rawTo.push(...body.to_numbers);
    const toList = [...new Set(rawTo.filter((t): t is string => typeof t === "string" && t.trim() !== "").map((t) => t.trim()))];
    const inviteUrl = typeof body?.inviteUrl === "string" ? body.inviteUrl.trim() : "";
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    if (!channel) return json({ success: false, error: "channel must be 'sms', 'email', or 'whatsapp'." }, 400);
    if (toList.length === 0) return json({ success: false, error: "to must be a non-empty list of recipients." }, 400);
    if (!inviteUrl) return json({ success: false, error: "inviteUrl is required — the app's BuyerInviteLink." }, 400);

    // The message text. The invite URL is never invented here:
    // it comes from the caller. When the caller supplies a
    // message that does not already carry the URL, the URL is
    // appended on its own line so the invite actually lands.
    // With no message at all, a short default carrying the URL
    // is used. The URL itself is never altered or shortened.
    const text = message
      ? (message.includes(inviteUrl) ? message : `${message}\n\n${inviteUrl}`)
      : `You're invited to join as a cash buyer on WholesalingOS — see deals matched to your buy box here:\n\n${inviteUrl}`;
    const subject = "You're invited to join WholesalingOS as a cash buyer";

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
    // WhatsApp is a separate channel, not an SMS provider
    // pick: it sends only when fully keyed AND the
    // whatsapp_enabled toggle is on. Either failure is
    // NOT_CONFIGURED — never a silent switch to SMS.
    let provider: string;
    if (channel === "whatsapp") {
      if (!settings.whatsapp) {
        return notConfigured(`WhatsApp is not fully keyed for this account — ${providerMissingDetail("whatsapp")}`);
      }
      if (!settings.whatsapp.enabled) {
        return notConfigured("WhatsApp is turned off for this account — turn it on in My Providers first. Nothing was sent.");
      }
      provider = "whatsapp";
    } else {
      // A per-send provider name in the body wins over the
      // stored preference for THIS send only — it still only
      // ever selects among the caller's own fully-keyed
      // providers, and a named-but-unkeyed provider answers
      // NOT_CONFIGURED, never a silent switch.
      const pref = channel === "sms"
        ? (bodyProvider && (SMS_PROVIDERS as readonly string[]).includes(bodyProvider) ? bodyProvider : settings.smsProviderPref)
        : settings.emailProviderPref;
      const keyed = channel === "sms" ? smsKeyed : emailKeyed;
      const resolved = chooseProvider(pref, keyed);
      if (!resolved) {
        if (pref) {
          return notConfigured(`You picked ${pref} for ${channel}, but it is not fully keyed — ${providerMissingDetail(pref)}`);
        }
        return notConfigured(
          channel === "sms"
            ? "No SMS provider is fully keyed for this account — Twilio, Telnyx, TextBee, httpSMS, or SMSGate can send once fully keyed in My Providers."
            : "No email provider is fully keyed for this account — Resend, SendGrid, or SES can send once fully keyed in My Providers.",
        );
      }
      provider = resolved;
    }

    const outcome = await sendChannel(admin, caller.id, settings, provider, channel, toList, text, subject, { whatsappTemplate, whatsappInWindowReply });
    if ("fatal" in outcome) {
      return json({ success: false, error: outcome.fatal }, 503);
    }

    return json({
      success: true,
      mode: "sent",
      provider,
      channel,
      inviteUrl,
      sent: outcome.sent,
      skipped: outcome.skipped,
      failed: outcome.failed,
      results: outcome.results,
    });
  } catch (e) {
    return json({ success: false, error: e instanceof Error ? e.message : "Invite blast failed." }, 500);
  }
});
