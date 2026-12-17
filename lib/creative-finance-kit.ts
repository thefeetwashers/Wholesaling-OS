// Slice 180 — Creative Finance Execution Kit content: the
// clause template packet, the printable seller intake &
// underwriting sheet, the partner vetting checklist, and the
// Florida closing workflow steps.
//
// HONEST RULES, kept here and on every surface that renders
// this file:
//   * Templates carry [BRACKETED BLANKS] only. No field is
//     ever prefilled — not from an offer row, not from a
//     profile, not from an example. Printing is the only
//     action any of these surfaces offers.
//   * Every clause template is headed with the attorney
//     framing below. These are operational templates for a
//     Florida real estate attorney to adapt and approve —
//     the platform does not draft anyone's legal documents,
//     and none of this is legal advice.
//   * No law firm, title company, loan servicer, insurer, or
//     guide is named anywhere as a partner or recommendation
//     — the same no-named-partners rule the rest of the
//     platform keeps. Roles are named generically.
//   * Day ranges in the workflow are typical practice
//     guidance, labeled as typical — never a promised
//     timeline.

// ---------------------------------------------------------------------------
// Clause templates
// ---------------------------------------------------------------------------

export const CLAUSE_TEMPLATE_HEADER =
  'Template for your Florida real estate attorney to adapt and approve before use \u2014 the platform does not draft your legal documents and this is not legal advice.';

export interface ClauseTemplate {
  id: 'subject_to' | 'seller_carry' | 'assignment' | 'roi' | 'due_on_sale';
  title: string;
  intro: string;
  body: string;
}

export const CLAUSE_TEMPLATES: ClauseTemplate[] = [
  {
    id: 'subject_to',
    title: 'Subject-To Acquisition Clause',
    intro:
      'For the creative finance addendum to the purchase agreement, where the buyer takes title and the seller\u2019s existing loan stays in place.',
    body: [
      'Buyer is acquiring the Property located at [PROPERTY ADDRESS] subject to Seller\u2019s existing mortgage loan(s) of record with [LENDER NAME], with an approximate unpaid principal balance of $[AMOUNT] (the "Underlying Loan"). Buyer does not formally assume personal liability for the Underlying Loan, and Seller acknowledges that title transfer may constitute an event permitting the lender to invoke a due-on-sale clause. Buyer agrees to remit all future monthly principal, interest, tax, and insurance payments through a licensed third-party loan servicing company.',
    ].join('\n'),
  },
  {
    id: 'seller_carry',
    title: 'Seller-Carry Second Lien Clause',
    intro:
      'For the addendum, where the seller carries part of the price as a junior note. The note itself and the mortgage that secures it are separate instruments your attorney drafts \u2014 never terms typed into the contract body.',
    body: [
      'Seller agrees to carry a purchase-money promissory note and subordinate mortgage in the principal amount of $[AMOUNT] at [RATE]% interest per annum, amortized over [AMORTIZATION YEARS] years, with monthly payments of $[AMOUNT] and a balloon payment due [BALLOON MONTHS] months from Closing. There shall be no penalty for full or partial prepayment at any time.',
    ].join('\n'),
  },
  {
    id: 'assignment',
    title: 'Assignment & Wholesaling Protection Clause',
    intro:
      'For the purchase agreement, so the right to assign is in the contract itself and disclosed to the seller in writing \u2014 not a surprise at the closing table.',
    body: [
      'Buyer, [YOUR LLC NAME] and/or Assigns, may assign this Agreement and all equitable rights hereunder to a third-party assignee prior to Closing without Seller\u2019s further consent. Upon assignment, Assignee shall assume all obligations of Buyer under this Agreement.',
      '',
      'Buyer discloses to Seller, in writing and before Closing, that Buyer may market and assign its equitable contract interest to another buyer for a fee. Consistent with Florida law (Fla. Stat. Ch. 475), Buyer markets only its assignable contract interest \u2014 never the Property itself, which Buyer does not own.',
    ].join('\n'),
  },
  {
    id: 'roi',
    title: 'Authorization to Release Information',
    intro:
      'A standalone form the seller signs, so you and your loan servicer can verify the underlying loan directly with the lender. Print it, fill it in by hand with the seller, and send it to the lender \u2014 this page sends nothing anywhere.',
    body: [
      'AUTHORIZATION TO RELEASE INFORMATION',
      '',
      'Seller name(s): ______________________________________________',
      'Property address: ______________________________________________',
      'Lender / loan servicer: ______________________________________________',
      'Loan number: ______________________________________________',
      '',
      'I authorize the lender / servicer named above to release information about my loan \u2014 including the current unpaid principal balance, interest rate, payment history, escrow balances and statements, arrears, and payoff figures \u2014 to the following parties, and to discuss the loan with them directly:',
      '',
      'Buyer: [BUYER NAME / ENTITY]',
      'Buyer\u2019s loan servicing company: [SERVICING COMPANY NAME]',
      'Buyer\u2019s closing attorney / title company: [CLOSING AGENT NAME]',
      '',
      'This authorization stays in effect until I revoke it in writing to the lender.',
      '',
      'Escrow transfer: All existing hazard insurance and tax escrow balances held by the lender for this loan shall transfer to Buyer at Closing without reimbursement credit to Seller, unless otherwise agreed in writing.',
      '',
      'Seller signature: ______________________________  Date: ______________',
      'Seller signature: ______________________________  Date: ______________',
    ].join('\n'),
  },
  {
    id: 'due_on_sale',
    title: 'Due-on-Sale Acknowledgment',
    intro:
      'A standalone disclosure both parties sign, so the central risk of a subject-to transfer is on paper between the buyer and the seller \u2014 never discovered later.',
    body: [
      'DUE-ON-SALE ACKNOWLEDGMENT',
      '',
      'Property: [PROPERTY ADDRESS]',
      'Underlying lender: [LENDER NAME]   Loan number: [LOAN NUMBER]',
      '',
      'Seller and Buyer acknowledge all of the following:',
      '',
      '1. The Underlying Loan\u2019s documents give the lender the contractual right, on a transfer of title without the lender\u2019s prior written consent, to declare the entire loan balance due at once \u2014 the due-on-sale clause (see the Garn-St Germain Act, 12 U.S.C. \u00a7 1701j-3).',
      '2. This transfer is made without the lender\u2019s prior written consent. The lender may exercise that right at any time after the transfer, even while every payment is current.',
      '3. Buyer does not assume personal liability for the Underlying Loan. Seller remains liable on the note Seller signed.',
      '4. Buyer will make every payment on the Underlying Loan through a licensed third-party loan servicing company, which pays the lender and sends Seller a receipt for every payment, so Seller can verify the loan is being paid.',
      '5. Both parties have been advised to have this transaction reviewed by their own Florida real estate attorney before signing.',
      '',
      'Seller signature: ______________________________  Date: ______________',
      'Seller signature: ______________________________  Date: ______________',
      'Buyer signature: ______________________________  Date: ______________',
    ].join('\n'),
  },
];

