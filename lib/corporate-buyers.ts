// Slice 132 — "Find recent corporate buyers" RESEARCH lookup.
//
// A live query against the Florida Statewide Cadastral roll (the
// same services9 FeatureServer as Mode B):
//   county via the translated roll code (DOR + 10 —
//   ROLL_COUNTY_CODE_OFFSET, Slice 126) + SALE_YR1 >= chosen year
//   + SALE_PRC1 >= chosen price + OWN_NAME LIKE LLC / INC /
//   TRUST (never TRUSTEE) / LP in any of its spellings (LP,
//   L.P., L P, Limited Partnership), ORDER BY SALE_PRC1 DESC,
//   25 rows.
// Fields VERIFIED LIVE Nov 17, 2026 from the service metadata
// (the ALLOWED set — use only these): SALE_PRC1, SALE_YR1,
// SALE_MO1, SALE_PRC2/YR2, OWN_NAME/ADDR1/ADDR2/CITY/STATE/ZIPCD,
// PHY_ADDR1/ADDR2/CITY/ZIPCD, EFF_YR_BLT, ACT_YR_BLT, TOT_LVG_AR,
// JV, CO_NO, DOR_UC, LND_VAL. Geometry is esriGeometryPolygon.
// RESEARCH_FIELDS below requests only the SUBSET of that allowed
// set this lookup actually displays (owner/mailing/property,
// sale price/year/month, living area, year built, just value);
// SALE_PRC2/YR2, ACT_YR_BLT, CO_NO, DOR_UC and LND_VAL are
// verified on the service but NOT requested, because nothing in
// this lookup displays a second sale, the county (already known
// from the query), the use code, or the land value — fetching
// them would be unused payload, not missing data.
// (An earlier direct verification of this exact query timed out
// in the fetch tool — a broad LIKE scan — and the retry was
// barred; the field list itself was then verified from the live
// service metadata, and the route quotes any service error
// verbatim instead of returning rows it did not get.)
//
// Slice 145 (A23) — narrowed defaults, still UNPROVEN live: the
// one recorded live attempt timed out on a broad scan (four
// leading-wildcard LIKE '%…%' predicates on OWN_NAME force a
// full scan of the statewide roll). The defaults are now narrow
// so the LIKE scan applies to a smaller filtered subset: the UI
// defaults to sale year 2024 and a minimum price of $50,000
// (a blank price means $50,000, not $0). A wholesaler may still
// type $0 — the code does not forbid it — but the defaults stay
// narrow, and NO live run has yet proven these parameters
// answer in time: do not call this feature working until a live
// run (parent browser task) returns rows with them.
//
// HARD RULE — this is RESEARCH, not a buyer list. An LLC owning a
// property is NOT a buyer who consented to be contacted. Results
// are NEVER written into the buyers database, never bulk-harvested
// across counties, never auto-emailed or auto-messaged. The UI
// carries this exact wording: "Property owners found in public
// records — not opted-in buyers. Contact respectfully once, and
// add to your buyers list only if they agree." The Sunbiz
// link-out is manual only (verified live Nov 17:
// https://search.sunbiz.org/Inquiry/CorporationSearch/ByName — a
// form the user types the name into; no deep link exists).
//
// Slice 144 — repeat-buyer flagging (RESEARCH only, same rules).
// groupRepeatCorporateBuyers() groups one lookup's rows by owner
// name and flags a name with 3+ purchases in the searched
// county as a "possible institutional buyer" research lead. The
// flag is a lead to verify, NEVER a claim the buyer is a fund or
// a hedge fund, NEVER an auto-add to any buyers table, NEVER an
// auto-contact. The roll query fetches NO mortgage, deed-type,
// or financing field — SALE_PRC1 is a price, not proof of cash
// — so no purchase here is ever labelled cash. The roll response
// carries no emails or phones, so the UI says the wholesaler
// finds the contact themselves via Sunbiz or the fund's public
// site, and outreach is manual only, with a real portfolio, not
// a signup link.

import { FL_CADASTRAL_QUERY_URL, ROLL_COUNTY_CODE_OFFSET, countyByCode } from './property-lookup';

