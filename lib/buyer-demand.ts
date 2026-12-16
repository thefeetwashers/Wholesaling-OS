// Slice 156 — Buyer Demand aggregation (pure functions, no
// fetching). Folds the published buy-box rows /buyers already
// loads into demand groups: by state, then by county within
// the state — so a wholesaler can see WHERE registered buyers
// are hunting before chasing deals in a market.
//
// Field truth (read from app/buyers/page.tsx and
// lib/buy-box.ts before building): public.wholesaler_buy_boxes
// has NO county column. The box's `markets` array IS its
// county names — the Slice 133 StateCountyFilter picks
// counties into `markets`, and lib/match-buy-box.ts matches a
// deal's county against `markets`. `states` are 2-letter
// codes, `property_types` is a text array, and `min_price` /
// `max_price` are number-or-null. This lib reads ONLY those
// five fields — never a name, email, or phone: the panel built
// on it shows counts, never contacts (the /buyers rule).
//
// Attribution rules (the row does not record which county
// belongs to which state, so nothing is guessed):
//   * A box counts once in EACH state it lists.
//   * Its counties are attributed to a state only when the
//     box lists exactly that one state. A multi-state box's
//     counties are never paired into a state they may not
//     belong to — the box lands in each of its states'
//     "County not stated" bucket instead.
//   * A box that lists no counties lands in "County not
//     stated" under its state; a box that lists no state
//     lands in a "State not stated" group (its named counties
//     still show under it), so every published box is
//     accounted for somewhere.
//
// Price band: derived ONLY from typed numbers — the lowest
// non-null min_price and the highest non-null max_price among
// the group's boxes. Each side is independently nullable; when
// no box in the group typed any price the band is null and the
// UI renders "price not stated". Never $0, never a filled-in
// range. Money stays number-or-null end to end.

export interface PublishedBuyBoxForDemand {
  states?: string[] | null;
  // County names (see the header — there is no county column).
  markets?: string[] | null;
  property_types?: string[] | null;
  min_price?: number | null;
  max_price?: number | null;
}

export interface DemandPriceBand {
  low: number | null;
  high: number | null;
}

export interface CountyDemand {
  // null renders as "County not stated".
  county: string | null;
  buyerCount: number;
  priceBand: DemandPriceBand | null;
  propertyTypes: string[];
}

export interface StateDemand {
  // null renders as "State not stated".
  state: string | null;
  buyerCount: number;
  priceBand: DemandPriceBand | null;
  propertyTypes: string[];
  counties: CountyDemand[];
}

export interface BuyerDemandSummary {
  totalBoxes: number;
  stateCount: number;
  countyCount: number;
}

export interface BuyerDemandResult {
  summary: BuyerDemandSummary;
  states: StateDemand[];
}

interface GroupAcc {
  buyerCount: number;
  low: number | null;
  high: number | null;
  types: Set<string>;
}

function newAcc(): GroupAcc {
  return { buyerCount: 0, low: null, high: null, types: new Set<string>() };
}

// Trim, drop empties, dedupe case-insensitively (first display
// form wins). Tolerates a missing or non-array field.
function cleanList(values: string[] | null | undefined): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (typeof v !== 'string') continue;
    const t = v.trim();
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

function foldBox(acc: GroupAcc, box: PublishedBuyBoxForDemand, types: string[]): void {
  acc.buyerCount += 1;
  const min = box.min_price;
  if (typeof min === 'number' && Number.isFinite(min)) {
    acc.low = acc.low == null ? min : Math.min(acc.low, min);
  }
  const max = box.max_price;
  if (typeof max === 'number' && Number.isFinite(max)) {
    acc.high = acc.high == null ? max : Math.max(acc.high, max);
  }
  types.forEach((t) => acc.types.add(t));
}

function finishBand(acc: GroupAcc): DemandPriceBand | null {
  if (acc.low == null && acc.high == null) return null;
  return { low: acc.low, high: acc.high };
}

function finishTypes(acc: GroupAcc): string[] {
  return [...acc.types].sort((a, b) => a.localeCompare(b));
}

