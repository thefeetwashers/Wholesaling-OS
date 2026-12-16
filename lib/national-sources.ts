import { BROWARD_FORECLOSE_URL } from './listing-sources';

// Slice 153 — National Deal Sources: the government-properties
// and state sale-system data behind the expanded Deal Sources
// desk (components/ListingSourcesDesk.tsx).
//
// SOURCE OF TRUTH: the verified National Deal-Sources
// Registry v1 (research file
// ~/workspace/wholesaling-os-research/national-sources-registry-v1.md,
// researched Dec 15–16, 2026). Every entry below is a
// transcription of that file and NOTHING else:
//
//   * A URL appears here ONLY if that registry printed it as
//     seen in a live search result or on an opened page. Where
//     the registry flagged a pointer as named-but-not-opened
//     (a follow-up open-and-confirm pass, not a verified
//     landing page), the entry carries url: null and its note
//     says so in plain words — no URL is ever completed,
//     constructed, or guessed from a domain name.
//   * Illinois is in active legal flux per the registry: its
//     entry carries the caution and NO numbers of any kind.
//   * Coverage is stated honestly in COVERAGE below: 11
//     federal programs and 16 state sale systems are
//     documented; county-level coverage is exactly ONE county
//     worked by hand (Broward County, FL). Nothing here
//     claims nationwide county coverage — the county library
//     grows county by county, and a county counts only when
//     its own sources are verified.
//   * No price, fee, or earnings figure appears anywhere in
//     this file. The few percentages and periods stated are
//     the sale systems' own published mechanics, transcribed
//     from the registry.

export interface FederalProgram {
  name: string;
  // One plain line: what the program sells.
  sells: string;
  runBy: string;
  // The verified official URL from the registry, or null
  // where the registry flags the link unverified.
  url: string | null;
}

export interface StateSaleSystem {
  code: string;
  name: string;
  foreclosureType: string;
  conductedBy: string;
  // The registry's platform finding in plain words: whether
  // a statewide platform exists, the dominant pattern, and
  // what the link below is when one is published.
  platformNote: string;
  // A verified URL from the registry for this state, or null.
  url: string | null;
}

