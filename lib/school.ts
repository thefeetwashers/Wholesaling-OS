import { supabase, supabaseConfigured } from './supabase';

// Slice 122 — WholesalingOS School 7-Day Deal Launch Bootcamp.
// The curriculum is drawn ONLY from material the platform already
// teaches: the lessons wall on the homepage, the /learn lessons,
// the Pull-the-List playbooks, the 17 call, letter, and video scripts, the
// calculators, the escrow desk, and the funding flow. No new legal
// or financial claims, no invented statistics. Each lesson ends at
// the same door — the 90-day free trial. Progress lives in
// school_progress (one row per user per day); the Verified Operator
// badge is set only on the day-7 row when the Day 7 quiz is passed,
// and means exactly "completed the 7-day bootcamp and passed the
// Day 7 check" — never a license or regulatory certification.

export interface BootcampStep {
  h: string;
  body: string[];
}

export interface BootcampDay {
  day: number;
  slug: string;
  icon: string;
  title: string;
  dek: string;
  minutes: number;
  steps: BootcampStep[];
  links: { label: string; href: string }[];
}

export const BOOTCAMP: BootcampDay[] = [
  {
    day: 1,
    slug: 'day-1-buyers-first-deals-second',
    icon: '💵',
    title: 'Buyers First, Deals Second',
    dek: 'How to build a real cash-buyer buy box before pulling a single list — because a contract with no buyer is a liability with a deadline.',
    minutes: 6,
    steps: [
      {
        h: 'A contract with no buyer is a liability with a deadline',
        body: [
          'Most contracts are signed on the fifth to twelfth conversation, not the first — and a deal nobody wants teaches an expensive lesson. Enter your buyers and their buy boxes BEFORE you chase sellers. The platform matches from criteria, so a deal that matches a real buyer is a deal you can actually move.',
          'Your first job is not a list. It is a room full of buyers who have told you, in writing, what they buy, where, and for how much.',
        ],
      },
      {
        h: 'Publish a buy box, not a wish',
        body: [
          'A buy box states the property types, the cities and states, and the price range a buyer will actually close on. Cash buyers register free on WholesalingOS, publish their buy box, and get matched to deals by area and criteria.',
          'A buyer’s tier on this platform is earned from closings the platform itself counted — never bought, never self-declared. That is the record you are building toward, one closed deal at a time.',
        ],
      },
      {
        h: 'Then pull your first list',
        body: [
          'Once buyers are waiting, the lists in Day 2 have somewhere to go. A lead that matches a buy box is a lead with a buyer attached — work those first, every morning.',
        ],
      },
    ],
    links: [
      { label: 'See how buyer tiers are earned', href: '/learn/finding-off-market-property-from-official-records' },
      { label: 'Run your first deal’s numbers', href: '/' },
    ],
  },
  {
    day: 2,
    slug: 'day-2-official-county-records-playbook',
    icon: '🗂️',
    title: 'Official County Records Playbook (All 67 Florida Counties & Nationwide)',
    dek: 'Step-by-step guides to pulling lis pendens, probate, tax deeds, and code violations directly from official county clerks — without scraped lists.',
    minutes: 9,
    steps: [
      {
        h: 'The signals are filings, not secrets',
        body: [
          'A lis pendens says a foreclosure has started. A probate filing says a family now holds a house it may not want. A code violation says a property is costing its owner money and attention. A tax delinquency list says the county will eventually sell the debt — or the deed.',
          'Every one of those is a public record at your county clerk, court, code enforcement office, or tax collector. The wholesaler’s skill is not finding a hidden database; it is pulling the right list on a rhythm and working it lawfully.',
        ],
      },
      {
        h: 'Pull one list at a time, by hand',
        body: [
          'Open the clerk’s official records search, set the document type, set the last 30 days, and work the results: owner name, property address or parcel, the filer. Run each parcel through the property appraiser for the owner’s mailing address — the difference between the property address and the mailing address is the classic absentee signal.',
          'WholesalingOS keeps verified links to these doors for all 67 Florida counties plus a nationwide county-records directory, and the Pull-the-List playbooks inside the office walk each list — probate, tax deed, lis pendens, code violations, divorce, evictions — one at a time.',
        ],
      },
      {
        h: 'Tag what you observed, with the date',
        body: [
          'A lead is worth what you know about it. Record the signal as a distress tag with the date you observed it, and the platform turns your tags into a work order: a call queue sorted by follow-ups and signals, and a market watch that tells you when each list is due to be pulled again.',
          'Never record what you did not see. An estimated signal presented as an observed one poisons every decision after it.',
        ],
      },
      {
        h: 'Government auctions are doors, not a feed',
        body: [
          'The government sells real estate every week — tax deeds, foreclosures, seized property, surplus land — through the county clerk, the tax collector, and federal agency channels. Each channel has its own calendar, deposit rules, and title quality, and none of them is a single national website.',
          'Auction property is sold as-is, often without interior access, and tax deed property can carry liens that survive the sale. Before any bid: pull the parcel on the county property appraiser, check the clerk’s records for liens and the case file, and set your maximum bid from the math.',
        ],
      },
    ],
    links: [
      { label: 'Finding deals on government websites', href: '/learn/finding-deals-on-government-websites' },
      { label: 'Finding off-market property from official records', href: '/learn/finding-off-market-property-from-official-records' },
    ],
  },
  {
    day: 3,
    slug: 'day-3-running-real-deal-math',
    icon: '🧮',
    title: 'Running Real Deal Math (70% Rule, MAO & DSCR)',
    dek: 'An interactive walkthrough using WholesalingOS’s built-in calculators — the same math the office runs on every deal.',
    minutes: 7,
    steps: [
      {
        h: 'The 70% rule and your Maximum Allowable Offer',
        body: [
          'MAO = (ARV × 70%) − repairs − your fee. Offer above it and the deal stops working for everyone. The platform’s floor is $10,000 on a house and $5,000 on land, always capped by the room actually in the deal.',
          'Run it on the homepage calculators before you ever sign up — your numbers never leave the page. Then run it again inside the office on a real lead, where the repair estimator and the equity flag fill the same fields from the record.',
        ],
      },
      {
        h: 'Split it, then net it',
        body: [
          'JV deals split the fee; every deal loses a little to referrals and costs. Run both before you celebrate either. Assignment income is ordinary income — the net sheet shows what you kept, and the habit that separates businesses from hobbies is moving the tax share out the same week you are paid.',
        ],
      },
      {
        h: 'Selling to a landlord? The 1% rule and DSCR',
        body: [
          'Rent-to-price of 1.00% or better is the classic landlord screen. DSCR — the rent covering the loan payment — is what lenders want at 1.20 or better. The rental analyzer inside runs it with every cost, not just the headline rent.',
          'A DSCR or bridge loan request goes only to verified partner lenders whose lending box covers your state and program — and only the packet you chose to share ever leaves your office.',
        ],
      },
    ],
    links: [
      { label: 'Run the calculators on the homepage', href: '/' },
      { label: 'From a found property to your lead sheet', href: '/learn/from-a-found-property-to-your-lead-sheet' },
    ],
  },
  {
    day: 4,
    slug: 'day-4-compliant-outreach-and-consent-rules',
    icon: '📞',
    title: 'Compliant Outreach & Consent Rules',
    dek: 'How to use the 17 call, letter, and video scripts lawfully — without robocall or TCPA fines.',
    minutes: 6,
    steps: [
      {
        h: 'Finding a name does not create consent',
        body: [
          'Finding a name in a public record does not create consent to call or text them. The lawful pattern: mail a letter to the property or the owner’s mailing address — letters are how this business has always started — and let interested owners contact you, through your seller page, where their consent is recorded when they hand you their number themselves.',
          'Calls and texts follow consent and do-not-contact rules, and every opt-out is honored the second it lands. WholesalingOS enforces that on every in-app send.',
        ],
      },
      {
        h: 'The scripts are yours to use, in your own voice',
        body: [
          'The office carries 17 call, letter, and video scripts with the merge fields filled from the lead in front of you — intro, code violation, probate, tired landlord, FSBO, follow-up drips, realtor outreach (including recent cash sales and expired listings), foreclosure and probate calls, the direct-mail letter, the buyer deal blast, the investor video walkthrough, and a human call script you make yourself, on your own phone.',
          'Call in your own voice. AI-generated voices are "artificial" under the TCPA (FCC, February 2024) and need the other party’s prior express consent. Florida is two-party consent for recording (Florida Statutes §934.03).',
        ],
      },
      {
        h: 'The blocklist is a hard stop',
        body: [
          'The outreach composer refuses to prepare a message until the server-side blocklist check answers "clear". An unconfigured or failed check pauses outreach instead of skipping it — a fail-closed rule, on purpose. The only hard stop on this platform is the Do Not Contact list, which is a legal one.',
          'Courtesy holds are different: a lead tagged probate or inherited carries a 45-day courtesy hold, and fire damage carries 21 days. They are a courtesy convention, never a hidden block — the channels still open, and reaching out anyway is your choice, logged like any other outreach.',
        ],
      },
    ],
    links: [
      { label: 'Finding off-market property from official records', href: '/learn/finding-off-market-property-from-official-records' },
      { label: 'Fire-damaged houses: the honest lesson', href: '/learn/fire-damaged-houses-the-honest-lesson' },
    ],
  },
  {
    day: 5,
    slug: 'day-5-equitable-interest-and-assignment-contracts',
    icon: '📝',
    title: 'Equitable Interest & Assignment Contracts',
    dek: 'How to market your contract rights legally — never advertising a house you don’t own — with attorney-review flags on every document.',
    minutes: 6,
    steps: [
      {
        h: 'You market your interest, never the house',
        body: [
          'You do not own the property; you hold equitable interest under a contract. Every public listing here says exactly that. Advertising a house as if it were yours is how wholesalers meet regulators.',
          'A buyer is purchasing your contract rights, not the property itself. Every listing the platform shows carries that disclosure, and it tells the buyer to verify all figures with the wholesaler and the title company before sending any funds.',
        ],
      },
      {
        h: 'Contracts are tools, not legal advice',
        body: [
          'The contract engine builds purchase agreements, assignments, and the title packet from your real deal. Sign by typed name inside your portal, with a timestamped record. Every clause carries an attorney-review flag — contracts are tools, not legal advice.',
          'The B–C assignment can only be signed after the seller’s A–B agreement is signed. The platform enforces that order, and the seller sees their price only — never your assignment fee.',
        ],
      },
      {
        h: 'Keep the record straight',
        body: [
          'Every figure on a contract comes from the deal record — contract price, assignment fee, EMD, dates. If a number is not in the record, the document says so rather than inventing it. That is what makes the paperwork survive inspection.',
        ],
      },
    ],
    links: [
      { label: 'How we verify — the platform’s proof standard', href: '/verify' },
      { label: 'The Charter — what this platform will never do', href: '/charter' },
    ],
  },
  {
    day: 6,
    slug: 'day-6-double-close-and-transactional-funding',
    icon: '🏦',
    title: 'Mastering the Double Close & Transactional Funding',
    dek: 'How to close deals when sellers or HOAs restrict assignments, using the platform’s transactional funding desk.',
    minutes: 7,
    steps: [
      {
        h: 'Have the double-close answer ready',
        body: [
          'Some sellers, lenders, and HOAs restrict assignments. Knowing your double-close path — and what it costs — before you sign keeps one clause from killing a funded deal.',
          'In a double close, the wholesaler buys from the seller (A–B) and sells to the end buyer (B–C) the same day, at the same title company. The assignment fee becomes a spread between the two closings instead of a fee on an assignment.',
        ],
      },
      {
        h: 'Transactional funding is direct from the operator',
        body: [
          'Transactional funding — the 1–3 day money for a double close — comes direct from The Feet Washers, Inc. through the platform’s Capital & Lending desk. The request is opt-in, commercial only, to active business entities, for non-owner-occupied investment property — never a personal residence, never a consumer loan.',
          'The funding packet contains only what you chose to share. Your leads, seller contacts, and assignment fees are never in it. The wire releases only when both closings fund at the same title company, and the money returns by 5:00 PM EST if they do not.',
        ],
      },
      {
        h: 'Fix-and-flip, bridge, and DSCR go to the ISO network',
        body: [
          'Longer money — fix-and-flip, bridge, and DSCR — goes only to verified partner lenders whose lending box covers your state and program. A lender must accept the partner agreement before the operator verifies them, and the database refuses verification without it.',
          'Nothing here is a funding commitment. Have your own attorney review any loan documents before you sign them, and no upfront borrower fee is ever charged for a request.',
        ],
      },
    ],
    links: [
      { label: 'Start your 90 days free — request funding inside', href: '/' },
      { label: 'How we verify', href: '/verify' },
    ],
  },
  {
    day: 7,
    slug: 'day-7-title-search-emd-deadlines-and-closing-table-payouts',
    icon: '🏛️',
    title: 'Title Search, EMD Deadlines & Closing Table Payouts',
    dek: 'Ordering title early, tracking escrow, and setting aside taxes on assignment income — the last mile to a funded closing.',
    minutes: 7,
    steps: [
      {
        h: 'Order title early',
        body: [
          'Liens, judgments, open permits, and ownership surprises surface at the title search — in week one, or at the closing table. Early title turns a killed deal into a cheap lesson instead of a blown closing.',
          'The escrow tracker counts EMD and closing dates down in front of you, and the closing checklist is derived from your real file — contract signed, EMD received, title search ordered, commitment received, closing scheduled, closed and funded.',
        ],
      },
      {
        h: 'EMD dates are real money',
        body: [
          'Miss an earnest-money deadline and the deposit is gone, however good the deal was. The EMD countdown is set by you, by hand, and the platform counts it down — a deadline that passes without the EMD marked received is flagged for attention, not quietly forgotten.',
          'Before closing, bind the vacant or landlord insurance your lender requires. Fix-and-flip and DSCR lenders will not release the wire without it.',
        ],
      },
      {
        h: 'Get paid, then set the tax money aside',
        body: [
          'At the closing table the payout is price plus fee minus referral — the net the escrow desk shows before you ever get there. The scout or referrer who brought the deal is paid $1,000 at the table when it closes and funds, recorded on the deal itself.',
          'Assignment income is ordinary income. The deal net sheet shows what you kept; moving the tax share out of your spending account the same week is the habit that separates businesses from hobbies.',
        ],
      },
    ],
    links: [
      { label: 'Fire-damaged houses: the honest lesson', href: '/learn/fire-damaged-houses-the-honest-lesson' },
      { label: 'The Verification Ledger', href: '/ledger' },
    ],
  },
];

