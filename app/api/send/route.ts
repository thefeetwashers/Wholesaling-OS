import { createClient } from '@supabase/supabase-js';
import { checkPhone } from '../../../lib/phone';
import { sha256Hex } from '../../../lib/outreach';
import { decryptSecret } from '../../../lib/msg-crypto';
import {
  parseWhatsAppTemplateFromBody,
  WHATSAPP_TEMPLATE_REQUIRED_MESSAGE,
  type WhatsAppTemplate,
} from '../../../lib/sms';

// Slice 143 — in-app sending, BYOK ONLY (founder decision, Nov 16, 2026).
//
// Each wholesaler sends through THEIR OWN provider accounts —
// never through one shared operator account. The per-wholesaler
// provider store (wholesaler_provider_settings) EXISTS since Slice 137
// (migration 20261117160000, applied Nov 17, 2026) — and the SMS /
// email key columns this route selects now exist too, added by
// Slice 134 migration 20261119140000 and encrypted by Slice 143
// migration 20261129090000 (secrets live in *_encrypted columns,
// decrypted server-side with MSG_ENCRYPTION_KEY via
// lib/msg-crypto.ts — the old plain-text secret columns are
// NEVER read here).
//
// TRANSPORT (Slice 143): this route now SENDS for real through
// SMSGate (SMS, the wholesaler's own Android phone + SIM) and
// WhatsApp (Meta WhatsApp Business Cloud API, template-gated —
// see the honest template rule below). Every other provider
// still has NO transport in this route: this route does not
// invoke the per-wholesaler dispatcher Edge Functions
// (send-buyer-blast is deployed since Nov 29, 2026;
// send-invite-blast is not), so a caller whose provider is
// Twilio / Telnyx / TextBee / httpSMS (or email) still gets a
// fail-closed 503 and NOTHING is sent through any other path.
// WhatsApp is a SEPARATE channel, not an SMS provider: it sends
// only while whatsapp_enabled is true on the caller's settings row.
//
// The previous version sent through ONE shared operator Twilio /
// SES / Resend account from hosting env vars. That violated BYOK
// and is REMOVED: no shared credential is read here any more, there
// is no fallback to a shared account, and no credential is invented.
// (lib/server-mail.ts still exists for lib/lead-alert.ts, a separate
// pre-existing concern — this route no longer imports it.)
//
// The gates below are kept intact on purpose — sign-in, lead
// ownership, do-not-contact, consent on file, blocklist re-check,
// phone format — so Slice 143 only lands the SMSGate + WhatsApp
// transport, not a rebuild of the whole flow.
//
// Sending is HUMAN-TAP ONLY: this route sends exactly one message
// per authenticated request, for one lead, after re-checking every
// gate on the server (the client is never trusted). There is no
// batch mode, no scheduling, no drip — by design, permanently.
//
// WHATSAPP HONEST TEMPLATE RULE (Slice 143, enforced below):
// business-initiated WhatsApp messages REQUIRE an approved Meta
// template (name + language in the request); free-form text is
// only allowed as a reply inside the 24-hour customer-service
// window, verified against the wholesaler's own inbound
// WhatsApp rows. A business-initiated free-form send is
// REFUSED with a clear error — never silently converted, never
// sent outside a verified window.

export const dynamic = 'force-dynamic';

type Channel = 'sms' | 'email' | 'whatsapp';

