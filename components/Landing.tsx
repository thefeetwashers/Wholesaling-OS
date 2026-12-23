'use client';

import { useState } from 'react';
import PublicCalculator from './PublicCalculator';
import VendorRegistrationModal from './VendorRegistrationModal';
import { AdSenseScript, PublicAdSlot } from './AdSense';

// Slice 60 — the public homepage below the hero: what the office
// does, organized the way a wholesaler's business actually runs;
// the real calculators; the six doors (roles); honest pricing;
// an FAQ that answers the questions wholesalers actually ask —
// including the ones other platforms dodge; the lessons
// experienced wholesalers say every beginner forgets; and a
// teaching footer. Every claim here is a feature that exists in
// the signed-in product today, stated the way it behaves there.

const panel = { background: '#16213a', border: '1px solid rgba(148,163,184,0.28)', borderRadius: 14, padding: '16px 18px' } as const;
const h2 = { fontSize: 22, margin: '28px 0 6px' } as const;
const sub = { fontSize: 14, color: '#94a3b8', margin: '0 0 14px', maxWidth: 760 } as const;

const CATEGORIES: { icon: string; title: string; body: string }[] = [
  { icon: '🔎', title: 'Find sellers', body: 'Step-by-step Pull-the-List playbooks for lis pendens, tax deeds & lands available, probate, code violations and vacant/absentee owners — plus a county desk with the official clerk and appraiser doors for all 67 Florida counties and state directories nationwide (code enforcement is usually city-level, so the desk shows it only where a city link exists and marks it not covered otherwise), a Deal Radar of 26 verified government sale sources, and a live government-auction feed. Your own seller page and voice intake bring sellers to you.' },
  { icon: '📞', title: 'Your call-center desk', body: 'A call queue ranked by your own distress tags and follow-up dates, 17 call, letter, and video scripts with the merge fields filled from the lead in front of you, click-to-send calling, texting and email — in-app sends (batch texts, deal texts, dispatcher broadcasts) are consent-checked, do-not-contact-checked, and logged, and tap-to-open channels run a blocklist check first; email blasts are composed in your own mail app from a pre-filtered list (opted-out addresses removed) — the app cannot enforce once the message is in the mail client — and in-app sending lights up the moment you connect your own Twilio and email keys.' },
  { icon: '🧮', title: 'Run the numbers', body: 'The 70% rule / MAO analyzer, the assignment-fee guide, a rental & DSCR analyzer for landlord buyers, an equity flag from the county assessed value and liens, and a net sheet on every deal. The same calculators sit below, free, before you ever sign up.' },
  { icon: '📝', title: 'Contracts & closing', body: 'A contract engine with signature-status tracking (Draft / Sent / Signed — sign by typed name inside your portal, with a timestamped record; the platform does not verify signatures), an escrow tracker with EMD and closing countdowns, a closing checklist derived from your real file, and a one-click title packet. Every clause carries an attorney-review flag — contracts are tools, not legal advice.' },
  { icon: '💵', title: 'Buyers who actually close', body: 'Cash buyers register free, publish their buy boxes, and get matched to your deals by area and criteria. Their platform tier comes from the closing record the platform holds for them — buyers do not set their own tier. Sellers see their price only; your assignment fee is never shown to them.' },
  { icon: '🏛️', title: 'Title companies & your money', body: 'A title and vendor directory you build from the companies you actually close with, disbursement tracking, an authorization letter that never stores bank numbers, and a dashboard that briefs you every morning from your real pipeline — revenue, contracts, deadlines, follow-ups due.' },
];

const FORGOTTEN: { title: string; body: string }[] = [
  { title: 'Follow-up is the business', body: 'Most contracts are signed on the fifth to twelfth conversation, not the first. Wholesalers who "have no deals" usually have un-worked follow-ups. The call queue and overdue-follow-up radar exist so no seller you already paid to find ever goes cold in a drawer.' },
  { title: 'Buyers first, deals second', body: 'A contract with no buyer is a liability with a deadline. Enter your buyers and their buy boxes BEFORE you chase sellers — the platform matches from criteria, and a deal nobody wants teaches an expensive lesson.' },
  { title: 'EMD dates are real money', body: 'Miss an earnest-money deadline and the deposit is gone, however good the deal was. Every escrow file here counts its EMD and closing dates down in front of you.' },
  { title: 'Order title early', body: 'Liens, judgments, open permits and ownership surprises surface at the title search — in week one, or at the closing table. Early title turns a killed deal into a cheap lesson instead of a blown closing.' },
  { title: 'You market your interest, never the house', body: 'You do not own the property; you hold equitable interest under a contract. Every public listing here says exactly that. Advertising a house as if it were yours is how wholesalers meet regulators.' },
  { title: 'Have the double-close answer ready', body: 'Some sellers, lenders and HOAs restrict assignments. Knowing your double-close path — and what it costs — before you sign keeps one clause from killing a funded deal.' },
  { title: 'Consent is not paperwork, it is the business', body: 'Call and text only people who asked to hear from you or whose contact you lawfully hold, honor every opt-out the second it lands, and keep the log. In-app sends (batch texts, deal texts, dispatcher broadcasts) are consent-checked, do-not-contact-checked, and logged; email blasts are composed in your own mail app from a pre-filtered list (opted-out addresses removed) — the app cannot enforce once the message is in the mail client. Fines start where shortcuts do.' },
  { title: 'Set the tax money aside the day you are paid', body: 'Assignment income is ordinary income. The deal net sheet shows what you kept; moving the tax share out of your spending account the same week is the habit that separates businesses from hobbies.' },
];

