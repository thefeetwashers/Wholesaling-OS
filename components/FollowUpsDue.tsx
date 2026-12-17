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
  advanceFollowUpSequence,
  followUpSteps,
  loadMySequences,
  sequenceIsDue,
  stopFollowUpSequence,
  type FollowUpSequence,
} from '../lib/followup-sequences';

// Slice 178 — Follow-ups Due: every sequence step the
// signed-in wholesaler owes today or earlier, across their
// own leads, in one list. Due-ness is computed from the
// sequence row's STORED next_due date only
// (lib/followup-sequences.ts sequenceIsDue) — no cadence is
// promised or inferred here.
//
// Each step shows the Scripts desk wording for that step,
// merged with the lead's own facts and the wholesaler's
// saved outreach identity (the Slice 145 merge + strip, so
// no unfilled {field} ever reaches a seller), and the
// compose actions for it: Text / Email / Call as sms: /
// mailto: / tel: links that open the wholesaler's OWN apps.
// The platform sends nothing — there is no send call in
// this file. "Mark done" means the wholesaler sent it
// themselves: it writes the step's lead_events row (visible
// on the lead's Activity timeline) and advances the
// sequence to its next stored due date; the last step
// completes the sequence and says so. Skip advances the
// same way with a "skipped" event. Stop closes the
// sequence out, also in the timeline.
//
// A lead that has gone do-not-contact since its sequence
// started gets NO compose actions and no Done / Skip —
// only Stop — exactly the boards' fence.

const card: React.CSSProperties = {
  background: '#1e293b', borderRadius: 12, padding: 16, marginTop: 16,
};
const actionBtn: React.CSSProperties = {
  display: 'inline-block', fontSize: 13, fontWeight: 600, textDecoration: 'none',
  background: '#065f46', color: '#fff', borderRadius: 8, padding: '7px 12px',
};
const smallBtn: React.CSSProperties = {
  display: 'inline-block', fontSize: 12.5, fontWeight: 600,
  background: '#065f46', color: '#fff', borderRadius: 6, padding: '4px 10px', border: 'none', cursor: 'pointer',
};
const altBtn: React.CSSProperties = { ...smallBtn, background: '#334155', color: '#e2e8f0' };

interface DueItem {
  seq: FollowUpSequence;
  lead: Lead;
}

