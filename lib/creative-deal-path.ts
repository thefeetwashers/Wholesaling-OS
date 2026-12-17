// Slice 181 — the Creative Deal Path data: the founder-pasted
// 7-step creative-finance roadmap, scrubbed and mapped onto
// the surfaces this platform actually has. Rendered by
// components/CreativeDealPath.tsx on the dashboard, directly
// under the First Deal Path, in the same shape.
//
// HONESTY RULES for this path:
//   * Unlike the First Deal Path, these steps do NOT check
//     themselves off. The setup steps (an entity, a servicer
//     account) happen outside the portal's records, so there
//     is nothing truthful to compute a check from — the path
//     says so on its face instead of faking progress.
//   * Every action points at a surface that exists: a route
//     under app/ or a dashboard view key in app/page.tsx.
//     Where no surface exists (no servicer directory, no bulk
//     equity feed, no MLS pull), the copy says so plainly.
//   * No fee, funding, or earnest-money figure appears as a
//     platform term or default anywhere in this file.

export interface CreativePathAction {
  label: string;
  // A real route under app/ …
  href?: string;
  // … or a real dashboard view key in app/page.tsx.
  view?: string;
}

export interface CreativePathStep {
  title: string;
  why: string;
  points: string[];
  actions: CreativePathAction[];
}

export const CREATIVE_PATH_INTRO =
  'The creative side of the business, in the order a beginner actually works it: set up, find the seller, match the structure, run the numbers, paper it, diligence it, close it. Follow it top to bottom on your first creative deal. This path does not check steps off for you — the setup steps happen outside the portal, so there is no record to check them against. Each step names the exact desk that does the work.';

