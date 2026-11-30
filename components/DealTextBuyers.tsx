// Slice 143 — "Text matching buyers about this deal" (founder
// addition, Nov 29, 2026). Owner-only action on a published deal
// (/deals/[id]): text the wholesaler's OWN buyers whose buy box
// matches the deal, so a deal reaches the buyers who would want
// it — one explicit human tap, never auto-send on publish.
//
// AUDIENCE (all three gates, in order):
//   1. The wholesaler's OWN cash_buyers rows only
//      (loadCashBuyers — the CRM rows with a phone on file).
//      Platform buyers who published a buy box (the "Matching
//      buyers" list on this page) are NOT textable here: the
//      wholesaler has no phone for them — their contact stays
//      private until mutual opt-in. Never a guessed number.
//   2. MATCH: each CRM row is adapted to a BuyBoxForMatching
//      (markets = target_counties, max_price = max_budget,
//      property_types = property_types) and run through the
//      existing lib/match-buy-box.ts dealMatchesBuyBox, computed
//      on read — the same matcher the deal page uses. A row with
//      no target counties and no max budget and no property
//      types matches any deal (no constraint), same as a buy box
//      with nothing set. Deliberate limit, stated here: the
//      CRM row's min_beds has NO field in BuyBoxForMatching and
//      no check in the CRM broadcast either, so it is NOT part
//      of this match — a buyer is texted on county / price /
//      property type only, never excluded on beds.
//   3. OPT-IN + TYPE: the wholesaler picks which buyer types to
//      include (cash buyer, investor, landlord, builder — all
//      four checked by default; uncheck to exclude). Hedge funds
//      are NEVER offered and NEVER texted (Slice 142 rule:
//      they buy through their own acquisition teams, and their
//      contact shows in the directory only when they opt in).
//      SMS audience = matched + type-checked + phone on file +
//      sms_opt_out !== true. WhatsApp audience = the same minus
//      anyone with whatsapp_opt_out = true (separate flag,
//      never conflated). The dispatcher re-checks opt-out and
//      buyer type at send time too; a lookup error fails closed.
//
// MESSAGE: deal city/state/ZIP + price range only — NEVER a
// street address. (published_deals carries ZIP-only location;
// there is no street address on the deal to leak.) Asking price
// and ARV are included only when the wholesaler typed them —
// nothing is invented, and an unset price is omitted, not
// guessed. The message carries the platform invite link
// (lib/invite-link.ts) so a recipient can register to get
// future deals direct — that link is also the growth loop:
// every deal text carries registration.
//
// SEND: via the wholesaler's picked provider — SMS through the
// stored sms_provider preference (Twilio / SMSGate / TextBee /
// httpSMS / Telnyx; the dispatcher resolves it server-side,
// same as the Cash Buyers broadcast), WhatsApp through the
// caller's own WhatsApp Business number with the HONEST
// TEMPLATE RULE (business-initiated WhatsApp REQUIRES an
// approved Meta template name + language; free-form WhatsApp
// broadcast is refused before sending, never silently
// converted). One explicit tap; per-recipient results
// (sent / skipped / failed) from the dispatcher; every
// send/skip is logged to sms_messages server-side with the
// reason. If nobody matches, the button honestly says so and
// nothing is sent.
//
// LIMITS (stated in the UI too): only the wholesaler's own
// opted-in buyers are ever texted. No texting strangers, no
// harvested numbers, no bought lists (TCPA — marketing texts
// only to people who agreed). No fake buyers, no invented
// matches — if nobody matches, the button says no matching
// opted-in buyers.

import { useEffect, useMemo, useState } from 'react';
import type { PublishedDeal } from '../lib/published-deals';
import { loadCashBuyers, type CashBuyerRow } from '../lib/cash-buyers';
import { dealMatchesBuyBox, type BuyBoxForMatching } from '../lib/match-buy-box';
import { invokeSendBuyerBlast } from '../lib/sms';
import { buildBuyerInviteLink } from '../lib/invite-link';
import { loadMyStorefront } from '../lib/storefront';
import { BUYER_TYPES, normalizeBuyerType, type BuyerType } from '../lib/buyer-types';

// Buyer types the wholesaler may include in a deal text.
// Hedge fund is deliberately ABSENT — never offered, never
// texted (Slice 142). All four are checked by default; the
// wholesaler picks by unchecking.
const TEXTABLE_TYPES: BuyerType[] = ['cash_buyer', 'investor', 'landlord', 'builder'];

