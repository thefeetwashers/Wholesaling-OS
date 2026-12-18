'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { loadReferralPage, submitReferralLink, type ReferralLinkForm } from '../../../lib/portals';
import { AdSenseScript } from '../../../components/AdSense';

// Slice 175 — the referrer's public link (REF-3): /refer/<slug>.
// A seller who was handed this link by a referrer submits their
// own information here — no account needed — and the referral
// lands with the platform operator (The Feet Washers, the
// company behind WholesalingOS), credited to the referrer whose
// slug is in the link. Reads and writes go ONLY through the
// security-definer RPCs get_referral_page / submit_referral_link
// (migration 20261216220000): profiles are never exposed to
// anonymous visitors, and the form can never name a different
// referrer — the RPC stamps the attribution from the slug.
// The honeypot field rides along exactly as on /sell/<slug>:
// real sellers leave it empty; the RPC refuses the submission
// when it is filled.

const EMPTY: ReferralLinkForm = {
  seller_name: '', property_address: '', city: '', state: '', zip: '',
  seller_phone: '', seller_email: '', relationship: '', notes: '', website: '',
};

export default function ReferralLinkPage() {
  const params = useParams();
  const slug = String((params as { slug?: string })?.slug || '');
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');
  const [referrerName, setReferrerName] = useState('');
  const [f, setF] = useState<ReferralLinkForm>(EMPTY);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let live = true;
    loadReferralPage(slug)
      .then((page) => {
        if (!live) return;
        if (page) {
          setReferrerName(page.display_name || '');
          setState('ready');
        } else {
          setState('missing');
        }
      })
      .catch(() => { if (live) setState('missing'); });
    return () => { live = false; };
  }, [slug]);

  const submit = async () => {
    if (!f.seller_name.trim()) { setMsg('Add your name — the operator needs to know who is selling.'); return; }
    if (!f.property_address.trim()) { setMsg('Add the property address — that is the one thing we must have.'); return; }
    setBusy(true);
    const ok = await submitReferralLink(slug, f);
    setBusy(false);
    if (ok) {
      setSent(true);
    } else {
      setMsg('It could not be sent. Check the address and your name, and try again in a moment.');
    }
  };

  const inp = { display: 'block', width: '100%', maxWidth: 520, marginTop: 6, padding: '9px 11px', borderRadius: 8 } as const;

  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '28px 18px 48px', color: '#e2e8f0' }}>
      <p style={{ fontSize: 12.5, letterSpacing: 1, color: '#94a3b8', margin: 0 }}>WHOLESALINGOS · THE FEET WASHERS</p>
      <h1 style={{ fontSize: 26, margin: '8px 0 6px' }}>Thinking of selling your house?</h1>

      {state === 'loading' ? (
        <p style={{ fontSize: 14, color: '#94a3b8' }}>Loading…</p>
      ) : state === 'missing' ? (
        <p style={{ fontSize: 14.5, maxWidth: 620 }}>
          This referral link is not active. If someone sent it to you, ask them to check the link and send
          it again — or reach the operator through wholesalingos.thefeetwashers.com directly.
        </p>
      ) : sent ? (
        <div>
          <p style={{ fontSize: 15, maxWidth: 620 }}>
            ✅ Sent. The operator has your information now and will reach out about your property.
            Nothing here obligates you to sell, and no offer is promised — the operator reviews every
            referral and contacts you herself.
          </p>
          <p style={{ fontSize: 13.5, color: '#94a3b8', maxWidth: 620 }}>
            {referrerName ? <>Your referral is credited to {referrerName}. </> : null}
            If your situation changes, you can always tell the operator to stop — one word is enough.
          </p>
        </div>
      ) : (
        <div>
          <p style={{ fontSize: 14.5, maxWidth: 640 }}>
            {referrerName ? <><strong>{referrerName}</strong> suggested you talk with us. </> : null}
            Fill in your own information below and it goes straight to the platform operator — a real
            person at The Feet Washers who buys and arranges purchases of houses in Florida and beyond.
            Your information goes to the operator only, credited to the person who referred you. It is
            never sold, and sending it does not obligate you to sell or promise you an offer.
          </p>
          <div>
            <input placeholder="Your full name *" value={f.seller_name} onChange={(e) => setF({ ...f, seller_name: e.target.value })} style={inp} />
            <input placeholder="Your phone (best number to reach you)" value={f.seller_phone} onChange={(e) => setF({ ...f, seller_phone: e.target.value })} style={inp} />
            <input placeholder="Your email (if you use one)" value={f.seller_email} onChange={(e) => setF({ ...f, seller_email: e.target.value })} style={inp} />
            <input placeholder="Property address *" value={f.property_address} onChange={(e) => setF({ ...f, property_address: e.target.value })} style={inp} />
            <input placeholder="City" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} style={inp} />
            <input placeholder="State" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} style={inp} />
            <input placeholder="ZIP" value={f.zip} onChange={(e) => setF({ ...f, zip: e.target.value })} style={inp} />
            <input
              placeholder={referrerName ? `How do you know ${referrerName}?` : 'How do you know the person who sent you this link?'}
              value={f.relationship}
              onChange={(e) => setF({ ...f, relationship: e.target.value })}
              style={inp}
            />
            <textarea
              placeholder="Anything the operator should know — your situation, your timeline, the property's condition."
              value={f.notes}
              onChange={(e) => setF({ ...f, notes: e.target.value })}
              rows={3}
              style={inp}
            />
            {/* Honeypot — humans never see or fill this field. */}
            <input
              value={f.website}
              onChange={(e) => setF({ ...f, website: e.target.value })}
              style={{ position: 'absolute', left: -9999, width: 1, height: 1, opacity: 0 }}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
            />
          </div>
          {msg && <p style={{ fontSize: 13.5, color: '#fbbf24' }}>{msg}</p>}
          <button onClick={submit} disabled={busy} style={{ marginTop: 12, padding: '10px 18px', borderRadius: 8, fontWeight: 700, cursor: 'pointer' }}>
            {busy ? 'Sending…' : 'Send my information to the operator'}
          </button>
          <p style={{ fontSize: 12.5, color: '#94a3b8', maxWidth: 620, marginTop: 14 }}>
            By sending, you are asking the operator to contact you about this property. That is the whole
            of it — no account is created for you, and you can ask her to stop at any time.
          </p>
        </div>
      )}
      <AdSenseScript />
    </main>
  );
}