export function aggregateBuyerDemand(
  rows: readonly PublishedBuyBoxForDemand[] | null | undefined,
): BuyerDemandResult {
  const boxes = Array.isArray(rows) ? rows : [];
  // Keyed by uppercased state code; the null key is the
  // "State not stated" group. County maps are keyed by the
  // lowercased county name; the null key is "County not
  // stated". Display forms are kept alongside the keys.
  const stateAccs = new Map<string | null, GroupAcc>();
  const stateDisplay = new Map<string | null, string | null>();
  const countyAccs = new Map<string | null, Map<string | null, GroupAcc>>();
  const countyDisplay = new Map<string | null, Map<string | null, string | null>>();

  for (const box of boxes) {
    if (!box || typeof box !== 'object') continue;
    const types = cleanList(box.property_types);
    // State codes are stored uppercase (lib/buy-box.ts save
    // path); normalize so grouping is stable either way.
    const states = cleanList(box.states).map((s) => s.toUpperCase());
    const counties = cleanList(box.markets);
    const stateKeys: (string | null)[] = states.length > 0 ? states : [null];

    for (const stateKey of stateKeys) {
      if (!stateAccs.has(stateKey)) {
        stateAccs.set(stateKey, newAcc());
        stateDisplay.set(stateKey, stateKey);
        countyAccs.set(stateKey, new Map());
        countyDisplay.set(stateKey, new Map());
      }
      foldBox(stateAccs.get(stateKey) as GroupAcc, box, types);

      // Counties pair with a state only when the box names
      // exactly one real state, or names counties with no
      // state at all (they show under "State not stated").
      // A multi-state box's counties stay unattributed.
      const attributable = states.length === 1 || states.length === 0;
      const countyNames = attributable ? counties : [];
      const countyKeys: (string | null)[] =
        countyNames.length > 0 ? countyNames.map((c) => c.toLowerCase()) : [null];
      const cMap = countyAccs.get(stateKey) as Map<string | null, GroupAcc>;
      const dMap = countyDisplay.get(stateKey) as Map<string | null, string | null>;
      countyKeys.forEach((countyKey, i) => {
        if (!cMap.has(countyKey)) {
          cMap.set(countyKey, newAcc());
          dMap.set(countyKey, countyKey == null ? null : countyNames[i]);
        }
        foldBox(cMap.get(countyKey) as GroupAcc, box, types);
      });
    }
  }

  const stateGroups: StateDemand[] = [...stateAccs.entries()].map(([stateKey, acc]) => {
    const cMap = countyAccs.get(stateKey) as Map<string | null, GroupAcc>;
    const dMap = countyDisplay.get(stateKey) as Map<string | null, string | null>;
    const countyGroups: CountyDemand[] = [...cMap.entries()].map(([countyKey, cAcc]) => ({
      county: dMap.get(countyKey) ?? null,
      buyerCount: cAcc.buyerCount,
      priceBand: finishBand(cAcc),
      propertyTypes: finishTypes(cAcc),
    }));
    // Buyers descending, name ascending on ties, the
    // "County not stated" bucket always last in its state.
    countyGroups.sort((a, b) => {
      if (a.county == null && b.county != null) return 1;
      if (a.county != null && b.county == null) return -1;
      if (b.buyerCount !== a.buyerCount) return b.buyerCount - a.buyerCount;
      return (a.county || '').localeCompare(b.county || '');
    });
    return {
      state: stateDisplay.get(stateKey) ?? null,
      buyerCount: acc.buyerCount,
      priceBand: finishBand(acc),
      propertyTypes: finishTypes(acc),
      counties: countyGroups,
    };
  });

  // Buyers descending, state code ascending on ties, the
  // "State not stated" group always last.
  stateGroups.sort((a, b) => {
    if (a.state == null && b.state != null) return 1;
    if (a.state != null && b.state == null) return -1;
    if (b.buyerCount !== a.buyerCount) return b.buyerCount - a.buyerCount;
    return (a.state || '').localeCompare(b.state || '');
  });

  const stateCount = stateGroups.filter((g) => g.state != null).length;
  const countyCount = stateGroups.reduce(
    (n, g) => n + g.counties.filter((c) => c.county != null).length,
    0,
  );

  return {
    summary: { totalBoxes: boxes.length, stateCount, countyCount },
    states: stateGroups,
  };
}