// PART A of the registry — 11 federal property programs.
export const FEDERAL_PROGRAMS: FederalProgram[] = [
  {
    name: 'HUD Home Store',
    sells:
      'Single-family homes foreclosed on FHA-insured loans, sold to the public — new listings carry an exclusive owner-occupant bidding window first, then open to all bidders including investors.',
    runBy:
      'U.S. Department of Housing and Urban Development (HUD) — bids are submitted only through HUD-registered real estate brokers.',
    url: 'https://www.hudhomestore.gov',
  },
  {
    name: 'Fannie Mae HomePath',
    sells:
      'Fannie Mae-owned REO properties (foreclosure, deed-in-lieu, forfeiture), with a First Look period that reserves new listings for owner-occupants before investors.',
    runBy:
      'Fannie Mae, a government-sponsored enterprise (not a federal agency) — offers are made through the property\'s listing agent.',
    url: 'https://homepath.fanniemae.com',
  },
  {
    name: 'Freddie Mac HomeSteps',
    sells:
      'Freddie Mac-owned REO homes at fixed listing prices (not auctions), with a First Look Initiative reserving new listings for owner-occupants and nonprofits for 30 days.',
    runBy:
      'Freddie Mac, a government-sponsored enterprise (not a federal agency) — offers go through a licensed real estate agent.',
    url: 'https://www.homesteps.com',
  },
  {
    name: 'VA REO / Vendee Program',
    sells:
      'Homes acquired by the VA after foreclosure on VA-guaranteed loans. Vendee financing — VA seller financing on these homes — is open to veterans and non-veterans/investors alike, with little or no money down.',
    runBy:
      'U.S. Department of Veterans Affairs; sales are handled by its contractor, Vendor Resource Management (VRM). The verified link here is the VA\'s own Vendee fact sheet, which names the contractor\'s listing sites.',
    url: 'https://www.benefits.va.gov/BENEFITS/factsheets/homeloans/vendee.pdf',
  },
  {
    name: 'USDA Rural Development / Farm Service Agency Resales',
    sells:
      'Single-family and multi-family homes, plus farms and ranches, acquired from Rural Development and Farm Service Agency loans, sold by public auction or other methods.',
    runBy:
      'USDA Rural Development and the Farm Service Agency — offers are made through an agent, broker, or servicing representative.',
    url: 'https://www.resales.usda.gov/resales/public/home',
  },
  {
    name: 'GSA Real Property Sales (federal surplus real estate)',
    sells:
      'Surplus federal real estate — land, office buildings, warehouses, lighthouses, and some homes — sold by online auction, live outcry auction, or sealed bid.',
    runBy:
      'General Services Administration, Office of Real Property Utilization and Disposal. The verified link here is GSA\'s own buying guide, which names its listings site and its bidding site.',
    url: 'https://disposal.gsa.gov/resource/1508792806000/BuyingFederalPropertyGuide',
  },
  {
    name: 'U.S. Treasury Seized / Forfeited Property Auctions',
    sells:
      'Real property — homes, condos, commercial property, land, businesses — forfeited in federal cases, with online-only bidding.',
    runBy:
      'U.S. Department of the Treasury, through its prime contractor CWS Asset Management and Sales (CWSAMS).',
    url: 'https://www.treasury.gov/auctions/treasury/rp/index.shtml',
  },
  {
    name: 'U.S. Marshals Service Asset Sales',
    sells:
      'Property seized or forfeited under the DOJ Asset Forfeiture Program, including real estate — forfeited real property is usually listed with local brokers on the MLS rather than auctioned. The verified link here is the USMS asset-forfeiture fact sheet; the program\'s own landing page is still being verified, so it is not linked yet.',
    runBy: 'U.S. Marshals Service, the primary custodian of DOJ-seized property.',
    url: 'https://www.usmarshals.gov/sites/default/files/media/document/2026-Asset-Forfeiture.pdf',
  },
  {
    name: 'IRS Seized-Property Auctions',
    sells:
      'Real and personal property seized for unpaid federal taxes, sold by public auction or sealed bid; former owners keep a 180-day redemption right after a real-estate sale.',
    runBy:
      'Internal Revenue Service — sales are run by IRS Property Appraisal and Liquidation Specialists (PALS) or through GSA auctions.',
    url: 'https://www.irs.gov/businesses/small-businesses-self-employed/auctions-of-real-and-personal-property',
  },
  {
    name: 'FDIC Real Estate Sales (failed-bank assets)',
    sells:
      'Real estate retained from failed banks — residential, commercial, land, and bank premises — sold as is, where is, through brokers, auctions, and direct sales. The FDIC does not offer seller financing.',
    runBy:
      'Federal Deposit Insurance Corporation; listings run on the FDIC\'s Property Listing Site and its Bargain Properties page — the link here is the Bargain Properties page.',
    url: 'https://www.fdic.gov/asset-sales/bargain-properties',
  },
  {
    name: 'Bureau of Land Management (BLM) Land Sales',
    sells:
      'Parcels of federal public land, sold at not less than fair market value. Actual land sales are episodic and announced per sale — most BLM offerings on the auction platform are oil, gas, and geothermal leases, not land sales.',
    runBy:
      'Bureau of Land Management (U.S. Department of the Interior); online sales run on EnergyNet — the link here is EnergyNet\'s government listings page.',
    url: 'https://www.energynet.com/govt_listing.pl',
  },
];

