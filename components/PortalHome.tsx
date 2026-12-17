'use client';

import { useEffect, useState } from 'react';
import {
  ROLE_LABELS,
  PORTAL_ROLES,
  loadMyProfile,
  setMyRole,
  loadFeed,
  loadDashboard,
  loadSellerDeals,
  loadTitleLink,
  createOffer,
  loadBuyerOffers,
  loadIncomingOffers,
  setOfferStatus,
  acceptOffer,
  loadMyListings,
  setListingStatus,
  type MyListing,
  claimDeal,
  claimTitleCompany,
  signDealDocument,
  loadBuyerDeals,
  loadFileMilestones,
  addTitleMilestone,
  loadBuyerRecord,
  loadMyProofOfFunds,
  setMyProofOfFunds,
  type BuyerRecord,
  type PortalRole,
  type FeedListing,
  type DashboardData,
  type LinkedDeal,
  type TitleLink,
  type OfferRow,
} from '../lib/portals';
import { supabase } from '../lib/supabase';
import {
  loadMyTitleCompanies,
  updateMyTitleCompany,
  type TitleCompanyAdminRow,
} from '../lib/title-companies';
import { buyerTier, completionRatePct, compareBuyerTierSummaries, type BuyerTierSummary } from '../lib/buyer-tiers';
import { boxLiveness } from '../lib/match';
import ScoutPortal, { ScoutClaimBoard, MyClaimedLeads } from './ScoutPortal';
import { TITLE_MILESTONE_NAMES } from '../lib/closing-checklist';
import BuyerProofCard from './BuyerProofCard';
// Slice 172 — the buyer's My Offers on published deals (deal_offers),
// mounted under the buyer portal on this signed-in home. A separate
// flow from lib/portals.ts OfferRow (listing offers) — not merged.
import BuyerOffers from './BuyerOffers';
import LenderDashboard from './LenderDashboard';
import VendorOffice from './VendorOffice';
import { loadMySchoolBadge } from '../lib/school';
// Slice 136 — buy-box merge: the buyer portal and the demand
// view read the LIVE table only (lib/buy-box.ts,
// public.wholesaler_buy_boxes — one row per wholesaler). The
// legacy multi-box list on public.buy_boxes is gone from the
// app; there is one buy box per account, saved with
// saveMyBuyBox, and published boxes are the only ones other
// people can see (loadAllPublishedBuyBoxes).
import {
  loadMyBuyBox,
  saveMyBuyBox,
  loadAllPublishedBuyBoxes,
  listingMatchesBox,
  CONDITION_OPTIONS,
  STRATEGY_OPTIONS,
  CLOSING_TIMELINE_OPTIONS,
  type BuyBox as LiveBuyBox,
} from '../lib/buy-box';
// Slice 132 — Matching deals. lib/match-buy-box.ts is built by
// another Slice 132 worker; import its exact contract here, do
// not redefine it. The file lands before the build runs.
// The deal-row type is derived from findMatchingDeals itself
// (DealSummary in the original contract; the matching worker
// calls the row type DealForMatching) so the name difference
// cannot break this file — only the function and the
// BuyBoxForMatching input shape are imported by name.
import { findMatchingDeals, isEmptyBuyBox, type BuyBoxForMatching } from '../lib/match-buy-box';
// Slice 142 — buyer types: the one shared list (lib/buyer-types.ts).
import { BUYER_TYPES, normalizeBuyerType } from '../lib/buyer-types';
type MatchingDealRow = Awaited<ReturnType<typeof findMatchingDeals>>[number];

// Full Portals home (Slices 9-10). One signed-in home, routed by
// profiles.role: wholesaler command dashboard + offers inbox + buyer
// demand, buyer buy-box + deal feed + offers, seller linked deals, title
// company files. Every list is real data under RLS with honest empty
// states — nothing is simulated.

const card: React.CSSProperties = { background: '#1e293b', border: '1px solid rgba(148,163,184,0.25)', padding: 20, borderRadius: 14, marginTop: 16 };
const stat: React.CSSProperties = { background: '#0f172a', border: '1px solid rgba(148,163,184,0.2)', padding: 12, borderRadius: 10, minWidth: 130, flex: '1 1 130px' };
const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const splitList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
const offerAddress = (o: OfferRow) => o.listing?.deals?.documents?.property_address || 'Property';

// Slice 97 — portal frame parity. Every role's desk opens with
// the same framed header band the wholesaler surfaces use: an
// icon, the desk's name, and one line stating what the desk
// actually does — each line checked against the portal below it.
// Same shell, same frame, each role's own tools inside.
// Slice 132 — display labels only. The stored role value stays
// 'seller' (lib/portals.ts ROLE_LABELS, the role checks, the URL
// slugs, and every variable name are untouched); only the words
// a person reads say "Property owner" instead of "Seller".
const DISPLAY_ROLE_LABELS: Record<PortalRole, string> = {
  ...ROLE_LABELS,
  seller: 'Property owner',
};

const ROLE_BAND: Record<string, { icon: string; line: string }> = {
  wholesaler: { icon: '🏢', line: 'Your portal summary — pipeline, fees in play, offers received. The full office is in the sidebar; everything here is counted from your own records.' },
  buyer: { icon: '💵', line: 'Publish your buy box so deals can be matched to you, work the offers you make and receive — and your proof card above counts your real record from platform events, never from claims.' },
  seller: { icon: '🏠', line: 'Link a deal your wholesaler sent you, review what is yours, and sign when you are ready. You see your price — never the wholesaler’s fee.' },
  title: { icon: '🏛️', line: 'Link your company listing, see the escrow files assigned to you, and keep their milestones and dates in front of everyone who depends on them.' },
  referrer: { icon: '📨', line: 'Seller referral — send a seller to the company desk (or share your referral link and let the seller send themselves), track the referral’s real status, and earn $1,000 when the deal closes and funds — recorded on the Payouts desk, where you can see it.' },
  lender: { icon: '🏦', line: 'Publish your lending criteria, review only the commercial deal packets wholesalers chose to share with matched lenders, and move them through their statuses. Nothing here is a funding commitment.' },
};