export interface QuizQuestion {
  question: string;
  options: string[];
  answer: number;
  why: string;
}

// Day 7 check: 5 questions, drawn only from this bootcamp's
// lessons. Pass mark is 4 of 5, stated on the quiz itself.
export const DAY7_QUIZ: QuizQuestion[] = [
  {
    question: 'What is the Maximum Allowable Offer (MAO) formula?',
    options: [
      'ARV × 70% − repairs − your fee',
      'ARV − contract price + your fee',
      'ARV × 90% − repairs',
      'Contract price + assignment fee',
    ],
    answer: 0,
    why: 'Day 3: MAO = (ARV × 70%) − repairs − your fee. Offer above it and the deal stops working for everyone.',
  },
  {
    question: 'When you wholesale a house, what are you marketing?',
    options: [
      'The house itself, as if you owned it',
      'Your equitable interest — your contract rights — never the house',
      'The seller’s mortgage',
      'The title company’s services',
    ],
    answer: 1,
    why: 'Day 5: you hold equitable interest under a contract. Advertising a house as if it were yours is how wholesalers meet regulators.',
  },
  {
    question: 'What happens if you miss the EMD deadline?',
    options: [
      'Nothing — deadlines are suggestions',
      'The title company extends it automatically',
      'The deposit can be gone, however good the deal was',
      'The seller pays your fee instead',
    ],
    answer: 2,
    why: 'Day 7: EMD dates are real money. Miss the deadline and the deposit is gone.',
  },
  {
    question: 'When is the scout / referrer $1,000 earned?',
    options: [
      'The moment a property is submitted',
      'When a wholesaler claims the lead',
      'Only when the deal closes and funds',
      'When the contract is signed',
    ],
    answer: 2,
    why: 'Day 7: the scout or referrer is paid $1,000 at the table when the deal closes and funds — nothing is owed for a deal that doesn’t close.',
  },
  {
    question: 'Before you call or text a seller, what do you need?',
    options: [
      'Their address from any list you bought',
      'Their consent — or a lawful basis — with every opt-out honored the second it lands',
      'A script, and nothing else',
      'Their phone number from a data broker',
    ],
    answer: 1,
    why: 'Day 4: finding a name in a public record does not create consent to call or text them.',
  },
];

