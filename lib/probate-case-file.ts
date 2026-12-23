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

// ---------------------------------------------------------------------------
// Slice 187 — the No-Known-Heir Playbook. Static guidance the
// Case File renders when a probate lead has no will, no trust,
// and no known relatives: the rule (no title, no contract),
// the four lawful routes to the property, and the two traps.
// Florida guidance only — education, not legal advice, and
// the framing says so on its face, the way the Execution
// Kit's attorney framing does. The same content teaches as a
// short lesson in the School (lib/school.ts NO_HEIR_LESSONS).
// Pure data: no fetch, no writes, nothing derived from the
// lead record — it reads the same for every case because the
// law it summarizes does not change per lead.
// ---------------------------------------------------------------------------

export const NO_HEIR_PLAYBOOK_FRAMING =
  'Florida guidance only — education, not legal advice. Probate is court work: before you spend money on any estate property, have a Florida probate attorney read the actual case file. This platform names no attorney and recommends none.';

export const NO_HEIR_PLAYBOOK: { h: string; body: string[] }[] = [
  {
    h: 'The rule: no title, no contract',
    body: [
      'When a property owner dies, the property belongs to their estate until a court says otherwise. If there is no will, no trust, and no known relative, then no private person — not a neighbor, not a friend, not a caretaker who has been watching the house — holds legal title or any authority to sell it. A purchase contract signed by someone without court-granted authority is legally void: it binds nothing, transfers nothing, and gets you nothing at closing.',
      'Never pay anyone for a quitclaim deed on a deceased person\u2019s property when they have no probate authority behind them — the deed transfers zero ownership and no title company will insure it, so the money is simply gone. And never move into or occupy the vacant house on any theory of possession: entering a deceased person\u2019s property without legal right is criminal trespass under Florida Statute § 810.08.',
    ],
  },
  {
    h: 'Route one — probate is already open: buy from the court\u2019s appointee',
    body: [
      'Search the Clerk of Court in this property\u2019s county for a probate case on the owner\u2019s name. When no family steps forward, the court can appoint an independent Curator or a Personal Representative — often a local probate attorney — to manage the estate, search for distant relatives, and sell the property to pay the estate\u2019s debts, with anything left going to the state (escheatment) if no heir is ever found.',
      'Your offer goes to that appointed representative, never to anyone else. And in an intestate case where no will grants a power of sale, the probate judge must approve the sale before it can close — build that approval into your timeline, and keep the contract contingent on court approval and the Letters, the way every contract on an estate property on this desk is written.',
    ],
  },
  {
    h: 'Route two — the auctions: tax deed, foreclosure, and Lands Available',
    body: [
      'If nobody opens probate and nobody is paying the property\u2019s bills, the property travels toward a public auction on its own. Unpaid property taxes become tax certificates; after two years, the certificate holder can apply for a tax deed sale through the Clerk of Court, and anyone can bid. A mortgage or an HOA lien can reach a foreclosure auction the same way, on its own timeline.',
      'If a tax deed sale draws no bids at all, the property lands on the county\u2019s Lands Available list, where it can be bought directly from the county by paying the back taxes and fees. These are patience routes, not shortcuts — you are waiting for a process the county runs, on the county\u2019s calendar.',
    ],
  },
  {
    h: 'Route three — open probate yourself, as a creditor',
    body: [
      'Florida Statute § 733.202 lets an "interested person" petition the court to open probate when no family member steps forward — and a creditor of the deceased is an interested person. Read the limit carefully, because it is the whole route: simply wanting to buy the house does not make you an interested person. You need a legitimate debt or claim against the estate — your own, or an assignable claim or lien you genuinely hold.',
      'With a real claim, a Florida probate attorney can petition for an administrator to be appointed to settle the estate and liquidate the property, and your offer goes to that administrator like any other buyer\u2019s. Without a real claim, this route does not exist — do not manufacture one, and do not let anyone sell you one.',
    ],
  },
  {
    h: 'Route four — find the heir everyone missed',
    body: [
      '"No known relatives" often means no relatives anyone has looked for. A genealogical search regularly turns up distant cousins, nieces, or nephews in another state who do not know the property exists. Florida\u2019s intestacy law reaches far before the state takes anything: descendants of the owner\u2019s grandparents — the aunts, uncles, and cousins line — still inherit ahead of escheat.',
      'If you locate a legal heir, you can contract with them — contingent on opening probate to clear the title, because the heir\u2019s authority to sell is only established through the case. Work it the way this desk works every probate lead: skip-trace the living only — the Personal Representative, the petitioner, the heirs you locate — never the decedent, and let the title company and the probate attorney confirm who can sign before any contract is treated as real.',
    ],
  },
];
