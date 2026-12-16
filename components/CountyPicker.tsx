'use client';

import { US_STATES, countiesForState } from '../lib/us-counties';
import { STATE_NAMES } from '../lib/listing-sources';

// Slice 161 — one state + county picker for the whole
// country, shared by the probate desk and the County Desk.
// The choices come from ONE source: lib/us-counties.ts —
// US_STATES carries all 56 codes (the 50 states + DC + the
// five territories) and countiesForState returns that
// state's Census county / county-equivalent names (3,229
// nationwide). Display names come from the platform's
// existing STATE_NAMES map (lib/listing-sources.ts). No
// county or state is typed freehand here, so an import can
// never be filed under a misspelled county — and no clerk
// or appraiser URL is attached to a pick: verified links
// exist only where a preset or a platform row carries them,
// and the surfaces using this picker say so.

export default function CountyPicker({
  stateCode,
  county,
  onChange,
  idPrefix = 'county-picker',
}: {
  stateCode: string;
  county: string;
  onChange: (stateCode: string, county: string) => void;
  idPrefix?: string;
}) {
  const counties = countiesForState(stateCode);
  const selectStyle: React.CSSProperties = {
    fontSize: 13.5, padding: '5px 8px', borderRadius: 6,
    border: '1px solid #cbd5e1', background: '#fff', color: '#0f172a',
    maxWidth: '100%',
  };
  return (
    <span style={{ display: 'inline-flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
      <label htmlFor={`${idPrefix}-state`} style={{ fontSize: 13 }}>
        State{' '}
        <select
          id={`${idPrefix}-state`}
          value={stateCode}
          style={selectStyle}
          onChange={(e) => {
            const next = e.target.value;
            onChange(next, countiesForState(next)[0] || '');
          }}
        >
          {US_STATES.map((code) => (
            <option key={code} value={code}>
              {STATE_NAMES[code] || code} ({code})
            </option>
          ))}
        </select>
      </label>
      <label htmlFor={`${idPrefix}-county`} style={{ fontSize: 13 }}>
        County{' '}
        <select
          id={`${idPrefix}-county`}
          value={county}
          style={selectStyle}
          onChange={(e) => onChange(stateCode, e.target.value)}
        >
          {counties.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </label>
    </span>
  );
}
