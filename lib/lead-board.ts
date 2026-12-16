import type { Lead, LeadStatus } from './leads';
import { DISTRESS_TAGS, distressLabel } from './distress';
import type { OutreachIdentity } from './outreach-identity';

// Slice 160 — pure helpers behind the rebuilt Pipeline Board,
// Route Board, and Field Capture lists. EVERY function here is
// a pure function of the lead record's own fields (plus, for
// the next-step line, today's date, which the caller passes
// in): no fetching, no scoring, no invented contact data. A
// field the record does not carry stays missing in the output
// — the boards print that plainly ("No phone yet") instead of
// filling anything in.
//
// Field truth these helpers are built on (lib/leads.ts, read
// before building): a public.leads row carries property_address
// + city + state + zip + county, owner_name, phones[] plus the
// skip-traced owner_phone, emails[] plus owner_email, ONE
// distress_tag from lib/distress.ts DISTRESS_TAGS,
// probate_case_number, list_source, status, follow_up_date,
// do_not_contact + consent_status, and created_at. It carries
// NO last-contact date — so the next-step lines below speak
// from status and the follow-up date only, never from a
// contact date the record does not have. (Slice 162 added the
// eviction tag to lib/distress.ts DISTRESS_TAGS, so the
// Eviction tab below now exists — built from that list like
// every other tag tab, fed by any lead carrying the tag.)

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  under_contract: 'Under Contract',
  assigned: 'Assigned',
  closed: 'Closed',
  dead: 'Dead',
};

// The lead's best phone: the number the wholesaler skip-traced
// and chose (owner_phone, Slice 129) wins; otherwise the first
// number on the lead's own phones list. '' when neither exists.
export function leadPhone(lead: Lead): string {
  const own = (lead.owner_phone || '').trim();
  if (own) return own;
  const first = (lead.phones || []).map((p) => (p || '').trim()).find(Boolean);
  return first || '';
}

export function leadEmail(lead: Lead): string {
  const own = (lead.owner_email || '').trim();
  if (own) return own;
  const first = (lead.emails || []).map((e) => (e || '').trim()).find(Boolean);
  return first || '';
}

export function leadPhoneCount(lead: Lead): number {
  const all = new Set<string>();
  if ((lead.owner_phone || '').trim()) all.add((lead.owner_phone as string).trim());
  for (const p of lead.phones || []) if ((p || '').trim()) all.add(p.trim());
  return all.size;
}

// Slice 161 — EVERY number on the record, in dialing order:
// the chosen skip-traced number (owner_phone) first, then the
// lead's phones[] entries in their stored order, duplicates
// dropped. `fromList` says which storage a number lives in, so
// the card's remove button clears the right field through
// updateLeadFields: owner_phone is cleared to null; a list
// number is removed from phones[]. Nothing is merged or
// re-ordered — if the first number does not work, the next
// one on the record is right under it.
export interface LeadPhoneEntry {
  value: string;
  fromList: boolean;
}

export function leadAllPhones(lead: Lead): LeadPhoneEntry[] {
  const out: LeadPhoneEntry[] = [];
  const seen = new Set<string>();
  const own = (lead.owner_phone || '').trim();
  if (own) {
    out.push({ value: own, fromList: false });
    seen.add(own);
  }
  for (const p of lead.phones || []) {
    const v = (p || '').trim();
    if (v && !seen.has(v)) {
      out.push({ value: v, fromList: true });
      seen.add(v);
    }
  }
  return out;
}

export function leadEmailCount(lead: Lead): number {
  const all = new Set<string>();
  if ((lead.owner_email || '').trim()) all.add((lead.owner_email as string).trim());
  for (const e of lead.emails || []) if ((e || '').trim()) all.add(e.trim());
  return all.size;
}

// Mirrors lib/comms.ts isDoNotContact exactly: a lead the
// owner marked do-not-contact, or whose consent status is
// opted_out, gets NO call / text / email actions on the
// boards — the card says why instead.
export function leadDoNotContact(lead: Lead): boolean {
  return Boolean(lead.do_not_contact) || lead.consent_status === 'opted_out';
}

export interface LeadTab {
  key: string;
  label: string;
}

// Tabs for the lead types the data actually carries. Probate
// comes first (case number or the probate_inherited tag), then
// every remaining tag in lib/distress.ts DISTRESS_TAGS under
// its own label — Slice 162's eviction entry included, so an
// Eviction tab appears from the list alone — then the two
// list_source lanes (seller page, field capture), then Other
// for a lead none of those claim. There is deliberately NO
// Foreclosure tab: the taxonomy has pre_foreclosure and
// auction (the foreclosure-sale signal).
export const LEAD_TABS: LeadTab[] = [
  { key: 'all', label: 'All leads' },
  { key: 'probate', label: 'Probate' },
  ...DISTRESS_TAGS.filter((t) => t.key !== 'probate_inherited').map((t) => ({ key: t.key, label: t.label })),
  { key: 'seller', label: 'Seller leads' },
  { key: 'field', label: 'Field capture' },
  { key: 'other', label: 'Other' },
];