export interface CorporateBuyerRow {
  parcelId: string | null;
  ownerName: string | null;
  mailingAddress: string | null;
  mailingCity: string | null;
  mailingState: string | null;
  mailingZip: string | null;
  propertyAddress: string | null;
  propertyCity: string | null;
  propertyZip: string | null;
  salePrice: number | null;
  saleYear: number | null;
  saleMonth: number | null;
  livingArea: number | null;
  yearBuilt: number | null;
  justValue: number | null;
}

const s = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));

// Slice 144 — one flagged repeat buyer from a corporate-buyer
// research lookup: the buyer name as printed on the roll, how
// many purchases of that name the lookup returned, and the
// county searched. Purchases are never labelled cash: the roll
// carries no financing field.
export interface RepeatCorporateBuyer {
  buyerName: string;
  purchaseCount: number;
  countySearched: string;
}

// Slice 144 — group one research lookup's rows by buyer name and
// flag names with 3+ purchases in the searched county as
// "possible institutional buyer" research leads. Grouping is
// case-insensitive on the trimmed, whitespace-collapsed owner
// name; the displayed name is the first-seen spelling on the
// roll. Rows with no owner name are skipped, never grouped under
// a blank name.
//
// The 3+ threshold is computed over the lookup's 25-row,
// price-sorted slice only (resultRecordCount '25', ORDER BY
// SALE_PRC1 DESC): a buyer with 3 purchases below the chosen
// minimum price, or ranked 26th or lower, is invisible to the
// flag. The UI carries that caveat in plain words ("within
// these 25 results") wherever the flag appears.
//
// LIMITATION, fail honest: the roll response carries NO per-row
// county field — the query itself filters on one county (CO_NO),
// so every row in a response is from the searched county and
// `countySearched` is exactly that one county, passed in by the
// caller. If the roll ever returns rows with no owner-name field
// at all, this returns [] — no flag is shown and no grouping is
// invented. Multi-county grouping would need cross-county
// queries, which the route does not do (one county per lookup,
// no bulk harvest). The function is pure and writes nothing
// anywhere: a flagged name is NEVER auto-added to any buyers
// table, NEVER contacted, and NEVER claimed to be a fund or a
// hedge fund — the UI copy carries that.
export function groupRepeatCorporateBuyers(
  rows: CorporateBuyerRow[],
  searchedCounty: string
): RepeatCorporateBuyer[] {
  const byName = new Map<string, { display: string; count: number }>();
  for (const r of rows) {
    const name = (r.ownerName || '').trim().replace(/\s+/g, ' ');
    if (!name) continue;
    const key = name.toUpperCase();
    const cur = byName.get(key);
    if (cur) cur.count += 1;
    else byName.set(key, { display: name, count: 1 });
  }
  const county = searchedCounty.trim();
  return [...byName.values()]
    .filter((g) => g.count >= 3)
    .map((g) => ({
      buyerName: g.display,
      purchaseCount: g.count,
      countySearched: county,
    }))
    .sort((a, b) => b.purchaseCount - a.purchaseCount || a.buyerName.localeCompare(b.buyerName));
}

const n = (v: unknown): number | null => {
  const x = typeof v === 'number' ? v : parseFloat(s(v).replace(/[$,]/g, ''));
  return Number.isFinite(x) ? x : null;
};

// The fields this lookup actually requests — the displayed
// subset of the verified-allowed set in the file header (see
// header: SALE_PRC2/YR2, ACT_YR_BLT, CO_NO, DOR_UC, LND_VAL are
// verified but not requested, because nothing here displays them).
const RESEARCH_FIELDS = [
  'PARCEL_ID',
  'OWN_NAME',
  'OWN_ADDR1',
  'OWN_ADDR2',
  'OWN_CITY',
  'OWN_STATE',
  'OWN_ZIPCD',
  'PHY_ADDR1',
  'PHY_ADDR2',
  'PHY_CITY',
  'PHY_ZIPCD',
  'SALE_PRC1',
  'SALE_YR1',
  'SALE_MO1',
  'TOT_LVG_AR',
  'EFF_YR_BLT',
  'JV',
].join(',');

