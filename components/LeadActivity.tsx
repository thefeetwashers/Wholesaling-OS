'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Lead } from '../lib/leads';
import { leadDoNotContact } from '../lib/lead-board';
import { loadLeadEvents, leadEventTypeLabel, type LeadEvent } from '../lib/lead-events';
import {
  followUpSteps,
  loadActiveSequenceForLead,
  sequenceStartRefusal,
  startFollowUpSequence,
  stopFollowUpSequence,
  type FollowUpSequence,
} from '../lib/followup-sequences';

// Slice 178 — the lead's own activity, on the lead's own
// card. Two halves:
//
// (1) THE TIMELINE — the first reader public.lead_events has
// ever had (journey audit orphan write W3). Collapsed until
// opened; opening loads that lead's events only, fenced by
// owner + lead in lib/lead-events.ts, newest first. Known
// event types render under the same plain words DeadLeadWatch
// offered when they were logged; an unknown type renders as
// its raw word — nothing is hidden. A lead with no events
// says so honestly: "No activity recorded yet."
//
// (2) THE FOLLOW-UP SEQUENCE PANEL — start the Scripts
// desk's follow-up drip on this lead, see the running step
// and its stored due date, or stop the sequence. Starting is
// refused for do-not-contact and dead leads (the lib fence,
// spoken in words). Steps are worked from the Follow-ups
// Due view; this panel is the door and the status line.
// Starting / stopping mirrors the next due date onto the
// lead's follow_up_date through the lib, and the parent is
// told through onLeadUpdated so the card's Next step line
// stays true.
//
// Nothing here sends anything: there is no compose action
// in this component at all.

const toggleBtn: React.CSSProperties = {
  background: 'none', border: '1px solid #475569', color: '#e2e8f0', borderRadius: 6,
  padding: '3px 10px', cursor: 'pointer', fontSize: 12.5, fontWeight: 600,
};
const smallBtn: React.CSSProperties = {
  display: 'inline-block', fontSize: 12, fontWeight: 600, textDecoration: 'none',
  background: '#065f46', color: '#fff', borderRadius: 6, padding: '3px 9px', border: 'none', cursor: 'pointer',
};
const altBtn: React.CSSProperties = { ...smallBtn, background: '#334155', color: '#e2e8f0' };

