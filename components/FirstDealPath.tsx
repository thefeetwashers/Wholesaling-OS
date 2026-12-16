'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { loadFirstDealPath, type FirstDealPathState } from '../lib/first-deal-path';

// Slice 161 — the First Deal Path: the trainer layer. Seven
// steps from a first lead to a closed deal, written for
// someone new to the business. Every step carries a short
// plain how-to note and a button to the exact desk that does
// that step's work — the Pipeline Board, the Probate desk,
// the Scripts desk, the School, the Acquisition Desk, Cash
// Buyers — linked, never duplicated. The check on each step
// is computed by lib/first-deal-path from the wholesaler's
// own real rows (identity, leads, probate leads, offers):
// there is no "mark done" button anywhere, so a check can
// only appear when the record that proves the step exists.

const linkBtn: React.CSSProperties = {
  display: 'inline-block', background: 'rgba(148,163,184,0.12)', color: '#fff',
  border: '1px solid rgba(148,163,184,0.35)', borderRadius: 999, padding: '7px 13px',
  fontSize: 13, fontWeight: 700, textDecoration: 'none', cursor: 'pointer',
};
const linkBtnPrimary: React.CSSProperties = { ...linkBtn, background: '#059669', border: '1px solid #059669' };

interface PathStep {
  title: string;
  done: boolean;
  note: ReactNode;
  actions: ReactNode;
}

