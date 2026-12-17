// Slice 180 — State Creative Finance Rules: the registry
// behind the Creative Finance Desk's state picker.
//
// SOURCE OF TRUTH AND HONESTY RULES, same discipline as the
// code-violations registry (lib/code-violations.ts):
//
//   * FLORIDA is the only verified entry. Its figures are
//     the ones the platform's own Florida work already runs
//     on: deed documentary stamps $0.70 per $100 of total
//     consideration (Miami-Dade: $0.60 per $100 plus a $0.45
//     per $100 surtax on non-single-family property), note
//     documentary stamps $0.35 per $100, nonrecurring
//     intangible tax $2.00 per $1,000, and consideration that
//     INCLUDES the unpaid balance of a subject-to mortgage.
//   * Every other state + DC is present by name and code
//     ONLY, with verified: false and NO rates, tiers,
//     timelines, or notes. A founder-pasted AI matrix of
//     50-state tax and wholesaling law was REFUSED for this
//     registry: unverified legal data is never published as
//     platform fact, because a wrong tier or rate can steer
//     a wholesaler into a licensing violation. A state earns
//     a full entry only when its figures are checked against
//     its actual statutes — the same county-by-county
//     discipline the coverage counters elsewhere keep.
//   * The coverage line counts verified states only. Today
//     that count is 1.

export interface StateCreativeRule {
  code: string;
  name: string;
  // True only when this entry's figures were checked against
  // the state's actual law. Unverified entries carry nothing
  // beyond the name and code — every other field is absent,
  // never zero-filled, so no surface can render a guessed
  // rate or tier by accident.
  verified: boolean;
  securityInstrument?: string;
  foreclosureType?: string;
  closingAgentType?: string;
  // Florida-style expressions, in words and in the per-$100 /
  // per-$1,000 units Florida law itself uses.
  deedDocStamps?: string;
  miamiDadeRule?: string;
  noteDocStamps?: string;
  intangibleTax?: string;
  considerationIncludesSubto?: boolean;
  wholesalingTier?: string;
  complianceNotes?: string;
}

const FLORIDA: StateCreativeRule = {
  code: 'FL',
  name: 'Florida',
  verified: true,
  securityInstrument: 'Mortgage',
  foreclosureType: 'Judicial',
  closingAgentType: 'Attorney or title company (attorney customary for creative files)',
  deedDocStamps: '$0.70 per $100 of total consideration',
  miamiDadeRule:
    'Miami-Dade County: $0.60 per $100, plus a $0.45 per $100 surtax on property other than a single-family residence (1.05% combined).',
  noteDocStamps: '$0.35 per $100 of the new note',
  intangibleTax: '$2.00 per $1,000 of the new recorded mortgage',
  considerationIncludesSubto: true,
  wholesalingTier:
    'Disclosure — Florida requires written disclosure of the intent to assign, and Fla. Stat. Ch. 475 bars marketing a property you do not own without a real estate license: market only your assignable contract interest, never the property itself.',
  complianceNotes:
    'Deed doc stamps are figured on the TOTAL consideration, including the unpaid balance of any subject-to or assumed mortgage — not just the cash down. Statutory disclosures where they apply: Radon Gas (\u00a7 404.056), Property Tax Summary (\u00a7 689.261), Flood Disclosure (\u00a7 689.302), HOA / Condo summaries (\u00a7\u00a7 720.401 / 718.503). A wrap to an owner-occupant buyer triggers federal Dodd-Frank / Regulation Z underwriting by a licensed Mortgage Loan Originator.',
};

// Every other jurisdiction: name and code only, verified
// false, nothing else. Order is alphabetical by name, with
// Florida in its alphabetical place (marked verified).
const UNVERIFIED: ReadonlyArray<readonly [string, string]> = [
  ['AL', 'Alabama'],
  ['AK', 'Alaska'],
  ['AZ', 'Arizona'],
  ['AR', 'Arkansas'],
  ['CA', 'California'],
  ['CO', 'Colorado'],
  ['CT', 'Connecticut'],
  ['DE', 'Delaware'],
  ['DC', 'District of Columbia'],
  ['GA', 'Georgia'],
  ['HI', 'Hawaii'],
  ['ID', 'Idaho'],
  ['IL', 'Illinois'],
  ['IN', 'Indiana'],
  ['IA', 'Iowa'],
  ['KS', 'Kansas'],
  ['KY', 'Kentucky'],
  ['LA', 'Louisiana'],
  ['ME', 'Maine'],
  ['MD', 'Maryland'],
  ['MA', 'Massachusetts'],
  ['MI', 'Michigan'],
  ['MN', 'Minnesota'],
  ['MS', 'Mississippi'],
  ['MO', 'Missouri'],
  ['MT', 'Montana'],
  ['NE', 'Nebraska'],
  ['NV', 'Nevada'],
  ['NH', 'New Hampshire'],
  ['NJ', 'New Jersey'],
  ['NM', 'New Mexico'],
  ['NY', 'New York'],
  ['NC', 'North Carolina'],
  ['ND', 'North Dakota'],
  ['OH', 'Ohio'],
  ['OK', 'Oklahoma'],
  ['OR', 'Oregon'],
  ['PA', 'Pennsylvania'],
  ['RI', 'Rhode Island'],
  ['SC', 'South Carolina'],
  ['SD', 'South Dakota'],
  ['TN', 'Tennessee'],
  ['TX', 'Texas'],
  ['UT', 'Utah'],
  ['VT', 'Vermont'],
  ['VA', 'Virginia'],
  ['WA', 'Washington'],
  ['WV', 'West Virginia'],
  ['WI', 'Wisconsin'],
  ['WY', 'Wyoming'],
];

export const STATE_CREATIVE_RULES: StateCreativeRule[] = [
  ...UNVERIFIED.slice(0, 9).map(([code, name]) => ({ code, name, verified: false })),
  FLORIDA,
  ...UNVERIFIED.slice(9).map(([code, name]) => ({ code, name, verified: false })),
];

export function getStateCreativeRule(code: string): StateCreativeRule | null {
  return STATE_CREATIVE_RULES.find((s) => s.code === code) ?? null;
}

// The coverage count: verified entries only. Today: 1.
export const VERIFIED_CREATIVE_STATES = STATE_CREATIVE_RULES.filter((s) => s.verified).length;
