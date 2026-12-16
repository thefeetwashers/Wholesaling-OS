import { supabase } from './supabase';
import { loadOutreachIdentity } from './outreach-identity';
import { loadLeads } from './leads';
import { fetchProbateLeads } from './probate-leads-api';
import { loadMyBuyBox } from './buy-box';
import { loadMyAcquisitionOffers } from './acquisition-offers';
import { fetchMyPublishedDeals } from './published-deals';

// Slice 166 — the "Set up your wholesaling desk" checklist
// state. Five checks, each computed from the wholesaler's OWN
// real rows through the loaders the desks themselves use.
// There is NO checklist table and NO stored completion: the
// state is recomputed on every load, so a check can only light
// up when the record that proves it exists, and it goes dark
// again if that record is removed.
//
//   1 identitySaved  outreach identity carries company AND
//                    name AND phone (loadOutreachIdentity —
//                    the same rule as First Deal Path step 1).
//   2 providerSaved  at least one provider key is SAVED in My
//                    Providers, read from the existing
//                    get_provider_key_status() RPC — the same
//                    presence-only shape MyProviders uses. A
//                    saved key counts as "saved", never as
//                    "connected" or "verified": presence fields
//                    (has_*_key / has_*_keys) only.
//   3 buyBoxSaved    the caller's own buy box exists
//                    (loadMyBuyBox).
//   4 firstLead      any row from loadLeads, or any probate
//                    lead (fetchProbateLeads, open or archived).
//   5 dealOrOffer    any published deal of the caller's own
//                    (fetchMyPublishedDeals — published or
//                    unpublished rows both count, it is the
//                    caller's own deal) OR any acquisition
//                    offer (loadMyAcquisitionOffers).
//
// loadFailed is true only when EVERY loader failed — the
// component renders a distinct error state instead of a fake
// all-unchecked checklist (the First Deal Path rule).

export interface DeskSetupState {
  identitySaved: boolean;
  providerSaved: boolean;
  buyBoxSaved: boolean;
  firstLead: boolean;
  dealOrOffer: boolean;
  doneCount: number;
  allDone: boolean;
  loadFailed: boolean;
}

function emptyState(loadFailed = false): DeskSetupState {
  return {
    identitySaved: false,
    providerSaved: false,
    buyBoxSaved: false,
    firstLead: false,
    dealOrOffer: false,
    doneCount: 0,
    allDone: false,
    loadFailed,
  };
}

// Any presence flag on the get_provider_key_status() row counts
// as one saved key. The RPC returns masks + booleans only — the
// key itself never reaches the browser.
function anyProviderKeySaved(row: Record<string, unknown> | null): boolean {
  if (!row) return false;
  return Object.entries(row).some(
    ([key, value]) => (key.startsWith('has_') && key.includes('key')) && value === true,
  );
}

export async function loadDeskSetup(userId: string): Promise<DeskSetupState> {
  if (!userId) return emptyState(true);

  const [identity, leads, buyBox, offers, myDeals, providerResult, probateResult] =
    await Promise.all([
      loadOutreachIdentity(userId).catch(() => null),
      loadLeads(userId).catch(() => null),
      loadMyBuyBox(userId).catch(() => undefined),
      loadMyAcquisitionOffers(userId).catch(() => null),
      fetchMyPublishedDeals(userId).catch(() => null),
      (async () => {
        try {
          if (!supabase) return null;
          const { data, error } = await supabase.rpc('get_provider_key_status');
          if (error) return null;
          const row = Array.isArray(data) ? data[0] : data;
          return (row || null) as Record<string, unknown> | null;
        } catch {
          return null;
        }
      })(),
      fetchProbateLeads(userId, { includeClosed: true }).catch(() => undefined),
    ]);

  const probateCount = probateResult ? probateResult.length : 0;

  const state: DeskSetupState = {
    identitySaved: Boolean(
      identity && identity.company.trim() && identity.name.trim() && identity.phone.trim(),
    ),
    providerSaved: anyProviderKeySaved(providerResult),
    buyBoxSaved: Boolean(buyBox),
    firstLead: (leads ? leads.length > 0 : false) || probateCount > 0,
    dealOrOffer: (myDeals ? myDeals.length > 0 : false) || (offers ? offers.length > 0 : false),
    doneCount: 0,
    allDone: false,
    // buyBox / probate use undefined as their failure marker
    // (both loaders can legitimately return null / empty).
    loadFailed:
      identity === null &&
      leads === null &&
      buyBox === undefined &&
      offers === null &&
      myDeals === null &&
      providerResult === null &&
      probateResult === undefined,
  };
  state.doneCount = [
    state.identitySaved,
    state.providerSaved,
    state.buyBoxSaved,
    state.firstLead,
    state.dealOrOffer,
  ].filter(Boolean).length;
  state.allDone = state.doneCount === 5;
  return state;
}
