'use client';

import { useState } from 'react';
import { analyzeRental, type RentalInputs } from '../lib/rental';
import RequestFundingModal from './RequestFundingModal';

// Slice 37 — rental & DSCR analyzer. A wholesaler's buyers are
// landlords and funds who underwrite cash flow, not just MAO. Every
// input is typed by the wholesaler; the panel computes NOI, cap rate,
// cash flow, cash-on-cash, and DSCR (the number a DSCR lender
// underwrites to) from those numbers only. Nothing is estimated,
// pulled, or prefilled by the platform.

const FIELDS: { key: keyof RentalInputs; label: string; step?: string }[] = [
  { key: 'purchasePrice', label: 'Purchase price ($)' },
  { key: 'monthlyRent', label: 'Monthly rent ($)' },
  { key: 'taxesYearly', label: 'Property taxes ($/yr)' },
  { key: 'insuranceYearly', label: 'Insurance ($/yr)' },
  { key: 'hoaMonthly', label: 'HOA ($/mo)' },
  { key: 'vacancyPct', label: 'Vacancy (%)', step: '0.5' },
  { key: 'maintenancePct', label: 'Maintenance (% of rent)', step: '0.5' },
  { key: 'managementPct', label: 'Management (% of rent)', step: '0.5' },
  { key: 'downPaymentPct', label: 'Down payment (%)', step: '1' },
  { key: 'interestRatePct', label: 'Loan rate (%/yr)', step: '0.125' },
  { key: 'termYears', label: 'Loan term (years)', step: '1' },
];

const START: RentalInputs = {
  purchasePrice: 0, monthlyRent: 0, taxesYearly: 0, insuranceYearly: 0,
  hoaMonthly: 0, vacancyPct: 5, maintenancePct: 5, managementPct: 0,
  downPaymentPct: 20, interestRatePct: 7, termYears: 30,
};

