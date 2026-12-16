// Slice 162 — More ways to find distressed properties: the
// lane data behind the Distressed Finder's lanes section
// (components/DistressedFinder.tsx).
//
// SOURCE OF TRUTH: the Distressed Lanes Registry v1 (research
// file ~/workspace/wholesaling-os-research/
// distressed-lanes-registry-v1.md, researched Dec 16, 2026).
// Every entry below is a transcription of that file and
// NOTHING else:
//
//   * A URL appears here ONLY where the registry lists it as
//     VERIFIED — opened during the research and confirmed as
//     the official source. The registry verified 8 sources
//     across the 7 lanes. Anything the registry marked NOT
//     VERIFIED is excluded from the links entirely — PACER
//     and the PACER Case Locator are the standing example:
//     the registry could not open those two sites in its
//     pass, so they are described below as the route, never
//     linked (their existence, purpose, and pricing are
//     corroborated by the opened uscourts.gov fee schedule,
//     which IS linked).
//   * Fees appear only where the registry's opened official
//     page prints them (the PACER fee schedule).
//   * Lis pendens and tax-delinquent are NOT re-researched
//     here: their verified material already lives in the
//     app's National Sources (Government Properties hub on
//     the Acquisition Desk, lib/national-sources.ts), so
//     those two lanes cross-reference it instead of
//     duplicating it.
//   * Nothing in any lane auto-imports. These are research
//     routes a wholesaler works by hand.

export interface LaneSource {
  name: string;
  // What the source is and what it covers, in the registry's
  // own terms, caveats included.
  note: string;
  // The verified official URL, verbatim from the registry,
  // or null where the registry names the route without a
  // verified link.
  url: string | null;
}

export interface DistressedLane {
  key: string;
  name: string;
  // What this lane is, in one or two beginner lines.
  what: string;
  // The honest route: where the records actually live and
  // how a wholesaler works them.
  route: string;
  sources: LaneSource[];
  // A caution that must stay in full view, where the
  // registry carries one.
  caution?: string;
  // Cross-reference to material already in the app instead
  // of duplicating it.
  crossRef?: { label: string; href: string };
}

