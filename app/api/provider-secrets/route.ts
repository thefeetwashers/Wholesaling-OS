import { createClient } from '@supabase/supabase-js';
import { encryptSecret } from '../../../lib/msg-crypto';

// Slice 143 — server-side encrypted save for BYOK provider
// secrets. THE browser never writes a provider secret: there
// is no browser save path for a secret anywhere in this app.
// MyProviders POSTs here; this route encrypts with
// MSG_ENCRYPTION_KEY (lib/msg-crypto.ts, AES-256-GCM) and
// writes ONLY the *_encrypted columns. Identity fields
// (usernames, device IDs, phone number IDs, from numbers, the
// WhatsApp toggle) are not secrets and pass through plain.
//
// FAIL CLOSED: when MSG_ENCRYPTION_KEY is absent or empty and
// the request carries any non-null secret, the WHOLE save is
// refused with 503 and NOTHING is written — no field is saved
// without its secret, so the store can never hold a half-saved
// provider. A null secret value CLEARS that encrypted column
// (the provider-switch NULLing from MyProviders). A request
// carrying only identity fields needs no key and saves
// normally. The caller is identified by their own Supabase
// JWT (same verifyUserId pattern as app/api/send/route.ts);
// the user_id in the body, if any, is ignored. Values are
// never logged. No secret is ever returned.

// Plain browser-side secret name -> encrypted column. The
// browser sends the plain names it already uses; this route
// is the ONLY place that maps them to *_encrypted columns.
const SECRET_COLUMNS: Record<string, string> = {
  batchdata_api_key: 'batchdata_api_key_encrypted',
  resend_api_key: 'resend_api_key_encrypted',
  sendgrid_api_key: 'sendgrid_api_key_encrypted',
  ses_secret_access_key: 'ses_secret_access_key_encrypted',
  twilio_auth_token: 'twilio_auth_token_encrypted',
  telnyx_api_key: 'telnyx_api_key_encrypted',
  textbee_api_key: 'textbee_api_key_encrypted',
  httpsms_api_key: 'httpsms_api_key_encrypted',
  gemini_api_key: 'gemini_api_key_encrypted',
  groq_api_key: 'groq_api_key_encrypted',
  smsgate_password: 'smsgate_password_encrypted',
  whatsapp_access_token: 'whatsapp_access_token_encrypted',
  whatsapp_app_secret: 'whatsapp_app_secret_encrypted',
  whatsapp_verify_token: 'whatsapp_verify_token_encrypted',
  smsgate_webhook_signing_key: 'smsgate_webhook_signing_key_encrypted',
  rentcast_api_key: 'rentcast_api_key_encrypted',
};

// Identity (non-secret) columns the browser may set through
// this route. Anything not on either list is rejected with
// 400 — the route never writes an arbitrary column.
const FIELD_COLUMNS = new Set([
  'ai_provider',
  'email_provider',
  'sms_provider',
  'resend_from_email',
  'sendgrid_from_email',
  'ses_access_key_id',
  'ses_region',
  'ses_from_email',
  'twilio_account_sid',
  'twilio_from_number',
  'telnyx_from_number',
  'telnyx_public_key',
  'textbee_device_id',
  'httpsms_from_number',
  'httpsms_device_id',
  'smsgate_username',
  'smsgate_device_id',
  'whatsapp_phone_number_id',
  'whatsapp_from_number',
  'whatsapp_enabled',
  'connect_ccp_url',
]);

export const dynamic = 'force-dynamic';

const ENCRYPTION_NOT_CONFIGURED =
  'Encryption is not configured — your provider details were not saved. Ask the platform owner to set it up.';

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

export async function POST(req: Request) {
  const userId = await verifyUserId(req);
  if (!userId) return Response.json({ error: 'Sign in required.' }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; }
  catch { return Response.json({ error: 'Invalid request body.' }, { status: 400 }); }

  const secrets = (body.secrets ?? {}) as Record<string, unknown>;
  const fields = (body.fields ?? {}) as Record<string, unknown>;
  if (typeof secrets !== 'object' || secrets === null || Array.isArray(secrets)) {
    return Response.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) {
    return Response.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  // Validate everything BEFORE encrypting or writing anything.
  for (const k of Object.keys(secrets)) {
    if (!(k in SECRET_COLUMNS)) return Response.json({ error: `Unknown provider secret: ${k}.` }, { status: 400 });
    const v = secrets[k];
    if (v !== null && typeof v !== 'string') return Response.json({ error: `Invalid value for ${k}.` }, { status: 400 });
  }
  for (const k of Object.keys(fields)) {
    if (!FIELD_COLUMNS.has(k)) return Response.json({ error: `Unknown provider field: ${k}.` }, { status: 400 });
    const v = fields[k];
    if (v !== null && typeof v !== 'string' && typeof v !== 'boolean') {
      return Response.json({ error: `Invalid value for ${k}.` }, { status: 400 });
    }
  }
  if (Object.keys(secrets).length === 0 && Object.keys(fields).length === 0) {
    return Response.json({ error: 'Nothing to save.' }, { status: 400 });
  }

  // Encrypt FIRST, write second: a failure here refuses the
  // whole save and nothing reaches the database.
  const encrypted: Record<string, string | null> = {};
  try {
    for (const [k, v] of Object.entries(secrets)) {
      if (v === null) {
        encrypted[SECRET_COLUMNS[k]] = null;
      } else {
        const plain = (v as string).trim();
        if (plain === '') {
          // An empty secret input clears the stored secret
          // rather than storing an empty ciphertext.
          encrypted[SECRET_COLUMNS[k]] = null;
        } else {
          encrypted[SECRET_COLUMNS[k]] = await encryptSecret(plain);
        }
      }
    }
  } catch (err) {
    const m = err instanceof Error ? err.message : '';
    if (/MSG_ENCRYPTION_KEY/i.test(m)) {
      return Response.json({ error: ENCRYPTION_NOT_CONFIGURED }, { status: 503 });
    }
    return Response.json({ error: 'Could not encrypt a provider secret — nothing was saved.' }, { status: 500 });
  }

  const sb = serviceClient();
  if (!sb) return Response.json({ error: 'Saving is not configured on the server.' }, { status: 500 });

  const row: Record<string, string | boolean | null> = { user_id: userId, ...encrypted };
  for (const [k, v] of Object.entries(fields)) {
    row[k] = v as string | boolean | null;
  }
  const { error } = await sb.from('wholesaler_provider_settings').upsert(row, { onConflict: 'user_id' });
  if (error) {
    // Never echo the error detail when it could carry a value;
    // the message here names the table only.
    return Response.json({ error: 'Saving failed — your provider details were not saved.' }, { status: 500 });
  }
  return Response.json({ ok: true });
}