export default function PortalHome({ userId }: { userId: string | null }) {
  const [role, setRole] = useState<PortalRole | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [note, setNote] = useState('');
  // Slice 145 (audit A1) — a load failure used to silently become
  // a wholesaler session (role defaulted to 'wholesaler' on any
  // failure, contradicting app/page.tsx, which treats a missing
  // profile as "still loading" forever). A null profile now stays
  // null and the panel says so, instead of showing a wholesaler
  // desk to an account with no profile row.
  const [profileFailed, setProfileFailed] = useState(false);

  useEffect(() => {
    if (!userId) return;
    setProfileFailed(false);
    loadMyProfile(userId)
      .then((p) => {
        if (!p) { setProfileFailed(true); return; }
        setRole(p.role); setUserEmail(p.email ?? null);
      })
      .catch(() => setProfileFailed(true));
  }, [userId]);

  if (!userId) return null;

  return (
    <section style={card}>
      <h2>Your Portal</h2>
      {profileFailed ? (
        <p style={{ fontSize: 13, color: '#fca5a5' }}>
          Your profile could not be loaded — no profile row was found for this account, or the load
          failed. Your portal cannot be shown until the profile exists; sign out and back in once,
          or contact the operator. No role has been assumed for you.
        </p>
      ) : role === null ? (
        <p style={{ fontSize: 13 }}>Loading your portal…</p>
      ) : (
        <>
          <p style={{ fontSize: 13 }}>
            You are registered as: <strong>{DISPLAY_ROLE_LABELS[role]}</strong>{' '}
            <label style={{ marginLeft: 12 }}>
              Switch role:{' '}
              <select
                value={role}
                onChange={async (e) => {
                  const next = e.target.value as PortalRole;
                  try {
                    await setMyRole(userId, next);
                    setRole(next);
                    setNote('Role updated.');
                  } catch (err) {
                    setNote(err instanceof Error ? err.message : 'Could not update role.');
                  }
                }}
              >
                {PORTAL_ROLES.map((r) => (
                  <option key={r} value={r}>{DISPLAY_ROLE_LABELS[r]}</option>
                ))}
              </select>
            </label>
          </p>
          <p style={{ fontSize: 12, color: '#94a3b8' }}>
            Roles are self-selected at launch — pick the one that matches how you use WholesalingOS.
          </p>
          {note && <p style={{ fontSize: 13 }}>{note}</p>}
          {ROLE_BAND[role] && (
            <div style={{ background: '#0f172a', border: '1px solid rgba(110,231,183,0.35)', borderRadius: 10, padding: '12px 14px', margin: '10px 0' }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>{ROLE_BAND[role].icon} Your {DISPLAY_ROLE_LABELS[role]} desk</div>
              <p style={{ fontSize: 13, color: '#cbd5e1', margin: '4px 0 0' }}>{ROLE_BAND[role].line}</p>
            </div>
          )}
          {role === 'wholesaler' && <WholesalerDashboard userId={userId} />}
          {role === 'buyer' && <><BuyerProofCard userId={userId} /><BuyerPortal userId={userId} /><BuyerOffers userId={userId} />
            {/* Slice 182 (audit gap 3) — the buyer desk never linked
                the Cash Buyer VIP Portal, where the fuller buyer
                profile, proof-of-funds upload, matched deals, and
                the fund's deals-sent-to-you inbox live. One labeled
                door, naming what is behind it. */}
            <div style={{ background: '#0f172a', border: '1px solid rgba(148,163,184,0.25)', borderRadius: 10, padding: '12px 14px', marginTop: 14 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>💎 Your Cash Buyer VIP Portal</div>
              <p style={{ fontSize: 13, color: '#cbd5e1', margin: '4px 0 10px' }}>
                Your full buyer profile and private contact settings, your proof-of-funds upload,
                the published deals matched to your buy box, and — for fund buyers — the deals
                wholesalers sent to your fund, with your Interested / Pass answer. It is the same
                account and the same buy box as this desk.
              </p>
              <a href="/vip" style={{ display: 'inline-block', background: '#059669', color: '#fff', borderRadius: 8, padding: '9px 16px', fontSize: 13.5, fontWeight: 700, textDecoration: 'none' }}>
                Open the Cash Buyer VIP Portal
              </a>
            </div>
          </>}
          {role === 'seller' && <SellerPortal userId={userId} />}
          {role === 'title' && <TitlePortal userId={userId} />}
          {role === 'referrer' && <ScoutPortal userId={userId} role={role} />}
          {role === 'lender' && <LenderDashboard userId={userId} userEmail={userEmail} />}
          {/* Slice 173 (VEN-1) — the vendor's office. There is no
              vendor role: a vendor is any account with a
              vendor_directory row, so VendorOffice loads the
              caller's own row and renders only when one exists,
              whatever the portal role above is. This is the office
              VendorBidModal has promised since Slice 122. */}
          <VendorOffice userId={userId} />
        </>
      )}
    </section>
  );
}

// Slice 143 — "Connect your messaging" onboarding step, shown
// on a wholesaler's first dashboard visit until skipped or
// acted on. It is a prompt only: it never blocks signup or the
// dashboard, never creates a provider account, never pre-fills
// anything, and never claims a connected state. "Connect
// messaging" scrolls to the My Providers section (the same
// connect UI, id="my-providers" in components/MyProviders.tsx);
// "Skip — connect later" dismisses it for this browser. If
// they connect nothing, My Providers keeps showing each
// provider as "not set up" — never a fake connected state.
function MessagingOnboarding() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem('ws_messaging_onboarding_done') !== '1') setVisible(true);
    } catch {
      // No storage — stay hidden; My Providers is always on the
      // dashboard, so the step is never the only way in.
    }
  }, []);
  if (!visible) return null;
  const dismiss = () => {
    try {
      localStorage.setItem('ws_messaging_onboarding_done', '1');
    } catch {
      // No storage — the card just hides for this visit.
    }
    setVisible(false);
  };
  const connect = () => {
    dismiss();
    document.getElementById('my-providers')?.scrollIntoView({ behavior: 'smooth' });
  };
  return (
    <div style={{ background: '#0f172a', border: '1px solid rgba(110,231,183,0.35)', borderRadius: 10, padding: '12px 14px', margin: '10px 0' }}>
      <div style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>💬 Connect your messaging (optional)</div>
      <p style={{ fontSize: 13, color: '#cbd5e1', margin: '4px 0 10px' }}>
        Send deal blasts by text or WhatsApp from your own accounts. Connect Twilio, SMSGate,
        TextBee, or WhatsApp in My Providers — your own accounts, your own credits. Nothing is
        connected until you add your own details; blank means not connected. You can skip this
        and connect later — signup and the dashboard work without it.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={connect} style={{ padding: '8px 16px', borderRadius: 8, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 13.5 }}>
          Connect messaging
        </button>
        <button type="button" onClick={dismiss} style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid rgba(148,163,184,0.35)', background: 'transparent', color: '#cbd5e1', cursor: 'pointer', fontSize: 13.5 }}>
          Skip — connect later
        </button>
      </div>
    </div>
  );
}

function WholesalerDashboard({ userId }: { userId: string }) {
  const [dash, setDash] = useState<DashboardData | null>(null);
  const [err, setErr] = useState('');
  const [verifiedOperator, setVerifiedOperator] = useState(false);
  useEffect(() => {
    loadDashboard(userId).then(setDash).catch((e) => setErr(e instanceof Error ? e.message : 'Load failed'));
    loadMySchoolBadge(userId).then(setVerifiedOperator).catch(() => {});
  }, [userId]);
  if (err) return <p style={{ fontSize: 13, color: '#f87171' }}>{err}</p>;
  if (!dash) return <p style={{ fontSize: 13 }}>Loading your dashboard…</p>;
  const stages = ['new', 'contacted', 'qualified', 'under_contract', 'assigned', 'closed'];
  return (
    <div>
      {/* Slice 143 — "Connect your messaging" onboarding step:
          first dashboard visit for wholesalers only. It offers
          Twilio, SMSGate, TextBee, and WhatsApp and links to the
          same My Providers connect UI (no duplicated forms, no
          provider account created for them, nothing pre-filled).
          "Skip — connect later" is always available and dismisses
          the step (localStorage, per browser); signup and the
          dashboard work without it, and My Providers itself
          keeps showing the honest per-provider "not set up"
          state until they connect something. */}
      <MessagingOnboarding />
      <h3>
        Wholesaler Dashboard — your numbers, live{' '}
        {verifiedOperator && (
          <span
            title="Completed the 7-day bootcamp and passed the Day 7 check"
            style={{ display: 'inline-block', fontSize: 12, fontWeight: 700, color: '#0f766e', background: '#ccfbf1', border: '1px solid #99f6e4', borderRadius: 999, padding: '3px 10px', verticalAlign: 'middle' }}
          >
            ✓ Verified Operator
          </span>
        )}
      </h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <div style={stat}><strong style={{ fontSize: 20 }}>{dash.leadsTotal}</strong><br />Leads (yours)</div>
        <div style={stat}><strong style={{ fontSize: 20 }}>{dash.followUpsDue}</strong><br />Follow-ups due</div>
        <div style={stat}><strong style={{ fontSize: 20 }}>{dash.dealsCount}</strong><br />Deals saved</div>
        <div style={stat}><strong style={{ fontSize: 20 }}>{money(dash.feesInPipeline)}</strong><br />Assignment fees in pipeline</div>
        <div style={stat}><strong style={{ fontSize: 20 }}>{dash.myActiveListings}</strong><br />Active listings</div>
        <div style={stat}><strong style={{ fontSize: 20 }}>{dash.offersReceived}</strong><br />New offers received</div>
      </div>
      <p style={{ fontSize: 13 }}>
        Pipeline by stage:{' '}
        {stages.map((s) => `${s}: ${dash.leadsByStatus[s] || 0}`).join(' · ')}
        {dash.leadsByStatus.dead ? ` · dead: ${dash.leadsByStatus.dead}` : ''}
      </p>
      <OffersInbox userId={userId} />
      <EarnedBuyerTiers userId={userId} />
      <MyListings userId={userId} />
      <BuyerDemand />
      <ScoutClaimBoard userId={userId} />
      <MyClaimedLeads userId={userId} />
      <p style={{ fontSize: 12, color: '#94a3b8' }}>
        Every number above is counted from your own leads, deals, listings, and offers in Supabase.
        The full KPI scorecard is the MoneyScoreboard in this portal.
      </p>
    </div>
  );
}