// PART B of the registry — Florida plus the registry's 15
// state sale systems. A state links out only where the
// registry verified a URL for it; several states carry
// url: null because the registry's pointers for them were
// named but never opened, and those wait for an
// open-and-confirm pass.
export const STATE_SALE_SYSTEMS: StateSaleSystem[] = [
  {
    code: 'FL',
    name: 'Florida',
    foreclosureType: 'Judicial',
    conductedBy: 'County clerks of court conduct the sales',
    platformNote:
      'County-by-county online calendars run on RealForeclose — each county has its own calendar. The link here is the Broward County calendar, the one county worked by hand on this platform so far.',
    url: BROWARD_FORECLOSE_URL,
  },
  {
    code: 'TX',
    name: 'Texas',
    foreclosureType:
      'Non-judicial trustee sale (the overwhelming pattern), on the first Tuesday of the month; tax sales are judicial',
    conductedBy:
      'A trustee or substitute trustee conducts foreclosure sales at the courthouse area; the sheriff or a constable conducts tax sales',
    platformNote:
      'No statewide platform — sales are county-by-county. A few counties run their own online sheriff-sale sites, and the delinquent-tax law firms that represent taxing units publish most tax sale lists. No link is published here until a Texas source is opened and confirmed.',
    url: null,
  },
  {
    code: 'GA',
    name: 'Georgia',
    foreclosureType:
      'Non-judicial power-of-sale foreclosure; tax sales are non-judicial levy sales',
    conductedBy:
      'Foreclosures sell on the courthouse steps; the sheriff or the tax commissioner, as ex officio sheriff, conducts tax sales',
    platformNote:
      'No statewide sales platform — county-by-county, with sale notices advertised in each county\'s legal organ. The Georgia Press Association runs a free statewide search of those legal notices (GeorgiaPublicNotice.com), named in the registry but not opened in this pass. Verified example of an official county tax-sale page: Hall County, linked here.',
    url: 'https://hallcountytax.org/property/tax-sale/',
  },
  {
    code: 'NC',
    name: 'North Carolina',
    foreclosureType:
      'Non-judicial in form but court-supervised — power-of-sale foreclosure is a special proceeding the Clerk of Superior Court must authorize, with a 10-day upset-bid period after each sale; tax foreclosure is judicial',
    conductedBy:
      'A trustee conducts the sale under the clerk\'s authorization; tax foreclosures run through the court',
    platformNote:
      'No statewide platform — county-by-county. The link here is the North Carolina courts\' own official guidance page on foreclosures.',
    url: 'https://www.nccourts.gov/help-topics/housing/foreclosures',
  },
  {
    code: 'SC',
    name: 'South Carolina',
    foreclosureType:
      'Judicial; tax sales produce a redeemable deed with a 12-month redemption period',
    conductedBy:
      'The county Master-in-Equity or a special referee conducts foreclosure sales; each county\'s Delinquent Tax Collector runs tax sales',
    platformNote:
      'No statewide platform — county-by-county. Some counties run their own online sale platforms; verified example: Berkeley County\'s own tax-sale site, linked here.',
    url: 'https://taxsale.berkeleycountysc.gov',
  },
  {
    code: 'TN',
    name: 'Tennessee',
    foreclosureType: 'Non-judicial trustee sale for foreclosures; tax sales are judicial',
    conductedBy:
      'A trustee conducts foreclosure sales; the county Clerk & Master sells tax-sale property by court order',
    platformNote:
      'No single portal — county-by-county, and the platform varies by county: some counties sell online (GovEase is common — Rutherford County\'s chancery court page, linked here, directs its bidders to GovEase), some use RealAuction, and some of the largest counties still sell in person only.',
    url: 'https://rcchancery.com/delinquent_sales',
  },
  {
    code: 'AL',
    name: 'Alabama',
    foreclosureType:
      'Both, predominantly non-judicial power-of-sale; each county chooses one of two tax systems — a tax sale of the land, or a tax-lien auction',
    conductedBy:
      'Foreclosures sell at the courthouse door; the county revenue commissioner or tax collector runs tax sales and lien auctions',
    platformNote:
      'No statewide platform — county-by-county. Lien-auction counties commonly sell online via GovEase; verified example: Mobile County\'s revenue commission tax-lien sale page, linked here. Other counties still sell in person.',
    url: 'https://mobilecopropertytax.com/taxliensale/',
  },
  {
    code: 'OH',
    name: 'Ohio',
    foreclosureType: 'Judicial — foreclosure and tax foreclosure alike',
    conductedBy: 'The county sheriff conducts the sale',
    platformNote:
      'Statewide platform: YES — the strongest statewide system in the registry. Under ORC §2329.153, foreclosure sales run on the Official Public Sheriff\'s Sale Website operated by RealAuction under contract with the Ohio Department of Administrative Services, at per-county addresses in the pattern {county}.sheriffsaleauction.ohio.gov. The link here is Lucas County\'s, verified on the sheriff\'s own page. Some counties still hold tax or probate sales in person, so verify per county.',
    url: 'https://lucas.sheriffsaleauction.ohio.gov/',
  },
  {
    code: 'IL',
    name: 'Illinois',
    foreclosureType:
      'Judicial — the court must confirm the sale. Illinois tax sales sell tax lien certificates, not deeds; the certificate holder later petitions the court for a deed if the owner does not redeem.',
    conductedBy:
      'The sheriff or a court-appointed selling officer conducts foreclosure sales; the county treasurer, as ex officio collector, runs the annual tax sale and the scavenger sale for long-delinquent parcels',
    platformNote:
      'No statewide platform — county-by-county. Larger counties use treasurer-chosen vendors and automated bidding; smaller counties still sell in person. Caution: this system is in active constitutional and legislative change and sources conflict on the current rules, so no Illinois figures are published here — re-verify before relying on anything about Illinois tax sales.',
    url: null,
  },
  {
    code: 'CA',
    name: 'California',
    foreclosureType:
      'Almost always non-judicial trustee sale, with no post-sale redemption. Counties do not sell tax liens — after a property is tax-defaulted for the statutory period, the county sells the property itself by tax deed',
    conductedBy:
      'A trustee conducts foreclosure sales; the county tax collector conducts tax-deed sales, with State Controller approval',
    platformNote:
      'No statewide platform — each county picks its own vendor. Many counties sell online via Bid4Assets (the State Controller\'s own page, linked here, notes that some counties list there); other counties use GovEase or Grant Street Group\'s MyTaxSale. Vendor assignments change — verify per county before relying on them.',
    url: 'https://www.sco.ca.gov/ardtax_public_auction.html',
  },
  {
    code: 'AZ',
    name: 'Arizona',
    foreclosureType:
      'Both, predominantly non-judicial trustee sale, with no redemption afterward; tax sales sell tax lien certificates',
    conductedBy:
      'A trustee conducts foreclosure sales; each county treasurer sells tax lien certificates every February, with interest bid down from 16%',
    platformNote:
      'No single portal, but a dominant vendor pattern: larger counties sell online through RealAuction storefronts under arizonataxsale.com — the link here is Pima County\'s, verified in this pass (Mohave County\'s was verified too). Smaller counties may still sell in person.',
    url: 'https://pima.arizonataxsale.com',
  },
  {
    code: 'NV',
    name: 'Nevada',
    foreclosureType:
      'Both, predominantly non-judicial trustee sale with no post-sale redemption. Nevada is a tax-deed state — no lien certificates are sold',
    conductedBy:
      'A trustee conducts most foreclosure sales and the sheriff conducts judicial sales; the county treasurer holds tax-defaulted parcels in trust, and if they stay unredeemed the board of county commissioners may order a public auction',
    platformNote:
      'No statewide platform — county-by-county; check each county treasurer\'s page. No official statewide Nevada portal was found in this pass, so no link is published here.',
    url: null,
  },
  {
    code: 'CO',
    name: 'Colorado',
    foreclosureType:
      'Non-judicial through the county Public Trustee — a system unique to Colorado (judicial foreclosure exists but is rare). The county treasurer sells tax lien certificates at an annual sale',
    conductedBy:
      'The county Public Trustee runs foreclosure sales (in most counties the treasurer serves as Public Trustee; in Denver the Clerk and Recorder does); the county treasurer runs tax lien sales',
    platformNote:
      'No statewide platform — county-by-county, but most metro counties now sell online, split among GovEase, RealForeclose/RealAuction, and SRI/ZeusAuction. Verified official example: Summit County\'s Public Trustee page, linked here, which directs bidders to GovEase live auctions. Verify the vendor per county.',
    url: 'https://www.summitcountyco.gov/services/treasurer_public_trustee/public_trustee/index.php',
  },
  {
    code: 'NJ',
    name: 'New Jersey',
    foreclosureType:
      'Judicial only for foreclosures. Tax sales sell tax sale certificates (liens) and are municipal, not county — every municipality with delinquencies must hold at least one tax sale a year',
    conductedBy:
      'The county sheriff sells foreclosed property at public auction after Superior Court judgment; each municipal tax collector runs tax sales',
    platformNote:
      'No official statewide platform. Sheriff-sale listings for most counties appear on the NJ Courts\' Sales Web (named in the registry; its URL was not opened in this pass), and many municipalities sell tax certificates online through RealAuction-run storefronts under newjerseytaxsale.com, while others still sell in person at the municipal building. No link is published here until one is opened and confirmed.',
    url: null,
  },
  {
    code: 'PA',
    name: 'Pennsylvania',
    foreclosureType:
      'Judicial for mortgage foreclosure, with no post-sale redemption. Most counties run tax sales in three stages — Upset Sale, then Judicial Sale, then a Repository of unsold properties open to bids',
    conductedBy:
      'The county sheriff conducts mortgage-foreclosure sales (and, in Philadelphia, tax sales too); in most counties the county Tax Claim Bureau runs tax sales',
    platformNote:
      'No statewide platform — county-by-county. Bid4Assets is the most common online vendor for sheriff sales; verified example: Chester County sheriff sales on Bid4Assets, linked here (Montgomery County\'s were verified too). Tax Claim Bureau sales vary by county — some online, others in person.',
    url: 'https://www.bid4assets.com/chestercopasheriffsales',
  },
  {
    code: 'NY',
    name: 'New York',
    foreclosureType:
      'Judicial. Most counties and cities enforce taxes in rem — the enforcing officer forecloses, takes title after the redemption period, and auctions the parcels. New York City and Nassau County sell tax liens instead',
    conductedBy:
      'A court-appointed referee sells foreclosed property at public auction, usually at the county courthouse (sheriffs conduct execution sales, not mortgage foreclosures); the county treasurer or commissioner of finance is the tax enforcing officer',
    platformNote:
      'No statewide platform — county-by-county. Many upstate counties auction through contracted firms such as Auctions International or Absolute Auctions & Realty; others sell in person. The link here is the official NY Courts foreclosure-auction rules page for Kings County (Brooklyn). Verify per county.',
    url: 'https://www.nycourts.gov/courts/2nd-judicial-district/kings-county-supreme-court-civil-term/uniform-rules-foreclosure',
  },
];

// Honest coverage, transcribed from the registry: what is
// actually documented today — no more, no less. The county
// count rises only when a county's own sources are verified
// by hand.
export const COVERAGE = {
  federalPrograms: 11,
  stateSystems: 16,
  countiesWorked: 1,
  countiesNote: 'Broward County, FL',
} as const;
