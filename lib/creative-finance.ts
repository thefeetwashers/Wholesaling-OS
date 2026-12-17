// Slice 179 — Creative Finance Desk: pure math, strategy
// education, the worked example, and the two Florida contract
// checklists.
//
// Creative finance here means the non-traditional acquisition
// and funding structures a wholesaler can offer a seller whose
// problem a bank mortgage does not solve: subject-to, seller
// financing, the hybrid of the two, a wraparound mortgage, and
// lease option / novation control.
//
// HONEST RULES, kept in this file and on every surface that
// renders it:
//   * The math functions are pure arithmetic on numbers the
//     USER types. No defaults, no estimates, no platform
//     numbers — a missing or invalid input returns null and
//     the UI shows nothing rather than a dressed-up guess.
//   * The worked example below is EXAMPLE MATH ONLY. It is a
//     static, read-only teaching card. It is never loaded into
//     a calculator input, never a default, and never saved to
//     any record. Its figures are DERIVED from monthlyPI in
//     this file, so the card can never drift from the math the
//     analyzer itself runs.
//   * No law firm, lender, loan servicer, or guide is named
//     anywhere as a partner or a recommendation. The copy says
//     "an investor-friendly Florida real estate attorney" and
//     "a licensed loan servicing company", generically — the
//     same no-named-partners rule the funding desk keeps.
//   * The checklists are checklists. This platform does NOT
//     draft subject-to addenda, promissory notes, or mortgages
//     — those are attorney documents, and every checklist says
//     so at the top. Education only; not legal or financial
//     advice.

// ---------------------------------------------------------------------------
// Pure math — no I/O, no state.
// ---------------------------------------------------------------------------

// Monthly principal + interest for a fully amortizing loan.
// Zero rate divides evenly across the term. A non-positive
// principal or term, a negative rate, or any non-finite input
// returns null — callers render a blank, never $0.
export function monthlyPI(
  principal: number,
  annualRatePct: number,
  termYears: number
): number | null {
  if (!Number.isFinite(principal) || !Number.isFinite(annualRatePct) || !Number.isFinite(termYears)) {
    return null;
  }
  if (principal <= 0 || termYears <= 0 || annualRatePct < 0) return null;
  const months = Math.round(termYears * 12);
  if (months <= 0) return null;
  if (annualRatePct === 0) return principal / months;
  const r = annualRatePct / 100 / 12;
  return (principal * r) / (1 - Math.pow(1 + r, -months));
}

// Balance still owed after `paymentsMade` monthly payments on a
// loan amortized over termYears — the balloon figure on a
// seller-carry note. Same guards as monthlyPI; a paymentsMade
// past the end of the term returns 0 (the loan is paid off),
// and a negative paymentsMade returns null.
export function remainingBalance(
  principal: number,
  annualRatePct: number,
  termYears: number,
  paymentsMade: number
): number | null {
  const pmt = monthlyPI(principal, annualRatePct, termYears);
  if (pmt === null) return null;
  if (!Number.isFinite(paymentsMade) || paymentsMade < 0) return null;
  const months = Math.round(termYears * 12);
  const made = Math.min(Math.floor(paymentsMade), months);
  if (made >= months) return 0;
  if (annualRatePct === 0) return principal - pmt * made;
  const r = annualRatePct / 100 / 12;
  const growth = Math.pow(1 + r, made);
  return principal * growth - pmt * ((growth - 1) / r);
}

export interface LienInput {
  principal: number;
  annualRatePct: number;
  termYears: number;
}

// Combined monthly debt service for a hybrid deal: the
// subject-to first lien plus the seller-carry second lien.
// Null when either lien's numbers are missing or invalid — a
// half-total would understate what the buyer must pay.
export function hybridMonthlyPayment(first: LienInput, second: LienInput): number | null {
  const a = monthlyPI(first.principal, first.annualRatePct, first.termYears);
  const b = monthlyPI(second.principal, second.annualRatePct, second.termYears);
  if (a === null || b === null) return null;
  return a + b;
}

