// Slice 181 — People & Sources: who a creative deal needs,
// what each party actually does on it, where this platform
// finds them, and — in the same row, never in fine print —
// the honest gap where the platform has no directory or feed
// for that role. Rendered by components/CreativePeopleSources
// on /school, below the Creative Finance module.
//
// No firm, servicer, lender, broker, or person is named
// anywhere in this file: roles are generic, the same
// no-named-partners rule the rest of the platform keeps.

export interface PeopleSourceRow {
  role: string;
  whatTheyDo: string;
  where: string;
  // A real route under app/ when one carries the row's work.
  href?: string;
  gap: string;
}

export const PEOPLE_SOURCES_INTRO =
  'Every creative deal is a small team. This map names each party, what they do on the deal, the exact place on this platform where you find or work with them — and, where the platform honestly has no directory or feed for a role, says so in the open instead of implying one exists.';

export const PEOPLE_SOURCES: PeopleSourceRow[] = [
  {
    role: 'Sellers',
    whatTheyDo: 'Own the property and the problem the structure solves — low equity, arrears, a low rate worth keeping, or a wish for monthly income instead of a lump sum.',
    where: 'Distressed Finder feeds, the county foreclosure calendars, probate leads, and Find the Property on a lead card (the absentee-owner lens is the county appraiser record, one record at a time).',
    href: '/distressed-finder',
    gap: 'No bulk equity feed exists — low equity is read off records one at a time. Expired MLS listings are licensed data: reached through an agent, never pulled.',
  },
  {
    role: 'Cash & creative buyers',
    whatTheyDo: 'Take the assignment or buy the deal — buy-and-hold investors are the natural end buyer for subject-to and hybrid structures, because the payments become theirs.',
    where: 'Cash Buyers (the public directory), your own Cash Buyers CRM and Buyer Networks on the dashboard, and the Find Buyers panel on an offer; publish the deal to /deals for registered buyers and funds.',
    href: '/buyers',
    gap: 'Buyers here are people who registered or who you added yourself. The platform sells no buyer lists and invents no buyers.',
  },
  {
    role: 'Realtors',
    whatTheyDo: 'Bring listed and expired-listing context, retail pricing, and — on a novation — the MLS marketing itself, which only a licensee may do.',
    where: 'The Agents page, the Realtor Foreclosure Desk and pocket listings on the Acquisition Desk, and the realtor saved on an offer (the Kit\u2019s cover note goes to that realtor).',
    href: '/agents',
    gap: 'The platform holds no MLS license and pulls no MLS data; an agent\u2019s own access is theirs.',
  },
  {
    role: 'Closing attorneys & title companies',
    whatTheyDo: 'Run the closing: title and municipal lien searches, the instruments, the settlement statement, recording, and disbursing your assignment fee out of escrow.',
    where: 'The Title Directory — companies that listed themselves, with the Partner Vetting Checklist in the Under Contract Kit to test whether they will actually insure a subject-to or double-close file.',
    href: '/title-companies',
    gap: 'A directory listing is not a creative-finance endorsement. Whether an office takes creative files is what you verify, in writing, before you send one.',
  },
  {
    role: 'Transactional lenders',
    whatTheyDo: 'Fund the A-to-B side of a same-day double close, repaid from the B-to-C funds hours later.',
    where: 'The Funding lane — applications route to the funding desk and matched lenders; the Partner Vetting Checklist carries the questions to ask any transactional lender before a file depends on them.',
    href: '/funding',
    gap: 'Their fees and terms are their own, quoted per deal. The platform quotes no funding fee and promises no approval.',
  },
  {
    role: 'Loan servicers',
    whatTheyDo: 'Collect the payment, pay the underlying lender and the escrow, and send the seller a receipt for every payment — the audit trail the whole subject-to structure stands on.',
    where: 'Chosen with the Partner Vetting Checklist in the Under Contract Kit; onboarded at closing per the Florida closing workflow on the Creative Finance Desk.',
    href: '/acquire',
    gap: 'HONEST GAP: there is no servicer directory on this platform, and the platform recommends none. You vet and hire your own licensed servicer.',
  },
  {
    role: 'Insurance brokers',
    whatTheyDo: 'Bind the DP-3 landlord / dwelling policy with the right parties on it — your entity as Named Insured, the underlying lender as First Mortgagee, the seller as Additional Insured.',
    where: 'The insurance step of the Florida closing workflow on the Creative Finance Desk names exactly what to ask for.',
    href: '/acquire',
    gap: 'HONEST GAP: no broker directory exists here. Any Florida insurance broker can write the policy; the workflow is how you brief them.',
  },
  {
    role: 'Licensed RMLO / MLO',
    whatTheyDo: 'Underwrites a wraparound buyer who will live in the home, under the federal Ability-to-Repay rules — a legal requirement on owner-occupant wraps, not an optional professional.',
    where: 'The Creative Finance School module teaches when the requirement triggers; your closing attorney confirms the arrangement for your deal.',
    href: '/school',
    gap: 'HONEST GAP: no RMLO directory exists here. This is a hire you make per deal, through your attorney or lender relationships.',
  },
  {
    role: 'Notary / remote online notary (RON)',
    whatTheyDo: 'Notarizes the deed, the note, and the acknowledgments so they can be recorded.',
    where: 'Usually arranged by the closing agent as part of the closing itself — ask when you open title.',
    href: '/title-companies',
    gap: 'HONEST GAP: no notary directory exists here, and none is needed on most files — the closing agent\u2019s own notary covers it.',
  },
];