export const DAY7_PASS_MARK = 4;

// ---------------------------------------------------------------------------
// Slice 179 — Creative Finance module. A separate, additive set
// of lessons in the bootcamp's shape, rendered below the 7-day
// bootcamp on /school. It is deliberately NOT part of BOOTCAMP:
// bootcamp progress is keyed by day_number (1–7) in
// school_progress, and this module adds no days, writes no
// progress, and touches no badge — existing students' records
// are exactly as they were. Its self-check quiz is answered and
// scored on the page only; nothing is stored.
//
// Every lesson carries the standing framing: education only,
// not legal or financial advice, verify with a Florida real
// estate attorney. No firm, lender, servicer, or guide is named
// as a partner or a recommendation anywhere in these lessons.
// ---------------------------------------------------------------------------

export interface CreativeFinanceLesson {
  slug: string;
  icon: string;
  title: string;
  dek: string;
  minutes: number;
  steps: BootcampStep[];
  links: { label: string; href: string }[];
}

export const CREATIVE_FINANCE_FRAMING =
  'Education only — not legal or financial advice. Creative structures carry real legal risk. Verify any deal structure with an investor-friendly Florida real estate attorney before you sign anything.';

export const CREATIVE_FINANCE_LESSONS: CreativeFinanceLesson[] = [
  {
    slug: 'cf-1-the-five-strategies',
    icon: '🧩',
    title: 'Creative Finance — The Five Strategies',
    dek: 'Non-traditional ways to buy, control, or wholesale a property without a standard bank mortgage or a large down payment — and the risk each one carries, stated in full.',
    minutes: 8,
    steps: [
      {
        h: 'Why creative finance exists',
        body: [
          'Creative finance is a set of non-traditional acquisition and funding strategies that let an investor buy, control, or wholesale a property without relying on a standard bank mortgage or a large down payment. These methods solve seller pain points — low equity, urgent timelines, properties needing repairs — while preserving a low existing interest rate that no new loan could match.',
          'None of them removes risk. Each one moves risk somewhere specific, and this module names where. A structure you cannot explain the downside of is a structure you are not ready to offer a seller.',
        ],
      },
      {
        h: 'Subject-To ("Sub-To")',
        body: [
          'The buyer takes title by deed, while the seller\u2019s existing mortgage stays in place and the buyer makes the payments. The loan is not formally assumed — the buyer takes the property "subject to" the debt already on it.',
          'Best fit: low-equity or distressed sellers who need debt relief and hold a low rate — 2.5% to 4% — worth preserving.',
          'The primary risk, in full: the lender\u2019s due-on-sale clause. Transferring title without the lender\u2019s consent gives the lender the contractual right to call the entire loan due. Keeping the payments current does not remove that right; both parties sign an acknowledgment that names it.',
        ],
      },
      {
        h: 'Seller Financing',
        body: [
          'The seller acts as the bank, carrying a promissory note secured by a mortgage for the purchase price, minus any down payment. The buyer pays the seller monthly, like a loan — because it is one.',
          'Best fit: free-and-clear owners who want passive monthly installment income and the tax timing of an installment sale.',
          'The primary risk: balloon terms are typically short — 3 to 7 years. The buyer must refinance or sell before the balloon matures, or the deal unwinds at the worst moment.',
        ],
      },
      {
        h: 'The Hybrid, and the Wraparound',
        body: [
          'A Hybrid combines a subject-to takeover of the underlying first mortgage with a seller-financed second lien covering the seller\u2019s remaining equity. It fits a seller who has both a low-rate loan and real equity. Its risk is operational: two separate payment streams every month, and subordination questions if the buyer later refinances.',
          'A Wraparound Mortgage is a new, larger mortgage the seller creates around the existing loan, usually at a higher rate, keeping the spread. In Florida a wrap requires third-party loan servicing and strict compliance with the federal Dodd-Frank and SAFE Act rules — it is the most compliance-heavy structure in this module.',
        ],
      },
      {
        h: 'Lease Option and Novation',
        body: [
          'A Lease Option controls a property under a lease with an exclusive right to buy it later at a price agreed today. A Novation partners with the seller to renovate and market the property on the MLS to a retail buyer, replacing the original contract with the retail buyer\u2019s.',
          'Both fit sellers who want a retail price, cannot discount for cash, or need time before moving. Both carry timing risk: the market can drop before an option is exercised, and a retail buyer\u2019s financing can delay a novation past every date on the calendar.',
          CREATIVE_FINANCE_FRAMING,
        ],
      },
    ],
    links: [
      { label: 'Run these structures on the Creative Finance Desk', href: '/acquire' },
      { label: 'Day 5 — Equitable Interest & Assignment Contracts', href: '/school' },
    ],
  },
  {
    slug: 'cf-2-strategies-by-property-type',
    icon: '🏠',
    title: 'Creative Finance — Matching the Strategy to the Property',
    dek: 'The same structure does not fit every property. Single-family, multifamily, and vacant land each have a structure that fits and risks that are theirs alone.',
    minutes: 6,
    steps: [
      {
        h: 'Single-family homes: Subject-To or Hybrid',
        body: [
          'A single-family seller with a low-rate loan and little equity is the classic subject-to fit; add real equity and the hybrid — subject-to first, seller-carry second — pays that equity out over time.',
          'Florida-specific check: homeowners insurance costs in Florida have surged. Before taking over payments, verify whether the seller\u2019s existing escrow account has a shortage. A shortage you did not price in becomes your bill in the first year.',
        ],
      },
      {
        h: 'Multifamily (2–4+ units): Seller Financing or a Master Lease Option',
        body: [
          'On multifamily, the numbers run on Net Operating Income. Commercial and DSCR lenders underwrite the building\u2019s NOI, so a seller-financed purchase — or a Master Lease Option that lets you operate the building first — can raise rents and stabilize the property before you refinance the seller out.',
          'A master lease is control before ownership: you run operations and cash flow under the lease, with the right to buy. The risk is the same one every operator carries — the building\u2019s expenses are yours from day one, whether the refinance comes or not.',
        ],
      },
      {
        h: 'Vacant land and infill lots: pure Seller Financing',
        body: [
          'Land rarely carries an existing mortgage, which makes seller financing straightforward: a note at a negotiated rate — the range runs from 0% to about 6% in the deals this structure is used for — with a balloon in 3 to 7 years.',
          'If you plan to split or develop the parcel, the note needs a subdivision / release clause, so pieces of the land can be released from the lien as they are sold or built on. Without that clause, the whole parcel stays collateral for the whole debt.',
          CREATIVE_FINANCE_FRAMING,
        ],
      },
    ],
    links: [{ label: 'Run these structures on the Creative Finance Desk', href: '/acquire' }],
  },
  {
    slug: 'cf-3-florida-guardrails',
    icon: '🛡️',
    title: 'Creative Finance — Florida Guardrails',
    dek: 'The safeguards that are not optional in Florida: loan servicing, an investor-friendly attorney, insurance, federal seller-financing rules, the tax stamps, and the statutory disclosures.',
    minutes: 8,
    steps: [
      {
        h: 'Third-party loan servicing, and a specialized attorney',
        body: [
          'Route the payments through a licensed loan servicing company, so the seller has verifiable proof that their underlying mortgage is being paid on time. On a subject-to deal, the seller\u2019s credit rides on your payments — the servicer\u2019s record is how they know, and how you prove it.',
          'Standard title companies often decline subject-to and wrap transactions. Work with an investor-friendly Florida real estate attorney — hired by you, for your deal — to draft the disclosures, the authorization to release information, and compliant notes. This platform names no firm and recommends none; finding yours is part of setting up the business.',
        ],
      },
      {
        h: 'Insurance updates',
        body: [
          'When you take title, update the insurance: a landlord or commercial dwelling policy listing your purchasing entity as the named insured and the underlying lender as the mortgagee. The seller\u2019s old homeowners policy does not follow the deed, and a claim on the wrong policy is a claim denied.',
        ],
      },
      {
        h: 'Federal seller-financing rules (Regulation Z)',
        body: [
          'Under federal Regulation Z (12 CFR \u00a7 1026.36), a seller financing more than 1 to 3 owner-occupied residential properties in a 12-month period may trigger Licensed Mortgage Loan Originator (MLO) licensing and Ability-to-Repay requirements.',
          'Business-purpose investment properties are generally exempt — a loan to an entity for a genuine investment property is a different animal from financing a family\u2019s home. "Generally" is doing work in that sentence: your attorney confirms which side of the line your deal sits on before closing, not after.',
        ],
      },
      {
        h: 'Florida\u2019s taxes and rate cap on the note',
        body: [
          'A recorded mortgage in Florida carries two charges on the debt itself: Documentary Stamp Tax at $0.35 per $100 of debt, and the Nonrecurring Intangible Tax at $2.00 per $1,000 of debt. Both are accounted for at closing — neither is optional, and both belong in your deal math from the first worksheet.',
          'Florida usury law caps interest at 18% per annum for loans under $500,000. A seller-carry note is priced well under that in any normal deal, but the cap exists and your attorney confirms the note sits inside it.',
        ],
      },
      {
        h: 'The statutory disclosures, by number',
        body: [
          'Even in off-market creative deals, Florida law requires specific disclosures at or before contract execution where they apply: Radon Gas (Fla. Stat. \u00a7 404.056), the Property Tax Summary (\u00a7 689.261), the Flood Disclosure (\u00a7 689.302), and HOA / Condo summaries (\u00a7\u00a7 720.401 / 718.503).',
          'A creative structure does not exempt a deal from a single one of them. They ride along with the Subject-To checklist in the Under Contract Kit.',
          CREATIVE_FINANCE_FRAMING,
        ],
      },
    ],
    links: [
      { label: 'Print the checklists from an offer\u2019s Under Contract Kit', href: '/acquire' },
      { label: 'Day 4 — Compliant Outreach & Consent Rules', href: '/school' },
    ],
  },
  {
    slug: 'cf-4-the-three-exits',
    icon: '🚪',
    title: 'Creative Finance — The Three Exits',
    dek: 'Assign the contract, hold the rental, or resell on a wrap. What each exit actually is, what the math shape looks like, and the legal line each one walks.',
    minutes: 8,
    steps: [
      {
        h: 'Exit A: Wholesale assignment — fast cash, zero management',
        body: [
          'You lock up the creative contract with "and/or Assigns" language and an explicit assignment clause, then assign your equitable contract interest to a buy-and-hold investor for an assignment fee. The end buyer brings the seller\u2019s down payment, your fee, and the closing costs to the table; you walk away with the fee and no ongoing liability.',
          'The Florida line, in plain words: under Florida Statutes Chapter 475, marketing a property you do not own without a real estate license is a third-degree felony. Market only your assignable contract rights, to vetted buyers — never the physical property itself. Day 5 of the bootcamp teaches the same rule for standard contracts; it applies with the same force here.',
        ],
      },
      {
        h: 'Exit B: Buy & hold — the monthly spread',
        body: [
          'You close in your entity, place a tenant, and hold. On a hybrid, the rent has to cover two loans: the combined debt service comes off the rent first, then taxes and insurance, and what is left is before maintenance, vacancy, management, and reserves — the hold check on the Creative Finance Desk stops at exactly that line and labels it.',
          'The equity story is real but slow: two amortizing loans pay down while a tenant pays the rent. Nothing about it is fast, and this platform promises no return on it — the analyzer shows arithmetic on your numbers, never a projection.',
        ],
      },
      {
        h: 'Exit C: Wraparound resale — "create the bank"',
        body: [
          'You take title, then resell to an end buyer — often a self-employed buyer who cannot qualify for a traditional bank loan — at a higher price, carrying a wraparound mortgage at a higher rate than your underlying loans. The buyer pays the wrap payment to a third-party loan servicer; the servicer pays your underlying obligations and passes you the spread, and the down-payment difference is cash at the front.',
          'The compliance note is not fine print: selling on a wrap to an owner-occupant triggers Dodd-Frank Ability-to-Repay rules, so a licensed Florida Mortgage Loan Originator underwrites the end buyer. Every wrap payment route runs through the servicer — never through your own bank account and a promise.',
          CREATIVE_FINANCE_FRAMING,
        ],
      },
    ],
    links: [
      { label: 'Run the wrap spread on the Creative Finance Desk', href: '/acquire' },
      { label: 'Day 6 — Double Close & Transactional Funding', href: '/school' },
    ],
  },
];

