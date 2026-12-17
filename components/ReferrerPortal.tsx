'use client';

import { useEffect, useState } from 'react';
import {
  loadMyProfile,
  loadMyReferrals,
  submitReferral,
  loadSellerPageSettings,
  saveMyPublicSlug,
  buildReferralLink,
  loadMyConvertedLeadStatuses,
  type Referral,
  type ReferralStatus,
} from '../lib/portals';
import { loadPayoutRecords, payoutsForReferral, type PayoutRecord } from '../lib/payouts';

// Slice 64 — Referrer lane home. A referrer reports a seller THEY found
// to the platform owner and sees only their own submissions with a
// plain status word. They never browse other sellers, other referrers,
// or anyone's workspace — there is nothing here to browse. The $1,000
// is the program term: earned when the referred deal closes and
// funds, paid by the operator outside the platform and recorded by
// her on the Payouts & W-9 desk.
//
// Slice 175 — the loop closes (audit REF-1..REF-4):
//   * REF-3: the referrer's own shareable link (/refer/<slug>, the
//     same profiles.public_slug the invite machinery uses) — a
//     seller can self-submit through it, credited to this referrer.
//   * REF-1: once the operator converts a referral into a lead,
//     the status shown here is the LEAD's real status, read
//     through my_converted_referral_statuses() — not a second
//     hand-kept word.
//   * REF-2: money lines come ONLY from recorded payout rows
//     (lib/payouts payoutsForReferral — recorded, never voided).
//     "Paid" is printed when, and only when, a recorded payment
//     backs it. A closed referral with no recorded payment says
//     exactly that: payment not recorded yet.

const STATUS_WORDS: Record<ReferralStatus, string> = {
  received: 'Received',
  working: 'In progress',
  closed: 'Closed',
  dead: 'Not moving forward',
};

// The converted lead's CRM status, in the referrer's plain words.
const LEAD_STATUS_WORDS: Record<string, string> = {
  new: 'With the operator as a lead',
  contacted: 'In progress — the operator has contacted the seller',
  qualified: 'In progress',
  under_contract: 'Under contract',
  assigned: 'Under contract',
  closed: 'Closed',
  dead: 'Not moving forward',
};

const EMPTY = {
  seller_name: '', property_address: '', city: '', state: '', zip: '',
  seller_phone: '', seller_email: '', relationship: '', notes: '',
};

const money = (n: number) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
const paidDate = (d: string) => {
  const t = new Date(`${d}T12:00:00`);
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
};

