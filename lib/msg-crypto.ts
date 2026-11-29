// lib/msg-crypto.ts — Slice 143: server-side AES-256-GCM helpers
// for BYOK provider secrets (SMSGate password, WhatsApp access
// token, and every provider key on wholesaler_provider_settings).
//
// SERVER-SIDE ONLY. Never import this file from browser/client
// code: it reads MSG_ENCRYPTION_KEY, and the key must never
// reach the browser. The browser only ever sees the masked
// presence indicators returned by get_provider_key_status() /
// get_ai_key_status().
//
// RUNTIME: usable from BOTH Node (Next.js /api routes) and Deno
// (Supabase Edge Functions) via the Web Crypto API — no npm
// dependency, no imports at all. Worker B copies this logic
// VERBATIM into the Edge Functions, which cannot import from
// lib/ — the ciphertext format below is the stable contract
// between the two runtimes, so do not change it without
// updating both sides together.
//
// CIPHERTEXT FORMAT (stable):
//   base64( iv || ciphertext || authTag )
//   - iv: 12 random bytes (crypto.getRandomValues), fresh per encrypt
//   - AES-256-GCM, key = SHA-256 of the MSG_ENCRYPTION_KEY env var
//     string (UTF-8 bytes, hashed raw — the env var string itself
//     is NOT the key; its SHA-256 digest is)
//   - ciphertext || authTag: exactly what WebCrypto AES-GCM
//     returns (the 16-byte auth tag is appended to the ciphertext
//     by subtle.encrypt, and expected in the same position by
//     subtle.decrypt) — no separate tag handling
//   - base64: standard alphabet, no line breaks, no URL-safe variant
//
// MSG_ENCRYPTION_KEY ARRANGEMENT: the key itself is NEVER
// generated, committed, or pasted in this repo. It is a
// founder-set Vercel env var (MSG_ENCRYPTION_KEY) for the
// Next.js /api routes, and a Supabase secret of the same name
// for the Edge Functions. It is read from Deno.env (Edge) or
// process.env (Node) — whichever exists. Both functions FAIL
// CLOSED when the key is absent or empty, and when decryption
// fails: they throw a clear error, NEVER return plaintext,
// NEVER fall back to plain storage, and NEVER log a secret or
// the key. Rotating the key invalidates every stored ciphertext
// (there is no re-encryption path here — a rotation is a
// founder decision that must re-enter every key).
//
// WHAT THIS DOES NOT DO: it does not decide which columns are
// secrets (see the Slice 143 migration header), it does not
// mask anything (masking lives in the SQL RPCs, over the stored
// ciphertext), and it does not authenticate the caller —
// callers must already be server-side, owner-scoped code.

// Read one env var from Deno.env (Edge Functions) or
// process.env (Node) — whichever exists in this runtime.
// Accessed through globalThis so the file type-checks in both
// runtimes without Deno or Node type imports.
function readEnvVar(name: string): string | undefined {
  const g = globalThis as {
    Deno?: { env?: { get?: (n: string) => string | undefined } };
    process?: { env?: Record<string, string | undefined> };
  };
  const fromDeno = g.Deno?.env?.get?.(name);
  if (fromDeno !== undefined) return fromDeno;
  return g.process?.env?.[name];
}

// The encryption key, derived per call (cheap, and it respects
// an env change without stale module state): SHA-256 of the
// MSG_ENCRYPTION_KEY env var string, imported as an AES-GCM key.
// FAILS CLOSED: throws when the env var is absent, empty, or
// blank, and when Web Crypto is unavailable in this runtime.
async function deriveKey(): Promise<CryptoKey> {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.subtle) {
    throw new Error(
      'msg-crypto: Web Crypto (crypto.subtle) is not available in this runtime — cannot encrypt or decrypt a provider secret.',
    );
  }
  const keyString = readEnvVar('MSG_ENCRYPTION_KEY');
  if (keyString === undefined || keyString.trim() === '') {
    throw new Error(
      'msg-crypto: MSG_ENCRYPTION_KEY is not set — refusing to save or read a provider secret. Set it as a Vercel env var (Next.js) or a Supabase secret (Edge Functions). No secret was stored or returned.',
    );
  }
  const digest = await cryptoObj.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(keyString),
  );
  return cryptoObj.subtle.importKey('raw', digest, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

// Base64 without Buffer (Buffer does not exist in Deno):
// btoa/atob exist in both Node (18+) and Deno. Binary strings
// are built in chunks so a long secret cannot blow the stack.
function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK) as unknown as number[]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// Encrypt one provider secret. Returns base64(iv || ciphertext
// || authTag) per the format above. Throws (fail closed) when
// MSG_ENCRYPTION_KEY is absent/empty or Web Crypto is
// unavailable. Never logs the plaintext, the ciphertext, or
// the key.
export async function encryptSecret(plain: string): Promise<string> {
  if (typeof plain !== 'string') {
    throw new TypeError('msg-crypto: encryptSecret expects a string.');
  }
  const key = await deriveKey();
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plain),
  );
  const out = new Uint8Array(iv.length + ciphertext.byteLength);
  out.set(iv, 0);
  out.set(new Uint8Array(ciphertext), iv.length);
  return bytesToBase64(out);
}

// Decrypt one stored ciphertext (base64(iv || ciphertext ||
// authTag)) back to the plaintext secret. Throws (fail closed)
// when MSG_ENCRYPTION_KEY is absent/empty, when the input is
// not well-formed base64 of at least iv (12) + tag (16) bytes,
// or when authentication fails (wrong key, or tampered data).
// The error message never includes the input, any secret
// material, or the key. Never logs anything.
export async function decryptSecret(enc: string): Promise<string> {
  if (typeof enc !== 'string' || enc.trim() === '') {
    throw new Error('msg-crypto: decryptSecret expects a non-empty ciphertext string.');
  }
  const key = await deriveKey();
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(enc.trim());
  } catch {
    throw new Error('msg-crypto: stored provider secret is not valid base64 — refusing to decrypt.');
  }
  // Minimum well-formed value: 12-byte iv + 16-byte auth tag
  // (+ zero or more bytes of ciphertext for an empty secret).
  if (bytes.length < 28) {
    throw new Error('msg-crypto: stored provider secret is too short to be a valid ciphertext — refusing to decrypt.');
  }
  const iv = bytes.slice(0, 12);
  const ciphertext = bytes.slice(12);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
  } catch {
    throw new Error(
      'msg-crypto: failed to decrypt provider secret — wrong MSG_ENCRYPTION_KEY, or the stored value was changed. No plaintext was returned.',
    );
  }
  return new TextDecoder().decode(plaintext);
}