// BYOK provider resolution — mirrors the skip-trace /
// google-skip-trace Edge Functions (getProviderKey): the credential
// resolves PER CALLING WHOLESALER from their own settings row,
// never from a shared env var. The SMS / email key columns exist
// since Slice 134 (migration 20261119140000), so a lookup now
// reads the caller's real key state: a caller with no keys gets
// "not configured" — that is the honest answer, not a bug.
//
// Slice 143 contract (the column names below are the store
// migration's, not guesses): wholesaler_provider_settings keyed
// by user_id, with twilio_account_sid /
// twilio_auth_token_encrypted / twilio_from_number,
// telnyx_api_key_encrypted / telnyx_from_number,
// textbee_api_key_encrypted, httpsms_api_key_encrypted /
// httpsms_from_number, smsgate_username /
// smsgate_password_encrypted for texts, and
// resend_api_key_encrypted / resend_from_email /
// sendgrid_api_key_encrypted / sendgrid_from_email /
// ses_access_key_id / ses_secret_access_key_encrypted /
// ses_from_email for email — plus whatsapp_phone_number_id /
// whatsapp_access_token_encrypted / whatsapp_enabled for the
// WhatsApp channel. Secrets are read ONLY from their
// *_encrypted columns (presence here means "a ciphertext is
// stored", never a decrypted value). "Configured" means ANY
// one provider for the channel is fully keyed — a key WITHOUT
// its sender identity does not count: Twilio needs all three
// of its columns; Telnyx needs key + from number; TextBee
// needs its key; httpSMS needs key + from number; SMSGate
// needs username + password; Resend and SendGrid need key +
// from email; SES needs both its key columns + from email;
// WhatsApp needs phone number ID + token AND whatsapp_enabled
// true. A mismatch fails closed (lookup error -> not
// configured); it never falls back to a shared account. Only a
// boolean is returned — credentials are never handed to the
// caller or logged; the dispatchers resolve them server-side
// again when they send.
async function resolveProvider(
  // Same client type serviceClient() returns (its inferred
  // SupabaseClient<any, "public", ...>); ReturnType<typeof
  // createClient> resolves to incompatible never-generics and the
  // build rejects the call sites (Slice 136 integration fix).
  sb: NonNullable<ReturnType<typeof serviceClient>>,
  userId: string,
  channel: Channel,
): Promise<{ configured: boolean }> {
  try {
    const columns =
      channel === 'sms'
        ? 'twilio_account_sid, twilio_auth_token_encrypted, twilio_from_number, telnyx_api_key_encrypted, telnyx_from_number, textbee_api_key_encrypted, httpsms_api_key_encrypted, httpsms_from_number, smsgate_username, smsgate_password_encrypted, smsgate_device_id'
        : channel === 'whatsapp'
          ? 'whatsapp_phone_number_id, whatsapp_access_token_encrypted, whatsapp_from_number, whatsapp_enabled'
          : 'resend_api_key_encrypted, resend_from_email, sendgrid_api_key_encrypted, sendgrid_from_email, ses_access_key_id, ses_secret_access_key_encrypted, ses_region, ses_from_email';
    const { data, error } = await sb
      .from('wholesaler_provider_settings')
      .select(columns)
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data) return { configured: false };
    const row = data as unknown as Record<string, unknown>;
    const has = (k: string) => typeof row[k] === 'string' && (row[k] as string).trim() !== '';
    if (channel === 'sms') {
      const twilioOk = has('twilio_account_sid') && has('twilio_auth_token_encrypted') && has('twilio_from_number');
      const telnyxOk = has('telnyx_api_key_encrypted') && has('telnyx_from_number');
      const textbeeOk = has('textbee_api_key_encrypted');
      const httpsmsOk = has('httpsms_api_key_encrypted') && has('httpsms_from_number');
      const smsgateOk = has('smsgate_username') && has('smsgate_password_encrypted');
      return { configured: twilioOk || telnyxOk || textbeeOk || httpsmsOk || smsgateOk };
    }
    if (channel === 'whatsapp') {
      const whatsappOk = has('whatsapp_phone_number_id') && has('whatsapp_access_token_encrypted') && row.whatsapp_enabled === true;
      return { configured: whatsappOk };
    }
    const sesOk = has('ses_access_key_id') && has('ses_secret_access_key_encrypted') && has('ses_region') && has('ses_from_email');
    const resendOk = has('resend_api_key_encrypted') && has('resend_from_email');
    const sendgridOk = has('sendgrid_api_key_encrypted') && has('sendgrid_from_email');
    return { configured: sesOk || resendOk || sendgridOk };
  } catch {
    return { configured: false };
  }
}

const SMS_PROVIDERS = ['twilio', 'telnyx', 'textbee', 'httpsms', 'smsgate'] as const;

// Decrypt one stored secret, or null when it cannot be
// decrypted. Never throws, never logs the value — the caller
// treats null as "not keyed". A missing MSG_ENCRYPTION_KEY is
// reported separately (see decryptErrorKind) so the route can
// answer encryption-not-configured instead of a generic
// not-configured.
async function decryptOrNull(enc: string | null): Promise<string | null> {
  if (!enc) return null;
  try {
    const plain = await decryptSecret(enc);
    return plain.trim() ? plain.trim() : null;
  } catch {
    return null;
  }
}

function decryptErrorKind(e: unknown): 'encryption-not-configured' | 'decrypt-failed' {
  const msg = e instanceof Error ? e.message : '';
  return /MSG_ENCRYPTION_KEY is not set/.test(msg) ? 'encryption-not-configured' : 'decrypt-failed';
}

