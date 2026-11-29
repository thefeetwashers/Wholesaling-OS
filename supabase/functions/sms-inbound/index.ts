// Slice 134 — sms-inbound Edge Function.
//
// FILE ONLY, NOT DEPLOYED, NOT LIVE. Deploying is an OWNER step,
// never done by this file:
//   supabase functions deploy sms-inbound --no-verify-jwt
// This is the ONE function where --no-verify-jwt is correct:
// Twilio / Telnyx / TextBee / httpSMS POST here with NO user
// token. Signature validation (below) is the auth instead — a
// request with no valid signature for its provider is rejected
// and stores nothing. The real webhook URL, once deployed, is:
//   https://nabztcwabkqhxyxcxarx.supabase.co/functions/v1/sms-inbound
// Register exactly that URL with each provider. Never
// https://supabase.co (that is the marketing site, not a
// function host). Until then this file is written, NOT deployed,
// and NOT live. Do not claim otherwise.
//
// WHAT IT DOES: receive one inbound SMS from Twilio, Telnyx,
// TextBee, or httpSMS; resolve the OWNING wholesaler from the
// incoming message; verify the provider's signature with THAT
// wholesaler's own key; store the message; and honour STOP
// opt-outs. NOTHING else. There is NO INTERESTED / SEND PHOTOS
// keyword routing — that is not claimed and not built here, so
// no reply is ever sent from this function and no keyword other
// than the STOP set below does anything.
//
// OWNER RESOLUTION (before any signature check, because the
// signature is verified with the OWNER's key):
//   Twilio / Telnyx — match the To number against
//     wholesaler_provider_settings.twilio_from_number (Telnyx
//     tries telnyx_from_number first — that column exists in the
//     Slice 134 store, so the Telnyx lookup matches on the
//     Telnyx number and falls through to twilio_from_number
//     only when no Telnyx number matches). Numbers
//     compare on digits (last 10 for NANP) so formatting cannot
//     defeat the match.
//   TextBee — match the deviceId in the payload against
//     textbee_device_id.
//   httpSMS — match the receiving number against
//     httpsms_from_number (then twilio_from_number as a
//     fallback), and a device lookup against httpsms_device_id
//     when the payload carries a device ID. Both columns exist
//     in the Slice 134 store.
//   SMSGate (Slice 143) — match the envelope deviceId against
//     smsgate_device_id. There is no smsgate_from_number
//     column, so there is no number fallback: a device whose
//     ID was never saved cannot resolve an owner (404).
//   WhatsApp (Slice 143) — match metadata.phone_number_id
//     against whatsapp_phone_number_id, falling back to
//     metadata.display_phone_number against
//     whatsapp_from_number on digits.
// If no owner resolves, the function answers 404 and stores
// NOTHING — an inbound message for an unknown number/device is
// never written to another office's log.
//
// SIGNATURE VALIDATION (per provider, with the OWNING
// wholesaler's own token/key — never a shared secret):
//   Twilio — X-Twilio-Signature: HMAC-SHA1 over the full webhook
//     URL (WEBHOOK_URL below) + the POST params sorted by key,
//     key + value concatenated, with the owner's
//     twilio_auth_token_encrypted (decrypted server-side);
//     base64. Compared in constant time.
//   Telnyx — telnyx-signature-ed25519 + telnyx-signature-
//     timestamp headers: Ed25519 over
//     "<timestamp>|<raw body>" with the owner's
//     telnyx_public_key (base64, 32 bytes — the public key from
//     the Telnyx portal for the messaging profile). The timestamp
//     must be within 5 minutes of now. telnyx_public_key exists
//     in the Slice 134 store; an owner with no public key on file
//     still has every Telnyx message REJECTED — an unverifiable
//     Telnyx message is never accepted.
//   TextBee — X-Textbee-Signature in the form
//     t=<unix seconds>,v1=<signature>: HMAC-SHA256 over the raw
//     body with the owner's textbee_api_key_encrypted
//     (decrypted server-side; signature compared
//     as lowercase hex). The timestamp must be within 5 minutes
//     of now.
//   httpSMS — httpSMS sends no documented verifiable signature
//     on its webhook: this function checks for an
//     x-httpsms-signature header and, when one is present,
//     verifies it as HMAC-SHA256 over the raw body with the
//     owner's httpsms_api_key_encrypted (decrypted server-side).
//     When NO signature header is
//     present, the message is accepted ONLY because it resolved
//     to a known owner + known receiving number — and that is
//     stated plainly in the function log, never claimed as
//     signature verification. An httpSMS payload that resolves
//     to no owner is rejected (404) either way.
//
//   SMSGate (Slice 143) — the device posts a JSON envelope to
//     the registered webhook: { deviceId, event:
//     "sms:received", id, payload: { messageId, message,
//     sender, recipient, simNumber, receivedAt }, webhookId }.
//     Register the webhook at POST
//     https://api.sms-gate.app/3rdparty/v1/webhooks with
//     Basic Auth. Verification: HMAC-SHA256 over (raw body +
//     X-Timestamp) with the device's signing key (Settings →
//     Webhooks → Signing Key in the app), hex, constant-time
//     compare, timestamp within 5 minutes — source:
//     https://docs.sms-gate.app/features/webhooks/ (read
//     2026-11-29). The signing key is stored per wholesaler
//     as smsgate_webhook_signing_key_encrypted — that column
//     is NOT in the Slice 143 migration as written, so until
//     it exists the key reads as unset and the message is
//     accepted ONLY on a known owner + known device (mirroring
//     httpSMS), logged as NOT signature-verified, never claimed
//     as verified. sms:batch:received stores each message in
//     the batch. Delivery events (sms:sent / delivered /
//     failed / cancelled) and MMS events are acknowledged and
//     ignored — the inbox stores inbound SMS text only.
//
//   WhatsApp (Slice 143) — Meta posts to the webhook URL:
//     GET verification first (hub.mode=subscribe,
//     hub.verify_token must match the owner's stored verify
//     token, answer with hub.challenge), then POSTs shaped
//     { object: "whatsapp_business_account", entry: [{
//     changes: [{ value: { messaging_product: "whatsapp",
//     metadata: { phone_number_id, display_phone_number },
//     messages: [{ from, id, timestamp, type, text: { body }
//     }], statuses: [...] } }] }] }. Only type "text"
//     messages are stored; statuses and non-text types are
//     acknowledged and ignored. Verification: X-Hub-Signature-256
//     ("sha256=" + hex HMAC-SHA256 over the raw body with the
//     owner's Meta app secret), constant-time compare — source:
//     developers.facebook.com/docs/whatsapp/cloud-api (Meta's
//     docs host returned 403 to this worker's fetcher
//     2026-11-29; the mechanism is Meta's published webhook
//     scheme). The app secret and verify token are stored per
//     wholesaler as whatsapp_app_secret_encrypted /
//     whatsapp_verify_token_encrypted — those columns are NOT
//     in the Slice 143 migration as written, so until they
//     exist every WhatsApp webhook is REJECTED (fail closed):
//     an unverifiable WhatsApp message is never accepted.
//
// ON A VALID MESSAGE: insert ONE row into public.sms_messages
// (direction 'inbound', provider, channel ('sms' |
// 'whatsapp'), from/to/body, status 'received') via the
// service-role client. The insert carries the owning
// wholesaler's user_id so the row is scoped to that office and
// no other. The `channel` column is NOT in the Slice 143
// migration as written: the insert carries it and falls back
// to the pre-migration column set when it is missing, so a
// missing column never loses the row.
//
// STOP HANDLING: if the trimmed body starts with STOP,
// UNSUBSCRIBE, CANCEL, END, or QUIT (case-insensitive, first
// word), set sms_opt_out = true on the cash_buyers row(s) of
// THAT wholesaler whose phone matches the sender — scoped to
// that wholesaler's rows only, never another office's. A STOP
// on WhatsApp sets whatsapp_opt_out instead — a SEPARATE flag
// (Slice 143 migration): the two channels are never conflated.
// The response reports whether the opt-out landed
// (opt_out_applied). Matching is on digits (last 10 for NANP).
// A STOP message is still logged as received before the opt-out
// is applied.
//
// BYOK ONLY — NO SHARED KEY. Every key used here belongs to the
// owning wholesaler's own settings row. Secrets are AES-256-GCM
// ENCRYPTED (Slice 143 — *_encrypted columns, decrypted
// server-side with MSG_ENCRYPTION_KEY; see the decrypt block
// below). Non-secret identifiers (from numbers, device IDs,
// phone number IDs, the Telnyx PUBLIC key) stay plain text.
// No provider keys exist anywhere in the app today, so no
// inbound message can resolve an owner or verify yet.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// The exact webhook URL to register with each provider. Twilio
// signs this exact URL — if the project ref ever changes, update
// this constant AND the registered URL at every provider, or
// Twilio signatures will fail.
const WEBHOOK_URL = "https://nabztcwabkqhxyxcxarx.supabase.co/functions/v1/sms-inbound";