// Creative Finance self-check: 5 questions, every answer taught
// in the lessons above. Scored on the page only — no progress
// row, no badge, nothing stored.
export const CREATIVE_FINANCE_QUIZ: QuizQuestion[] = [
  {
    question: 'What is the primary risk of a Subject-To deal?',
    options: [
      'The seller\u2019s due-on-sale clause can raise the interest rate',
      'The lender\u2019s due-on-sale clause gives the lender the right to call the loan due when title transfers without its consent',
      'The buyer must qualify for a new mortgage',
      'The property cannot be insured',
    ],
    answer: 1,
    why: 'Lesson 1: transferring title without the lender\u2019s consent triggers the due-on-sale right — payments staying current does not remove it.',
  },
  {
    question: 'How much is Florida\u2019s Documentary Stamp Tax on a mortgage?',
    options: ['$0.35 per $100 of the debt', '$2.00 per $1,000 of the debt', '18% of the debt', 'There is no such tax'],
    answer: 0,
    why: 'Lesson 3: Documentary Stamp Tax is $0.35 per $100 of debt. The $2.00 per $1,000 figure is the separate Nonrecurring Intangible Tax.',
  },
  {
    question: 'Under Florida Statutes Chapter 475, what may you market as a wholesaler?',
    options: [
      'Any property you have under contract, as if it were yours',
      'Only your assignable contract rights — never a property you do not own',
      'The seller\u2019s mortgage, to other investors',
      'Properties listed by other wholesalers',
    ],
    answer: 1,
    why: 'Lesson 4: marketing a property you do not own without a real estate license is a third-degree felony. You market your contract rights, never the house.',
  },
  {
    question: 'You resell on a wraparound mortgage to a buyer who will live in the home. What does the law require?',
    options: [
      'Nothing extra — wraps are unregulated',
      'The buyer pays you directly, no servicer needed',
      'A licensed Mortgage Loan Originator underwrites the buyer under Dodd-Frank Ability-to-Repay rules, and payments run through a third-party loan servicer',
      'The underlying lender must refinance the loan first',
    ],
    answer: 2,
    why: 'Lessons 1 and 4: an owner-occupant wrap triggers Dodd-Frank Ability-to-Repay — a licensed Florida MLO underwrites the buyer, and a licensed servicer routes the payments.',
  },
  {
    question: 'A seller finances more than 1 to 3 owner-occupied homes in 12 months. What can that trigger under Regulation Z?',
    options: [
      'A higher documentary stamp tax',
      'Licensed Mortgage Loan Originator (MLO) and Ability-to-Repay requirements',
      'An automatic due-on-sale call',
      'Nothing — seller financing is always exempt',
    ],
    answer: 1,
    why: 'Lesson 3: past the 1-to-3 owner-occupied threshold in 12 months, MLO licensing and Ability-to-Repay rules can apply. Business-purpose investment loans to an entity are generally exempt — an attorney confirms which side your deal is on.',
  },
];

