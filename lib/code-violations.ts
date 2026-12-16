// Slice 162 — Code Violations by State: the directory data
// behind the Distressed Finder's state-by-state section
// (components/DistressedFinder.tsx).
//
// SOURCE OF TRUTH: the Code Violations Registry v1 (research
// file ~/workspace/wholesaling-os-research/
// code-violations-registry-v1.md, researched Dec 16, 2026).
// Every entry below is a transcription of that file and
// NOTHING else:
//
//   * A URL appears here ONLY where the registry lists it as
//     VERIFIED — opened during the research and confirmed as
//     the official source showing (or clearly offering)
//     code-violation / code-enforcement records. Everything
//     the registry marked NOT VERIFIED is excluded entirely —
//     no pointer from those lists appears below, linked or
//     otherwise.
//   * Coverage is stated the way the registry states it: a
//     city portal covers that city only; a county portal
//     covers only the jurisdiction the county itself enforces
//     in. Nothing is presented as statewide — the registry
//     found NO state-level publication of code-violation
//     cases in any of the 50 states.
//   * Florida carries three extra entries marked kind 'route':
//     official city/county pages the registry verified that
//     confirm, on the record, that no online case list exists
//     there and the records request is the route. They are
//     NOT counted in the 62 verified sources.
//   * Fees appear only where the registry's opened official
//     source prints them (Palm Beach County, Cleveland).
//
// The registry's own coverage summary, transcribed exactly:
// 62 verified source entries; 30 of 50 states have at least
// one verified source; 20 states (ME, VT, NH, RI, NJ, VA, WV,
// MS, IA, ND, NV, AZ, UT, CO, ID, MT, WY, NM, HI, AK) plus DC
// have zero — for every one of them the honest route is a
// public-records request, which is what those states render.

export interface CodeViolationSource {
  jurisdiction: string;
  // What it covers and how it is reached, in the registry's
  // own terms, caveats included.
  covers: string;
  // The verified official URL, verbatim from the registry.
  url: string;
  // 'source' = a verified record source (counted in the 62).
  // 'route' = a verified official page confirming no online
  // list exists there (Florida only; NOT counted in the 62).
  kind: 'source' | 'route';
}

export interface CodeViolationState {
  code: string;
  name: string;
  sources: CodeViolationSource[];
}

// The registry's standing fallback, true for every state:
// where no verified online source exists, this is the route.
export const RECORDS_REQUEST_ROUTE =
  'Send a public-records request to the city or county code enforcement office for its open code-violation cases — ask for the list in spreadsheet/CSV form with address, case type, and open date. Code cases are public records in every state; for most jurisdictions in America this request is the only route that exists today.';

export const CODE_VIOLATIONS_COVERAGE = {
  verifiedSources: 62,
  statesWithSources: 30,
  statesWithNone: 20,
} as const;