// Render the whole packet as the one printable document the
// Under Contract Kit prints: every template, each under the
// attorney header, blanks untouched.
export function buildClausePacketText(): string {
  const parts: string[] = [
    'CREATIVE FINANCE CLAUSE TEMPLATE PACKET (FLORIDA)',
    '',
    CLAUSE_TEMPLATE_HEADER,
    '',
    'Fill the [bracketed blanks] in by hand, with your attorney. Nothing in this packet was filled in for you, and nothing here is a signed or binding document.',
  ];
  for (const t of CLAUSE_TEMPLATES) {
    parts.push('', '============================================================', '', t.title.toUpperCase(), '', CLAUSE_TEMPLATE_HEADER, '', t.intro, '', t.body);
  }
  parts.push(
    '',
    '============================================================',
    '',
    'Bring this packet to your Florida real estate attorney and let them adapt and approve every clause for your deal before anything is signed.'
  );
  return parts.join('\n');
}

// ---------------------------------------------------------------------------
// Printable seller intake & underwriting sheet — a blank
// worksheet. Every field is a blank line or an empty checkbox;
// nothing is prefilled and nothing typed anywhere is stored.
// ---------------------------------------------------------------------------

export const INTAKE_SHEET_HEADER =
  'A worksheet for your own notes on a call or a visit. Fill it in by hand \u2014 nothing on this sheet is stored, sent, or shared anywhere.';