export const CREATIVE_FINANCE_QUIZ_PASS_MARK = 4;

// ---------------------------------------------------------------------------
// Slice 185 — One Deal, Three Powers. A single capstone lesson in
// the Creative Finance module's exact shape (CreativeFinanceLesson),
// rendered by its own read-only component below the Creative
// Finance module on /school. It walks ONE deal end to end through
// the three powers the landing now names as one system — find it
// off-market, structure it creative, check the thinking with the
// AI Copilot, match a buyer or a fund, close at a title company
// with the Execution Kit.
//
// GUIDANCE ONLY, stated on its face: this lesson carries NO
// checkmarks, NO progress writes, and NO badge — the same rule as
// the Creative Deal Path (Slice 181). Most of a deal's steps
// happen across desks and off the platform, so there is nothing
// truthful to compute a check from, and the lesson says so
// instead of faking progress. The Copilot's limits are stated in
// full: it runs on the member's OWN AI key (BYOK — Gemini or
// Groq, saved in My Providers, never shared), it works from the
// context it is opened with (the property's city, county and
// flood zone — never a street address or a phone number), and it
// is a thinking aid, not legal or financial advice.
// ---------------------------------------------------------------------------

export const THREE_POWERS_FRAMING =
  'Guidance only — this walk carries no checkmarks and tracks no progress, because the platform cannot watch every step of a deal happen; it will not pretend to. The AI Copilot is a thinking aid, not legal or financial advice. Verify any structure with your own real estate attorney before you sign anything.';