// ---------------------------------------------------------------------------
// The lesson: what most platforms and software miss. Plain
// education, no product claims — several of these are things
// THIS platform only teaches (rather than automates), and the
// copy says which is which. Fee and funding figures appear
// ONLY in the last section, labeled as typical-market
// education — never as this platform's terms.
// ---------------------------------------------------------------------------

export interface MissedLessonSection {
  h: string;
  body: string[];
}

export const MISSED_LESSON_TITLE = 'What Most Platforms and Software Miss';

export const MISSED_LESSON_DEK =
  'The creative deals that go wrong rarely fail on the purchase math. They fail on the unglamorous machinery after closing — the parts most software never mentions because they happen off-screen. Six of them, in the order they bite.';

export const MISSED_LESSON: MissedLessonSection[] = [
  {
    h: 'Verify the escrow account, not just the loan',
    body: [
      'Beginners verify the loan balance and stop. The escrow account is where the surprise lives: a shortage — common in Florida, where insurance premiums jumped — means the payment you took over is about to rise, and a surplus means money is sitting that the closing should account for. Read the escrow analysis on the mortgage statement before you price the deal, using the signed Authorization to Release Information. This platform teaches the check (closing workflow, step 2); the verification itself happens with the lender, on the phone and in writing.',
    ],
  },
  {
    h: 'Force-placed insurance is the quiet deal-killer',
    body: [
      'When title transfers and the lender\u2019s records still point at the seller\u2019s old homeowners policy, the lender may conclude the property is uninsured and force-place its own policy — far more expensive, covering far less, charged to the loan you are now paying. The defense is boring and total: bind the DP-3 policy effective on the closing date with the lender named as First Mortgagee, and confirm the servicer and the lender have the new policy on file. Most platforms never mention force-placement at all.',
    ],
  },
  {
    h: 'Plan the balloon on day one, not in year four',
    body: [
      'A seller-carry note with a balloon is a deadline with a deed attached. From the first week, know the maturity date, what the balance will be (the Creative Finance Desk computes it), and which of the three doors you will use — refinance, sell, or renegotiate an extension — plus what each door requires you to have ready a year early. A balloon you start planning at maturity is a default being scheduled.',
    ],
  },
  {
    h: 'The seller\u2019s monthly proof of payment is the product',
    body: [
      'On a subject-to deal, the seller\u2019s credit rides on payments they no longer control. What keeps that arrangement peaceful for years is not your promise — it is the licensed servicer\u2019s receipt landing with the seller every single month, without being asked for. If a platform or a guru tells you to collect the buyer\u2019s payment into your own account and forward it, you have found the exact practice this structure exists to avoid.',
    ],
  },
  {
    h: 'Due-on-sale is a monitored risk, not a signed-and-forgotten one',
    body: [
      'The Due-on-Sale Acknowledgment papers the risk at closing; it does not retire it. The lender can call the loan at any time after transfer, so the file needs a standing plan: payments never late (a late payment is what invites a second look), insurance and tax escrows kept clean, a reserve that could cure or refinance if the call ever comes, and the acknowledgment kept where you can find it. Software that celebrates the closing and goes silent is missing the years the risk actually runs.',
    ],
  },
  {
    h: 'Send the seller an annual statement',
    body: [
      'Once a year, the seller should receive a simple statement: payments made, current balance, escrow status. Your servicer can produce most of it. Sellers who get an annual statement stay calm, cooperate at refinance or payoff time, and refer their neighbors. Sellers who hear nothing for three years call a lawyer when anything feels off. Almost no platform reminds you; put it on your own calendar the day you close.',
    ],
  },
  {
    h: 'About the fee numbers you will hear (education only)',
    body: [
      'Training courses and forums talk about creative assignment fees in ranges like $10,000\u2013$25,000 and transactional funding fees around 1%\u20131.75% of the funded amount. Those are typical-market education figures — what people in the market say deals often look like. They are NOT this platform\u2019s terms, NOT a quote, NOT a promise, and they appear in no calculator, default, or document here. Your assignment fee is the number in your signed assignment agreement; your funding fee is the number your lender puts in writing for your deal. Anyone who quotes you a fee before seeing the deal is guessing with your money.',
    ],
  },
];
