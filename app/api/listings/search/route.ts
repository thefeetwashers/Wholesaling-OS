import { createClient } from '@supabase/supabase-js';
import { decryptSecret } from '../../../../lib/msg-crypto';
import type { RentCastListing } from '../../../../lib/listing-sources';

// Slice 150 — BYOK listings search (RentCast). POST only.
//
// The caller is identified by their own Supabase JWT (the same
// verifyUserId pattern as app/api/provider-secrets/route.ts and
// app/api/send/route.ts); the settings row is read for the
// VERIFIED caller's id only — a user id in the request body is
// never read, let alone trusted. The caller's own RentCast key
// is decrypted server-side (lib/msg-crypto.ts) and sent to
// RentCast as the X-Api-Key header; the key is never returned,
// never logged, and there is no shared or platform key to fall
// back to.
//
// FAIL CLOSED, every step:
//   * No key saved for the caller -> JSON error with code
//     'not_connected'. Nothing is called upstream.
//   * Decrypt failure (including MSG_ENCRYPTION_KEY not set)
//     -> plain error, nothing called upstream.
//   * Upstream non-200 or network error -> plain error carrying
//     the upstream status. No listings are fabricated, cached,
//     or carried over from another search.
//   * An upstream body that is not the documented JSON array
//     -> plain error. Nothing is guessed at.
//
// The upstream request carries ONLY the documented parameters
// (zipCode OR city+state, status=Active, limit=25) — no filter
// parameter name is invented. The response maps each record to
// a fixed field list: the upstream listingAgent / listingOffice
// contact data is NEVER copied into the response — it is
// stripped here, server-side, by simply never being read.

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

// Map one upstream record to EXACTLY the public field list.
// Anything not named here — listingAgent and listingOffice
// above all — does not leave this route.
function mapListing(raw: unknown): RentCastListing {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    id: asText(r.id),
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
    yearBuilt: asNum(r.yearBuilt),
    status: asText(r.status),
    price: asNum(r.price),
    listingType: asText(r.listingType),
    daysOnMarket: asNum(r.daysOnMarket),
  };
}

export async function POST(req: Request) {
  const userId = await verifyUserId(req);
  if (!userId) return Response.json({ ok: false, error: 'Sign in required.' }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; }
  catch { return Response.json({ ok: false, error: 'Invalid request body.' }, { status: 400 }); }

  // Validate the search BEFORE reading any key or calling
  // upstream: a 5-digit ZIP, or a non-empty city + 2-letter
  // state. Nothing else in the body is used.
  const zip = typeof body.zip === 'string' ? body.zip.trim() : '';
  const city = typeof body.city === 'string' ? body.city.trim() : '';
  const state = typeof body.state === 'string' ? body.state.trim().toUpperCase() : '';
  const byZip = /^\d{5}$/.test(zip);
  const byCity = city !== '' && /^[A-Z]{2}$/.test(state);
  if (!byZip && !byCity) {
    return Response.json(
      { ok: false, error: 'Search by a 5-digit ZIP, or by a city and a 2-letter state.' },
      { status: 400 }
    );
  }

  const sb = serviceClient();
  if (!sb) return Response.json({ ok: false, error: 'Listings search is not configured on the server.' }, { status: 500 });

  // The VERIFIED caller's row only. (The typed select over the
  // encrypted column infers a ParserError union in this repo —
  // the `as unknown as` cast is the Slice 143 fix for that.)
  const { data, error } = await sb
    .from('wholesaler_provider_settings')
    .select('rentcast_api_key_encrypted')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    return Response.json({ ok: false, error: 'Your provider settings could not be read — nothing was searched.' }, { status: 500 });
  }
  const row = data as unknown as Record<string, unknown> | null;
  const enc = row && typeof row.rentcast_api_key_encrypted === 'string' ? row.rentcast_api_key_encrypted : '';
  if (!enc.trim()) {
    return Response.json(
      {
        ok: false,
        code: 'not_connected',
        error: 'No RentCast key is saved for your account. Add your own RentCast API key in My Providers under "Listings data (RentCast)" — listings pull on your key only.',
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
      { ok: false, error: 'Your saved RentCast key could not be read — nothing was searched. Re-save it in My Providers.' },
      { status: 500 }
    );
  }
  if (!apiKey) {
    return Response.json(
      { ok: false, code: 'not_connected', error: 'No RentCast key is saved for your account.' },
      { status: 400 }
    );
  }

  const params = new URLSearchParams({ status: 'Active', limit: '25' });
  if (byZip) params.set('zipCode', zip);
  else { params.set('city', city); params.set('state', state); }
  const url = `https://api.rentcast.io/v1/listings/sale?${params.toString()}`;

  let upstream: Response;
  try {
    upstream = await fetch(url, {
      headers: { 'X-Api-Key': apiKey, Accept: 'application/json' },
    });
  } catch {
    return Response.json(
      { ok: false, error: 'RentCast could not be reached — nothing was searched. Try again in a moment.' },
      { status: 502 }
    );
  }
  if (!upstream.ok) {
    return Response.json(
      {
        ok: false,
        code: 'upstream_error',
        upstreamStatus: upstream.status,
        error: `RentCast answered ${upstream.status} — no listings were returned. If this keeps happening, check your key and your RentCast plan in My Providers.`,
      },
      { status: 502 }
    );
  }

  let payload: unknown;
  try { payload = await upstream.json(); }
  catch {
    return Response.json(
      { ok: false, error: 'RentCast answered in a shape that could not be read — no listings are shown.' },
      { status: 502 }
    );
  }
  if (!Array.isArray(payload)) {
    return Response.json(
      { ok: false, error: 'RentCast answered in a shape that could not be read — no listings are shown.' },
      { status: 502 }
    );
  }

  const listings = payload.map(mapListing);
  return Response.json({ ok: true, verified: true, listings });
}