// Monthly wraparound spread: what the wrap buyer pays you,
// minus every underlying payment you still owe. Can honestly
// come out negative — the analyzer shows it as typed, never
// floored at zero.
export function wrapMonthlySpread(
  wrapPayment: number | null,
  underlyingPayments: (number | null)[]
): number | null {
  if (wrapPayment === null || !Number.isFinite(wrapPayment)) return null;
  let owed = 0;
  for (const p of underlyingPayments) {
    if (p === null || !Number.isFinite(p)) return null;
    owed += p;
  }
  return wrapPayment - owed;
}

// Rental hold check: monthly rent minus monthly debt service
// minus monthly taxes and insurance (yearly figures the user
// types, divided by 12). This is the net BEFORE vacancy,
// maintenance, management, and reserves — every surface that
// shows it labels it exactly that way.
export function rentalNetBeforeReserves(input: {
  monthlyRent: number;
  monthlyDebtService: number;
  taxesYearly: number;
  insuranceYearly: number;
}): number | null {
  const { monthlyRent, monthlyDebtService, taxesYearly, insuranceYearly } = input;
  const all = [monthlyRent, monthlyDebtService, taxesYearly, insuranceYearly];
  if (all.some((v) => !Number.isFinite(v) || v < 0)) return null;
  if (monthlyRent <= 0) return null;
  return monthlyRent - monthlyDebtService - taxesYearly / 12 - insuranceYearly / 12;
}

// Round to cents for display. Display only — stored results
// keep full precision.
export function roundCents(n: number): number {
  return Math.round(n * 100) / 100;
}

// ---------------------------------------------------------------------------
// Florida closing taxes (Slice 180) — pure arithmetic on typed
// values, at the rates Florida law states. These are ESTIMATES
// for the settlement statement; the closing attorney or title
// company computes the official figures. A negative or
// non-finite input returns null; zero returns zero (a $0 note
// honestly carries $0 of note tax).
// ---------------------------------------------------------------------------

// Deed documentary stamp tax: $0.70 per $100 of TOTAL
// consideration in most Florida counties. Miami-Dade is the
// exception: $0.60 per $100, plus a $0.45 per $100 surtax on
// property other than a single-family residence — 1.05%
// combined when the toggle applies. Consideration INCLUDES
// the unpaid balance of any subject-to or assumed mortgage,
// not just the cash that changes hands.
export function floridaDeedDocStamps(
  totalConsideration: number,
  miamiDadeNonSingleFamily: boolean
): number | null {
  if (!Number.isFinite(totalConsideration) || totalConsideration < 0) return null;
  const rate = miamiDadeNonSingleFamily ? 0.0105 : 0.007;
  return totalConsideration * rate;
}

// Documentary stamp tax on a NEW promissory note (the
// seller-carry note): $0.35 per $100 of the note's face.
export function floridaNoteDocStamps(noteAmount: number): number | null {
  if (!Number.isFinite(noteAmount) || noteAmount < 0) return null;
  return noteAmount * 0.0035;
}

// Nonrecurring intangible tax on a NEW recorded mortgage:
// $2.00 per $1,000 of the secured amount.
export function floridaIntangibleTax(mortgageAmount: number): number | null {
  if (!Number.isFinite(mortgageAmount) || mortgageAmount < 0) return null;
  return mortgageAmount * 0.002;
}

// ---------------------------------------------------------------------------
// Strategy education — the five strategies, in plain words,
// with the primary risk stated in full on each one.
// ---------------------------------------------------------------------------

export interface CreativeStrategy {
  id: 'subject_to' | 'seller_financing' | 'hybrid' | 'wraparound' | 'lease_option_novation';
  name: string;
  howItWorks: string;
  bestSeller: string;
  primaryRisk: string;
}