export const FAQS: { q: string; a: string }[] = [
  { q: 'What does it cost?', a: 'One subscription: 90 days free, then $150/month per wholesaler. There is no per-deal cut, no percentage of your assignment fees, and no second platform fee hiding anywhere. Your assignment fees are your money.' },
  { q: 'Who can see my leads and my buyer list?', a: 'You and the platform owner. Your workspace is sealed from every other wholesaler by database row-level security — no other account can open your leads, your buyers, or your deals. The platform owner can open them for support and oversight, and never shares, sells, or contacts your leads, buyers, or sellers. Your data exports with you any time.' },
  { q: 'Does the platform find leads for me automatically?', a: 'It hands you the doors and the routines, not a scraped database: official county playbooks, a government-auction radar and live feed, and a seller page that brings motivated sellers to you. Lists you build or lawfully buy import in one drop. Anyone promising you free nationwide probate lists "while you sleep" is selling you a terms-of-service violation with your name on the account.' },
  { q: 'Will it call or text sellers for me?', a: 'No — and that is deliberate. Federal law treats AI and bulk outreach to people who never consented as illegal telemarketing, with fines per message. The platform is your call desk: your queue, your scripts, one tap to send from your own accounts. In-app sends are consent-checked, do-not-contact-checked, and logged; email blasts are composed in your own mail app from a pre-filtered list (opted-out addresses removed) — the app cannot enforce once the message is in the mail client.' },
  { q: 'Which states and counties does it cover?', a: 'All 50 states and U.S. territories — you can run a wholesaling business anywhere in the U.S. from this office. Florida is the deepest today (all 67 counties with verified clerk and appraiser doors; code enforcement is usually city-level and is marked not covered where no city page is in the set); every other state is reachable through its official state directory and the nationwide NETR county portal, and counties deepen as wholesalers work them.' },
  { q: 'I am a cash buyer / seller / title company / lender. What do I get?', a: 'Your own free portal. Buyers publish buy boxes and see matching deals; sellers see their deal and their price — never the wholesaler\'s fee; title companies track their files; lenders publish their lending criteria and review only the commercial deal packets wholesalers chose to share with them. Register under your role below and you land in your dashboard, not the wholesaler\'s.' },
  { q: 'Can my team work in my account?', a: 'Today an account is one wholesaler\'s office. Team seats are the next big build on our public roadmap — see /roadmap — until then, JV partners split deals with you through the JV tools and keep their own offices.' },
  { q: 'Is my data sold or shared?', a: 'Never. Your leads, buyers, and deals are yours, exportable by you at any time (CSV), and never sold, shared, or used to train anything.' },
];

// Slice 187 — the honest FAQ. The founder pasted a competitor's
// FAQ (Tranchi's); its questions are the ones every beginner
// actually asks, and its answers were the kind of copy this
// platform does not run — an appraisal-accuracy percentage, an
// earnings story about a teenager, market-size statistics with
// no source held here, and press claims about themselves. None
// of that is repeated. These five are OUR answers to the same
// real questions, written from the platform's own behavior and
// provable from it: no competitor named or priced, no earnings
// story, no statistic without a source we hold. The block
// renders directly under the Slice 185 Three Powers section;
// the fuller FAQ below ("Questions, answered straight") still
// stands, and the cost answer here is written around what this
// block's neighbors do not say — the free roles and the
// bring-your-own-keys model — rather than repeating it.
const HONEST_FAQS: { q: string; a: string }[] = [
  { q: 'Do I need money or experience to start?', a: 'Experience, no — the free School and the First Deal Path teach the steps in order. Money: wholesaling means you hold a property under contract and assign that contract to a buyer — you never buy the property, so there is no purchase price to fund. But it is not free, whatever anyone else\u2019s ads promise: earnest money on a contract, title work at closing, and the cost of reaching sellers are real costs that vary by deal. The contract kit in this office keeps those costs as honest blanks for you to fill in per deal — it never prefills them, and it never pretends they are zero.' },
  { q: 'Where does the deal data come from — is it accurate?', a: 'From two places, and the difference matters. The numbers on a deal are yours: every analyzer here starts empty and computes only from numbers you type, so its math is exactly as accurate as what you entered — check it the way you would check your own spreadsheet. The leads point at the official record: each distress lane names the county clerk, court, or city source it came from, so you verify a lead at the record itself. We do not sell appraisals, value estimates, or seller scores dressed up as fact — if a number cannot be traced to a record or to your own typing, it is not shown.' },
  { q: 'Will I compete with other members for the same sellers?', a: 'Not inside this platform. Your leads are your own workspace — sealed from every other wholesaler by row-level security — and nobody else works your list here, sees it, or is sold it. The deals on the public board are there because the wholesaler holding them chose to publish them; publishing is the publisher\u2019s decision, never the platform\u2019s. What you build in your office stays your office.' },
  { q: 'Is there coaching or a strategy call?', a: 'No — and that is a design decision, not a missing feature. There are no coaches on staff, no strategy calls, and no one whose job is to upsell you on a call. The teaching lives where you can re-read it free: the School, the First Deal Path, and the desks themselves, which explain each step where the step happens. The price of the platform is printed on this page; nobody needs a call to find it out.' },
  { q: 'What does it cost?', a: 'One subscription: 90 days free, then $150/month for wholesalers — and that is the whole price list. Buyers, sellers, title companies, referrers, and lenders are free. Outside services run on a bring-your-own-keys model: you connect your own accounts for texting, email, skip tracing, and listings data, so there are no per-record platform credits and no markup meter running while you work. If a feature ever costs extra, it will say so here first.' },
];

