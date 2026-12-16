'use client';

import type { ReactNode } from 'react';
import type { Lead } from '../lib/leads';
import { ageLabel } from '../lib/match';
import type { OutreachIdentity } from '../lib/outreach-identity';
import { EMPTY_IDENTITY } from '../lib/outreach-identity';
import {
  LEAD_STATUS_LABELS,
  composeOutreach,
  leadBadge,
  leadDoNotContact,
  leadEmail,
  leadEmailCount,
  leadPhone,
  leadPhoneCount,
  mailtoHref,
  nextStepForLead,
  smsHref,
  telHref,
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

// The contact + next-step + actions block, shared by the full
// card and the route row so both boards behave identically.
export function LeadContactBlock({
  lead,
  identity,
  todayISO,
  onSkipTrace,
}: {
  lead: Lead;
  identity: OutreachIdentity | null;
  todayISO: string;
  onSkipTrace?: (lead: Lead) => void;
}) {
  const idn = identity || EMPTY_IDENTITY;
  const phone = leadPhone(lead);
  const email = leadEmail(lead);
  const dnc = leadDoNotContact(lead);
  const { subject, body } = composeOutreach(idn, lead);
  const tel = !dnc && phone ? telHref(phone) : null;
  const sms = !dnc && phone ? smsHref(phone, body) : null;
  const mail = !dnc && email ? mailtoHref(email, subject, body) : null;
  const extraPhones = leadPhoneCount(lead) - (phone ? 1 : 0);
  const extraEmails = leadEmailCount(lead) - (email ? 1 : 0);

  return (
    <div>
      <div style={{ fontSize: 13.5, marginTop: 2 }}>
        👤 {lead.owner_name?.trim() ? <strong>{lead.owner_name}</strong> : <span style={{ color: '#94a3b8' }}>Owner name not recorded yet</span>}
      </div>
      <div style={{ fontSize: 13.5, marginTop: 3 }}>
        {phone ? (
          <>
            📞{' '}
            {tel ? (
              <a href={tel} style={{ color: '#7dd3fc' }}>{phone}</a>
            ) : (
              phone
            )}
            {extraPhones > 0 && <span style={{ color: '#94a3b8' }}> (+{extraPhones} more on the lead)</span>}
          </>
        ) : (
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
        )}
      </div>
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
          {tel && <a href={tel} style={actionBtn}>📞 Call</a>}
          {sms && <a href={sms} style={actionBtn}>💬 Text</a>}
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
}: {
  lead: Lead;
  identity: OutreachIdentity | null;
  todayISO: string;
  onSkipTrace?: (lead: Lead) => void;
  footer?: ReactNode;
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
        <LeadContactBlock lead={lead} identity={identity} todayISO={todayISO} onSkipTrace={onSkipTrace} />
      </div>
      {lead.list_source && (
        <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>via {lead.list_source}</div>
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
}: {
  lead: Lead;
  identity: OutreachIdentity | null;
  todayISO: string;
  checked: boolean;
  onToggle?: (lead: Lead) => void;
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
              No address — add the property address in Leads before this one can join a route.
            </p>
          )}
          <LeadContactBlock lead={lead} identity={identity} todayISO={todayISO} />
          {lead.list_source && (
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>via {lead.list_source}</div>
          )}
        </div>
      </div>
    </li>
  );
}
