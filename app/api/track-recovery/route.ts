import { createClient } from '@supabase/supabase-js';

// Slice 174 (SEL-4) — tracking-link recovery on a wholesaler's
// seller page. The seller types the email address or phone number
// they submitted with; on an EXACT match the route returns that
// submission's tracking link. The match is the whole fence:
//   * the lead must belong to THIS page's owner and carry the
//     'Seller landing page' source;
//   * the typed email must equal the stored email (compared
//     case-insensitively, surrounding spaces ignored), or the
//     typed phone's digits must equal the stored phone's digits
//     (a leading US 1 is ignored) — no partial or fuzzy matches;
//   * contact is checked against owner_email / owner_phone AND
//     the emails / phones arrays, because the storefront RPC
//     stores the submitted contact in the arrays (owner_email /
//     owner_phone are the skip-trace columns and are not what the
//     form writes — Step 0, Slice 174).
// No match returns one plain sentence and nothing else — never a
// hint about whether any lead exists for that contact. Attempts
// are rate-limited per (IP, page, contact) in memory, best-effort
// on a serverless runtime, stated as such.

export const dynamic = 'force-dynamic';

const attempts = new Map<string, number[]>();
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 5;

function rateLimited(req: Request, slug: string, contactKey: string): boolean {
  const ip = (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
  const key = `${ip}|${slug}|${contactKey}`;
  const now = Date.now();
  const kept = (attempts.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (kept.length >= MAX_PER_WINDOW) {
    attempts.set(key, kept);
    return true;
  }
  kept.push(now);
  attempts.set(key, kept);
  return false;
}

const normEmail = (v: unknown): string => (typeof v === 'string' ? v.trim().toLowerCase() : '');

function normPhone(v: unknown): string {
  const digits = typeof v === 'string' ? v.replace(/\D/g, '') : '';
  return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
}

function stringList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

export async function POST(req: Request) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return Response.json({ error: 'Recovery is not available.' }, { status: 503 });
  }
  let body: { slug?: unknown; contact?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: 'Expected a JSON body.' }, { status: 400 });
  }
  const slug = String(body.slug || '').toLowerCase().trim();
  const contact = String(body.contact || '').trim();
  if (!slug || !contact) return Response.json({ error: 'Missing page or contact.' }, { status: 400 });

  const email = contact.includes('@') ? normEmail(contact) : '';
  const phone = email ? '' : normPhone(contact);
  if (!email && phone.length < 7) {
    return Response.json({ error: 'No match found for that email or phone.' }, { status: 404 });
  }
  if (rateLimited(req, slug, email || phone)) {
    return Response.json({ error: 'Too many tries — please wait and try again.' }, { status: 429 });
  }

  const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: profile } = await service
    .from('profiles')
    .select('id')
    .eq('public_slug', slug)
    .eq('seller_page_enabled', true)
    .eq('admin_suspended', false)
    .maybeSingle();
  if (!profile) return Response.json({ error: 'No match found for that email or phone.' }, { status: 404 });

  const { data: leads } = await service
    .from('leads')
    .select('property_address, city, state, tracker_token, owner_email, owner_phone, emails, phones')
    .eq('owner_id', profile.id as string)
    .eq('list_source', 'Seller landing page')
    .order('created_at', { ascending: false })
    .limit(200);

  const matches = (leads || []).filter((lead) => {
    if (!lead.tracker_token) return false;
    if (email) {
      if (normEmail(lead.owner_email) === email) return true;
      return stringList(lead.emails).some((e) => normEmail(e) === email);
    }
    if (normPhone(lead.owner_phone) === phone) return true;
    return stringList(lead.phones).some((p) => normPhone(p) === phone);
  });

  if (matches.length === 0) {
    return Response.json({ error: 'No match found for that email or phone.' }, { status: 404 });
  }
  return Response.json({
    matches: matches.map((lead) => ({
      property_address: lead.property_address,
      city: lead.city,
      state: lead.state,
      token: lead.tracker_token,
    })),
  });
}