const STOP_WORDS = ["STOP", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"];

// Slice 145 — "please stop" is an opt-out too: the words
// PLEASE STOP anywhere in the message, case-insensitive, with
// surrounding words allowed (e.g. "please stop texting me").
// Keep in sync with lib/sms.ts isStopKeyword.
function isStopText(text: string): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed) return false;
  const firstWord = trimmed.split(/\s+/)[0]?.toUpperCase() ?? "";
  if (STOP_WORDS.includes(firstWord)) return true;
  return /\bplease\s+stop\b/i.test(trimmed);
}

// --- AES-256-GCM secret decryption (Slice 143) ------------------
// VERBATIM COPY of the decrypt half of lib/msg-crypto.ts
// (Worker A, Slice 143). Edge Functions cannot import from
// lib/, so the decrypt logic is carried here in full — do not
// change it here without changing lib/msg-crypto.ts too.
// Format: key = SHA-256 of the MSG_ENCRYPTION_KEY env var;
// stored value = base64(iv 12 bytes || ciphertext || tag 16
// bytes). decryptSecret FAILS CLOSED: it throws when the key
// is absent, the value is malformed, or decryption fails.
// Callers treat a throw as "cannot verify" — never as a reason
// to read a plain-text secret column or accept an unverified
// message. No secret is ever logged.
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
// "cannot verify".
async function decryptOrNull(enc: string | null): Promise<string | null> {
  if (!enc) return null;
  try {
    const plain = await decryptSecret(enc);
    return plain.trim() ? plain.trim() : null;
  } catch {
    return null;
  }
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Digits key for phone matching: NANP numbers compare on their
// last 10 digits, so "(772) 971-6129" and "+17729716129" are the
// same number. Non-NANP numbers compare on all digits.
function digitsKey(raw: string): string {
  const digits = (raw || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits;
}

// Constant-time string comparison, so a signature guess leaks
// nothing through timing.
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Slice 145 — SHA-256 hex of a string (WebCrypto). Used for
// the privacy_blocklist hashed_phone: the hash is of the
// digits-only phone, the same hash /api/check-blocklist and
// /api/send use — never the raw number.
async function sha256Hex(data: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data));
  return hex(digest);
}