export default function FollowUpsDue({ userId }: { userId: string }) {
  const [identity, setIdentity] = useState<OutreachIdentity | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [sequences, setSequences] = useState<FollowUpSequence[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState('');

  const todayISO = new Date().toISOString().slice(0, 10);

  const refresh = useCallback(async () => {
    try {
      const [rows, seqs] = await Promise.all([loadLeads(userId), loadMySequences(userId)]);
      setLeads(rows || []);
      setSequences(seqs);
      setLoaded(true);
    } catch {
      setLoadError('Your follow-ups did not load — check your connection and reload this page.');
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
  const active = sequences.filter((s) => s.status === 'active' && leadById.has(s.lead_id));
  const due: DueItem[] = active
    .filter((s) => sequenceIsDue(s, todayISO))
    .map((s) => ({ seq: s, lead: leadById.get(s.lead_id) as Lead }))
    .sort((a, b) => (a.seq.next_due || '').localeCompare(b.seq.next_due || ''));
  const upcoming: DueItem[] = active
    .filter((s) => !sequenceIsDue(s, todayISO))
    .map((s) => ({ seq: s, lead: leadById.get(s.lead_id) as Lead }))
    .sort((a, b) => (a.seq.next_due || '').localeCompare(b.seq.next_due || ''));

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

  const act = async (item: DueItem, action: 'done' | 'skipped' | 'stop') => {
    setBusyId(item.seq.id);
    setMsg('');
    try {
      if (action === 'stop') {
        await stopFollowUpSequence(userId, item.lead, item.seq, todayISO);
        setMsg('Sequence stopped — it is recorded on the lead\'s activity timeline.');
      } else {
        const wasLast = item.seq.current_step + 1 >= steps.length;
        await advanceFollowUpSequence(userId, item.lead, item.seq, action, todayISO);
        setMsg(
          wasLast
            ? 'That was the last step — the sequence is complete. It is recorded on the lead\'s activity timeline.'
            : `Step marked ${action} — the next step is scheduled. It is recorded on the lead's activity timeline.`,
        );
      }
      await refresh();
    } catch {
      setMsg('That did not save — check your connection and try again.');
    }
    setBusyId('');
  };

  const renderItem = (item: DueItem, isDue: boolean) => {
    const { seq, lead } = item;
    const step = steps[seq.current_step];
    if (!step) return null;
    const dnc = leadDoNotContact(lead);
    const phone = leadPhone(lead);
    const email = leadEmail(lead);
    const merged = mergedFor(lead, seq.current_step);
    const overdue = isDue && seq.next_due && seq.next_due < todayISO;
    const sms = !dnc && phone ? smsHref(phone, merged) : null;
    const mail = !dnc && email ? mailtoHref(email, `Following up — ${lead.property_address || 'your property'}`, merged) : null;
    const tel = !dnc && phone ? telHref(phone) : null;
    return (
      <li
        key={seq.id}
        style={{
          background: '#0f172a', border: `1px solid ${overdue ? '#b45309' : '#334155'}`,
          borderRadius: 10, padding: 12, marginTop: 10, listStyle: 'none',
        }}
      >
        <div style={{ fontSize: 14.5, fontWeight: 700 }}>
          {lead.owner_name?.trim() || 'Owner name not recorded yet'}
          {lead.property_address ? ` — ${lead.property_address}` : ''}
        </div>
        <div style={{ fontSize: 13, color: overdue ? '#fbbf24' : '#94a3b8', marginTop: 2 }}>
          Step {seq.current_step + 1} of {steps.length} — {step.label} ·{' '}
          {isDue ? (overdue ? `Overdue — was due ${seq.next_due}` : 'Due today') : `Due ${seq.next_due}`}
        </div>
        <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '8px 0 0', whiteSpace: 'pre-wrap' }}>{merged}</p>
        {dnc ? (
          <p style={{ fontSize: 13, color: '#fca5a5', margin: '8px 0 0' }}>
            🚫 Do not contact — no call, text, or email actions for this lead. Stop the sequence to close it out.
          </p>
        ) : (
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
        )}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          {!dnc && (
            <button type="button" disabled={busyId === seq.id} onClick={() => act(item, 'done')} style={smallBtn}>
              Mark done — I sent it
            </button>
          )}
          {!dnc && (
            <button type="button" disabled={busyId === seq.id} onClick={() => act(item, 'skipped')} style={altBtn}>
              Skip this step
            </button>
          )}
          <button type="button" disabled={busyId === seq.id} onClick={() => act(item, 'stop')} style={altBtn}>
            Stop sequence
          </button>
        </div>
      </li>
    );
  };

  return (
    <section style={card}>
      <h2 style={{ margin: '0 0 4px', fontSize: 17 }}>⏰ Follow-ups due</h2>
      <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '0 0 6px' }}>
        The follow-up steps your sequences owe today or earlier. Each step is the Scripts desk&apos;s own wording,
        filled in with the lead&apos;s facts and your saved outreach identity. The Text, Email, and Call buttons open
        your own apps with the message ready — the platform never sends for you. When you have sent a step, mark it
        done and the next one schedules itself.
      </p>
      {loadError && <p style={{ fontSize: 13.5, color: '#fca5a5' }}>{loadError}</p>}
      {msg && <p style={{ fontSize: 13.5, color: '#7dd3fc' }}>{msg}</p>}
      {!loaded ? (
        <p style={{ fontSize: 13.5, color: '#94a3b8' }}>Loading your follow-ups…</p>
      ) : due.length === 0 ? (
        <p style={{ fontSize: 13.5, color: '#94a3b8' }}>
          Nothing is due today. Start a follow-up sequence from a lead&apos;s card on the Pipeline Board and its
          steps will land here on their days.
        </p>
      ) : (
        <ul style={{ margin: 0, padding: 0 }}>{due.map((item) => renderItem(item, true))}</ul>
      )}
      {loaded && upcoming.length > 0 && (
        <>
          <h3 style={{ margin: '18px 0 0', fontSize: 14.5 }}>Coming up</h3>
          <ul style={{ margin: 0, padding: 0 }}>{upcoming.map((item) => renderItem(item, false))}</ul>
        </>
      )}
    </section>
  );
}
