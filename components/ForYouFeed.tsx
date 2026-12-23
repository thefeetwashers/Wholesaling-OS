'use client';

import { useCallback, useEffect, useState } from 'react';
import { loadLeads, type Lead } from '../lib/leads';
import { loadOutreachIdentity, EMPTY_IDENTITY, type OutreachIdentity } from '../lib/outreach-identity';
import { mergeTemplate, stripUnfilledMergeFields } from '../lib/scripts-data';
import {
  leadDoNotContact,
  leadEmail,
  leadPhone,
  mailtoHref,
  smsHref,
  telHref,
} from '../lib/lead-board';
import {
  followUpSteps,
  loadMySequences,
  sequenceIsDue,
  type FollowUpSequence,
} from '../lib/followup-sequences';
import { leadEventTypeLabel, type LeadEvent } from '../lib/lead-events';
import {
  forYouFundDealLine,
  loadForYouMatches,
  loadMyFundAnswers,
  loadRecentLeadEvents,
  type ForYouFundAnswer,
  type ForYouMatches,
} from '../lib/for-you';

// Slice 186 — the For You feed: one personal feed built ONLY
// from the signed-in wholesaler's own data, plus the public
// published deals every member can already see on /deals.
// Four sections, each read live from its existing store:
//   1. Deals matching your buy box — published deals matched
//      with the ONE shared definition (lib/match-buy-box.ts
//      dealMatchesBuyBox, the same rules Slice 146's match
//      alerts run), against the member's own PUBLISHED buy
//      box, newest first.
//   2. Recent activity on your leads — the newest
//      lead_events across the member's own leads (the Slice
//      178 timeline store), in the timeline's own words.
//   3. Follow-ups due today — the member's own sequences due
//      today or earlier (Slice 178), with COMPOSE LINKS ONLY:
//      Text / Email / Call open the member's own apps; the
//      platform sends nothing. Mark done / skip / stop live
//      in Follow-ups Due, one door away. A do-not-contact
//      lead gets no compose links — the same fence as
//      Follow-ups Due, in words.
//   4. Fund answers — the Slice 176 shares the member sent
//      that a fund has answered, with the deal's live state.
//
// HONEST EMPTY STATES: a section with nothing in it teaches
// the next step instead of showing a blank. A member with
// no data at all gets the guided start at the top. No count
// of any other member's activity appears anywhere; the only
// numbers on this page are the member's own real rows
// (prices and dates they or the marketplace recorded).

const card: React.CSSProperties = {
  background: '#1e293b', borderRadius: 12, padding: 16, marginTop: 16,
};
const rowCard: React.CSSProperties = {
  background: '#0f172a', border: '1px solid #334155',
  borderRadius: 10, padding: 12, marginTop: 10, listStyle: 'none',
};
const actionBtn: React.CSSProperties = {
  display: 'inline-block', fontSize: 13, fontWeight: 600, textDecoration: 'none',
  background: '#065f46', color: '#fff', borderRadius: 8, padding: '7px 12px',
};
const doorBtn: React.CSSProperties = {
  display: 'inline-block', fontSize: 13, fontWeight: 700,
  background: 'rgba(148,163,184,0.12)', color: '#fff', border: '1px solid rgba(148,163,184,0.35)',
  borderRadius: 999, padding: '8px 14px', cursor: 'pointer',
};
const muted: React.CSSProperties = { fontSize: 13.5, color: '#94a3b8' };

function money(v: number | null | undefined): string | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return `$${Math.round(v).toLocaleString('en-US')}`;
}