function base64Encode(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

async function hmac(key: string | ArrayBuffer, data: string, hash: "SHA-1" | "SHA-256"): Promise<ArrayBuffer> {
  const keyData = typeof key === "string" ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey("raw", keyData, { name: "HMAC", hash }, false, ["sign"]);
  return await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(data));
}

// Decode a base64 (or hex, as a fallback) key/signature into
// bytes. Returns null when the string decodes to nothing.
function decodeKeyBytes(s: string): Uint8Array | null {
  const trimmed = (s || "").trim();
  if (!trimmed) return null;
  try {
    const bin = atob(trimmed.replace(/[\r\n\s]/g, ""));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    if (out.length > 0) return out;
  } catch {
    // Not base64 — try hex below.
  }
  if (/^[0-9a-fA-F]+$/.test(trimmed) && trimmed.length % 2 === 0) {
    const out = new Uint8Array(trimmed.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
  return null;
}

// Resolve the owning wholesaler by a receiving phone number:
// read every settings row's number column and compare on
// digits in code (stored formats vary). Each lookup is in its
// own try/catch — a column that does not exist yet resolves to
// no owner (404), never to another office.
async function findOwnerByNumber(
  admin: ReturnType<typeof createClient>,
  numberColumn: string,
  toNumber: string,
): Promise<{ userId: string; row: Record<string, string | null> } | null> {
  try {
    const { data, error } = await admin
      .from("wholesaler_provider_settings")
      .select(`user_id, ${numberColumn}`)
      .not(numberColumn, "is", null);
    if (error || !data) return null;
    const want = digitsKey(toNumber);
    if (!want) return null;
    for (const r of data as Record<string, unknown>[]) {
      const stored = r[numberColumn];
      if (typeof stored === "string" && stored.trim() && digitsKey(stored) === want) {
        return { userId: String(r.user_id), row: { [numberColumn]: stored } };
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function findOwnerByDevice(
  admin: ReturnType<typeof createClient>,
  deviceColumn: string,
  deviceId: string,
): Promise<{ userId: string } | null> {
  try {
    const { data, error } = await admin
      .from("wholesaler_provider_settings")
      .select("user_id")
      .eq(deviceColumn, deviceId.trim())
      .maybeSingle();
    if (error || !data) return null;
    return { userId: String((data as { user_id: unknown }).user_id) };
  } catch {
    return null;
  }
}

// Read the owning wholesaler's key columns (narrow select, own
// row only). A missing column returns nulls — callers then fail
// closed instead of verifying with a wrong key.
async function getOwnerKeys(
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

// Twilio request signature: HMAC-SHA1 over the webhook URL +
// the POST params sorted by key, key + value concatenated,
// with the owner's auth token; base64. Returns the EXPECTED
// signature — the caller compares it in constant time.
async function expectedTwilioSignature(
  authToken: string,
  params: URLSearchParams,
): Promise<string> {
  const sortedKeys = [...params.keys()].sort();
  let data = WEBHOOK_URL;
  for (const k of sortedKeys) data += k + (params.get(k) ?? "");
  const sig = base64Encode(await hmac(authToken, data, "SHA-1"));
  return sig;
}

// Telnyx signature: Ed25519 over "<timestamp>|<raw body>"
// with the owner's public key. Timestamp must be within 5
// minutes. Any failure — missing key, bad format, stale
// timestamp, runtime without Ed25519 — is a rejection.
async function verifyTelnyxSignature(
  publicKey: string,
  timestamp: string,
  signature: string,
  rawBody: string,
): Promise<boolean> {
  try {
    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;
    const pubBytes = decodeKeyBytes(publicKey);
    const sigBytes = decodeKeyBytes(signature);
    if (!pubBytes || pubBytes.length !== 32 || !sigBytes || sigBytes.length !== 64) return false;
    const key = await crypto.subtle.importKey("raw", pubBytes, { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify(
      "Ed25519",
      key,
      sigBytes,
      new TextEncoder().encode(`${timestamp}|${rawBody}`),
    );
  } catch {
    return false;
  }
}

// TextBee signature header: "t=<unix seconds>,v1=<signature>".
// HMAC-SHA256 over the raw body with the owner's TextBee key,
// signature as lowercase hex. Timestamp must be within 5 min.
async function verifyTextBeeSignature(
  apiKey: string,
  header: string,
  rawBody: string,
): Promise<boolean> {
  const m = header.match(/t=(\d+)\s*,\s*v1=([0-9a-fA-F]+)/);
  if (!m) return false;
  const ts = Number(m[1]);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;
  const expected = hex(await hmac(apiKey, rawBody, "SHA-256"));
  return safeEqual(expected.toLowerCase(), m[2].toLowerCase());
}

// httpSMS: check for an x-httpsms-signature header and, when
// one is present, verify it as HMAC-SHA256 over the raw body
// with the owner's httpsms_api_key_encrypted (decrypted
// server-side). Returns 'verified' when a
// header was present and valid, 'rejected' when a header was
// present and invalid, and 'none' when no signature header was
// sent at all — in that case the message is accepted ONLY
// because it resolved to a known owner + known receiving
// number, and that is logged, never claimed as verification.
async function verifyHttpSmsSignature(
  apiKey: string,
  header: string,
  rawBody: string,
): Promise<"verified" | "rejected" | "none"> {
  if (!header) return "none";
  const expected = hex(await hmac(apiKey, rawBody, "SHA-256"));
  return safeEqual(expected.toLowerCase(), header.trim().toLowerCase()) ? "verified" : "rejected";
}

// SMSGate webhook signature: "X-Signature" is hex HMAC-SHA256
// over (raw body + X-Timestamp) with the device's signing key;
// "X-Timestamp" is unix seconds. Source:
// https://docs.sms-gate.app/features/webhooks/ (read
// 2026-11-29). Returns 'verified' when the key exists and the
// signature + timestamp check out, 'rejected' when the key
// exists and the check fails, and 'none' when no signing key
// is on file for this owner — in that case the message is
// accepted ONLY on a known owner + known device (mirroring
// httpSMS) and logged as NOT signature-verified, never claimed
// as verified.
async function verifySMSGateSignature(
  signingKey: string | null,
  signature: string,
  timestamp: string,
  rawBody: string,
): Promise<"verified" | "rejected" | "none"> {
  if (!signingKey) return "none";
  if (!signature || !timestamp) return "rejected";
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return "rejected";
  const expected = hex(await hmac(signingKey, rawBody + timestamp, "SHA-256"));
  return safeEqual(expected.toLowerCase(), signature.trim().toLowerCase()) ? "verified" : "rejected";
}

// WhatsApp webhook signature: X-Hub-Signature-256 is
// "sha256=" + hex HMAC-SHA256 over the raw body with the
// Meta app secret. Meta sends no timestamp, so there is no
// replay window to check — a replayed delivery would re-store
// the same text as a second inbox row; no auto-action is ever
// taken on inbound, so that is the whole impact. An owner
// with no app secret on file has every WhatsApp message
// REJECTED — an unverifiable WhatsApp message is never
// accepted.
async function verifyWhatsAppSignature(
  appSecret: string | null,
  header: string,
  rawBody: string,
): Promise<boolean> {
  if (!appSecret || !header) return false;
  const m = header.match(/^sha256=([0-9a-fA-F]+)$/);
  if (!m) return false;
  const expected = hex(await hmac(appSecret, rawBody, "SHA-256"));
  return safeEqual(expected.toLowerCase(), m[1].toLowerCase());
}

// WhatsApp webhook GET verification: Meta calls the webhook
// URL with hub.mode=subscribe, hub.verify_token, and
// hub.challenge. The token must match a stored verify token
// of SOME wholesaler (each wholesaler's Meta app carries its
// own token; the endpoint is shared, so the lookup scans
// every settings row). A match answers the challenge; anything
// else is a 403. A missing column or missing key fails closed.
async function verifyWhatsAppVerifyToken(
  admin: ReturnType<typeof createClient>,
  token: string,
): Promise<boolean> {
  try {
    const { data, error } = await admin
      .from("wholesaler_provider_settings")
      .select("whatsapp_verify_token_encrypted")
      .not("whatsapp_verify_token_encrypted", "is", null);
    if (error || !data) return false;
    for (const r of data as Record<string, unknown>[]) {
      const stored = r.whatsapp_verify_token_encrypted;
      if (typeof stored !== "string" || !stored.trim()) continue;
      const plain = await decryptOrNull(stored);
      if (plain && safeEqual(plain, token)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

// Store ONE inbound message, with the channel recorded when
// the column exists. The `channel` column is NOT in the Slice
// 143 migration as written: the insert carries it and falls
// back to the pre-migration column set when it is missing, so
// a missing column never loses the row. Returns false only
// when both attempts fail.
async function storeInboundMessage(
  admin: ReturnType<typeof createClient>,
  row: { userId: string; provider: string; channel: string; to: string; from: string; text: string },
): Promise<boolean> {
  const base = {
    user_id: row.userId,
    direction: "inbound",
    provider: row.provider,
    to_number: row.to,
    from_number: row.from,
    body: row.text,
    status: "received",
  };
  const { error } = await admin.from("sms_messages").insert({ ...base, channel: row.channel });
  if (!error) return true;
  if (/channel/i.test(error.message || "")) {
    const { error: retryError } = await admin.from("sms_messages").insert(base);
    if (!retryError) return true;
    console.log("[sms-inbound] sms_messages insert failed:", retryError.message);
    return false;
  }
  console.log("[sms-inbound] sms_messages insert failed:", error.message);
  return false;
}

// STOP handling for ONE inbound message. A STOP word as the
// first word of the trimmed body, case-insensitive — or
// "please stop" anywhere in the message (Slice 145, same
// rule as lib/sms.ts isStopKeyword). Scoped to THIS
// wholesaler's rows only. SMS sets sms_opt_out; WhatsApp sets
// whatsapp_opt_out — never conflated. Returns null when the
// message is not a STOP, true when any opt-out landed, false
// otherwise (including when a flag column does not exist yet
// — logged, never claimed as applied).
// Slice 145 (A8) — a STOP from a number that is NOT in this
// wholesaler's cash_buyers still opts out: the matching lead
// (same wholesaler, same phone) gets do_not_contact = true +
// consent_status = 'opted_out', so the lead cannot be texted
// tomorrow via BatchBlaster or the Comms Center, and the
// hashed phone is written to privacy_blocklist (the
// platform-wide list the send paths re-check) when that
// table is reachable. Each layer logs what it applied.
async function applyStopOptOut(
  admin: ReturnType<typeof createClient>,
  ownerUserId: string,
  channel: "sms" | "whatsapp",
  from: string,
  text: string,
): Promise<boolean | null> {
  if (!isStopText(text)) return null;
  const flag = channel === "whatsapp" ? "whatsapp_opt_out" : "sms_opt_out";
  const senderKey = digitsKey(from);
  let applied = false;
  try {
    const { data: buyers, error: buyersError } = await admin
      .from("cash_buyers")
      .select("id, phone")
      .eq("user_id", ownerUserId);
    if (buyersError || !buyers) {
      console.log("[sms-inbound] STOP opt-out lookup failed:", buyersError?.message);
    } else {
      const matchingIds = (buyers as { id: string; phone?: unknown }[])
        .filter((b) => typeof b.phone === "string" && b.phone.trim() && digitsKey(b.phone) === senderKey)
        .map((b) => b.id);
      if (matchingIds.length > 0) {
        const { error: updateError } = await admin
          .from("cash_buyers")
          .update({ [flag]: true })
          .eq("user_id", ownerUserId)
          .in("id", matchingIds);
        if (updateError) {
          console.log("[sms-inbound] STOP opt-out update failed:", updateError.message);
        } else {
          applied = true;
          console.log(`[sms-inbound] STOP: set ${flag} on ${matchingIds.length} cash buyer(s) for ${from}.`);
        }
      }
    }
    // Slice 145 — the same STOP also closes the lead: a lead
    // who texts STOP must not be textable tomorrow via
    // BatchBlaster or CommsCenter, even though they were never
    // a cash buyer. Phones come from the phones[] array and
    // the skip-traced owner_phone.
    try {
      const { data: leads, error: leadsError } = await admin
        .from("leads")
        .select("id, phones, owner_phone")
        .eq("owner_id", ownerUserId);
      if (leadsError || !leads) {
        console.log("[sms-inbound] STOP lead lookup failed:", leadsError?.message);
      } else {
        const matchingLeadIds = (leads as { id: string; phones?: unknown; owner_phone?: unknown }[])
          .filter((l) => {
            const phones: string[] = [];
            if (Array.isArray(l.phones)) {
              for (const p of l.phones) if (typeof p === "string" && p.trim()) phones.push(p.trim());
            }
            if (typeof l.owner_phone === "string" && l.owner_phone.trim()) phones.push(l.owner_phone.trim());
            return phones.some((p) => digitsKey(p) === senderKey);
          })
          .map((l) => l.id);
        if (matchingLeadIds.length > 0) {
          const { error: leadUpdateError } = await admin
            .from("leads")
            .update({ do_not_contact: true, consent_status: "opted_out" })
            .eq("owner_id", ownerUserId)
            .in("id", matchingLeadIds);
          if (leadUpdateError) {
            console.log("[sms-inbound] STOP lead update failed:", leadUpdateError.message);
          } else {
            applied = true;
            console.log(`[sms-inbound] STOP: set do_not_contact + consent_status='opted_out' on ${matchingLeadIds.length} lead(s) for ${from}.`);
          }
        }
      }
    } catch (e) {
      console.log("[sms-inbound] STOP lead handling threw:", e instanceof Error ? e.message : "unknown");
    }
    // Slice 145 — the hashed phone also goes on the
    // platform-wide blocklist (privacy_blocklist holds SHA-256
    // of the digits-only phone — never the raw number), so
    // every send path re-checks it. A missing table or a
    // failed write is logged, never claimed; the lead flag
    // above is the primary gate and already landed when it
    // could.
    try {
      const hashedPhone = await sha256Hex(senderKey);
      const { data: existing, error: existingError } = await admin
        .from("privacy_blocklist")
        .select("id")
        .eq("hashed_phone", hashedPhone)
        .limit(1);
      if (existingError) {
        console.log("[sms-inbound] STOP blocklist lookup failed:", existingError.message);
      } else if ((existing || []).length === 0) {
        const { error: insertError } = await admin
          .from("privacy_blocklist")
          .insert({ hashed_phone: hashedPhone });
        if (insertError) {
          console.log("[sms-inbound] STOP blocklist insert failed:", insertError.message);
        } else {
          applied = true;
          console.log(`[sms-inbound] STOP: wrote hashed phone to privacy_blocklist for ${from}.`);
        }
      } else {
        applied = true;
        console.log(`[sms-inbound] STOP: phone already on privacy_blocklist for ${from}.`);
      }
    } catch (e) {
      console.log("[sms-inbound] STOP blocklist handling threw:", e instanceof Error ? e.message : "unknown");
    }
    if (!applied) {
      console.log(`[sms-inbound] STOP from ${from} matched no cash buyer, lead, or blocklist row for this wholesaler — nothing was written.`);
    }
    return applied;
  } catch (e) {
    console.log("[sms-inbound] STOP opt-out handling threw:", e instanceof Error ? e.message : "unknown");
    return false;
  }
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !serviceKey) {
      return json({ success: false, error: "Inbound SMS service is not configured on this project." }, 500);
    }
    const admin = createClient(supabaseUrl, serviceKey);

    // --- WhatsApp webhook verification (GET) ------------------
    // Meta verifies the webhook subscription with a GET before
    // it ever POSTs: hub.mode=subscribe, hub.verify_token,
    // hub.challenge. The token must match a stored verify
    // token of some wholesaler; a match answers the challenge
    // as plain text. Anything else is a 403 — the challenge is
    // never echoed to an unverified caller.
    if (req.method === "GET") {
      const url = new URL(req.url);
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");
      if (mode !== "subscribe" || !token || !challenge) {
        return json({ success: false, error: "Not a WhatsApp verification request." }, 400);
      }
      if (!(await verifyWhatsAppVerifyToken(admin, token))) {
        return json({ success: false, error: "WhatsApp verify token did not match." }, 403);
      }
      return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
    }

    const rawBody = await req.text();
    const contentType = req.headers.get("content-type") || "";

    // --- Provider detection -----------------------------------
    // Twilio posts form-encoded; the others post JSON. SMSGate
    // and WhatsApp are checked BEFORE TextBee: an SMSGate
    // envelope also carries a top-level deviceId, which the
    // TextBee check would otherwise claim. Detection produces
    // a LIST of inbound texts (WhatsApp and SMSGate batches
    // can carry several); single-message providers produce a
    // list of one.
    type InboundItem = { from: string; to: string; text: string };
    let provider: "twilio" | "telnyx" | "textbee" | "httpsms" | "smsgate" | "whatsapp" | null = null;
    let channel: "sms" | "whatsapp" = "sms";
    let items: InboundItem[] = [];
    let deviceId = "";
    let twilioParams: URLSearchParams | null = null;
    let phoneNumberId = "";
    let displayPhoneNumber = "";
    // SMSGate events that carry no inbound text — acknowledged
    // with 200 and stored nowhere (see the header).
    let ignoredEvent = "";

    if (contentType.includes("application/x-www-form-urlencoded")) {
      provider = "twilio";
      twilioParams = new URLSearchParams(rawBody);
      const from = twilioParams.get("From") || "";
      const to = twilioParams.get("To") || "";
      const text = twilioParams.get("Body") || "";
      if (from && text) items = [{ from, to, text }];
    } else {
      const payload = JSON.parse(rawBody) as unknown;
      const p = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
      const data = (p.data && typeof p.data === "object" ? p.data : {}) as Record<string, unknown>;
      const dataPayload = (data.payload && typeof data.payload === "object" ? data.payload : {}) as Record<string, unknown>;
      // WhatsApp: { object: "whatsapp_business_account",
      //   entry: [{ changes: [{ value: { messaging_product,
      //   metadata: { phone_number_id, display_phone_number },
      //   messages: [...], statuses: [...] } }] }] }
      if (p.object === "whatsapp_business_account" || (Array.isArray(p.entry) && (p.entry as unknown[]).length > 0)) {
        provider = "whatsapp";
        channel = "whatsapp";
        for (const entry of (p.entry as unknown[])) {
          const e = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
          const changes = Array.isArray(e.changes) ? e.changes : [];
          for (const change of changes) {
            const c = (change && typeof change === "object" ? change : {}) as Record<string, unknown>;
            const value = (c.value && typeof c.value === "object" ? c.value : {}) as Record<string, unknown>;
            if (value.messaging_product !== "whatsapp") continue;
            const meta = (value.metadata && typeof value.metadata === "object" ? value.metadata : {}) as Record<string, unknown>;
            if (typeof meta.phone_number_id === "string" && meta.phone_number_id) phoneNumberId = meta.phone_number_id;
            if (typeof meta.display_phone_number === "string" && meta.display_phone_number) displayPhoneNumber = meta.display_phone_number;
            const messages = Array.isArray(value.messages) ? value.messages : [];
            for (const m of messages) {
              const msg = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
              // Only type "text" is stored. Media, location,
              // contacts, reactions, interactive replies, and
              // statuses are acknowledged and ignored — the
              // inbox stores inbound text only.
              if (msg.type !== "text") continue;
              const textObj = (msg.text && typeof msg.text === "object" ? msg.text : {}) as Record<string, unknown>;
              const from = typeof msg.from === "string" ? msg.from : "";
              const text = typeof textObj.body === "string" ? textObj.body : "";
              if (from && text) items.push({ from, to: displayPhoneNumber || phoneNumberId, text });
            }
          }
        }
      } else if (typeof p.event === "string" && typeof p.deviceId === "string" && p.payload && typeof p.payload === "object") {
        // SMSGate envelope: { deviceId, event, id, payload,
        //   webhookId }. Only sms:received and
        //   sms:batch:received carry inbound text; every other
        //   event is acknowledged and ignored.
        provider = "smsgate";
        deviceId = p.deviceId;
        const event = p.event;
        const pl = p.payload as Record<string, unknown>;
        if (event === "sms:received") {
          const from = typeof pl.sender === "string" ? pl.sender : "";
          const to = typeof pl.recipient === "string" ? pl.recipient : "";
          const text = typeof pl.message === "string" ? pl.message : "";
          if (from && text) items = [{ from, to, text }];
        } else if (event === "sms:batch:received") {
          const messages = Array.isArray(pl.messages) ? pl.messages : [];
          for (const m of messages) {
            const msg = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
            const from = typeof msg.sender === "string" ? msg.sender : "";
            const to = typeof msg.recipient === "string" ? msg.recipient : "";
            const text = typeof msg.message === "string" ? msg.message : "";
            if (from && text) items.push({ from, to, text });
          }
        } else {
          ignoredEvent = event;
        }
      } else if (data.event_type === "message.received" || (dataPayload.from && dataPayload.to)) {
        // Telnyx: { data: { event_type: "message.received",
        //   payload: { from: { phone_number }, to: [{ phone_number }],
        //   text } } }
        provider = "telnyx";
        const fromObj = dataPayload.from as Record<string, unknown>;
        const toArr = Array.isArray(dataPayload.to) ? dataPayload.to : [];
        const firstTo = (toArr[0] && typeof toArr[0] === "object" ? toArr[0] : {}) as Record<string, unknown>;
        const from = typeof fromObj.phone_number === "string" ? fromObj.phone_number : "";
        const to = typeof firstTo.phone_number === "string" ? firstTo.phone_number : "";
        const text = typeof dataPayload.text === "string" ? dataPayload.text : "";
        if (from && text) items = [{ from, to, text }];
      } else if (req.headers.get("x-textbee-signature") || p.deviceId || p.device_id) {
        // TextBee: { deviceId, sender, message } (field names
        // as the gateway posts them; sender/message fall back
        // to from/text when named that way).
        provider = "textbee";
        deviceId = typeof p.deviceId === "string" ? p.deviceId : typeof p.device_id === "string" ? p.device_id : "";
        const from = typeof p.sender === "string" ? p.sender : typeof p.from === "string" ? p.from : "";
        const to = typeof p.to === "string" ? p.to : typeof p.recipient === "string" ? p.recipient : "";
        const text = typeof p.message === "string" ? p.message : typeof p.text === "string" ? p.text : typeof p.body === "string" ? p.body : "";
        if (from && text) items = [{ from, to, text }];
      } else if (
        p.event === "message.phone.received" || p.type === "message.phone.received" ||
        (p.data && typeof p.data === "object" && ((data as Record<string, unknown>).from || (data as Record<string, unknown>).content))
      ) {
        // httpSMS: { event: "message.phone.received",
        //   data: { from, to, content } } — field names as the
        //   gateway posts them; content falls back to message.
        provider = "httpsms";
        const from = typeof data.from === "string" ? data.from : typeof p.from === "string" ? p.from : "";
        const to = typeof data.to === "string" ? data.to : typeof p.to === "string" ? p.to : "";
        const text = typeof data.content === "string" ? data.content : typeof data.message === "string" ? data.message : typeof p.message === "string" ? p.message : "";
        deviceId = typeof data.device_id === "string" ? data.device_id : typeof p.device_id === "string" ? p.device_id : "";
        if (from && text) items = [{ from, to, text }];
      }
    }

    if (!provider) {
      console.log("[sms-inbound] could not identify the sending provider — stored nothing.");
      return json({ success: false, error: "Could not identify the sending provider." }, 400);
    }
    if (ignoredEvent) {
      console.log(`[sms-inbound] ${provider} event ${ignoredEvent} acknowledged, stored nothing.`);
      return json({ success: true, received: false, provider, event: ignoredEvent });
    }
    if (items.length === 0) {
      // WhatsApp status-only webhooks (delivery/read receipts)
      // carry no text: acknowledge them with 200 and store
      // nothing, the same as any other ignored event.
      if (provider === "whatsapp") {
        return json({ success: true, received: false, provider, channel, stored: 0 });
      }
      return json({ success: false, error: "Inbound message is missing a sender or a body." }, 400);
    }

    // --- Owner resolution (before signature checks: the
    // signature is verified with the OWNER's key) -------------
    let ownerUserId: string | null = null;
    if (provider === "twilio") {
      const found = items[0]?.to ? await findOwnerByNumber(admin, "twilio_from_number", items[0].to) : null;
      ownerUserId = found?.userId ?? null;
    } else if (provider === "telnyx") {
      const byTelnyx = items[0]?.to ? await findOwnerByNumber(admin, "telnyx_from_number", items[0].to) : null;
      const byTwilio = byTelnyx ? null : items[0]?.to ? await findOwnerByNumber(admin, "twilio_from_number", items[0].to) : null;
      ownerUserId = byTelnyx?.userId ?? byTwilio?.userId ?? null;
    } else if (provider === "textbee") {
      if (!deviceId) {
        return json({ success: false, error: "TextBee message carries no deviceId — owner cannot be resolved." }, 400);
      }
      const found = await findOwnerByDevice(admin, "textbee_device_id", deviceId);
      ownerUserId = found?.userId ?? null;
    } else if (provider === "smsgate") {
      // SMSGate resolves by device ID only — there is no
      // smsgate_from_number column, so there is no number
      // fallback: a device whose ID was never saved cannot
      // resolve an owner (404).
      if (!deviceId) {
        return json({ success: false, error: "SMSGate message carries no deviceId — owner cannot be resolved." }, 400);
      }
      const found = await findOwnerByDevice(admin, "smsgate_device_id", deviceId);
      ownerUserId = found?.userId ?? null;
    } else if (provider === "whatsapp") {
      // WhatsApp resolves by the business phone number ID in
      // the webhook metadata, falling back to the display
      // number on digits.
      const byId = phoneNumberId ? await findOwnerByDevice(admin, "whatsapp_phone_number_id", phoneNumberId) : null;
      const byNumber = !byId && displayPhoneNumber ? await findOwnerByNumber(admin, "whatsapp_from_number", displayPhoneNumber) : null;
      ownerUserId = byId?.userId ?? byNumber?.userId ?? null;
    } else {
      // httpSMS: receiving number first, then device when the
      // payload carries one.
      const byNumber = items[0]?.to ? await findOwnerByNumber(admin, "httpsms_from_number", items[0].to) : null;
      const byTwilio = byNumber ? null : items[0]?.to ? await findOwnerByNumber(admin, "twilio_from_number", items[0].to) : null;
      const byDevice = !byNumber && !byTwilio && deviceId ? await findOwnerByDevice(admin, "httpsms_device_id", deviceId) : null;
      ownerUserId = byNumber?.userId ?? byTwilio?.userId ?? byDevice?.userId ?? null;
    }
    if (!ownerUserId) {
      console.log(`[sms-inbound] no owning wholesaler resolved for ${provider} message (device ${deviceId || "—"}, number ${phoneNumberId || displayPhoneNumber || items[0]?.to || "—"}) — stored nothing.`);
      return json({ success: false, error: "No wholesaler owns this receiving number or device." }, 404);
    }

    // --- Signature validation with the OWNER's key ------------
    // Slice 143 — secrets are read ONLY from their *_encrypted
    // columns and decrypted server-side. The old plain-text
    // secret columns are NEVER read here.
    if (provider === "twilio") {
      const keys = await getOwnerKeys(admin, ownerUserId, "twilio_auth_token_encrypted");
      const token = await decryptOrNull(keys?.twilio_auth_token_encrypted ?? null);
      const signature = req.headers.get("x-twilio-signature") || "";
      if (!token || !signature || !twilioParams) {
        return json({ success: false, error: "Twilio signature verification failed." }, 400);
      }
      const expected = await expectedTwilioSignature(token, twilioParams);
      if (!safeEqual(expected, signature)) {
        return json({ success: false, error: "Twilio signature verification failed." }, 400);
      }
    } else if (provider === "telnyx") {
      const keys = await getOwnerKeys(admin, ownerUserId, "telnyx_public_key");
      const publicKey = keys?.telnyx_public_key ?? null;
      const signature = req.headers.get("telnyx-signature-ed25519") || "";
      const timestamp = req.headers.get("telnyx-signature-timestamp") || "";
      if (!publicKey || !signature || !timestamp) {
        return json({ success: false, error: "Telnyx signature verification failed — no public key on file for this account." }, 400);
      }
      if (!(await verifyTelnyxSignature(publicKey, timestamp, signature, rawBody))) {
        return json({ success: false, error: "Telnyx signature verification failed." }, 400);
      }
    } else if (provider === "textbee") {
      const keys = await getOwnerKeys(admin, ownerUserId, "textbee_api_key_encrypted");
      const apiKey = await decryptOrNull(keys?.textbee_api_key_encrypted ?? null);
      const signature = req.headers.get("x-textbee-signature") || "";
      if (!apiKey || !signature) {
        return json({ success: false, error: "TextBee signature verification failed." }, 400);
      }
      if (!(await verifyTextBeeSignature(apiKey, signature, rawBody))) {
        return json({ success: false, error: "TextBee signature verification failed." }, 400);
      }
    } else if (provider === "smsgate") {
      // See the header: the signing key column does not exist
      // in the Slice 143 migration yet. When a key is on file
      // it IS verified (bad signature = rejected); when none
      // is on file the message is accepted ONLY on known owner
      // + known device, logged as NOT signature-verified.
      const keys = await getOwnerKeys(admin, ownerUserId, "smsgate_webhook_signing_key_encrypted");
      const signingKey = await decryptOrNull(keys?.smsgate_webhook_signing_key_encrypted ?? null);
      const signature = req.headers.get("x-signature") || "";
      const timestamp = req.headers.get("x-timestamp") || "";
      const result = await verifySMSGateSignature(signingKey, signature, timestamp, rawBody);
      if (result === "rejected") {
        return json({ success: false, error: "SMSGate signature verification failed." }, 400);
      }
      if (result === "none") {
        console.log("[sms-inbound] SMSGate message accepted WITHOUT signature verification (no signing key on file for this account) — owner + device resolved to a known account only.");
      }
    } else if (provider === "whatsapp") {
      // WhatsApp has a documented verifiable signature, so an
      // unverifiable message is never accepted: no app secret
      // on file (or a bad signature) is a rejection.
      const keys = await getOwnerKeys(admin, ownerUserId, "whatsapp_app_secret_encrypted");
      const appSecret = await decryptOrNull(keys?.whatsapp_app_secret_encrypted ?? null);
      const header = req.headers.get("x-hub-signature-256") || "";
      if (!(await verifyWhatsAppSignature(appSecret, header, rawBody))) {
        return json({ success: false, error: "WhatsApp signature verification failed — no app secret on file for this account, or the signature did not match." }, 400);
      }
    } else {
      // httpSMS — see the header: httpSMS sends no documented
      // verifiable signature. A header, when present, IS
      // verified; when absent the message is accepted ONLY on
      // known owner + known receiving number, and that is logged
      // as NOT signature-verified — never claimed otherwise.
      const keys = await getOwnerKeys(admin, ownerUserId, "httpsms_api_key_encrypted");
      const apiKey = await decryptOrNull(keys?.httpsms_api_key_encrypted ?? null);
      const header = req.headers.get("x-httpsms-signature") || "";
      const result = apiKey ? await verifyHttpSmsSignature(apiKey, header, rawBody) : "none";
      if (result === "rejected") {
        return json({ success: false, error: "httpSMS signature verification failed." }, 400);
      }
      if (result === "none") {
        console.log("[sms-inbound] httpSMS message accepted WITHOUT signature verification (no signature header sent) — owner + receiving number resolved to a known account only.");
      }
    }

    // --- Store the inbound messages + STOP handling -----------
    // One row per message, then STOP handling per message (a
    // batch can carry a STOP among other texts). A store
    // failure for any message is a 500 — nothing is
    // half-reported as received. No auto-reply, no auto-send:
    // this function only stores and opts out.
    let stored = 0;
    let optOutApplied: boolean | null = null;
    for (const item of items) {
      const ok = await storeInboundMessage(admin, {
        userId: ownerUserId,
        provider,
        channel,
        to: item.to || deviceId || phoneNumberId,
        from: item.from,
        text: item.text,
      });
      if (!ok) {
        return json({ success: false, error: "Inbound message could not be stored." }, 500);
      }
      stored += 1;
      const applied = await applyStopOptOut(admin, ownerUserId, channel, item.from, item.text);
      if (applied !== null) optOutApplied = optOutApplied === true || applied;
    }

    return json({
      success: true,
      received: true,
      provider,
      channel,
      stored,
      ...(optOutApplied !== null ? { opt_out_applied: optOutApplied } : {}),
    });
  } catch (e) {
    // A malformed body (bad JSON) lands here: nothing is stored.
    return json({ success: false, error: e instanceof Error ? e.message : "Inbound SMS failed." }, 400);
  }
});