export const THREE_POWERS_LESSONS: CreativeFinanceLesson[] = [
  {
    slug: 'three-powers-one-deal',
    icon: '⚡',
    title: 'One Deal, Three Powers',
    dek: 'One deal, worked end to end the way this office is built to work it: found off-market, structured creative, checked by the AI Copilot, matched to a buyer, and closed at a title company.',
    minutes: 9,
    steps: [
      {
        h: 'The three powers, in the order a deal uses them',
        body: [
          'WholesalingOS is built around three powers that most wholesalers rent separately: off-market deal finding, creative financing, and an AI Copilot that checks your thinking. None of them is the system on its own — the system is the handoffs between them, on one deal record, so nothing is re-typed and no step is figured out twice.',
          'This lesson walks one deal through all three, in order. It is a guided walk, not a checklist: the steps below carry no checkmarks, because much of a deal happens across desks and off this platform, and the platform will not pretend it watched steps it cannot see. The Creative Deal Path on your dashboard follows the same rule, for the same reason.',
        ],
      },
      {
        h: 'Power one — find it off-market',
        body: [
          'Deals the public never sees sit in the distress lanes: foreclosure and lis pendens filings, probate estates, eviction filings, and code violations. Each lane in the Distressed Finder points at the official source it came from — the clerk, the court, the city — because a lead you cannot trace to a real record is a lead you cannot trust.',
          'Work the lane, not the whole internet. Open a record, confirm the distress is real and current, and bring the lead into your pipeline with the source attached. If the owner says stop, the lead goes to Do Not Contact and stays there — one respectful contact is the rule, and it is the whole rule.',
        ],
      },
      {
        h: 'Power two — run the numbers, then structure it creative',
        body: [
          'Before any offer, run the deal on the Creative Finance Desk. The analyzer starts empty — every field opens blank and runs only on numbers you type — because a prefilled example deal would quietly become your deal\u2019s numbers, and they are not.',
          'Then let the seller\u2019s situation pick the structure: a low-rate loan with little equity points to Subject-To; a free-and-clear owner who wants monthly income points to Seller-Carry; equity on top of a low-rate loan points to the Hybrid; a Wrap carries the heaviest compliance load; a Lease Option buys time at a price agreed today. Novation is taught as education only — its result depends on a retail sale that has not happened yet. The desk shows state rules only where they have been verified against the law — Florida today — and marks every other state not yet verified instead of guessing.',
        ],
      },
      {
        h: 'Power three — let the AI Copilot check your thinking',
        body: [
          'With the numbers run and a structure chosen, open the AI Deal Copilot from the deal and ask it to pressure-test your thinking: what breaks first if the payment steps up, what the balloon demands and when, what a buyer will object to. A second read catches what a first read, in love with its own deal, walks past.',
          'Its limits, stated plainly. The Copilot runs on your own AI key — you bring a Gemini or Groq key, save it in My Providers, and it is never shared with the platform or any other member; with no key saved, the Copilot says it is not connected instead of pretending to answer. It works from the context it is opened with — the property\u2019s city, county, and flood zone, never a street address or a phone number — so it can reason about the market and the structure, not about private facts it was never given. And it is a thinking aid: not legal advice, not financial advice, and never a substitute for your own attorney\u2019s read of the actual documents.',
        ],
      },
      {
        h: 'Match a buyer — or send it to a fund',
        body: [
          'A structured deal still needs its end buyer. Buyers on the platform publish buy boxes — markets, property types, price ranges — and deals are matched against those criteria; a partner can split the deal with you through the JV deal room, each from their own office. A deal that fits a fund\u2019s criteria can be sent to that one fund, which answers inside the portal — interested, or a pass — so the answer lives on the deal record instead of in a lost email thread.',
          'Sellers see their price only. Your assignment fee is never shown to them — it exists in your office and at the closing table, nowhere else.',
        ],
      },
      {
        h: 'Close it — a title company, and the Execution Kit',
        body: [
          'Creative deals close at a title company or closing attorney that works with investors — find one in the Title Company Directory, and open title the day the contract signs, not the week of closing. Liens, judgments, and ownership surprises surface at the title search; early title turns a killed deal into a cheap lesson.',
          'The papers come from the Under Contract Kit: the clause template packet, the Due-on-Sale Acknowledgment, the assignment disclosure, and the disbursement instruction sheet. Every template is blanks only, headed for your own attorney to adapt and approve — the platform does not draft your note, your mortgage, or your addendum, and it never produces a filled, ready-to-sign instrument. After closing, record the fee on the Payouts & W-9 desk: the platform records payments, it never moves money.',
          THREE_POWERS_FRAMING,
        ],
      },
    ],
    links: [
      { label: 'Work the distress lanes in the Distressed Finder', href: '/distressed-finder' },
      { label: 'Run the numbers on the Creative Finance Desk', href: '/acquire#creative-finance' },
      { label: 'See the published buy boxes', href: '/buyers' },
      { label: 'Find a title company in the directory', href: '/title-companies' },
    ],
  },
];

// ---------------------------------------------------------------------------
// Slice 187 — the Strategy Library. Three hold-side strategy
// modules in the Creative Finance module's exact shape
// (CreativeFinanceLesson), rendered read-only below the
// capstone on /school: BRRRR, turnkey rentals bought with
// creative financing, and commercial & multifamily. Education
// only — every module names where the money sits and where the
// risk sits, and none of them promises a return, an income
// figure, or a timeline. "Turnkey" and branded renames of
// BRRRR are called what they are in the lessons themselves:
// marketing words and brand names over the same mechanics.
// ---------------------------------------------------------------------------

export const STRATEGY_LIBRARY_FRAMING =
  'Education only — not legal or financial advice. Every strategy in this library can lose money; each lesson names where. Run your own numbers, verify rents, condition, and title yourself, and verify any structure with your own real estate attorney before you sign anything.';

