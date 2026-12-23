'use client';

import { useState } from 'react';

// Sidebar — workspace navigation, grouped by job (Slice 25 built the
// shell; Slice 43 grouped it and added the Listings, Seller Page, and
// Title Companies doors by splitting them out of combined views).
// Slice 132 adds the Marketplace dropdown: the public marketplace
// routes (/deals, /buyers, /managed-dispo) plus Buyer Networks,
// which is the existing Cash Buyers dashboard view — reached here
// through onView('cashbuyers'), exactly the way the dashboard
// already navigates to views. No new view, no new route invented.
// Every part of the office is one click from here; the main area
// shows ONE view at a time. The Owner Admin item appears only for
// the platform owner's account (the console itself also self-gates).

export interface ShellView {
  key: string;
  label: string;
  icon: string;
  group: string;
}

export const SHELL_VIEWS: ShellView[] = [
  { key: 'dashboard', label: 'Dashboard', icon: '🏠', group: 'Command' },
  // Slice 186 — the For You feed: the wholesaler's own
  // matches, lead activity, due follow-ups, and fund answers
  // in one personal feed, read live from their own records.
  { key: 'foryou', label: 'For You', icon: '✨', group: 'Command' },
  { key: 'today', label: 'Today', icon: '📅', group: 'Command' },
  { key: 'assistant', label: 'AI Assistant', icon: '🤖', group: 'Command' },
  { key: 'leads', label: 'Leads', icon: '🏘️', group: 'Pipeline' },
  { key: 'probate', label: 'Probate Leads', icon: '⚖️', group: 'Pipeline' },
  { key: 'board', label: 'Pipeline Board', icon: '📋', group: 'Pipeline' },
  { key: 'field', label: 'Field Capture', icon: '📍', group: 'Pipeline' },
  { key: 'comms', label: 'Comms Center', icon: '💬', group: 'Pipeline' },
  // Slice 132 — display label only; the view key stays 'sellerpage'.
  { key: 'sellerpage', label: 'Property Owner Page & Intake', icon: '🎙️', group: 'Pipeline' },
  { key: 'contracts', label: 'Contracts & Closing', icon: '📝', group: 'Pipeline' },
  // Slice 172 — the Offers Inbox: every offer on the signed-in
  // wholesaler's own published deals in one list, with the
  // waiting-on-you count as a badge on this item (app/page.tsx
  // loads it from the same loader the inbox renders). The
  // homepage promise names this surface ("their offers inbox").
  { key: 'offersinbox', label: 'Offers Inbox', icon: '📥', group: 'Pipeline' },
  // Slice 178 — Follow-ups Due: the sequence steps the
  // wholesaler owes today or earlier, across their own leads.
  { key: 'followups', label: 'Follow-ups Due', icon: '⏰', group: 'Pipeline' },
  // Slice 129 — the JV Split calculator lives in Pipeline, next to
  // the contracts it feeds (it prints the existing JV agreement).
  { key: 'jvcalc', label: 'JV Split', icon: '🧮', group: 'Pipeline' },
  { key: 'listings', label: 'My Listings', icon: '📣', group: 'Pipeline' },
  { key: 'buyers', label: 'Buyers', icon: '💵', group: 'Network' },
  // Slice 163 (G-NAV-1): renamed so the two "Cash Buyers" doors
  // can be told apart — this one is the private CRM/blast desk;
  // the Marketplace dropdown's /buyers link is the public one.
  { key: 'cashbuyers', label: 'Cash Buyers — My List & Blast', icon: '💰', group: 'Network' },
  { key: 'jvboard', label: 'JV Board', icon: '🤝', group: 'Network' },
  { key: 'directory', label: 'Lenders & Vendors', icon: '🧰', group: 'Network' },
  { key: 'titles', label: 'Title Companies', icon: '🏛️', group: 'Network' },
  { key: 'money', label: 'Money', icon: '📊', group: 'Money' },
  { key: 'records', label: 'Counties & Title', icon: '🗂️', group: 'Money' },
];