export const CREATIVE_STRATEGIES: CreativeStrategy[] = [
  {
    id: 'subject_to',
    name: 'Subject-To ("Sub-To")',
    howItWorks:
      'The buyer takes title by deed, while the seller\u2019s existing mortgage stays in place and the buyer makes the payments on it. The loan is not formally assumed — the buyer takes the property "subject to" the debt that is already there.',
    bestSeller:
      'Low-equity or distressed sellers who need debt relief and hold a low interest rate (for example 2.5%\u20134%) that no new loan could match today.',
    primaryRisk:
      'The lender\u2019s due-on-sale clause: transferring title without the lender\u2019s consent gives the lender the contractual right to call the whole loan due. Payments staying current does not remove that right — both parties sign an acknowledgment that names it.',
  },
  {
    id: 'seller_financing',
    name: 'Seller Financing',
    howItWorks:
      'The seller acts as the bank, carrying a promissory note secured by a mortgage or deed of trust for the purchase price, minus any down payment. The buyer pays the seller monthly, like a loan — because it is one.',
    bestSeller:
      'Free-and-clear owners who want passive monthly installment income and the tax timing of an installment sale instead of one lump sum.',
    primaryRisk:
      'Short balloon terms — typically 3\u20137 years — mean the buyer must refinance or sell before the balloon comes due. If the money is not there at maturity, the deal unwinds at the worst moment.',
  },
  {
    id: 'hybrid',
    name: 'Hybrid Deal',
    howItWorks:
      'A subject-to takeover of the underlying first mortgage, combined with a seller-financed second lien that covers the seller\u2019s remaining equity. The low existing rate is preserved and the equity is paid out over time.',
    bestSeller:
      'Sellers who have both a low-rate existing mortgage and significant equity they want paid out over time instead of at the table.',
    primaryRisk:
      'Two separate payment streams to manage every month, and subordination questions if the buyer later tries to refinance — the second lien sits behind the first, and a new lender will have opinions about that.',
  },
  {
    id: 'wraparound',
    name: 'Wraparound Mortgage',
    howItWorks:
      'The seller creates a new, larger mortgage that "wraps around" the existing underlying loan, usually at a higher interest rate than the underlying loan carries. The buyer pays the wrap; the seller keeps paying the underlying loan out of it.',
    bestSeller:
      'Sellers who want to earn the interest-rate spread between the wrap and their underlying loan while selling at full market price.',
    primaryRisk:
      'In Florida a wrap requires third-party loan servicing and strict compliance with the federal Dodd-Frank and SAFE Act rules — an owner-occupant wrap buyer must be underwritten by a licensed Mortgage Loan Originator. This is the most compliance-heavy structure on this page.',
  },
  {
    id: 'lease_option_novation',
    name: 'Lease Option / Novation',
    howItWorks:
      'Lease Option: control the property under a lease with an exclusive right to buy it later, at a price agreed today. Novation: partner with the seller to renovate and market the property on the MLS to a retail buyer, replacing the original contract with the retail buyer\u2019s.',
    bestSeller:
      'Sellers who want a retail price, cannot discount for cash, or need time before they can move.',
    primaryRisk:
      'Time cuts both ways: the market can drop before the option is exercised, and a retail buyer\u2019s financing can stall a novation past the dates everyone planned around.',
  },
];

// ---------------------------------------------------------------------------
// The worked example — EXAMPLE MATH ONLY. Static and read-only:
// nothing here is an input, a default, or a record. Every figure
// is computed by monthlyPI above, so the card always agrees with
// the analyzer. The example: a $250,000 property, the seller
// owes $200,000 at 3.5%, and wants $50,000 for their equity —
// $10,000 cash down, the $200,000 loan taken subject-to, and a
// $40,000 seller-carry second at 5% amortized over 30 years.
// The wrap exit resells at $275,000 with a $250,000 wrap at 7.5%.
// ---------------------------------------------------------------------------

export const WORKED_EXAMPLE = (() => {
  const first = monthlyPI(200000, 3.5, 30) ?? 0;
  const second = monthlyPI(40000, 5, 30) ?? 0;
  const combined = first + second;
  const wrap = monthlyPI(250000, 7.5, 30) ?? 0;
  return {
    price: 250000,
    cashDown: 10000,
    firstLien: { principal: 200000, annualRatePct: 3.5, termYears: 30, payment: roundCents(first) },
    secondLien: { principal: 40000, annualRatePct: 5, termYears: 30, payment: roundCents(second) },
    combinedPayment: roundCents(combined),
    wrap: { principal: 250000, annualRatePct: 7.5, termYears: 30, payment: roundCents(wrap) },
    wrapSpread: roundCents(wrap - combined),
  };
})();

// ---------------------------------------------------------------------------
// Contract checklists — checklists only. The platform does not
// draft subject-to addenda, promissory notes, or mortgages.
// Each checklist is headed with the instruction to work with
// the buyer's own Florida real estate attorney.
// ---------------------------------------------------------------------------