export default function FirstDealPath({
  userId,
  onNavigate,
}: {
  userId: string;
  onNavigate?: (view: string) => void;
}) {
  const [state, setState] = useState<FirstDealPathState | null>(null);
  // Slice 163 (G-NEW-7): a failed load is its own state — never
  // an eternal "Loading…" and never a fake all-unchecked path.
  const [loadError, setLoadError] = useState(false);
  // Slice 163 (G-NEW-4): the dismissible "start here" pointer,
  // shown only while no step is done yet.
  const [startHereDismissed, setStartHereDismissed] = useState(false);

  useEffect(() => {
    let live = true;
    loadFirstDealPath(userId)
      .then((s) => { if (live) { setState(s); setLoadError(s.loadFailed); } })
      .catch(() => { if (live) setLoadError(true); });
    return () => { live = false; };
  }, [userId]);

  const viewBtn = (view: string, label: string, primary = false) =>
    onNavigate ? (
      <button key={view + label} type="button" style={primary ? linkBtnPrimary : linkBtn} onClick={() => onNavigate(view)}>
        {label}
      </button>
    ) : (
      <a key={view + label} href="/" style={primary ? linkBtnPrimary : linkBtn}>{label}</a>
    );
  const routeBtn = (href: string, label: string, primary = false) => (
    <a key={href + label} href={href} style={primary ? linkBtnPrimary : linkBtn}>{label}</a>
  );

  const steps: PathStep[] = state
    ? [
        {
          title: 'Set your outreach identity',
          done: state.identitySet,
          note: (
            <>
              Before you contact anyone, save your company name, your name, and your phone on the
              identity card. Every text and email you start from a lead opens with that name on it,
              so a seller knows a real company is reaching out. It takes a minute, and you only do it once.
            </>
          ),
          actions: viewBtn('board', 'Open the Pipeline Board — the card is at the top', true),
        },
        {
          title: 'Find leads',
          done: state.hasLeads,
          note: (
            <>
              Deals start as lists: probate dockets, foreclosure and distress lists from the county,
              and the Distressed Finder&apos;s feeds. Import a list or save leads from the finder —
              they land on your Pipeline Board as New leads. No list yet? The County Desk shows
              where each state&apos;s records live.
            </>
          ),
          actions: (
            <>
              {routeBtn('/distressed-finder', 'Distressed Finder', true)}
              {viewBtn('probate', 'Probate Leads desk')}
              {viewBtn('records', 'Counties & Title — the county desk')}
            </>
          ),
        },
        {
          title: 'Work your board',
          done: state.boardWorked,
          note: (
            <>
              Your board is your office: every lead in a column by stage. Open a card, read its
              Next step line, and move the lead along as things happen — drag it or use its arrow
              buttons. A lead nobody touches never turns into a deal.
            </>
          ),
          actions: viewBtn('board', 'Open the Pipeline Board', true),
        },
        {
          title: 'Contact an owner',
          done: state.ownerContacted,
          note: (
            <>
              Call first when you have a number — a real conversation beats a cold text. A card&apos;s
              Call and Text buttons open your own phone with the first message already written in
              your company voice. Not sure what to say? The Scripts desk has the exact words, and
              the School teaches the whole conversation.
            </>
          ),
          actions: (
            <>
              {viewBtn('board', 'Open the Pipeline Board', true)}
              {viewBtn('comms', 'Comms Center — scripts & outreach')}
              {routeBtn('/school', 'WholesalingOS School')}
            </>
          ),
        },
        {
          title: 'Make an offer',
          done: state.offerMade,
          note: (
            <>
              When an owner is open to selling, run your numbers and put the offer in writing on the
              Acquisition Desk. The price is your number — the worksheet builds it from the value,
              the repairs, and your fee. A verbal yes is not a deal; a written offer starts one.
            </>
          ),
          actions: routeBtn('/acquire', 'Open the Acquisition Desk', true),
        },
        {
          title: 'Get it under contract',
          done: state.underContract,
          note: (
            <>
              An accepted offer becomes a contract. The Under Contract Kit on each offer drafts the
              purchase agreement and the assignment contract — have your title company or attorney
              review before anyone signs. Then track the earnest money and the closing date on the
              offer&apos;s Closing Tracker.
            </>
          ),
          actions: routeBtn('/acquire', 'Open the Acquisition Desk', true),
        },
        {
          title: 'Find your buyer and close',
          done: state.buyerOrClosed,
          note: (
            <>
              With a signed contract, the Find Buyers panel matches your deal to registered buyers
              and funds. Publish the deal, assign your contract to the buyer who performs, and let
              the title company close it — your assignment fee is paid at the closing table.
            </>
          ),
          actions: (
            <>
              {routeBtn('/buyers', 'Cash Buyers', true)}
              {routeBtn('/acquire', 'Find Buyers + Closing Tracker')}
            </>
          ),
        },
      ]
    : [];

  return (
    <section id="first-deal-path" style={{ background: '#1e293b', border: '1px solid rgba(16,185,129,0.35)', borderRadius: 14, padding: '18px 20px', marginTop: 16 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>🏁 First Deal Path — from lead to closed deal</h2>
      <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: 0, maxWidth: 760 }}>
        This path is the whole business in seven steps. Each step checks itself off from what you
        have actually done in the portal — nothing is marked done for you.
        {state && <> You are at <strong style={{ color: '#fff' }}>{state.doneCount} of 7</strong> steps.</>}
      </p>

      {state && state.doneCount === 0 && !startHereDismissed && (
        <p style={{ fontSize: 13.5, color: '#fde68a', background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.4)', borderRadius: 8, padding: '8px 12px', marginTop: 12 }}>
          New here? Start here — this path is your first deal, step by step — start at step 1.{' '}
          <button type="button" onClick={() => setStartHereDismissed(true)} style={{ background: 'none', border: 'none', color: '#fde68a', cursor: 'pointer', fontSize: 13.5, textDecoration: 'underline', padding: 0 }}>Dismiss</button>
        </p>
      )}

      {loadError ? (
        <p style={{ fontSize: 13.5, color: '#fca5a5', marginTop: 12 }}>
          Your path could not load — refresh to try again. Your records are saved; nothing was lost.
        </p>
      ) : state === null ? (
        <p style={{ fontSize: 13.5, color: '#94a3b8', marginTop: 12 }}>Loading your path…</p>
      ) : (
        <ol style={{ listStyle: 'none', padding: 0, margin: '14px 0 0', display: 'grid', gap: 10 }}>
          {steps.map((step, i) => (
            <li
              key={step.title}
              style={{
                display: 'flex', gap: 12, alignItems: 'flex-start',
                background: '#0f172a', border: `1px solid ${step.done ? 'rgba(16,185,129,0.55)' : '#334155'}`,
                borderRadius: 10, padding: '12px 14px',
              }}
            >
              <span
                aria-hidden
                style={{
                  flex: '0 0 auto', width: 30, height: 30, borderRadius: 999,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 15, fontWeight: 800,
                  background: step.done ? '#059669' : '#334155', color: '#fff',
                }}
              >
                {step.done ? '✓' : i + 1}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>
                  {step.title}
                  {step.done && <span style={{ fontSize: 12.5, color: '#4ade80', fontWeight: 600 }}> · done — it is on your records</span>}
                </div>
                <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '4px 0 0', maxWidth: 720 }}>{step.note}</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 9 }}>{step.actions}</div>
              </div>
            </li>
          ))}
        </ol>
      )}

      <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', marginTop: 14 }}>
        <div style={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 10, padding: '12px 14px' }}>
          <div style={{ fontSize: 14.5, fontWeight: 700 }}>📞 When the first phone number does not work</div>
          <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '6px 0 0' }}>
            Try the next number on the lead — owners often have two or three, and every number on
            the record is on the card, each with its own Call and Text. Still nothing? Skip-trace
            the lead again for fresh numbers, or reach out the other way: send the letter or the
            email instead. Mark a lead do-not-contact only when the person themselves tells you to
            stop — a wrong number is not a stop.
          </p>
        </div>
        <div style={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 10, padding: '12px 14px' }}>
          <div style={{ fontSize: 14.5, fontWeight: 700 }}>⚖️ How to find the heirs on a probate lead</div>
          <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '6px 0 0' }}>
            Start with the court case: the docket names the personal representative (sometimes
            called the executor) — that person is your first contact, and they are listed as a
            decision maker on the probate desk. Other heirs on the case are decision makers too.
            The clerk&apos;s case file is the public record — it names the people and the property.
            Skip-trace the living people to find their numbers — never the decedent. And remember:
            an estate property can only be sold by whoever the court has given authority, and a
            contract waits for that authority — a title company or attorney confirms who can sign.
          </p>
        </div>
      </div>
    </section>
  );
}
