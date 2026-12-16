import { createClient } from '@supabase/supabase-js';
import { decryptSecret } from '../../../../lib/msg-crypto';
import type {
  RentCastComparable,
  RentCastSubjectProperty,
  RentCastValueEstimate,
} from '../../../../lib/listing-sources';

// Slice 154 — BYOK property value estimate (RentCast AVM).
// POST only.
//
// The caller is identified by their own Supabase JWT (the same
// verifyUserId pattern as app/api/provider-secrets/route.ts,
// app/api/send/route.ts, and app/api/listings/search/route.ts);
// the settings row is read for the VERIFIED caller's id only —
// a user id in the request body is never read, let alone
// trusted. The caller's own RentCast key is decrypted
// server-side (lib/msg-crypto.ts) and sent to RentCast as the
// X-Api-Key header; the key is never returned, never logged,
// and there is no shared or platform key to fall back to.
//
// FAIL CLOSED, every step:
//   * No key saved for the caller -> JSON error with code
//     'not_connected'. Nothing is called upstream.
//   * Decrypt failure (including MSG_ENCRYPTION_KEY not set)
//     -> plain error, nothing called upstream.
//   * Upstream non-200 or network error -> plain error carrying
//     the upstream status. No estimate is fabricated, cached,
//     or carried over from another pull.
//   * An upstream body that is not the documented AVM object,
//     or that carries no numeric price -> plain error. Nothing
//     is guessed at.
//
// The upstream request carries ONLY the documented parameters
// (address, compCount=10) — no parameter name is invented. The
// response maps the subject property and each comparable to a
// fixed field list: the upstream listingAgent / listingOffice
// contact data (comparables are listing records and may carry
// it) is NEVER copied into the response — it is stripped here,
// server-side, by simply never being read. The estimate is
// returned for display only; nothing in this route writes to
// any offer.

export const dynamic = 'force-dynamic';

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

const asText = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);
const asNum = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// Map the upstream subjectProperty to EXACTLY the documented
// subject field list. Anything not named here does not leave
// this route.
function mapSubject(raw: unknown): RentCastSubjectProperty {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    formattedAddress: asText(r.formattedAddress),
    addressLine1: asText(r.addressLine1),
    city: asText(r.city),
    state: asText(r.state),
    zipCode: asText(r.zipCode),
    county: asText(r.county),
    propertyType: asText(r.propertyType),
    bedrooms: asNum(r.bedrooms),
    bathrooms: asNum(r.bathrooms),
    squareFootage: asNum(r.squareFootage),
    lotSize: asNum(r.lotSize),
    yearBuilt: asNum(r.yearBuilt),
    lastSaleDate: asText(r.lastSaleDate),
    lastSalePrice: asNum(r.lastSalePrice),
  };
}

// Map one upstream comparable to EXACTLY the documented comp
// field list. A comparable is a listing record: its
// listingAgent and listingOffice contact data is never read
// here, so it never leaves this route.
function mapComparable(raw: unknown): RentCastComparable {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    formattedAddress: asText(r.formattedAddress),
    price: asNum(r.price),
    status: asText(r.status),
    listingType: asText(r.listingType),
    bedrooms: asNum(r.bedrooms),
    bathrooms: asNum(r.bathrooms),
    squareFootage: asNum(r.squareFootage),
    yearBuilt: asNum(r.yearBuilt),
    daysOnMarket: asNum(r.daysOnMarket),
    distance: asNum(r.distance),
    daysOld: asNum(r.daysOld),
    correlation: asNum(r.correlation),
  };
}