// Every tab a lead belongs to (a lead can sit in more than
// one: a probate lead with a tax tag is in both). 'other' is
// the fallback when nothing else claims the lead.
export function leadCategories(lead: Lead): string[] {
  const cats: string[] = [];
  const isProbate =
    Boolean((lead.probate_case_number || '').trim()) || lead.distress_tag === 'probate_inherited';
  if (isProbate) cats.push('probate');
  if (lead.distress_tag && lead.distress_tag !== 'probate_inherited') cats.push(lead.distress_tag);
  if (lead.list_source === 'Seller landing page' || lead.list_source === 'Seller page voice intake') {
    cats.push('seller');
  }
  if (lead.list_source === 'Field capture') cats.push('field');
  if (cats.length === 0) cats.push('other');
  return cats;
}

// The one badge a card wears: probate first, then the lead's
// own distress tag under its real label, then its lane.
export function leadBadge(lead: Lead): string {
  if ((lead.probate_case_number || '').trim() || lead.distress_tag === 'probate_inherited') return 'Probate';
  if (lead.distress_tag) return distressLabel(lead.distress_tag);
  if (lead.list_source === 'Seller landing page' || lead.list_source === 'Seller page voice intake') return 'Seller lead';
  if (lead.list_source === 'Field capture') return 'Field capture';
  return 'Lead';
}

// The plain-language next step, derived ONLY from the
// record's own state — status, which contact fields exist,
// and the follow-up date the wholesaler set. Deterministic:
// the same record on the same day always reads the same line.
export function nextStepForLead(lead: Lead, todayISO: string): string {
  if (leadDoNotContact(lead)) {
    return 'Do not contact — this lead asked not to be contacted.';
  }
  switch (lead.status) {
    case 'dead':
      return 'Dead lead — leave it here unless something changes; move it back to New to work it again.';
    case 'closed':
      return 'Closed — this one is done. Nothing left to do.';
    case 'under_contract':
      return 'Under contract — work the closing: title company, earnest money, and the closing date.';
    case 'assigned':
      return 'Assigned to a buyer — confirm the closing date and your assignment fee with the title company.';
    default:
      break;
  }
  const phone = leadPhone(lead);
  const email = leadEmail(lead);
  if (!phone && !email) {
    return 'Skip-trace to find a phone number — there is no phone or email on this lead yet.';
  }
  if (lead.status === 'new') {
    if (phone) return 'Call the owner — no contact made yet.';
    return 'Send the first email — there is no phone on this lead yet.';
  }
  // contacted or qualified: contact has happened; the work is
  // the follow-up, paced by the follow-up date on the record.
  if (!phone) {
    return 'Skip-trace to find a phone number — follow up by email until you have one.';
  }
  if (lead.follow_up_date) {
    if (lead.follow_up_date < todayISO) {
      return `Follow up — the follow-up date (${lead.follow_up_date}) has passed.`;
    }
    if (lead.follow_up_date === todayISO) {
      return 'Follow up — the follow-up is due today.';
    }
    return `Follow up — the next follow-up is set for ${lead.follow_up_date}.`;
  }
  return 'Follow up — set a follow-up date in Leads so this one does not go quiet.';
}

export function firstNameOf(name?: string | null): string {
  const clean = (name || '').trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  return clean.split(' ')[0].replace(/[.,]+$/, '');
}

// The first text / email to a seller, in the founder's company
// voice ("we are a company that purchases property"), composed
// from the wholesaler's saved outreach identity and the lead's
// own fields. Missing identity pieces simply drop out of the
// sentences — nothing is filled in for the wholesaler. The
// boards turn this into sms: / mailto: compose links only;
// the platform never sends it.
export function composeOutreach(
  identity: OutreachIdentity,
  lead: Lead,
): { subject: string; body: string } {
  const first = firstNameOf(lead.owner_name);
  const greet = `Hello ${first || 'there'},`;
  const name = identity.name.trim();
  const company = identity.company.trim();
  const phone = identity.phone.trim();
  let intro: string;
  if (name && company) intro = `this is ${name} with ${company}.`;
  else if (company) intro = `this is ${company}.`;
  else if (name) intro = `this is ${name}.`;
  else intro = 'I am a local property buyer.';
  const street = (lead.property_address || '').trim();
  const city = (lead.city || '').trim();
  const place = street || city;
  const interest = place
    ? `We are a company that purchases property, and we are interested in your property at ${place}.`
    : 'We are a company that purchases property, and we are interested in your property.';
  const sigParts = [name, company, phone].filter(Boolean);
  const sig = sigParts.length ? `\n— ${sigParts.join(', ')}` : '';
  const body = `${greet} ${intro} ${interest} If you would consider selling, we would like to talk — no pressure at all.${sig}`;
  const subject = place ? `Interested in your property at ${place}` : 'Interested in your property';
  return { subject, body };
}

// Compose-link hrefs, in the same shapes lib/comms.ts
// channelLinks already builds (sms:<digits>?&body=…,
// mailto:…?subject=…&body=…). tel: goes through the E.164
// form for 10-digit US numbers, like channelLinks.
export function smsHref(phone: string, body: string): string | null {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return null;
  return `sms:${digits}?&body=${encodeURIComponent(body)}`;
}

export function telHref(phone: string): string | null {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return null;
  return digits.length === 10 ? `tel:+1${digits}` : `tel:${digits}`;
}

export function mailtoHref(email: string, subject: string, body: string): string | null {
  const clean = (email || '').trim();
  if (!clean) return null;
  return `mailto:${clean}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