export const STRATEGY_LIBRARY_LESSONS: CreativeFinanceLesson[] = [
  {
    slug: 'strategy-brrrr',
    icon: '🔁',
    title: 'Strategy Library — BRRRR: Buy, Rehab, Rent, Refinance, Repeat',
    dek: 'The buy-and-hold recycling method, step by step: buy a distressed property, rehab it, rent it, refinance it on the new value, and repeat with the recovered capital — with the risk at each step named, not hidden.',
    minutes: 8,
    steps: [
      {
        h: 'What BRRRR is — and what it is not',
        body: [
          'BRRRR is a sequence, not a product: Buy a property below its after-repair value, Rehab it to rentable condition, Rent it to a tenant, Refinance it with a longer-term loan based on the improved value, and Repeat the cycle with whatever capital the refinance returns. Done carefully, one pool of money can seed several rentals over time. Done carelessly, it is a machine for owning several underperforming rentals with one pool of debt.',
          'A naming note, because you will meet it in the wild: some companies rebrand this exact method under their own names — "Peacock Strategy" is one company\u2019s brand name for the borrower-side BRRRR. The name changes; the mechanics, the math, and the risks do not. A new name on an old method is marketing, not a different strategy, and it is never a reason to pay more to learn it.',
        ],
      },
      {
        h: 'Buy and Rehab — where the money actually sits',
        body: [
          'The whole method stands or falls at the purchase: you need to buy enough below the after-repair value that the rehab, the holding costs, and the refinance still leave the deal standing. The purchase money is usually cash, a hard-money loan, or a partner\u2019s capital — short-term money that costs more because it is fast and light on paperwork.',
          'Rehab is where budgets go to be humbled. Contractors run over, hidden damage appears the day the walls open, and permits take the time they take. Every dollar of overrun comes straight out of the equity the refinance was supposed to return to you. The investors who survive this step carry a contingency in the budget from the first worksheet — and treat a rehab estimate with no contingency as a wish, not a number.',
        ],
      },
      {
        h: 'Rent and Refinance — the two steps that grade the deal',
        body: [
          'Renting is not a formality between rehab and refinance: the rent is what the refinance is underwritten against, and a property that will not rent at the number your worksheet assumed is a property whose refinance will not come out the way you planned. Verify the rent against real comparable rentals before you buy — never accept a seller\u2019s or a listing\u2019s rent figure on faith.',
          'The refinance is the step with the most ways to disappoint. The appraisal can come in below the value you rehabbed toward, and the loan is sized off the appraisal, not off your spreadsheet. Lenders commonly require a seasoning period — a stretch of ownership, often months — before they will refinance on the new value at all, and rates can move between your purchase and your refinance, changing the payment the rent has to carry. If the refinance returns less than the short-term money you owe, the difference comes out of your pocket or the cycle stops at one property.',
        ],
      },
      {
        h: 'Repeat — and the honest limits of the method',
        body: [
          'Repeat means doing the same disciplined thing again with the recovered capital — not buying faster because the first one worked. Each cycle adds a tenant, a roof, a water heater, and a payment to your life, whether the spreadsheet mentions them or not. Vacancy, maintenance, and management are real costs on every cycle, and they arrive on their own schedule.',
          'This platform promises no return on BRRRR and projects none. The analyzers in this office run arithmetic on numbers you type — your purchase price, your rehab budget, your rent — and show you the shape of the deal. Whether the shape survives contact with a contractor, an appraiser, and a tenant is the part no software can promise you.',
          STRATEGY_LIBRARY_FRAMING,
        ],
      },
    ],
    links: [
      { label: 'Run the hold math on the analyzers', href: '/acquire' },
      { label: 'Day 3 — Running Real Deal Math', href: '/school' },
    ],
  },
  {
    slug: 'strategy-turnkey-creative',
    icon: '🔑',
    title: 'Strategy Library — Turnkey Rentals with Creative Financing',
    dek: 'Buying an already-rented, already-managed property — and paying for it with seller financing or a hybrid structure instead of a bank loan. What "turnkey" really means, and what to verify before you believe it.',
    minutes: 7,
    steps: [
      {
        h: 'What "turnkey" really means',
        body: [
          'A turnkey rental is sold as finished: the property is already rehabbed, a tenant is already in place, and a property manager already runs it. You are buying an operating rental, not a project. That convenience is real — and it is priced in. A turnkey property almost always sells at or near retail, because the seller did the work you would otherwise do and is charging for it.',
          'Treat the word itself as a marketing word, not a certification. No regulator stamps a property "turnkey." The word tells you how the seller wants the property to feel — effortless — and nothing about whether the rent is real, the rehab was done well, or the tenant pays. Those three things are the deal, and each one is yours to verify.',
        ],
      },
      {
        h: 'Paying for it creatively',
        body: [
          'Turnkey sellers — including the companies that build turnkey inventory — will sometimes carry the financing themselves, or take a hybrid: a subject-to or assumed first position with a seller-carried note for the rest. The Creative Finance module in this School teaches those structures in full; the turnkey version of the conversation is the same one: the seller becomes the bank, or keeps their loan in place, and you pay monthly against a note instead of qualifying for a new mortgage.',
          'The creative structure does not fix a bad property or an inflated price — it only changes how you pay. A property bought above its value on seller terms is still bought above its value; the payments are just friendlier while you own the mistake. Run the structure on the Creative Finance Desk with your own typed numbers before you sign, exactly as you would on a property you found yourself.',
        ],
      },
      {
        h: 'Verify it yourself — rent, condition, management',
        body: [
          'Verify the rent: ask for the actual lease and the tenant\u2019s payment history, not a pro forma. A rent figure the tenant has never actually paid is a story, and the income the property is priced on should be the income it has proven. Verify the condition: get your own inspection, even on a fresh rehab — new paint over old plumbing is the oldest costume in this business. Verify the management: who manages it, what they charge, and what happens to your tenant and your note if the seller\u2019s management company is the first thing to fail.',
          'And verify the exit before you need it: a turnkey property bought at retail, in a market you chose because the seller marketed there, may be slow to resell at your price. The investors who do well here treat turnkey as a way to buy time and management — and pay only what the verified rent justifies.',
          STRATEGY_LIBRARY_FRAMING,
        ],
      },
    ],
    links: [
      { label: 'Run the structures on the Creative Finance Desk', href: '/acquire#creative-finance' },
      { label: 'Creative Finance — The Five Strategies', href: '/school' },
    ],
  },
  {
    slug: 'strategy-commercial-multifamily',
    icon: '🏢',
    title: 'Strategy Library — Commercial & Multifamily Acquisitions',
    dek: 'How buying buildings with many doors — and commercial property generally — differs from the single-family deals the rest of this School is built around: the value math, the lending, and the timelines.',
    minutes: 7,
    steps: [
      {
        h: 'The value math changes: income, not comparisons',
        body: [
          'A single-family home is priced mostly by comparison — what similar homes nearby sold for. A multifamily or commercial property is priced mostly by income: the building\u2019s net operating income divided by the market\u2019s capitalization rate. That one change rearranges the whole craft: raising the rent roll or cutting a real expense raises the building\u2019s value directly, and a building with below-market rents can be worth more to a buyer who can operate it than its current income suggests.',
          'It also means the documents are the deal. Rent rolls, leases, expense records, and service contracts are not paperwork around the purchase — they are the evidence the price is built on, and verifying them line by line is the diligence. A seller\u2019s summary of the income is a starting point for questions, never the answer.',
        ],
      },
      {
        h: 'The lending is a different animal',
        body: [
          'Commercial lending underwrites the property first and you second: the building\u2019s income, its debt-service coverage, and its condition carry the application, with your experience and reserves behind them. Loans are commonly shorter than a home loan, often with a balloon, and the lender\u2019s appraisal is an income appraisal — a different document from the comparison appraisal on a house, and one that can grade your deal very differently.',
          'Seller financing and master lease options appear here too — the Creative Finance module covers both, and on multifamily a master lease that lets you operate and stabilize the building before you buy it is a structure with a long history. The same rule governs every version: the structure changes how you pay, never what the building is worth.',
        ],
      },
      {
        h: 'Timelines, teams, and the honest scale of it',
        body: [
          'Everything runs longer: diligence periods stretch, lender committees meet on their own calendar, and a closing that would take weeks on a house can take months on a building. Deals are also worked in teams — brokers who specialize in the asset class, commercial lenders, property managers who run buildings rather than houses, and an attorney who closes commercial paper. The People & Sources map in this School names the roles; on a commercial deal you will use more of them, earlier.',
          'None of that makes commercial better — it makes it different, with larger numbers on both sides of the ledger. The wholesaling craft from the bootcamp still applies where assignments are used at all, and Florida\u2019s rule travels with you: you market your assignable contract interest, never a property you do not own. Start with the math in this lesson and the Creative Finance module, and let a commercial deal be a deliberate step, not a bigger guess.',
          STRATEGY_LIBRARY_FRAMING,
        ],
      },
    ],
    links: [
      { label: 'See the published buy boxes', href: '/buyers' },
      { label: 'Apply for Funding', href: '/funding' },
      { label: 'Creative Finance — Matching the Strategy to the Property', href: '/school' },
    ],
  },
];