const money = (n: number | null | undefined): string | null =>
  n == null ? null : `$${Math.round(n).toLocaleString()}`;

function rowToBuyBox(row: CashBuyerRow): BuyBoxForMatching {
  return {
    user_id: row.user_id || '',
    markets: row.target_counties || [],
    zip_codes: [],
    property_types: row.property_types || [],
    min_price: null,
    max_price: row.max_budget ?? null,
    rehab_tolerance: null,
    states: [],
  };
}

export default function DealTextBuyers({
  deal,
  userId,
  dealStatus,
}: {
  deal: PublishedDeal;
  userId: string;
  dealStatus: string;
}) {
  const [buyers, setBuyers] = useState<CashBuyerRow[] | null>(null);
  const [buyersError, setBuyersError] = useState('');
  const [inviteLink, setInviteLink] = useState(buildBuyerInviteLink(null));
  const [senderLine, setSenderLine] = useState('');
  const [includedTypes, setIncludedTypes] = useState<BuyerType[]>([...TEXTABLE_TYPES]);
  const [channel, setChannel] = useState<'sms' | 'whatsapp'>('sms');
  const [waTemplateName, setWaTemplateName] = useState('');
  const [waTemplateLanguage, setWaTemplateLanguage] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState('');

  useEffect(() => {
    let live = true;
    loadCashBuyers(userId)
      .then((rows) => {
        if (live) setBuyers(rows || []);
      })
      .catch(() => {
        if (live) {
          setBuyers([]);
          setBuyersError('Your buyers could not be loaded — nothing was texted.');
        }
      });
    loadMyStorefront(userId)
      .then((profile) => {
        if (!live || !profile) return;
        setInviteLink(buildBuyerInviteLink(profile.public_slug || null));
        const name = (profile.display_name || '').trim();
        const company = (profile.company_name || '').trim();
        setSenderLine([name, company].filter(Boolean).join(', '));
      })
      .catch(() => {
        // Plain invite link + no signature — never a guessed slug.
      });
    return () => {
      live = false;
    };
  }, [userId]);

  // Match: the deal against each of the wholesaler's own CRM
  // rows, via the shared matcher. Hedge funds are excluded
  // here (and counted, honestly) — they never receive a blast.
  const matched = useMemo(() => {
    if (!buyers) return [];
    return buyers.filter((b) => {
      if (normalizeBuyerType(b.buyer_type) === 'hedge_fund') return false;
      return dealMatchesBuyBox(
        {
          county: deal.county || null,
          zip: deal.zip || null,
          property_type: deal.property_type || null,
          asking_price: deal.asking_price ?? null,
          condition: deal.condition || null,
          state: deal.state || null,
          arv_low: deal.arv_low ?? null,
          arv_high: deal.arv_high ?? null,
          repair_estimate: deal.repair_estimate ?? null,
          strategy: deal.strategy || null,
          close_by: deal.close_by || null,
        },
        rowToBuyBox(b),
      );
    });
  }, [buyers, deal]);

  const hedgeFundExcluded = useMemo(
    () => (buyers || []).filter((b) => normalizeBuyerType(b.buyer_type) === 'hedge_fund').length,
    [buyers],
  );

  const typeChecked = useMemo(
    () => matched.filter((b) => {
      const t = normalizeBuyerType(b.buyer_type);
      return t !== null && includedTypes.includes(t);
    }),
    [matched, includedTypes],
  );
  const withPhone = useMemo(
    () => typeChecked.filter((b) => (b.phone || '').trim() !== ''),
    [typeChecked],
  );
  const smsAudience = useMemo(
    () => withPhone.filter((b) => b.sms_opt_out !== true),
    [withPhone],
  );
  const waAudience = useMemo(
    () => withPhone.filter((b) => b.whatsapp_opt_out !== true),
    [withPhone],
  );
  const smsOptedOut = withPhone.filter((b) => b.sms_opt_out === true).length;
  const waOptedOut = withPhone.filter((b) => b.whatsapp_opt_out === true).length;
  const audience = channel === 'whatsapp' ? waAudience : smsAudience;

  // Message: city/state/ZIP + price range only — never a street
  // address. Only values the wholesaler typed are included.
  const message = useMemo(() => {
    const lines: string[] = [];
    const place = [deal.city || '', deal.state || '', deal.zip || ''].map((s) => s.trim()).filter(Boolean).join(' ');
    lines.push(place ? `New wholesale deal — ${place}` : 'New wholesale deal');
    if (deal.property_type) lines.push(`Property type: ${deal.property_type}`);
    const asking = money(deal.asking_price);
    if (asking) lines.push(`Asking: ${asking}`);
    const arvLow = money(deal.arv_low);
    const arvHigh = money(deal.arv_high);
    if (arvLow && arvHigh && arvLow !== arvHigh) lines.push(`ARV: ${arvLow}–${arvHigh}`);
    else if (arvHigh) lines.push(`ARV: ${arvHigh}`);
    else if (arvLow) lines.push(`ARV: ${arvLow}`);
    lines.push('');
    lines.push('Reply here if you want details.');
    if (senderLine) lines.push(`— ${senderLine}`);
    lines.push('');
    lines.push(`Register on the platform to get future deals direct: ${inviteLink}`);
    return lines.join('\n');
  }, [deal, inviteLink, senderLine]);

  function toggleType(t: BuyerType) {
    setIncludedTypes((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t],
    );
  }

  async function sendText() {
    if (sending) return;
    if (dealStatus !== 'Active') {
      setResult('This deal is not Active — texting buyers is only available while it is Active. Nothing was sent.');
      return;
    }
    if (channel === 'whatsapp') {
      if (waTemplateName.trim() === '' || waTemplateLanguage.trim() === '') {
        setResult('WhatsApp needs your approved Meta template name and language — free-form WhatsApp broadcasts are not allowed. Nothing was sent.');
        return;
      }
    }
    if (audience.length === 0) {
      setResult(
        channel === 'whatsapp'
          ? 'No buyers to message on WhatsApp — no matching opted-in buyer has a phone on file and has not opted out of WhatsApp. Nothing was sent.'
          : 'No buyers to text — no matching opted-in buyer has a phone on file and has not opted out. Nothing was sent.',
      );
      return;
    }
    setSending(true);
    setResult('');
    try {
      const res = await invokeSendBuyerBlast(
        channel === 'whatsapp'
          ? {
              channel: 'whatsapp',
              provider: 'whatsapp',
              body: message,
              audience: 'my-buyers',
              to_numbers: audience.map((b) => (b.phone || '').trim()),
              whatsapp_template: { name: waTemplateName.trim(), language: waTemplateLanguage.trim() },
            }
          : {
              channel: 'sms',
              body: message,
              audience: 'my-buyers',
              to_numbers: audience.map((b) => (b.phone || '').trim()),
            },
      );
      if (res.ok) {
        if (res.sent !== undefined || res.skipped !== undefined || res.failed !== undefined) {
          // Slice 148 — the headline follows the counts: "Text sent"
          // only when at least one actually sent (Nov 29, 2026:
          // ok with sent 0 was reported as a send).
          const sentN = res.sent ?? 0;
          const skippedN = res.skipped ?? 0;
          const failedN = res.failed ?? 0;
          setResult(
            sentN > 0
              ? `Text sent — sent ${sentN}, skipped ${skippedN}, failed ${failedN}.`
              : `Text not sent — sent ${sentN}, skipped ${skippedN}, failed ${failedN}.`,
          );
        } else {
          setResult('The dispatcher accepted the text. No per-recipient counts were returned, so none are shown.');
        }
      } else {
        setResult(res.error || 'Not sent.');
      }
    } catch {
      setResult('Not sent: the request did not complete.');
    } finally {
      setSending(false);
    }
  }

  if (dealStatus !== 'Active') {
    return (
      <div style={{ marginTop: 12, fontSize: 13, color: '#64748b' }}>
        This deal is {dealStatus} — texting matching buyers is only available while it is Active.
      </div>
    );
  }

  return (
    <div style={{ marginTop: 12, borderTop: '1px solid #e2e8f0', paddingTop: 12 }}>
      <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>Text matching buyers about this deal</h3>
      <p style={{ fontSize: 13, color: '#475569', margin: '0 0 8px' }}>
        Texts your own buyers whose buy box matches this deal — one tap, never automatic. Only opted-in
        buyers are ever texted: no strangers, no harvested numbers, no bought lists (marketing texts
        only to people who agreed). Hedge funds never receive blasts — they buy through their own
        acquisition teams.
      </p>
      {buyers === null ? (
        <p style={{ fontSize: 13 }}>Loading your buyers…</p>
      ) : buyersError ? (
        <p style={{ fontSize: 13, color: '#b91c1c' }}>{buyersError}</p>
      ) : (
        <>
          <p style={{ fontSize: 13, margin: '0 0 8px' }}>
            {matched.length === 0
              ? 'No matching opted-in buyers for this deal — nothing to text.'
              : `${matched.length} ${matched.length === 1 ? 'buyer matches' : 'buyers match'} this deal · ${withPhone.length} with a phone on file · ${smsAudience.length} to text by SMS · ${waAudience.length} to message on WhatsApp`}
            {smsOptedOut > 0 ? ` · ${smsOptedOut} opted out of SMS` : ''}
            {waOptedOut > 0 ? ` · ${waOptedOut} opted out of WhatsApp` : ''}
            {hedgeFundExcluded > 0 ? ` · ${hedgeFundExcluded} hedge-fund ${hedgeFundExcluded === 1 ? 'row' : 'rows'} excluded — never blasted` : ''}
            {matched.length > 0 && withPhone.length === 0 ? ' — no matched buyer has a phone on file, so nothing can be texted.' : ''}
          </p>
          {matched.length > 0 && (
            <>
              <div style={{ fontSize: 13, marginBottom: 8 }}>
                <span style={{ marginRight: 8 }}>Include buyer types:</span>
                {TEXTABLE_TYPES.map((t) => {
                  const label = BUYER_TYPES.find((x) => x.value === t)?.label || t;
                  return (
                    <label key={t} style={{ marginRight: 12, whiteSpace: 'nowrap' }}>
                      <input
                        type="checkbox"
                        checked={includedTypes.includes(t)}
                        onChange={() => toggleType(t)}
                      />{' '}
                      {label}
                    </label>
                  );
                })}
                <span style={{ color: '#64748b' }}>(Hedge fund is never texted.)</span>
              </div>
              <div style={{ fontSize: 13, marginBottom: 8 }}>
                <label style={{ marginRight: 12 }}>
                  <input
                    type="radio"
                    name="deal-text-channel"
                    checked={channel === 'sms'}
                    onChange={() => setChannel('sms')}
                  />{' '}
                  SMS (your picked provider)
                </label>
                <label>
                  <input
                    type="radio"
                    name="deal-text-channel"
                    checked={channel === 'whatsapp'}
                    onChange={() => setChannel('whatsapp')}
                  />{' '}
                  WhatsApp (template required)
                </label>
              </div>
              {channel === 'whatsapp' && (
                <div style={{ fontSize: 13, marginBottom: 8 }}>
                  <p style={{ margin: '0 0 6px', color: '#475569' }}>
                    Business-initiated WhatsApp requires an approved Meta template — free-form WhatsApp
                    broadcasts are not allowed.
                  </p>
                  <label style={{ display: 'block', marginBottom: 6 }}>
                    Template name{' '}
                    <input
                      value={waTemplateName}
                      onChange={(e) => setWaTemplateName(e.target.value)}
                      placeholder="e.g. new_deal_alert"
                      style={{ padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }}
                    />
                  </label>
                  <label style={{ display: 'block' }}>
                    Template language{' '}
                    <input
                      value={waTemplateLanguage}
                      onChange={(e) => setWaTemplateLanguage(e.target.value)}
                      placeholder="e.g. en_US"
                      style={{ padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 13 }}
                    />
                  </label>
                </div>
              )}
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: 10,
                  marginBottom: 8,
                  fontSize: 13,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {message}
              </div>
              <button
                type="button"
                onClick={sendText}
                disabled={sending || audience.length === 0}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  border: 'none',
                  background: audience.length === 0 ? '#cbd5e1' : '#0f766e',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: sending || audience.length === 0 ? 'not-allowed' : 'pointer',
                }}
              >
                {sending
                  ? 'Sending…'
                  : audience.length === 0
                    ? 'No matching opted-in buyers to text'
                    : channel === 'whatsapp'
                      ? `Message ${audience.length} matching ${audience.length === 1 ? 'buyer' : 'buyers'} on WhatsApp`
                      : `Text ${audience.length} matching ${audience.length === 1 ? 'buyer' : 'buyers'}`}
              </button>
            </>
          )}
        </>
      )}
      {result && <p style={{ fontSize: 13, marginTop: 8 }}>{result}</p>}
    </div>
  );
}
