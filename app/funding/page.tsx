// Slice 164 — Business Funding Front Door (/funding).
//
// A public, signed-out-readable page that explains the EXISTING
// Capital & Lending module (Slices 118–120) in beginner words and
// routes applicants into the module's ONE create path:
// components/RequestFundingModal.tsx, which submits through
// submitFundingRequest in lib/funding.ts. No second create path,
// no new table, no new schema: funding_requests.deal_id is
// nullable and deliberately not a foreign key, and the RLS policy
// "requester manages own funding requests" is requester-scoped
// (requester_id = auth.uid()) with no role gate — so an applicant
// with a free Buyer account files the same packet a wholesaler
// files from the Escrow desk, with the same two attestations.
//
// Applicant path (Step 0): a brand-new business owner joins free
// as a Buyer — /join?role=buyer stashes 'ws_pending_role' =
// 'buyer', the same stash app/join/page.tsx and AuthPanel already
// use — then returns here signed in and the Apply buttons open
// the modal. Every money field in the modal starts EMPTY: this
// page passes a prefill with a financing type ONLY.
//
// Honesty rules on this page: no lender is named (matched lenders
// are never shown to a requester — the module shows a count only,
// inside the portal, and this page shows no count at all), no
// commission percentage, no rate, and no speed or outcome promise
// is stated. The referral fee is described the way the module
// works: paid by the lender at closing when a loan closes, and
// shown on the borrower's settlement statement.

'use client';

import { useEffect, useState } from 'react';
import { supabase, supabaseConfigured } from '../../lib/supabase';
import { AdSenseScript } from '../../components/AdSense';
import { FUNDING_TYPES, type FundingType } from '../../lib/funding';
import RequestFundingModal from '../../components/RequestFundingModal';

// One plain line per program. The program NAMES are the module's
// own labels from FUNDING_TYPES in lib/funding.ts, verbatim.
const PROGRAM_LINES: Record<FundingType, string> = {
  transactional: 'Short-term funding for a double closing, where you buy a property and resell it in the same closing window.',
  fix_and_flip: 'A loan for buying and renovating an investment property you plan to resell.',
  dscr: 'A loan for a rental property, sized from the rent the property brings in.',
  bridge: 'Short-term funding that carries you between buying a property and your next step.',
};

const STEPS: { title: string; body: string }[] = [
  {
    title: '1. Apply',
    body: 'Create a free account, then fill in the funding request form on this page. You describe your company and your property in your own numbers — every money field starts blank, and nothing is filled in for you.',
  },
  {
    title: '2. Your packet is built',
    body: 'Your request becomes a packet made only from what you typed: your borrowing entity, the property, and the numbers you entered. Nothing else about you is in it.',
  },
  {
    title: '3. Matched lenders can open it',
    body: 'Lenders the operator has marked verified in this platform who cover your state and your program can open your packet in their lender dashboard. Transactional requests go direct to The Feet Washers, Inc. instead.',
  },
  {
    title: '4. If a loan closes',
    body: 'If a loan closes, the platform\u2019s referral fee is paid by the lender at closing and shown on your settlement statement. There is no upfront fee, and you never pay a fee to apply.',
  },
];