export const CHECKLIST_HEADER =
  'Checklist for working with your Florida real estate attorney — the platform does not draft these documents. This checklist is education only, not legal advice.';

export interface ContractChecklist {
  id: 'subject_to' | 'seller_financing';
  title: string;
  intro: string;
  items: string[];
}

export const CONTRACT_CHECKLISTS: ContractChecklist[] = [
  {
    id: 'subject_to',
    title: 'Subject-To Contract & Closing Checklist',
    intro:
      'Standard FAR/BAR contracts are not built for creative acquisitions without custom addenda drafted by a Florida real estate attorney. Before a subject-to closing, the transaction file should cover:',
    items: [
      'Subject-To Addendum — states explicitly that the buyer is taking title subject to the existing mortgage, without formally assuming personal liability for the debt.',
      'Due-on-Sale Acknowledgment — a standalone disclosure, signed by both parties, acknowledging that transferring title gives the underlying lender the contractual right to call the loan due, even while payments stay current.',
      'Authorization to Release Information — signed by the seller, so you and your loan servicer can verify loan balances, escrow statements, and payoff figures directly with the lender.',
      'Limited Power of Attorney — specific to this property, so you can handle insurance claims, escrow adjustments, and HOA communications after closing.',
      'Third-party loan servicing in place — payments routed through a licensed loan servicing company, so the seller has verifiable proof the underlying mortgage is being paid on time.',
      'Insurance updated — the policy moved to a landlord / dwelling policy listing your purchasing entity as the named insured and the underlying lender as mortgagee.',
      'Escrow shortage checked — verify whether the seller\u2019s existing escrow account has a shortage before you take over the payments; Florida insurance costs have surged, and a shortage becomes your bill.',
      'Florida statutory disclosures, at or before contract execution where they apply — Radon Gas (Fla. Stat. \u00a7 404.056), Property Tax Summary (\u00a7 689.261), Flood Disclosure (\u00a7 689.302), and HOA / Condo summaries (\u00a7\u00a7 720.401 / 718.503).',
    ],
  },
  {
    id: 'seller_financing',
    title: 'Seller Financing & Promissory Note Checklist',
    intro:
      'A seller-carried deal lives or dies on its paper. The note and the mortgage are separate, attorney-drafted instruments — never terms typed into the purchase contract body. Before closing, the file should cover:',
    items: [
      'Attorney-drafted Seller Financing Addendum — principal amount, interest rate, amortization schedule, balloon maturity date, and grace periods, all stated.',
      'A separate Promissory Note — the buyer\u2019s promise to pay, drafted as its own document, never embedded inside the purchase contract.',
      'A recordable Mortgage — recorded against the property to secure the note.',
      'Florida Documentary Stamp Tax — $0.35 per $100 of the debt, accounted for at closing.',
      'Nonrecurring Intangible Tax — $2.00 per $1,000 of the debt, accounted for at closing.',
      'No-prepayment-penalty clause — so you can refinance or sell early without paying a penalty for it.',
      'Florida usury check — interest is capped at 18% per annum for loans under $500,000; your attorney confirms the note sits inside the cap.',
      'Dodd-Frank / SAFE Act check — under federal Regulation Z (12 CFR \u00a7 1026.36), a seller financing more than 1 to 3 owner-occupied residential properties in a 12-month period can trigger licensed Mortgage Loan Originator and Ability-to-Repay requirements. Business-purpose loans to an entity for investment property are generally exempt — your attorney confirms which side of the line your deal is on before closing.',
    ],
  },
];

// Render one checklist as the plain-text document the Under
// Contract Kit prints — the kit's existing document pattern.
export function buildChecklistText(checklist: ContractChecklist): string {
  const lines: string[] = [
    checklist.title.toUpperCase(),
    '',
    CHECKLIST_HEADER,
    '',
    checklist.intro,
    '',
    ...checklist.items.map((item) => `\u2610  ${item}`),
    '',
    'Bring this list to your attorney and let them draft the documents. Nothing on this page is a contract, a note, or a mortgage.',
  ];
  return lines.join('\n');
}
