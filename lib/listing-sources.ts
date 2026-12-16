import { US_STATES } from './directories';

// Slice 150 — Deal Sources: the legitimate ways a wholesaler
// finds a home or a deal, as pure URL builders + link targets.
//
// HARD RULES for everything in this file:
//   * LINK-OUTS ONLY. These builders produce URLs a wholesaler
//     clicks to open Zillow / Redfin / Realtor.com in a new tab.
//     Nothing in this codebase fetches, scrapes, copies, or
//     imports a listing from those sites — their listings are
//     theirs, their terms do not allow any platform to copy
//     them, and a listing a wholesaler finds there reaches the
//     Acquisition Desk only because the wholesaler saved it by
//     hand (components/ListingSourcesDesk.tsx).
//   * Every pattern below is one verified from the sites' own
//     live pages (the Zillow + Realtor.com foreclosure shapes
//     are the Slice 149 ones, shared with
//     components/RealtorForeclosureDesk.tsx; the Redfin shapes
//     were verified from Redfin's own foreclosure pages,
//     Dec 15, 2026). A builder returns null on input it cannot
//     build a verified pattern from — it never guesses a URL.
//   * No listing, price, partner, or count is stated anywhere in
//     this file. The only data-shaped type here is the RentCast
//     listing record /api/listings/search returns AFTER a real
//     call on the wholesaler's own key succeeds.

// State code -> full state name. The 50 states come from the
// platform's existing US_STATES list (lib/directories.ts); DC
// and the territories are added here because that list stops at
// the 50 — Redfin's state foreclosure pages are keyed by the
// full name, so the map has to be complete.
const EXTRA_STATE_NAMES: Record<string, string> = {
  DC: 'District of Columbia',
  PR: 'Puerto Rico',
  GU: 'Guam',
  VI: 'U.S. Virgin Islands',
  AS: 'American Samoa',
  MP: 'Northern Mariana Islands',
  FM: 'Federated States of Micronesia',
  MH: 'Marshall Islands',
  PW: 'Palau',
};

export const STATE_NAMES: Record<string, string> = {
  ...Object.fromEntries(US_STATES.map((s) => [s.code, s.name])),
  ...EXTRA_STATE_NAMES,
};

const cleanZip = (zip: string): string | null => {
  const z = (zip || '').trim();
  return /^\d{5}$/.test(z) ? z : null;
};

const cleanState = (state: string): string | null => {
  const s = (state || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(s) ? s : null;
};

// Zillow city slug: lowercased, non-alphanumerics collapsed to
// single hyphens — the same normalization the Slice 149 desk
// uses.
const zillowCitySlug = (city: string): string =>
  (city || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

// Realtor.com city slug: each word capitalized, words joined by
// hyphens — the same normalization the Slice 149 desk uses.
const realtorCitySlug = (city: string): string =>
  (city || '')
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w))
    .join('-');

// Zillow foreclosure search for a city/state:
//   zillow.com/{city}-{st}/foreclosure/
// and for a ZIP: zillow.com/homes/foreclosure/{zip}_rb/
// (Slice 149 patterns, verified from Zillow's live pages.)
export function zillowForeclosureUrl(city: string, state: string, zip: string): string | null {
  const c = zillowCitySlug(city);
  const s = (state || '').trim().toLowerCase();
  if (c && /^[a-z]{2}$/.test(s)) return `https://www.zillow.com/${c}-${s}/foreclosure/`;
  const z = cleanZip(zip);
  if (z) return `https://www.zillow.com/homes/foreclosure/${z}_rb/`;
  return null;
}

// Realtor.com foreclosure search for a city/state:
//   realtor.com/realestateandhomes-search/{City}_{ST}/show-foreclosure
// and for a ZIP: realtor.com/realestateandhomes-search/{zip}/show-foreclosure
// (Slice 149 patterns, verified from Realtor.com's live pages.)
export function realtorForeclosureUrl(city: string, state: string, zip: string): string | null {
  const c = realtorCitySlug(city);
  const s = cleanState(state);
  if (c && s) return `https://www.realtor.com/realestateandhomes-search/${c}_${s}/show-foreclosure`;
  const z = cleanZip(zip);
  if (z) return `https://www.realtor.com/realestateandhomes-search/${z}/show-foreclosure`;
  return null;
}

