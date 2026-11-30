// Slice 134 — SMS helpers (BYOK). One shared home for everything
// SMS text handling so no component invents its own escaping,
// opt-out check, or Edge Function error handling.
//
// Rules:
//   * Message bodies render as React text ({body} as children) —
//     NEVER raw HTML injection. escapeSmsText
//     exists only for the rare case a body must be placed inside
//     an HTML string; it is NEVER applied before sending (that
//     would corrupt the message) and NEVER a substitute for
//     rendering as text.
//   * The browser NEVER writes to public.sms_messages — every
//     send is logged server-side by the dispatcher. These helpers
//     only read the caller's own rows.
//   * No send is ever reported unless the dispatcher says it
//     happened. A missing (not yet deployed) function or an
//     unconnected provider is reported honestly, never as a sent
//     message.
//   * No fictional-range numbers anywhere: these helpers route
//     through lib/phone, which rejects the reserved fictional
//     range, and no example number is invented here.

import { supabase, supabaseConfigured } from './supabase';
import { checkPhone, normalizePhones } from './phone';
import { extractEdgeFunctionError } from './ai-copilot';

// Re-exported so blasters use the one phone implementation:
// checkPhone answers "could this be a real number, and what is
// its standard +1 form?" (format only — never active/owner), and
// normalizePhones validates a list, returning valid numbers in
// E.164 form and a count of invalid entries.
export { checkPhone, normalizePhones } from './phone';