export function buildIntakeSheetText(): string {
  const lines: string[] = [
    'CREATIVE FINANCE SELLER INTAKE & UNDERWRITING SHEET',
    '',
    INTAKE_SHEET_HEADER,
    '',
    'Lead ID: _______________   Date: _______________   Acquisitions rep: _______________',
    '',
    '1. SELLER & PROPERTY INFORMATION',
    'Seller full legal name(s): ______________________________________________',
    'Phone / email: ______________________________________________',
    'Property address: ______________________________________________',
    'City / county / state / ZIP: ______________________________________________',
    'Property type:  \u2610 Single-family   \u2610 2\u20134 unit multifamily   \u2610 5+ commercial   \u2610 Vacant land',
    'Occupancy:  \u2610 Owner-occupied   \u2610 Tenant-occupied (rent $_______/mo)   \u2610 Vacant',
    'Listed on MLS?  \u2610 No   \u2610 Yes (agent / brokerage: ______________________________)',
    '',
    '2. MOTIVATION & TIMELINE',
    'Primary reason for selling: ______________________________________________',
    'Ideal closing date: ______________________________________________',
    'What happens if it does not sell in that timeframe? ______________________________________________',
    'Asking price / net walk-away number desired: $______________',
    '',
    '3. CONDITION & OPERATING EXPENSES',
    'Estimated as-is value (ARV): $______________   Estimated repairs: $______________',
    'Major systems age:  Roof ______ yrs   HVAC ______ yrs   Plumbing / electrical ______________',
    'Annual property taxes: $______________ ($______________/mo)   Delinquent taxes?  \u2610 Yes   \u2610 No',
    'Annual homeowners insurance: $______________ ($______________/mo)',
    'HOA / COA dues: $______________/mo   Special assessments / PACE liens? ____________________________',
    '',
    '4. EXISTING DEBT & MORTGAGE VERIFICATION (SUBJECT-TO / HYBRID)',
    'Owned free & clear?  \u2610 Yes (skip to section 5)   \u2610 No (complete below)',
    '1st lien lender / servicer: ______________________________________________',
    'Loan type:  \u2610 Conventional   \u2610 FHA   \u2610 VA   \u2610 USDA   \u2610 Private / hard money',
    'Approximate principal balance: $______________   Interest rate: __________%',
    'Monthly payment (total): $______________   Includes escrow (taxes / insurance)?  \u2610 Yes   \u2610 No',
    'Loan status:  \u2610 Current   \u2610 Behind ______ months (total arrears $______________)',
    '2nd lien / HELOC / solar / IRS / municipal liens: ______________________________________________',
    '',
    '5. CREATIVE OFFER STRUCTURING & COMPLIANCE CHECK',
    'Recommended structure:  \u2610 Pure Subject-To   \u2610 Pure Seller Financing   \u2610 Hybrid (Sub-To + Seller Carry)   \u2610 Novation / Lease Option',
    'Purchase price: $______________   Cash down payment: $______________',
    'Sub-To 1st lien: $______________ @ __________%  ($______________/mo P&I)',
    'Seller-carry 2nd lien: $______________ @ __________%   Amort ______ yrs   Balloon ______ yrs   ($______________/mo)',
    'Security instrument for this state:  \u2610 Mortgage   \u2610 Deed of Trust   \u2610 Security Deed   (verify the state in the analyzer \u2014 only Florida is verified there today)',
    'Wholesaling route:  \u2610 Assignment with written disclosure   \u2610 Double close   (follow your state\u2019s rules \u2014 ask your attorney)',
    'Seller in foreclosure / notice of default filed?  \u2610 No   \u2610 Yes (state distressed-home rules and extra notices may apply \u2014 attorney review before any contract)',
    '',
    '6. NEXT ACTIONS',
    '\u2610  Sent the Authorization to Release Information to the seller',
    '\u2610  Opened title & ordered the municipal lien search with an investor-friendly closing agent',
    '\u2610  Confirmed the third-party loan servicer & a DP-3 landlord insurance quote',
    '\u2610  Submitted the written creative offer / addendum (attorney-reviewed)',
  ];
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Partner vetting checklist — the questions to ask a
// transactional lender or a closing agent BEFORE a creative
// file depends on them. Criteria are what to verify, in the
// partner's own written answer — no market rates or fee
// benchmarks are stated as fact, because fees vary by lender
// and by deal.
// ---------------------------------------------------------------------------

export const VETTING_HEADER =
  'Ask these before you send a creative file to any lender or closing agent. A partner who cannot answer them in writing is not vetted yet \u2014 no matter what their website says. This platform does not recommend or endorse any specific lender, title company, attorney, or servicer; this checklist is how you vet your own.';

export function buildVettingChecklistText(): string {
  const lines: string[] = [
    'PARTNER VETTING CHECKLIST \u2014 TRANSACTIONAL LENDERS & CLOSING AGENTS',
    '',
    VETTING_HEADER,
    '',
    'A. TRANSACTIONAL LENDER (FOR DOUBLE CLOSES) \u2014 VERIFY EACH IN WRITING',
    '\u2610  Creative / subject-to familiarity: they explicitly fund the A-to-B side of deals where an existing mortgage stays in place \u2014 many transactional lenders only understand cash-to-cash double closes and stall when a lien remains.',
    '\u2610  Full fee, in writing, before you commit: the total fee, how it is calculated, the minimum if any, and confirmation of $0 upfront application fees. Compare it against the spread on YOUR deal \u2014 the fee that fits one deal eats another.',
    '\u2610  Extended hold: if the B-to-C buyer\u2019s funds land a day or two late, is there an extended bridge option, and what does it cost? Get the term and the price before you need it.',
    '\u2610  Proof of funds speed: can they issue a proof-of-funds letter in your entity\u2019s name the same day you ask? Listing agents and sellers\u2019 attorneys will ask for it.',
    '\u2610  Same-agent rule: they will fund with both closings at the same title company / closing attorney, and they confirm the end buyer\u2019s funds are in escrow before releasing yours.',
    '',
    'B. CLOSING ATTORNEY / TITLE COMPANY \u2014 ASK THESE FOUR QUESTIONS',
    '1. "Does your title underwriter insure subject-to acquisitions where the existing mortgage remains on title as a permitted exception?" (If every lien must be paid off at closing, they are the wrong office for creative files \u2014 move on.)',
    '2. "Do you handle same-day A-to-B / B-to-C double closings using transactional funding, where the B-to-C funds satisfy the A-to-B loan?"',
    '3. "Do you prepare custom seller-carry promissory notes, wraparound mortgages, limited powers of attorney, and due-on-sale acknowledgments in-house?"',
    '4. "Can you coordinate directly with a third-party loan servicer and verify the escrow account transfer at closing?"',
    '',
    'Write the answers down, with the name of the person who gave them and the date. A "yes" on the phone that never reaches paper is not a vetting.',
  ];
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Slice 181 — the fee-collection papers: the Florida Written
// Assignment & Equitable Interest Disclosure, the Title
// Company Disbursement Instruction Sheet, and the Collecting
// Your Fee checklist.
//
// DIGIT RULE for the disclosure and the disbursement sheet:
// they contain NO digits at all — every amount, date, and
// deadline is a blank line the parties fill in by hand, so no
// figure can ever be mistaken for a platform default. (The
// checklist below is a process list, not a document a party
// signs; it carries no amounts either — the earnest money on
// a deal is that deal's own typed term, never a number this
// platform suggests.)
// ---------------------------------------------------------------------------

export function buildAssignmentDisclosureText(): string {
  const lines: string[] = [
    'FLORIDA WRITTEN ASSIGNMENT & EQUITABLE INTEREST DISCLOSURE',
    '',
    CLAUSE_TEMPLATE_HEADER,
    '',
    'Property: ______________________________________________',
    'Seller name(s): ______________________________________________',
    'Buyer / assignor: ______________________________________________',
    '',
    'The undersigned Seller acknowledges and agrees to each of the following, in plain words, before closing:',
    '',
    '\u2022  Buyer is acquiring an equitable interest in the Property under a written purchase agreement \u2014 Buyer does not yet own the Property, and this disclosure is not a deed.',
    '\u2022  Buyer may assign that equitable interest, and the purchase agreement itself, to another buyer before closing, and may earn a profit \u2014 an assignment fee \u2014 on that assignment. The amount of any assignment fee is set in the separate assignment agreement between Buyer and the assignee; it is not set by this disclosure and no amount is stated here.',
    '\u2022  Buyer may market its assignable contract interest to prospective assignees. Buyer does not market the Property itself, which Buyer does not own.',
    '\u2022  If an assignment happens, the assignee steps into Buyer\u2019s place under the purchase agreement and must perform its terms, including the closing. Seller\u2019s price and terms under the purchase agreement do not change because of an assignment.',
    '\u2022  Seller has had the opportunity to have this disclosure and the purchase agreement reviewed by Seller\u2019s own attorney before signing, and signs this disclosure freely.',
    '',
    'Seller signature: ______________________________  Date: ______________',
    'Seller signature: ______________________________  Date: ______________',
    'Buyer / assignor signature: ______________________________  Date: ______________',
  ];
  return lines.join('\n');
}

export const DISBURSEMENT_HEADER =
  'An operational instruction sheet for the closing agent \u2014 not a legal document. Every amount and instruction on it is a blank the parties complete for their own file; the closing agent\u2019s own figures and procedures govern.';

export function buildDisbursementInstructionText(): string {
  const lines: string[] = [
    'TITLE COMPANY DISBURSEMENT INSTRUCTION SHEET \u2014 ASSIGNMENT FEE',
    '',
    DISBURSEMENT_HEADER,
    '',
    'Property: ______________________________________________',
    'File / escrow reference: ______________________________________________',
    'Seller name(s): ______________________________________________',
    'Assignor (the wholesaler): ______________________________________________',
    'Assignee (the end buyer): ______________________________________________',
    'Closing agent / escrow officer: ______________________________________________',
    '',
    'INSTRUCTIONS FOR THE ESCROW OFFICER',
    '',
    '\u2610  Show the assignment fee as its own separate line on the settlement statement, payable to the assignor named above \u2014 not folded into the contract price and not netted against any other charge.',
    '     Assignment fee amount: $______________  Payable to: ______________________________________________',
    '\u2610  Credit the earnest money deposit already held in escrow toward the assignee\u2019s cash to close.',
    '     Earnest money held: $______________  Received from: ______________________________________________  On: ______________',
    '\u2610  Confirm the total cash to close with the assignee before the signing appointment, broken out as follows:',
    '     Cash down payment to Seller: $______________',
    '     Assignment fee (line above): $______________',
    '     Closing costs and title charges: $______________',
    '     State documentary stamps / transfer taxes: $______________',
    '     Arrears to be cured at closing, if any: $______________',
    '     Less earnest money already held: \u2212 $______________',
    '     TOTAL CASH TO CLOSE: $______________',
    '\u2610  Disburse the assignment fee to the assignor at funding, by the method the assignor and the closing agent agree in writing. Wire instructions are completed by the closing agent through its own secure process \u2014 they are never written on this sheet and never sent by ordinary email.',
    '\u2610  Before disbursing, confirm the deed has been signed and the file is cleared to record, and that the fee line on the final settlement statement matches the assignment agreement the parties signed.',
    '',
    'Prepared by: ______________________________  Date: ______________',
    'Acknowledged by the closing agent: ______________________________  Date: ______________',
  ];
  return lines.join('\n');
}

export function buildFeeCollectionChecklistText(): string {
  const lines: string[] = [
    'COLLECTING YOUR FEE \u2014 THE ASSIGNMENT FEE CHECKLIST',
    '',
    'How an assignment fee actually reaches you: it is paid by the closing agent out of escrow at closing, as its own line on the settlement statement. It is never paid by the seller handing you money, and this platform never touches it \u2014 the platform records payments after the fact; it does not move them.',
    '',
    '\u2610  Assignable contract, signed. The purchase agreement carries the assignment language (the Assignment & Wholesaling Protection clause in the clause packet) and the seller has signed the Florida Written Assignment & Equitable Interest Disclosure in this Kit.',
    '\u2610  Assignment signed through the platform\u2019s existing draft. Use the Assignment of Contract (DRAFT) tab in this same Under Contract Kit, on the offer \u2014 it is generated from the offer\u2019s own typed numbers. There is no second assignment generator, and the fee on it is the fee you typed on the offer, never a platform figure.',
    '\u2610  Earnest money wired to the title company. The amount and whether it is refundable are the deal\u2019s own terms, typed by you into your documents \u2014 this platform sets no earnest-money amount and no default. Confirm the title company actually received it; a promise of a wire is not a deposit.',
    '\u2610  Package sent to the closing agent: the signed purchase agreement, the signed assignment, the signed disclosure, and the Disbursement Instruction Sheet from this Kit, completed for this file.',
    '\u2610  Fee line verified before signing. Read the preliminary settlement statement and find your assignment fee as its own line, in the right amount, payable to your entity. If it is missing or wrong, stop and have it corrected before anyone signs \u2014 after funding is the wrong time to discover it.',
    '\u2610  Fee recorded after closing. When the wire lands, record the payment on the Payouts & W-9 desk so your books, your tax records, and any partner split all read from the same number.',
  ];
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Florida creative closing workflow — the five steps, in
// order. Day ranges are the typical ranges from practice,
// labeled as typical everywhere they render.
// ---------------------------------------------------------------------------

export interface ClosingWorkflowStep {
  step: number;
  title: string;
  typicalDays: string;
  points: string[];
  // Where the platform itself carries part of this step, in
  // words + the route. Absent when no surface exists — never
  // a pointer to a page that does not do the job.
  platformPointer?: { text: string; href: string };
}

export const WORKFLOW_TYPICAL_NOTE =
  'Day ranges are typical guidance, not a promised timeline \u2014 your closing agent sets the real dates for your file.';

export const FLORIDA_CLOSING_WORKFLOW: ClosingWorkflowStep[] = [
  {
    step: 1,
    title: 'Open title & order the municipal lien search',
    typicalDays: 'Days 1\u20133',
    points: [
      'Submit the executed purchase agreement, the creative finance addendum, and the signed Authorization to Release Information to your Florida closing attorney or investor-friendly title company.',
      'Order the title commitment AND a municipal lien / code enforcement search. In Florida counties like Broward, St. Lucie, and Charlotte this catches unrecorded utility and code fines that a standard title search misses.',
      'Vet the closing agent first if they are new to you \u2014 a standard retail title office may decline a subject-to or wrap file outright.',
    ],
    platformPointer: { text: 'Find closing companies in the Title Directory, and vet them with the Partner Vetting Checklist in the Under Contract Kit.', href: '/title-companies' },
  },
  {
    step: 2,
    title: 'Verify the underlying loan & escrow balances',
    typicalDays: 'Days 4\u20137',
    points: [
      'Use the signed Authorization to Release Information to get a current mortgage statement from the lender: the exact unpaid principal balance, the interest rate, per-diem interest, and arrears if any.',
      'Read the escrow account closely: a surplus or a shortage changes your real monthly cost the day you take over payments \u2014 Florida insurance premiums have made shortages common.',
      'Check the county tax bill for PACE (Property Assessed Clean Energy) liens \u2014 they ride with the property and must be paid off or factored into your debt service.',
    ],
  },
  {
    step: 3,
    title: 'Bind landlord / dwelling insurance',
    typicalDays: 'Days 8\u201310',
    points: [
      'Have an investor-savvy Florida insurance agent issue a DP-3 (Landlord) or Commercial Dwelling policy effective on the closing date.',
      'List your purchasing entity as the Named Insured, the underlying lender in the First Mortgagee clause, and the seller as an Additional Insured.',
      'Getting this right is what keeps the underlying lender from force-placing its own far more expensive policy when it sees the title transfer.',
    ],
  },
  {
    step: 4,
    title: 'Draft the instruments & calculate the Florida taxes',
    typicalDays: 'Days 11\u201313',
    points: [
      'The closing attorney prepares the Warranty Deed (with subject-to language), the Promissory Note, the recorded Mortgage, the Limited Power of Attorney, and the Due-on-Sale Disclosure.',
      'Deed documentary stamps: $0.70 per $100 of TOTAL consideration in most counties \u2014 and consideration includes the unpaid subject-to balance, not just your cash down. Miami-Dade: $0.60 per $100 plus a $0.45 per $100 surtax on non-single-family property.',
      'On a new seller-carry note: documentary stamps of $0.35 per $100 of the note, plus the nonrecurring intangible tax of $2.00 per $1,000 of the recorded mortgage.',
      'Verify all three against the preliminary settlement statement before closing day \u2014 the closing agent\u2019s figures govern.',
    ],
    platformPointer: { text: 'Run your own estimate first in the Florida Closing Taxes panel on this desk, so you can spot a settlement statement that does not match.', href: '/acquire' },
  },
  {
    step: 5,
    title: 'Close, record & onboard loan servicing',
    typicalDays: 'Day 14+',
    points: [
      'Sign the closing documents, wire the funds, and make sure the closing agent records the Deed and any seller-carry Mortgage in the county public records.',
      'Onboard the loan(s) with a licensed third-party loan servicing company, so payments, escrow disbursements, and the seller\u2019s proof of payment are handled by an institution \u2014 not by your word.',
      'The first payment receipt goes directly to the seller. That receipt is the trust the whole structure runs on.',
    ],
  },
];