// Redfin foreclosures for a ZIP:
//   redfin.com/zipcode/{zip}/foreclosures
// (Verified from Redfin's own foreclosure pages, Dec 15, 2026.)
export function redfinZipForeclosureUrl(zip: string): string | null {
  const z = cleanZip(zip);
  if (!z) return null;
  return `https://www.redfin.com/zipcode/${z}/foreclosures`;
}

// Redfin foreclosures for a whole state:
//   redfin.com/state/{StateName}/foreclosures
// keyed by the FULL state name (verified shape: /state/Florida/
// foreclosures). Multi-word names are hyphenated, Redfin's own
// convention (e.g. /state/New-York/foreclosures). Returns null
// for a code this file has no name for — never a guessed URL.
export function redfinStateForeclosureUrl(state: string): string | null {
  const s = cleanState(state);
  if (!s) return null;
  const name = STATE_NAMES[s];
  if (!name) return null;
  return `https://www.redfin.com/state/${name.replace(/\s+/g, '-')}/foreclosures`;
}

// Government homes & auctions — official public sources, linked
// as-is. HUD Home Store sells HUD-owned homes; Fannie Mae
// HomePath sells Fannie Mae-owned homes; the Broward calendar
// is the county's official foreclosure sale calendar (the same
// calendar used for the founder's Broward list, Dec 2026 —
// verified Dec 15, 2026).
export const HUD_HOME_STORE_URL = 'https://www.hudhomestore.gov';
export const HOMEPATH_URL = 'https://homepath.fanniemae.com';
export const BROWARD_FORECLOSE_URL = 'https://broward.realforeclose.com';

// One listing as returned by POST /api/listings/search after a
// real RentCast call on the wholesaler's own key succeeds.
// Field names are RentCast's documented listing fields
// (developers.rentcast.io, verified Dec 15, 2026). The route
// maps each upstream record to EXACTLY these fields — the
// upstream listingAgent / listingOffice contact data is
// stripped server-side and never reaches the browser, so it is
// not part of this type either. `price` is the seller's LISTED
// asking price as RentCast reports it — never an offer number,
// never an ARV, never a platform figure.
export interface RentCastListing {
  id: string | null;
  formattedAddress: string | null;
  addressLine1: string | null;
  city: string | null;
  state: string | null;
  zipCode: string | null;
  county: string | null;
  propertyType: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  squareFootage: number | null;
  yearBuilt: number | null;
  status: string | null;
  price: number | null;
  listingType: string | null;
  daysOnMarket: number | null;
}

// One value estimate as returned by POST /api/listings/value
// after a real RentCast AVM call on the wholesaler's own key
// succeeds. Field names are RentCast's documented AVM fields
// (developers.rentcast.io/reference/property-valuation,
// verified Dec 15, 2026). The estimate is an automated model
// output — NOT an appraisal and NOT the wholesaler's ARV; the
// /acquire worksheet shows it read-only and never writes it
// into an offer. The route maps the upstream subjectProperty
// and comparables to EXACTLY the fields below — a comparable
// is an upstream listing record and may carry listingAgent /
// listingOffice contact data; the route never reads it, so it
// is not part of these types either.
export interface RentCastValueEstimate {
  price: number | null;
  priceRangeLow: number | null;
  priceRangeHigh: number | null;
}

export interface RentCastSubjectProperty {
  formattedAddress: string | null;
  addressLine1: string | null;
  city: string | null;
  state: string | null;
  zipCode: string | null;
  county: string | null;
  propertyType: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  squareFootage: number | null;
  lotSize: number | null;
  yearBuilt: number | null;
  lastSaleDate: string | null;
  lastSalePrice: number | null;
}

export interface RentCastComparable {
  formattedAddress: string | null;
  price: number | null;
  status: string | null;
  listingType: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  squareFootage: number | null;
  yearBuilt: number | null;
  daysOnMarket: number | null;
  distance: number | null;
  daysOld: number | null;
  correlation: number | null;
}