export const DISTRESSED_LANES: DistressedLane[] = [
  {
    key: 'divorce',
    name: 'Divorce filings',
    what: 'When a couple who own a house divorce, the house often has to be sold or split — that can make it a motivated-seller lead. A divorce is a court case, so the record is the court case file.',
    route: 'There is no state or national divorce list, and no clerk publishes a "new divorces" feed. The working method is a party-name or case-type search in the county Clerk of Court\'s public case search, filtered to family/dissolution cases and a recent filing-date range. What you can lawfully pull is the public case index and docket — case number, party names, filing date, case type, case status. Sealed and expunged cases are not public, and in many states the documents inside family cases are restricted even when the index is public (in Florida, electronic document images for family cases require an Attorney of Record or Registered User account; financial affidavits are commonly confidential). Work from the index and docket. Where a clerk has no online case search, the route is a records request to the clerk\'s office or an in-person terminal search.',
    sources: [
      {
        name: 'Broward County Clerk of Courts — Public Case Search',
        note: 'The registry\'s verified example of the pattern. Broward County court cases — the search offers Party Name, Business Name, Case Number, and Citation Number modes, with a court-type filter and filing-date range; results capped at the first 200. Divorce cases are Family court-type cases (Broward family case numbers carry the FMCE prefix). Free, no account for the public search.',
        url: 'https://www.browardclerk.org/Web2',
      },
    ],
  },
  {
    key: 'bankruptcy',
    name: 'Bankruptcy filings',
    what: 'A homeowner in bankruptcy (Chapter 7 or Chapter 13) may have a house that ends up sold — but it moves through the bankruptcy court, not through a normal direct-to-seller deal. Chapter 7 is a liquidation: a trustee can sell the debtor\'s non-exempt property, including real estate, through the case. Chapter 13 is a repayment plan: the debtor usually keeps the property while paying creditors under a court-approved plan, and a sale during the case runs through the court/trustee.',
    route: 'Bankruptcy is federal, and PACER (Public Access to Court Electronic Records) is the federal judiciary\'s own system — the official way in. The PACER Case Locator (PCL) is the national index across district, bankruptcy, and appellate courts: search by party name to find whether a person filed, in which court, and the case number; the case itself is then read in that court\'s PACER/CM-ECF docket. There is no free official bulk list of new bankruptcy filings; name-by-name and court-by-court searching is the honest method. Fees, from the opened official fee schedule linked below: PACER charges $0.10 per page for documents, docket sheets, and case-specific reports, capped at the fee for 30 pages ($3.00) per document; PACER Case Locator reports are also $0.10 per page; no fee is owed until an account accrues more than $30.00 in a quarterly billing cycle (fees at or under $30 in a quarter are waived); viewing at courthouse public terminals is free. The PACER and PCL websites themselves could not be opened during the registry\'s research pass, so they are named here as the route, not linked.',
    sources: [
      {
        name: 'Judicial Conference — Electronic Public Access Fee Schedule (uscourts.gov)',
        note: 'The verified fee facts for the PACER route above, printed in this opened official fee schedule. The schedule itself names the PACER Case Locator.',
        url: 'http://www.uscourts.gov/court-programs/fees/electronic-public-access-fee-schedule',
      },
    ],
    caution: 'Bankruptcy means STOP. When a bankruptcy petition is filed, an automatic stay (11 U.S.C. § 362) generally takes effect immediately and stops most acts to collect a debt from the debtor or to enforce a lien against the debtor or property of the estate — including foreclosure steps and collection contact. Do not contact that owner about the debt or the property. The property can only move through the trustee and the bankruptcy court — buying estate property normally requires trustee involvement and, in many cases, court approval. If you find a bankruptcy on a lead: do not contact → route it to an attorney. (A caution, not legal advice.)',
  },
  {
    key: 'fire_damage',
    name: 'Fire-damaged properties',
    what: 'A house that has had a fire is expensive to repair, and the owner may want to sell instead. There is no "fire-damaged homes" list anywhere.',
    route: 'What exists in a few cities is fire-incident open data — the fire department\'s call/incident records, which include structure-fire responses at an address. Filtering incident data for structure fires produces a candidate list of recently fire-damaged properties. An incident record proves a fire response happened; it does not prove the property is still damaged, vacant, or for sale. Everywhere else, the route is a public-records request to the fire department for incident reports (address + date), or the code-enforcement lane — fire-damaged buildings quickly draw code cases (see the Code violations by state directory above).',
    sources: [
      {
        name: 'San Francisco — Fire Calls-For-Service (DataSF)',
        note: 'City and County of San Francisco only. Searchable / downloadable / API (Socrata). All fire unit responses to calls, with call number, incident number, address, unit identifier, call type, and disposition. Honest limits: addresses are block/intersection level, not exact parcels, and most calls are not structure fires — filter Call Type for fire incidents.',
        url: 'https://data.sf.gov/Public-Safety/fire-94109/xpba-gsib',
      },
      {
        name: 'Chicago — Vacant and Abandoned Buildings 311 data (City of Chicago Data Portal)',
        note: 'City of Chicago only. Searchable / downloadable / API (Socrata). All 311 calls for open and vacant buildings since January 1, 2010, updated daily, including for each request whether the building is vacant or occupied, open or boarded, and whether the building is vacant due to a fire. (A cross-over with the vacant/buildings lane: it flags fire-caused vacancy specifically.)',
        url: 'https://data.cityofchicago.org/Service-Requests/Vacant-and-Abandoned-Buildings/gjy8-tm9a/about',
      },
    ],
  },
  {
    key: 'vacant',
    name: 'Vacant / boarded-up properties',
    what: 'An empty, boarded-up house costs its owner money every month — taxes, code fines, insurance — and earns nothing. Many cities make owners register a vacant building, but far fewer publish that registry as a public list.',
    route: 'Where a city publishes vacant-building notices or a vacant-buildings search, it is verified below. Where it does not, the routes are: the code-violations lane (vacant buildings accumulate code cases — see the directory above), the city\'s published notices if any, and a records/FOIA request for registration records. Do not treat a registration ordinance\'s existence as proof a public list exists.',
    sources: [
      {
        name: 'Baltimore, MD — Vacant Building Notices (City of Baltimore official ArcGIS service)',
        note: 'Baltimore City only. ArcGIS REST feature layer, queryable (JSON / GeoJSON) — API access. A building is classed vacant in Baltimore if it is unoccupied and unsafe/unfit, or has two uncorrected code violations, or six code violations in the past year. Fields include NoticeNum, DateNotice, DateCancel, DateAbate, and BLOCKLOT. This is the city\'s official vacant-building notice list — an actual published registry of noticed vacant buildings.',
        url: 'https://geodata.baltimorecity.gov/egis/rest/services/Housing/dmxLandPlanning/MapServer/26',
      },
      {
        name: 'Chicago, IL — Vacant Buildings search (City of Chicago, Department of Buildings)',
        note: 'City of Chicago only. The city\'s Vacant Buildings FAQ page (opened and verified) confirms the city runs a public search of vacant buildings with code violations, searchable by address, police district, neighborhood/community area, or ward, no account required (the search site is linked from that page); owners register vacant buildings through the city\'s registration portal named on the page, and the FAQ states plainly that vacant building registration information itself is obtained by a Freedom of Information (FOIA) request to the Department of Buildings.',
        url: 'https://www.chicago.gov/city/en/depts/bldgs/supp_info/vacant-buildings.html',
      },
    ],
  },
  {
    key: 'utility_liens',
    name: 'Utility shutoff / water liens',
    what: 'A property far behind on its water bill can carry a city water lien — a real distress signal. The shutoff list itself is a different story: utilities generally do not publish shutoff lists, and in a number of states utility customer and delinquency information is confidential by law, so a records request will be refused. Private (investor-owned) utilities are not covered by public-records laws at all.',
    route: 'What IS public: a water lien, once a city records it against a property, is a public lien record — and a few cities publish lien lookups or delinquent-lien lists (verified below). A lien is not a shutoff list: it shows a property already liened for unpaid water, which is lawfully public. Everywhere else, the lawful routes are (1) recorded-lien records — water and utility liens surface in county official records / lien searches and in tax-lien advertising where state law requires it — and (2) a public-records request to a municipally owned utility, accepting that state confidentiality law may require refusal. Shutoff/disconnect lists as such were not verified as published anywhere in the registry\'s research.',
    sources: [
      {
        name: 'Philadelphia, PA — Water Lien Search (City of Philadelphia)',
        note: 'City of Philadelphia only. The opened official instruction page directs searchers to the city\'s tool at water-lien.phila.gov (URL as printed on the opened official page; the tool itself was not opened directly). Free per-property search by property address or water account number, no account; the tool holds up to 15 years of recorded water lien information, including lien status, docket number, and balance owed. The city cautions on the same page that the tool shows recorded liens only, does not replace a title search, and may not show every outstanding water bill.',
        url: 'https://www.phila.gov/2026-11-02-follow-these-steps-to-find-water-liens-in-philly/',
      },
      {
        name: 'Greensboro, NC — City Water/Nuisance Liens Published Online + per-property search (City of Greensboro)',
        note: 'City of Greensboro only. The opened page states the city posts its lists of delinquent water and assessment accounts online (the current round of lists is linked from the page — water liens together with nuisance abatement, boarding-up, and demolition liens), advertised under N.C. Gen. Stat. §105-369, and offers an online per-property assessment and water-lien search. One of the very few cities found that publishes an actual delinquent water-lien list, not just a lookup.',
        url: 'https://www.greensboro-nc.gov/departments/financial-administrative-services/financial-services/collections/assessments',
      },
    ],
  },
  {
    key: 'lis_pendens',
    name: 'Lis pendens',
    what: 'A lis pendens is a notice recorded in the county\'s official records that a lawsuit (usually a foreclosure) affecting title to a property is pending. It is one of the earliest public signals that a property is in legal trouble.',
    route: 'A lis pendens is a recorded instrument in the county Clerk / Recorder\'s Official Records — it is found by searching the county\'s Official Records by document type, party name, or property. It is not a court-docket search and it is not published as a standalone list. Counties without an online Official Records search take a records request or an in-person index search. The full county-pattern material already lives in this platform\'s National Sources — see the cross-reference below instead of a duplicate copy here.',
    sources: [
      {
        name: 'Miami-Dade County — Official Records search (Miami-Dade Clerk of the Court and Comptroller)',
        note: 'The registry\'s one verified Florida example of the pattern: Miami-Dade County recorded instruments. A lis pendens search runs inside that Official Records system by instrument type / party name. (This URL is printed on the county\'s official public-records service page, opened and verified during the Code Violations research, which lists the County Recorder\'s Official Record Search among the county\'s free online searches.)',
        url: 'https://www.miamidadeclerk.gov/clerk/official-records.page',
      },
    ],
    crossRef: {
      label: 'National Sources — Government Properties hub (Acquisition Desk): the county Official Records pattern for lis pendens',
      href: '/acquire',
    },
  },
  {
    key: 'tax_delinquent',
    name: 'Tax-delinquent lists',
    what: 'Owners who stop paying property taxes end up on the county\'s published delinquent list, and their tax certificates or the property itself can later be sold at the county tax sale — one of the oldest distressed-lead lanes there is.',
    route: 'This lane is covered by cross-reference only — the verified material already exists in this platform\'s National Sources, and nothing here adds a new link. The pattern: the published tax-delinquent list is produced by the county Tax Collector / Treasurer (in Florida, the Tax Collector publishes the delinquent list and runs the tax certificate sale; the Clerk runs the later tax deed sale) — ask the tax collector for the current delinquent list or the certificate-sale list for the county. The National Sources material covers the state-level foreclosure and tax-sale systems state by state, including where tax sales are listed and when they are seasonal.',
    sources: [],
    crossRef: {
      label: 'National Sources — Government Properties hub (Acquisition Desk): state tax-sale systems and the county tax-delinquent pattern',
      href: '/acquire',
    },
  },
];

// The registry's closing note, in one plain line: these two
// are signals on records, not sources.
export const LENSES_NOTE =
  'Absentee-owner and high-equity are signals on records, not sources: absentee owner is a filter over property-appraiser records (the owner\'s mailing address differs from the property address), and high equity is a calculation over the same records (estimated value minus known liens and mortgage balances) — no office publishes either one as a list.';