const GROUP_ORDER = ['Command', 'Pipeline', 'Network', 'Money'];

export default function Sidebar({
  view,
  onView,
  showAdmin,
  onReportProblem,
  offersWaiting,
}: {
  view: string;
  onView: (key: string) => void;
  showAdmin: boolean;
  onReportProblem?: () => void;
  // Slice 172 — offers on the signed-in user's own deals that
  // are waiting for their decision, counted by app/page.tsx
  // from the same loader the Offers Inbox renders. null = not
  // counted (not signed in, or the count failed) — the badge
  // renders only for a real count above zero, never a guess.
  offersWaiting?: number | null;
}) {
  const [marketOpen, setMarketOpen] = useState(false);
  // Slice 163 (G-NAV-2c): Deal Flow and First Deal Path are
  // sections ON the dashboard — switching to the dashboard and
  // then scrolling to the section, so the click visibly lands
  // somewhere even when the user is already on the dashboard.
  const goDashboardSection = (id: string) => {
    onView('dashboard');
    const tryScroll = () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    requestAnimationFrame(tryScroll);
    window.setTimeout(tryScroll, 300);
  };
  const item = (v: ShellView) => (
    <button
      key={v.key}
      className={view === v.key ? 'ws-side-item active' : 'ws-side-item'}
      onClick={() => onView(v.key)}
    >
      <span className="ws-side-ico">{v.icon}</span>
      {v.label}
      {v.key === 'offersinbox' && offersWaiting != null && offersWaiting > 0 && (
        <span
          aria-label={`${offersWaiting} offers waiting on you`}
          style={{
            marginLeft: 8,
            background: '#dc2626',
            color: '#fff',
            borderRadius: 999,
            padding: '1px 8px',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          {offersWaiting}
        </span>
      )}
    </button>
  );
  return (
    <nav className="ws-sidebar" aria-label="Workspace">
      <div className="ws-side-label">Your office</div>
      {GROUP_ORDER.map((g) => (
        <div key={g}>
          <div className="ws-side-label">{g}</div>
          {SHELL_VIEWS.filter((v) => v.group === g).map(item)}
        </div>
      ))}
      {/* Slice 132 — Marketplace dropdown. The public marketplace
          pages live at their own routes (built by the Slice 132
          routes workers); Buyer Networks is the existing Cash
          Buyers view, opened with onView like any other view. */}
      <div>
        <div className="ws-side-label">Marketplace</div>
        <button
          className="ws-side-item"
          aria-expanded={marketOpen}
          onClick={() => setMarketOpen((o) => !o)}
        >
          <span className="ws-side-ico">🏪</span>
          Marketplace {marketOpen ? '▾' : '▸'}
        </button>
        {marketOpen && (
          <div style={{ paddingLeft: 12 }}>
            {/* Slice 152 — Deal Flow first: it lands on the
                dashboard, where the Deal Flow Command Center strip
                sits at the top. Reached with onView('dashboard')
                exactly the way Buyer Networks below reaches the
                Cash Buyers view — no new route invented. */}
            <button className="ws-side-item" onClick={() => goDashboardSection('deal-flow')}>
              <span className="ws-side-ico">🧭</span>
              Deal Flow
            </button>
            {/* Slice 161 — First Deal Path: it lands on the
                dashboard too, where the guided seven-step path
                sits directly under the Deal Flow strip. Reached
                with onView('dashboard') exactly like Deal Flow
                above — no new route invented. Slice 163
                (G-NAV-2c): both items now also scroll to their
                dashboard section (ids deal-flow / first-deal-path). */}
            <button className="ws-side-item" onClick={() => goDashboardSection('first-deal-path')}>
              <span className="ws-side-ico">🏁</span>
              First Deal Path
            </button>
            <a className="ws-side-item" style={{ textDecoration: 'none' }} href="/deals">
              <span className="ws-side-ico">🏠</span>
              Off-Market Deals
            </a>
            <a className="ws-side-item" style={{ textDecoration: 'none' }} href="/buyers">
              <span className="ws-side-ico">💵</span>
              Cash Buyers — Public Buy Boxes
            </a>
            <button className="ws-side-item" onClick={() => onView('cashbuyers')}>
              <span className="ws-side-ico">🤝</span>
              Buyer Networks
            </button>
            <a className="ws-side-item" style={{ textDecoration: 'none' }} href="/managed-dispo">
              <span className="ws-side-ico">📣</span>
              Managed Dispo
            </a>
            {/* Slice 149 — the Acquisition Desk: offers the
                wholesaler makes TO sellers, with the Find Buyers
                & Funds panel and the Realtor Foreclosure Desk. */}
            <a className="ws-side-item" style={{ textDecoration: 'none' }} href="/acquire">
              <span className="ws-side-ico">🎯</span>
              Acquisition Desk
            </a>
            {/* Slice 182 — completeness sweep: surfaces the audit
                proved orphaned or buried for signed-in users get
                labeled doors here, in the same dropdown as the
                other public-route links. Each label names what is
                on the page — no catch-all buckets. */}
            <a className="ws-side-item" style={{ textDecoration: 'none' }} href="/acquire#creative-finance">
              <span className="ws-side-ico">🧮</span>
              Creative Finance Desk — Subject-To, Seller Financing, Hybrid, Wrap &amp; Lease-Option Analyzer
            </a>
            <a className="ws-side-item" style={{ textDecoration: 'none' }} href="/school">
              <span className="ws-side-ico">🎓</span>
              WholesalingOS School — Bootcamp, Creative Finance &amp; the People You Need
            </a>
            <a className="ws-side-item" style={{ textDecoration: 'none' }} href="/funding">
              <span className="ws-side-ico">🏦</span>
              Apply for Funding — Business &amp; Investor Funding Front Door
            </a>
            <a className="ws-side-item" style={{ textDecoration: 'none' }} href="/vip">
              <span className="ws-side-ico">💎</span>
              Cash Buyer VIP Portal — Buyer Profile, Proof of Funds &amp; Fund Inbox
            </a>
            <a className="ws-side-item" style={{ textDecoration: 'none' }} href="/title-companies">
              <span className="ws-side-ico">🏛️</span>
              Title Company Directory — Find or List a Title Company
            </a>
            <a className="ws-side-item" style={{ textDecoration: 'none' }} href="/distressed-finder">
              <span className="ws-side-ico">🚨</span>
              Distressed Finder — Foreclosure, Probate, Eviction &amp; Code-Violation Sources
            </a>
          </div>
        )}
      </div>
      {showAdmin && (
        <>
          <div className="ws-side-label">Platform owner</div>
          {item({ key: 'admin', label: 'Owner Admin', icon: '🛡️', group: 'Platform owner' })}
          {/* Slice 129 — SaaS Admin (subscription rows, trial
              countdowns, plan status) is operator-only, like Owner
              Admin. RLS enforces it server-side too. */}
          {item({ key: 'saasadmin', label: 'SaaS Admin', icon: '💳', group: 'Platform owner' })}
          {/* Slice 130 — Operator Stats (real counts from live rows
              + problem-report triage) is operator-only too. */}
          {item({ key: 'opstats', label: 'Operator Stats', icon: '📈', group: 'Platform owner' })}
        </>
      )}
      {/* Slice 130 — Report a problem. The sidebar only renders for
          signed-in users, so this button is too. It opens the modal
          rendered by app/page.tsx; the report goes to the operator's
          desk in the app (the app never emails). */}
      {onReportProblem && (
        <button className="ws-side-item" onClick={onReportProblem}>
          <span className="ws-side-ico">🚩</span>
          Report a problem
        </button>
      )}
    </nav>
  );
}
