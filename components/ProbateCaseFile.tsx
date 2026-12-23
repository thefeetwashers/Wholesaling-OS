// Slice 165 — Probate Case File: ONE place to work a probate
// lead from case opening to a signed contract without leaving
// the lead. A right-side drawer on the probate desk, one lead at
// a time, bringing together what Step 0 found scattered across
// the desk: the case facts (ProbateLeads table cells), every
// decision-maker contact incl. alt_phones / alt_emails (the desk
// showed only the primary phone/email), the two skip-trace entry
// points (the Edge-Function button + GoogleSkipTraceModal), the
// approved probate letter (ProbateOutreachModal /
// ProbateDirectMailPrintModal, fed here by the Slice 160
// OUTREACH IDENTITY instead of the storefront profile), the
// append-only activity history (probate_lead_activity — Slice
// 127 shipped logProbateActivity + a last-contact reader but no
// history view and no way to type a note), and a follow-up date
// (NEW: probate_leads.follow_up_date, migration 20261216130000 —
// until it is applied, saves surface the database error honestly
// and the desk chip simply does not render).
//
// Hard rules held here:
//   * The DECEDENT gets NO skip-trace control of any kind — the
//     decedent block renders name + aliases + one plain line
//     saying why, and nothing else actionable. Skip-trace lives
//     only on the living decision-makers.
//   * outreach_status 'Dead' is the probate desk's
//     do-not-contact state (probate_leads has no do_not_contact
//     column — Step 0 verified): a Dead lead renders every phone
//     and email as PLAIN TEXT with no call / text / email links
//     and no outreach buttons, mirroring the boards' rule.
//   * Every contact action is a compose link (tel: / sms: /
//     mailto:) prefilled from the saved outreach identity in the
//     company voice — the app never auto-sends anything.
//   * Every write goes through an existing owner-scoped helper
//     in lib/probate-leads-api.ts (updateProbateOutreachStatus,
//     updateProbateFollowUpDate, logProbateActivity — all fenced
//     .eq('id', leadId).eq('user_id', userId) via mustApply or
//     the verified insert). Nothing here writes to Supabase
//     directly.
//
// Slice 168 — Find the Property (the appraiser bridge) joins
// the Case section: while the property address is missing, the
// status block's next-step line IS the find-the-property step
// (lib/probate-case-file.ts probateNextStep — precedence lives
// there, and the status line returns the moment an address is
// saved), and the Case section renders components/FindProperty
// .tsx ProbateFindProperty: the explainer, the "Search the
// appraiser" action with the decedent's name ready to copy
// (preset link when the county has one, the Counties desk
// route when it does not — never a dead button), and the
// save-back of the found address + parcel / folio number
// through updateProbatePropertyAddress (existing) and
// updateProbateParcelId (Slice 168, migration 20261216160000 —
// until it is applied, a parcel save says exactly that and the
// address half still lands).

import { useEffect, useMemo, useState } from 'react';
import { callMyPhoneLink, whatsAppChatLink } from '../lib/comms';
import {
  PROBATE_OUTREACH_STATUSES,
  appraiserUrlForCounty,
  formatPersonName,
  type ProbateOutreachStatus,
} from '../lib/probate-import';
import {
  fetchProbateActivity,
  logProbateActivity,
  updateProbateFollowUpDate,
  type ProbateActivityEntry,
  type ProbateLeadRow,
} from '../lib/probate-leads-api';
import { loadOutreachIdentity, EMPTY_IDENTITY, type OutreachIdentity } from '../lib/outreach-identity';
import { ProbateFindProperty } from './FindProperty';
import {
  buildProbateLetter,
  composeProbateText,
  decisionMakerEmails,
  decisionMakerPhones,
  probateCasePosture,
  probateDoNotContact,
  probateNextStep,
  smsHref,
  mailtoHref,
  NO_HEIR_PLAYBOOK,
  NO_HEIR_PLAYBOOK_FRAMING,
} from '../lib/probate-case-file';

interface Props {
  lead: ProbateLeadRow;
  userId: string;
  onClose: () => void;
  onStatusChange: (lead: ProbateLeadRow, status: ProbateOutreachStatus) => Promise<void>;
  onFollowUpSaved: (leadId: string, followUpDate: string | null) => void;
  onPropertySaved: (leadId: string, propertyAddress: string | null, parcelId: string | null) => void;
  onOpenCounties?: () => void;
  onSkipTrace: (lead: ProbateLeadRow, dmIndex: number) => void;
  onGoogleLookup: (lead: ProbateLeadRow, dmIndex: number) => void;
  onDraftOutreach: (lead: ProbateLeadRow, dmIndex: number) => void;
  onPrintLetter: (lead: ProbateLeadRow, dmIndex: number) => void;
  onDraftContract?: (lead: ProbateLeadRow) => void;
}