// ---------------------------------------------------------------------------
// Slice 187 — When There Is No Heir: one short probate lesson.
// The School teaches probate as a lead lane (Day 2's records
// playbook) but carried no lesson on who can legally sell an
// estate property — and the no-will, no-known-heirs case is the
// one where a wholesaler can sign a void contract and lose real
// money. This lesson teaches the rule and the four lawful
// routes. The same playbook rides inside the Probate Case File
// (lib/probate-case-file.ts NO_HEIR_PLAYBOOK) in the drawer's
// own pattern. Florida guidance only — education, not legal
// advice; the lesson says so on its face.
// ---------------------------------------------------------------------------

export const NO_HEIR_FRAMING =
  'Florida guidance only — education, not legal advice. Probate is court work: before you spend money on any estate property, have a Florida probate attorney read the actual case file. This platform names no attorney and recommends none.';

export const NO_HEIR_LESSONS: CreativeFinanceLesson[] = [
  {
    slug: 'probate-no-known-heir',
    icon: '⚖️',
    title: 'Probate — When There Is No Will and No Known Heir',
    dek: 'The owner died with no will, no trust, and no known relatives. Nobody you can find holds title — so who can you lawfully buy from? The rule, the four routes that work, and the two traps that cost wholesalers money.',
    minutes: 6,
    steps: [
      {
        h: 'The rule: no title, no contract',
        body: [
          'When a property owner dies, the property belongs to their estate until a court says otherwise. If there is no will, no trust, and no known relative, then no private person — not a neighbor, not a friend, not a caretaker who has been watching the house — holds legal title or any authority to sell it. A purchase contract signed by someone without court-granted authority is legally void: it binds nothing, transfers nothing, and gets you nothing at closing.',
          'Two traps sit right next to this rule. Never pay anyone for a quitclaim deed on a deceased person\u2019s property when they have no probate authority behind them — the deed transfers zero ownership and no title company will insure it, so the money is simply gone. And never move into or occupy the vacant house on any theory of possession: entering a deceased person\u2019s property without legal right is criminal trespass under Florida Statute § 810.08.',
        ],
      },
      {
        h: 'Route one — probate is already open: buy from the court\u2019s appointee',
        body: [
          'Start at the Clerk of Court in the county where the property sits and search for a probate case on the owner\u2019s name. When no family steps forward, the court can appoint an independent Curator or a Personal Representative — often a local probate attorney — to manage the estate, search for distant relatives, and sell the property to pay the estate\u2019s debts, with anything left going to the state (escheatment) if no heir is ever found.',
          'Your offer goes to that appointed representative, never to anyone else. And know the closing shape before you offer: in an intestate case where no will grants a power of sale, the probate judge must approve the sale before it can close. Build that approval into your timeline and into your contract — the platform\u2019s standing probate rule is that contracts on estate property are contingent on court approval and the Letters, and this route is exactly why.',
        ],
      },
      {
        h: 'Route two — the auctions: tax deed, foreclosure, and Lands Available',
        body: [
          'If nobody opens probate and nobody is paying the property\u2019s bills, the property travels toward a public auction on its own. Unpaid property taxes become tax certificates; after two years, the certificate holder can apply for a tax deed sale through the Clerk of Court, and anyone can bid. A mortgage or an HOA lien can reach a foreclosure auction the same way, on its own timeline.',
          'And if a tax deed sale draws no bids at all, the property lands on the county\u2019s Lands Available list, where it can be bought directly from the county by paying the back taxes and fees. These are patience routes, not shortcuts: you are waiting for a process the county runs, and the Distressed Finder\u2019s lanes and the county desks in this office point at the official calendars where those sales are posted.',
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
          'If you locate a legal heir, you can contract with them — contingent on opening probate to clear the title, because the heir\u2019s authority to sell is only established through the case. Work it the way this platform works every probate lead: skip-trace the living only — the Personal Representative, the petitioner, the heirs you locate — and never the decedent, and let the title company and the probate attorney confirm who can sign before any contract is treated as real.',
          NO_HEIR_FRAMING,
        ],
      },
    ],
    links: [
      { label: 'Work the probate lane in the Distressed Finder', href: '/distressed-finder' },
      { label: 'Find a title company in the directory', href: '/title-companies' },
      { label: 'Day 2 — Official County Records Playbook', href: '/school' },
    ],
  },
];

export interface SchoolProgress {
  id?: string;
  user_id?: string;
  day_number: number;
  completed_at?: string | null;
  verified_operator_badge?: boolean;
}

export async function loadMySchoolProgress(userId: string): Promise<SchoolProgress[]> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('school_progress')
    .select('id, user_id, day_number, completed_at, verified_operator_badge')
    .eq('user_id', userId)
    .order('day_number', { ascending: true });
  if (error) throw error;
  return (data || []) as SchoolProgress[];
}

export async function loadMySchoolBadge(userId: string): Promise<boolean> {
  if (!supabaseConfigured || !supabase) return false;
  const { data, error } = await supabase
    .from('school_progress')
    .select('verified_operator_badge')
    .eq('user_id', userId)
    .eq('day_number', 7)
    .single();
  if (error || !data) return false;
  return !!(data as { verified_operator_badge?: boolean }).verified_operator_badge;
}

// Mark a bootcamp day (1–6) complete. Day 7 is completed only by
// passing the quiz — passDay7Quiz below — so a badge can never be
// clicked into existence.
export async function completeSchoolDay(userId: string, dayNumber: number): Promise<void> {
  if (!supabaseConfigured || !supabase) {
    throw new Error('Sign in with Supabase configured to track School progress.');
  }
  if (dayNumber < 1 || dayNumber > 6) {
    throw new Error('Day 7 is completed by passing the quiz, not by a button.');
  }
  const { error } = await supabase.from('school_progress').upsert(
    {
      user_id: userId,
      day_number: dayNumber,
      completed_at: new Date().toISOString(),
      verified_operator_badge: false,
    },
    { onConflict: 'user_id,day_number' }
  );
  if (error) throw error;
}

// Pass the Day 7 quiz: stamps day 7 complete AND sets the Verified
// Operator badge on that row. The badge is earned here and nowhere
// else — days 1–6 alone never set it.
export async function passDay7Quiz(userId: string): Promise<void> {
  if (!supabaseConfigured || !supabase) {
    throw new Error('Sign in with Supabase configured to record the quiz result.');
  }
  const { error } = await supabase.from('school_progress').upsert(
    {
      user_id: userId,
      day_number: 7,
      completed_at: new Date().toISOString(),
      verified_operator_badge: true,
    },
    { onConflict: 'user_id,day_number' }
  );
  if (error) throw error;
}
