import { createClient } from '@supabase/supabase-js';
import { createHash, createHmac } from 'crypto';
import { decryptSecret } from '../../../lib/msg-crypto';
import { buildRealtorNote, offerPropertyLine } from '../../../lib/offer-documents';
import {
  buildReferralFeeNotice,
  buildTermSheet,
  buildTitleEscrowLetter,
  buildTransactionalNote,
  type FundingPacketFields,
} from '../../../lib/contracts';
import { OPERATOR_EMAIL, type FundingRequest } from '../../../lib/funding';
import type { AcquisitionOffer } from '../../../lib/acquisition-offers';

// Slice 177 — in-portal DOCUMENT delivery, BYOK only.
//
// Why a new route instead of /api/send: read that route before
// reaching for it. Its POST is lead-bound by design (the
// recipient is a lead's first contact, behind consent / DNC /
// blocklist gates) and it has NO email transport at all — the
// email channel falls through to a fail-closed 503. The deployed
// dispatcher (send-buyer-blast) does send email through the
// caller's own keys, but only to the caller's own cash buyers
// (its one-to-one consent-basis fence) — a listing realtor and a
// title officer are not buyers, and weakening that fence for
// documents would break the rule it exists for. And
// lib/server-mail.ts is the platform's SHARED key behind one
// fixed template (lead alerts to the lead's owner) — its header
// states there is no route that lets a user send free-form mail
// through it, and this route does not change that.
//
// So this route is the narrow document class only, with fences
// at least as tight as the ones it sits beside:
//
//   * Sign-in required (the caller's JWT, verified exactly as
//     /api/send verifies it). One request sends ONE email.
//   * The client names only a document kind + a record id. The
//     DOCUMENT IS BUILT ON THE SERVER from the stored record
//     (the same lib builders the screens use) — no client text
//     is ever mailed, so this is not a free-form mailer.
//   * The record must be the caller's own (an acquisition offer
//     with owner_id = caller; a funding request the caller
//     requested, or any direct-track request when the caller is
//     the operator).
//   * The recipient is the address STORED on that record (the
//     offer's realtor_email; the request's title_officer_email).
//     The funding packet's recipient may be edited on screen
//     before sending (the title officer on a live deal is who
//     the requester says it is) — the address actually used is
//     written into the request's history, so the record shows
//     where the packet really went. The offer note's recipient
//     is never editable: it is the realtor saved on the offer.
//   * Sending runs ONLY through the CALLER's own email provider
//     keys (wholesaler_provider_settings, decrypted server-side
//     with MSG_ENCRYPTION_KEY — the /api/send pattern). No key,
//     no send: fail-closed 503 with the honest reason. No shared
//     operator key is read here, ever.
//   * A send is claimed only when the provider accepted it, and
//     the outcome is recorded where the record's own history
//     lives: the funding request's funding_request_history, and
//     for the offer note, the offer's own status move
//     (draft → sent, made by the client through the existing
//     owner-fenced status write after this route confirms).
//
// Transports are ported from the deployed send-buyer-blast
// dispatcher (Resend / SendGrid / SES with the caller's own
// credentials); the provider preference is the caller's stored
// email_provider when fully keyed, else the first fully keyed
// provider in Resend → SendGrid → SES order.

export const dynamic = 'force-dynamic';

type EmailProviderName = 'resend' | 'sendgrid' | 'ses';

interface EmailSender {
  provider: EmailProviderName;
  from: string;
  apiKey?: string;
  ses?: { accessKeyId: string; secretAccessKey: string; region: string };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function serviceClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

type Sb = NonNullable<ReturnType<typeof serviceClient>>;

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
  } catch {
    return null;
  }
}

async function decryptOrNull(enc: string | null): Promise<string | null> {
  if (!enc) return null;
  try {
    const plain = await decryptSecret(enc);
    return plain.trim() ? plain.trim() : null;
  } catch {
    return null;
  }
}

