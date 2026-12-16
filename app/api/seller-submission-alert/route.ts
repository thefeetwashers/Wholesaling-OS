import { createClient } from '@supabase/supabase-js';
import { alertLeadOwner } from '../../../lib/lead-alert';

// Slice 174 (SEL-2) — after the public seller form's step-1 RPC
// creates a lead, the page calls this route once so the lead's
// owner gets the same new-lead alert the voice intake and the
// ingest API already send. The form itself talks to Supabase
// directly (lib/storefront.ts), and lib/lead-alert.ts is
// server-only, so the alert needs this server hop.
//
// The route is deliberately narrow and paranoid, in the
// /api/track-token pattern: it acts only when the named lead
// belongs to the named page's owner, carries the 'Seller landing
// page' source, and was created within the same 2-hour freshness
// window. Anything else is a plain 404 with no detail. The alert
// itself is best-effort by contract (lib/lead-alert.ts): with no
// mail provider configured it quietly does nothing, and a failed
// send is swallowed there — this route never claims an email was
// sent, and the seller's submission never depends on it.

export const dynamic = 'force-dynamic';

const FRESH_MS = 2 * 60 * 60 * 1000;

// One alert attempt per lead per process window — a retried or
// double-fired page call must not double-email the owner.
const attempted = new Map<string, number>();

export async function POST(req: Request) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return Response.json({ error: 'Alerts are not configured.' }, { status: 503 });
  }
  let body: { lead_id?: unknown; slug?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: 'Expected a JSON body.' }, { status: 400 });
  }
  const leadId = String(body.lead_id || '').trim();
  const slug = String(body.slug || '').toLowerCase().trim();
  if (!leadId || !slug) return Response.json({ error: 'Missing lead or page.' }, { status: 400 });

  const last = attempted.get(leadId);
  if (last && Date.now() - last < FRESH_MS) return Response.json({ ok: true });
  attempted.set(leadId, Date.now());

  const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: profile } = await service
    .from('profiles')
    .select('id')
    .eq('public_slug', slug)
    .eq('seller_page_enabled', true)
    .eq('admin_suspended', false)
    .maybeSingle();
  if (!profile) return Response.json({ error: 'Not found.' }, { status: 404 });

  const { data: lead } = await service
    .from('leads')
    .select('owner_id, list_source, created_at, property_address, is_partial')
    .eq('id', leadId)
    .maybeSingle();
  if (!lead || lead.owner_id !== profile.id) return Response.json({ error: 'Not found.' }, { status: 404 });
  if (lead.list_source !== 'Seller landing page') return Response.json({ error: 'Not found.' }, { status: 404 });
  if (Date.now() - Date.parse(lead.created_at as string) > FRESH_MS) {
    return Response.json({ error: 'Not found.' }, { status: 404 });
  }

  await alertLeadOwner(service, profile.id as string, {
    address: String(lead.property_address || ''),
    source: 'Seller landing page form',
    detail: lead.is_partial
      ? 'Step 1 was submitted from the seller page (name, address, and contact are saved; the details step may still follow).'
      : 'Submitted from the seller page form.',
  });
  return Response.json({ ok: true });
}
