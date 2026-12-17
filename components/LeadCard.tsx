'use client';

import { useState, type ReactNode } from 'react';
import type { Lead } from '../lib/leads';
import { updateLeadFields } from '../lib/leads';
import { ageLabel } from '../lib/match';
import type { OutreachIdentity } from '../lib/outreach-identity';
import { EMPTY_IDENTITY } from '../lib/outreach-identity';
import { LeadFindProperty } from './FindProperty';
import LeadActivity from './LeadActivity';
import {
  LEAD_STATUS_LABELS,
  composeOutreach,
  leadAllPhones,
  leadBadge,
  leadDoNotContact,
  leadEmail,
  leadEmailCount,
  leadPhone,
  mailtoHref,
  nextStepForLead,
  smsHref,
  telHref,
  type LeadPhoneEntry,
} from '../lib/lead-board';

// Slice 160 — the rich lead card shared by the Pipeline Board
// and (as LeadRouteRow) the Route Board / Field Capture list.
// Everything on the card comes from the lead record's own
// fields: the property address as stored, the owner's name,
// the best phone and email on the record, the distress /
// probate badge, the pipeline stage in plain words, the
// county, the probate case number, the day the lead arrived,
// and a plain "Next step:" line from lib/lead-board.ts.
// A field the record does not carry is SAID, never filled:
// "No phone yet — skip-trace it", "No email on file",
// "No property address on this lead."
//
// Call / Text / Email are compose links only (tel:, sms:,
// mailto:) — they open the wholesaler's own phone and mail
// apps with the founder's company-voice message already
// written from the saved outreach identity. The platform
// sends nothing. A do-not-contact lead gets NO action links
// at all, only the reason.
//
// Slice 168 — while the lead has NO property address, the
// contact block opens with the Find the Property panel
// (components/FindProperty.tsx LeadFindProperty): the parcel
// variant ("Find the address from this parcel number", the
// number ready to copy) when the record carries a parcel_id,
// the owner-name variant when it carries only a name, the
// appraiser link resolved from the SAME seven verified FL
// presets everything else uses (lib/find-property.ts — no
// new URLs), the Counties desk route when no preset matches,
// and the save-back of the found address (+ parcel) through
// updateLeadFields. The moment an address exists, the panel
// is gone and the card is exactly as it was. The panel is a
// research tool on the wholesaler's own record, not a contact
// action, so do-not-contact gating is untouched by it.
//
// Slice 161 — every number on the record gets its own row:
// the chosen skip-traced number first, then each phones[]
// entry, each with its own Call and Text compose actions.
// "Add another number" appends the typed number to phones[]
// through the same owner-fenced updateLeadFields the board's
// stage moves use; the × on a number removes it from the
// storage it lives in (owner_phone clears to null, a list
// number leaves phones[]). No new columns, and no call log
// is invented — the record has no last-contact field, so
// none is shown. Do-not-contact leads still get NO action
// links: their numbers print as plain text with no buttons,
// no add, and no remove.

const badgeStyle: React.CSSProperties = {
  display: 'inline-block', fontSize: 11.5, fontWeight: 700, letterSpacing: 0.3,
  background: '#7c2d12', color: '#fed7aa', borderRadius: 999, padding: '2px 8px',
};
const statusStyle: React.CSSProperties = {
  display: 'inline-block', fontSize: 11.5, fontWeight: 600,
  background: '#334155', color: '#e2e8f0', borderRadius: 999, padding: '2px 8px',
};
const actionBtn: React.CSSProperties = {
  display: 'inline-block', fontSize: 13, fontWeight: 600, textDecoration: 'none',
  background: '#065f46', color: '#fff', borderRadius: 8, padding: '7px 12px',
};
const actionBtnAlt: React.CSSProperties = { ...actionBtn, background: '#334155', color: '#e2e8f0' };