// Resolve the CALLER's SMS sender for one in-app send: which
// SMS provider, and — for SMSGate only — the decrypted
// credentials to send with. The stored sms_provider
// preference wins; a per-send `provider` in the request body
// wins over the stored preference for THIS send only. Either
// way the choice only ever selects among the caller's own
// fully-keyed providers: a named-but-unkeyed provider is
// reported not-configured, never silently switched. Only
// SMSGate carries credentials out of this function — every
// other SMS provider answers { wired: false } and the route
// fails closed 503, because their transport lives in the
// (file-only, not deployed) dispatcher Edge Functions.
async function resolveSmsSender(
  sb: NonNullable<ReturnType<typeof serviceClient>>,
  userId: string,
  bodyProvider: string | null,
): Promise<
  | { provider: 'smsgate'; smsgate: { username: string; password: string; deviceId: string | null } }
  | { provider: 'twilio' | 'telnyx' | 'textbee' | 'httpsms'; wired: false }
  | { provider: null; reason: 'not-configured' | 'encryption-not-configured' | 'decrypt-failed'; detail: string }
> {
  try {
    const { data, error } = await sb
      .from('wholesaler_provider_settings')
      .select('sms_provider, twilio_account_sid, twilio_auth_token_encrypted, twilio_from_number, telnyx_api_key_encrypted, telnyx_from_number, textbee_api_key_encrypted, httpsms_api_key_encrypted, httpsms_from_number, smsgate_username, smsgate_password_encrypted, smsgate_device_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data) {
      return { provider: null, reason: 'not-configured', detail: 'No SMS provider is fully keyed for this account.' };
    }
    const row = data as unknown as Record<string, unknown>;
    const has = (k: string) => typeof row[k] === 'string' && (row[k] as string).trim() !== '';
    const keyed: string[] = [];
    if (has('twilio_account_sid') && has('twilio_auth_token_encrypted') && has('twilio_from_number')) keyed.push('twilio');
    if (has('telnyx_api_key_encrypted') && has('telnyx_from_number')) keyed.push('telnyx');
    if (has('textbee_api_key_encrypted')) keyed.push('textbee');
    if (has('httpsms_api_key_encrypted') && has('httpsms_from_number')) keyed.push('httpsms');
    if (has('smsgate_username') && has('smsgate_password_encrypted')) keyed.push('smsgate');
    const storedPref = typeof row.sms_provider === 'string' && (SMS_PROVIDERS as readonly string[]).includes(row.sms_provider) ? row.sms_provider : null;
    const pref = bodyProvider && (SMS_PROVIDERS as readonly string[]).includes(bodyProvider) ? bodyProvider : storedPref;
    const chosen = pref ? (keyed.includes(pref) ? pref : null) : (keyed[0] ?? null);
    if (!chosen) {
      if (pref) {
        return { provider: null, reason: 'not-configured', detail: `You picked ${pref} for SMS, but it is not fully keyed in My Providers.` };
      }
      return { provider: null, reason: 'not-configured', detail: 'No SMS provider is fully keyed for this account — Twilio, Telnyx, TextBee, httpSMS, or SMSGate can send once fully keyed in My Providers.' };
    }
    // `chosen` can only be one of the five SMS_PROVIDERS names
    // (keyed is built from exactly those five pushes; pref is
    // validated against SMS_PROVIDERS) and 'smsgate' is excluded
    // by the guard above, so the cast cannot hide a sixth name.
    // The literal union (not `provider: string`) keeps this a
    // discriminated union, so the call site narrows on provider.
    if (chosen !== 'smsgate') return { provider: chosen as 'twilio' | 'telnyx' | 'textbee' | 'httpsms', wired: false };
    // SMSGate: decrypt the caller's own password server-side.
    // A decrypt failure is fail-closed, never a plaintext
    // fallback — and never the old plain-text column, which
    // no longer exists.
    let password: string | null = null;
    try {
      password = await decryptOrNull(typeof row.smsgate_password_encrypted === 'string' ? row.smsgate_password_encrypted : null);
      if (!password) {
        // decryptOrNull swallows the cause; re-run once to
        // classify it (missing key vs corrupt value).
        await decryptSecret(typeof row.smsgate_password_encrypted === 'string' ? row.smsgate_password_encrypted : '');
      }
    } catch (e) {
      const kind = decryptErrorKind(e);
      return {
        provider: null,
        reason: kind,
        detail: kind === 'encryption-not-configured'
          ? 'Message encryption is not configured on this project yet (MSG_ENCRYPTION_KEY is missing) — provider secrets cannot be read until it is set.'
          : 'Your SMSGate password could not be read — re-enter it in My Providers.',
      };
    }
    if (!password) {
      return { provider: null, reason: 'not-configured', detail: 'SMSGate needs a username and password in My Providers.' };
    }
    return {
      provider: 'smsgate',
      smsgate: {
        username: row.smsgate_username as string,
        password,
        deviceId: typeof row.smsgate_device_id === 'string' && (row.smsgate_device_id as string).trim() ? (row.smsgate_device_id as string).trim() : null,
      },
    };
  } catch {
    return { provider: null, reason: 'not-configured', detail: 'The provider lookup did not complete, so nothing was sent.' };
  }
}

