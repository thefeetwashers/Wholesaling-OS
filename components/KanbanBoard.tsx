'use client';

import { useEffect, useMemo, useState } from 'react';
import { loadLeads, updateLeadFields, LEAD_STATUSES, type Lead, type LeadStatus } from '../lib/leads';
import { LEAD_STATUS_LABELS, LEAD_TABS, leadCategories } from '../lib/lead-board';
import { loadOutreachIdentity, type OutreachIdentity } from '../lib/outreach-identity';
import LeadCard from './LeadCard';
import OutreachIdentityCard from './OutreachIdentityCard';
import GoogleSkipTraceModal from './GoogleSkipTraceModal';

// Slice 78 — kanban pipeline board. The columns are the platform's
// real lead statuses, in pipeline order; a card is the wholesaler's
// own lead. Dragging a card (or tapping its ← → buttons — the
// reliable path on phones) writes the new status through the same
// owner-fenced update the lead editor uses, then the board reloads
// from the database. Nothing here is a second copy of the data:
// the board is a view of the leads table, not a store beside it.
//
// Slice 160 — the board rebuilt for a beginner. Cards are rich
// now (components/LeadCard.tsx): address, owner name, tap-to-call
// phone, email, distress / probate badge, county, probate case
// number, the day the lead arrived, and a plain "Next step:" line
// from lib/lead-board.ts. Tabs across the top filter by the lead
// types the data actually carries (lib/lead-board.ts LEAD_TABS —
// every distress tag in the taxonomy, probate, seller-page and
// field-capture lanes; there is NO Evictions tab because no
// eviction field exists anywhere in the lead record). The
// outreach identity card at the top saves the company name /
// name / phone / email the cards' Text and Email compose links
// write into the first message. Skip-trace opens the same
// Google Lookup modal Leads uses, saving onto owner_phone /
// owner_email exactly as Leads saves it.
//
// Slice 161 — cards now list EVERY phone number on the lead
// with per-number Call / Text and add / remove through the
// same updateLeadFields (see LeadCard), and the explainer
// links to the First Deal Path on the dashboard.