// Escape a message body for the rare case it must sit inside an
// HTML string. Rendering as React text is the default path and
// needs no escaping at all.
export function escapeSmsText(body: string): string {
  return (body || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// STOP keywords (CTIA): a message whose trimmed body starts with
// one of these, case-insensitive, is an opt-out. "STOP please"
// counts; "please STOP" counts too (Slice 145 — "please stop",
// with surrounding words allowed, e.g. "please stop texting
// me", is an opt-out in its own right, not just when STOP is
// the first word). Keep in sync with the STOP set in
// supabase/functions/sms-inbound/index.ts.
export const STOP_KEYWORDS = ['STOP', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT'] as const;

export function isStopKeyword(body: string): boolean {
  const text = (body || '').trim();
  if (!text) return false;
  if (STOP_KEYWORDS.some((k) => text.toUpperCase().startsWith(k))) return true;
  // "please stop" anywhere in the message, case-insensitive,
  // with surrounding words allowed.
  return /\bplease\s+stop\b/i.test(text);
}

// WhatsApp template (Slice 143) — shared by the browser
// callers and /api/send so both parse the same shapes. NO
// secrets here: a template is only a name + language +
// parameters, and the dispatcher is the authority on whether
// the template send actually happened.
//
// HONEST TEMPLATE RULE: business-initiated WhatsApp messages
// REQUIRE an approved Meta template (name + language).
// Free-form text is only allowed as a reply inside the
// 24-hour customer-service window — the dispatcher enforces
// that; this helper only parses what the caller passed.
export interface WhatsAppTemplate {
  name: string;
  language: string;
  parameters: string[];
}

export const WHATSAPP_TEMPLATE_REQUIRED_MESSAGE =
  'WhatsApp business-initiated messages require an approved Meta template (whatsapp_template { name, language }). Free-form text is only allowed as a reply inside the 24-hour customer-service window — pass whatsapp_in_window_reply: true only when replying to a WhatsApp message from this number in the last 24 hours. Nothing was sent.';

// Parse a WhatsApp template out of a send payload, accepting
// both shapes the UI sends: the object form
// whatsapp_template: { name, language, parameters? } and the
// flat form template_name / template_language /
// template_parameters?. Returns { template: null, error: null }
// when no template was passed at all (the caller is sending
// free-form text, which the dispatcher then gates on the
// 24-hour window), and { template: null, error } on a
// malformed template (present but unusable) so the caller
// fails fast instead of sending something it did not mean.
// Mirrors the copy in the send-buyer-blast /
// send-invite-blast Edge Functions — keep all three in sync.
export function parseWhatsAppTemplateFromBody(
  body: Record<string, unknown> | null,
): { template: WhatsAppTemplate | null; error: string | null } {
  const raw = body?.whatsapp_template;
  let name = '';
  let language = '';
  let paramsRaw: unknown[] = [];
  if (raw !== undefined && raw !== null) {
    const t = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    name = typeof t.name === 'string' ? t.name.trim() : '';
    language = typeof t.language === 'string' ? t.language.trim() : '';
    paramsRaw = Array.isArray(t.parameters) ? t.parameters : [];
  } else if (body?.template_name !== undefined || body?.template_language !== undefined) {
    name = typeof body.template_name === 'string' ? body.template_name.trim() : '';
    language = typeof body.template_language === 'string' ? body.template_language.trim() : '';
    paramsRaw = Array.isArray(body.template_parameters) ? body.template_parameters : [];
  } else {
    return { template: null, error: null };
  }
  if (!name) return { template: null, error: 'A WhatsApp template needs a name — the name of a template Meta approved for this number.' };
  if (!/^[a-z]{2}(_[A-Z]{2})?$/.test(language)) {
    return { template: null, error: 'A WhatsApp template needs a Meta language code such as en_US.' };
  }
  const parameters = paramsRaw
    .filter((p): p is string => typeof p === 'string')
    .map((p) => p.slice(0, 1024));
  return { template: { name, language, parameters }, error: null };
}

// Split pasted numbers (one per line, commas or newlines) into
// individual entries, dropping blanks.
export function parsePastedNumbers(text: string): string[] {
  return (text || '')
    .split(/[\n\r,]+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

// Normalize a pasted list: valid numbers come back in E.164 form,
// deduplicated in first-seen order; invalid entries are kept
// exactly as entered so the caller can report how many were
// dropped. Nothing invalid is ever sent.
export function normalizeSmsPhones(list: string[]): { valid: string[]; invalid: string[] } {
  const valid: string[] = [];
  const seen = new Set<string>();
  const invalid: string[] = [];
  for (const entry of list) {
    const c = checkPhone(entry);
    if (c.valid && c.e164) {
      if (!seen.has(c.e164)) {
        seen.add(c.e164);
        valid.push(c.e164);
      }
    } else {
      invalid.push(entry);
    }
  }
  return { valid, invalid };
}

// One sms_messages row — the caller's own texts, both directions.
// Columns are the Slice 134 contract (migration in parallel):
// id, user_id (owning wholesaler), direction, from_number,
// to_number, body, provider, status, created_at.
// Slice 143 — channel ('sms' | 'whatsapp'). The column is NOT
// in the Slice 143 migration as written (Worker A), so it is
// OPTIONAL here and read defensively (see loadMySmsMessages):
// the inbox never crashes without it, and shows the label if a
// later migration adds the column.
export interface SmsMessage {
  id: string;
  user_id: string;
  direction: 'inbound' | 'outbound';
  from_number: string;
  to_number: string;
  body: string;
  provider: string | null;
  status: string | null;
  created_at: string;
  channel?: string | null;
}

// Explicit column list — never a star select on this table.
export const SMS_MESSAGE_SELECT =
  'id, user_id, direction, from_number, to_number, body, provider, status, created_at';

// Slice 143 — the same list plus the channel column, used only
// as a first attempt (see loadMySmsMessages).
export const SMS_MESSAGE_SELECT_WITH_CHANNEL = `${SMS_MESSAGE_SELECT}, channel`;

export async function loadMySmsMessages(userId: string, limit = 200): Promise<SmsMessage[]> {
  if (!supabaseConfigured || !supabase) return [];
  // Slice 143 — try the channel column first; the column is
  // NOT in the Slice 143 migration as written, so that select
  // errors and falls back to the Slice 134 list. A row without
  // a channel simply has no channel label — never a crash,
  // never a guessed channel.
  const { data, error } = await supabase
    .from('sms_messages')
    .select(SMS_MESSAGE_SELECT_WITH_CHANNEL)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (!error) return (data || []) as SmsMessage[];
  if (/channel/.test(error.message || '')) {
    const fallback = await supabase
      .from('sms_messages')
      .select(SMS_MESSAGE_SELECT)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (fallback.error) throw fallback.error;
    return (fallback.data || []) as SmsMessage[];
  }
  throw error;
}

// The other party in a message: the sender for inbound, the
// recipient for outbound. Conversations group on this number.
export function smsCounterpart(m: SmsMessage): string {
  return m.direction === 'inbound' ? m.from_number : m.to_number;
}

// Opt-out lookup for the caller's OWN cash buyers. Returns the
// opted-out phones as a set holding both the E.164 form and the
// digits-only form, so a provider-formatted number still matches.
// optOutUnknown is true when the sms_opt_out column is not applied
// yet (Slice 134 migration pending) — callers must say so instead
// of claiming no one opted out.
export async function loadBuyerOptOutPhones(
  userId: string,
): Promise<{ optedOut: Set<string>; optOutUnknown: boolean }> {
  const empty = { optedOut: new Set<string>(), optOutUnknown: false };
  if (!supabaseConfigured || !supabase) return { ...empty, optOutUnknown: true };
  const collect = (rows: unknown[]): Set<string> => {
    const set = new Set<string>();
    for (const row of rows as { phone?: unknown; sms_opt_out?: unknown }[]) {
      if (row.sms_opt_out !== true) continue;
      const phone = typeof row.phone === 'string' ? row.phone.trim() : '';
      if (!phone) continue;
      const c = checkPhone(phone);
      if (c.valid && c.e164) set.add(c.e164);
      set.add(phone.replace(/\D/g, ''));
      set.add(phone);
    }
    return set;
  };
  const { data, error } = await supabase
    .from('cash_buyers')
    .select('phone, sms_opt_out')
    .eq('user_id', userId);
  if (error) {
    // Defensive read: before the Slice 134 migration applies, the
    // sms_opt_out column does not exist and this select errors.
    // Retry on phone alone — opt-out state is then unknown, not
    // "nobody opted out".
    if (/sms_opt_out/.test(error.message || '')) {
      const fallback = await supabase
        .from('cash_buyers')
        .select('phone')
        .eq('user_id', userId);
      if (fallback.error) throw fallback.error;
      return { optedOut: new Set<string>(), optOutUnknown: true };
    }
    throw error;
  }
  return { optedOut: collect((data || []) as unknown[]), optOutUnknown: false };
}

// True when this phone matches an opted-out buyer (E.164 or
// digits-only comparison).
export function isOptedOutPhone(phone: string, optedOut: Set<string>): boolean {
  const raw = (phone || '').trim();
  if (!raw) return false;
  const c = checkPhone(raw);
  if (c.valid && c.e164 && optedOut.has(c.e164)) return true;
  if (optedOut.has(raw.replace(/\D/g, ''))) return true;
  return optedOut.has(raw);
}

// Slice 143 — WhatsApp opt-out lookup for the caller's OWN cash
// buyers (cash_buyers.whatsapp_opt_out). Same pattern as
// loadBuyerOptOutPhones, plus `onFile`: every buyer phone on
// file, so a caller can tell "no WhatsApp consent on file" (a
// number with no CRM row at all) apart from "opted out". A
// WhatsApp broadcast goes only to numbers on file that have not
// opted out — a pasted number with no buyer row has no consent
// record and is skipped, never assumed. optOutUnknown is true
// when the whatsapp_opt_out column is not applied yet (Slice 143
// migration pending) — callers must say so instead of claiming
// nobody opted out.
export async function loadBuyerWhatsappOptOutPhones(
  userId: string,
): Promise<{ optedOut: Set<string>; onFile: Set<string>; optOutUnknown: boolean }> {
  const empty = { optedOut: new Set<string>(), onFile: new Set<string>(), optOutUnknown: false };
  if (!supabaseConfigured || !supabase) return { ...empty, optOutUnknown: true };
  const addForms = (set: Set<string>, phone: string) => {
    const c = checkPhone(phone);
    if (c.valid && c.e164) set.add(c.e164);
    set.add(phone.replace(/\D/g, ''));
    set.add(phone);
  };
  const collect = (rows: unknown[]): { optedOut: Set<string>; onFile: Set<string> } => {
    const optedOut = new Set<string>();
    const onFile = new Set<string>();
    for (const row of rows as { phone?: unknown; whatsapp_opt_out?: unknown }[]) {
      const phone = typeof row.phone === 'string' ? row.phone.trim() : '';
      if (!phone) continue;
      addForms(onFile, phone);
      if (row.whatsapp_opt_out === true) addForms(optedOut, phone);
    }
    return { optedOut, onFile };
  };
  const { data, error } = await supabase
    .from('cash_buyers')
    .select('phone, whatsapp_opt_out')
    .eq('user_id', userId);
  if (error) {
    // Defensive read: before the Slice 143 migration applies,
    // the whatsapp_opt_out column does not exist and this select
    // errors. Retry on phone alone — opt-out state is then
    // unknown, not "nobody opted out".
    if (/whatsapp_opt_out/.test(error.message || '')) {
      const fallback = await supabase
        .from('cash_buyers')
        .select('phone')
        .eq('user_id', userId);
      if (fallback.error) throw fallback.error;
      const onFile = new Set<string>();
      for (const row of (fallback.data || []) as { phone?: unknown }[]) {
        const phone = typeof row.phone === 'string' ? row.phone.trim() : '';
        if (phone) addForms(onFile, phone);
      }
      return { optedOut: new Set<string>(), onFile, optOutUnknown: true };
    }
    throw error;
  }
  const { optedOut, onFile } = collect((data || []) as unknown[]);
  return { optedOut, onFile, optOutUnknown: false };
}

// Slice 145 — SMS consent-basis lookup for the caller's OWN
// cash buyers: every buyer phone on file (`onFile`) plus the
// opted-out subset (`optedOut`). A BatchBlaster SMS send needs
// a consent basis: the number is a buyer on file who has not
// opted out, or a lead with consent on file (see
// loadLeadConsentPhones). A number in neither set has no
// consent record and is rejected, never assumed. Same
// defensive pattern as loadBuyerOptOutPhones: optOutUnknown
// is true when the sms_opt_out column is not applied yet —
// callers must say so instead of claiming no one opted out.
export async function loadBuyerSmsConsentPhones(
  userId: string,
): Promise<{ optedOut: Set<string>; onFile: Set<string>; optOutUnknown: boolean }> {
  const empty = { optedOut: new Set<string>(), onFile: new Set<string>(), optOutUnknown: false };
  if (!supabaseConfigured || !supabase) return { ...empty, optOutUnknown: true };
  const addForms = (set: Set<string>, phone: string) => {
    const c = checkPhone(phone);
    if (c.valid && c.e164) set.add(c.e164);
    set.add(phone.replace(/\D/g, ''));
    set.add(phone);
  };
  const collect = (rows: unknown[]): { optedOut: Set<string>; onFile: Set<string> } => {
    const optedOut = new Set<string>();
    const onFile = new Set<string>();
    for (const row of rows as { phone?: unknown; sms_opt_out?: unknown }[]) {
      const phone = typeof row.phone === 'string' ? row.phone.trim() : '';
      if (!phone) continue;
      addForms(onFile, phone);
      if (row.sms_opt_out === true) addForms(optedOut, phone);
    }
    return { optedOut, onFile };
  };
  const { data, error } = await supabase
    .from('cash_buyers')
    .select('phone, sms_opt_out')
    .eq('user_id', userId);
  if (error) {
    if (/sms_opt_out/.test(error.message || '')) {
      const fallback = await supabase
        .from('cash_buyers')
        .select('phone')
        .eq('user_id', userId);
      if (fallback.error) throw fallback.error;
      const onFile = new Set<string>();
      for (const row of (fallback.data || []) as { phone?: unknown }[]) {
        const phone = typeof row.phone === 'string' ? row.phone.trim() : '';
        if (phone) addForms(onFile, phone);
      }
      return { optedOut: new Set<string>(), onFile, optOutUnknown: true };
    }
    throw error;
  }
  const { optedOut, onFile } = collect((data || []) as unknown[]);
  return { optedOut, onFile, optOutUnknown: false };
}

// Slice 145 — lead consent lookup for the caller's OWN leads.
// Returns the DNC set (do_not_contact = true OR
// consent_status = 'opted_out') and the consented set
// (consent_status 'express_consent' or 'requested_contact',
// never DNC). Phones come from both the phones[] array and
// the skip-traced owner_phone. `unknown` is true when the
// lookup itself failed — callers must say the DNC/consent
// state could not be checked, never treat it as "nobody is
// DNC". A pasted BatchBlaster number that matches `dnc` is
// rejected; one that matches `consented` has a consent basis.
export async function loadLeadConsentPhones(
  userId: string,
): Promise<{ dnc: Set<string>; consented: Set<string>; unknown: boolean }> {
  const empty = { dnc: new Set<string>(), consented: new Set<string>(), unknown: false };
  if (!supabaseConfigured || !supabase) return { ...empty, unknown: true };
  const addForms = (set: Set<string>, phone: string) => {
    const c = checkPhone(phone);
    if (c.valid && c.e164) set.add(c.e164);
    set.add(phone.replace(/\D/g, ''));
    set.add(phone);
  };
  try {
    const { data, error } = await supabase
      .from('leads')
      .select('phones, owner_phone, do_not_contact, consent_status')
      .eq('owner_id', userId);
    if (error) throw error;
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
        for (const p of row.phones) if (typeof p === 'string' && p.trim()) phones.push(p.trim());
      }
      if (typeof row.owner_phone === 'string' && row.owner_phone.trim()) phones.push(row.owner_phone.trim());
      if (phones.length === 0) continue;
      const isDnc = row.do_not_contact === true || row.consent_status === 'opted_out';
      const hasConsent = row.consent_status === 'express_consent' || row.consent_status === 'requested_contact';
      for (const p of phones) {
        if (isDnc) addForms(dnc, p);
        else if (hasConsent) addForms(consented, p);
      }
    }
    return { dnc, consented, unknown: false };
  } catch {
    return { ...empty, unknown: true };
  }
}

// --- send-buyer-blast Edge Function (deployed Nov 29, 2026, verified ACTIVE) ---

export const NOT_DEPLOYED_MESSAGE =
  'The send function is not deployed yet — the owner deploys it from Supabase first. Nothing was sent.';

export const NOT_CONFIGURED_MESSAGE =
  'Sending is not connected for your account — connect your own SMS provider in My Providers first. Nothing was sent.';

function isNotDeployedMessage(msg: string): boolean {
  return /not deployed|not found|failed to send|failed to fetch|fetch failed|404/i.test(msg);
}

function isNotConfiguredMessage(msg: string): boolean {
  return /not[- ]connected|not configured|no .*key|no .*provider/i.test(msg);
}

export interface BlastResult {
  // True only when the dispatcher positively reported a send (or
  // per-recipient counts). Anything else is not a send.
  ok: boolean;
  sent?: number;
  skipped?: number;
  failed?: number;
  // Human-readable honest outcome — never a fake success.
  error: string | null;
  notDeployed: boolean;
  notConfigured: boolean;
  data: unknown;
}

// One invoke of the dispatcher. The dispatcher resolves the
// from-number from the caller's own provider settings, re-checks
// opt-out at send time, and logs the send server-side — the
// browser never writes to sms_messages. Payload shapes the
// dispatcher accepts: { channel: 'sms', body } plus either
// to / to_number for one recipient, or to_numbers (and
// audience: 'my-buyers') for a broadcast to the caller's own
// buyers. Slice 143 — the caller also passes `provider` (the
// picked SMS provider, or 'whatsapp') with every send, and a
// WhatsApp send carries `whatsapp_template: { name, language }`
// (the wholesaler's own approved Meta template — a WhatsApp
// send without them is refused by the caller, never sent
// free-form). The dispatcher is the authority on whether the
// channel/provider is actually connected; a not-deployed
// function or unconnected provider is reported honestly here.
// NOTE (Slice 143): the dispatcher now accepts channel
// 'whatsapp' + provider 'whatsapp' (and a per-send provider
// override for SMS) — see supabase/functions/send-buyer-blast.
// It is deployed (Nov 29, 2026, verified ACTIVE); a live send
// that ever hits a missing function still reports not-deployed honestly.
export async function invokeSendBuyerBlast(
  payload: Record<string, unknown>,
): Promise<BlastResult> {
  const fail = (error: string, notDeployed = false, notConfigured = false): BlastResult => ({
    ok: false,
    error,
    notDeployed,
    notConfigured,
    data: null,
  });
  if (!supabaseConfigured || !supabase) {
    return fail('Supabase is not configured on this deployment — nothing was sent.');
  }
  let data: unknown = null;
  try {
    const res = await supabase.functions.invoke('send-buyer-blast', { body: payload });
    data = res.data;
    if (res.error) {
      const { message } = await extractEdgeFunctionError(res.error);
      if (isNotDeployedMessage(message)) return fail(NOT_DEPLOYED_MESSAGE, true, false);
      if (isNotConfiguredMessage(message)) return fail(NOT_CONFIGURED_MESSAGE, false, true);
      return fail(`Not sent: ${message}`);
    }
  } catch {
    return fail('Not sent: the request did not complete.');
  }
  const d = (data && typeof data === 'object' ? data : {}) as {
    error?: unknown;
    ok?: unknown;
    success?: unknown;
    sent?: unknown;
    skipped?: unknown;
    failed?: unknown;
  };
  if (typeof d.error === 'string' && d.error) {
    if (isNotDeployedMessage(d.error)) return { ...fail(NOT_DEPLOYED_MESSAGE, true, false), data };
    if (isNotConfiguredMessage(d.error)) return { ...fail(NOT_CONFIGURED_MESSAGE, false, true), data };
    return { ...fail(`Not sent: ${d.error}`), data };
  }
  const num = (v: unknown): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) ? v : undefined;
  const sent = num(d.sent);
  const skipped = num(d.skipped);
  const failed = num(d.failed);
  const ok = d.ok === true || d.success === true || sent !== undefined;
  if (!ok) return { ...fail('Not sent: the dispatcher did not confirm a send.'), data };
  return { ok: true, sent, skipped, failed, error: null, notDeployed: false, notConfigured: false, data };
}