// Resolve the CALLER's WhatsApp sender: phone number ID +
// decrypted system-user token + display number, gated by
// whatsapp_enabled. WhatsApp is a separate channel — there is
// no provider preference to honour.
async function resolveWhatsAppSender(
  sb: NonNullable<ReturnType<typeof serviceClient>>,
  userId: string,
): Promise<
  | { whatsapp: { phoneNumberId: string; token: string; from: string | null }; enabled: true }
  | { provider: null; reason: 'not-configured' | 'not-enabled' | 'encryption-not-configured' | 'decrypt-failed'; detail: string }
> {
  try {
    const { data, error } = await sb
      .from('wholesaler_provider_settings')
      .select('whatsapp_phone_number_id, whatsapp_access_token_encrypted, whatsapp_from_number, whatsapp_enabled')
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data) {
      return { provider: null, reason: 'not-configured', detail: 'WhatsApp is not fully keyed for this account.' };
    }
    const row = data as unknown as Record<string, unknown>;
    const has = (k: string) => typeof row[k] === 'string' && (row[k] as string).trim() !== '';
    if (!has('whatsapp_phone_number_id') || !has('whatsapp_access_token_encrypted')) {
      return { provider: null, reason: 'not-configured', detail: 'WhatsApp needs a phone number ID and an access token in My Providers.' };
    }
    if (row.whatsapp_enabled !== true) {
      return { provider: null, reason: 'not-enabled', detail: 'WhatsApp is turned off for this account — turn it on in My Providers first. Nothing was sent.' };
    }
    let token: string | null = null;
    try {
      token = await decryptOrNull(typeof row.whatsapp_access_token_encrypted === 'string' ? row.whatsapp_access_token_encrypted : null);
      if (!token) {
        await decryptSecret(typeof row.whatsapp_access_token_encrypted === 'string' ? row.whatsapp_access_token_encrypted : '');
      }
    } catch (e) {
      const kind = decryptErrorKind(e);
      return {
        provider: null,
        reason: kind,
        detail: kind === 'encryption-not-configured'
          ? 'Message encryption is not configured on this project yet (MSG_ENCRYPTION_KEY is missing) — provider secrets cannot be read until it is set.'
          : 'Your WhatsApp access token could not be read — re-enter it in My Providers.',
      };
    }
    if (!token) {
      return { provider: null, reason: 'not-configured', detail: 'WhatsApp needs a phone number ID and an access token in My Providers.' };
    }
    return {
      whatsapp: {
        phoneNumberId: row.whatsapp_phone_number_id as string,
        token,
        from: typeof row.whatsapp_from_number === 'string' && (row.whatsapp_from_number as string).trim() ? (row.whatsapp_from_number as string).trim() : null,
      },
      enabled: true,
    };
  } catch {
    return { provider: null, reason: 'not-configured', detail: 'The provider lookup did not complete, so nothing was sent.' };
  }
}

// --- SMSGate (Slice 143) ----------------------------------------
// POST https://api.sms-gate.app/3rdparty/v1/messages, Basic
// Auth with the wholesaler's own username + password, body
// { textMessage: { text }, phoneNumbers: [E.164], deviceId? }.
// Verified against SMSGate's official docs:
// https://docs.sms-gate.app/features/sending-messages/
// (read 2026-11-29). Texts go out from the wholesaler's own
// Android phone + SIM. A 2xx answer means SMSGate accepted
// the message for the device.
const SMSGATE_URL = 'https://api.sms-gate.app/3rdparty/v1/messages';
// WhatsApp Cloud API version, pinned. v21.0 is the version
// Meta's own send samples use (Meta's docs host returned 403
// to this worker's fetcher 2026-11-29; see the header note).
const WHATSAPP_API_VERSION = 'v21.0';