const ROLES: { key: string; icon: string; title: string; body: string; cta: string }[] = [
  { key: 'wholesaler', icon: '🏘️', title: 'Wholesaler', body: 'The full office: leads, call desk, analyzers, contracts, buyers, title, money. 90 days free, then $150/mo.', cta: 'Start my 90 days free' },
  { key: 'buyer', icon: '💵', title: 'Cash Buyer', body: 'Free forever. Publish your buy box, see deals that match it, build a closing record that speaks for itself.', cta: 'Register as a buyer — free' },
  { key: 'seller', icon: '🏡', title: 'Property owner', body: 'Free. Follow your deal, see your price, sign in your own portal when your wholesaler sends you a deal.', cta: 'Register as a property owner — free' },
  { key: 'title', icon: '🏛️', title: 'Title Company', body: 'Free. Receive files, track milestones, and be findable by the wholesalers closing with you.', cta: 'Register as title — free' },
  { key: 'referrer', icon: '🤝', title: 'Referrer', body: 'Free. Spot a vacant or distressed property? Snap a photo from your phone, track it live, and earn $1,000 at the title company closing table.', cta: 'Register as a referrer — free' },
  { key: 'lender', icon: '🏦', title: 'Capital & Lending Partner', body: 'Free. Publish your lending criteria, review opt-in commercial deal packets, and fund verified real estate investors and double closings.', cta: 'Register as a lender — free' },
];

// Slice 183 — the public creative finance section's copy.
// Every structure definition and risk below is shortened from
// the desk's own strategy metadata (lib/creative-finance.ts,
// Slice 179) with the risks kept in full; the seven path steps
// carry the Creative Deal Path's own names (lib/creative-deal-
// path.ts, Slice 181). No example dollars, no fee figures, no
// return claims — the worked example stays inside the office.
const CREATIVE_STRUCTURES: { name: string; def: string; risk: string }[] = [
  { name: 'Subject-To ("Sub-To")', def: 'You take title to the property while the seller\u2019s existing mortgage stays in place, and you make the payments on it. The loan is not formally assumed — you take the property subject to the debt already there.', risk: 'The due-on-sale reality: transferring title without the lender\u2019s consent gives the lender the contractual right to call the whole loan due — and payments staying current does not remove that right. Both parties sign an acknowledgment that names it.' },
  { name: 'Seller Financing', def: 'The seller acts as the bank, carrying a promissory note secured by a mortgage for the price minus your down payment. You pay the seller monthly, like a loan — because it is one.', risk: 'The balloon: seller-carry notes commonly come due in full after a short term, so the buyer must refinance or sell before it lands. If the money is not there at maturity, the deal unwinds at the worst moment.' },
  { name: 'Hybrid Deal', def: 'A subject-to takeover of the existing first mortgage, plus a seller-financed second note that pays out the seller\u2019s remaining equity over time. The low existing rate is preserved, and the equity is not left on the table.', risk: 'Two payment streams to manage every month — and if you later refinance, the second lien sits behind the first, and a new lender will have opinions about that.' },
  { name: 'Wraparound Mortgage', def: 'The seller writes a new, larger mortgage that wraps around the loan already on the property. The buyer pays the wrap; the seller keeps paying the underlying loan out of it.', risk: 'The most compliance-heavy structure here: a wrap runs through licensed third-party loan servicing, and a wrap buyer who will live in the home must be underwritten by a licensed Mortgage Loan Originator under the federal Dodd-Frank and SAFE Act rules.' },
  { name: 'Lease Option / Novation', def: 'A lease option controls the property under a lease with the exclusive right to buy it later, at a price agreed today. Novation is its partner strategy — you work with the seller to renovate and sell retail, replacing the original contract with the retail buyer\u2019s. On the desk, novation is taught as education: its result depends on a retail sale that has not happened yet.', risk: 'Time cuts both ways: the market can drop before the option is exercised, and a retail buyer\u2019s financing can stall a novation past the dates everyone planned around.' },
];

const CREATIVE_PATH_PUBLIC: { title: string; line: string }[] = [
  { title: 'Set up your foundation first', line: 'Your entity, a vetted investor-friendly closing agent, a licensed loan servicer, and the four-document packet — assembled before the first offer, not during it.' },
  { title: 'Find sellers in the four creative lanes', line: 'Pre-foreclosure, tired landlords, low-equity recent buyers, and expired listings — each lane found its own way, with the honest limits stated on the path itself.' },
  { title: 'Run discovery and match the structure', line: 'The seller\u2019s timeline, the property\u2019s condition, and the loan facts — balance, rate, payment, arrears — decide which structure fits. The situation picks the structure, not your preference.' },
  { title: 'Underwrite before you offer', line: 'Combined payments, taxes, insurance, and Florida closing taxes, run on the desk before any offer is made. A creative deal that does not cash-flow is not a deal.' },
  { title: 'Present two options, sign, and open title the same day', line: 'The seller sees a cash offer and a creative offer side by side, signs the one that fits — including the written assignment disclosure — and title opens the same day.' },
  { title: 'Diligence, insurance, and choosing the exit', line: 'The mortgage statement verified against the lender\u2019s own records, the landlord policy bound correctly, and the exit chosen: assignment, double close, or hold and wrap.' },
  { title: 'Close, record, and hand off to servicing', line: 'The settlement statement checked line by line, the deed recorded, and the loan handed to the servicer so payments start on schedule — and the seller gets a receipt for every one.' },
];