export const CODE_VIOLATIONS_BY_STATE: CodeViolationState[] = [
  {
    code: 'FL',
    name: 'Florida',
    sources: [
      {
        jurisdiction: 'Broward County — BCS Search for Code Compliance & Code Enforcement Case',
        covers: 'Broward County code enforcement cases (county enforcement jurisdiction; cities in Broward run their own enforcement inside their limits). Free per-case search by case number, street address, city/state/ZIP, enforcement type, and created-date range; partial (wildcard) search allowed. Honest limit: this is a case lookup, not a downloadable list of open cases, and the portal itself cautions that search results may not reflect all available data.',
        url: 'https://dpepp.broward.org/BCS/Default.aspx?PossePresentation=SearchForEnforcement',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Fort Lauderdale — LauderBuild (Accela Citizen Access)',
        covers: 'City of Fort Lauderdale only. The city page opened here introduces its Accela portal (portal links on the page point to aca3.accela.com); per the city, anyone may search and view records and pay fees without an account, and the searchable records include code cases (code case numbers carry CE / VIO-CE prefixes).',
        url: 'https://www.fortlauderdale.gov/Government/Departments/Development-Services/LauderBuild',
        kind: 'source',
      },
      {
        jurisdiction: 'Miami-Dade County — Regulation Cases (Building Support Case Search)',
        covers: 'County building code enforcement cases — unincorporated Miami-Dade and the county\'s regulatory jurisdiction (work without permit, expired permits, unsafe structures, related building enforcement); it is not a list for the county\'s independent cities. Free search by case number, address, folio, ticket number, permit number, owner name, violator name, or project name; the application\'s Reports function produces a list of all active enforcement cases by date — the closest thing to a published open-cases list found in Florida.',
        url: 'https://www.miamidade.gov/Apps/RER/RegulationSupportWebViewer',
        kind: 'source',
      },
      {
        jurisdiction: 'Miami-Dade County — official public-records service page (the county\'s own index of free online searches)',
        covers: 'The county states these searches are offered in lieu of a public records request and links, among others: the Building Support Case Search above; the Clerk\'s Code Enforcement Online System (below); the Neighborhood Code Case Search (a GIS viewer for neighborhood code violations — https://gisweb.miamidade.gov/CodeViolations/ , URL as printed on the opened county page; the viewer itself returned no readable text when opened, so its listing here rests on the county\'s own description); and the County Recorder\'s Official Record Search (where code liens are recorded).',
        url: 'https://www.miamidade.gov/global/service.page%3FMduid_service=ser149695713973833',
        kind: 'source',
      },
      {
        jurisdiction: 'Miami-Dade Clerk — Code Enforcement Online System (CEF)',
        covers: 'Miami-Dade code enforcement citations. Per the county service page above, the system is where a citation is searched, a fine paid, or an appeal hearing requested.',
        url: 'https://www2.miamidadeclerk.gov/CEF/',
        kind: 'source',
      },
      {
        jurisdiction: 'Palm Beach County — PZB Search Services (certified search service)',
        covers: 'Unincorporated Palm Beach County only (the county handout states municipal properties are excluded, except annexed properties). Palm Beach County does NOT publish a free open-violations list: this is a fee-based certified search service, requested through the county\'s ePZB portal after registration — an Open Code Compliance Violation search is $50 ($75 rush); a fine/lien search is $65 ($97 rush); results in 7–10 business days (3 for rush); fees nonrefundable. Fees are stated here because the county prints them in this official handout. The certified search, or a public-records request, is the route. (The same handout confirms ePZB offers free public searching of open building permits — permits, not violations.)',
        url: 'https://discover.pbcgov.org/pzb/administration/PDF/Search%20services/Search_Services_Outline_and_Handout.pdf',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Orlando — Code Enforcement Cases (City of Orlando Open Data, Socrata)',
        covers: 'City of Orlando only. Searchable / downloadable / API (Socrata). The dataset covers all Code Enforcement cases opened in the city from January 1, 2018 forward, all case types and all case statuses, refreshed weekly (some views daily), with fields including case number, status, case type, open and resolution dates, parcel ID, assessed value, and location. A true published list — filter to open cases for a working lead list. (Dataset view opened: https://data.cityoforlando.net/Economic-Development/Last-3-Months-Status-of-Cases/93h8-qfdv on the city\'s official portal.)',
        url: 'https://data.cityoforlando.net',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Jacksonville — Municipal Code Compliance Division',
        covers: 'Verified route page: the city\'s own page states "Submit a public records request for: Active cases, case history, case documents and case status" (the city\'s records portal is linked from the page), and asks requesters to include the property address and real estate (RE) number. Jacksonville publishes no public online case list; the records request is the verified route.',
        url: 'https://www.jacksonville.gov/Departments/Neighborhoods/Municipal-Code-Compliance',
        kind: 'route',
      },
      {
        jurisdiction: 'City of Port St. Lucie — Code Compliance',
        covers: 'Verified route page: City of Port St. Lucie only, and no online case search is offered — the page directs case questions to the Code Compliance main line — (772) 871-5010, a number the city prints on its own page — or to a public records request. (The page also confirms Florida\'s SB 60 rule: code complaints in Florida cannot be anonymous.)',
        url: 'https://www.cityofpsl.com/Government/Your-City-Government/Departments/Neighborhood-Services/Code-Compliance',
        kind: 'route',
      },
      {
        jurisdiction: 'St. Lucie County — Code Compliance',
        covers: 'Verified route page: unincorporated St. Lucie County (Fort Pierce and Port St. Lucie addresses go to those cities). No online case search or case list is offered on the county\'s page; service requests run through the county\'s Citizen Self Service, and case information is obtained from the Code Compliance office (2300 Virginia Avenue, Fort Pierce; main line (772) 462-1571 as printed on the county\'s page) — in practice, a public-records request for open cases.',
        url: 'https://www.stlucieco.gov/departments-and-services/planning-and-development-services/code-compliance',
        kind: 'route',
      },
    ],
  },
  {
    code: 'AL',
    name: 'Alabama',
    sources: [
      {
        jurisdiction: 'City of Huntsville — Unsafe Building List',
        covers: 'City of Huntsville only, and NARROW: only properties with active Unsafe Building notices issued by Code Enforcement officers — it is not a general code-violation dataset. Downloadable PDF list showing Case Created date, Case Number and Case Address or Location for each active case.',
        url: 'https://www.huntsvilleal.gov/wp-content/uploads/2026/07/07-2026-Unsafe-Building-List.pdf',
        kind: 'source',
      },
    ],
  },
  { code: 'AK', name: 'Alaska', sources: [] },
  { code: 'AZ', name: 'Arizona', sources: [] },
  {
    code: 'AR',
    name: 'Arkansas',
    sources: [
      {
        jurisdiction: 'City of Little Rock — Mapping Applications (Neighborhood Viewer)',
        covers: 'City of Little Rock only. Map viewer — the Neighborhood Viewer displays Housing related information like Resource Centers, Housing Code Enforcement, and Neighborhood Associations, per the opened page — plus a link from the same page to the city\'s Open Data Portal. Limited verification: the opened page confirms the official viewer/portal route for housing code enforcement information; it does not by itself confirm a downloadable code-case dataset.',
        url: 'https://maps.littlerock.gov/',
        kind: 'source',
      },
    ],
  },
  {
    code: 'CA',
    name: 'California',
    sources: [
      {
        jurisdiction: 'City of Los Angeles — LAHD Property Look-Up for Violations (Los Angeles Open Data Portal)',
        covers: 'City of Los Angeles only (properties located within the City of Los Angeles). Searchable / downloadable / API (Socrata dataset; the opened page shows violation type, violations cited/cleared, case type, case and address fields).',
        url: 'https://data.lacity.org/Community-Economic-Development/LAHD-Propery-Look-Up-for-Violations/cr8f-uc4j',
        kind: 'source',
      },
      {
        jurisdiction: 'City of San Diego — Code Enforcement Violations (City of San Diego Open Data Portal)',
        covers: 'City of San Diego only. Downloadable CSV. NOTE ON CURRENCY, from the opened page itself: this dataset is code enforcement cases reported prior to January 2018 and closed out between 2015 and 2018 (last updated Jan 19, 2018 on the opened page); the opened page directs users to OpenDSD for more recent code enforcement data. It is a verified official historical dataset, not a verified current feed.',
        url: 'https://data.sandiego.gov/datasets/code-enforcement-violations/',
        kind: 'source',
      },
    ],
  },
  { code: 'CO', name: 'Colorado', sources: [] },
  {
    code: 'CT',
    name: 'Connecticut',
    sources: [
      {
        jurisdiction: 'City of Hartford — Code Enforcement 20200101 to Current (Data.gov catalog record)',
        covers: 'City of Hartford only. Downloadable / API (ArcGIS Hub dataset and ArcGIS GeoService REST resources listed on the opened catalog page). Enforcement records from Building Code Enforcement, Zoning Code Enforcement, Blight Remediation Team, Housing Code Enforcement, and Health and Human Services, drawn nightly from the city\'s Accela permit system; the catalog record\'s landing page is the Hartford open-data portal at data.hartford.gov.',
        url: 'https://catalog.data.gov/dataset/code-enforcement-20200101-to-current',
        kind: 'source',
      },
      {
        jurisdiction: 'City of New Haven — Housing Code Data / LCI Case HQ',
        covers: 'City of New Haven only. Searchable dashboard showing open housing code violations by district and by status, cases resolved, new cases, order letters and civil citations (data refreshes daily at midnight, per the opened page). Note: this opened page is the aggregate dashboard; the portal home page\'s claim of address-level case lookup and date-range case downloads was not separately opened.',
        url: 'https://www.lci.city/data/housing-code',
        kind: 'source',
      },
    ],
  },
  {
    code: 'DE',
    name: 'Delaware',
    sources: [
      {
        jurisdiction: 'City of Wilmington — Transparency Portal / BuildingBlocks',
        covers: 'City of Wilmington only. Lookup by address via the linked BuildingBlocks interactive mapping tool. The opened official page states BuildingBlocks allows the public to search and view data on code enforcement, permits, property ownership, and a variety of other topics; the BuildingBlocks tool itself is reached from this page and was not separately opened.',
        url: 'https://www.wilmingtonde.gov/government/transparency',
        kind: 'source',
      },
    ],
  },
  { code: 'DC', name: 'District of Columbia', sources: [] },
  {
    code: 'GA',
    name: 'Georgia',
    sources: [
      {
        jurisdiction: 'City of Atlanta — Accela Citizen Access (Enforcement module)',
        covers: 'City of Atlanta only. Lookup by address / record in the Accela portal; the opened page is an actual Enforcement-module record, "Complaint # CC-2026-06248: Code Complaint," showing record status, complaint location and complaint description. Note: the URL opened is one record detail page proving the system holds code-complaint records; it is not a bulk dataset.',
        url: 'https://aca-prod.accela.com/ATLANTA_GA/Cap/CapDetail.aspx?Module=Enforcement&TabName=Enforcement&capID1=26CC&capID2=00000&capID3=07542&agencyCode=ATLANTA_GA&IsToShowInspection=',
        kind: 'source',
      },
    ],
  },
  { code: 'HI', name: 'Hawaii', sources: [] },
  { code: 'ID', name: 'Idaho', sources: [] },
  {
    code: 'IL',
    name: 'Illinois',
    sources: [
      {
        jurisdiction: 'City of Chicago — Building Violations (City of Chicago Data Portal)',
        covers: 'City of Chicago only. Searchable / downloadable / API (violations issued by the Department of Buildings from 2006 to present; export CSV advised by the dataset description).',
        url: 'https://data.cityofchicago.org/Buildings/LV-Building-Violations/565g-c98f',
        kind: 'source',
      },
    ],
  },
  {
    code: 'IN',
    name: 'Indiana',
    sources: [
      {
        jurisdiction: 'City of Fort Wayne — Neighborhood Code Compliance (NCC) FAQs',
        covers: 'City of Fort Wayne code-enforcement cases (the search portal is an Allen County citizens portal; this does not make the dataset countywide). Lookup by case number or address (select the Code Enforcement tab, General Search; case detail shows fees and case status). The case search runs on the Allen County Citizens / Accela portal, citizenaccess.acfw.net, linked in the FAQ.',
        url: 'https://www.cityoffortwayne.in.gov/m/faq?cat=20',
        kind: 'source',
      },
    ],
  },
  { code: 'IA', name: 'Iowa', sources: [] },
  {
    code: 'KS',
    name: 'Kansas',
    sources: [
      {
        jurisdiction: 'City of Wichita — MABCD MapServer, layer "Code Enforcement Violations"',
        covers: 'City of Wichita only. ArcGIS REST service (queryable; JSON / geoJSON / PBF), i.e. API-style access rather than a ready-made CSV download. The opened service page lists layer 0 as "Code Enforcement Violations" alongside MABCD Permits.',
        url: 'https://gismaps.wichita.gov/ageweb/rest/services/MISC/MABCD/MapServer',
        kind: 'source',
      },
    ],
  },
  {
    code: 'KY',
    name: 'Kentucky',
    sources: [
      {
        jurisdiction: 'Louisville / Jefferson County — Code Enforcement Dashboard',
        covers: 'Louisville Metro / Jefferson County. Searchable dashboard (search a specific address or record with the map\'s magnifying-glass tool), updated nightly per the opened page; pages cover upcoming, overdue and completed code enforcement inspections and new complaints, with inspection status including whether a violation notice or citation was issued, and blue links through to the record in the Accela Business Portal.',
        url: 'https://louisvilleky.gov/government/codes-regulations/code-enforcement-dashboard',
        kind: 'source',
      },
      {
        jurisdiction: 'Louisville / Jefferson County — Building Code Permit Enforcement Cases (LOJIC Open Data Portal)',
        covers: 'Louisville Metro / Jefferson County. Downloadable / API ArcGIS Hub dataset; the opened dataset page describes Codes and Regulations enforcing the Property Maintenance Code (housing) and Land Development Code (zoning) and administering the Code Enforcement Board.',
        url: 'https://data.lojic.org/datasets/778f24ec6df140dc8d4c52fa9c32cf1f_0/about',
        kind: 'source',
      },
      {
        jurisdiction: 'Lexington / Fayette County — Code Enforcement Database (Historical Code Violation Query Tool)',
        covers: 'Lexington / Fayette County. Lookup by property address or by property owner; the opened official city page states residents can search Code Enforcement records for a property\'s violations and history, view specific violations and whether they are open or closed, covering three years of records updated every 15 days, and links out to the database itself. Note: the page opened and verified here is the city\'s official announcement / entry page for the database; the database application it links to was not opened separately.',
        url: 'https://www.lexingtonky.gov/news/city-establishes-code-enforcement-database',
        kind: 'source',
      },
    ],
  },
  {
    code: 'LA',
    name: 'Louisiana',
    sources: [
      {
        jurisdiction: 'City of New Orleans — Code Enforcement Active Pipeline (Data.NOLA.gov, Socrata)',
        covers: 'City of New Orleans only. Searchable / downloadable / API (Socrata). The opened page states the dataset contains Code Enforcement cases from May 12, 2009 to present and that active cases are found by filtering the first column ("O/C") for "Open".',
        url: 'https://data.nola.gov/d/8pqz-ftzc',
        kind: 'source',
      },
      {
        jurisdiction: 'City of New Orleans — Code Enforcement All Violations (Data.NOLA.gov, Socrata)',
        covers: 'City of New Orleans only. Searchable / downloadable / API (Socrata). The opened page confirms the dataset by name on the official portal.',
        url: 'https://data.nola.gov/d/3ehi-je3s',
        kind: 'source',
      },
      {
        jurisdiction: 'Baton Rouge — 311 Citizen Request for Service, All Requests (EBRGIS ArcGIS MapServer)',
        covers: 'East Baton Rouge Parish (City-Parish). ArcGIS REST service (queryable; JSON / geoJSON / PBF), last 365 days of citizen service requests. The opened service page states the layer is categorized by parent type including "Blight" and "Code Violation," with filters for date range, council district, neighborhood and ZIP code. Caveat: these are 311 service requests categorized as code violation / blight — not adjudicated code-enforcement case files.',
        url: 'https://maps.brla.gov/gis/rest/services/Infrastructure/311_Citizen_Request_for_Service_All_Requests/MapServer',
        kind: 'source',
      },
      {
        jurisdiction: 'Baton Rouge — 311 Citizen Requests for Service (Open Data BR, Socrata)',
        covers: 'City-Parish of Baton Rouge / East Baton Rouge Parish. Searchable / downloadable / API (Socrata), updated daily, requests dating back to January 1, 2016, per the opened page. Caveat: the opened dataset page describes all 311 requests for service generally and does not itself name a code-violation category — use the EBRGIS layer above to filter to the Code Violation / Blight parent types.',
        url: 'https://data.brla.gov/d/7ixm-mnvx',
        kind: 'source',
      },
    ],
  },
  { code: 'ME', name: 'Maine', sources: [] },
  {
    code: 'MD',
    name: 'Maryland',
    sources: [
      {
        jurisdiction: 'Montgomery County — Housing Code Violations (Data.gov catalog record)',
        covers: 'Montgomery County only. Downloadable / API (CSV, JSON, XML, KML, GeoJSON distributions listed on the opened catalog page). Housing Code Enforcement data from 2013 to the present, including violations identified, updated weekly; the catalog record\'s landing page is the county dataset at data.montgomerycountymd.gov.',
        url: 'https://catalog.data.gov/dataset/housing-code-violations',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Frederick — Code Complaints Dashboard',
        covers: 'City of Frederick only. Searchable dashboard; the opened page instructs users to click through to the city\'s OpenGov portal and search by address ("Locations") or record number ("Records") for case detail.',
        url: 'https://stories.opengov.com/frederickmd/published/BRgOy5BBe',
        kind: 'source',
      },
    ],
  },
  {
    code: 'MA',
    name: 'Massachusetts',
    sources: [
      {
        jurisdiction: 'City of Boston — Building and Property Violations + Public Works Violations (Analyze Boston catalog)',
        covers: 'City of Boston only. Downloadable (CSV and other formats listed on the opened catalog page); API access noted on the portal. Building and Property Violations by the Inspectional Services Department, Public Works Violations by the Public Works Department\'s Code Enforcement Division — the opened catalog page lists both datasets with those descriptions.',
        url: 'https://data.boston.gov/dataset/?_groups_limit=0&license_id=odc-pddl&res_format=CSV&sort=views_recent+desc&_tags_limit=0',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Boston — RentSmart dataset (Analyze Boston)',
        covers: 'City of Boston only. Downloadable CSV (RentSmart 2016–present and historical files); includes housing violations, building violations and enforcement violations per the opened page.',
        url: 'https://data.boston.gov/dataset/rentsmart',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Cambridge — Housing Code Violations dataset (Cambridge Open Data catalog, violations tag)',
        covers: 'City of Cambridge only. Searchable / downloadable via the Socrata catalog. Note: the opened page\'s text extraction returned only the catalog title; the search-result snippet for this same URL described the dataset as "Violations cited (105 CMR 410.000) when inspected by Housing Inspector," tagged housing code / violations.',
        url: 'https://data.cambridgema.gov/browse?tags=violations',
        kind: 'source',
      },
    ],
  },
  {
    code: 'MI',
    name: 'Michigan',
    sources: [
      {
        jurisdiction: 'City of Detroit — Detroit Open Data Portal (Blight Violations)',
        covers: 'City of Detroit only. Searchable / downloadable / API (ArcGIS-based portal; the portal homepage as opened states its Analytics Portal hosts dashboards visualizing datasets including Blight Violations; blight tickets are issued for code violations and adjudicated by the Department of Administrative Hearings per dataset descriptions).',
        url: 'https://data.detroitmi.gov/',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Grand Rapids — Code Compliance (Citizen Access case search)',
        covers: 'City of Grand Rapids only. Lookup by site address, parcel number or case number (Citizen Access, Enforcement tab, General Search, per the instructions on this page). Case records run on its Citizen Access / Accela portal, linked from this page.',
        url: 'https://www.grandrapidsmi.gov/departments/code-compliance/report-a-complaint-about-a-zoning-violation/',
        kind: 'source',
      },
    ],
  },
  {
    code: 'MN',
    name: 'Minnesota',
    sources: [
      {
        jurisdiction: 'City of Minneapolis — OpenDataMPLS (CaseViolations and CaseInspections datasets)',
        covers: 'City of Minneapolis only. Searchable / downloadable / API (ArcGIS Feature Service; the portal search page as opened lists "CaseViolations — Case Inspections for the City of Minneapolis" and "CaseInspections — Regulatory Services - Inspections Cases").',
        url: 'https://opendata.minneapolismn.gov/search',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Saint Paul — Code Compliance Reports (with Vacant Building listing)',
        covers: 'City of Saint Paul only. Lookup by address (Property Look-Up System, linked from this page, for code compliance reports processed within the last 365 days) plus a downloadable vacant building listing.',
        url: 'https://www.stpaul.gov/departments/safety-inspections/rent-buy-sell-property/vacant-buildings/code-compliance-reports',
        kind: 'source',
      },
    ],
  },
  { code: 'MS', name: 'Mississippi', sources: [] },
  {
    code: 'MO',
    name: 'Missouri',
    sources: [
      {
        jurisdiction: 'Kansas City — Property Violations from EnerGov ("EG NPD Violations," Open Data KC)',
        covers: 'City of Kansas City, MO only (note: Kansas City, KS is a separate jurisdiction and is not covered). Searchable / downloadable / API (Socrata; property violations under Chapters 56/48 of the Kansas City Code of Ordinances — residential exterior nuisance violations).',
        url: 'https://data.kcmo.org/Neighborhoods/Property-Violations-from-EnerGov/vq3e-m9ge',
        kind: 'source',
      },
      {
        jurisdiction: 'Kansas City — Dangerous Buildings (Open Data KC story page)',
        covers: 'City of Kansas City, MO only. Searchable / downloadable (story page opened; search-result text from the same official page describes the current Dangerous Buildings list and demolished list, updated regularly, for buildings with severe and ongoing code violations).',
        url: 'https://data.kcmo.org/stories/s/4bkb-87ws',
        kind: 'source',
      },
      {
        jurisdiction: 'City of St. Louis — All Open Datasets, City of St. Louis Open Data',
        covers: 'City of St. Louis only (St. Louis is an independent city; this is NOT St. Louis County coverage). Downloadable — the dataset catalog as opened lists "Building Inspections - Existing Structures" and "Vacant Buildings" (the list of all vacant buildings as maintained by the Building Division); the same page notes data not in the portal can be requested by Sunshine Request.',
        url: 'https://www.stlouis-mo.gov/data/datasets/index.cfm',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Springfield — Land Use and Nuisance (Tolemi code-enforcement check)',
        covers: 'City of Springfield, MO only. Lookup by address — the page states: "To check if you have a code violation, visit Tolemi, and filter your search by Code Enforcement" (the check itself runs on the city\'s Tolemi site, springfield-mo.tolemi.com, linked from this page).',
        url: 'https://www.springfieldmo.gov/6210/Land-Use-and-Nuisance',
        kind: 'source',
      },
    ],
  },
  { code: 'MT', name: 'Montana', sources: [] },
  {
    code: 'NE',
    name: 'Nebraska',
    sources: [
      {
        jurisdiction: 'City of Omaha — Accela Citizen Access, Housing Enforcement module',
        covers: 'City of Omaha only. Lookup by address or by record number; the page also references a current list of properties with demolition orders.',
        url: 'https://aca-prod.accela.com/OMAHA/Cap/CapHome.aspx?module=Enforcement&TabName=Home',
        kind: 'source',
      },
    ],
  },
  { code: 'NV', name: 'Nevada', sources: [] },
  { code: 'NH', name: 'New Hampshire', sources: [] },
  { code: 'NJ', name: 'New Jersey', sources: [] },
  { code: 'NM', name: 'New Mexico', sources: [] },
  {
    code: 'NY',
    name: 'New York',
    sources: [
      {
        jurisdiction: 'New York City — NYC Open Data, violation-tagged catalog (HPD Housing Maintenance Code Violations and DOB Violations datasets)',
        covers: 'New York City only (all five boroughs). Searchable / downloadable / API (Socrata). Note: the opened page\'s text extraction returned only the catalog title; search-result snippets for this catalog described the DOB Violations dataset (BIS civil penalties) and the HPD Housing Maintenance Code Violations dataset (one row per violation, updated daily).',
        url: 'https://data.cityofnewyork.us/browse?tags=violation',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Buffalo — Code Violations (OpenData Buffalo)',
        covers: 'City of Buffalo only. Searchable / downloadable / API (Socrata story page opened, titled "Code Violations | OpenData Buffalo"; search-result text for this page described past and current code violations with interactive filters by status, code and code section, and the underlying dataset as code violations issued since March 28, 2016).',
        url: 'https://data.buffalony.gov/stories/s/h6gi-zqw4',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Syracuse — Look Before You Rent Tool',
        covers: 'City of Syracuse only. Lookup by address or neighborhood on an interactive map showing Rental Registry, Certificate of Compliance and code-violation status, including open code violations; data updates daily (per the opened page). Not a bulk download.',
        url: 'https://www.syr.gov/Living/My-Home/Look-Before-You-Rent',
        kind: 'source',
      },
    ],
  },
  {
    code: 'NC',
    name: 'North Carolina',
    sources: [
      {
        jurisdiction: 'City of Charlotte — City of Charlotte Open Data Portal (Code Enforcement Cases)',
        covers: 'City of Charlotte only (not Mecklenburg County as a whole, and not statewide). Searchable / downloadable / API via the portal; the opened portal homepage explicitly highlights "Code Enforcement Cases — This is a list of Code Enforcement Cases in the City of Charlotte."',
        url: 'https://data.charlottenc.gov/',
        kind: 'source',
      },
    ],
  },
  { code: 'ND', name: 'North Dakota', sources: [] },
  {
    code: 'OH',
    name: 'Ohio',
    sources: [
      {
        jurisdiction: 'City of Cincinnati — Code Enforcement (Open Data Cincinnati)',
        covers: 'City of Cincinnati primarily (dataset note in search results: some rows come from other agencies, including Hamilton County jurisdictions — it is NOT a Hamilton County or statewide dataset). Searchable / downloadable / API (Socrata-style portal; complaints, inspections and violations, residential and commercial).',
        url: 'https://data.cincinnati-oh.gov/thriving-neighborhoods/Code-Enforcement/cncm-znd6/data',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Columbus — Code Enforcement Cases (BuildingZoning MapServer)',
        covers: 'City of Columbus only (suburbs such as Dublin, Westerville, Hilliard and Gahanna run their own code enforcement and are not in this service). API (ArcGIS REST MapServer; queryable feature layer 23, JSON/geoJSON/PBF).',
        url: 'https://arc.columbus.gov/arcgis/rest/services/Schemas/BuildingZoning/MapServer',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Cleveland — Division of Records Administration, Department of Building & Housing',
        covers: 'City of Cleveland only. Lookup by address or parcel number via Accela Citizen Access (linked from this page as "Citizen Access Portal"); this page also states a $20 fee applies only if an official Code Violation Letter document is required (verbal yes/no on violations is stated as no-fee).',
        url: 'https://www.clevelandohio.gov/city-hall/departments/building-housing/divisions/records-administration',
        kind: 'source',
      },
    ],
  },
  {
    code: 'OK',
    name: 'Oklahoma',
    sources: [
      {
        jurisdiction: 'City of Tulsa — "Look up a Code Case" / "Check the Status of a Code Enforcement Case"',
        covers: 'City of Tulsa only. Lookup by address/case via the linked Code Enforcement route (the city\'s Citizen Self-Service portal, per city pages). The opened official page lists both "Look up a Code Case" and "Check the Status of a Code Enforcement Case" as live services. Note: this verifies the official lookup route exists; the underlying case-search portal itself was not separately opened.',
        url: 'https://www.cityoftulsa.org/connect/i-want-to',
        kind: 'source',
      },
    ],
  },
  {
    code: 'OR',
    name: 'Oregon',
    sources: [
      {
        jurisdiction: 'City of Portland — Current Dangerous Building, Housing and Sewer Break Cases',
        covers: 'City of Portland only. Downloadable/viewable current-case reports, updated at the beginning of each month per the opened page. LIMITS STATED ON THE OPENED PAGE: the reports cover open dangerous building, housing and sewer break cases only; the specific cited violations and property ownership are NOT in these reports, and a list of cited violations at a property requires the Development Services Center computers or a public records request (fees stated on the page).',
        url: 'https://www.portland.gov/ppd/code-enforcement/open-code-enforcement-cases',
        kind: 'source',
      },
    ],
  },
  {
    code: 'PA',
    name: 'Pennsylvania',
    sources: [
      {
        jurisdiction: 'City of Philadelphia — L&I Violations (OpenDataPhilly / data.phila.gov visualization)',
        covers: 'City of Philadelphia only. Searchable / downloadable / API (opened page: "Violations issued by the Department of Licenses and Inspections in reference to the Philadelphia Building Construction and Occupancy Code"; search-result text for the dataset showed case/violation-level fields including address, violation code, title, status and resolution).',
        url: 'https://data.phila.gov/visualizations/li-violations/',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Pittsburgh — Pittsburgh PLI/DOMI/ES Violations Report (WPRDC)',
        covers: 'City of Pittsburgh only (not Allegheny County). Downloadable / API (CKAN dataset; opened page confirms one row per violation per casefile, with violation code section, status, and court fields, from 2015–present feeds).',
        url: 'https://data.wprdc.org/dataset/pittsburgh-pli-violations-report',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Allentown — Right-to-Know (RTK) Data Hub, City Code Cases (official city announcement page)',
        covers: 'City of Allentown only. Searchable by address / downloadable via the hub. The opened official city page states the hub (at city-rtk-allentownpa.hub.arcgis.com, per the page text) offers "City Code Cases – Search any address to see building code violations," plus building permits and rental licenses; the hub URL itself was not separately opened.',
        url: 'https://www.allentownpa.gov/en-us/News/News-Archive/Archive/new-right-to-know-data-hub-gives-users-easy-access-to-public-city-records_132356',
        kind: 'source',
      },
    ],
  },
  { code: 'RI', name: 'Rhode Island', sources: [] },
  {
    code: 'SC',
    name: 'South Carolina',
    sources: [
      {
        jurisdiction: 'City of Charleston — City of Charleston GIS, External/Applications MapServer — Code Cases (Energov Nightly) layer',
        covers: 'City of Charleston only. ArcGIS MapServer service / API (query formats JSON, geoJSON, PBF per the opened page); the opened layer list includes "Code Cases (Energov Nightly)" (layer 59).',
        url: 'https://gis.charleston-sc.gov/arcgis2/rest/services/External/Applications/MapServer',
        kind: 'source',
      },
    ],
  },
  {
    code: 'SD',
    name: 'South Dakota',
    sources: [
      {
        jurisdiction: 'City of Sioux Falls — Administrative Citations / Code Enforcement Citations list',
        covers: 'City of Sioux Falls only. Searchable list (search by address), covering a one-year time frame and updated within a few days of citation issuance, per the opened page. Each citation shows date cited, address, complaint type and action type. The opened page links onward to the Citation List itself. Caveat: this lists citations issued — it does not include code matters being pursued in court, and a listing shows only that a citation was issued (it may later have been modified or rescinded on appeal).',
        url: 'https://www.siouxfalls.gov/health-safety/code-enforcement/categories/citations-disclaimer',
        kind: 'source',
      },
    ],
  },
  {
    code: 'TN',
    name: 'Tennessee',
    sources: [
      {
        jurisdiction: 'Nashville / Davidson County — Metro Codes, Codes Department Public Records and Information (Property Standards Violations)',
        covers: 'Nashville / Davidson County (Metro). Lookup by address via the ePermits online permitting system (property standards violations for a given property address, with permit signoffs, inspection status and violation case updates, per the opened page); plus a current map of property violations through NashView and violation case details in a public data viewer updated daily, filterable by location, violation type and case status, per the opened page.',
        url: 'https://www.nashville.gov/departments/codes/codes-administration/public-records-and-information',
        kind: 'source',
      },
    ],
  },
  {
    code: 'TX',
    name: 'Texas',
    sources: [
      {
        jurisdiction: 'City of Dallas — Code Violations (Dallas OpenData, Socrata)',
        covers: 'City of Dallas only. Searchable / downloadable / API (Socrata). The opened page describes 200+ violation types reported in the 311 system (high weeds, litter, junk motor vehicles, bulky trash, etc.), grouped as structure, nuisance, zoning and other. Note: dataset page shows "Updated: 2019-02-07" — check freshness before relying on it for current open cases.',
        url: 'https://www.dallasopendata.com/dataset/Code-Violations/x9pz-kdq9',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Austin — Austin Code Complaint Cases (City of Austin Open Data, Socrata)',
        covers: 'City of Austin only. Searchable / downloadable / API (Socrata). The opened page states the data represents Austin Development Services complaint cases, with case fields including case ID, status, address, opened/closed dates and description.',
        url: 'https://data.austintexas.gov/d/6wtj-zbtb',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Houston — City of Houston Building Code Enforcement Violations (DON) (City of Houston Open Data)',
        covers: 'City of Houston only. Downloadable (XLSX) / API via the portal registry. The opened catalog page lists this dataset by name and states the Department of Neighborhoods enforces Chapter 10 of the City of Houston Code of Ordinances. Caution: third-party catalog checks (not opened as the official dataset page) reported this dataset was last updated June 9, 2023 — treat it as possibly stale / historical and confirm currency on the dataset\'s own page before use.',
        url: 'http://data.houstontx.gov/dataset/?sort=views_recent+desc&_res_format_limit=0',
        kind: 'source',
      },
      {
        jurisdiction: 'City of San Antonio — 311 All Service Calls (Open Data SA)',
        covers: 'City of San Antonio only. Downloadable (CSV, XLSX, GeoJSON, KML and other formats) / ArcGIS GeoServices REST API. Caveat: this is NOT a dedicated code-violations dataset. The opened catalog page confirms the official 311 All Service Calls dataset exists on the city portal in those formats; code-enforcement cases must be filtered out of the 311 service-call rows (property-maintenance / Development Services categories) — that filtering claim comes from search results, not from the opened catalog page itself.',
        url: 'https://data.sanantonio.gov/group/geospatial?groups=geospatial&organization=gis-data&res_format=CSV&res_format=GDB&res_format=GPKG&res_format=GeoJSON&res_format=HTML&res_format=KML&res_format=ZIP&page=3',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Fort Worth — Code Violations Map (City of Fort Worth Open Data)',
        covers: 'City of Fort Worth only. Searchable map / open-data portal. The opened page states "Take a look at Code Violations across the city and in your area" and describes the Code Compliance Department\'s Code Enforcement Division (including substandard housing investigations).',
        url: 'https://data.fortworthtexas.gov/apps/code-violations-map/explore',
        kind: 'source',
      },
    ],
  },
  { code: 'UT', name: 'Utah', sources: [] },
  { code: 'VT', name: 'Vermont', sources: [] },
  { code: 'VA', name: 'Virginia', sources: [] },
  {
    code: 'WA',
    name: 'Washington',
    sources: [
      {
        jurisdiction: 'City of Seattle — Code Complaints and Violations (City of Seattle Open Data portal)',
        covers: 'City of Seattle only. Searchable / downloadable / API (Socrata dataset ez4a-iug7; opened page description: "All code compliance complaints and violations that SDCI is reviewing and processing").',
        url: 'https://data.seattle.gov/w/ez4a-iug7/2myu-6xk5?cur=9NmJ-6FvSZd&from=HH4pFUAC04K',
        kind: 'source',
      },
    ],
  },
  { code: 'WV', name: 'West Virginia', sources: [] },
  {
    code: 'WI',
    name: 'Wisconsin',
    sources: [
      {
        jurisdiction: 'City of Milwaukee — DNS Record Search guide (Department of Neighborhood Services, Land Management System / MyMilwaukeeHome)',
        covers: 'City of Milwaukee only. Lookup by address (start at milwaukee.gov/MyMilwaukeeHome, then "Property Registration, Code Violations, Service Requests and Permits" details into the Land Management System; shows complaints (ENF) and orders (ORD) and the violations on an order). Note: Milwaukee\'s open-data portal (data.milwaukee.gov) was searched and no code-violation dataset was found in its catalog results — the verified route is the per-address LMS lookup described in this official guide, not a bulk dataset.',
        url: 'https://www.milwaukee.gov/ImageLibrary/Groups/dnsAuthors/PDF/DNSRecordSearch.pdf',
        kind: 'source',
      },
      {
        jurisdiction: 'City of Madison — Building Inspection, enforcement "Process" page (online Code Enforcement system)',
        covers: 'City of Madison only. Lookup / status check only (the page states a complaint\'s status can be checked "in our online system in the Code Enforcement section," linked to an Accela portal; no bulk dataset was shown).',
        url: 'https://www.cityofmadison.com/dpced/building-inspection/file-a-complaint/process',
        kind: 'source',
      },
    ],
  },
  { code: 'WY', name: 'Wyoming', sources: [] },
];