export default function FundingPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [applyType, setApplyType] = useState<FundingType | null>(null);
  // Slice 170 (LEN-5): after a submission the modal hands its final
  // success message up, and this page keeps showing it as a
  // confirmation banner — the message itself names the tracking
  // surface ("Contracts & Closing" in the sidebar menu), so the
  // applicant leaves this page knowing where the request lives.
  const [submittedMsg, setSubmittedMsg] = useState('');

  useEffect(() => {
    if (!supabaseConfigured || !supabase) {
      setAuthChecked(true);
      return;
    }
    supabase.auth
      .getSession()
      .then(({ data }) => {
        setUserId(data.session?.user?.id ?? null);
        setAuthChecked(true);
      })
      .catch(() => setAuthChecked(true));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setUserId(session?.user?.id ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Signed-out Apply: the /join role-stash pattern the app already
  // uses. /join?role=buyer pre-selects the free Buyer card and
  // stashes 'ws_pending_role' = 'buyer' for AuthPanel; the stash
  // is also set here so the choice survives either way.
  function applySignedOut() {
    try {
      localStorage.setItem('ws_pending_role', 'buyer');
    } catch { /* no storage — the /join query still pre-selects */ }
    window.location.href = '/join?role=buyer';
  }

  function apply(type: FundingType) {
    if (userId) setApplyType(type);
    else applySignedOut();
  }

  const card = {
    background: '#16213a',
    border: '1px solid rgba(148,163,184,0.28)',
    borderRadius: 12,
    padding: '16px 18px',
  } as const;
  const applyBtn = {
    background: '#065f46',
    color: '#fff',
    border: 'none',
    borderRadius: 10,
    padding: '10px 14px',
    fontSize: 14,
    fontWeight: 700,
    cursor: 'pointer',
  } as const;

  return (
    <div style={{ maxWidth: 900, margin: '0 auto' }}>
      <p className="ws-buildtag">WholesalingOS — Apply for Funding</p>

      <section style={{ background: '#1e293b', padding: 22, borderRadius: 12, marginTop: 16 }}>
        <h1 style={{ marginTop: 0 }}>Apply for Funding</h1>
        <p style={{ fontSize: 14.5, lineHeight: 1.65 }}>
          This page is for <strong>business owners and investors</strong> who borrow through a
          company — an LLC or a corporation — for a <strong>non-owner-occupied investment
          property</strong>. If that is you, you can send a funding request through this platform
          and have it seen by lenders the operator has marked verified in this platform.
        </p>
        <p style={{ fontSize: 14.5, lineHeight: 1.65 }}>
          Applying is free. There is no upfront fee, and you never pay a fee to apply.
        </p>
        {authChecked && !userId && (
          <p style={{ fontSize: 13.5 }}>
            New here? An Apply button below takes you to create a free Buyer account first — a
            funding request is tied to your account, so only you, the operator, and a matched
            lender can ever see it. After your account is ready, come back to this page and tap
            Apply again and the form opens here.{' '}
            Already have an account? <a href="/#signin" style={{ color: '#7dd3fc' }}>Sign in</a>
          </p>
        )}
        {userId && (
          <p style={{ fontSize: 13.5, background: '#064e3b', border: '1px solid #059669', borderRadius: 8, padding: '8px 12px' }}>
            You are signed in — pick a program below and tap Apply, and the funding request form
            opens right here.
          </p>
        )}
      </section>

      <h2 style={{ marginTop: 26 }}>The programs</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 12 }}>
        {FUNDING_TYPES.map((t) => (
          <article key={t.value} style={card}>
            <h3 style={{ fontSize: 16.5, margin: '0 0 6px' }}>{t.label}</h3>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', lineHeight: 1.55, margin: '0 0 12px' }}>
              {PROGRAM_LINES[t.value]}
            </p>
            <button type="button" style={applyBtn} onClick={() => apply(t.value)}>
              Apply — {t.label}
            </button>
          </article>
        ))}
      </div>

      {applyType && userId && (
        <RequestFundingModal
          userId={userId}
          prefill={{ financingType: applyType }}
          onClose={() => setApplyType(null)}
          onSubmitted={(result) => setSubmittedMsg(result.message)}
        />
      )}

      {submittedMsg && (
        <p style={{ fontSize: 13.5, background: '#064e3b', border: '1px solid #059669', borderRadius: 8, padding: '10px 14px', marginTop: 16 }}>
          {submittedMsg}
        </p>
      )}

      <h2 style={{ marginTop: 26 }}>How it works</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 12 }}>
        {STEPS.map((s) => (
          <article key={s.title} style={card}>
            <h3 style={{ fontSize: 15.5, margin: '0 0 6px' }}>{s.title}</h3>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', lineHeight: 1.55, margin: 0 }}>{s.body}</p>
          </article>
        ))}
      </div>

      <section style={{ background: '#1e293b', padding: 22, borderRadius: 12, marginTop: 26 }}>
        <h2 style={{ marginTop: 0, fontSize: 18 }}>How contact works</h2>
        <p style={{ fontSize: 14, lineHeight: 1.65, color: '#cbd5e1' }}>
          Contact flows inside the portal after a match. Your information is shared only with
          your opt-in — sending the request is that opt-in, and the packet holds only what you
          typed into the form. Your information is never sold, and it is never shared with
          lenders whose lending box does not cover your state and program.
        </p>
        <h2 style={{ fontSize: 18 }}>The honest limits</h2>
        <p style={{ fontSize: 14, lineHeight: 1.65, color: '#cbd5e1', marginBottom: 0 }}>
          No funding outcome is promised by sending a request, and no lender has promised to
          fund any request. This platform is not a lender: for fix-and-flip, DSCR, and bridge
          requests it passes your packet to matched lenders, and the rates and terms on any
          loan come from the lender, in writing, in the lender&rsquo;s own documents. Read them
          with your own attorney before you sign anything.
        </p>
      </section>
      <AdSenseScript />
    </div>
  );
}