function dateLabel(raw: string | null | undefined): string {
  if (!raw) return '';
  const d = new Date(raw.length <= 10 ? `${raw}T12:00:00` : raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function placeLine(parts: (string | null | undefined)[]): string {
  return parts.map((p) => (p || '').trim()).filter(Boolean).join(', ');
}

interface DueItem {
  seq: FollowUpSequence;
  lead: Lead;
}

export default function ForYouFeed({
  userId,
  onNavigate,
}: {
  userId: string;
  onNavigate: (view: string) => void;
}) {
  const [identity, setIdentity] = useState<OutreachIdentity | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [sequences, setSequences] = useState<FollowUpSequence[]>([]);
  const [matches, setMatches] = useState<ForYouMatches | null>(null);
  const [events, setEvents] = useState<LeadEvent[]>([]);
  const [answers, setAnswers] = useState<ForYouFundAnswer[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');

  const todayISO = new Date().toISOString().slice(0, 10);

  const refresh = useCallback(async () => {
    try {
      const [rows, seqs, m, evs, ans] = await Promise.all([
        loadLeads(userId),
        loadMySequences(userId),
        loadForYouMatches(userId),
        loadRecentLeadEvents(userId),
        loadMyFundAnswers(userId),
      ]);
      setLeads(rows || []);
      setSequences(seqs);
      setMatches(m);
      setEvents(evs);
      setAnswers(ans);
      setLoaded(true);
    } catch {
      setLoadError('Your feed did not load — check your connection and reload this page.');
      setLoaded(true);
    }
  }, [userId]);

  useEffect(() => {
    loadOutreachIdentity(userId).then(setIdentity).catch(() => {});
    void refresh();
  }, [userId, refresh]);

  const idn = identity || EMPTY_IDENTITY;
  const steps = followUpSteps();
  const leadById = new Map(leads.filter((l) => l.id).map((l) => [l.id as string, l]));
  const due: DueItem[] = sequences
    .filter((s) => s.status === 'active' && leadById.has(s.lead_id) && sequenceIsDue(s, todayISO))
    .map((s) => ({ seq: s, lead: leadById.get(s.lead_id) as Lead }))
    .sort((a, b) => (a.seq.next_due || '').localeCompare(b.seq.next_due || ''));

  const hasAnyData =
    leads.length > 0 ||
    (matches !== null && matches.boxState !== 'none') ||
    events.length > 0 ||
    answers.length > 0 ||
    sequences.length > 0;

  const mergedFor = (lead: Lead, stepIndex: number): string => {
    const step = steps[stepIndex];
    if (!step) return '';
    return stripUnfilledMergeFields(
      mergeTemplate(step.body, {
        name: lead.owner_name || '{name}',
        you: idn.name || '{you}',
        biz: idn.company || '{biz}',
        city: lead.city || '{city}',
        address: lead.property_address || '{address}',
      }),
    );
  };

  const renderDueItem = (item: DueItem) => {
    const { seq, lead } = item;
    const step = steps[seq.current_step];
    if (!step) return null;
    const dnc = leadDoNotContact(lead);
    const phone = leadPhone(lead);
    const email = leadEmail(lead);
    const merged = mergedFor(lead, seq.current_step);
    const overdue = seq.next_due && seq.next_due < todayISO;
    const sms = !dnc && phone ? smsHref(phone, merged) : null;
    const mail = !dnc && email ? mailtoHref(email, `Following up — ${lead.property_address || 'your property'}`, merged) : null;
    const tel = !dnc && phone ? telHref(phone) : null;
    return (
      <li key={seq.id} style={{ ...rowCard, border: `1px solid ${overdue ? '#b45309' : '#334155'}` }}>
        <div style={{ fontSize: 14.5, fontWeight: 700 }}>
          {lead.owner_name?.trim() || 'Owner name not recorded yet'}
          {lead.property_address ? ` — ${lead.property_address}` : ''}
        </div>
        <div style={{ fontSize: 13, color: overdue ? '#fbbf24' : '#94a3b8', marginTop: 2 }}>
          Step {seq.current_step + 1} of {steps.length} — {step.label} ·{' '}
          {overdue ? `Overdue — was due ${seq.next_due}` : 'Due today'}
        </div>
        {dnc ? (
          <p style={{ fontSize: 13, color: '#fca5a5', margin: '8px 0 0' }}>
            🚫 Do not contact — no call, text, or email actions for this lead. Work it from Follow-ups Due to
            close the sequence out.
          </p>
        ) : (
          <>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 0', whiteSpace: 'pre-wrap' }}>{merged}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              {sms && <a href={sms} style={actionBtn}>💬 Text</a>}
              {mail && <a href={mail} style={actionBtn}>✉️ Email</a>}
              {tel && <a href={tel} style={actionBtn}>📞 Call</a>}
              {!phone && !email && (
                <span style={{ fontSize: 13, color: '#fbbf24' }}>
                  No phone or email on this lead yet — skip-trace it from the Pipeline Board.
                </span>
              )}
            </div>
          </>
        )}
      </li>
    );
  };

  return (
    <div>
      <section style={{ ...card, marginTop: 0, background: 'linear-gradient(135deg, #064e3b 0%, #0b2e26 55%, #0b1220 100%)', border: '1px solid rgba(16,185,129,0.35)' }}>
        <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>✨ For You</h2>
        <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: 0, maxWidth: 760 }}>
          This feed is built from your own buy box, your own leads, and your own deals — it changes when your
          data changes. The deals in it are the public listings every member can see on the deals board,
          matched against your buy box. Nothing here comes from another member&apos;s private records, and
          nothing is added to fill the page: a section with nothing in it tells you the step that fills it.
        </p>
      </section>

      {loadError && <p style={{ fontSize: 13.5, color: '#fca5a5' }}>{loadError}</p>}
      {!loaded ? (
        <p style={{ ...muted, marginTop: 16 }}>Loading your feed…</p>
      ) : (
        <>
          {!hasAnyData && (
            <section style={card}>
              <h2 style={{ margin: '0 0 4px', fontSize: 17 }}>Start here — your feed fills itself</h2>
              <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '0 0 10px' }}>
                There is nothing in your feed yet because there is nothing of yours for it to read. Work the
                First Deal Path on your dashboard to land your first lead, publish a buy box so matching
                deals can find you, and this page becomes your morning brief — your matches, your
                follow-ups, your fund answers, in one place.
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => onNavigate('dashboard')} style={doorBtn}>
                  🏠 Open the First Deal Path
                </button>
                <button type="button" onClick={() => onNavigate('cashbuyers')} style={doorBtn}>
                  💰 Publish a buy box
                </button>
                <button type="button" onClick={() => onNavigate('leads')} style={doorBtn}>
                  🏘️ Add your first lead
                </button>
              </div>
            </section>
          )}

          {/* Section 1 — deals matching your buy box */}
          <section style={card}>
            <h2 style={{ margin: '0 0 4px', fontSize: 17 }}>🏠 Deals matching your buy box</h2>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '0 0 6px' }}>
              Published deals that fit the buy box you published, newest first — matched by the same rules
              the match alerts use. Your own listings are not shown here; they are not news to you.
            </p>
            {matches === null ? (
              <p style={muted}>Loading your matches…</p>
            ) : matches.boxState === 'none' ? (
              <p style={muted}>
                You have not set up a buy box yet. Publish a buy box and matching deals will land here.{' '}
                <button type="button" onClick={() => onNavigate('cashbuyers')} style={{ ...doorBtn, padding: '4px 10px', fontSize: 12.5 }}>
                  Set up my buy box
                </button>
              </p>
            ) : matches.boxState === 'unpublished' ? (
              <p style={muted}>
                Your buy box is saved but not published yet, and matches only run against a published box —
                the same rule the match alerts follow. Publish it and matching deals will land here.{' '}
                <button type="button" onClick={() => onNavigate('cashbuyers')} style={{ ...doorBtn, padding: '4px 10px', fontSize: 12.5 }}>
                  Publish my buy box
                </button>
              </p>
            ) : matches.deals.length === 0 ? (
              <p style={muted}>
                No published deal fits your buy box right now. That is a true empty, not a broken feed — new
                deals are published by members as they land, and widening a market or price range on your
                buy box widens what can match.{' '}
                <a href="/deals" style={{ color: '#7dd3fc' }}>Browse all published deals</a>
              </p>
            ) : (
              <>
                {matches.boxEmpty && (
                  <p style={{ fontSize: 13, color: '#fbbf24', margin: '0 0 4px' }}>
                    Heads up: your buy box has no criteria set, so it matches every published deal. Add
                    markets, property types, or a price range and this list becomes your list.
                  </p>
                )}
                <ul style={{ margin: 0, padding: 0 }}>
                  {matches.deals.map((d) => {
                    const price = money(d.asking_price);
                    const place = placeLine([d.city, d.state]);
                    return (
                      <li key={d.id} style={rowCard}>
                        <div style={{ fontSize: 14.5, fontWeight: 700 }}>
                          <a href={`/deals/${d.id}`} style={{ color: '#fff', textDecoration: 'none' }}>
                            {place || 'Location not stated'}{d.zip ? ` ${d.zip}` : ''}
                          </a>
                          {d.status && d.status !== 'Active' && (
                            <span style={{ fontSize: 12, color: '#fbbf24', marginLeft: 8 }}>{d.status}</span>
                          )}
                        </div>
                        <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 2 }}>
                          {placeLine([d.county ? `${d.county} County` : null, d.property_type, d.condition])}
                          {price ? ` · Asking ${price}` : ''}
                          {d.created_at ? ` · Published ${dateLabel(d.created_at)}` : ''}
                        </div>
                        <div style={{ marginTop: 6 }}>
                          <a href={`/deals/${d.id}`} style={{ fontSize: 13, color: '#7dd3fc' }}>
                            Open the deal →
                          </a>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>

          {/* Section 2 — recent activity on your leads */}
          <section style={card}>
            <h2 style={{ margin: '0 0 4px', fontSize: 17 }}>🕘 Recent activity on your leads</h2>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '0 0 6px' }}>
              The newest entries on your leads&apos; activity timelines — public-record events you logged and
              follow-up steps you worked — newest first. Each lead&apos;s full timeline lives on its card.
            </p>
            {events.length === 0 ? (
              <p style={muted}>
                No activity has been recorded on your leads yet. Events land here when you log one from the
                Dead Lead Watch or work a follow-up step — and each one also shows on that lead&apos;s own
                timeline.{' '}
                <button type="button" onClick={() => onNavigate('board')} style={{ ...doorBtn, padding: '4px 10px', fontSize: 12.5 }}>
                  Open the Pipeline Board
                </button>
              </p>
            ) : (
              <ul style={{ margin: 0, padding: 0 }}>
                {events.map((ev) => {
                  const lead = leadById.get(ev.lead_id);
                  const leadName = lead
                    ? lead.owner_name?.trim() || lead.property_address || 'A lead of yours'
                    : 'A lead of yours';
                  return (
                    <li key={ev.id} style={rowCard}>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>
                        {leadName}
                        {lead?.property_address && lead.owner_name?.trim() ? (
                          <span style={{ fontWeight: 400, color: '#cbd5e1' }}> — {lead.property_address}</span>
                        ) : null}
                      </div>
                      <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 2 }}>
                        {dateLabel(ev.event_date || ev.created_at)} · {leadEventTypeLabel(ev.event_type)}
                        {ev.notes ? ` — ${ev.notes}` : ''}
                        {ev.source_url && (
                          <>
                            {' '}
                            <a href={ev.source_url} target="_blank" rel="noreferrer" style={{ color: '#7dd3fc' }}>
                              Source
                            </a>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Section 3 — follow-ups due today */}
          <section style={card}>
            <h2 style={{ margin: '0 0 4px', fontSize: 17 }}>⏰ Follow-ups due today</h2>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '0 0 6px' }}>
              The follow-up steps your sequences owe today or earlier, in the Scripts desk&apos;s wording,
              filled in with each lead&apos;s facts and your saved outreach identity. The buttons open your
              own apps with the message ready — the platform never sends for you. Mark a step done, skip it,
              or stop a sequence from Follow-ups Due.
            </p>
            {due.length === 0 ? (
              <p style={muted}>
                Nothing is due today. Start a follow-up sequence from a lead&apos;s card on the Pipeline
                Board and its steps will land here on their days.
              </p>
            ) : (
              <>
                <ul style={{ margin: 0, padding: 0 }}>
                  {due.slice(0, 5).map(renderDueItem)}
                </ul>
                <div style={{ marginTop: 10 }}>
                  <button type="button" onClick={() => onNavigate('followups')} style={doorBtn}>
                    ⏰ Open Follow-ups Due
                  </button>
                </div>
              </>
            )}
          </section>

          {/* Section 4 — fund answers */}
          <section style={card}>
            <h2 style={{ margin: '0 0 4px', fontSize: 17 }}>🏦 Fund answers on your deals</h2>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '0 0 6px' }}>
              When a fund answers a deal you sent it — Interested or Passed — the answer lands here, read
              live from the share itself, with the deal&apos;s state as it stands now. A share a fund has
              not answered yet does not appear; there is no “viewed” state, because nothing here can prove
              a fund looked.
            </p>
            {answers.length === 0 ? (
              <p style={muted}>
                No fund has answered a deal of yours yet. Send one of your published deals to a fund from the
                Find Buyers panel on the Acquisition Desk and its answer will land here.{' '}
                <a href="/acquire" style={{ color: '#7dd3fc' }}>Open the Acquisition Desk</a>
              </p>
            ) : (
              <ul style={{ margin: 0, padding: 0 }}>
                {answers.map((a) => {
                  const deal = a.shareWithDeal.deal;
                  const place = deal ? placeLine([deal.city, deal.state]) : '';
                  const price = deal ? money(deal.asking_price) : null;
                  return (
                    <li key={a.share.id} style={rowCard}>
                      <div style={{ fontSize: 14.5, fontWeight: 700 }}>
                        {a.share.fund_label}
                        <span
                          style={{
                            fontSize: 12.5, marginLeft: 8,
                            color: a.share.fund_interest === 'interested' ? '#6ee7b7' : '#fca5a5',
                          }}
                        >
                          {a.share.fund_interest === 'interested' ? 'Interested' : 'Passed'}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 2 }}>
                        {place ? `${place}${deal?.zip ? ` ${deal.zip}` : ''} · ` : ''}
                        {deal?.property_type ? `${deal.property_type} · ` : ''}
                        {price ? `Asking ${price} · ` : ''}
                        {forYouFundDealLine(a)}
                        {a.share.fund_responded_at ? ` Answered ${dateLabel(a.share.fund_responded_at)}.` : ''}
                      </div>
                      {deal && (
                        <div style={{ marginTop: 6 }}>
                          <a href={`/deals/${deal.id}`} style={{ fontSize: 13, color: '#7dd3fc' }}>
                            Open the deal →
                          </a>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