function OffersInbox({ userId }: { userId: string }) {
  const [offers, setOffers] = useState<OfferRow[]>([]);
  const [counter, setCounter] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const refresh = () => { void loadIncomingOffers(userId).then(setOffers).catch(() => {}); };
  useEffect(refresh, [userId]);
  return (
    <div>
      <h4>Offers inbox</h4>
      {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
      {offers.length === 0 ? (
        <p style={{ fontSize: 13 }}>No offers yet. When a buyer offers on one of your listings, it lands here.</p>
      ) : (
        <ul style={{ fontSize: 13 }}>
          {offers.map((o) => (
            <li key={o.id} style={{ marginBottom: 8 }}>
              <strong>{offerAddress(o)}</strong> — offer {money(Number(o.amount))}
              {o.counter_amount != null ? ` · your counter: ${money(Number(o.counter_amount))}` : ''}
              {' '}· status: {o.status}
              {o.message ? <><br />Buyer note: {o.message}</> : null}
              <BuyerRecordLine buyerUser={o.buyer_user} />
              {o.status === 'sent' && (
                <>
                  <br />
                  <button onClick={async () => { try { await acceptOffer(o); setMsg('Offer accepted \u2014 the deal\u2019s B\u2013C status in Contracts now shows the accepted amount.'); } catch (e) { setMsg(e instanceof Error ? e.message : 'Accept failed \u2014 the offer was not accepted.'); } refresh(); }}>Accept</button>{' '}
                  <input placeholder="Counter $" style={{ width: 90 }} value={counter[o.id] || ''} onChange={(e) => setCounter({ ...counter, [o.id]: e.target.value })} />{' '}
                  <button onClick={async () => { const v = Number(counter[o.id]); if (v > 0) { await setOfferStatus(o.id, 'countered', v); setMsg('Counter sent.'); refresh(); } }}>Counter</button>{' '}
                  <button onClick={async () => { await setOfferStatus(o.id, 'declined'); setMsg('Offer declined.'); refresh(); }}>Decline</button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EarnedBuyerTiers({ userId }: { userId: string }) {
  const [rows, setRows] = useState<BuyerTierSummary[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let on = true;
    void (async () => {
      try {
        const offers = await loadIncomingOffers(userId);
        const grouped = new Map<string, OfferRow[]>();
        for (const offer of offers) {
          const existing = grouped.get(offer.buyer_user) || [];
          existing.push(offer);
          grouped.set(offer.buyer_user, existing);
        }
        const entries = Array.from(grouped.entries());
        const summaries = await Promise.all(entries.map(async ([buyerUser, buyerOffers]) => {
          const record = await loadBuyerRecord(buyerUser);
          if (!record) return null;
          return {
            buyerUser,
            record,
            tier: buyerTier(record),
            offersCount: buyerOffers.length,
            latestAddress: offerAddress(buyerOffers[0]),
            completionRatePct: completionRatePct(record),
          } as BuyerTierSummary;
        }));
        if (on) setRows(summaries.filter((x): x is BuyerTierSummary => x !== null).sort(compareBuyerTierSummaries));
      } catch {
        if (on) { setRows([]); setFailed(true); }
      }
    })();
    return () => { on = false; };
  }, [userId]);

  return (
    <div>
      <h4>Earned buyer tiers — from the closing record the platform holds</h4>
      <p style={{ fontSize: 12, color: '#94a3b8' }}>
        Only buyers who have offered on your listings appear here. The counts are the buyer&apos;s
        platform record from Slice 21 — accepted offers, B–C signings, and escrow outcomes — not a manual CRM
        label, a buyer&apos;s self-rating, or an outside list. Rules: Tier 1 = 3+ closed; Tier 2 = 1–2 closed;
        Tier 3 = no closings yet; Caution overrides when more escrows fell through than closed.
      </p>
      {rows === null ? (
        <p style={{ fontSize: 13 }}>Loading earned buyer tiers…</p>
      ) : failed ? (
        <p style={{ fontSize: 13 }}>Earned buyer tiers could not be loaded. No tier is shown rather than guessed.</p>
      ) : rows.length === 0 ? (
        <p style={{ fontSize: 13 }}>No buyer offers yet, so no earned tiers to rank. Tiers appear as buyers offer on your listings and their platform records develop.</p>
      ) : (
        <ul style={{ fontSize: 13 }}>
          {rows.map((row) => (
            <li key={row.buyerUser} style={{ marginBottom: 8 }}>
              <strong>{row.tier.label}</strong> · Buyer ref {row.buyerUser.slice(0, 8)} · {row.offersCount} offer{row.offersCount === 1 ? '' : 's'} to you · latest: {row.latestAddress}
              <br />
              Platform record: {row.record.accepted_deals} accepted · {row.record.bc_signed} B–C signed · {row.record.closed_deals} closed · {row.record.fell_through} fell through
              {row.completionRatePct !== null ? ` · ${row.completionRatePct.toFixed(0)}% of resolved escrows closed` : ' · no resolved escrows yet'}
              {' · '}Proof of funds: {row.record.pof_status === 'self_reported'
                ? `self-reported${row.record.pof_note ? ` — ${row.record.pof_note}` : ''} (ask for the letter before you rely on it)`
                : 'not provided'}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MyListings({ userId }: { userId: string }) {
  const [listings, setListings] = useState<MyListing[]>([]);
  const [msg, setMsg] = useState('');
  const refresh = () => { loadMyListings(userId).then(setListings).catch(() => {}); };
  useEffect(refresh, [userId]);
  if (listings.length === 0) return null;
  return (
    <div>
      <h4>My listings</h4>
      {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
      <ul style={{ fontSize: 13 }}>
        {listings.map((l) => (
          <li key={l.id} style={{ marginBottom: 6 }}>
            <strong>{l.deals?.documents?.property_address || 'Property'}</strong> — total {money(Number(l.total_marketplace_cost))} · {l.visibility} · status: {l.listing_status}
            {l.listing_status !== 'active' ? (
              <> <button onClick={async () => { await setListingStatus(l.id, 'active'); setMsg('Listing activated — it now appears in the buyer feed and on the public deals page.'); refresh(); }}>Activate listing</button></>
            ) : (
              <> <button onClick={async () => { await setListingStatus(l.id, 'draft'); setMsg('Listing paused back to draft — hidden from the feed and public page.'); refresh(); }}>Pause listing</button></>
            )}
          </li>
        ))}
      </ul>
      <p style={{ fontSize: 12, color: '#94a3b8' }}>
        Escrow creates listings as drafts. Nothing is public until you activate it here.
      </p>
    </div>
  );
}

function BuyerDemand() {
  const [boxes, setBoxes] = useState<LiveBuyBox[] | null>(null);
  useEffect(() => { loadAllPublishedBuyBoxes().then(setBoxes).catch(() => setBoxes([])); }, []);
  if (boxes === null) return null;
  const places = new Map<string, number>();
  for (const b of boxes) for (const p of [...b.markets, ...b.states]) places.set(p, (places.get(p) || 0) + 1);
  const topList: [string, number][] = [];
  places.forEach((n, p) => topList.push([p, n]));
  const top = topList.sort((a, b) => b[1] - a[1]).slice(0, 8);
  return (
    <div>
      <h4>Buyer demand — published buy boxes ({boxes.length})</h4>
      {boxes.length === 0 ? (
        <p style={{ fontSize: 13 }}>No buyer buy boxes yet. Demand appears here as buyers publish them.</p>
      ) : (
        <>
          {top.length > 0 && <p style={{ fontSize: 13 }}>Most wanted: {top.map(([p, n]) => `${p} (${n})`).join(' · ')}</p>}
          <ul style={{ fontSize: 13 }}>
            {boxes.slice(0, 10).map((b) => (
              <li key={b.id}>
                {[...b.markets, ...b.states].join(', ') || 'Anywhere'}
                {b.property_types.length ? ` · ${b.property_types.join(', ')}` : ''}
                {b.max_price != null ? ` · up to ${money(Number(b.max_price))}` : ''}
              </li>
            ))}
          </ul>
          <p style={{ fontSize: 12, color: '#94a3b8' }}>Criteria only — buyer identities are never shown here. Only buy boxes their owners published are counted.</p>
        </>
      )}
    </div>
  );
}

function BuyerSignatures({ userId }: { userId: string }) {
  const [deals, setDeals] = useState<LinkedDeal[]>([]);
  const [signName, setSignName] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const refresh = () => { loadBuyerDeals(userId).then(setDeals).catch(() => {}); };
  useEffect(refresh, [userId]);
  if (deals.length === 0) return null;
  return (
    <div>
      <h4>Assignments awaiting your signature</h4>
      {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
      <ul style={{ fontSize: 13 }}>
        {deals.map((d) => {
          const docs = d.documents || {};
          const abSigned = docs.ab_status === 'Signed';
          const bcSigned = docs.bc_status === 'Signed';
          return (
            <li key={d.id} style={{ marginBottom: 8 }}>
              <strong>{docs.property_address || 'Property'}</strong> — price {d.contract_price != null ? money(Number(d.contract_price)) : '—'}
              {d.assignment_fee != null ? ` · assignment fee ${money(Number(d.assignment_fee))}` : ''}
              <br />A–B agreement: {abSigned ? 'Signed' : 'not signed yet'} · B–C assignment: {bcSigned ? 'Signed' : (docs.bc_status || 'pending')}
              {!abSigned && <><br />Waiting on the seller's A–B signature first — the B–C assignment cannot be signed before it.</>}
              {abSigned && !bcSigned && (
                <>
                  <br />
                  <input placeholder="Type your full name to sign" value={signName[d.id] || ''} onChange={(e) => setSignName({ ...signName, [d.id]: e.target.value })} />{' '}
                  <button onClick={async () => {
                    const name = (signName[d.id] || '').trim();
                    if (name.length < 3) { setMsg('Type your full name to sign.'); return; }
                    try { await signDealDocument(d.id, docs, 'bc', name, 'buyer'); setMsg('B–C assignment signed — timestamp recorded in the deal audit trail.'); refresh(); }
                    catch (e) { setMsg(e instanceof Error ? e.message : 'Signing failed'); }
                  }}>Sign B–C assignment</button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <p style={{ fontSize: 12, color: '#94a3b8' }}>
        Signatures are typed-name with a recorded timestamp. Contract wording is pending attorney review — not for live transactions yet.
      </p>
    </div>
  );
}

// Slice 132 — Matching deals for the signed-in buyer.
//
// Loads the buyer's own saved buy box (lib/buy-box.ts) and passes
// the FULL box through to findMatchingDeals() from
// lib/match-buy-box.ts — including zip_codes, rehab_tolerance,
// and states, which another Slice 132 worker is adding to the box.
// The casts below read those fields when they exist and fall back
// to an empty list / null when they do not, so this compiles either
// way; the coordinator reconciles the box type at the end.
//
// Behaviour, all honest: no saved buy box → "Save your buy box to
// see matching deals." No matches → "No matching deals yet."
// (count in the heading is the real row count, 0 until real).
// If the matching function or its table is unavailable, the whole
// section hides itself — it never throws into the dashboard and
// never shows a fake number. No email/SMS alerts anywhere: no
// provider is connected, so buyers check back here for new matches.
function MatchingDeals({ userId }: { userId: string }) {
  const [box, setBox] = useState<LiveBuyBox | null | undefined>(undefined);
  const [deals, setDeals] = useState<MatchingDealRow[] | null>(null);
  const [hidden, setHidden] = useState(false);
  // Slice 145 — whether the saved box that produced these matches
  // is empty (no criterion set). An empty box matches all deals,
  // so the heading labels it honestly instead of letting the count
  // read as a match.
  const [boxEmpty, setBoxEmpty] = useState(false);

  useEffect(() => {
    let on = true;
    void (async () => {
      try {
        const b = await loadMyBuyBox(userId);
        if (!on) return;
        if (!b) { setBox(null); return; }
        setBox(b);
        const boxForMatching: BuyBoxForMatching = {
          user_id: b.user_id ?? userId,
          markets: b.markets || [],
          // Slice 132 follow-up: BuyBoxForMatching gains `states`
          // (U.S. state codes, empty by default). Read the box's
          // real states when the field exists; empty until then.
          states: (b as unknown as { states?: string[] }).states ?? [],
          zip_codes: (b as unknown as { zip_codes?: string[] }).zip_codes ?? [],
          property_types: b.property_types || [],
          min_price: b.min_price ?? null,
          max_price: b.max_price ?? null,
          rehab_tolerance: (b as unknown as { rehab_tolerance?: string | null }).rehab_tolerance ?? null,
          // Slice 145 — pass the Slice 133 criteria through too: they
          // were dropped here, so a box whose ONLY criterion was e.g.
          // a condition preference matched as if it had none — and
          // the empty-box label below would have misread it as empty.
          max_arv_pct: b.max_arv_pct ?? null,
          min_profit: b.min_profit ?? null,
          condition_preferences: b.condition_preferences || [],
          strategy_preferences: b.strategy_preferences || [],
          closing_timeline: b.closing_timeline ?? null,
        };
        const matches = await findMatchingDeals(boxForMatching);
        if (on) setDeals(matches || []);
        if (on) setBoxEmpty(isEmptyBuyBox(boxForMatching));
      } catch {
        // Matching unavailable (function/table not there yet) —
        // hide the section instead of breaking the dashboard.
        if (on) setHidden(true);
      }
    })();
    return () => { on = false; };
  }, [userId]);

  if (hidden) return null;
  if (box === undefined) return null;
  if (box === null) {
    return (
      <div>
        <h4>Matching deals</h4>
        <p style={{ fontSize: 13 }}>Save your buy box to see matching deals.</p>
      </div>
    );
  }
  if (deals === null) return null;
  return (
    <div>
      <h4>Matching deals ({deals.length})</h4>
      {boxEmpty && deals.length > 0 && (
        <p style={{ fontSize: 13, color: '#fbbf24' }}>
          Empty buy box = no constraints — it matches all deals. Set markets, a price range, or
          property types in your buy box to narrow it to what you actually buy.
        </p>
      )}
      {deals.length === 0 ? (
        <p style={{ fontSize: 13 }}>No matching deals yet.</p>
      ) : (
        <ul style={{ fontSize: 13 }}>
          {deals.map((d) => (
            <li key={d.id} style={{ marginBottom: 6 }}>
              <a href={`/deals/${d.id}`}>{[d.city, d.state].filter(Boolean).join(', ') || 'Property'}</a>
              {d.property_type ? ` · ${d.property_type}` : ''}
              {d.asking_price != null ? ` · asking ${money(Number(d.asking_price))}` : ''}
              {d.zip ? ` · ${d.zip}` : ''}
              {d.condition ? ` · ${d.condition}` : ''}
            </li>
          ))}
        </ul>
      )}
      <p style={{ fontSize: 12, color: '#94a3b8' }}>
        Matched from your saved buy box against published deals. No alerts are sent — check back here for new matches.
      </p>
    </div>
  );
}

// Slice 136 — single buy box. The live table holds ONE row per
// wholesaler (UNIQUE(user_id)), so the buyer portal is one form,
// not a list: the same criteria fields the live table supports
// (markets, states, ZIPs, property types, price range, rehab
// tolerance, publish + email-alert flags, and the Slice 133
// criteria — max ARV %, min profit, condition / strategy
// preferences, closing timeline). Nothing is pre-filled; every
// field starts empty until the buyer saves it.
// The legacy "confirm still buying" button is REMOVED, honestly:
// the live table has no confirm column and no confirm flow, so a
// button that wrote nowhere would be fake. Liveness now reads
// the box's last-save date (updated_at, re-stamped on every
// save): saving the box again refreshes it, and boxes go stale
// 120 days after their last save.
function BuyerPortal({ userId }: { userId: string }) {
  const [box, setBox] = useState<LiveBuyBox | null>(null);
  const [boxLoaded, setBoxLoaded] = useState(false);
  const [feed, setFeed] = useState<FeedListing[]>([]);
  const [myOffers, setMyOffers] = useState<OfferRow[]>([]);
  const [offerForm, setOfferForm] = useState<Record<string, { amount: string; message: string }>>({});
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const todayISO = new Date().toISOString().slice(0, 10);
  const [markets, setMarkets] = useState('');
  const [states, setStates] = useState('');
  const [zips, setZips] = useState('');
  const [types, setTypes] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [rehab, setRehab] = useState('');
  const [published, setPublished] = useState(false);
  const [emailAlerts, setEmailAlerts] = useState(false);
  // Slice 134 — no toggle on this page; the loaded SMS preference
  // is preserved so saving here never silently resets it.
  const [smsOptIn, setSmsOptIn] = useState(false);
  const [maxArvPct, setMaxArvPct] = useState('');
  const [minProfit, setMinProfit] = useState('');
  const [condPrefs, setCondPrefs] = useState<string[]>([]);
  const [stratPrefs, setStratPrefs] = useState<string[]>([]);
  const [closingTimeline, setClosingTimeline] = useState('');
  // Slice 142 — buyer type. Blank by default: no type is
  // pre-selected, and blank stays blank (no type stated).
  const [buyerType, setBuyerType] = useState('');
  // Slice 142 — acquisition-team contact opt-in (hedge funds
  // only). False by default; the checkbox shows only when the
  // picked type is 'hedge_fund'.
  const [acquisitionOptIn, setAcquisitionOptIn] = useState(false);
  const [notes, setNotes] = useState('');

  const fillForm = (b: LiveBuyBox) => {
    setMarkets((b.markets || []).join(', '));
    setStates((b.states || []).join(', '));
    setZips((b.zip_codes || []).join(', '));
    setTypes((b.property_types || []).join(', '));
    setMinPrice(b.min_price != null ? String(b.min_price) : '');
    setMaxPrice(b.max_price != null ? String(b.max_price) : '');
    setRehab(b.rehab_tolerance || '');
    setPublished(b.published === true);
    setEmailAlerts(b.email_alerts_opt_in === true);
    setSmsOptIn(b.sms_opt_in === true);
    setMaxArvPct(b.max_arv_pct != null ? String(b.max_arv_pct) : '');
    setMinProfit(b.min_profit != null ? String(b.min_profit) : '');
    setCondPrefs(b.condition_preferences || []);
    setStratPrefs(b.strategy_preferences || []);
    setClosingTimeline(b.closing_timeline || '');
    // Slice 142 — buyer type from the saved box; blank when none
    // was set (never a guessed type). The acquisition opt-in
    // loads the same way (false when unset).
    setBuyerType(normalizeBuyerType(b.buyer_type) || '');
    setAcquisitionOptIn(b.acquisition_contact_opt_in === true);
    setNotes(b.notes || '');
  };

  const refresh = () => {
    loadMyBuyBox(userId)
      .then((b) => { setBox(b); if (b) fillForm(b); setBoxLoaded(true); })
      .catch((e) => { setErr(e instanceof Error ? e.message : 'Load failed'); setBoxLoaded(true); });
    loadFeed().then(setFeed).catch(() => {});
    loadBuyerOffers(userId).then(setMyOffers).catch(() => {});
  };
  useEffect(refresh, [userId]);

  const togglePref = (list: string[], setList: (v: string[]) => void, v: string) => {
    setList(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  };

  const saveBox = async () => {
    try {
      const requestedType = buyerType || null;
      const saved = await saveMyBuyBox(userId, {
        markets: splitList(markets),
        states: splitList(states).map((s) => s.toUpperCase()),
        zip_codes: splitList(zips),
        property_types: splitList(types),
        min_price: minPrice.trim() ? Number(minPrice) : null,
        max_price: maxPrice.trim() ? Number(maxPrice) : null,
        notes,
        published,
        email_alerts_opt_in: emailAlerts,
        sms_opt_in: smsOptIn,
        rehab_tolerance: rehab || null,
        max_arv_pct: maxArvPct.trim() ? Number(maxArvPct) : null,
        min_profit: minProfit.trim() ? Number(minProfit) : null,
        condition_preferences: condPrefs,
        strategy_preferences: stratPrefs,
        closing_timeline: closingTimeline || null,
        // Slice 142 — buyer type, saved to
        // wholesaler_buy_boxes.buyer_type via saveMyBuyBox. Blank
        // saves as null (no type stated). The acquisition opt-in
        // is written only for hedge funds.
        buyer_type: requestedType,
        acquisition_contact_opt_in: buyerType === 'hedge_fund' ? acquisitionOptIn : undefined,
      });
      setBox(saved);
      // The picker reflects what was actually stored: pre-migration
      // the type is not stored yet, so it reads back blank and the
      // note says so honestly.
      setBuyerType(saved.buyer_type || '');
      setAcquisitionOptIn(saved.acquisition_contact_opt_in === true);
      setNote(`Buy box saved — last updated ${todayISO}. Save again any time to refresh it.${published ? ' It is published, so wholesalers can match you.' : ' It is not published, so no wholesaler can see it.'}${requestedType && !saved.buyer_type ? ' Your buyer type was not stored yet — the buyer-type update has not been applied. Set it again after the update.' : ''}`);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Save failed'); }
  };

  const lv = box ? boxLiveness(box, todayISO) : null;

  return (
    <div>
      <h3>Cash Buyer Portal</h3>
      {err && <p style={{ fontSize: 13, color: '#f87171' }}>{err}</p>}
      {note && <p style={{ fontSize: 13, color: '#34d399' }}>{note}</p>}
      <p style={{ fontSize: 13 }}>One buy box per account — publish it so wholesalers&apos; deals can be matched to you. Comma-separated lists. Nothing is pre-filled.</p>
      <BuyerRecordCard userId={userId} />
      {boxLoaded && box && lv && (
        <p style={{ fontSize: 13 }}>
          {lv.live ? (
            <span style={{ color: '#34d399' }}>✅ Last saved {lv.confirmedOn} — live.</span>
          ) : (
            <span style={{ color: '#fbbf24' }}>⚠️ Last saved {lv.confirmedOn || '—'} — this box reads as STALE to wholesalers (boxes go stale 120 days after their last save). Save it again below to refresh the date.</span>
          )}
        </p>
      )}
      {boxLoaded && !box && (
        <p style={{ fontSize: 13 }}>No buy box saved yet. Fill in what you buy — it stays empty until you save it.</p>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <input placeholder="Markets — counties (Broward, St. Lucie)" value={markets} onChange={(e) => setMarkets(e.target.value)} />
        <input placeholder="States (FL, GA)" value={states} onChange={(e) => setStates(e.target.value)} />
        <input placeholder="ZIP codes (34950, 33313)" value={zips} onChange={(e) => setZips(e.target.value)} />
        <input placeholder="Types (SFR, Duplex)" value={types} onChange={(e) => setTypes(e.target.value)} />
        <input placeholder="Min price" inputMode="numeric" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
        <input placeholder="Max price" inputMode="numeric" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} />
        <input placeholder="Max ARV % (optional)" inputMode="numeric" value={maxArvPct} onChange={(e) => setMaxArvPct(e.target.value)} />
        <input placeholder="Min profit $ (optional)" inputMode="numeric" value={minProfit} onChange={(e) => setMinProfit(e.target.value)} />
        <select value={rehab} onChange={(e) => setRehab(e.target.value)}>
          <option value="">Rehab tolerance: no preference</option>
          <option value="any">Any — no preference</option>
          <option value="light">Light rehab or better</option>
          <option value="moderate">Moderate rehab or better</option>
          <option value="heavy">Heavy rehab — any condition</option>
        </select>
        <select value={closingTimeline} onChange={(e) => setClosingTimeline(e.target.value)}>
          <option value="">Closing timeline: no preference</option>
          {CLOSING_TIMELINE_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        {/* Slice 142 — buyer type picker: all five types with
            their one-line descriptions. Blank stays blank (no
            type stated, never a guessed one). */}
        <select value={buyerType} onChange={(e) => setBuyerType(e.target.value)}>
          <option value="">Buyer type: not set</option>
          {BUYER_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label} — {t.description}</option>)}
        </select>
        {/* Slice 142 — acquisition-team contact opt-in, hedge
            funds only. Shown only when the picked type is
            'hedge_fund'. */}
        {buyerType === 'hedge_fund' && (
          <label style={{ fontSize: 13 }}>
            <input type="checkbox" checked={acquisitionOptIn} onChange={(e) => setAcquisitionOptIn(e.target.checked)} /> Show my acquisition-team contact on my published buy box
          </label>
        )}
        <input placeholder="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <label style={{ fontSize: 13 }}>
          <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} /> Publish my buy box (wholesalers can match me)
        </label>
        <label style={{ fontSize: 13 }}>
          <input type="checkbox" checked={emailAlerts} onChange={(e) => setEmailAlerts(e.target.checked)} /> Email me when a deal matches (published boxes only)
        </label>
      </div>
      <div style={{ fontSize: 13, marginTop: 8 }}>
        <div>Condition preferences:</div>
        {CONDITION_OPTIONS.map((c) => (
          <label key={c} style={{ marginRight: 10 }}>
            <input type="checkbox" checked={condPrefs.includes(c)} onChange={() => togglePref(condPrefs, setCondPrefs, c)} /> {c}
          </label>
        ))}
        <div style={{ marginTop: 6 }}>Strategy preferences:</div>
        {STRATEGY_OPTIONS.map((s) => (
          <label key={s} style={{ marginRight: 10 }}>
            <input type="checkbox" checked={stratPrefs.includes(s)} onChange={() => togglePref(stratPrefs, setStratPrefs, s)} /> {s}
          </label>
        ))}
      </div>
      <div style={{ marginTop: 8 }}>
        <button onClick={saveBox}>Save buy box</button>
      </div>
      <MatchingDeals userId={userId} />
      <h4>Deal feed — active public listings</h4>
      {feed.length === 0 ? (
        <p style={{ fontSize: 13 }}>No active public listings yet. When a wholesaler activates a listing, it appears here.</p>
      ) : (
        <ul style={{ fontSize: 13 }}>
          {feed.map((l) => {
            const mine = box ? listingMatchesBox(l, box) : false;
            const f = offerForm[l.id] || { amount: '', message: '' };
            return (
              <li key={l.id} style={{ marginBottom: 10 }}>
                <strong>{l.deals?.documents?.property_address || 'Address in deal file'}</strong> — total cost {money(Number(l.total_marketplace_cost))}
                {l.deals?.assignment_fee != null ? ` · fee ${money(Number(l.deals.assignment_fee))}` : ''}
                {mine ? ' · Matches your buy box' : ''}
                <br />
                <input placeholder="Your offer $" style={{ width: 110 }} value={f.amount} onChange={(e) => setOfferForm({ ...offerForm, [l.id]: { ...f, amount: e.target.value } })} />{' '}
                <input placeholder="Message (optional)" value={f.message} onChange={(e) => setOfferForm({ ...offerForm, [l.id]: { ...f, message: e.target.value } })} />{' '}
                <button onClick={async () => {
                  const amt = Number(f.amount);
                  if (!(amt > 0)) { setErr('Enter an offer amount first.'); return; }
                  try { await createOffer(userId, l, amt, f.message); setErr(''); refresh(); }
                  catch (e) { setErr(e instanceof Error ? e.message : 'Offer failed'); }
                }}>Make offer</button>
              </li>
            );
          })}
        </ul>
      )}
      <h4>My offers</h4>
      {myOffers.length === 0 ? (
        <p style={{ fontSize: 13 }}>You have not made any offers yet.</p>
      ) : (
        <ul style={{ fontSize: 13 }}>
          {myOffers.map((o) => (
            <li key={o.id}>
              <strong>{offerAddress(o)}</strong> — your offer {money(Number(o.amount))} · status: {o.status}
              {o.counter_amount != null ? ` · wholesaler counter: ${money(Number(o.counter_amount))}` : ''}
              {o.status === 'sent' || o.status === 'countered' ? (
                <> <button onClick={async () => { await setOfferStatus(o.id, 'withdrawn'); refresh(); }}>Withdraw</button></>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <BuyerSignatures userId={userId} />
      <p style={{ fontSize: 12, color: '#94a3b8' }}>
        Match = your price range plus a plain text match of your markets/states against the property address.
        This is the same buy box the Cash Buyers directory and deal matching use — one box per account.
      </p>
    </div>
  );
}

function BuyerRecordLine({ buyerUser }: { buyerUser: string }) {
  const [rec, setRec] = useState<BuyerRecord | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let on = true;
    loadBuyerRecord(buyerUser).then((r) => { if (on) { setRec(r); setLoaded(true); } }).catch(() => { if (on) setLoaded(true); });
    return () => { on = false; };
  }, [buyerUser]);
  if (!loaded) return <><br /><span style={{ color: '#94a3b8' }}>Buyer record: loading…</span></>;
  if (!rec) return <><br /><span style={{ color: '#94a3b8' }}>Buyer record: not available.</span></>;
  return (
    <>
      <br />
      <span style={{ color: '#a5b4fc' }}>
        Earned tier: {buyerTier(rec).label} · Buyer record: {rec.accepted_deals === 0
          ? 'no platform deals yet — no closing history'
          : `${rec.bc_signed} B–C signed · ${rec.closed_deals} closed · ${rec.fell_through} fell through (of ${rec.accepted_deals} accepted)`}
        {' · '}Proof of funds: {rec.pof_status === 'self_reported'
          ? `self-reported${rec.pof_note ? ` — ${rec.pof_note}` : ''} (ask for the letter before you rely on it)`
          : 'not provided'}
      </span>
    </>
  );
}

function BuyerRecordCard({ userId }: { userId: string }) {
  const [rec, setRec] = useState<BuyerRecord | null>(null);
  const [has, setHas] = useState(false);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const refresh = () => {
    loadBuyerRecord(userId).then(setRec).catch(() => {});
    loadMyProofOfFunds(userId).then((p) => { setHas(p.status === 'self_reported'); setNote(p.note); }).catch(() => {});
  };
  useEffect(refresh, [userId]);
  return (
    <div style={{ background: '#0f172a', padding: 12, borderRadius: 10, marginBottom: 12 }}>
      <h4 style={{ marginTop: 0 }}>Your buyer record — earned here, shown to wholesalers at offer time</h4>
      <p style={{ fontSize: 13 }}>
        {rec == null
          ? 'Your record is not available yet.'
          : rec.accepted_deals === 0
            ? 'No platform deals yet. When a wholesaler accepts your offer, you sign the B–C, and the escrow closes, it counts here — automatically. Nothing is self-entered.'
            : `${rec.bc_signed} B–C signed · ${rec.closed_deals} closed · ${rec.fell_through} fell through, out of ${rec.accepted_deals} accepted offers.`}
      </p>
      <label style={{ fontSize: 13 }}>
        <input type="checkbox" checked={has} onChange={(e) => setHas(e.target.checked)} />{' '}
        I have proof of funds available
      </label>{' '}
      <input placeholder="Where — e.g. Chase letter dated Oct 2026" value={note} onChange={(e) => setNote(e.target.value)} style={{ minWidth: 260 }} />{' '}
      <button onClick={async () => { try { await setMyProofOfFunds(userId, has ? 'self_reported' : 'none', note); setMsg('Saved. Wholesalers see this as self-reported — expect them to ask for the letter.'); refresh(); } catch { setMsg('Save failed — try again.'); } }}>Save</button>
      {msg && <p style={{ fontSize: 12 }}>{msg}</p>}
      <p style={{ fontSize: 12, color: '#94a3b8' }}>Proof of funds is your own attestation — the platform does not verify bank documents. Your closing record, by contrast, is counted from signed deals and escrow outcomes.</p>
    </div>
  );
}

function SellerPortal({ userId }: { userId: string }) {
  const [deals, setDeals] = useState<LinkedDeal[] | null>(null);
  const [claimId, setClaimId] = useState('');
  const [signName, setSignName] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const refresh = () => { loadSellerDeals(userId).then(setDeals).catch(() => setDeals([])); };
  useEffect(refresh, [userId]);
  return (
    <div>
      <h3>Property Owner Portal</h3>
      <p style={{ fontSize: 13 }}>
        Link a contract your wholesaler sent you: paste the deal ID they gave you.{' '}
        {/* Slice 145 — 320px overflow: the claim input shrinks
            full-width instead of holding a fixed 280px. No render
            check was run — defensive style fix only. */}
        <input placeholder="Deal ID" value={claimId} onChange={(e) => setClaimId(e.target.value)} style={{ width: '100%', maxWidth: 280, boxSizing: 'border-box' }} />{' '}
        <button onClick={async () => {
          try { await claimDeal(claimId, userId); setMsg('Deal linked to your account.'); setClaimId(''); refresh(); }
          catch (e) { setMsg(e instanceof Error ? e.message : 'Could not link that deal.'); }
        }}>Link deal</button>
      </p>
      {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
      {deals === null ? (
        <p style={{ fontSize: 13 }}>Loading your deals…</p>
      ) : deals.length === 0 ? (
        <p style={{ fontSize: 13 }}>No deals are linked to your account yet. Link one above with its deal ID.</p>
      ) : (
        <ul style={{ fontSize: 13 }}>
          {deals.map((d) => {
            const docs = d.documents || {};
            const signed = docs.ab_status === 'Signed';
            return (
              <li key={d.id} style={{ marginBottom: 10 }}>
                <strong>{docs.property_address || 'Property'}</strong> — purchase price {d.contract_price != null ? money(Number(d.contract_price)) : '—'}
                <br />A–B purchase agreement: {signed ? 'Signed' : 'awaiting your signature'}
                {!signed && (
                  <>
                    <br />
                    <input placeholder="Type your full name to sign" value={signName[d.id] || ''} onChange={(e) => setSignName({ ...signName, [d.id]: e.target.value })} />{' '}
                    <button onClick={async () => {
                      const name = (signName[d.id] || '').trim();
                      if (name.length < 3) { setMsg('Type your full name to sign.'); return; }
                      try { await signDealDocument(d.id, docs, 'ab', name, 'seller'); setMsg('A–B agreement signed — timestamp recorded in the deal audit trail.'); refresh(); }
                      catch (e) { setMsg(e instanceof Error ? e.message : 'Signing failed'); }
                    }}>Sign A–B agreement</button>
                  </>
                )}
                {docs.signatures && docs.signatures.length > 0 && (
                  <><br />Signatures on file: {docs.signatures.map((s) => `${s.party} (${s.name}) — ${s.document}, ${new Date(s.signed_at).toLocaleString()}`).join(' · ')}</>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p style={{ fontSize: 12, color: '#94a3b8' }}>
        You see your purchase price only — the wholesaler's assignment fee is not part of your agreement.
        Signatures are typed-name with a recorded timestamp. Contract wording is pending attorney review — not for live transactions yet.
      </p>
    </div>
  );
}

// Slice 171 — the claimed company's own listing editor (TIT-3).
// The fields are exactly the ones public.title_companies holds
// for a listing — the table has no contact-name or email
// column, so the form invents neither. Saves go through
// update_my_title_company(), which fences on portal_user =
// auth.uid() and can never write listing_status: editing can
// never approve, unlist, or re-list the company.
function ClaimedListingEditor({ company, onSaved }: { company: TitleCompanyAdminRow; onSaved: () => void }) {
  const [name, setName] = useState(company.name || '');
  const [phone, setPhone] = useState(company.phone || '');
  const [website, setWebsite] = useState(company.website || '');
  const [statesText, setStatesText] = useState((company.states || []).join(', '));
  const [assignmentFriendly, setAssignmentFriendly] = useState(!!company.assignment_friendly);
  const [doubleCloseFriendly, setDoubleCloseFriendly] = useState(!!company.double_close_friendly);
  const [notes, setNotes] = useState(company.notes || '');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const statusLine =
    company.listing_status === 'approved'
      ? 'Status: Listed in the title directory.'
      : company.listing_status === 'rejected'
        ? 'Status: Not approved — this listing is not in the directory. You can still update your details; editing does not change the status.'
        : 'Status: Waiting for review — this listing is not in the directory yet. You can still update your details; editing does not change the status.';

  const save = async () => {
    setNote('');
    const states = Array.from(
      new Set(
        statesText
          .split(/[\s,]+/)
          .map((s) => s.trim().toUpperCase())
          .filter((s) => s.length > 0),
      ),
    );
    for (const s of states) {
      if (!/^[A-Z]{2}$/.test(s)) {
        setNote(`"${s}" is not a state code — enter states as 2-letter codes, separated by commas.`);
        return;
      }
    }
    const site = website.trim();
    if (site && !/^https?:\/\//i.test(site)) {
      setNote('Website must start with http:// or https://.');
      return;
    }
    setBusy(true);
    try {
      await updateMyTitleCompany({
        id: company.id,
        name,
        phone,
        website: site || null,
        states,
        assignmentFriendly,
        doubleCloseFriendly,
        notes: notes.trim() || null,
      });
      setNote(
        company.listing_status === 'approved'
          ? 'Saved — your directory listing now shows these details.'
          : 'Saved. Your status is unchanged — editing your details does not change whether the listing is approved.',
      );
      onSaved();
    } catch (e) {
      const raw = e instanceof Error ? e.message : 'The listing could not be saved.';
      setNote(
        /could not find the function|PGRST202/i.test(raw)
          ? 'Listing edits are not set up on this deployment yet — try again later.'
          : raw,
      );
    } finally {
      setBusy(false);
    }
  };

  const fieldStyle: React.CSSProperties = { width: '100%', maxWidth: 360, boxSizing: 'border-box', display: 'block', marginTop: 2 };
  return (
    <div style={{ border: '1px solid #cbd5e1', borderRadius: 8, padding: '10px 12px', margin: '10px 0' }}>
      <p style={{ margin: '0 0 4px' }}><strong>Your listing — {company.name}</strong></p>
      <p style={{ margin: '0 0 8px', color: '#475569' }}>{statusLine}</p>
      <label style={{ display: 'block', marginBottom: 6 }}>
        Company name
        <input value={name} onChange={(e) => setName(e.target.value)} style={fieldStyle} />
      </label>
      <label style={{ display: 'block', marginBottom: 6 }}>
        Contact phone
        <input value={phone} onChange={(e) => setPhone(e.target.value)} style={fieldStyle} />
      </label>
      <label style={{ display: 'block', marginBottom: 6 }}>
        Website
        <input value={website} onChange={(e) => setWebsite(e.target.value)} style={fieldStyle} />
      </label>
      <label style={{ display: 'block', marginBottom: 6 }}>
        States you serve (2-letter codes, separated by commas)
        <input value={statesText} onChange={(e) => setStatesText(e.target.value)} style={fieldStyle} />
      </label>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 }}>
        <input type="checkbox" checked={assignmentFriendly} onChange={(e) => setAssignmentFriendly(e.target.checked)} />
        We handle assignment contracts
      </label>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}>
        <input type="checkbox" checked={doubleCloseFriendly} onChange={(e) => setDoubleCloseFriendly(e.target.checked)} />
        We handle double closings
      </label>
      <label style={{ display: 'block', marginBottom: 8 }}>
        Notes (shown in the directory with your listing while it is approved)
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} style={fieldStyle} />
      </label>
      <button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save listing details'}</button>
      {note && <p style={{ margin: '8px 0 0' }}>{note}</p>}
    </div>
  );
}

function TitlePortal({ userId }: { userId: string }) {
  const [link, setLink] = useState<TitleLink | null>(null);
  const [myCompanies, setMyCompanies] = useState<TitleCompanyAdminRow[]>([]);
  const [claimId, setClaimId] = useState('');
  const [msg, setMsg] = useState('');
  const [milestones, setMilestones] = useState<Record<string, { milestone_name: string; logged_at: string }[]>>({});
  // Slice 177 — milestone write-back state: an optional note
  // (starts EMPTY, shared across this portal's files) and the
  // file currently being written to.
  const [msNote, setMsNote] = useState('');
  const [msBusy, setMsBusy] = useState('');
  const refresh = () => {
    loadTitleLink(userId).then(setLink).catch(() => setLink({ companies: [], files: [] }));
    loadMyTitleCompanies(userId).then(setMyCompanies).catch(() => setMyCompanies([]));
  };
  useEffect(refresh, [userId]);

  // Slice 177 — record one milestone on a file assigned to the
  // caller's claimed company. The write runs through the
  // add_my_title_milestone RPC, which fences on the claim; the
  // row lands under the wholesaler's owner_id, so their closing
  // checklist reads it back with no further step. Milestones
  // are append-only — a step recorded here is never edited or
  // removed from this portal.
  const recordMilestone = async (fileId: string, name: string) => {
    setMsBusy(fileId);
    setMsg('');
    try {
      await addTitleMilestone(fileId, name, msNote);
      const ms = await loadFileMilestones(fileId).catch(() => null);
      if (ms) setMilestones((prev) => ({ ...prev, [fileId]: ms }));
      setMsNote('');
      setMsg(`Milestone recorded: ${name}. The wholesaler sees it on this file's closing checklist, marked as recorded by your company.`);
    } catch (e) {
      const raw = e instanceof Error ? e.message : 'The milestone could not be recorded.';
      setMsg(
        /could not find the function|PGRST202/i.test(raw)
          ? 'Milestone recording is not set up on this deployment yet — it arrives with a database update (migration 20261216240000). Nothing was recorded.'
          : raw,
      );
    } finally {
      setMsBusy('');
    }
  };
  return (
    <div>
      <h3>Title Company Portal</h3>
      <p style={{ fontSize: 13 }}>
        Link your company listing: paste the company ID from the{' '}
        <a href="/title-companies" style={{ color: '#7dd3fc' }}>Title Company Directory</a> — that page is
        also where a company is submitted for listing.{' '}
        <input placeholder="Title company ID" value={claimId} onChange={(e) => setClaimId(e.target.value)} style={{ width: '100%', maxWidth: 280, boxSizing: 'border-box' }} />{' '}
        <button onClick={async () => {
          try { await claimTitleCompany(claimId, userId); setMsg('Company linked to your account.'); setClaimId(''); refresh(); }
          catch (e) { setMsg(e instanceof Error ? e.message : 'Could not link that company.'); }
        }}>Link company</button>
      </p>
      {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
      {link === null ? (
        <p style={{ fontSize: 13 }}>Loading your files…</p>
      ) : link.companies.length === 0 ? (
        <p style={{ fontSize: 13 }}>Your account is not linked to a title company listing yet. Link one above with its company ID.</p>
      ) : (
        <div style={{ fontSize: 13 }}>
          <p>Linked company: {link.companies.map((c) => c.name).join(', ')}</p>
          {myCompanies.map((c) => (
            <ClaimedListingEditor key={c.id} company={c} onSaved={refresh} />
          ))}
          {link.files.length === 0 ? (
            <p>No escrow files assigned yet.</p>
          ) : (
            <ul>
              {link.files.map((f) => (
                <li key={f.id} style={{ marginBottom: 8 }}>
                  File {f.id.slice(0, 8)} — {f.file_status} · EMD {f.emd_status}
                  {f.emd_amount_required != null ? ` · EMD required ${money(Number(f.emd_amount_required))}` : ''}
                  {f.target_closing_date ? ` · target closing ${f.target_closing_date}` : ''}
                  {' '}<button onClick={async () => {
                    try { const ms = await loadFileMilestones(f.id); setMilestones({ ...milestones, [f.id]: ms }); }
                    catch { setMsg('Could not load milestones for that file.'); }
                  }}>View milestones</button>
                  {milestones[f.id] && (
                    <>
                      <ul>
                        {milestones[f.id].length === 0 ? <li>No milestones logged yet.</li> :
                          milestones[f.id].map((m, i) => <li key={i}>{m.milestone_name} — {new Date(m.logged_at).toLocaleString()}</li>)}
                      </ul>
                      {/* Slice 177 — the write-back: steps this
                          company can still record on this file.
                          Only the names the wholesaler's closing
                          checklist reads are offered, and only
                          the ones not already recorded. */}
                      {(() => {
                        const recorded = new Set(milestones[f.id].map((m) => m.milestone_name));
                        const remaining = TITLE_MILESTONE_NAMES.filter((n) => !recorded.has(n));
                        if (remaining.length === 0) {
                          return <p style={{ margin: '4px 0 0' }}>Every closing step is recorded on this file.</p>;
                        }
                        return (
                          <div style={{ marginTop: 4 }}>
                            <span>Record a step on this file: </span>
                            <input
                              placeholder="Optional note (e.g. commitment issued)"
                              value={msNote}
                              onChange={(e) => setMsNote(e.target.value)}
                              style={{ width: '100%', maxWidth: 300, boxSizing: 'border-box', margin: '4px 0' }}
                            />
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {remaining.map((n) => (
                                <button
                                  key={n}
                                  disabled={msBusy === f.id}
                                  onClick={() => void recordMilestone(f.id, n)}
                                >
                                  {msBusy === f.id ? 'Recording…' : `Record: ${n}`}
                                </button>
                              ))}
                            </div>
                            <p style={{ margin: '4px 0 0', color: '#94a3b8' }}>
                              Recording is permanent and is marked with your company&apos;s name — the
                              wholesaler sees the step, the time, and that your company recorded it.
                            </p>
                          </div>
                        );
                      })()}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// Public deals page (Slice 10) — visible signed-out. Reads only listings a
// wholesaler deliberately marked public + active (schema v3.2 anon policy);
// signed-in users see the same feed through the v3 policy.
export function PublicDealsSection() {
  const [feed, setFeed] = useState<FeedListing[] | null>(null);
  const [sharedId, setSharedId] = useState<string | null>(null);
  const [copied, setCopied] = useState('');
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    if (typeof window !== 'undefined') {
      setSharedId(new URLSearchParams(window.location.search).get('deal'));
    }
    loadFeed().then(setFeed).catch(() => setFeed([]));
    if (supabase) {
      supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session)).catch(() => setSignedIn(false));
    } else {
      setSignedIn(false);
    }
  }, []);
  const ordered = feed ? [...feed].sort((a, b) => (a.id === sharedId ? -1 : b.id === sharedId ? 1 : 0)) : null;
  const shared = ordered && sharedId ? ordered.find((l) => l.id === sharedId) || null : null;
  const joinAsBuyer = () => {
    try { localStorage.setItem('ws_pending_role', 'buyer'); } catch { /* ignore */ }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  return (
    <section style={{ background: '#1e293b', padding: 16, borderRadius: 12, marginTop: 16 }}>
      <h2>Public Deals</h2>
      <p style={{ fontSize: 13 }}>
        <strong>Disclosure:</strong> listings here are assignments of equitable interest — a buyer is
        purchasing the wholesaler's contract rights, not the property itself. Verify all figures
        with the wholesaler and the title company before sending any funds.
      </p>
      {shared && (
        <div style={{ background: '#0f172a', border: '1px solid #34d399', padding: 14, borderRadius: 10, marginBottom: 12 }}>
          <strong style={{ fontSize: 15 }}>👀 You&rsquo;re looking at a shared deal</strong>
          <p style={{ fontSize: 14, margin: '6px 0' }}>
            <strong>{shared.deals?.documents?.property_address || 'Address in deal file'}</strong>
            {shared.deals?.documents?.city ? ` — ${shared.deals.documents.city}, ${shared.deals.documents.state || ''}` : ''}
            {' · '}total cost to the buyer {money(Number(shared.total_marketplace_cost))}
            {shared.deals?.status ? ` · status: ${shared.deals.status}` : ''}
          </p>
          <p style={{ fontSize: 12.5, color: '#94a3b8', margin: '4px 0' }}>
            Total cost is the buyer&rsquo;s all-in figure for the contract rights. The disclosure above applies:
            verify every figure with the wholesaler and the title company before sending any funds.
          </p>
          {signedIn === false && (
            <>
              <p style={{ fontSize: 13.5, margin: '8px 0 4px' }}>
                <strong>Buying?</strong> A free buyer account lets you make offers, save your buy boxes, and get
                matched to deals like this one.{' '}
                <button onClick={joinAsBuyer}>I&rsquo;m a buyer — create my free account</button>
              </p>
              <p style={{ fontSize: 13.5, margin: '4px 0 0' }}>
                <strong>Selling a house of your own?</strong> Use your wholesaler&rsquo;s seller link — or talk to
                the platform&rsquo;s operator, The Feet Washers, Inc., at 772-971-6129. No fee to talk.
              </p>
            </>
          )}
        </div>
      )}
      {ordered === null ? (
        <p style={{ fontSize: 13 }}>Loading public deals…</p>
      ) : ordered.length === 0 ? (
        <p style={{ fontSize: 13 }}>No public listings right now. Sign in to see the full buyer feed.</p>
      ) : (
        <ul style={{ fontSize: 13 }}>
          {ordered.map((l) => (
            <li key={l.id} style={{ marginBottom: 8 }}>
              {l.id === sharedId ? <strong>Shared deal: </strong> : null}
              <strong>{l.deals?.documents?.property_address || 'Address in deal file'}</strong> — total cost {money(Number(l.total_marketplace_cost))}
              {l.deals?.assignment_fee != null ? ` · assignment fee ${money(Number(l.deals.assignment_fee))}` : ''}
              {' '}<button onClick={async () => {
                const url = `${window.location.origin}/?deal=${l.id}`;
                try { await navigator.clipboard.writeText(url); setCopied(l.id); } catch { setCopied(''); }
              }}>Copy share link</button>
              {' '}<button onClick={async () => {
                const url = `${window.location.origin}/?deal=${l.id}`;
                const text = `🏠 ${l.deals?.documents?.property_address || 'Property'}${l.deals?.documents?.city ? `, ${l.deals.documents.city}, ${l.deals.documents.state || ''}` : ''} — total cost ${money(Number(l.total_marketplace_cost))}. Assignment of equitable interest (contract rights, not the property itself) via WholesalingOS: ${url}`;
                try { await navigator.clipboard.writeText(text); setCopied(l.id + '-text'); } catch { setCopied(''); }
              }}>Copy share text</button>
              {copied === l.id ? ' Link copied.' : copied === l.id + '-text' ? ' Share text copied.' : ''}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