export async function POST(req: Request) {
  const userId = await verifyUserId(req);
  if (!userId) return Response.json({ ok: false, error: 'Sign in required.' }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; }
  catch { return Response.json({ ok: false, error: 'Invalid request body.' }, { status: 400 }); }

  // Validate the address BEFORE reading any key or calling
  // upstream: one non-empty string of reasonable length (the
  // client assembles street + city + state + ZIP from the
  // offer's own fields). Nothing else in the body is used.
  const address = typeof body.address === 'string' ? body.address.trim() : '';
  if (address.length < 8 || address.length > 200) {
    return Response.json(
      { ok: false, error: 'Send the full property address — street, city, and state or ZIP.' },
      { status: 400 }
    );
  }

  const sb = serviceClient();
  if (!sb) return Response.json({ ok: false, error: 'Value estimates are not configured on the server.' }, { status: 500 });

  // The VERIFIED caller's row only. (The typed select over the
  // encrypted column infers a ParserError union in this repo —
  // the `as unknown as` cast is the Slice 143 fix for that.)
  const { data, error } = await sb
    .from('wholesaler_provider_settings')
    .select('rentcast_api_key_encrypted')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    return Response.json({ ok: false, error: 'Your provider settings could not be read — no estimate was pulled.' }, { status: 500 });
  }
  const row = data as unknown as Record<string, unknown> | null;
  const enc = row && typeof row.rentcast_api_key_encrypted === 'string' ? row.rentcast_api_key_encrypted : '';
  if (!enc.trim()) {
    return Response.json(
      {
        ok: false,
        code: 'not_connected',
        error: 'No RentCast key is saved for your account. Add your own RentCast API key in My Providers under "Listings data (RentCast)" — estimates pull on your key only.',
      },
      { status: 400 }
    );
  }

  let apiKey: string;
  try {
    apiKey = (await decryptSecret(enc)).trim();
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    if (/MSG_ENCRYPTION_KEY/i.test(msg)) {
      return Response.json(
        { ok: false, error: 'Encryption is not configured — your saved key cannot be read. Ask the platform owner to set it up.' },
        { status: 503 }
      );
    }
    return Response.json(
      { ok: false, error: 'Your saved RentCast key could not be read — no estimate was pulled. Re-save it in My Providers.' },
      { status: 500 }
    );
  }
  if (!apiKey) {
    return Response.json(
      { ok: false, code: 'not_connected', error: 'No RentCast key is saved for your account.' },
      { status: 400 }
    );
  }

  const params = new URLSearchParams({ address, compCount: '10' });
  const url = `https://api.rentcast.io/v1/avm/value?${params.toString()}`;

  let upstream: Response;
  try {
    upstream = await fetch(url, {
      headers: { 'X-Api-Key': apiKey, Accept: 'application/json' },
    });
  } catch {
    return Response.json(
      { ok: false, error: 'RentCast could not be reached — no estimate was pulled. Try again in a moment.' },
      { status: 502 }
    );
  }
  if (!upstream.ok) {
    return Response.json(
      {
        ok: false,
        code: 'upstream_error',
        upstreamStatus: upstream.status,
        error: `RentCast answered ${upstream.status} — no estimate was returned. If this keeps happening, check your key and your RentCast plan in My Providers.`,
      },
      { status: 502 }
    );
  }

  let payload: unknown;
  try { payload = await upstream.json(); }
  catch {
    return Response.json(
      { ok: false, error: 'RentCast answered in a shape that could not be read — no estimate is shown.' },
      { status: 502 }
    );
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return Response.json(
      { ok: false, error: 'RentCast answered in a shape that could not be read — no estimate is shown.' },
      { status: 502 }
    );
  }
  const p = payload as Record<string, unknown>;
  const price = asNum(p.price);
  if (price == null) {
    return Response.json(
      { ok: false, error: 'RentCast answered without an estimate price — no estimate is shown.' },
      { status: 502 }
    );
  }

  const estimate: RentCastValueEstimate = {
    price,
    priceRangeLow: asNum(p.priceRangeLow),
    priceRangeHigh: asNum(p.priceRangeHigh),
  };
  const subject = mapSubject(p.subjectProperty);
  const comparables = Array.isArray(p.comparables)
    ? p.comparables.slice(0, 10).map(mapComparable)
    : [];

  return Response.json({ ok: true, verified: true, estimate, subject, comparables });
}
