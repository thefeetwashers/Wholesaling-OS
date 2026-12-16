import { appraiserUrlForCounty } from './floridaCountyPresets';
import type { Lead } from './leads';

// Slice 168 — Find the Property (the appraiser bridge).
//
// The founder's question (Dec 16, 2026): probate and pipeline
// leads often show a PARCEL NUMBER instead of the property's
// name or address — how does anyone locate the property from
// just an owner name? The truth this slice operationalizes:
// the probate court file (and the county lists) give you a
// NAME and a case number, or a PARCEL NUMBER — not the house.
// The county PROPERTY APPRAISER is the bridge between them:
//   * search the appraiser by OWNER NAME → every parcel that
//     person owns, each with its property address and its
//     parcel / folio number;
//   * search the appraiser by PARCEL NUMBER → that property's
//     address.
// The platform links OUT to the appraiser and lets the
// wholesaler save what they found back onto the lead. NO
// scraping, ever — link-out + manual save-back is the
// platform's standing pattern (the same one the Slice 123
// parcel enricher and the probate desk's address field use).
//
// Every appraiser URL these helpers can return comes from ONE
// source: appraiserUrlForCounty in lib/floridaCountyPresets.ts
// — the seven FL county presets whose appraiser pages were
// verified live Nov 16, 2026. This file adds NO URL of its
// own; it only resolves which preset (if any) a lead's county
// label belongs to. A county with no preset resolves to null,
// and the UI routes the wholesaler to the Counties desk
// (Counties & Title — the state directory + county links)
// instead of showing a dead button.

// The beginner explainer, verbatim wherever the find-the-
// property actions live (the Probate Case File card and the
// Pipeline Board card). Plain words, no legal claims: it
// teaches the name/parcel → appraiser → address bridge and
// ends at the save-back.
export const FIND_PROPERTY_EXPLAINER =
  'Why you see a parcel number: the court and the lists give you a name or a parcel number — the county property appraiser connects them. Search the owner\'s name on the appraiser site to see every property in that name, with addresses. Search a parcel number to get that property\'s address. Then save what you find back to the lead.';

// Resolve the verified preset appraiser URL for a PIPELINE
// BOARD lead (public.leads). Board county values are free text
// as typed or imported — a bare name like "Broward", sometimes
// with the state apart ("FL" / "Florida") — while the preset
// table is keyed by full labels ("Broward County, FL"). This
// resolver only tries label spellings against the EXISTING
// preset lookup; it invents no URL and no county. Returns null
// when no preset matches (most counties — the presets cover
// seven Florida counties), and the card then points at the
// Counties desk instead.
export function appraiserUrlForBoardLead(
  lead: Pick<Lead, 'county' | 'state'>,
): string | null {
  const countyRaw = (lead.county || '').trim();
  if (!countyRaw) return null;
  const direct = appraiserUrlForCounty(countyRaw);
  if (direct) return direct;
  const base = countyRaw.replace(/,\s*[A-Za-z]{2}\s*$/, '').replace(/\s+County$/i, '').trim();
  if (!base) return null;
  const stateRaw = (lead.state || '').trim();
  const stateCode = !stateRaw
    ? 'FL'
    : stateRaw.length === 2
      ? stateRaw.toUpperCase()
      : /^florida$/i.test(stateRaw)
        ? 'FL'
        : stateRaw;
  return appraiserUrlForCounty(`${base} County, ${stateCode}`);
}
