import { SCRIPT_TEMPLATES, mergeTemplate } from './scripts-data';
import {
  firstNameOf,
  formatPersonName,
  type DecisionMaker,
  type ProbateLead,
} from './probate-import';
import type { OutreachIdentity } from './outreach-identity';
import { smsHref, mailtoHref } from './lead-board';

// Slice 165 — pure helpers behind the Probate Case File
// (components/ProbateCaseFile.tsx). Every function is a pure
// function of the lead record's own fields plus the wholesaler's
// saved outreach identity: no fetching, no invented people,
// numbers, or dates.
//
// Field truth these helpers are built on (Step 0, read from
// lib/probate-import.ts + migration 20261115150000 before
// building): a probate_leads row carries case_number,
// case_status ('OPEN' | 'CLOSED' — the only stored values),
// county (a label like 'St. Lucie County, FL'), decedent_name +
// decedent_aliases, decision_makers jsonb (name, role — only
// PETITIONER / PERSONAL REPRESENTATIVE / TRUSTEE ever land
// there; the parser drops JUDGE / ATTORNEY / CLAIMANT into
// their own fields — phone, email, mailing_address,
// alt_phones[], alt_emails[], skip_trace_status),
// property_address, outreach_status (the six
// ProbateOutreachStatus values), user_notes, and — once
// migration 20261216130000 is applied — follow_up_date.
// Slice 168 adds parcel_id on the ROW type only
// (lib/probate-leads-api.ts ProbateLeadRow, migration
// 20261216160000) — probate_leads carried no parcel column
// before this slice, and the importer's ProbateLead shape is
// untouched.
// probate_leads carries NO do_not_contact column and NO
// per-person contact flag: the platform's do-not-contact state
// for a probate lead is outreach_status 'Dead' (the status the
// scripts desk's own wording ends at — "mark them Do Not
// Contact" — and the last value in PROBATE_OUTREACH_STATUSES).

// The do-not-contact rule for the Case File, mirroring the
// boards' leadDoNotContact (lib/lead-board.ts): when this is
// true the Case File renders every phone and email as PLAIN
// TEXT with no call / text / email action links at all.
export function probateDoNotContact(lead: Pick<ProbateLead, 'outreach_status'>): boolean {
  return lead.outreach_status === 'Dead';
}

// Every phone on a decision-maker, in dialing order: the
// primary `phone` first, then alt_phones[] in stored order,
// duplicates dropped. Nothing is merged from anywhere else —
// if the first number is wrong or disconnected, the next one
// on the record is right under it (the Slice 161 rule).
export function decisionMakerPhones(dm: DecisionMaker): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (v: string | null | undefined) => {
    const s = (v || '').trim();
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  };
  push(dm.phone);
  for (const p of dm.alt_phones || []) push(p);
  return out;
}

// Every email on a decision-maker: primary `email` first, then
// alt_emails[] in stored order, duplicates dropped.
export function decisionMakerEmails(dm: DecisionMaker): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (v: string | null | undefined) => {
    const s = (v || '').trim();
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  };
  push(dm.email);
  for (const e of dm.alt_emails || []) push(e);
  return out;
}

// The beginner next-step line for probate, one per stored
// outreach_status value (verbatim values from
// PROBATE_OUTREACH_STATUSES), plus the closed-case posture.
// Deterministic: the same record always reads the same line.
//
// Slice 168 — ONE step outranks the status lines: while the
// lead has NO property address, the next step is finding the
// property. The probate court file gives names and a case
// number, not the house; the county property appraiser is the
// bridge (an owner-name search returns every parcel in that
// name, with addresses). There is nothing to write a letter
// about until the house is found, so the find-the-property
// step takes precedence over the status line ONLY while the
// address is missing — the moment an address is saved, the
// status line below returns. The single exception is 'Dead':
// a do-not-contact lead is left alone entirely, so its line
// always wins (looking an address up is research, not contact,
// but the platform's Dead wording says leave the lead alone,
// and this line does not argue with it).
export function probateNextStep(
  lead: Pick<ProbateLead, 'outreach_status' | 'case_status' | 'property_address' | 'decedent_name'>,
): string {
  if (lead.outreach_status !== 'Dead' && !(lead.property_address || '').trim()) {
    const name = lead.decedent_name ? formatPersonName(lead.decedent_name) : '';
    return `Find the property: search the county appraiser for ${name || 'the decedent'} — the court file gives names, the appraiser connects them to the house.`;
  }
  switch (lead.outreach_status) {
    case 'New':
      return 'Send the introduction letter to the personal representative.';
    case 'Skip Traced':
      return 'You have contact details — call the personal representative, or send the introduction letter below.';
    case 'Contacted':
      return 'Follow up kindly, and set a follow-up date below so this case does not go quiet.';
    case 'Offer Sent':
      return 'Wait for the reply, then follow up on the date you set. When they are ready, a title company or attorney confirms who can sign.';
    case 'Under Contract':
      return 'Work the closing with the title company. Where the court still has to approve the sale, the contract stays contingent on that approval and the Letters.';
    case 'Dead':
      return 'Do not contact — this lead is marked Dead. Leave it alone unless the family reaches out to you first.';
    default:
      return 'Work this case from the sections below — case, people, letter, then follow-up.';
  }
  // Closed Summary Administration posture is stated in the Case
  // File's Case section (heirs just gained authority); the
  // status line above stays the single next-step source.
}

