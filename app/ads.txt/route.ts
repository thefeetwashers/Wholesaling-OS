// Slice 184 — /ads.txt, generated from the same single value
// that gates the AdSense loader (lib/adsense.ts):
// NEXT_PUBLIC_ADSENSE_CLIENT. While that variable is unset,
// empty, or malformed, this route answers 404 — no placeholder
// ads.txt and no guessed publisher ID is ever served. Once the
// founder's own approved publisher ID is set in Vercel, the
// file serves the one standard line:
//   google.com, pub-<digits>, DIRECT, f08c47fec0942fa0

import { NextResponse } from 'next/server';
import { adsenseTxtLine } from '../../lib/adsense';

export const dynamic = 'force-dynamic';

export async function GET() {
  const line = adsenseTxtLine();
  if (!line) return new NextResponse(null, { status: 404 });
  return new NextResponse(line + '\n', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