export const CREATIVE_DEAL_PATH: CreativePathStep[] = [
  {
    title: 'Set up your foundation first',
    why: 'Title companies, lenders, and sellers take an organized buyer seriously — and creative deals fall apart at closing when the foundation was skipped.',
    points: [
      'Operate through your own for-profit LLC or corporation — never in your personal name. This platform does not form LLCs and cannot file one for you: form the entity yourself (in Florida, through the Division of Corporations) or have your attorney or CPA do it, and sign contracts in the entity\u2019s name.',
      'Line up an investor-friendly closing agent BEFORE you need one. Ask the vetting questions in the Partner Vetting Checklist (in any offer\u2019s Under Contract Kit): do they insure subject-to acquisitions where the underlying mortgage stays in place, and do they handle same-day double closings? A "yes" on the phone is not a vetting — get it in writing.',
      'Open an account with a licensed third-party loan servicer before your first creative closing, so payments run through an institution from day one. There is NO servicer directory on this platform and the platform recommends none — the Partner Vetting Checklist is how you choose your own.',
      'Assemble the four-document packet: the standard Purchase & Sale Agreement and the Assignment of Contract (both drafted in the Under Contract Kit from your offer\u2019s own numbers), plus the Creative Finance clause packet — the Subject-To / Seller-Carry clauses, the Authorization to Release Information, and the Due-on-Sale Acknowledgment — with your attorney\u2019s adaptation before first use.',
    ],
    actions: [
      { label: 'Title Directory — find closing companies', href: '/title-companies' },
      { label: 'Acquisition Desk — the Under Contract Kit lives on each offer', href: '/acquire' },
    ],
  },
  {
    title: 'Find sellers in the four creative lanes',
    why: 'Creative finance solves the problems cash cannot: low equity, a low rate worth keeping, arrears, or a seller who wants monthly income instead of a lump sum. Each lane is found a different way — and two of them have honest limits, stated here.',
    points: [
      'Pre-foreclosure / lis pendens: sellers behind on payments who need the arrears cured and their credit protected. The Distressed Finder\u2019s feeds and the county foreclosure calendars are where these surface; the Pipeline Board works them.',
      'Free-and-clear tired landlords: owners with full equity who are done managing tenants. Find them one record at a time — the absentee-owner lens is the county appraiser record (owner mailing address different from the property address), opened through Find the Property on a lead card or the Counties desk.',
      'Low-equity recent buyers: homeowners who bought recently at a low rate and cannot pay a realtor commission and still walk away whole. There is NO bulk equity feed — not here, not anywhere on this platform. Low equity is a lens, not a list: you read it off records you open one at a time (the appraiser\u2019s last sale date and price, the loan facts the seller or the Authorization to Release Information gives you) and you do the subtraction yourself.',
      'Expired / stale listings: properties that sat unsold because the asking price only works with seller financing. MLS data is licensed — this platform does not pull or scrape it. The route is a licensed agent you work with: the Agents page and the Realtor Foreclosure Desk are where that relationship lives here.',
    ],
    actions: [
      { label: 'Distressed Finder', href: '/distressed-finder' },
      { label: 'Pipeline Board — Find the Property is on each lead card', view: 'board' },
      { label: 'Counties & Title — appraiser and county records', view: 'records' },
      { label: 'Agents', href: '/agents' },
    ],
  },
  {
    title: 'Run discovery and match the structure',
    why: 'The seller\u2019s situation picks the structure — not your preference. Get the timeline, the condition, and the loan facts (balance, rate, payment, arrears) before you propose anything.',
    points: [
      'Low equity + a low existing rate \u2192 Subject-To: you take title and make the existing payments; the loan stays in the seller\u2019s name, which is exactly why the Due-on-Sale Acknowledgment gets signed.',
      'Free and clear \u2192 Seller Financing: the seller is the bank; a down payment plus monthly installments on a note your attorney drafts, secured by a recorded mortgage.',
      'Real equity + a low-rate loan \u2192 Hybrid: subject-to on the first, and the seller carries a second note for the equity.',
      'Work the conversation from the Scripts desk\u2019s creative intake script, and capture the facts on the printable Seller Intake & Underwriting Sheet in the Under Contract Kit — the sheet is a worksheet; nothing on it is stored or sent.',
    ],
    actions: [
      { label: 'School — the Creative Finance module teaches each structure', href: '/school' },
      { label: 'Comms Center — the Scripts desk', view: 'comms' },
      { label: 'Acquisition Desk — the intake sheet is in the Kit', href: '/acquire' },
    ],
  },
  {
    title: 'Underwrite before you offer',
    why: 'Never guess. A creative deal that does not cash-flow or leave a clear spread is not a deal, whatever the seller agreed to.',
    points: [
      'Run the structure on the Creative Finance Desk: the combined debt service (subject-to payment plus seller-carry payment), then taxes, insurance, and HOA on top — the total PITI the rent has to beat.',
      'Add the Florida closing taxes from the desk\u2019s tax panel: deed documentary stamps are figured on the TOTAL consideration including the subject-to balance, plus the note stamps and intangible tax on a new seller-carry note. The panel\u2019s figures are estimates — the closing agent\u2019s settlement statement governs.',
      'Check the rent honestly. The Listing Sources desk can pull listing and rent data only when YOUR OWN RentCast key is saved in My Providers AND your RentCast plan is active — a saved key alone is not a connection, and the desk says so until a first real search succeeds. Until yours is connected, verify rent from listings and sources you open yourself.',
      'Decide the exit before the offer (step 6): the numbers that work for a hold can fail for an assignment, and the state\u2019s wholesaling rules decide whether a direct assignment is even available.',
    ],
    actions: [
      { label: 'Acquisition Desk — Creative Finance Desk + tax panel', href: '/acquire' },
    ],
  },
  {
    title: 'Present two options, sign, and open title the same day',
    why: 'A seller who sees both doors chooses the one that fits — and a signed creative contract that sits in a drawer while title never opens is how deals die.',
    points: [
      'Present the lower all-cash offer beside the higher creative offer (their price or their debt relief, on terms). Both are real offers; the seller picks.',
      'Sign the Purchase & Sale Agreement, the creative addendum (attorney-adapted clauses), the Florida Written Assignment & Equitable Interest Disclosure, and the Authorization to Release Information. The disclosure is not fine print — the seller signs, before closing, that you hold an equitable interest and may assign it for a profit.',
      'Open escrow immediately: send the signed package to your vetted closing agent and order the title search, the municipal lien search, and the HOA estoppel. Track it on the offer\u2019s Closing Tracker.',
    ],
    actions: [
      { label: 'Acquisition Desk — offers, the Kit, the Closing Tracker', href: '/acquire' },
      { label: 'Title Directory', href: '/title-companies' },
    ],
  },
  {
    title: 'Diligence, insurance, and choosing the exit',
    why: 'This is the week the deal is verified, not hoped: the loan facts, the insurance, and the exit all get settled while title runs.',
    points: [
      'Verify the mortgage statement: with the signed Authorization to Release Information, confirm the exact principal balance, rate, escrow balance or shortage, and any arrears with the lender — the seller\u2019s memory is not a payoff figure.',
      'Bind the DP-3 landlord policy per the Florida closing workflow on the Creative Finance Desk: your entity as Named Insured, the underlying lender as First Mortgagee, the seller as Additional Insured — effective on the closing date. Getting this wrong is what triggers force-placed insurance.',
      'Exit A — Assignment: market only your assignable contract interest (never the property — Florida Statutes Chapter 475), assign through the platform\u2019s existing Assignment of Contract draft, and collect the fee at closing using the Collecting Your Fee checklist in the Kit.',
      'Exit B — Double close: where state law restricts assignments or the spread should not sit on one settlement statement, close A-to-B with transactional funding and resell B-to-C the same day. The double-close card on the Creative Finance Desk runs it on a funding fee YOU type — the platform quotes no funding fee.',
      'Exit C — Hold or wrap: close in your entity, place a tenant, or resell on a wraparound mortgage. A wrap buyer who will live in the home must be underwritten by a licensed Residential Mortgage Loan Originator — that is a legal requirement, not a preference.',
    ],
    actions: [
      { label: 'Acquisition Desk — workflow, double-close card, Closing Tracker', href: '/acquire' },
      { label: 'Funding — the transactional funding lane', href: '/funding' },
      { label: 'Cash Buyers', href: '/buyers' },
    ],
  },
  {
    title: 'Close, record, and hand off to servicing',
    why: 'The closing table is not the finish line — on a creative deal it is the start of years of payments someone else\u2019s credit depends on.',
    points: [
      'Review the settlement statement line by line against your own numbers before anyone signs: arrears, closing costs, the Florida taxes, and — if you assigned — your assignment fee as its own line, disbursed per the Title Company Disbursement Instruction Sheet in the Kit. A fee that is not on the statement is a fee that is not getting wired.',
      'Confirm the deed (and any seller-carry mortgage) is recorded, then send the recorded documents and the closing statement to the loan servicer so automatic payments start on schedule.',
      'The seller gets a receipt for the first payment, and for every payment after it. That receipt is the trust the whole structure runs on — see the School lesson on what most platforms miss.',
      'Record the closed deal and its fee: closed deals live in Contracts & Closing, and payments are recorded on the Payouts & W-9 desk — the platform records payments; it never moves the money.',
    ],
    actions: [
      { label: 'Acquisition Desk — the Closing Tracker', href: '/acquire' },
      { label: 'Contracts & Closing', view: 'contracts' },
      { label: 'School — People & Sources, and what most platforms miss', href: '/school' },
    ],
  },
];