export default function KanbanBoard({ userId, onOpenPath, onOpenCounties }: { userId: string; onOpenPath?: () => void; onOpenCounties?: () => void }) {
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [identity, setIdentity] = useState<OutreachIdentity | null>(null);
  const [tab, setTab] = useState('all');
  const [dragId, setDragId] = useState<string | null>(null);
  const [skipTarget, setSkipTarget] = useState<Lead | null>(null);
  const [error, setError] = useState('');
  // Slice 163 (G-DATA-3): a failed lead load is its own state —
  // never silently an empty board (which reads as data loss).
  const [loadError, setLoadError] = useState('');

  const todayISO = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const refresh = () => {
    loadLeads(userId)
      .then((rows) => { setLeads(rows || []); setLoadError(''); })
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : 'the load failed'));
  };
  useEffect(refresh, [userId]);
  useEffect(() => {
    let live = true;
    loadOutreachIdentity(userId).then((id) => { if (live) setIdentity(id); }).catch(() => {});
    return () => { live = false; };
  }, [userId]);

  // Slice 161 — a card edited its own lead (a phone number
  // added or removed on the card): swap the updated row into
  // local state, the same pattern the skip-trace save uses.
  const onLeadUpdated = (updated: Lead) => {
    setLeads((prev) => (prev || []).map((x) => (x.id === updated.id ? updated : x)));
  };

  const move = async (lead: Lead, status: LeadStatus) => {
    if (!lead.id || lead.status === status) return;
    setError('');
    try {
      await updateLeadFields(userId, lead.id, { status });
      refresh();
    } catch {
      setError('That move did not save — check your connection and try again. The board still shows the saved state.');
    }
  };

  if (!leads) {
    if (loadError) {
      return (
        <p style={{ fontSize: 14, color: '#fca5a5' }}>
          Your leads could not load — {loadError}. Refresh to try again; nothing was deleted.
        </p>
      );
    }
    return <p style={{ fontSize: 14, color: '#94a3b8' }}>Loading your pipeline…</p>;
  }

  const counts = new Map<string, number>();
  counts.set('all', leads.length);
  for (const l of leads) {
    for (const c of leadCategories(l)) counts.set(c, (counts.get(c) || 0) + 1);
  }
  const visible = tab === 'all' ? leads : leads.filter((l) => leadCategories(l).includes(tab));
  const activeTabLabel = LEAD_TABS.find((t) => t.key === tab)?.label || 'All leads';

  const colStyle: React.CSSProperties = {
    background: '#0f172a', border: '1px solid #334155', borderRadius: 10, padding: 10,
    minWidth: 250, flex: '1 1 250px',
  };
  const cardStyle: React.CSSProperties = {
    background: '#1e293b', border: '1px solid #475569', borderRadius: 8, padding: 10, marginTop: 8,
  };
  const moveBtn: React.CSSProperties = {
    background: '#334155', color: '#e2e8f0', border: 'none', borderRadius: 6,
    padding: '2px 8px', cursor: 'pointer', fontSize: 12.5,
  };
  const tabBtn = (active: boolean): React.CSSProperties => ({
    fontSize: 13, fontWeight: active ? 700 : 500, cursor: 'pointer',
    background: active ? '#065f46' : '#1e293b', color: active ? '#fff' : '#cbd5e1',
    border: '1px solid #334155', borderRadius: 999, padding: '6px 12px',
  });

  return (
    <section>
      <h2>📋 Pipeline Board</h2>
      {loadError && (
        <p style={{ fontSize: 13.5, color: '#fca5a5' }}>
          Your leads could not load — {loadError}. Refresh to try again; nothing was deleted.
        </p>
      )}
      <p style={{ fontSize: 13.5, color: '#cbd5e1', maxWidth: 760 }}>
        <strong>How this board works:</strong> every lead you own sits in a column by stage — New, Contacted,
        Qualified, Under Contract, Assigned, Closed, Dead. Each card shows the owner&apos;s name, phone, and
        email when you have them, and a plain <strong>Next step</strong> line telling you what to do with that
        lead. Tap Call, Text, or Email on a card to reach out from your own phone — the message is already
        written with your company name. Drag a card, or use its arrow buttons, when a lead moves to the next
        stage — the new stage saves to the same lead record your Leads list edits.
        {onOpenPath && (
          <>
            {' '}New to this?{' '}
            <button
              type="button"
              onClick={onOpenPath}
              style={{ background: 'none', border: 'none', color: '#7dd3fc', cursor: 'pointer', fontSize: 13.5, padding: 0, textDecoration: 'underline' }}
            >
              Follow the First Deal Path
            </button>{' '}
            — it walks you from your first lead to a closed deal, step by step.
          </>
        )}
      </p>

      <OutreachIdentityCard userId={userId} onSaved={setIdentity} />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '4px 0 14px' }} role="tablist" aria-label="Lead types">
        {LEAD_TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} style={tabBtn(tab === t.key)} onClick={() => setTab(t.key)}>
            {t.label} · {counts.get(t.key) || 0}
          </button>
        ))}
      </div>

      {error && <p style={{ fontSize: 13.5, color: '#fca5a5' }}>{error}</p>}
      <div style={{ display: 'flex', gap: 10, overflowX: 'auto', alignItems: 'flex-start', paddingBottom: 8 }}>
        {LEAD_STATUSES.map((status, idx) => {
          const cards = visible.filter((l) => l.status === status);
          return (
            <div
              key={status}
              style={{ ...colStyle, opacity: status === 'dead' ? 0.8 : 1 }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const lead = leads.find((l) => l.id === dragId);
                if (lead) void move(lead, status);
                setDragId(null);
              }}
            >
              <strong style={{ fontSize: 13.5 }}>{LEAD_STATUS_LABELS[status]} · {cards.length}</strong>
              {cards.length === 0 && (
                <p style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 8 }}>
                  {tab === 'all' ? 'No leads here.' : `No ${activeTabLabel} leads here.`}
                </p>
              )}
              {cards.map((lead) => (
                <div
                  key={lead.id}
                  style={cardStyle}
                  draggable
                  onDragStart={() => setDragId(lead.id || null)}
                  onDragEnd={() => setDragId(null)}
                >
                  <LeadCard
                    lead={lead}
                    identity={identity}
                    todayISO={todayISO}
                    onSkipTrace={setSkipTarget}
                    userId={userId}
                    onLeadUpdated={onLeadUpdated}
                    onOpenCounties={onOpenCounties}
                    footer={
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
                        <button
                          type="button"
                          style={{ ...moveBtn, visibility: idx === 0 ? 'hidden' : 'visible' }}
                          onClick={() => void move(lead, LEAD_STATUSES[idx - 1])}
                          aria-label={`Move ${lead.property_address} back to ${LEAD_STATUS_LABELS[LEAD_STATUSES[idx - 1]]}`}
                        >← {LEAD_STATUS_LABELS[LEAD_STATUSES[idx - 1]]}</button>
                        <button
                          type="button"
                          style={{ ...moveBtn, visibility: idx === LEAD_STATUSES.length - 1 ? 'hidden' : 'visible' }}
                          onClick={() => void move(lead, LEAD_STATUSES[idx + 1])}
                          aria-label={`Move ${lead.property_address} forward to ${LEAD_STATUS_LABELS[LEAD_STATUSES[idx + 1]]}`}
                        >{LEAD_STATUS_LABELS[LEAD_STATUSES[idx + 1]]} →</button>
                      </div>
                    }
                  />
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {skipTarget && (
        <GoogleSkipTraceModal
          target={{ kind: 'lead', leadId: skipTarget.id || '' }}
          ownerName={skipTarget.owner_name || ''}
          propertyAddress={skipTarget.property_address || ''}
          cityState={skipTarget.county || ''}
          currentPhone={skipTarget.owner_phone || null}
          currentEmail={skipTarget.owner_email || null}
          onSave={async (phone, email) => {
            await updateLeadFields(userId, skipTarget.id || '', { owner_phone: phone, owner_email: email });
            setLeads((prev) =>
              (prev || []).map((x) =>
                x.id === skipTarget.id ? { ...x, owner_phone: phone, owner_email: email } : x,
              ),
            );
            setSkipTarget((prev) => (prev ? { ...prev, owner_phone: phone, owner_email: email } : prev));
          }}
          onClose={() => setSkipTarget(null)}
        />
      )}
    </section>
  );
}
