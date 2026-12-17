import { supabase, supabaseConfigured } from './supabase';
import { LEAD_EVENT_TYPES } from './watchlist';

// Slice 178 — the reader public.lead_events never had. The
// table has existed since schema v2 (columns per the live
// baseline, supabase/baseline/live-schema-baseline-2026-12-16.md:
// id, owner_id, lead_id, event_type, event_date, source_url,
// notes, created_at; event_type CHECK is exactly foreclosure,
// eviction, lien, code_violation, other), and its only writer
// was lib/watchlist.ts logEventAndResurrect (Slice 47, from
// DeadLeadWatch) — the journey audit's orphan write W3: rows
// went in and no surface ever read them back. This lib is
// that read, plus the one insert helper the follow-up
// sequences (lib/followup-sequences.ts) write their history
// through, so every event on a lead — public-record events
// and sequence steps alike — lands in the same store and
// shows on the same timeline (components/LeadActivity.tsx).
//
// Every read and write is fenced twice: .eq('owner_id',
// userId) AND .eq('lead_id', leadId), on top of the table's
// "owners manage own lead events" RLS policy.

export interface LeadEvent {
  id: string;
  owner_id: string;
  lead_id: string;
  event_type: string;
  event_date: string | null;
  source_url: string | null;
  notes: string | null;
  created_at: string;
}

// Plain words for the event types the live CHECK can hold.
// The labels are lib/watchlist.ts LEAD_EVENT_TYPES — the same
// words DeadLeadWatch offers when the event is logged, so the
// timeline never renames what the wholesaler picked. A type
// outside that list (the CHECK makes one unlikely, but a raw
// value must never be hidden) renders as its raw word.
export function leadEventTypeLabel(eventType: string): string {
  const known = LEAD_EVENT_TYPES.find((t) => t.key === eventType);
  if (known) return known.label;
  if (eventType === 'other') return 'Event';
  return eventType;
}

// Newest first: by the event's own date when it carries one,
// then by when the row was recorded.
export async function loadLeadEvents(userId: string, leadId: string): Promise<LeadEvent[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('lead_events')
    .select('id, owner_id, lead_id, event_type, event_date, source_url, notes, created_at')
    .eq('owner_id', userId)
    .eq('lead_id', leadId)
    .order('event_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data || []) as LeadEvent[];
}

// The sequence history writer. event_type is 'other' — the
// only value the live lead_events CHECK offers for a
// follow-up step — and the words live in notes, exactly the
// shape the timeline renders. event_date is the day the
// thing happened (today, passed in by the caller so the lib
// stays clock-free in tests of the pure helpers).
export async function insertLeadEvent(
  userId: string,
  leadId: string,
  eventType: string,
  notes: string,
  eventDateISO: string,
): Promise<void> {
  if (!supabaseConfigured || !supabase) throw new Error('Office is not connected.');
  const { error } = await supabase.from('lead_events').insert({
    owner_id: userId,
    lead_id: leadId,
    event_type: eventType,
    event_date: eventDateISO,
    notes: notes || null,
  });
  if (error) throw error;
}