const CREATIVE_DIFFERENT: { title: string; body: string }[] = [
  { title: 'The analyzer starts empty', body: 'Every field on the Creative Finance Desk opens blank and runs only on numbers you type. There is no prefilled example deal and no platform estimate dressed up as your deal; leave a number out and the desk shows nothing rather than a guess.' },
  { title: 'Paper for your attorney, not from us', body: 'The contract material is checklists and blank templates written for work with your own real estate attorney. The platform does not draft your subject-to addendum, your promissory note, or your mortgage — those are an attorney\u2019s documents, and the desk says so on every page of them.' },
  { title: 'State rules only where verified', body: 'The desk shows a state\u2019s creative-finance rules only after they have been verified against that state\u2019s law. Today that is Florida. Every other state is marked not yet verified instead of guessed — the desk would rather show you a gap than a wrong rule.' },
  { title: 'The School teaches the whole deal', body: 'The free School carries the creative finance lessons — the strategies, how they match to properties, the Florida guardrails, and the exits — plus the map of the people a creative deal needs: closing agents, servicers, lenders, and the rest.' },
];

const ONLY_HERE: { tag: string; proof: string }[] = [
  { tag: '🔒 Your leads are sealed from every other wholesaler', proof: 'Row-level security blocks every other account. The platform owner can open your lists for support and oversight — and never shares, sells, or contacts them.' },
  { tag: '🙈 Sellers never see your fee', proof: 'Seller views show their price only. Your assignment fee exists in your office and at the closing table — nowhere else.' },
  { tag: '✅ Every number is a real record', proof: 'No seeded buyers, no invented stats, no fake "live" counters. If it is on your dashboard, it happened in your database.' },
  { tag: '🏆 Buyer tiers from their closing record', proof: 'A buyer\'s tier is worked out from the closing record the platform holds — closed deals and escrows that fell through. The tier rules read those counts only.' },
  { tag: '⚖️ Attorney-review flags on every contract', proof: 'Most platforms hand you a contract and wish you luck. Ours tells you, on the document, to have your attorney review it.' },
  { tag: '🚫 No scraped data. No robocalls.', proof: 'No terms-of-service violations hiding in your supply chain, no AI cold-calling fines with your name on the account.' },
  { tag: '🏛️ The real sources, linked', proof: 'Official county records, clerk sales, and live government auctions — the same sources the data companies resell, opened directly.' },
  { tag: '💸 One flat fee. No cut of your deals.', proof: '90 days free, then $150/month. Your assignment fees are 100% yours — the platform never takes a percentage of a closing.' },
];