// Resolve the CALLER's email sender: which of their own
// providers is fully keyed, with the secret decrypted
// server-side. "Configured" mirrors /api/send's resolveProvider
// for the email channel exactly (Resend / SendGrid need key +
// from email; SES needs both key columns + region + from
// email) — a key without its sender identity does not count.
async function resolveEmailSender(
  sb: Sb,
  userId: string,
): Promise<{ sender: EmailSender | null; detail?: string }> {
  try {
    const { data, error } = await sb
      .from('wholesaler_provider_settings')
      .select('email_provider, resend_api_key_encrypted, resend_from_email, sendgrid_api_key_encrypted, sendgrid_from_email, ses_access_key_id, ses_secret_access_key_encrypted, ses_region, ses_from_email')
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data) {
      return { sender: null, detail: 'Email sending is not connected for your account — connect your own email provider (Resend, SendGrid, or SES) in My Providers first. Nothing was sent.' };
    }
    const row = data as unknown as Record<string, unknown>;
    const has = (k: string) => typeof row[k] === 'string' && (row[k] as string).trim() !== '';
    const candidates: EmailProviderName[] = [];
    if (has('resend_api_key_encrypted') && has('resend_from_email')) candidates.push('resend');
    if (has('sendgrid_api_key_encrypted') && has('sendgrid_from_email')) candidates.push('sendgrid');
    if (has('ses_access_key_id') && has('ses_secret_access_key_encrypted') && has('ses_region') && has('ses_from_email')) candidates.push('ses');
    if (candidates.length === 0) {
      return { sender: null, detail: 'Email sending is not connected for your account — connect your own email provider (Resend, SendGrid, or SES) in My Providers first. Nothing was sent.' };
    }
    const pref = typeof row.email_provider === 'string' && (candidates as string[]).includes(row.email_provider)
      ? (row.email_provider as EmailProviderName)
      : candidates[0];
    if (pref === 'resend') {
      const apiKey = await decryptOrNull(row.resend_api_key_encrypted as string);
      if (!apiKey) return { sender: null, detail: 'Your Resend key could not be read — re-enter it in My Providers. Nothing was sent.' };
      return { sender: { provider: 'resend', from: row.resend_from_email as string, apiKey } };
    }
    if (pref === 'sendgrid') {
      const apiKey = await decryptOrNull(row.sendgrid_api_key_encrypted as string);
      if (!apiKey) return { sender: null, detail: 'Your SendGrid key could not be read — re-enter it in My Providers. Nothing was sent.' };
      return { sender: { provider: 'sendgrid', from: row.sendgrid_from_email as string, apiKey } };
    }
    const secret = await decryptOrNull(row.ses_secret_access_key_encrypted as string);
    if (!secret) return { sender: null, detail: 'Your SES secret key could not be read — re-enter it in My Providers. Nothing was sent.' };
    return {
      sender: {
        provider: 'ses',
        from: row.ses_from_email as string,
        ses: { accessKeyId: row.ses_access_key_id as string, secretAccessKey: secret, region: row.ses_region as string },
      },
    };
  } catch {
    return { sender: null, detail: 'The provider lookup did not complete, so nothing was sent.' };
  }
}

async function providerErrorText(res: Response): Promise<string> {
  const detail = await res.text().catch(() => '');
  let msg = '';
  if (detail) {
    try {
      const parsed = JSON.parse(detail) as unknown;
      if (parsed && typeof parsed === 'object') {
        const err = (parsed as { error?: unknown }).error;
        if (typeof err === 'string' && err.trim()) msg = err.trim();
        else if (err && typeof err === 'object') {
          const m = (err as { message?: unknown }).message;
          if (typeof m === 'string' && m.trim()) msg = m.trim();
        }
        if (!msg) {
          const m = (parsed as { message?: unknown }).message;
          if (typeof m === 'string' && m.trim()) msg = m.trim();
        }
      }
    } catch {
      msg = detail.slice(0, 200);
    }
  }
  return `The provider refused the request (HTTP ${res.status})${msg ? `: ${msg.slice(0, 200)}` : ''}.`;
}

// Transports — ported from the deployed send-buyer-blast
// dispatcher so a document send behaves exactly like the
// platform's other BYOK email sends.
async function sendViaResend(sender: EmailSender, to: string, subject: string, body: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sender.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: sender.from, to: [to], subject, text: body }),
    });
    if (!res.ok) return { ok: false, error: await providerErrorText(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Resend request failed.' };
  }
}

async function sendViaSendGrid(sender: EmailSender, to: string, subject: string, body: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sender.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: to }] }],
        from: { email: sender.from },
        subject,
        content: [{ type: 'text/plain', value: body }],
      }),
    });
    if (!res.ok) return { ok: false, error: await providerErrorText(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'SendGrid request failed.' };
  }
}