function money(v: number): string {
  return v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
}
function money2(v: number): string {
  return v.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function pct(v: number | null): string {
  return v === null ? '—' : `${v.toFixed(2)}%`;
}
function ratio(v: number | null): string {
  return v === null ? '—' : v.toFixed(2);
}

// Slice 188 — the screening gates' standard targets: the standard
// investor rubric (70% of ARV minus repairs; rent-to-price 1% with
// 2% strong; DSCR 1.20; $300 per unit per month; cash-on-cash 12%
// with 20% strong). They appear ONLY as input placeholders and as
// the labeled fallback a blank target judges against — a member's
// typed target replaces the standard, and every verdict line says
// which one judged it. Rules of thumb, never platform guarantees.
const STD_TARGETS = {
  maxOfferPct: 70,
  rentToPricePct: 1,
  dscrMin: 1.2,
  cashFlowPerUnit: 300,
  cashOnCashPct: 12,
};

type GateState = 'pass' | 'miss' | 'na';
interface GateLine {
  label: string;
  state: GateState;
  detail: string;
}

export default function RentalAnalyzer({ userId }: { userId?: string | null }) {
  const [inp, setInp] = useState<RentalInputs>(START);
  const [showFunding, setShowFunding] = useState(false);
  const [fundingNote, setFundingNote] = useState('');
  const r = analyzeRental(inp);
  const ready = inp.purchasePrice > 0 && inp.monthlyRent > 0;

  // Slice 188 — screening-gate state. The analyzer's own inputs
  // carry no ARV, repairs, or unit count, so the gates panel adds
  // those three as its own fields; all five targets are fields of
  // their own. EVERY field starts EMPTY ('' state, never a number):
  // the placeholders show the standard targets as hints only, and
  // a gate computes only from numbers typed in this session.
  const [arvStr, setArvStr] = useState('');
  const [repairsStr, setRepairsStr] = useState('');
  const [unitsStr, setUnitsStr] = useState('');
  const [tMaxOfferPct, setTMaxOfferPct] = useState('');
  const [tRentToPricePct, setTRentToPricePct] = useState('');
  const [tDscrMin, setTDscrMin] = useState('');
  const [tCashFlowPerUnit, setTCashFlowPerUnit] = useState('');
  const [tCashOnCashPct, setTCashOnCashPct] = useState('');

  const num = (s: string): number | null => {
    const t = s.trim();
    if (t === '') return null;
    const v = Number(t);
    return Number.isFinite(v) ? v : null;
  };
  // A blank (or non-positive) target judges against the standard,
  // and the verdict line labels it as the standard — not yours
  // until you set it. A typed target is yours and says so.
  const target = (typed: string, std: number): { value: number; yours: boolean } => {
    const v = num(typed);
    return v !== null && v > 0 ? { value: v, yours: true } : { value: std, yours: false };
  };
  const src = (yours: boolean): string =>
    yours ? 'your target' : 'standard target — not yours until you set it';

  const gates: GateLine[] = [];
  {
    const t = target(tMaxOfferPct, STD_TARGETS.maxOfferPct);
    const label = `Max offer — ${t.value}% of ARV minus repairs`;
    const arv = num(arvStr);
    const rep = num(repairsStr);
    if (arv === null || arv <= 0 || rep === null || rep < 0) {
      gates.push({ label, state: 'na', detail: `Type the ARV and the repairs below. Judged against the ${src(t.yours)}.` });
    } else if (inp.purchasePrice <= 0) {
      gates.push({ label, state: 'na', detail: `Type a purchase price above. Judged against the ${src(t.yours)}.` });
    } else {
      const maxOffer = (arv * t.value) / 100 - rep;
      const pass = inp.purchasePrice <= maxOffer;
      gates.push({
        label,
        state: pass ? 'pass' : 'miss',
        detail: `Max offer ${money(maxOffer)} vs your price ${money(inp.purchasePrice)} (${src(t.yours)}).`,
      });
    }
  }
  {
    const t = target(tRentToPricePct, STD_TARGETS.rentToPricePct);
    const label = `Rent-to-price — at least ${t.value}% monthly`;
    if (!ready) {
      gates.push({ label, state: 'na', detail: `Type a purchase price and a monthly rent above. Judged against the ${src(t.yours)}.` });
    } else {
      const pass = r.onePctRulePct >= t.value;
      const strong = r.onePctRulePct >= 2;
      gates.push({
        label,
        state: pass ? 'pass' : 'miss',
        detail: `Rent-to-price ${r.onePctRulePct.toFixed(2)}% vs the ${t.value}% minimum (${src(t.yours)})${strong ? ' — also at the standard strong band (2%+)' : ''}.`,
      });
    }
  }
  {
    const t = target(tDscrMin, STD_TARGETS.dscrMin);
    const label = `DSCR — at least ${t.value.toFixed(2)}`;
    if (r.dscr === null) {
      gates.push({ label, state: 'na', detail: `Needs loan numbers — DSCR exists only when the loan terms above produce debt service. Judged against the ${src(t.yours)}.` });
    } else {
      const pass = r.dscr >= t.value;
      gates.push({
        label,
        state: pass ? 'pass' : 'miss',
        detail: `DSCR ${r.dscr.toFixed(2)} vs the ${t.value.toFixed(2)} minimum (${src(t.yours)}).`,
      });
    }
  }
  {
    const t = target(tCashFlowPerUnit, STD_TARGETS.cashFlowPerUnit);
    const label = `Cash flow — at least ${money(t.value)} per unit / month`;
    const units = num(unitsStr);
    if (!ready) {
      gates.push({ label, state: 'na', detail: `Type a purchase price and a monthly rent above. Judged against the ${src(t.yours)}.` });
    } else if (units === null || units <= 0) {
      gates.push({ label, state: 'na', detail: `Type the unit count below — this gate judges cash flow per unit. Judged against the ${src(t.yours)}.` });
    } else {
      const perUnit = r.monthlyCashFlow / units;
      const pass = perUnit >= t.value;
      gates.push({
        label,
        state: pass ? 'pass' : 'miss',
        detail: `Cash flow ${money2(perUnit)}/mo per unit vs the ${money(t.value)} floor (${src(t.yours)}).`,
      });
    }
  }
  {
    const t = target(tCashOnCashPct, STD_TARGETS.cashOnCashPct);
    const label = `Cash-on-cash — at least ${t.value}%`;
    if (r.cashOnCashPct === null) {
      gates.push({ label, state: 'na', detail: `Needs a down payment above $0 — cash-on-cash divides by the cash in. Judged against the ${src(t.yours)}.` });
    } else {
      const pass = r.cashOnCashPct >= t.value;
      const strong = r.cashOnCashPct >= 20;
      gates.push({
        label,
        state: pass ? 'pass' : 'miss',
        detail: `Cash-on-cash ${r.cashOnCashPct.toFixed(2)}% vs the ${t.value}% minimum (${src(t.yours)})${strong ? ' — also at the standard strong band (20%+)' : ''}.`,
      });
    }
  }

  return (
    <section style={{ background: '#1e293b', padding: 16, borderRadius: 12, marginTop: 16 }}>
      <h2>Rental &amp; DSCR analyzer — for buy-and-hold buyers</h2>
      <p style={{ fontSize: 13.5, marginTop: 0 }}>
        Your landlord and fund buyers underwrite cash flow, not just MAO. Type the deal's real numbers —
        every result below is computed from your numbers only; the platform supplies no rents, rates, or
        estimates. DSCR is the ratio a DSCR lender underwrites to (NOI ÷ yearly debt service; many lenders
        want 1.20 or better — that's their rule, shown here so you can speak their language).
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {FIELDS.map((f) => (
          <label key={f.key} style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {f.label}
            <input
              type="number"
              min="0"
              step={f.step || '1'}
              style={{ width: 150 }}
              value={inp[f.key] || ''}
              onChange={(e) => setInp((prev) => ({ ...prev, [f.key]: Number(e.target.value) }))}
            />
          </label>
        ))}
      </div>
      {ready ? (
        <div style={{ fontSize: 13.5, marginTop: 12, display: 'grid', gap: 4 }}>
          <span>Loan: <strong>{money(r.loanAmount)}</strong> (down {money(r.downPayment)}) · Mortgage P&amp;I: <strong>{money2(r.monthlyPI)}/mo</strong></span>
          <span>Effective rent after vacancy: <strong>{money(r.effectiveRent)}/yr</strong> · Operating expenses: <strong>{money(r.operatingExpenses)}/yr</strong></span>
          <span>NOI: <strong>{money(r.noi)}/yr</strong> · Cap rate: <strong>{pct(r.capRatePct)}</strong> · Gross rent multiplier: <strong>{ratio(r.grossRentMultiplier)}</strong> · Rent-to-price (the 1% rule): <strong>{pct(r.onePctRulePct)}</strong>{r.onePctRulePct >= 2 ? ' — at the 2% strong band (a rule of thumb, not a promise)' : r.onePctRulePct >= 1 ? ' — inside the 1% rule-of-thumb band' : ' — below the 1% rule-of-thumb band'}</span>
          <span>Cash flow: <strong>{money2(r.monthlyCashFlow)}/mo</strong> ({money(r.yearlyCashFlow)}/yr) · Cash-on-cash: <strong>{pct(r.cashOnCashPct)}</strong></span>
          <span>DSCR: <strong>{ratio(r.dscr)}</strong>{r.dscr !== null && (r.dscr >= 1.2 ? ' — at or above the common 1.20 lender threshold' : ' — below the common 1.20 lender threshold')}</span>
        </div>
      ) : (
        <p style={{ fontSize: 13.5 }}>Enter at least a purchase price and a monthly rent to see the analysis.</p>
      )}
      <div style={{ marginTop: 16, borderTop: '1px solid #334155', paddingTop: 12 }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>Screening gates — judge this deal against your targets</h3>
        <p style={{ fontSize: 13, marginTop: 0 }}>
          Five screening rules of thumb investors use to sort deals fast. Every field below starts blank.
          The three deal fields (ARV, repairs, units) are numbers this analyzer does not carry — type the
          deal&apos;s own. The five target fields show the standard targets as placeholders: a placeholder is
          a hint, never a value, and a target you leave blank judges against the standard, labeled on its
          verdict line as the standard target — it becomes yours only when you type your own. Every gate is a
          screening rule of thumb, not a valuation, an appraisal, or a promise: a deal can pass all five and
          still be a bad deal, and miss one and still be worth a look.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
            After-repair value — ARV ($)
            <input type="number" min="0" step="1" style={{ width: 150 }} value={arvStr} placeholder="" onChange={(e) => setArvStr(e.target.value)} />
          </label>
          <label style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
            Repairs ($)
            <input type="number" min="0" step="1" style={{ width: 150 }} value={repairsStr} placeholder="" onChange={(e) => setRepairsStr(e.target.value)} />
          </label>
          <label style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
            Units
            <input type="number" min="0" step="1" style={{ width: 150 }} value={unitsStr} placeholder="" onChange={(e) => setUnitsStr(e.target.value)} />
          </label>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <label style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
            Your max-offer target (% of ARV)
            <input type="number" min="0" step="0.5" style={{ width: 150 }} value={tMaxOfferPct} placeholder="70" onChange={(e) => setTMaxOfferPct(e.target.value)} />
          </label>
          <label style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
            Your rent-to-price minimum (%)
            <input type="number" min="0" step="0.1" style={{ width: 150 }} value={tRentToPricePct} placeholder="1" onChange={(e) => setTRentToPricePct(e.target.value)} />
          </label>
          <label style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
            Your DSCR minimum
            <input type="number" min="0" step="0.05" style={{ width: 150 }} value={tDscrMin} placeholder="1.20" onChange={(e) => setTDscrMin(e.target.value)} />
          </label>
          <label style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
            Your cash-flow floor ($/unit/mo)
            <input type="number" min="0" step="10" style={{ width: 150 }} value={tCashFlowPerUnit} placeholder="300" onChange={(e) => setTCashFlowPerUnit(e.target.value)} />
          </label>
          <label style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
            Your cash-on-cash minimum (%)
            <input type="number" min="0" step="0.5" style={{ width: 150 }} value={tCashOnCashPct} placeholder="12" onChange={(e) => setTCashOnCashPct(e.target.value)} />
          </label>
        </div>
        <div style={{ fontSize: 13.5, marginTop: 12, display: 'grid', gap: 4 }}>
          {gates.map((g) => (
            <span key={g.label}>
              <strong style={{ color: g.state === 'pass' ? '#34d399' : g.state === 'miss' ? '#f87171' : '#94a3b8' }}>
                {g.state === 'pass' ? 'Passes' : g.state === 'miss' ? 'Misses' : 'Not enough numbers'}
              </strong>
              {' — '}{g.label}: {g.detail}
            </span>
          ))}
        </div>
      </div>
      <div style={{ marginTop: 12 }}>
        <button
          type="button"
          onClick={() => {
            if (userId) { setFundingNote(''); setShowFunding(true); }
            else setFundingNote('Sign in first — a funding request is tied to your account.');
          }}
          style={{ background: '#065f46', color: '#fff', border: 'none', borderRadius: 10, padding: '11px 14px', fontSize: 14.5, fontWeight: 700, cursor: 'pointer' }}
        >
          Match with a DSCR / Bridge Lender →
        </button>
        {fundingNote && <p style={{ fontSize: 12.5, color: '#94a3b8', margin: '8px 0 0' }}>{fundingNote}</p>}
      </div>
      {showFunding && userId && (
        <RequestFundingModal
          userId={userId}
          prefill={{ financingType: 'dscr', purchasePrice: inp.purchasePrice || undefined, monthlyRent: inp.monthlyRent || undefined }}
          onClose={() => setShowFunding(false)}
          onSubmitted={(result) => { setShowFunding(false); setFundingNote(result.message); }}
        />
      )}
    </section>
  );
}