export default function Landing({ onPickRole, userId, onOpenJvRoom }: { onPickRole: (role: string) => void; userId?: string | null; onOpenJvRoom?: () => void }) {
  return (
    <div>
      {/* Slice 184 — AdSense loader, public landing only. Landing
          renders solely in the signed-out branch of app/page.tsx,
          and the component itself renders null until a real
          publisher ID is configured (lib/adsense.ts). */}
      <AdSenseScript />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: FAQS.map((f) => ({
              '@type': 'Question',
              name: f.q,
              acceptedAnswer: { '@type': 'Answer', text: f.a },
            })),
          }),
        }}
      />
      <h2 style={h2}>What no other wholesaling platform gives you</h2>
      <p style={sub}>Read the fine print anywhere else, then read ours. These eight are true of this office today — each one is how the system actually behaves, not a slogan:</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
        {ONLY_HERE.map((o) => (
          <span key={o.tag} title={o.proof} style={{ background: '#065f46', border: '1px solid rgba(110,231,183,0.5)', color: '#ecfdf5', borderRadius: 999, padding: '8px 14px', fontSize: 13.5, fontWeight: 600 }}>
            {o.tag}
          </span>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 8 }}>
        {ONLY_HERE.map((o) => (
          <p key={o.tag} style={{ fontSize: 12.5, color: '#94a3b8', margin: 0, lineHeight: 1.55 }}>
            <strong style={{ color: '#6ee7b7' }}>{o.tag}</strong> — {o.proof}
          </p>
        ))}
      </div>

      <section style={{ background: '#052e16', border: '1px solid #166534', padding: 22, borderRadius: 12, marginBottom: 18 }}>
        <h2 style={{ marginTop: 0 }}>Real. Nothing fake. That&rsquo;s why you get 90 days.</h2>
        <p style={{ fontSize: 15, maxWidth: 760 }}>
          Fake platforms need your money fast — before you look closely. We do the opposite:
          <strong> 90 full days free</strong>, before the first $150 is ever charged, so you can test
          every screen with your own real leads and your own real deals. If something here were fake,
          90 days is more than enough time to catch it. That&rsquo;s the point.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div style={{ background: '#0b1526', border: '1px solid #1f3350', borderRadius: 10, padding: 14 }}>
            <strong>🚫 No fake numbers</strong>
            <p style={{ fontSize: 13.5, margin: '6px 0 0' }}>No seeded buyers, no invented counters, no projected income. Every figure in your office is counted from a real record — or it isn&rsquo;t shown.</p>
          </div>
          <div style={{ background: '#0b1526', border: '1px solid #1f3350', borderRadius: 10, padding: 14 }}>
            <strong>🚫 No fake features</strong>
            <p style={{ fontSize: 13.5, margin: '6px 0 0' }}>If a button exists, it works. If something needs a key or an account to light up, the screen says so plainly instead of pretending.</p>
          </div>
          <div style={{ background: '#0b1526', border: '1px solid #1f3350', borderRadius: 10, padding: 14 }}>
            <strong>✅ Nothing to hide</strong>
            <p style={{ fontSize: 13.5, margin: '6px 0 0' }}>Your leads stay sealed from every other wholesaler. The platform owner can see them for support — and never shares, sells, or contacts them. Your data exports with you any time. Judge us the way you&rsquo;d judge any partner: by what survives inspection.</p>
          </div>
        </div>
      </section>

      <h2 style={h2}>Everything a wholesaling business runs on — one office</h2>
      <p style={sub}>Built for solo wholesalers and companies, in every U.S. state and territory. Pick a lane:</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
        {CATEGORIES.map((c) => (
          <div key={c.title} style={panel}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>{c.icon} {c.title}</div>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 0', lineHeight: 1.6 }}>{c.body}</p>
          </div>
        ))}
      </div>

      {/* Slice 182 — the full service index. The completeness audit
          found service lines the platform runs that the landing
          never presented as services (creative finance, managed
          disposition, the JV room, the vendor marketplace) and one
          it mentioned only in the footer (the School). Every line
          below names a page that exists today and says plainly what
          is on it — no activity counts, no partner names, no claims
          beyond the service itself. */}
      <h2 style={h2}>Every service line — the full index</h2>
      <p style={sub}>If the platform offers it, it is listed here, with the door to it:</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
        {[
          { href: '/acquire', icon: '🎯', title: 'Acquisition Desk', body: 'The offers you make to sellers, valued and tracked offer by offer, with the buyers and funds matched to each one.' },
          { href: '/acquire#creative-finance', icon: '🧮', title: 'Creative Finance Desk', body: 'Subject-To, seller financing, hybrid, wraparound and lease-option structures — an analyzer that runs on your own typed numbers, a closing workflow, and contract checklists written for work with your own attorney.' },
          { href: '/school', icon: '🎓', title: 'WholesalingOS School', body: 'A free bootcamp that walks a first deal end to end, the creative finance lessons, and the map of the people a deal needs — servicers, closing agents, lenders, and the rest.' },
          { href: '/funding', icon: '🏦', title: 'Apply for Funding', body: 'The public front door to the Capital & Lending module: tell the platform what a deal needs and the request is routed by the criteria lenders published — applying is not a funding commitment, and the page says so.' },
          { href: '/deals', icon: '🏠', title: 'Off-Market Deals', body: 'Published deals from wholesalers on the platform. Every listing states that it is an assignment of contract rights, not the property itself.' },
          { href: '/buyers', icon: '💵', title: 'Cash Buyers — Published Buy Boxes', body: 'The buy boxes buyers chose to publish: markets, property types, and price ranges. Buyers are matched on criteria, never sold as a list of names.' },
          { href: '/vip', icon: '💎', title: 'Cash Buyer VIP Portal', body: 'For signed-in buyers: your full profile, proof-of-funds upload, deals matched to your buy box, and — for fund buyers — the deals sent to your fund.' },
          { href: '/managed-dispo', icon: '📣', title: 'Managed Disposition', body: 'Hand a deal to the platform team to market for you, on terms agreed in writing before anything is sent. Your requests and their status stay visible in your account.' },
          { href: '/title-companies', icon: '🏛️', title: 'Title Company Directory', body: 'Find a title company that works with investors, or submit your own company for listing — submissions are reviewed by the operator before they appear.' },
          { href: '/agents', icon: '🤝', title: 'Agents — Pocket Listings', body: 'Licensed agents can submit a pocket listing for review. Nothing is published from a submission until the operator has reviewed it.' },
          { href: '/distressed-finder', icon: '🚨', title: 'Distressed Finder', body: 'The distressed-property lanes — foreclosure, probate, eviction, code violations and more — each one pointing at the official source it came from.' },
          { href: '/join', icon: '🚪', title: 'Join — Every Role', body: 'Wholesaler, buyer, property owner, title company, referrer, lender, and real estate agent each have their own free door in — vendors join the directory from the link at the top of this page.' },
        ].map((s) => (
          <div key={s.href + s.title} style={panel}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>{s.icon} {s.title}</div>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 10px', lineHeight: 1.6 }}>{s.body}</p>
            <a href={s.href} style={{ color: '#6ee7b7', fontSize: 13.5, fontWeight: 700 }}>Open {s.title} →</a>
          </div>
        ))}
      </div>
      <p style={{ ...sub, marginTop: 12 }}>
        Two services are signed-in workspaces rather than public pages, so they are named here instead of
        linked: the <strong style={{ color: '#e2e8f0' }}>JV Board and JV Deal Room</strong>, where partners
        split deals from their own offices, and the <strong style={{ color: '#e2e8f0' }}>Vendor Marketplace</strong>,
        where a signed-in wholesaler sends bid requests to operator-verified vendors and reads their answers.
        Both open from the office sidebar once you are signed in.
      </p>

      {/* Slice 184 — public ad placement 1 of 2 (after the service
          index). No slot prop is passed anywhere yet — no slot ID
          exists — so this renders nothing; see lib/adsense.ts. */}
      <PublicAdSlot />

      {/* Slice 185 — the three powers named as one system. The
          Copilot, the off-market lanes, and the creative desk
          already exist as separate services (the index above
          lists each on its own); this section names them the way
          a deal actually uses them — together, in one order, on
          one record. Every claim below traces to a live surface:
          the Copilot's BYOK design and context (Slice 137), the
          Distressed Finder lanes and the /deals board (Slices
          135/162), buyer matching and the JV room, and the
          creative desk's structures and Florida-only rules
          (Slices 179–180). No numbers, no counts, no results —
          the only pricing words are the landing's own pre-existing
          CTA label on the join buttons. */}
      <h2 style={h2}>The Power of AI, Off-Market Deals, and Creative Financing</h2>
      <p style={sub}>
        Three capabilities, one system. Most wholesalers rent them as three separate subscriptions from
        three separate companies. Here they are one office, working the same deal in the same order —
        each power hands the deal to the next.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
        <div style={panel}>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>🤖 The Power of AI</div>
          <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 10px', lineHeight: 1.6 }}>
            The AI Deal Copilot is a member tool inside the office. Open it from a lead or a deal and it
            answers your questions with that property&rsquo;s context in front of it — the city, the county,
            and the flood zone — so the thinking starts from the property, not from a blank chat box. It
            runs on your own AI key: you bring the key, save it in your provider settings, and it is never
            shared with the platform or any other member. With no key saved, the Copilot says so plainly
            instead of pretending to work.
          </p>
          <button type="button" onClick={() => onPickRole('wholesaler')}
            style={{ background: '#059669', color: '#fff', border: 'none', borderRadius: 10, padding: '11px 16px', fontSize: 14.5, fontWeight: 700, cursor: 'pointer' }}>
            Start my 90 days free
          </button>
        </div>
        <div style={panel}>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>🔎 Off-Market Deals</div>
          <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 10px', lineHeight: 1.6 }}>
            The deals the public never sees are found in the distress lanes — foreclosure, probate,
            eviction, and code violations — each lane pointing at the official source it came from. Work
            them in the Distressed Finder, publish the ones you hold under contract to the public deals
            board, match them against buyers&rsquo; published buy boxes, and split them with a partner in
            the JV deal room.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <a href="/deals"
              style={{ background: '#059669', color: '#fff', borderRadius: 10, padding: '11px 16px', fontSize: 14.5, fontWeight: 700, textDecoration: 'none' }}>
              Browse the public deals board →
            </a>
            <a href="/join"
              style={{ background: '#16213a', color: '#6ee7b7', border: '1px solid rgba(110,231,183,0.5)', borderRadius: 10, padding: '11px 16px', fontSize: 14.5, fontWeight: 700, textDecoration: 'none' }}>
              Join free — every role →
            </a>
          </div>
        </div>
        <div style={panel}>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>🧮 Creative Financing</div>
          <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 10px', lineHeight: 1.6 }}>
            When a bank loan cannot do the deal, structure it: Subject-To, Seller-Carry, Hybrid, Wrap, and
            Lease-Option — with Novation taught as education, because its result depends on a retail sale
            that has not happened yet. The analyzer that runs these structures lives behind the member
            door and starts empty, on your own typed numbers, and the state rules it shows are
            Florida&rsquo;s only — verified against the law, never guessed.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button type="button" onClick={() => onPickRole('wholesaler')}
              style={{ background: '#059669', color: '#fff', border: 'none', borderRadius: 10, padding: '11px 16px', fontSize: 14.5, fontWeight: 700, cursor: 'pointer' }}>
              Start my 90 days free
            </button>
            <a href="/school"
              style={{ background: '#16213a', color: '#6ee7b7', border: '1px solid rgba(110,231,183,0.5)', borderRadius: 10, padding: '11px 16px', fontSize: 14.5, fontWeight: 700, textDecoration: 'none' }}>
              Read the free lessons in the School →
            </a>
          </div>
        </div>
      </div>
      <div style={{ ...panel, marginTop: 12 }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: '#6ee7b7' }}>One deal, all three powers</div>
        <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 0', lineHeight: 1.6 }}>
          Find it off-market → structure it creative → let the Copilot check your thinking → match a
          buyer → close at a title company. That is the order this office is built around — one deal
          record from the first knock to the closing, so nothing is re-typed and nothing has to be
          figured out twice.
        </p>
      </div>

      {/* Slice 187 — the honest FAQ, directly under the Three
          Powers section: the five questions a beginner asks
          every platform in this business, answered from this
          platform's own behavior. The fuller FAQ further down
          the page still stands; this block answers the money,
          data, competition, and coaching questions the way the
          platform actually behaves — no earnings stories, no
          borrowed statistics, no unnamed "other platforms"
          priced or shamed. Copy lives in HONEST_FAQS above. */}
      <h2 style={h2}>Five questions, answered honestly</h2>
      <p style={sub}>
        These are the questions every beginner asks — including the ones sales pages answer with a
        story. Here they are answered from how this office actually behaves:
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
        {HONEST_FAQS.map((f) => (
          <div key={f.q} style={panel}>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: '#fff' }}>{f.q}</div>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 0', lineHeight: 1.6 }}>{f.a}</p>
          </div>
        ))}
      </div>

      {/* Slice 183 — creative finance gets its own public section:
          what it is, who it helps, the five structures with their
          risks stated, the member Deal Path by name, and the
          desk's honesty design. The working tools stay inside the
          office; the section walks a visitor to the two real
          doors (a wholesaler account, and the public School). */}
      <h2 style={h2}>Creative finance — for the deals a bank loan cannot do</h2>
      <p style={sub}>
        Creative finance is buying — or wholesaling — a property on the seller&rsquo;s existing financing,
        or on terms the seller carries, instead of a new bank loan. The seller&rsquo;s low-rate mortgage
        stays in place, or the seller becomes the bank, and the deal is built around the payments instead
        of a payoff.
      </p>
      <p style={{ ...sub, marginTop: -6 }}>
        It is the answer for sellers a cash offer cannot help: the owner with almost no equity, the owner
        holding a low interest rate no new loan could match today, and the free-and-clear owner who would
        rather collect monthly payments than one lump sum.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
        {CREATIVE_STRUCTURES.map((s) => (
          <div key={s.name} style={panel}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>{s.name}</div>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 0', lineHeight: 1.6 }}>{s.def}</p>
            <p style={{ fontSize: 13.5, color: '#fca5a5', margin: '8px 0 0', lineHeight: 1.6 }}><strong>The risk, stated plainly:</strong> {s.risk}</p>
          </div>
        ))}
      </div>

      <h2 style={h2}>How a creative deal runs here</h2>
      <p style={sub}>Inside the office, a member works the Creative Deal Path — the same path, in the same order, on every creative deal:</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
        {CREATIVE_PATH_PUBLIC.map((s, i) => (
          <div key={s.title} style={panel}>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>Step {i + 1} — {s.title}</div>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 0', lineHeight: 1.6 }}>{s.line}</p>
          </div>
        ))}
      </div>

      <h2 style={h2}>How this desk is built differently</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
        {CREATIVE_DIFFERENT.map((d) => (
          <div key={d.title} style={panel}>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#6ee7b7' }}>{d.title}</div>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 0', lineHeight: 1.6 }}>{d.body}</p>
          </div>
        ))}
      </div>
      <p style={{ ...sub, marginTop: 14 }}>
        The working desk itself — the analyzer, the closing workflow, the contract kit, and the Deal Path —
        opens with a wholesaler account, on the Acquisition Desk inside the office. The lessons are public:
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 6 }}>
        <button type="button" onClick={() => onPickRole('wholesaler')}
          style={{ background: '#059669', color: '#fff', border: 'none', borderRadius: 10, padding: '11px 16px', fontSize: 14.5, fontWeight: 700, cursor: 'pointer' }}>
          Start my 90 days free
        </button>
        <a href="/school"
          style={{ background: '#16213a', color: '#6ee7b7', border: '1px solid rgba(110,231,183,0.5)', borderRadius: 10, padding: '11px 16px', fontSize: 14.5, fontWeight: 700, textDecoration: 'none' }}>
          Read the creative finance lessons in the School →
        </a>
      </div>

      <h2 style={h2}>How a deal flows through the office</h2>
      <p style={sub}>Find → Qualify → Contract → Market → Show → Close → Track. One deal record from the first knock to the funded wire — nothing re-typed, nothing lost between apps.</p>

      <h2 style={h2}>Run your first deal&rsquo;s numbers — right here, free</h2>
      <p style={sub}>These are the platform&rsquo;s own calculators, live on the homepage. Your numbers never leave this page.</p>
      <PublicCalculator userId={userId} onOpenJvRoom={onOpenJvRoom} />

      <h2 style={h2}>Six doors in — pick yours</h2>
      <p style={sub}>You register under one role and you see that role&rsquo;s dashboard — wholesalers never land in a buyer&rsquo;s portal, sellers never see a wholesaler&rsquo;s office, and your workspace is sealed from every other wholesaler — the platform owner can open it for support and oversight, and never shares, sells, or contacts your lists.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        {ROLES.map((r) => (
          <div key={r.key} style={{ ...panel, display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>{r.icon} {r.title}</div>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 14px', lineHeight: 1.6, flex: 1 }}>{r.body}</p>
            <button type="button" onClick={() => onPickRole(r.key)}
              style={{ background: '#059669', color: '#fff', border: 'none', borderRadius: 10, padding: '11px 14px', fontSize: 14.5, fontWeight: 700, cursor: 'pointer' }}>
              {r.cta}
            </button>
          </div>
        ))}
      </div>

      <section style={{ background: '#16213a', padding: 20, borderRadius: 12, marginBottom: 18 }}>
        <h2 style={{ marginTop: 0 }}>Selling your house?</h2>
        <p style={{ fontSize: 14.5, maxWidth: 760 }}>
          If a wholesaler sent you here, use <strong>their</strong> link — it opens their own free seller
          page, and your details go to their desk only, never to a marketplace. If you found us on your
          own, the platform&rsquo;s first buyer is its operator: <strong>The Feet Washers, Inc.</strong> buys
          houses for cash in Florida. Reach them at{' '}
          <a href="mailto:thefeetwashers@gmail.com" style={{ color: '#93c5fd' }}>thefeetwashers@gmail.com</a>{' '}
          or <a href="tel:+17729716129" style={{ color: '#93c5fd' }}>772-971-6129</a> — reach out and the
          operator will get back to you. There is no fee to talk.
        </p>
      </section>

      <h2 style={h2}>What experienced wholesalers wish someone had told them</h2>
      <p style={sub}>The lessons that cost the most tuition in this business — written on the wall of your new office, free.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
        {FORGOTTEN.map((f) => (
          <div key={f.title} style={panel}>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#fbbf24' }}>⚑ {f.title}</div>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 0', lineHeight: 1.6 }}>{f.body}</p>
          </div>
        ))}
      </div>

      <h2 style={h2}>Pricing, in one breath</h2>
      <div style={panel}>
        <p style={{ fontSize: 15, lineHeight: 1.7, margin: 0 }}>
          <strong>90 days free.</strong> Then <strong>$150/month</strong> for wholesalers — the only platform fee there is.
          Buyers, sellers, title companies, and lenders are free. No per-deal cut, no percentage of your assignment fee,
          no charge for the calculators, playbooks, or scripts. If a feature ever costs extra, it will say so
          here first — that is the deal.
        </p>
      </div>

      <h2 style={h2}>Questions, answered straight</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
        {FAQS.map((f) => (
          <div key={f.q} style={panel}>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: '#fff' }}>{f.q}</div>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 0', lineHeight: 1.6 }}>{f.a}</p>
          </div>
        ))}
      </div>

      {/* Slice 184 — public ad placement 2 of 2 (end of the
          landing, before the footer). Renders nothing until a
          real slot ID is passed; see lib/adsense.ts. */}
      <PublicAdSlot />
    </div>
  );
}

