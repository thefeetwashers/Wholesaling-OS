import { supabase, supabaseConfigured } from './supabase';

// Slice 177 — client half of the in-portal document send
// (app/api/document-send). The route builds the document on
// the server from the caller's OWN stored record and sends it
// through the caller's OWN email provider keys — the client
// names only the document kind and the record, plus (for the
// funding packet) the recipient as edited on screen. The
// result reported here is the route's own answer: a send is
// claimed only when the route says the provider accepted it.

export interface DocumentSendResult {
  ok: boolean;
  provider?: string;
  to?: string;
  logged?: boolean;
  error?: string;
}

async function sessionToken(): Promise<string | null> {
  if (!supabaseConfigured || !supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || null;
  } catch {
    return null;
  }
}

// Whether the signed-in caller's own email provider is fully
// keyed for document sends. Null = could not be checked (the
// send itself will answer honestly either way).
export async function documentEmailConfigured(): Promise<boolean | null> {
  const token = await sessionToken();
  if (!token) return null;
  try {
    const res = await fetch('/api/document-send', { headers: { authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    const j = (await res.json()) as { email?: boolean };
    return !!j.email;
  } catch {
    return null;
  }
}

export async function sendDocumentEmail(input: {
  kind: 'acquisition_offer_note' | 'funding_packet';
  recordId: string;
  recipient?: string;
}): Promise<DocumentSendResult> {
  const token = await sessionToken();
  if (!token) return { ok: false, error: 'Your session expired — sign in again. Nothing was sent.' };
  try {
    const res = await fetch('/api/document-send', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        kind: input.kind,
        record_id: input.recordId,
        ...(input.recipient ? { recipient: input.recipient } : {}),
      }),
    });
    const j = (await res.json().catch(() => ({}))) as DocumentSendResult;
    if (res.ok && j.ok) return j;
    return { ok: false, error: j.error || 'The send did not complete. Nothing was sent.' };
  } catch {
    return { ok: false, error: 'The send did not complete. Nothing was sent.' };
  }
}

export const DOCUMENT_PROVIDER_LABELS: Record<string, string> = {
  resend: 'Resend',
  sendgrid: 'SendGrid',
  ses: 'SES',
};