async function sendViaSMSGate(
  s: { username: string; password: string; deviceId: string | null },
  to: string,
  body: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(SMSGATE_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${s.username}:${s.password}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        textMessage: { text: body },
        phoneNumbers: [to],
        ...(s.deviceId ? { deviceId: s.deviceId } : {}),
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return { ok: false, error: `SMSGate refused the request (HTTP ${res.status})${detail ? `: ${detail.slice(0, 200)}` : ''}.` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'SMSGate request failed.' };
  }
}

// --- WhatsApp Business Cloud API (Slice 143) --------------------
// POST https://graph.facebook.com/v21.0/{phone-number-id}/
// messages, Bearer system-user access token. Template shape:
// { messaging_product: "whatsapp", recipient_type:
// "individual", to: "<digits, no +>", type: "template",
// template: { name, language: { code }, components? } }.
// Text shape (in-window reply only): { messaging_product:
// "whatsapp", recipient_type: "individual", to, type: "text",
// text: { preview_url: false, body } }. A 200 with
// messages[0].id means Meta ACCEPTED the message, not that it
// was delivered. Source: developers.facebook.com/docs/whatsapp/
// cloud-api (Meta's docs host returned 403 to this worker's
// fetcher 2026-11-29; the endpoint is Meta's own published
// send shape as carried in Meta's samples). resolveWhatsAppSend
// below decides WHICH shape may be used — this function never
// decides that, and never converts free-form text into a
// template.
async function sendViaWhatsApp(
  s: { phoneNumberId: string; token: string },
  toDigits: string,
  template: WhatsAppTemplate | null,
  text: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const payload: Record<string, unknown> = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toDigits,
    };
    if (template) {
      payload.type = 'template';
      payload.template = {
        name: template.name,
        language: { code: template.language },
        ...(template.parameters.length > 0
          ? { components: [{ type: 'body', parameters: template.parameters.map((p) => ({ type: 'text', text: p })) }] }
          : {}),
      };
    } else {
      payload.type = 'text';
      payload.text = { preview_url: false, body: text };
    }
    const res = await fetch(
      `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${encodeURIComponent(s.phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      let msg = '';
      if (detail) {
        try {
          const parsed = JSON.parse(detail) as { error?: { message?: unknown } };
          if (typeof parsed?.error?.message === 'string') msg = parsed.error.message;
        } catch {
          msg = detail.slice(0, 200);
        }
      }
      return { ok: false, error: `WhatsApp refused the request (HTTP ${res.status})${msg ? `: ${msg.slice(0, 200)}` : ''}.` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'WhatsApp request failed.' };
  }
}

// WhatsApp 24-hour customer-service window, verified against
// the CALLER's own inbound WhatsApp rows in sms_messages: a
// free-form text reply is allowed only when this lead's number
// sent the wholesaler a WhatsApp message within the last 24
// hours. A lookup error fails closed (no window proven, no
// free-form send).
async function hasWhatsAppOpenWindow(
  sb: NonNullable<ReturnType<typeof serviceClient>>,
  userId: string,
  toDigits: string,
): Promise<boolean> {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const digits = toDigits.replace(/\D/g, '');
    const want = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
    const { data, error } = await sb
      .from('sms_messages')
      .select('from_number')
      .eq('user_id', userId)
      .eq('direction', 'inbound')
      .eq('provider', 'whatsapp')
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error || !data) return false;
    return (data as { from_number?: unknown }[]).some((r) => {
      if (typeof r.from_number !== 'string') return false;
      const d = r.from_number.replace(/\D/g, '');
      const key = d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
      return key === want;
    });
  } catch {
    return false;
  }
}

// HONEST TEMPLATE RULE, enforced here (Slice 143): a
// business-initiated WhatsApp message REQUIRES an approved
// Meta template. When the caller passes a template, the send
// is a template message and the log body records the template
// reference — never the free-form text as if it had been sent.
// When the caller passes free-form text, it is sent ONLY as a
// reply inside a verified 24-hour window; otherwise the send
// is REFUSED. Free-form text is never silently converted.
async function resolveWhatsAppSend(
  sb: NonNullable<ReturnType<typeof serviceClient>>,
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
    const logBody = `WhatsApp template "${t.name}" (${t.language})${t.parameters.length ? ': ' + t.parameters.join(', ') : ''}`;
    return { template: t, text, logBody };
  }
  if (!opts.whatsappInWindowReply) {
    return { refused: WHATSAPP_TEMPLATE_REQUIRED_MESSAGE };
  }
  const open = await hasWhatsAppOpenWindow(sb, callerId, e164);
  if (!open) {
    return {
      refused:
        'WhatsApp free-form text is only allowed inside the 24-hour customer-service window — no WhatsApp message from this number arrived in the last 24 hours, so this was refused. Send an approved Meta template instead (whatsapp_template { name, language }).',
    };
  }
  return { template: null, text, logBody: text };
}

// Log one outbound send to public.sms_messages (service-role
// client — the browser never writes this table). The `channel`
// column is NOT in the Slice 143 migration as written: the
// insert carries it and falls back to the pre-migration column
// set when it is missing, so a missing column never loses the
// row. A failed insert is logged server-side only and never
// changes the reported send result.
async function logSmsMessage(
  sb: NonNullable<ReturnType<typeof serviceClient>>,
  row: { user_id: string; provider: string; channel: string; to_number: string; from_number: string | null; body: string; status: string },
): Promise<void> {
  try {
    const { error } = await sb.from('sms_messages').insert({
      user_id: row.user_id,
      direction: 'outbound',
      provider: row.provider,
      channel: row.channel,
      to_number: row.to_number,
      from_number: row.from_number,
      body: row.body,
      status: row.status,
    });
    if (error) {
      if (/channel/i.test(error.message || '')) {
        const { error: retryError } = await sb.from('sms_messages').insert({
          user_id: row.user_id,
          direction: 'outbound',
          provider: row.provider,
          to_number: row.to_number,
          from_number: row.from_number,
          body: row.body,
          status: row.status,
        });
        if (retryError) console.log('[api/send] sms_messages insert failed — send result stands, log row lost:', retryError.message);
        return;
      }
      console.log('[api/send] sms_messages insert failed — send result stands, log row lost:', error.message);
    }
  } catch (e) {
    console.log('[api/send] sms_messages insert threw — send result stands, log row lost:', e instanceof Error ? e.message : 'unknown');
  }
}

function serviceClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

async function verifyUserId(req: Request): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token || !url || !anon) return null;
  try {
    const r = await fetch(`${url}/auth/v1/user`, { headers: { Authorization: `Bearer ${token}`, apikey: anon } });
    if (!r.ok) return null;
    const j = (await r.json()) as { id?: string };
    return j.id || null;
  } catch { return null; }
}

const NOT_CONNECTED_REASON =
  'Sending runs on your own provider accounts — none are connected for this account yet. In-app sending supports SMSGate (SMS) and WhatsApp (template-gated) through your own provider accounts; every other provider sends only through the dispatcher Edge Functions, which this route does not invoke, so nothing sends through them from inside the app yet.';

export async function GET(req: Request) {
  // Per-caller BYOK state: without a signed-in caller there is no
  // provider to resolve, so every channel reports not connected.
  const userId = await verifyUserId(req);
  if (!userId) {
    return Response.json({ sms: false, email: false, whatsapp: false, mode: 'not_configured', reason: NOT_CONNECTED_REASON });
  }
  const sb = serviceClient();
  if (!sb) {
    return Response.json({ sms: false, email: false, whatsapp: false, mode: 'not_configured', reason: 'Sending is not configured on the server.' }, { status: 500 });
  }
  const sms = await resolveProvider(sb, userId, 'sms');
  const email = await resolveProvider(sb, userId, 'email');
  const whatsapp = await resolveProvider(sb, userId, 'whatsapp');
  const both = sms.configured && email.configured;
  return Response.json({
    sms: sms.configured,
    email: email.configured,
    whatsapp: whatsapp.configured,
    mode: both ? 'byok' : 'not_configured',
    ...(both ? {} : { reason: NOT_CONNECTED_REASON }),
  });
}

export async function POST(req: Request) {
  const userId = await verifyUserId(req);
  if (!userId) return Response.json({ error: 'Sign in required.' }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; }
  catch { return Response.json({ error: 'Invalid request body.' }, { status: 400 }); }

  const channel = body.channel === 'email' ? 'email' : body.channel === 'whatsapp' ? 'whatsapp' : body.channel === 'sms' ? 'sms' : '';
  const leadId = typeof body.lead_id === 'string' ? body.lead_id : '';
  const text = typeof body.body === 'string' ? body.body.trim().slice(0, 1600) : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 200) : '';
  void subject; // Kept in the request contract; no email transport exists in this route yet to use it.
  if (!channel || !leadId) {
    return Response.json({ error: 'Channel and lead are required.' }, { status: 400 });
  }
  // WhatsApp template sends carry their content in the template
  // parameters, so the free-form body may be empty there — but
  // SMS and email always need a message body.
  if (channel !== 'whatsapp' && !text) {
    return Response.json({ error: 'A message is required.' }, { status: 400 });
  }
  // Parse the WhatsApp template up front so a malformed one
  // fails fast (400) before any gate or lookup runs.
  let whatsappTemplate: WhatsAppTemplate | null = null;
  if (channel === 'whatsapp') {
    const parsed = parseWhatsAppTemplateFromBody(body);
    if (parsed.error) {
      return Response.json({ error: parsed.error }, { status: 400 });
    }
    whatsappTemplate = parsed.template;
    if (!whatsappTemplate && !text) {
      return Response.json({ error: 'WhatsApp needs either a message to send as a reply inside the 24-hour window, or an approved Meta template (whatsapp_template { name, language }).' }, { status: 400 });
    }
  }

  const sb = serviceClient();
  if (!sb) return Response.json({ error: 'Sending is not configured on the server.' }, { status: 500 });

  // BYOK, fail closed: no provider configured for THIS caller means
  // no send — never a shared operator account, never a guess.
  const provider = await resolveProvider(sb, userId, channel as Channel);
  if (!provider.configured) {
    return Response.json({ error: channel === 'sms'
      ? 'Text sending is not connected for your account — connect your own SMS provider (Twilio, Telnyx, TextBee, httpSMS, or SMSGate) in your provider settings first.'
      : channel === 'whatsapp'
        ? 'WhatsApp is not connected for your account — connect your own WhatsApp Business number and token, and turn WhatsApp on, in your provider settings first.'
        : 'Email sending is not connected for your account — connect your own email provider in your provider settings first.' }, { status: 503 });
  }

  const { data: lead, error: lErr } = await sb
    .from('leads')
    .select('id, owner_id, property_address, phones, emails, consent_status, do_not_contact')
    .eq('id', leadId)
    .maybeSingle();
  if (lErr) return Response.json({ error: lErr.message }, { status: 500 });
  if (!lead || lead.owner_id !== userId) {
    return Response.json({ error: 'That lead is not in your office.' }, { status: 404 });
  }
  if (lead.do_not_contact || lead.consent_status === 'opted_out') {
    return Response.json({ error: 'This lead is marked Do Not Contact. Sending is closed.' }, { status: 403 });
  }
  if (lead.consent_status !== 'express_consent' && lead.consent_status !== 'requested_contact') {
    return Response.json({ error: 'In-app sending needs consent on file (express consent or requested contact). This lead has none recorded — record consent first, or use the tap-to-open channels.' }, { status: 403 });
  }

  const phones = (lead.phones || []) as string[];
  const emails = (lead.emails || []) as string[];
  const target = channel === 'email' ? (emails[0] || '') : (phones[0] || '');
  if (!target) {
    return Response.json({ error: channel === 'email' ? 'No email address on this lead.' : 'No phone number on this lead.' }, { status: 400 });
  }

  // Fail-closed blocklist re-check on the server — same hashes and
  // columns as /api/check-blocklist (address: lowercase, trimmed,
  // spaces collapsed; phone: digits only).
  const hashedAddress = await sha256Hex(String(lead.property_address || '').toLowerCase().trim().replace(/\s+/g, ' '));
  const addrHit = await sb.from('privacy_blocklist').select('id').eq('hashed_address', hashedAddress).limit(1);
  if (addrHit.error) {
    return Response.json({ error: 'The blocklist check did not complete, so nothing was sent.' }, { status: 500 });
  }
  let phoneBlocked = false;
  if (phones[0]) {
    const hashedPhone = await sha256Hex(phones[0].replace(/\D/g, ''));
    const phoneHit = await sb.from('privacy_blocklist').select('id').eq('hashed_phone', hashedPhone).limit(1);
    if (phoneHit.error) {
      return Response.json({ error: 'The blocklist check did not complete, so nothing was sent.' }, { status: 500 });
    }
    phoneBlocked = !!(phoneHit.data && phoneHit.data.length > 0);
  }
  if ((addrHit.data && addrHit.data.length > 0) || phoneBlocked) {
    return Response.json({ error: 'This contact is on the do-not-contact blocklist. Nothing was sent.' }, { status: 403 });
  }

  if (channel === 'sms' || channel === 'whatsapp') {
    const check = checkPhone(target);
    if (!check.valid || !check.e164) {
      return Response.json({ error: `That phone number fails the format check: ${check.reason}.` }, { status: 400 });
    }
  }

  // Slice 143 — TRANSPORT. SMSGate (SMS) and WhatsApp send
  // here, through the CALLER's own accounts only. Every other
  // SMS provider and email still have no transport in this
  // route: this route does not invoke their dispatcher Edge
  // Functions, so they fail closed 503 and nothing is sent
  // through any other path. Every send (and every provider
  // refusal) is logged to sms_messages; a failed log never
  // changes the reported result.
  if (channel === 'sms') {
    const check = checkPhone(target);
    const e164 = check.e164 as string;
    const bodyProviderRaw = typeof body.provider === 'string' ? body.provider.trim() : '';
    if (bodyProviderRaw && !(SMS_PROVIDERS as readonly string[]).includes(bodyProviderRaw)) {
      return Response.json({ error: `Unknown SMS provider "${bodyProviderRaw}".` }, { status: 400 });
    }
    const sender = await resolveSmsSender(sb, userId, bodyProviderRaw || null);
    // Narrow on 'detail', not on provider === null: this repo's
    // tsconfig has strict: false, so strictNullChecks is off and
    // a === null discriminant check cannot exclude union members
    // (null is assignable to every type). Only the failure member
    // carries `detail`, so the `in` check narrows correctly.
    if ('detail' in sender) {
      return Response.json({ error: sender.detail }, { status: 503 });
    }
    if (sender.provider !== 'smsgate') {
      return Response.json({ error: `Sending from inside the app through ${sender.provider} is not wired up yet — this route does not invoke the dispatcher. SMSGate and WhatsApp send from inside the app; for ${sender.provider}, use the tap-to-open channels, or send from BatchBlaster or a deal text, which use the deployed dispatcher.` }, { status: 503 });
    }
    const sent = await sendViaSMSGate(sender.smsgate, e164, text);
    await logSmsMessage(sb, {
      user_id: userId,
      provider: 'smsgate',
      channel: 'sms',
      to_number: e164,
      from_number: null,
      body: text,
      status: sent.ok ? 'sent' : 'failed',
    });
    if (!sent.ok) {
      return Response.json({ error: sent.error || 'SMSGate send failed.' }, { status: 502 });
    }
    return Response.json({ ok: true, provider: 'smsgate', channel: 'sms', to: e164 });
  }

  if (channel === 'whatsapp') {
    const check = checkPhone(target);
    const e164 = check.e164 as string;
    // Meta takes the number in international format WITHOUT
    // the "+": +1 (772) 971-6129 goes as 17729716129. The
    // country code stays — stripping it would misroute the
    // message (same as the dispatcher Edge Functions).
    const toDigits = e164.replace(/\D/g, '');
    const sender = await resolveWhatsAppSender(sb, userId);
    // Narrow on 'detail', not on provider === null — same
    // strict: false reason as the SMS branch above: only the
    // failure member carries `detail`.
    if ('detail' in sender) {
      return Response.json({ error: sender.detail }, { status: 503 });
    }
    const wa = (sender as { whatsapp: { phoneNumberId: string; token: string; from: string | null } }).whatsapp;
    const resolved = await resolveWhatsAppSend(sb, userId, e164, text, {
      whatsappTemplate,
      whatsappInWindowReply: body.whatsapp_in_window_reply === true,
    });
    if ('refused' in resolved) {
      return Response.json({ error: resolved.refused }, { status: 400 });
    }
    const sent = await sendViaWhatsApp(wa, toDigits, resolved.template, resolved.text);
    await logSmsMessage(sb, {
      user_id: userId,
      provider: 'whatsapp',
      channel: 'whatsapp',
      to_number: e164,
      from_number: wa.from,
      body: resolved.logBody,
      status: sent.ok ? 'sent' : 'failed',
    });
    if (!sent.ok) {
      return Response.json({ error: sent.error || 'WhatsApp send failed.' }, { status: 502 });
    }
    return Response.json({ ok: true, provider: 'whatsapp', channel: 'whatsapp', to: e164 });
  }

  // Email: still no transport in this route — this route does not
  // invoke the dispatcher. Fail closed.
  return Response.json({ error: 'Sending from inside the app is not wired up yet — this route does not invoke the dispatcher. Use the tap-to-open channels, or send from BatchBlaster or a deal text, which use the deployed dispatcher.' }, { status: 503 });
}
