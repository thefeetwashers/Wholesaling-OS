import { supabase, supabaseConfigured } from './supabase';
import { SCRIPT_TEMPLATES, type ScriptTemplate } from './scripts-data';
import { leadDoNotContact } from './lead-board';
import type { Lead } from './leads';
import { insertLeadEvent } from './lead-events';

// Slice 178 — follow-up sequences for seller leads. The
// journey audit's remainder: after first contact, nothing in
// the portal told the wholesaler what happens next or when.
// A sequence answers both from data that already exists: the
// STEPS are the Scripts desk's own follow-up scripts
// (lib/scripts-data.ts SCRIPT_TEMPLATES — the templates whose
// labels say "Follow-up drip — day N"), taken in day order;
// each step's DAY OFFSET is parsed out of its own template
// label (falling back to the digits in its key), never
// hard-coded here and never a cadence claim. The intro /
// first-contact templates are NOT steps: a sequence starts
// after first contact, and the desk's follow-up scripts are
// the drip3 (day 3) and drip7 (day 7, "last touch") pair.
// If the desk ever stops carrying a follow-up template, the
// sequence simply has no steps and is not offered.
//
// STATE lives in public.lead_followup_sequences (migration
// 20261217090000, WRITTEN BUT NOT APPLIED — until it lands,
// the loaders below read as "no sequence" and a start
// attempt answers in words that the update is not applied;
// nothing is recorded and no step is claimed scheduled).
// One row holds only the position (current_step, status,
// started_on, next_due): every due date is computed as
// started_on + the step's template offset and STORED on the
// row, so due-ness is read from stored dates only. The row
// mirrors next_due onto leads.follow_up_date (the boards'
// next-step lines already read that column) and clears the
// mirror at the end — only when the lead's date still equals
// the sequence's, so a hand-set date is never wiped.
//
// HISTORY lives in public.lead_events (Slice 178's other
// half): starting, each done / skipped step, completion,
// and stopping each write one event row (event_type 'other'
// — the only value the live CHECK offers — with the words
// in notes), read back by the Lead Activity Timeline.
//
// NOTHING here sends. The due list (components/
// FollowUpsDue.tsx) turns a step into compose links
// (mailto: / sms: / tel:) prefilled from the wholesaler's
// saved outreach identity, exactly like every other outreach
// surface; the wholesaler taps and sends from their own
// apps. Starting is refused on do-not-contact leads
// (leadDoNotContact — do_not_contact or consent_status
// 'opted_out', the boards' exact fence) and on dead leads.

export const FOLLOWUP_SEQUENCE_KEY = 'seller_followup_drip';

export interface FollowUpStep {
  templateKey: string;
  label: string;
  dayOffset: number;
  body: string;
}

// The sequence's steps, derived from the Scripts desk each
// time they are asked for: templates whose key starts with
// 'drip' (the desk's follow-up drip pair), with the offset
// read from the template's own label ("day 3" / "day 7"),
// falling back to the digits in the key. Sorted by offset.
export function followUpSteps(): FollowUpStep[] {
  const steps: FollowUpStep[] = [];
  for (const t of SCRIPT_TEMPLATES as ScriptTemplate[]) {
    if (!t.key.startsWith('drip')) continue;
    const fromLabel = /day\s+(\d+)/i.exec(t.label);
    const fromKey = /(\d+)/.exec(t.key);
    const dayOffset = fromLabel ? Number(fromLabel[1]) : fromKey ? Number(fromKey[1]) : NaN;
    if (!Number.isFinite(dayOffset)) continue;
    steps.push({ templateKey: t.key, label: t.label, dayOffset, body: t.body });
  }
  return steps.sort((a, b) => a.dayOffset - b.dayOffset);
}

export type FollowUpSequenceStatus = 'active' | 'completed' | 'stopped';

export interface FollowUpSequence {
  id: string;
  owner_id: string;
  lead_id: string;
  sequence_key: string;
  current_step: number;
  status: FollowUpSequenceStatus;
  started_on: string;
  next_due: string | null;
  created_at: string;
  updated_at: string;
}

const SEQUENCE_SELECT =
  'id, owner_id, lead_id, sequence_key, current_step, status, started_on, next_due, created_at, updated_at';