export async function findRecentCorporateBuyers(
  countyCode: number,
  minYear: number,
  minPrice: number,
  signal?: AbortSignal
): Promise<CorporateBuyerRow[]> {
  if (!Number.isInteger(countyCode) || countyCode < 1 || countyCode > 67) {
    throw new Error('Pick a Florida county (DOR code 1–67) for the research lookup.');
  }
  if (!Number.isInteger(minYear) || minYear < 1900 || minYear > 2100) {
    throw new Error('Pick a sale year between 1900 and 2100.');
  }
  if (!Number.isFinite(minPrice) || minPrice < 0) {
    throw new Error('Pick a minimum sale price of $0 or more.');
  }
  const county = countyByCode(countyCode);
  if (!county) throw new Error('That county code is not a Florida county.');
  // Slice 145 — LP/TRUST patterns. '% LP%' alone misses 'L.P.',
  // 'L P' and 'Limited Partnership', so all four spellings are
  // matched. '%TRUST%' also matches 'TRUSTEE' (a person acting
  // as trustee is not a trust-owned property), so TRUSTEE names
  // are excluded outright. LIKE has no word-boundary operator on
  // this service, so the exclusion is a NOT LIKE — a name that
  // is BOTH a trust and lists a trustee in the owner field is
  // excluded rather than guessed at.
  const where =
    `CO_NO = ${countyCode + ROLL_COUNTY_CODE_OFFSET} AND SALE_YR1 >= ${minYear} AND SALE_PRC1 >= ${Math.round(minPrice)} ` +
    `AND (OWN_NAME LIKE '%LLC%' OR OWN_NAME LIKE '%INC%' OR OWN_NAME LIKE '%TRUST%' OR OWN_NAME LIKE '% LP%' OR OWN_NAME LIKE '%L.P.%' OR OWN_NAME LIKE '%L P%' OR OWN_NAME LIKE '%LIMITED PARTNERSHIP%') ` +
    `AND OWN_NAME NOT LIKE '%TRUSTEE%'`;
  const qs = new URLSearchParams({
    where,
    outFields: RESEARCH_FIELDS,
    orderByFields: 'SALE_PRC1 DESC',
    resultRecordCount: '25',
    returnGeometry: 'false',
    f: 'json',
  });
  const res = await fetch(`${FL_CADASTRAL_QUERY_URL}?${qs.toString()}`, { signal });
  const body = (await res.json().catch(() => null)) as {
    features?: { attributes?: Record<string, unknown> }[];
    error?: { message?: string };
  } | null;
  if (!res.ok) {
    throw new Error(
      (body?.error?.message && `The Florida cadastral service answered: ${body.error.message}`) ||
        `The Florida cadastral service refused the request (HTTP ${res.status}).`
    );
  }
  if (!body) throw new Error('The Florida cadastral service answered with nothing readable.');
  if (body.error) throw new Error(`The Florida cadastral service answered: ${body.error.message || 'invalid query'}`);
  return (Array.isArray(body.features) ? body.features : [])
    .map((f) => f.attributes || {})
    .map((a) => {
      const mailing = [s(a.OWN_ADDR1), s(a.OWN_ADDR2)].filter(Boolean).join(' ');
      const property = [s(a.PHY_ADDR1), s(a.PHY_ADDR2)].filter(Boolean).join(' ');
      return {
        parcelId: s(a.PARCEL_ID).trim() || null,
        ownerName: s(a.OWN_NAME).trim() || null,
        mailingAddress: mailing || null,
        mailingCity: s(a.OWN_CITY).trim() || null,
        mailingState: s(a.OWN_STATE).trim() || null,
        mailingZip: s(a.OWN_ZIPCD).trim() || null,
        propertyAddress: property || null,
        propertyCity: s(a.PHY_CITY).trim() || null,
        propertyZip: s(a.PHY_ZIPCD).trim() || null,
        salePrice: n(a.SALE_PRC1),
        saleYear: n(a.SALE_YR1),
        saleMonth: n(a.SALE_MO1),
        livingArea: n(a.TOT_LVG_AR),
        yearBuilt: n(a.EFF_YR_BLT),
        justValue: n(a.JV),
      } as CorporateBuyerRow;
    });
}