export default function ReferrerPortal({ userId }: { userId: string }) {
  const [email, setEmail] = useState('');
  const [mine, setMine] = useState<Referral[] | null>(null);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [leadStatuses, setLeadStatuses] = useState<Map<string, string>>(new Map());
  const [slug, setSlug] = useState<string | null>(null);
  const [slugInput, setSlugInput] = useState('');
  const [slugMsg, setSlugMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    loadMyReferrals(userId).then(setMine).catch(() => setMine([]));
    loadPayoutRecords().then(setPayouts).catch(() => setPayouts([]));
    loadMyConvertedLeadStatuses().then(setLeadStatuses).catch(() => setLeadStatuses(new Map()));
  };

  const refreshSlug = () => {
    loadSellerPageSettings(userId).then((s) => setSlug(s?.public_slug || '')).catch(() => setSlug(''));
  };

  useEffect(() => {
    loadMyProfile(userId).then((p) => setEmail(p?.email || '')).catch(() => {});
    refresh();
    refreshSlug();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const submit = async () => {
    if (!f.property_address.trim()) { setMsg('Add the property address — that is the one thing we must have.'); return; }
    if (!f.relationship.trim()) { setMsg('Tell us how you know this seller — every referral carries its source.'); return; }
    setBusy(true);
    const ok = await submitReferral(userId, email, { ...f, referrer_email: email });
    setBusy(false);
    if (ok) {
      setMsg('Sent. The operator has it now — watch this page for its status.');
      setF(EMPTY);
      refresh();
    } else {
      setMsg('It could not be sent. Try again in a moment.');
    }
  };

  const saveSlug = async () => {
    setSlugMsg('');
    try {
      await saveMyPublicSlug(userId, slugInput);
      setSlugMsg('Saved — your referral link is live below.');
      refreshSlug();
    } catch (e) {
      setSlugMsg(e instanceof Error ? e.message : 'That link address could not be saved.');
    }
  };

  const link = buildReferralLink(slug);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* clipboard unavailable; the link text is selectable */ }
  };

  const inp = { marginRight: 6, marginTop: 4 } as const;

  return (
    <div style={{ marginTop: 12 }}>
      <section style={{ background: '#0f172a', padding: 16, borderRadius: 10 }}>
        <h3 style={{ marginTop: 0 }}>🤝 Seller referral — refer a seller, earn $1,000 when it closes</h3>
        <p style={{ fontSize: 13.5, color: '#cbd5e1', maxWidth: 760 }}>
          Know a homeowner who needs to sell? Report them here — with how you know them, because every
          referral on this platform carries its source. The operator works the referral like any other
          lead, under the same consent rules. When that deal <strong>closes and funds</strong>, you earn
          <strong> $1,000</strong> — the operator pays it outside this platform and records it on the
          Payouts desk, and the moment a payment is recorded for one of your referrals, it shows on
          this page as <strong>Paid</strong>, with the real amount and date. Nothing is owed for a
          referral that doesn&rsquo;t close — that&rsquo;s the deal, stated plainly before you send
          anyone&rsquo;s name.
        </p>
        <div>
          <input placeholder="Seller's full name" value={f.seller_name} onChange={(e) => setF({ ...f, seller_name: e.target.value })} style={{ ...inp, minWidth: 220 }} />
          <input placeholder="Seller's phone (if you have it)" value={f.seller_phone} onChange={(e) => setF({ ...f, seller_phone: e.target.value })} style={inp} />
          <input placeholder="Seller's email (if you have it)" value={f.seller_email} onChange={(e) => setF({ ...f, seller_email: e.target.value })} style={{ ...inp, minWidth: 220 }} />
        </div>
        <div>
          <input placeholder="Property address *" value={f.property_address} onChange={(e) => setF({ ...f, property_address: e.target.value })} style={{ ...inp, minWidth: 300 }} />
          <input placeholder="City" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} style={inp} />
          <input placeholder="State" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} style={{ width: 80 }} />
          <input placeholder="ZIP" value={f.zip} onChange={(e) => setF({ ...f, zip: e.target.value })} style={{ width: 100 }} />
        </div>
        <div>
          <input placeholder="How do you know this seller? *" value={f.relationship} onChange={(e) => setF({ ...f, relationship: e.target.value })} style={{ ...inp, minWidth: 340 }} />
        </div>
        <div>
          <textarea placeholder="Anything the operator should know — situation, timeline, condition."
            value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} rows={2} style={{ width: '100%', maxWidth: 640, marginTop: 4 }} />
        </div>
        {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
        <button onClick={submit} disabled={busy} style={{ marginTop: 8 }}>{busy ? 'Sending…' : 'Send this referral'}</button>
      </section>

      <section style={{ background: '#0f172a', padding: 16, borderRadius: 10, marginTop: 12 }}>
        <h3 style={{ marginTop: 0 }}>🔗 Your referral link</h3>
        <p style={{ fontSize: 13.5, color: '#cbd5e1', maxWidth: 760 }}>
          Don&rsquo;t want to type a seller&rsquo;s details yourself? Send them your link instead. A seller
          who opens it fills in their own information, and the referral lands with the operator credited
          to you — the same $1,000 term when it closes and funds. The link carries your page address,
          the same one your other platform links use.
        </p>
        {slug === null ? (
          <p style={{ fontSize: 13 }}>Loading your link…</p>
        ) : link ? (
          <p style={{ fontSize: 14 }}>
            Your link: <code style={{ background: '#1e293b', padding: '4px 8px', borderRadius: 6 }}>{link}</code>{' '}
            <button onClick={copyLink}>{copied ? 'Copied ✓' : 'Copy link'}</button>
          </p>
        ) : (
          <div>
            <p style={{ fontSize: 13.5, color: '#cbd5e1' }}>
              You don&rsquo;t have a page address yet. Pick one — a short name or your company name,
              letters and numbers only — and your link is built from it.
            </p>
            <input
              placeholder="e.g. maria-realty"
              value={slugInput}
              onChange={(e) => setSlugInput(e.target.value)}
              style={{ ...inp, minWidth: 220 }}
            />
            <button onClick={saveSlug} style={{ marginTop: 8 }}>Save my link address</button>
            {slugMsg && <p style={{ fontSize: 13 }}>{slugMsg}</p>}
          </div>
        )}
        {slug && slugMsg && <p style={{ fontSize: 13 }}>{slugMsg}</p>}
      </section>

      <section style={{ background: '#0f172a', padding: 16, borderRadius: 10, marginTop: 12 }}>
        <h3 style={{ marginTop: 0 }}>Your referrals</h3>
        {mine === null ? (
          <p style={{ fontSize: 13 }}>Loading…</p>
        ) : mine.length === 0 ? (
          <p style={{ fontSize: 13.5, color: '#94a3b8' }}>None yet. Your first referral could be the house on your own street.</p>
        ) : (
          <ul style={{ fontSize: 13.5, paddingLeft: 18 }}>
            {mine.map((r) => {
              const paid = r.id ? payoutsForReferral(payouts, r.id) : [];
              const leadStatus = r.id ? leadStatuses.get(r.id) : undefined;
              const isClosed = r.converted_lead_id ? leadStatus === 'closed' : r.status === 'closed';
              const statusLine = r.converted_lead_id
                ? (leadStatus ? LEAD_STATUS_WORDS[leadStatus] || 'Converted to a lead' : 'Converted to a lead')
                : STATUS_WORDS[r.status];
              return (
                <li key={r.id} style={{ marginBottom: 8 }}>
                  <strong>{r.property_address}</strong>{r.city ? ` — ${r.city}, ${r.state || ''}` : ''}
                  {' '}· {statusLine}
                  {r.seller_name ? ` · seller: ${r.seller_name}` : ''}
                  {paid.map((p) => (
                    <span key={p.id} style={{ color: '#4ade80' }}>
                      {' '}· <strong>Paid — {money(p.amount)} on {paidDate(p.paid_on)}</strong>
                    </span>
                  ))}
                  {isClosed && paid.length === 0 && (
                    <span style={{ color: '#fbbf24' }}> · Closed — payment not recorded yet</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p style={{ fontSize: 12, color: '#94a3b8' }}>
          You see only your own referrals — never anyone else&rsquo;s sellers, and no other referrer or wholesaler sees yours.
          A payment shows here only when the operator has recorded it on the Payouts desk — this page never
          calls a referral &ldquo;paid&rdquo; on its own.
        </p>
      </section>
    </div>
  );
}