export function probateCasePosture(lead: Pick<ProbateLead, 'case_status'>): string {
  return lead.case_status === 'CLOSED'
    ? 'This case is CLOSED. A closed Summary Administration usually means the heirs just gained authority to act — check the property appraiser, and have a title company or attorney confirm who can sign before any contract.'
    : 'This case is OPEN. Focus here first: any contract stays contingent on court approval and the Letters, and a title company or attorney confirms who can sign.';
}

function countyShort(county: string | null | undefined): string {
  if (!county) return '';
  return county.replace(/,\s*FL\s*$/i, '').trim();
}

// Same placeholder cleanup the probate modals use
// (ProbateOutreachModal / ProbateDirectMailPrintModal): a merge
// field with no value drops out of the sentence instead of
// printing as a broken "{city}" token. Nothing is invented to
// fill a gap.
export function cleanProbatePlaceholders(text: string): string {
  return text
    .replace(/ in \{city\}/g, '')
    .replace(/the property at \{address\}/g, 'the property')
    .replace(/\{address\}/g, 'the estate property')
    .replace(/\{city\}/g, '')
    .replace(/\[your phone\]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// The first text to a decision-maker, from the APPROVED probate
// SMS wording on the scripts desk (lib/scripts-data.ts key
// 'probate' — the beginner default; 'probate-call' is a call
// script and 'probate-letter' is the letter below), merged with
// the saved OUTREACH IDENTITY (Slice 160) — the same identity
// the boards compose with. Used only as the prefilled body of
// an sms: compose link; the platform never sends it.
export function composeProbateText(
  identity: OutreachIdentity,
  lead: ProbateLead,
  dm: DecisionMaker,
): string {
  const template = SCRIPT_TEMPLATES.find((t) => t.key === 'probate')?.body || '';
  const merged = mergeTemplate(template, {
    name: firstNameOf(dm.name),
    you: identity.name.trim(),
    biz: identity.company.trim(),
    city: countyShort(lead.county),
    address: (lead.property_address || '').trim(),
  });
  const body = cleanProbatePlaceholders(merged);
  const sigParts = [identity.name.trim(), identity.company.trim(), identity.phone.trim()].filter(Boolean);
  const sig = sigParts.length ? `\n— ${sigParts.join(', ')}` : '';
  return body + sig;
}

// The probate introduction letter for one decision-maker, from
// the APPROVED probate-letter wording on the scripts desk
// (lib/scripts-data.ts key 'probate-letter' — "Probate letter —
// to the Personal Representative / Trustee", the platform's
// standard probate introduction letter and the beginner
// default), merged with the saved outreach identity, the
// decision-maker's name, and the property city/county from the
// lead. The template's own wording is the compliance check: it
// names no price, promises nothing about any sale or court
// process, and claims no court / bank / lawyer role — and this
// function adds nothing to it beyond the identity signature.
// Print/copy/mailto only; the platform never sends it.
export function buildProbateLetter(
  identity: OutreachIdentity,
  lead: ProbateLead,
  dm: DecisionMaker,
): string {
  const template = SCRIPT_TEMPLATES.find((t) => t.key === 'probate-letter')?.body || '';
  const merged = mergeTemplate(template, {
    name: formatPersonName(dm.name),
    you: identity.name.trim(),
    biz: identity.company.trim(),
    city: countyShort(lead.county),
    address: (lead.property_address || '').trim(),
  });
  let body = cleanProbatePlaceholders(merged);
  // The template ends with its own sign-off block
  // ("{you}\n{biz}\n[your phone]"); when the identity carries an
  // email the template has no slot for, append it under the
  // signature so the family can reply by email too. Nothing else
  // is added.
  const email = identity.email.trim();
  if (email && !body.includes(email)) body = `${body}\n${email}`;
  return body;
}

export { smsHref, mailtoHref };