function arrivedLabel(lead: Lead): string {
  if (!lead.created_at) return '';
  const d = new Date(lead.created_at);
  if (Number.isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const age = ageLabel(lead.created_at);
  return age ? `Arrived ${date} · ${age}` : `Arrived ${date}`;
}

function cityLine(lead: Lead): string {
  const place = [lead.city, lead.state].filter(Boolean).join(', ');
  const withZip = lead.zip ? (place ? `${place} ${lead.zip}` : lead.zip) : place;
  const county = lead.county ? `${lead.county} County` : '';
  return [withZip, county].filter(Boolean).join(' · ');
}

const smallBtn: React.CSSProperties = {
  display: 'inline-block', fontSize: 12, fontWeight: 600, textDecoration: 'none',
  background: '#065f46', color: '#fff', borderRadius: 6, padding: '3px 9px',
};
const removeBtn: React.CSSProperties = {
  background: 'none', border: '1px solid #475569', color: '#fca5a5', borderRadius: 6,
  padding: '2px 7px', cursor: 'pointer', fontSize: 12, lineHeight: 1.4,
};

// The contact + next-step + actions block, shared by the full
// card and the route row so both boards behave identically.
export function LeadContactBlock({
  lead,
  identity,
  todayISO,
  onSkipTrace,
  userId,
  onLeadUpdated,
  onOpenCounties,
}: {
  lead: Lead;
  identity: OutreachIdentity | null;
  todayISO: string;
  onSkipTrace?: (lead: Lead) => void;
  userId?: string;
  onLeadUpdated?: (lead: Lead) => void;
  onOpenCounties?: () => void;
}) {
  const idn = identity || EMPTY_IDENTITY;
  const phone = leadPhone(lead);
  const allPhones = leadAllPhones(lead);
  const email = leadEmail(lead);
  const dnc = leadDoNotContact(lead);
  const { subject, body } = composeOutreach(idn, lead);
  const mail = !dnc && email ? mailtoHref(email, subject, body) : null;
  const extraEmails = leadEmailCount(lead) - (email ? 1 : 0);
  const canEditPhones = Boolean(userId && lead.id && onLeadUpdated);

  const [newNumber, setNewNumber] = useState('');
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneMsg, setPhoneMsg] = useState('');

  const addNumber = async () => {
    const v = newNumber.trim();
    if (!v || !userId || !lead.id || !onLeadUpdated) return;
    if (allPhones.some((e) => e.value === v)) {
      setPhoneMsg('That number is already on this lead.');
      return;
    }
    setPhoneBusy(true);
    setPhoneMsg('');
    try {
      const phones = [...(lead.phones || []), v];
      await updateLeadFields(userId, lead.id, { phones });
      onLeadUpdated({ ...lead, phones });
      setNewNumber('');
      setPhoneMsg('Number saved to this lead.');
    } catch {
      setPhoneMsg('That number did not save — check your connection and try again.');
    }
    setPhoneBusy(false);
  };

  const removeNumber = async (entry: LeadPhoneEntry) => {
    if (!userId || !lead.id || !onLeadUpdated) return;
    setPhoneBusy(true);
    setPhoneMsg('');
    try {
      if (entry.fromList) {
        const phones = (lead.phones || []).filter((p) => (p || '').trim() !== entry.value);
        await updateLeadFields(userId, lead.id, { phones });
        onLeadUpdated({ ...lead, phones });
      } else {
        await updateLeadFields(userId, lead.id, { owner_phone: null });
        onLeadUpdated({ ...lead, owner_phone: null });
      }
    } catch {
      setPhoneMsg('That change did not save — check your connection and try again.');
    }
    setPhoneBusy(false);
  };

  return (
    <div>
      {!(lead.property_address || '').trim() && (
        <LeadFindProperty lead={lead} userId={userId} onLeadUpdated={onLeadUpdated} onOpenCounties={onOpenCounties} />
      )}
      <div style={{ fontSize: 13.5, marginTop: 2 }}>
        👤 {lead.owner_name?.trim() ? <strong>{lead.owner_name}</strong> : <span style={{ color: '#94a3b8' }}>Owner name not recorded yet</span>}
      </div>
      {allPhones.length > 0 ? (
        <div style={{ marginTop: 3 }}>
          {allPhones.map((entry, i) => {
            const tel = !dnc ? telHref(entry.value) : null;
            const sms = !dnc ? smsHref(entry.value, body) : null;
            return (
              <div key={`${entry.value}-${i}`} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 13.5, marginTop: i === 0 ? 0 : 4 }}>
                <span>
                  📞{' '}
                  {tel ? (
                    <a href={tel} style={{ color: '#7dd3fc' }}>{entry.value}</a>
                  ) : (
                    entry.value
                  )}
                  {!entry.fromList && <span style={{ color: '#94a3b8' }}> (skip-traced)</span>}
                </span>
                {!dnc && sms && <a href={sms} style={smallBtn}>💬 Text</a>}
                {!dnc && canEditPhones && (
                  <button
                    type="button"
                    disabled={phoneBusy}
                    onClick={() => removeNumber(entry)}
                    style={removeBtn}
                    aria-label={`Remove ${entry.value} from this lead`}
                    title="Remove this number"
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
          {!dnc && (
            <p style={{ fontSize: 12, color: '#94a3b8', margin: '5px 0 0' }}>
              If the first number is wrong or disconnected, try the next one — remove the bad number so you do not dial it again.
            </p>
          )}
        </div>
      ) : (
        <div style={{ fontSize: 13.5, marginTop: 3 }}>
          <span style={{ color: '#fbbf24' }}>
            No phone yet —{' '}
            {onSkipTrace && !dnc ? (
              <button
                type="button"
                onClick={() => onSkipTrace(lead)}
                style={{ background: 'none', border: 'none', color: '#7dd3fc', cursor: 'pointer', fontSize: 13.5, padding: 0, textDecoration: 'underline' }}
              >
                skip-trace it
              </button>
            ) : (
              'skip-trace it from Leads'
            )}
          </span>
        </div>
      )}
      {!dnc && canEditPhones && (
        <div style={{ marginTop: 6 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              value={newNumber}
              onChange={(e) => setNewNumber(e.target.value)}
              placeholder="Another number for this owner"
              inputMode="tel"
              style={{ fontSize: 13, padding: '5px 8px', borderRadius: 6, border: '1px solid #475569', background: '#0f172a', color: '#e2e8f0', minWidth: 180 }}
              aria-label="Add another phone number for this lead"
            />
            <button
              type="button"
              disabled={phoneBusy || !newNumber.trim()}
              onClick={addNumber}
              style={{ ...smallBtn, border: 'none', cursor: phoneBusy || !newNumber.trim() ? 'not-allowed' : 'pointer', opacity: phoneBusy || !newNumber.trim() ? 0.55 : 1 }}
            >
              Add another number
            </button>
          </div>
          {phoneMsg && <p style={{ fontSize: 12, color: '#94a3b8', margin: '4px 0 0' }}>{phoneMsg}</p>}
        </div>
      )}
      <div style={{ fontSize: 13.5, marginTop: 3 }}>
        {email ? (
          <>
            ✉️{' '}
            {mail ? (
              <a href={mail} style={{ color: '#7dd3fc' }}>{email}</a>
            ) : (
              email
            )}
            {extraEmails > 0 && <span style={{ color: '#94a3b8' }}> (+{extraEmails} more on the lead)</span>}
          </>
        ) : (
          <span style={{ color: '#94a3b8' }}>No email on file</span>
        )}
      </div>
      <div
        style={{
          marginTop: 8, fontSize: 13.5, background: '#0f172a', borderRadius: 8, padding: '7px 9px', color: '#e2e8f0',
        }}
      >
        <strong>Next step:</strong> {nextStepForLead(lead, todayISO)}
      </div>
      {dnc ? (
        <p style={{ fontSize: 13, color: '#fca5a5', margin: '8px 0 0' }}>
          🚫 Do not contact — no call, text, or email buttons for this lead.
        </p>
      ) : (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          {mail && <a href={mail} style={actionBtn}>✉️ Email</a>}
          {!phone && onSkipTrace && (
            <button type="button" onClick={() => onSkipTrace(lead)} style={{ ...actionBtnAlt, border: 'none', cursor: 'pointer' }}>
              🔎 Skip-trace
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function LeadCard({
  lead,
  identity,
  todayISO,
  onSkipTrace,
  footer,
  userId,
  onLeadUpdated,
  onOpenCounties,
}: {
  lead: Lead;
  identity: OutreachIdentity | null;
  todayISO: string;
  onSkipTrace?: (lead: Lead) => void;
  footer?: ReactNode;
  userId?: string;
  onLeadUpdated?: (lead: Lead) => void;
  onOpenCounties?: () => void;
}) {
  const address = (lead.property_address || '').trim();
  const place = cityLine(lead);
  const arrived = arrivedLabel(lead);
  return (
    <div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={badgeStyle}>{leadBadge(lead)}</span>
        <span style={statusStyle}>{LEAD_STATUS_LABELS[lead.status]}</span>
      </div>
      <div style={{ fontSize: 14.5, fontWeight: 700, marginTop: 6 }}>
        {address || <span style={{ color: '#fbbf24' }}>No property address on this lead.</span>}
      </div>
      {place && <div style={{ fontSize: 12.5, color: '#94a3b8' }}>{place}</div>}
      {(lead.probate_case_number || '').trim() && (
        <div style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 2 }}>
          ⚖️ Probate case {lead.probate_case_number}
        </div>
      )}
      {arrived && <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>{arrived}</div>}
      <div style={{ marginTop: 6 }}>
        <LeadContactBlock lead={lead} identity={identity} todayISO={todayISO} onSkipTrace={onSkipTrace} userId={userId} onLeadUpdated={onLeadUpdated} onOpenCounties={onOpenCounties} />
      </div>
      {lead.list_source && (
        <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>via {lead.list_source}</div>
      )}
      {/* Slice 178 — the lead's activity timeline (the first
          reader of public.lead_events) + its follow-up
          sequence panel, on the lead's own card. Renders only
          with a signed-in owner id and a saved lead id. */}
      {userId && lead.id && (
        <LeadActivity lead={lead} userId={userId} todayISO={todayISO} onLeadUpdated={onLeadUpdated} />
      )}
      {footer}
    </div>
  );
}

// The Route Board / Field Capture list row: same facts, same
// next step, same compose actions — plus the drive checkbox.
// A lead with no property address cannot be ticked: there is
// nothing to drive to, and the row says so.
export function LeadRouteRow({
  lead,
  identity,
  todayISO,
  checked,
  onToggle,
  userId,
  onLeadUpdated,
  onOpenCounties,
}: {
  lead: Lead;
  identity: OutreachIdentity | null;
  todayISO: string;
  checked: boolean;
  onToggle?: (lead: Lead) => void;
  userId?: string;
  onLeadUpdated?: (lead: Lead) => void;
  onOpenCounties?: () => void;
}) {
  const address = (lead.property_address || '').trim();
  const place = cityLine(lead);
  const canRoute = Boolean(address && lead.id);
  return (
    <li
      style={{
        background: '#0f172a', border: '1px solid #334155', borderRadius: 10, padding: 12,
        opacity: canRoute ? 1 : 0.75,
      }}
    >
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <input
          type="checkbox"
          checked={checked}
          disabled={!canRoute}
          onChange={() => onToggle?.(lead)}
          style={{ width: 20, height: 20, marginTop: 2 }}
          aria-label={address ? `Add ${address} to today's run` : 'This lead has no address and cannot join a route'}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={badgeStyle}>{leadBadge(lead)}</span>
            <span style={statusStyle}>{LEAD_STATUS_LABELS[lead.status]}</span>
          </div>
          <div style={{ fontSize: 14.5, fontWeight: 700, marginTop: 4 }}>
            {address || <span style={{ color: '#fbbf24' }}>No property address on this lead.</span>}
          </div>
          {place && <div style={{ fontSize: 12.5, color: '#94a3b8' }}>{place}</div>}
          {!canRoute && (
            <p style={{ fontSize: 13, color: '#fbbf24', margin: '6px 0 0' }}>
              No address yet — find it in the Find the Property panel below; once the address is saved, this one can join a route.
            </p>
          )}
          <LeadContactBlock lead={lead} identity={identity} todayISO={todayISO} userId={userId} onLeadUpdated={onLeadUpdated} onOpenCounties={onOpenCounties} />
          {lead.list_source && (
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>via {lead.list_source}</div>
          )}
        </div>
      </div>
    </li>
  );
}