const sectionTitle: React.CSSProperties = {
  fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, color: '#64748b', margin: '20px 0 8px',
};
const smallBtn: React.CSSProperties = {
  fontSize: 12, padding: '5px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', color: '#0f172a', cursor: 'pointer',
};

export default function ProbateCaseFile(props: Props) {
  const { lead, userId } = props;
  const dnc = probateDoNotContact(lead);
  const [identity, setIdentity] = useState<OutreachIdentity>(EMPTY_IDENTITY);
  const [activity, setActivity] = useState<ProbateActivityEntry[]>([]);
  const [activityError, setActivityError] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState('');
  const [followUp, setFollowUp] = useState(lead.follow_up_date || '');
  const [followBusy, setFollowBusy] = useState(false);
  const [followError, setFollowError] = useState('');
  const [followSaved, setFollowSaved] = useState(false);
  const [letterDm, setLetterDm] = useState(0);
  const [copied, setCopied] = useState(false);
  const [statusError, setStatusError] = useState('');

  useEffect(() => {
    let live = true;
    loadOutreachIdentity(userId).then((v) => { if (live && v) setIdentity(v); }).catch(() => {});
    return () => { live = false; };
  }, [userId]);

  async function loadActivity() {
    try {
      setActivity(await fetchProbateActivity(userId, lead.id));
      setActivityError('');
    } catch (e) {
      setActivityError(e instanceof Error ? e.message : 'Could not load the activity history.');
    }
  }

  useEffect(() => {
    loadActivity();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead.id, userId]);

  const letterTarget = lead.decision_makers[letterDm] || lead.decision_makers[0];
  const letter = useMemo(
    () => (letterTarget ? buildProbateLetter(identity, lead, letterTarget) : ''),
    [identity, lead, letterTarget],
  );
  const [letterDraft, setLetterDraft] = useState(letter);
  const [letterKey, setLetterKey] = useState(`${letterDm}|${identity.company}|${identity.name}`);
  const currentLetterKey = `${letterDm}|${identity.company}|${identity.name}`;
  if (letterKey !== currentLetterKey) {
    setLetterKey(currentLetterKey);
    setLetterDraft(letter);
  }

  function copyLetter() {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(letterDraft).then(
        () => { setCopied(true); setTimeout(() => setCopied(false), 3000); },
        () => setNoteError('Copy failed — select the letter text manually.'),
      );
    } else {
      setNoteError('Copy is not available in this browser — select the letter text manually.');
    }
  }

  async function saveFollowUp(next: string | null) {
    setFollowBusy(true);
    setFollowError('');
    setFollowSaved(false);
    try {
      await updateProbateFollowUpDate(userId, lead.id, next);
      setFollowUp(next || '');
      setFollowSaved(true);
      props.onFollowUpSaved(lead.id, next);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not save the follow-up date.';
      // Honest degradation until migration 20261216130000 is
      // applied: the column does not exist yet, so say exactly
      // that instead of a bare database error.
      setFollowError(
        /follow_up_date/.test(msg)
          ? 'The follow-up date could not be saved yet — this feature needs its one database update (Slice 165 migration) applied first. Nothing was saved.'
          : msg,
      );
    } finally {
      setFollowBusy(false);
    }
  }

  async function addNote() {
    const text = noteDraft.trim();
    if (!text) return;
    setNoteBusy(true);
    setNoteError('');
    try {
      await logProbateActivity(userId, lead.id, 'note', text);
      setNoteDraft('');
      await loadActivity();
    } catch (e) {
      setNoteError(e instanceof Error ? e.message : 'Could not save the note.');
    } finally {
      setNoteBusy(false);
    }
  }

  async function changeStatus(status: ProbateOutreachStatus) {
    setStatusError('');
    try {
      await props.onStatusChange(lead, status);
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : 'Could not save the outreach status.');
    }
  }

  const appraiserUrl = appraiserUrlForCounty(lead.county);

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 55, display: 'flex', justifyContent: 'flex-end' }}>
      <div style={{ background: '#fff', color: '#0f172a', width: 'min(560px, 100%)', height: '100%', overflowY: 'auto', padding: 20, boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 18 }}>Probate Case File</h3>
            <div style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>Case {lead.case_number} • {lead.county}</div>
          </div>
          <button type="button" onClick={props.onClose} aria-label="Close case file" style={{ ...smallBtn, fontSize: 16, padding: '4px 10px' }}>✕</button>
        </div>

        {/* STATUS — the lead's one status field, big and plain,
            with the probate next-step line for that status. */}
        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: 14, marginTop: 14 }}>
          <div style={{ fontSize: 22, fontWeight: 800 }}>{lead.outreach_status}</div>
          <p style={{ fontSize: 13.5, margin: '6px 0 10px' }}><strong>Next step:</strong> {probateNextStep(lead)}</p>
          <label style={{ fontSize: 12.5, color: '#475569' }}>
            Change status{' '}
            <select
              value={lead.outreach_status}
              onChange={(e) => changeStatus(e.target.value as ProbateOutreachStatus)}
              style={{ fontSize: 13, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 6 }}
              aria-label={`Outreach status for ${lead.case_number}`}
            >
              {PROBATE_OUTREACH_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          {statusError && <p style={{ fontSize: 12.5, color: '#b91c1c', margin: '8px 0 0' }}>{statusError}</p>}
          {dnc && (
            <p style={{ fontSize: 13, color: '#991b1b', margin: '10px 0 0', fontWeight: 600 }}>
              Do not contact — this lead is marked Dead. Phone numbers and emails below are plain text only, with no contact buttons.
            </p>
          )}
          {lead.follow_up_date && (
            <p style={{ fontSize: 13, margin: '8px 0 0' }}>Follow up: {lead.follow_up_date}</p>
          )}
        </div>

        {/* CASE */}
        <h4 style={sectionTitle}>The case</h4>
        <div style={{ fontSize: 13.5, display: 'grid', gap: 6 }}>
          <div><strong>Case number:</strong> {lead.case_number}</div>
          <div><strong>County:</strong> {lead.county}</div>
          <div><strong>Filing status:</strong> {lead.case_status}</div>
          <p style={{ margin: '2px 0', color: '#334155' }}>{probateCasePosture(lead)}</p>
          <div><strong>Decedent:</strong> {lead.decedent_name ? formatPersonName(lead.decedent_name) : 'No decedent listed'}</div>
          {lead.decedent_aliases.length > 0 && (
            <div><strong>Also listed as:</strong> {lead.decedent_aliases.join('; ')}</div>
          )}
          <div>
            <strong>Property address:</strong> {lead.property_address || 'Not found yet — look it up on the property appraiser.'}
          </div>
          <div>
            <strong>Parcel / folio number:</strong> {lead.parcel_id || 'Not saved yet — it is on the appraiser record, next to the address.'}
          </div>
          {(!(lead.property_address || '').trim() || !(lead.parcel_id || '').trim()) ? (
            <ProbateFindProperty
              lead={lead}
              userId={userId}
              onPropertySaved={props.onPropertySaved}
              onOpenCounties={props.onOpenCounties}
            />
          ) : (
            <div>
              {appraiserUrl ? (
                <a href={appraiserUrl} target="_blank" rel="noreferrer" style={{ fontSize: 13 }}>Search Property Appraiser ↗</a>
              ) : (
                <span style={{ fontSize: 13, color: '#64748b' }}>No appraiser link for this county yet — appraiser links exist only for the seven verified preset counties.</span>
              )}
            </div>
          )}
          <div>
            <strong>Attorney:</strong>{' '}
            {lead.has_attorney ? lead.attorney_names.join('; ') || 'Attorney listed on the docket' : 'None — Pro Se (no attorney on the other side)'}
          </div>
          {lead.creditor_claims.length > 0 && (
            <div><strong>Creditor claims:</strong> {lead.creditor_claims.join('; ')}</div>
          )}
          {lead.notes_flags && <div><strong>Notes / flags:</strong> {lead.notes_flags}</div>}
          {props.onDraftContract && (
            <div>
              <button type="button" onClick={() => props.onDraftContract?.(lead)} style={smallBtn}>
                Draft Contract for this case
              </button>
            </div>
          )}
        </div>

        {/* PEOPLE — the decedent first, with NO skip-trace
            control of any kind, then every decision-maker. */}
        <h4 style={sectionTitle}>The people</h4>
        <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 10, marginBottom: 10, background: '#f8fafc' }}>
          <div style={{ fontWeight: 700, fontSize: 13.5 }}>{lead.decedent_name ? formatPersonName(lead.decedent_name) : 'Decedent'} — the person who passed</div>
          <p style={{ fontSize: 12.5, color: '#475569', margin: '4px 0 0' }}>
            We skip-trace the living decision makers, never the person who passed.
          </p>
        </div>
        {lead.decision_makers.length === 0 && (
          <p style={{ fontSize: 13, color: '#b91c1c' }}>No decision-maker listed — open the docket / petition to find the petitioner or personal representative.</p>
        )}
        {lead.decision_makers.map((dm, i) => {
          const phones = decisionMakerPhones(dm);
          const emails = decisionMakerEmails(dm);
          const textBody = composeProbateText(identity, lead, dm);
          const emailSubject = `Regarding case ${lead.case_number}`;
          const emailBody = buildProbateLetter(identity, lead, dm);
          return (
            <div key={`${dm.name}-${dm.role}`} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 10, marginBottom: 10 }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{formatPersonName(dm.name) || dm.name}</div>
              <div style={{ fontSize: 12.5, color: '#64748b' }}>{dm.role}</div>
              {dm.skip_trace_status !== 'pending' && (
                <div style={{ fontSize: 11.5, marginTop: 2, color: dm.skip_trace_status === 'found' ? '#166534' : '#b91c1c' }}>
                  {dm.skip_trace_status === 'found' ? '✓ Contact found' : '✕ Contact not found'}
                </div>
              )}
              {phones.length === 0 && emails.length === 0 && (
                <p style={{ fontSize: 12.5, color: '#64748b', margin: '6px 0 0' }}>No contact info yet — skip-trace this person below.</p>
              )}
              {phones.map((phone) => {
                const tel = callMyPhoneLink(phone);
                const wa = whatsAppChatLink(phone);
                const sms = smsHref(phone, textBody);
                return (
                  <div key={phone} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: 13, marginTop: 6 }}>
                    <span style={{ fontWeight: 600 }}>{phone}</span>
                    {!dnc && tel && <a href={tel}>📞 Call</a>}
                    {!dnc && sms && <a href={sms}>💬 Text</a>}
                    {!dnc && wa && <a href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
                  </div>
                );
              })}
              {emails.map((email) => {
                const mail = mailtoHref(email, emailSubject, emailBody);
                return (
                  <div key={email} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: 13, marginTop: 6 }}>
                    {!dnc && mail ? <a href={mail}>✉️ {email}</a> : <span>{email}</span>}
                  </div>
                );
              })}
              {dm.mailing_address && <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 4 }}>{dm.mailing_address}</div>}
              {phones.length > 1 && (
                <p style={{ fontSize: 12, color: '#64748b', margin: '6px 0 0' }}>If the first number is wrong or disconnected, try the next one.</p>
              )}
              {!dnc && (
                <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => props.onSkipTrace(lead, i)} style={smallBtn}>Skip Trace / Find Contact</button>
                  <button type="button" onClick={() => props.onGoogleLookup(lead, i)} style={{ ...smallBtn, border: '1px solid #bfdbfe', background: '#eff6ff' }}>🔎 Google Lookup</button>
                  <button type="button" onClick={() => props.onDraftOutreach(lead, i)} style={smallBtn}>Draft Outreach</button>
                  <button type="button" onClick={() => props.onPrintLetter(lead, i)} style={smallBtn}>Print Letter</button>
                </div>
              )}
            </div>
          );
        })}
        <p style={{ fontSize: 12.5, color: '#475569', margin: 0 }}>
          How to find the heirs on a probate lead: the personal representative (or petitioner) above is your
          first contact. The clerk&apos;s case file is the public record — it names the people on the case.
          Skip-trace the living people you find there, never the decedent, and let a title company or
          attorney confirm who can sign before any contract.
        </p>

        {/* Slice 187 — the No-Known-Heir Playbook: static
            guidance (lib/probate-case-file.ts NO_HEIR_PLAYBOOK)
            for the case where there is no will, no trust, and
            no known relative — nobody private holds title, so
            the only lawful roads run through the court, the
            county auctions, a creditor's petition, or an heir
            nobody had looked for. Guidance only, framed as
            education-not-legal-advice on its face, like the
            Execution Kit's attorney framing. It renders the
            same for every case and writes nothing. */}
        <h4 style={sectionTitle}>When there is no heir — the playbook</h4>
        <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, background: '#fffbeb' }}>
          <p style={{ fontSize: 12.5, color: '#991b1b', margin: '0 0 10px', fontWeight: 600 }}>{NO_HEIR_PLAYBOOK_FRAMING}</p>
          {NO_HEIR_PLAYBOOK.map((s) => (
            <div key={s.h} style={{ marginBottom: 10 }}>
              <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 4 }}>{s.h}</div>
              {s.body.map((p, j) => (
                <p key={j} style={{ fontSize: 13, color: '#334155', lineHeight: 1.55, margin: '0 0 6px' }}>{p}</p>
              ))}
            </div>
          ))}
        </div>

        {/* LETTERS */}
        <h4 style={sectionTitle}>Introduction letter</h4>
        <p style={{ fontSize: 12.5, color: '#64748b', margin: '0 0 8px' }}>
          DRAFT — the platform&apos;s standard probate introduction letter (the approved probate-letter wording
          from the scripts desk), filled with your saved outreach identity. Copy it, print it, or open it in
          your email app — sending is always your tap, never automatic.
        </p>
        {lead.decision_makers.length > 1 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {lead.decision_makers.map((dm, i) => (
              <button
                key={`${dm.name}-${dm.role}`}
                type="button"
                onClick={() => setLetterDm(i)}
                style={{ ...smallBtn, border: (letterTarget === dm) ? '2px solid #0f172a' : '1px solid #cbd5e1', fontWeight: letterTarget === dm ? 700 : 400 }}
              >
                {formatPersonName(dm.name) || dm.name}
              </button>
            ))}
          </div>
        )}
        {letterTarget ? (
          <>
            <textarea
              value={letterDraft}
              onChange={(e) => setLetterDraft(e.target.value)}
              rows={14}
              style={{ width: '100%', fontSize: 13, padding: 10, border: '1px solid #cbd5e1', borderRadius: 6, boxSizing: 'border-box' }}
              aria-label="Probate introduction letter draft"
            />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              <button type="button" onClick={copyLetter} style={smallBtn}>{copied ? 'Copied ✓' : 'Copy letter'}</button>
              {!dnc && (
                <button type="button" onClick={() => props.onPrintLetter(lead, Math.max(0, lead.decision_makers.indexOf(letterTarget)))} style={smallBtn}>
                  Print letter
                </button>
              )}
            </div>
          </>
        ) : (
          <p style={{ fontSize: 13, color: '#64748b' }}>No decision-maker on this lead yet — the letter needs the personal representative&apos;s name. Find them in the clerk&apos;s case file first.</p>
        )}

        {/* ACTIVITY + FOLLOW-UP */}
        <h4 style={sectionTitle}>Follow-up &amp; activity</h4>
        <label style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
          Follow-up date
          <span style={{ display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
            <input
              type="date"
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              style={{ fontSize: 13, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 6 }}
              aria-label={`Follow-up date for ${lead.case_number}`}
            />
            <button type="button" onClick={() => saveFollowUp(followUp || null)} disabled={followBusy} style={smallBtn}>
              {followBusy ? 'Saving…' : 'Save follow-up'}
            </button>
            {lead.follow_up_date && (
              <button type="button" onClick={() => saveFollowUp(null)} disabled={followBusy} style={smallBtn}>Clear</button>
            )}
          </span>
        </label>
        {followSaved && <p style={{ fontSize: 12.5, color: '#166534', margin: '0 0 8px' }}>Follow-up saved — the desk list shows it as a chip on this lead.</p>}
        {followError && <p style={{ fontSize: 12.5, color: '#b91c1c', margin: '0 0 8px' }}>{followError}</p>}

        <label style={{ display: 'block', fontSize: 13, marginBottom: 6 }}>
          Add a note
          <textarea
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            rows={3}
            placeholder="What happened — a call, a letter, a reply…"
            style={{ display: 'block', width: '100%', fontSize: 13, padding: 8, border: '1px solid #cbd5e1', borderRadius: 6, marginTop: 4, boxSizing: 'border-box' }}
          />
        </label>
        <button type="button" onClick={addNote} disabled={noteBusy || !noteDraft.trim()} style={{ ...smallBtn, opacity: noteBusy || !noteDraft.trim() ? 0.5 : 1 }}>
          {noteBusy ? 'Saving…' : 'Add note'}
        </button>
        {noteError && <p style={{ fontSize: 12.5, color: '#b91c1c', margin: '8px 0 0' }}>{noteError}</p>}

        <div style={{ marginTop: 12 }}>
          {activityError ? (
            <p style={{ fontSize: 13, color: '#b91c1c' }}>{activityError}</p>
          ) : activity.length === 0 ? (
            <p style={{ fontSize: 13, color: '#64748b' }}>No activity yet — calls, texts, emails, and mailed letters you mark as sent, plus your notes, will show here.</p>
          ) : (
            activity.map((a) => (
              <div key={a.id} style={{ borderBottom: '1px solid #f1f5f9', padding: '6px 0', fontSize: 13 }}>
                <span style={{ fontWeight: 600 }}>
                  {new Date(a.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </span>{' '}
                <span style={{ color: '#64748b' }}>via {a.activity_type}</span>
                {a.note && <div style={{ color: '#334155' }}>{a.note}</div>}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