function eventDateLabel(ev: LeadEvent): string {
  const raw = ev.event_date || (ev.created_at ? ev.created_at.slice(0, 10) : '');
  if (!raw) return '';
  const d = new Date(`${raw}T12:00:00`);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function LeadActivity({
  lead,
  userId,
  todayISO,
  onLeadUpdated,
}: {
  lead: Lead;
  userId: string;
  todayISO: string;
  onLeadUpdated?: (lead: Lead) => void;
}) {
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState<LeadEvent[] | null>(null);
  const [eventsError, setEventsError] = useState('');
  const [seq, setSeq] = useState<FollowUpSequence | null>(null);
  const [seqLoaded, setSeqLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const refreshSeq = useCallback(async () => {
    if (!lead.id) return;
    const s = await loadActiveSequenceForLead(userId, lead.id).catch(() => null);
    setSeq(s);
    setSeqLoaded(true);
  }, [userId, lead.id]);

  useEffect(() => {
    if (open) void refreshSeq();
  }, [open, refreshSeq]);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next && events === null && lead.id) {
      try {
        setEvents(await loadLeadEvents(userId, lead.id));
      } catch {
        setEventsError('The activity for this lead did not load — check your connection and try again.');
      }
    }
  };

  const start = async () => {
    setBusy(true);
    setMsg('');
    const result = await startFollowUpSequence(userId, lead, todayISO);
    if (result.ok && result.sequence) {
      setSeq(result.sequence);
      setEvents(null);
      if (onLeadUpdated) {
        onLeadUpdated({ ...lead, follow_up_date: result.sequence.next_due || undefined });
      }
      setMsg('Sequence started — work each step from Follow-ups Due in the sidebar.');
    } else {
      setMsg(result.message || 'That start did not save — check your connection and try again.');
    }
    setBusy(false);
  };

  const stop = async () => {
    if (!seq) return;
    setBusy(true);
    setMsg('');
    try {
      await stopFollowUpSequence(userId, lead, seq, todayISO);
      setSeq(null);
      setEvents(null);
      if (onLeadUpdated && lead.follow_up_date && seq.next_due && lead.follow_up_date === seq.next_due) {
        onLeadUpdated({ ...lead, follow_up_date: undefined });
      }
      setMsg('Sequence stopped. It is recorded in the activity below.');
    } catch {
      setMsg('That stop did not save — check your connection and try again.');
    }
    setBusy(false);
  };

  if (!lead.id) return null;
  const steps = followUpSteps();
  const refusal = sequenceStartRefusal(lead);
  const dnc = leadDoNotContact(lead);
  const currentStep = seq ? steps[seq.current_step] : undefined;

  return (
    <div style={{ marginTop: 8 }}>
      <button type="button" onClick={toggle} style={toggleBtn} aria-expanded={open}>
        🕘 Activity &amp; follow-ups {open ? '▾' : '▸'}
      </button>
      {open && (
        <div style={{ marginTop: 8, background: '#0f172a', borderRadius: 8, padding: '9px 10px' }}>
          {/* Follow-up sequence panel */}
          {seqLoaded && (
            <div style={{ fontSize: 13.5 }}>
              {seq && currentStep ? (
                <>
                  <div>
                    <strong>Follow-up sequence running:</strong> step {seq.current_step + 1} of {steps.length} —{' '}
                    {currentStep.label}, due {seq.next_due || '—'}.
                  </div>
                  {dnc && (
                    <p style={{ fontSize: 13, color: '#fca5a5', margin: '6px 0 0' }}>
                      Do not contact — no further steps can be sent to this lead. Stop the sequence to close it out.
                    </p>
                  )}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                    <button type="button" disabled={busy} onClick={stop} style={altBtn}>
                      Stop sequence
                    </button>
                  </div>
                </>
              ) : refusal ? (
                <div style={{ color: '#94a3b8' }}>
                  <strong style={{ color: '#e2e8f0' }}>Follow-up sequence:</strong> {refusal}
                </div>
              ) : (
                <>
                  <div>
                    <strong>Follow-up sequence:</strong> not started. The sequence sends the Scripts desk&apos;s
                    follow-up scripts in order
                    {steps.length > 0 && (
                      <>
                        {' '}
                        ({steps.map((s) => `day ${s.dayOffset}`).join(' and ')}) — you send each one yourself
                        from Follow-ups Due when its day comes; the platform never sends for you.
                      </>
                    )}
                  </div>
                  <div style={{ marginTop: 6 }}>
                    <button type="button" disabled={busy} onClick={start} style={smallBtn}>
                      Start follow-up sequence
                    </button>
                  </div>
                </>
              )}
              {msg && <p style={{ fontSize: 12.5, color: '#94a3b8', margin: '6px 0 0' }}>{msg}</p>}
            </div>
          )}

          {/* Activity timeline */}
          <div style={{ marginTop: 10, borderTop: '1px solid #334155', paddingTop: 8 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: 0.3, color: '#94a3b8' }}>ACTIVITY</div>
            {eventsError ? (
              <p style={{ fontSize: 13, color: '#fca5a5', margin: '6px 0 0' }}>{eventsError}</p>
            ) : events === null ? (
              <p style={{ fontSize: 13, color: '#94a3b8', margin: '6px 0 0' }}>Loading activity…</p>
            ) : events.length === 0 ? (
              <p style={{ fontSize: 13, color: '#94a3b8', margin: '6px 0 0' }}>No activity recorded yet.</p>
            ) : (
              <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0 }}>
                {events.map((ev) => (
                  <li key={ev.id} style={{ fontSize: 13.5, padding: '5px 0', borderBottom: '1px solid #1e293b' }}>
                    <span style={{ color: '#94a3b8' }}>{eventDateLabel(ev)}</span>{' '}
                    <strong>{leadEventTypeLabel(ev.event_type)}</strong>
                    {ev.notes && <span> — {ev.notes}</span>}
                    {ev.source_url && (
                      <>
                        {' '}
                        <a href={ev.source_url} target="_blank" rel="noreferrer" style={{ color: '#7dd3fc' }}>
                          Source
                        </a>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