export function LandingFooter({ userId }: { userId?: string | null }) {
  const [showVendor, setShowVendor] = useState(false);
  const [vendorNote, setVendorNote] = useState('');
  const col = { display: 'flex', flexDirection: 'column' as const, gap: 7, fontSize: 13.5 };
  const link = { color: '#7dd3fc', textDecoration: 'none' } as const;
  return (
    <footer style={{ marginTop: 36, borderTop: '1px solid rgba(148,163,184,0.3)', paddingTop: 22 }}>
      {showVendor && userId && <VendorRegistrationModal userId={userId} onClose={() => setShowVendor(false)} />}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 18 }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 15, color: '#fff' }}>WholesalingOS</div>
          <p style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.6, margin: '8px 0 0' }}>
            The wholesaling office that does what it says: real records, real math, real closings —
            for wholesalers, buyers, sellers, title companies, and lenders in all 50 states and U.S. territories.
            Operated by The Feet Washers, Inc., Florida.
          </p>
        </div>
        <div style={col}>
          <strong style={{ color: '#fff' }}>Learn the business</strong>
          <span style={{ color: '#cbd5e1' }}>Inside the office, free with your account:</span>
          <span style={{ color: '#94a3b8' }}>Pull-the-List playbooks — probate, tax deed, lis pendens, code violations</span>
          <span style={{ color: '#94a3b8' }}>17 call, letter &amp; video scripts, including the direct-mail letter</span>
          <span style={{ color: '#94a3b8' }}>The fee guide, the equity flag, and the lessons wall above</span>
          <span style={{ color: '#94a3b8' }}>Start with the calculators — they teach the math as you type</span>
        </div>
        <div style={col}>
          <strong style={{ color: '#fff' }}>The platform</strong>
          <a href="#signin" style={link}>Create your account</a>
          <a href="#signin" style={link}>Sign in</a>
          <a href="/funding" style={link}>Apply for Funding — business owners &amp; investors</a>
          <span style={{ color: '#94a3b8' }}>90 days free · then $150/mo · buyers, sellers, title &amp; lenders free</span>
          <span style={{ color: '#94a3b8' }}>Questions: thefeetwashers@gmail.com</span>
          <a
            href="#signin"
            style={link}
            onClick={(e) => {
              e.preventDefault();
              if (userId) setShowVendor(true);
              else setVendorNote('Sign in or create an account first — vendor registration is tied to your account.');
            }}
          >
            Are you a Licensed Contractor, Inspector, or Appraiser? Join the Vendor Directory →
          </a>
          {vendorNote && <span style={{ color: '#fbbf24', fontSize: 12.5 }}>{vendorNote}</span>}
        </div>
        <div style={col}>
          <strong style={{ color: '#fff' }}>Legal</strong>
          <a href="/privacy" style={link}>Privacy Policy</a>
          <a href="/terms" style={link}>Terms of Service</a>
          <a href="/verify" style={link}>How We Verify</a>
          <a href="/ledger" style={link}>Verification Ledger</a>
          <a href="/charter" style={link}>The Charter</a>
          <a href="/audit" style={link}>The 10-Minute Audit</a>
          <a href="/school" style={link}>WholesalingOS School — free lessons</a>
          <a href="/learn" style={link}>Learn</a>
          <a href="/roadmap" style={link}>Roadmap</a>
          <span style={{ color: '#94a3b8' }}>WholesalingOS is software, not legal, tax, or investment advice. Contract templates carry an attorney-review flag — use your own attorney for your state.</span>
        </div>
      </div>
      <section style={{ marginTop: 18, background: '#0f172a', border: '1px solid rgba(148,163,184,0.3)', borderRadius: 10, padding: '14px 16px' }}>
        <strong style={{ color: '#fff', fontSize: 13.5 }}>Commercial Lending &amp; Referral Disclosure</strong>
        <p style={{ fontSize: 12.5, color: '#94a3b8', lineHeight: 1.6, margin: '6px 0 0' }}>
          All financing through WholesalingOS is strictly for commercial, non-owner-occupied investment
          real estate made to active business entities (LLCs/Corporations). The Feet Washers, Inc.
          provides direct short-term transactional funding subject to state statutory rate caps, while
          acting solely as a commercial referral partner/ISO for Fix-and-Flip, Bridge, and DSCR loans.
          Zero upfront borrower fees are charged. Nothing here is a funding commitment or legal advice —
          have your own attorney review any loan documents before you sign them.
        </p>
      </section>
      <p style={{ fontSize: 12, color: '#cbd5e1', marginTop: 18 }}>
        © {new Date().getFullYear()} The Feet Washers, Inc. Wholesaling laws differ by state — know yours before you contract.
      </p>
    </footer>
  );
}