// SES v2 REST + SigV4, the lib/server-mail.ts shape, signed
// with the CALLER's own SES keys (never the platform's).
async function sendViaSes(sender: EmailSender, to: string, subject: string, body: string): Promise<{ ok: boolean; error?: string }> {
  const ses = sender.ses;
  if (!ses) return { ok: false, error: 'SES is not keyed for this account.' };
  try {
    const host = `email.${ses.region}.amazonaws.com`;
    const path = '/v2/email/outbound-emails';
    const payload = JSON.stringify({
      FromEmailAddress: sender.from,
      Destination: { ToAddresses: [to] },
      Content: {
        Simple: {
          Subject: { Data: subject, Charset: 'UTF-8' },
          Body: { Text: { Data: body, Charset: 'UTF-8' } },
        },
      },
    });
    const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
    const hmac = (key: Buffer | string, s: string) => createHmac('sha256', key).update(s, 'utf8').digest();
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256(payload);
    const canonicalHeaders = `host:${host}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = 'host;x-amz-date';
    const canonicalRequest = ['POST', path, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
    const scope = `${dateStamp}/${ses.region}/ses/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonicalRequest)].join('\n');
    const kDate = hmac('AWS4' + ses.secretAccessKey, dateStamp);
    const kRegion = hmac(kDate, ses.region);
    const kService = hmac(kRegion, 'ses');
    const kSigning = hmac(kService, 'aws4_request');
    const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');
    const authorization = `AWS4-HMAC-SHA256 Credential=${ses.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    const res = await fetch(`https://${host}${path}`, {
      method: 'POST',
      headers: { Authorization: authorization, 'X-Amz-Date': amzDate, 'content-type': 'application/json' },
      body: payload,
    });
    if (!res.ok) return { ok: false, error: await providerErrorText(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'SES request failed.' };
  }
}

async function sendEmail(sender: EmailSender, to: string, subject: string, body: string): Promise<{ ok: boolean; error?: string }> {
  if (sender.provider === 'resend') return sendViaResend(sender, to, subject, body);
  if (sender.provider === 'sendgrid') return sendViaSendGrid(sender, to, subject, body);
  return sendViaSes(sender, to, subject, body);
}

const PROVIDER_LABEL: Record<EmailProviderName, string> = { resend: 'Resend', sendgrid: 'SendGrid', ses: 'SES' };

export async function GET(req: Request) {
  const userId = await verifyUserId(req);
  if (!userId) return Response.json({ email: false });
  const sb = serviceClient();
  if (!sb) return Response.json({ email: false });
  const resolved = await resolveEmailSender(sb, userId);
  return Response.json({ email: !!resolved.sender });
}