function addDaysISO(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// The due date of step `stepIndex` in a sequence started on
// `startedOn`: the start date plus the template's own
// offset. Pure date math over stored values — nothing here
// consults a clock or a cadence promise.
export function stepDueDate(startedOn: string, stepIndex: number): string | null {
  const step = followUpSteps()[stepIndex];
  if (!step) return null;
  return addDaysISO(startedOn, step.dayOffset);
}

// Due-ness, from the stored next_due date only: an active
// sequence whose stored due date is today or earlier is due.
export function sequenceIsDue(seq: FollowUpSequence, todayISO: string): boolean {
  return seq.status === 'active' && Boolean(seq.next_due) && (seq.next_due as string) <= todayISO;
}

// The start fence, in one place so the card panel and any
// future surface refuse identically: do-not-contact leads
// (the boards' exact fence) and dead leads get no sequence.
export function sequenceStartRefusal(lead: Lead): string | null {
  if (leadDoNotContact(lead)) {
    return 'Do not contact — this lead asked not to be contacted, so no follow-up sequence can be started.';
  }
  if (lead.status === 'dead') {
    return 'This lead is marked dead — move it back to New before starting follow-ups.';
  }
  if (!followUpSteps().length) {
    return 'The Scripts desk carries no follow-up scripts to build a sequence from.';
  }
  return null;
}

// The lead's ACTIVE sequence, or null. Pre-migration the
// table does not exist and the read fails — that reads as
// "no sequence", and startFollowUpSequence below is where
// the not-applied truth is spoken.
export async function loadActiveSequenceForLead(
  userId: string,
  leadId: string,
): Promise<FollowUpSequence | null> {
  if (!supabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('lead_followup_sequences')
    .select(SEQUENCE_SELECT)
    .eq('owner_id', userId)
    .eq('lead_id', leadId)
    .eq('status', 'active')
    .maybeSingle();
  if (error) return null;
  return (data as FollowUpSequence) || null;
}

// Every sequence the caller owns (any status), newest first —
// the Follow-ups Due view joins these to the caller's leads.
export async function loadMySequences(userId: string): Promise<FollowUpSequence[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('lead_followup_sequences')
    .select(SEQUENCE_SELECT)
    .eq('owner_id', userId)
    .order('next_due', { ascending: true, nullsFirst: false });
  if (error) return [];
  return (data || []) as FollowUpSequence[];
}

// Mirror the sequence's next due date onto the lead's own
// follow_up_date, so the boards' next-step lines and the
// Today view see the same date the due list works from.
// Clearing passes null and is guarded by the caller to the
// case where the lead's date still equals the sequence's.
async function mirrorLeadFollowUpDate(
  userId: string,
  leadId: string,
  dateOrNull: string | null,
  onlyIfEquals?: string,
): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  let q = supabase
    .from('leads')
    .update({ follow_up_date: dateOrNull })
    .eq('id', leadId)
    .eq('owner_id', userId);
  if (onlyIfEquals) q = q.eq('follow_up_date', onlyIfEquals);
  await q;
}

// One shape, not a discriminated union: this repo compiles
// with strict:false, so boolean-discriminant narrowing does
// not apply — callers check .ok and then read the field
// that branch fills (sequence on success, message on
// refusal), the pattern the rest of the codebase uses.
export interface StartSequenceResult {
  ok: boolean;
  sequence?: FollowUpSequence;
  message?: string;
}

// Start a sequence on the caller's own lead. Refusals, in
// order: the DNC / dead fence (sequenceStartRefusal), a
// sequence already running on this lead, and — spoken
// plainly — the migration not applied yet.
export async function startFollowUpSequence(
  userId: string,
  lead: Lead,
  todayISO: string,
): Promise<StartSequenceResult> {
  if (!supabaseConfigured || !supabase || !lead.id) {
    return { ok: false, message: 'Office is not connected.' };
  }
  const refusal = sequenceStartRefusal(lead);
  if (refusal) return { ok: false, message: refusal };
  const existing = await loadActiveSequenceForLead(userId, lead.id);
  if (existing) {
    return { ok: false, message: 'A follow-up sequence is already running on this lead.' };
  }
  const firstDue = stepDueDate(todayISO, 0);
  if (!firstDue) {
    return { ok: false, message: 'The Scripts desk carries no follow-up scripts to build a sequence from.' };
  }
  const { data, error } = await supabase
    .from('lead_followup_sequences')
    .insert({
      owner_id: userId,
      lead_id: lead.id,
      sequence_key: FOLLOWUP_SEQUENCE_KEY,
      current_step: 0,
      status: 'active',
      started_on: todayISO,
      next_due: firstDue,
    })
    .select(SEQUENCE_SELECT)
    .single();
  if (error || !data) {
    return {
      ok: false,
      message:
        'This did not save. If the follow-up sequence update (Slice 178) has not been applied to the database yet, that is why — nothing was recorded and no step was scheduled.',
    };
  }
  const sequence = data as FollowUpSequence;
  await mirrorLeadFollowUpDate(userId, lead.id, firstDue);
  const steps = followUpSteps();
  await insertLeadEvent(
    userId,
    lead.id,
    'other',
    `Follow-up sequence started — ${steps.length} steps from the Scripts desk; first step (${steps[0].label}) due ${firstDue}.`,
    todayISO,
  );
  return { ok: true, sequence };
}

// Advance after the current step is done or skipped: writes
// the step's event row first, then either schedules the
// next step (next_due = started_on + its template offset,
// mirrored onto the lead) or completes the sequence (the
// event says so, next_due clears, the mirror clears with
// it). The event write and the position write are separate
// calls; if the position write fails after the event lands,
// the timeline still tells the truth about what the
// wholesaler did, and the step stays current to redo.
export async function advanceFollowUpSequence(
  userId: string,
  lead: Lead,
  seq: FollowUpSequence,
  action: 'done' | 'skipped',
  todayISO: string,
): Promise<FollowUpSequence> {
  if (!supabaseConfigured || !supabase || !lead.id) throw new Error('Office is not connected.');
  const steps = followUpSteps();
  const step = steps[seq.current_step];
  if (!step) throw new Error('That sequence has no current step to advance.');
  const verb = action === 'done' ? 'done' : 'skipped';
  await insertLeadEvent(
    userId,
    lead.id,
    'other',
    `Follow-up step ${verb} — ${step.label} (step ${seq.current_step + 1} of ${steps.length}).`,
    todayISO,
  );
  const nextIndex = seq.current_step + 1;
  const finished = nextIndex >= steps.length;
  const nextDue = finished ? null : stepDueDate(seq.started_on, nextIndex);
  const { data, error } = await supabase
    .from('lead_followup_sequences')
    .update({
      current_step: nextIndex,
      status: finished ? 'completed' : 'active',
      next_due: nextDue,
      updated_at: new Date().toISOString(),
    })
    .eq('id', seq.id)
    .eq('owner_id', userId)
    .select(SEQUENCE_SELECT)
    .single();
  if (error) throw error;
  const updated = data as FollowUpSequence;
  if (finished) {
    await insertLeadEvent(
      userId,
      lead.id,
      'other',
      'Follow-up sequence completed — every step in the sequence is done.',
      todayISO,
    );
    if (seq.next_due) await mirrorLeadFollowUpDate(userId, lead.id, null, seq.next_due);
  } else if (nextDue) {
    await mirrorLeadFollowUpDate(userId, lead.id, nextDue);
  }
  return updated;
}

// Stop a running sequence: the event lands in the timeline,
// the row closes as 'stopped', and the mirrored follow-up
// date clears (guarded to the sequence's own date).
export async function stopFollowUpSequence(
  userId: string,
  lead: Lead,
  seq: FollowUpSequence,
  todayISO: string,
): Promise<void> {
  if (!supabaseConfigured || !supabase || !lead.id) throw new Error('Office is not connected.');
  await insertLeadEvent(userId, lead.id, 'other', 'Follow-up sequence stopped.', todayISO);
  const { error } = await supabase
    .from('lead_followup_sequences')
    .update({ status: 'stopped', next_due: null, updated_at: new Date().toISOString() })
    .eq('id', seq.id)
    .eq('owner_id', userId);
  if (error) throw error;
  if (seq.next_due) await mirrorLeadFollowUpDate(userId, lead.id, null, seq.next_due);
}