export async function POST(req: Request) {
  const userId = await verifyUserId(req);
  if (!userId) return Response.json({ error: 'Sign in required.' }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const kind = body.kind === 'acquisition_offer_note' || body.kind === 'funding_packet' ? body.kind : '';
  const recordId = typeof body.record_id === 'string' ? body.record_id.trim() : '';
  if (!kind || !recordId) {
    return Response.json({ error: 'A document kind and a record are required.' }, { status: 400 });
  }

  const sb = serviceClient();
  if (!sb) return Response.json({ error: 'Sending is not configured on the server.' }, { status: 500 });

  // BYOK, fail closed — resolved before any record is read, so
  // an unkeyed caller gets the honest reason either way.
  const resolved = await resolveEmailSender(sb, userId);
  if (!resolved.sender) {
    return Response.json({ error: resolved.detail }, { status: 503 });
  }
  const sender = resolved.sender;
  const providerLabel = PROVIDER_LABEL[sender.provider];

  if (kind === 'acquisition_offer_note') {
    const { data: offer, error } = await sb
      .from('acquisition_offers')
      .select('id, owner_id, property_address, city, state, zip, lead_name, realtor_name, realtor_email, offer_amount, target_assignment_fee')
      .eq('id', recordId)
      .maybeSingle();
    if (error) return Response.json({ error: error.message }, { status: 500 });
    if (!offer || (offer as AcquisitionOffer).owner_id !== userId) {
      return Response.json({ error: 'That offer is not in your office.' }, { status: 404 });
    }
    const row = offer as AcquisitionOffer;
    const to = (row.realtor_email || '').trim();
    if (!to || !EMAIL_RE.test(to)) {
      return Response.json({ error: 'No realtor email is saved on this offer — add the listing realtor\'s email on the offer first. Nothing was sent.' }, { status: 400 });
    }
    const { data: profile } = await sb
      .from('profiles')
      .select('company, full_name')
      .eq('id', userId)
      .maybeSingle();
    const p = (profile || {}) as Record<string, unknown>;
    const buyerName = (typeof p.company === 'string' && p.company.trim()) || (typeof p.full_name === 'string' ? p.full_name.trim() : '');
    const note = buildRealtorNote(row, buyerName);
    const subject = `Offer on ${offerPropertyLine(row)}`;
    const sent = await sendEmail(sender, to, subject, note);
    if (!sent.ok) {
      return Response.json({ error: sent.error || 'The send failed.' }, { status: 502 });
    }
    return Response.json({ ok: true, provider: sender.provider, to });
  }

  // funding_packet
  const { data: request, error } = await sb
    .from('funding_requests')
    .select('id, requester_id, routing_track, status, financing_type, borrowing_entity_name, entity_state, property_address, purchase_price, loan_amount_requested, estimated_arv, target_closing_date, title_company_name, title_officer_email, fee_percentage, interest_rate, loan_term_months, created_at')
    .eq('id', recordId)
    .maybeSingle();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!request) return Response.json({ error: 'That funding request was not found.' }, { status: 404 });
  const r = request as unknown as FundingRequest & { routing_track?: string };
  let actorRole: 'requester' | 'operator' = 'requester';
  if (r.requester_id !== userId) {
    const { data: profile } = await sb.from('profiles').select('email').eq('id', userId).maybeSingle();
    const email = (profile as { email?: string } | null)?.email || '';
    if (email !== OPERATOR_EMAIL) {
      return Response.json({ error: 'That funding request is not yours.' }, { status: 404 });
    }
    actorRole = 'operator';
  }
  if (r.routing_track !== 'direct_feet_washers') {
    return Response.json({ error: 'Packets can be sent from here for direct-track requests only — ISO-network packets live with the matched lenders. Nothing was sent.' }, { status: 400 });
  }
  const edited = typeof body.recipient === 'string' ? body.recipient.trim() : '';
  const to = edited || (r.title_officer_email || '').trim();
  if (!to || !EMAIL_RE.test(to)) {
    return Response.json({ error: 'No title officer email to send to — the request carries none and none was typed. Nothing was sent.' }, { status: 400 });
  }
  const fields: FundingPacketFields = {
    loan_amount: r.loan_amount_requested ?? null,
    effective_date: r.created_at ? String(r.created_at).slice(0, 10) : new Date().toISOString().slice(0, 10),
    closing_date: r.target_closing_date || '',
    property_address: r.property_address || '',
    borrower_entity: r.borrowing_entity_name || '',
    borrower_state: r.entity_state || '',
    title_company: r.title_company_name || '',
    title_officer_email: to,
    purchase_price: r.purchase_price ?? null,
    estimated_arv: r.estimated_arv ?? null,
    financing_type: r.financing_type,
    referral_fee_percent: r.fee_percentage ?? null,
    interest_rate: r.interest_rate != null ? `${r.interest_rate}% per year` : null,
    loan_term_months: r.loan_term_months != null ? `${r.loan_term_months} months` : null,
    term_sheet_draft: !['term_sheet_issued', 'clear_to_close', 'funded'].includes(r.status),
    lender_company: 'The Feet Washers, Inc.',
  };
  const packetText = [
    buildTransactionalNote(fields),
    buildTitleEscrowLetter(fields),
    buildReferralFeeNotice(fields),
    buildTermSheet(fields),
  ].join('\n\n----------------------------------------\n\n');
  const subject = `Transactional funding packet — ${r.property_address || 'property address not given'}`;
  const sent = await sendEmail(sender, to, subject, packetText);
  if (!sent.ok) {
    return Response.json({ error: sent.error || 'The send failed.' }, { status: 502 });
  }
  // The send is recorded in the request's own history — the
  // same store every status move lands in. A failed log never
  // changes the reported result (the email did go out), and the
  // response says the log failed so nothing is silently lost.
  let logged = true;
  try {
    const { error: logError } = await sb.from('funding_request_history').insert({
      funding_request_id: r.id,
      changed_by: userId,
      actor_role: actorRole,
      old_status: r.status,
      new_status: r.status,
      note: `Funding packet emailed to ${to} via the sender's own ${providerLabel} account (in-portal document send).`,
    });
    if (logError) logged = false;
  } catch {
    logged = false;
  }
  return Response.json({ ok: true, provider: sender.provider, to, logged });
}
