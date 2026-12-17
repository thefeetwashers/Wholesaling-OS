'use client';

// Slice 179 — Creative Finance Desk, mounted on /acquire as a
// page-level desk beside the Realtor Foreclosure Desk and the
// Listing Sources Desk. It is a calculator and a teaching card,
// not a desk of record: it reads no offer row, writes nothing
// to any table, and saves nothing anywhere.
//
// HONEST RULES, stated in the UI and kept in the code:
//   * Every money and rate input is a string that starts EMPTY.
//     There is no default rate, term, fee, or price anywhere in
//     this component, and the strategy picker starts with
//     nothing selected.
//   * Results are arithmetic on the numbers the user typed,
//     computed live by lib/creative-finance, and labeled as
//     exactly that. Nothing here promises a return, a spread,
//     or a closing.
//   * The worked example is a static, read-only card whose
//     figures are derived in lib/creative-finance from the same
//     math functions. No control on this page can load it into
//     an input — there is no code path from the card to any
//     state in this component.
//   * Education only — not legal or financial advice. The
//     checklists for these structures live in the Under
//     Contract Kit on each offer; the lessons live in School.
//
// Slice 180 adds, under the same rules: the state picker over
// lib/state-creative-rules (Florida the only verified state —
// any other state shows the not-yet-verified message and
// computes NOTHING), the Florida closing-tax panel (estimates
// from typed numbers only), the double-close card (the
// transactional fee is typed, never quoted; the card
// subtracts exactly what its label names), and the five-step
// Florida closing workflow with its day ranges labeled
// typical, never promised.

import { useState } from 'react';
import {
  CREATIVE_STRATEGIES,
  WORKED_EXAMPLE,
  floridaDeedDocStamps,
  floridaIntangibleTax,
  floridaNoteDocStamps,
  hybridMonthlyPayment,
  monthlyPI,
  remainingBalance,
  rentalNetBeforeReserves,
  roundCents,
  wrapMonthlySpread,
} from '../lib/creative-finance';
import {
  STATE_CREATIVE_RULES,
  VERIFIED_CREATIVE_STATES,
  getStateCreativeRule,
} from '../lib/state-creative-rules';
import { FLORIDA_CLOSING_WORKFLOW, WORKFLOW_TYPICAL_NOTE } from '../lib/creative-finance-kit';

type StrategyKey = '' | 'subject_to' | 'seller_financing' | 'hybrid' | 'wraparound' | 'lease_option' | 'hold';

// A typed field, or null while it is blank / not a valid
// non-negative number. Blank is never 0.
const num = (s: string): number | null => {
  if (s.trim() === '') return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

const money2 = (n: number | null): string =>
  n === null
    ? '—'
    : `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const inputStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  marginTop: 3,
  padding: 8,
  border: '1px solid #cbd5e1',
  borderRadius: 6,
  fontSize: 14,
  boxSizing: 'border-box',
};

const labelStyle: React.CSSProperties = { display: 'block', fontSize: 13, marginBottom: 10 };

function NumField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label style={labelStyle}>
      {label}
      <input
        type="number"
        min={0}
        step="any"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        style={inputStyle}
      />
    </label>
  );
}

function Result({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: 8, padding: '10px 12px', fontSize: 14, color: '#0f172a' }}>
      {children}
    </div>
  );
}

export default function CreativeFinanceDesk() {
  const [strategy, setStrategy] = useState<StrategyKey>('');

  // Subject-To inputs.
  const [stBalance, setStBalance] = useState('');
  const [stRate, setStRate] = useState('');
  const [stTerm, setStTerm] = useState('');

  // Seller Financing inputs.
  const [sfPrice, setSfPrice] = useState('');
  const [sfDown, setSfDown] = useState('');
  const [sfRate, setSfRate] = useState('');
  const [sfTerm, setSfTerm] = useState('');
  const [sfBalloon, setSfBalloon] = useState('');

  // Hybrid inputs.
  const [hyFirstBalance, setHyFirstBalance] = useState('');
  const [hyFirstRate, setHyFirstRate] = useState('');
  const [hyFirstTerm, setHyFirstTerm] = useState('');
  const [hySecondAmount, setHySecondAmount] = useState('');
  const [hySecondRate, setHySecondRate] = useState('');
  const [hySecondTerm, setHySecondTerm] = useState('');
  const [hySecondBalloon, setHySecondBalloon] = useState('');
  const [hyDown, setHyDown] = useState('');

  // Wraparound inputs.
  const [wrFirstBalance, setWrFirstBalance] = useState('');
  const [wrFirstRate, setWrFirstRate] = useState('');
  const [wrFirstTerm, setWrFirstTerm] = useState('');
  const [wrSecondAmount, setWrSecondAmount] = useState('');
  const [wrSecondRate, setWrSecondRate] = useState('');
  const [wrSecondTerm, setWrSecondTerm] = useState('');
  const [wrPrice, setWrPrice] = useState('');
  const [wrDown, setWrDown] = useState('');
  const [wrRate, setWrRate] = useState('');
  const [wrTerm, setWrTerm] = useState('');
  const [wrSellerDown, setWrSellerDown] = useState('');

  // Lease Option inputs.
  const [loPrice, setLoPrice] = useState('');
  const [loCredit, setLoCredit] = useState('');
  const [loMonths, setLoMonths] = useState('');
  const [loConsideration, setLoConsideration] = useState('');

  // Buy & hold inputs.
  const [holdRent, setHoldRent] = useState('');
  const [holdDebt, setHoldDebt] = useState('');
  const [holdTaxes, setHoldTaxes] = useState('');
  const [holdInsurance, setHoldInsurance] = useState('');

  // Slice 180 — state rules + Florida closing taxes. The
  // state picker starts with nothing chosen; every money
  // input starts EMPTY; the Miami-Dade toggle starts off.
  const [ruleState, setRuleState] = useState('');
  const [taxConsideration, setTaxConsideration] = useState('');
  const [taxNoteAmount, setTaxNoteAmount] = useState('');
  const [miamiDade, setMiamiDade] = useState(false);

  // Slice 180 — double-close exit. Fee mode starts unchosen;
  // the fee figures are typed, never quoted by the platform.
  const [dcFee, setDcFee] = useState('');
  const [dcMode, setDcMode] = useState('');
  const [dcFunded, setDcFunded] = useState('');
  const [dcPct, setDcPct] = useState('');
  const [dcFlat, setDcFlat] = useState('');

  // --- computed results (null until the needed numbers exist) ---
  const stPayment = (() => {
    const b = num(stBalance), r = num(stRate), t = num(stTerm);
    return b !== null && r !== null && t !== null ? monthlyPI(b, r, t) : null;
  })();

  const sf = (() => {
    const price = num(sfPrice), down = num(sfDown), r = num(sfRate), t = num(sfTerm);
    if (price === null || down === null || r === null || t === null) return null;
    const principal = price - down;
    if (principal <= 0) return { principal, payment: null as number | null, balloon: null as number | null };
    const payment = monthlyPI(principal, r, t);
    const balloonYears = num(sfBalloon);
    const balloon =
      balloonYears !== null && balloonYears > 0 ? remainingBalance(principal, r, t, balloonYears * 12) : null;
    return { principal, payment, balloon };
  })();

  const hy = (() => {
    const fb = num(hyFirstBalance), fr = num(hyFirstRate), ft = num(hyFirstTerm);
    const sb = num(hySecondAmount), sr = num(hySecondRate), st = num(hySecondTerm);
    if (fb === null || fr === null || ft === null || sb === null || sr === null || st === null) return null;
    const first = monthlyPI(fb, fr, ft);
    const second = monthlyPI(sb, sr, st);
    const combined = hybridMonthlyPayment(
      { principal: fb, annualRatePct: fr, termYears: ft },
      { principal: sb, annualRatePct: sr, termYears: st }
    );
    const balloonYears = num(hySecondBalloon);
    const secondBalloon =
      balloonYears !== null && balloonYears > 0 ? remainingBalance(sb, sr, st, balloonYears * 12) : null;
    return { first, second, combined, secondBalloon };
  })();

  const wr = (() => {
    const fb = num(wrFirstBalance), fr = num(wrFirstRate), ft = num(wrFirstTerm);
    const price = num(wrPrice), down = num(wrDown), r = num(wrRate), t = num(wrTerm);
    if (fb === null || fr === null || ft === null || price === null || down === null || r === null || t === null) return null;
    const first = monthlyPI(fb, fr, ft);
    const secondTouched = wrSecondAmount.trim() !== '' || wrSecondRate.trim() !== '' || wrSecondTerm.trim() !== '';
    let second: number | null = 0;
    if (secondTouched) {
      const sb = num(wrSecondAmount), sr = num(wrSecondRate), st = num(wrSecondTerm);
      second = sb !== null && sr !== null && st !== null ? monthlyPI(sb, sr, st) : null;
    }
    const wrapPrincipal = price - down;
    const wrapPayment = wrapPrincipal > 0 ? monthlyPI(wrapPrincipal, r, t) : null;
    const underlying: (number | null)[] = secondTouched ? [first, second] : [first];
    const spread = wrapMonthlySpread(wrapPayment, underlying);
    const sellerDown = num(wrSellerDown);
    const upfront = sellerDown !== null ? down - sellerDown : null;
    return { first, second: secondTouched ? second : null, wrapPrincipal, wrapPayment, spread, upfront };
  })();

  const lo = (() => {
    const price = num(loPrice), credit = num(loCredit), months = num(loMonths);
    if (price === null || credit === null || months === null) return null;
    const totalCredits = credit * months;
    return { totalCredits, balanceAtExercise: price - totalCredits };
  })();

  const holdNet = (() => {
    const rent = num(holdRent), debt = num(holdDebt), taxes = num(holdTaxes), ins = num(holdInsurance);
    if (rent === null || debt === null || taxes === null || ins === null) return null;
    return rentalNetBeforeReserves({
      monthlyRent: rent,
      monthlyDebtService: debt,
      taxesYearly: taxes,
      insuranceYearly: ins,
    });
  })();

  // Slice 180 — the selected state's rule. Taxes compute
  // ONLY for a verified state (today: Florida). For any other
  // state the guard below returns null before a single rate
  // is touched — an unverified state shows no figures at all.
  const rule = ruleState ? getStateCreativeRule(ruleState) : null;

  const tax = (() => {
    if (!rule || !rule.verified || rule.code !== 'FL') return null;
    const consideration = num(taxConsideration);
    const noteAmt = num(taxNoteAmount);
    const deed = consideration !== null ? floridaDeedDocStamps(consideration, miamiDade) : null;
    const noteStamps = noteAmt !== null ? floridaNoteDocStamps(noteAmt) : null;
    const intangible = noteAmt !== null ? floridaIntangibleTax(noteAmt) : null;
    const total =
      deed !== null && noteStamps !== null && intangible !== null ? deed + noteStamps + intangible : null;
    return { deed, noteStamps, intangible, total };
  })();

  // Slice 180 — double-close net, matching its label exactly:
  // assignment fee − the transactional funding fee the user
  // typed − deed doc stamps TWICE (two deeds are recorded:
  // A→B and B→C). Nothing else is subtracted, and the label
  // says nothing else.
  const dc = (() => {
    if (!tax || tax.deed === null) return null;
    const fee = num(dcFee);
    if (fee === null) return null;
    let tfFee: number | null = null;
    if (dcMode === 'percent') {
      const funded = num(dcFunded);
      const pct = num(dcPct);
      tfFee = funded !== null && pct !== null ? (funded * pct) / 100 : null;
    } else if (dcMode === 'flat') {
      tfFee = num(dcFlat);
    }
    if (tfFee === null) return null;
    const twoDeedTaxes = 2 * tax.deed;
    return { fee, tfFee, twoDeedTaxes, net: fee - tfFee - twoDeedTaxes };
  })();

  const ex = WORKED_EXAMPLE;

  return (
    <section id="creative-finance" style={{ background: '#fff', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16, marginTop: 22 }}>
      <h2 style={{ fontSize: 19, margin: '0 0 4px' }}>Creative Finance Desk — run the structures before you offer one</h2>
      <p style={{ fontSize: 13.5, color: '#475569', margin: '0 0 6px', maxWidth: 720 }}>
        Creative finance solves seller problems a bank loan cannot: low equity, a low existing rate worth keeping, a
        property that needs work, a timeline that will not wait. Pick a structure, type your own numbers, and see the
        payment math. Every result on this page is arithmetic on the numbers you typed — the platform supplies no
        rates, prices, or estimates, and nothing here is saved.
      </p>
      <p style={{ fontSize: 12.5, color: '#92400e', margin: '0 0 12px', maxWidth: 720 }}>
        Education only — not legal or financial advice. These structures carry real legal risk (each one names its
        own below). Have an investor-friendly Florida real estate attorney structure and paper any creative deal
        before you sign.
      </p>

      <label style={{ ...labelStyle, maxWidth: 420 }}>
        Structure to run
        <select value={strategy} onChange={(e) => setStrategy(e.target.value as StrategyKey)} style={inputStyle}>
          <option value="">Choose a structure…</option>
          <option value="subject_to">Subject-To — take over the existing loan&apos;s payments</option>
          <option value="seller_financing">Seller Financing — the seller carries the note</option>
          <option value="hybrid">Hybrid — Sub-To first lien + seller-carry second</option>
          <option value="wraparound">Wraparound — resell on a wrap and keep the spread</option>
          <option value="lease_option">Lease Option — control now, buy later</option>
          <option value="hold">Buy &amp; Hold check — rent against the payments</option>
        </select>
      </label>

      {strategy === 'subject_to' && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <NumField label="Existing loan balance you take over ($)" value={stBalance} onChange={setStBalance} placeholder="Loan balance" />
            <NumField label="Existing loan rate (%/yr)" value={stRate} onChange={setStRate} placeholder="Rate" />
            <NumField label="Remaining term (years)" value={stTerm} onChange={setStTerm} placeholder="Years left" />
          </div>
          {stPayment !== null ? (
            <Result>
              Monthly principal &amp; interest you take over: <strong>{money2(roundCents(stPayment))}/mo</strong> —
              the payment on the seller&apos;s existing loan, from your numbers. Taxes, insurance, and any escrow
              shortage are on top of this and are not in this figure.
            </Result>
          ) : (
            <p style={{ fontSize: 13, color: '#475569' }}>Type the balance, the existing rate, and the remaining term to see the payment.</p>
          )}
          <p style={{ fontSize: 12.5, color: '#b91c1c', margin: '10px 0 0' }}>
            The risk, in full: the due-on-sale clause gives the lender the right to call this loan due when title
            transfers without its consent. See the Subject-To checklist in the Under Contract Kit before you use this.
          </p>
        </div>
      )}

      {strategy === 'seller_financing' && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <NumField label="Purchase price ($)" value={sfPrice} onChange={setSfPrice} placeholder="Purchase price" />
            <NumField label="Cash down payment ($)" value={sfDown} onChange={setSfDown} placeholder="Down payment" />
            <NumField label="Seller-carry rate (%/yr)" value={sfRate} onChange={setSfRate} placeholder="Rate" />
            <NumField label="Amortization (years)" value={sfTerm} onChange={setSfTerm} placeholder="Amortization years" />
            <NumField label="Balloon at year (optional)" value={sfBalloon} onChange={setSfBalloon} placeholder="Balloon year" />
          </div>
          {sf !== null && sf.principal <= 0 ? (
            <p style={{ fontSize: 13, color: '#b91c1c' }}>The down payment is not below the purchase price, so there is no note to run. Lower the down payment or raise the price.</p>
          ) : sf !== null && sf.payment !== null ? (
            <Result>
              <div>The seller carries: <strong>{money2(roundCents(sf.principal))}</strong></div>
              <div>Monthly principal &amp; interest to the seller: <strong>{money2(roundCents(sf.payment))}/mo</strong></div>
              {sf.balloon !== null && (
                <div>Still owed at the balloon: <strong>{money2(roundCents(sf.balloon))}</strong> — due in full at the balloon date unless you refinance or sell first. That date is this structure&apos;s main risk.</div>
              )}
              <div style={{ fontSize: 12.5, color: '#475569' }}>Math from your numbers only. The note and mortgage are drafted by your attorney — see the Seller Financing checklist in the Under Contract Kit.</div>
            </Result>
          ) : (
            <p style={{ fontSize: 13, color: '#475569' }}>Type the price, down payment, rate, and amortization to see the note&apos;s payment.</p>
          )}
        </div>
      )}

      {strategy === 'hybrid' && (
        <div>
          <p style={{ fontSize: 13, fontWeight: 700, margin: '0 0 6px' }}>First lien — the existing loan you take subject-to</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <NumField label="Existing balance ($)" value={hyFirstBalance} onChange={setHyFirstBalance} placeholder="First lien balance" />
            <NumField label="Existing rate (%/yr)" value={hyFirstRate} onChange={setHyFirstRate} placeholder="Rate" />
            <NumField label="Remaining term (years)" value={hyFirstTerm} onChange={setHyFirstTerm} placeholder="Years left" />
          </div>
          <p style={{ fontSize: 13, fontWeight: 700, margin: '4px 0 6px' }}>Second lien — the seller carry for their equity</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <NumField label="Seller-carry amount ($)" value={hySecondAmount} onChange={setHySecondAmount} placeholder="Second lien amount" />
            <NumField label="Seller-carry rate (%/yr)" value={hySecondRate} onChange={setHySecondRate} placeholder="Rate" />
            <NumField label="Amortization (years)" value={hySecondTerm} onChange={setHySecondTerm} placeholder="Amortization years" />
            <NumField label="Second-lien balloon at year (optional)" value={hySecondBalloon} onChange={setHySecondBalloon} placeholder="Balloon year" />
            <NumField label="Cash down to the seller ($)" value={hyDown} onChange={setHyDown} placeholder="Cash down" />
          </div>
          {hy !== null && hy.combined !== null ? (
            <Result>
              <div>First lien P&amp;I: <strong>{money2(hy.first !== null ? roundCents(hy.first) : null)}/mo</strong> · Second lien P&amp;I: <strong>{money2(hy.second !== null ? roundCents(hy.second) : null)}/mo</strong></div>
              <div>Combined debt service: <strong>{money2(roundCents(hy.combined))}/mo</strong> — two payment streams, every month. That is this structure&apos;s main risk, along with the first loan&apos;s due-on-sale clause.</div>
              {hy.secondBalloon !== null && (
                <div>Second lien still owed at its balloon: <strong>{money2(roundCents(hy.secondBalloon))}</strong>.</div>
              )}
              {num(hyDown) !== null && (
                <div>Cash to the seller at closing: <strong>{money2(num(hyDown))}</strong> — the number you typed.</div>
              )}
            </Result>
          ) : (
            <p style={{ fontSize: 13, color: '#475569' }}>Type both liens&apos; numbers to see the combined payment.</p>
          )}
        </div>
      )}

      {strategy === 'wraparound' && (
        <div>
          <p style={{ fontSize: 13, fontWeight: 700, margin: '0 0 6px' }}>What you still owe underneath</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <NumField label="Underlying first balance ($)" value={wrFirstBalance} onChange={setWrFirstBalance} placeholder="First lien balance" />
            <NumField label="Underlying first rate (%/yr)" value={wrFirstRate} onChange={setWrFirstRate} placeholder="Rate" />
            <NumField label="Underlying first term (years)" value={wrFirstTerm} onChange={setWrFirstTerm} placeholder="Years" />
            <NumField label="Second lien amount, if any ($)" value={wrSecondAmount} onChange={setWrSecondAmount} placeholder="Second lien amount" />
            <NumField label="Second lien rate (%/yr)" value={wrSecondRate} onChange={setWrSecondRate} placeholder="Rate" />
            <NumField label="Second lien term (years)" value={wrSecondTerm} onChange={setWrSecondTerm} placeholder="Years" />
          </div>
          <p style={{ fontSize: 13, fontWeight: 700, margin: '4px 0 6px' }}>The wrap you sell on</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <NumField label="Wrap sale price ($)" value={wrPrice} onChange={setWrPrice} placeholder="Wrap sale price" />
            <NumField label="Wrap buyer&apos;s down payment to you ($)" value={wrDown} onChange={setWrDown} placeholder="Wrap down payment" />
            <NumField label="Wrap rate (%/yr)" value={wrRate} onChange={setWrRate} placeholder="Wrap rate" />
            <NumField label="Wrap term (years)" value={wrTerm} onChange={setWrTerm} placeholder="Wrap years" />
            <NumField label="Cash down you paid the seller ($, optional)" value={wrSellerDown} onChange={setWrSellerDown} placeholder="Your cash down" />
          </div>
          {wr !== null && wr.wrapPrincipal <= 0 ? (
            <p style={{ fontSize: 13, color: '#b91c1c' }}>The wrap down payment is not below the wrap sale price, so there is no wrap loan to run.</p>
          ) : wr !== null && wr.wrapPayment !== null && wr.spread !== null ? (
            <Result>
              <div>Wrap loan: <strong>{money2(roundCents(wr.wrapPrincipal))}</strong> · Wrap buyer pays you: <strong>{money2(roundCents(wr.wrapPayment))}/mo</strong></div>
              <div>Your underlying payments: <strong>{money2(wr.first !== null ? roundCents(wr.first) : null)}/mo</strong>{wr.second !== null ? <> + <strong>{money2(roundCents(wr.second))}/mo</strong></> : null}</div>
              <div>Monthly spread before servicing costs: <strong>{money2(roundCents(wr.spread))}/mo</strong>{wr.spread < 0 ? ' — negative on your numbers: the wrap pays you less than you owe underneath.' : ''}</div>
              {wr.upfront !== null && (
                <div>Down-payment difference: <strong>{money2(roundCents(wr.upfront))}</strong> — the wrap buyer&apos;s down payment minus the cash down you typed, before closing costs.</div>
              )}
              <div style={{ fontSize: 12.5, color: '#b91c1c' }}>
                In Florida a wrap runs through a licensed third-party loan servicer, and an owner-occupant wrap buyer
                must be underwritten by a licensed Mortgage Loan Originator under Dodd-Frank. The spread above is
                arithmetic, not income promised.
              </div>
            </Result>
          ) : (
            <p style={{ fontSize: 13, color: '#475569' }}>Type the underlying loan and the wrap&apos;s numbers to see the wrap payment and the spread.</p>
          )}
        </div>
      )}

      {strategy === 'lease_option' && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <NumField label="Agreed option purchase price ($)" value={loPrice} onChange={setLoPrice} placeholder="Option price" />
            <NumField label="Rent credit toward the price ($/mo)" value={loCredit} onChange={setLoCredit} placeholder="Monthly rent credit" />
            <NumField label="Option term (months)" value={loMonths} onChange={setLoMonths} placeholder="Months" />
            <NumField label="Option consideration paid up front ($)" value={loConsideration} onChange={setLoConsideration} placeholder="Option consideration" />
          </div>
          {lo !== null ? (
            <Result>
              <div>Rent credits over the term: <strong>{money2(roundCents(lo.totalCredits))}</strong></div>
              <div>Price still owed if you exercise at the end of the term: <strong>{money2(roundCents(lo.balanceAtExercise))}</strong></div>
              {num(loConsideration) !== null && (
                <div>Option consideration: <strong>{money2(num(loConsideration))}</strong> — the number you typed; whether it credits toward the price is whatever your agreement says, and your attorney drafts that agreement.</div>
              )}
              <div style={{ fontSize: 12.5, color: '#475569' }}>Math from your numbers only. The risk: the market can move before the option is exercised — in either direction.</div>
            </Result>
          ) : (
            <p style={{ fontSize: 13, color: '#475569' }}>Type the option price, the monthly rent credit, and the term to see the credits build up.</p>
          )}
          <p style={{ fontSize: 12.5, color: '#475569', margin: '10px 0 0' }}>
            Novation — partnering with the seller to renovate and list on the MLS to a retail buyer — has no honest
            calculator here: its outcome depends on a retail sale that has not happened yet. It is taught in the
            School module below the bootcamp, not computed.
          </p>
        </div>
      )}

      {strategy === 'hold' && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <NumField label="Monthly rent ($)" value={holdRent} onChange={setHoldRent} placeholder="Monthly rent" />
            <NumField label="Total monthly debt service ($)" value={holdDebt} onChange={setHoldDebt} placeholder="All loan payments" />
            <NumField label="Property taxes ($/yr)" value={holdTaxes} onChange={setHoldTaxes} placeholder="Taxes per year" />
            <NumField label="Insurance ($/yr)" value={holdInsurance} onChange={setHoldInsurance} placeholder="Insurance per year" />
          </div>
          {holdNet !== null ? (
            <Result>
              Net before reserves: <strong>{money2(roundCents(holdNet))}/mo</strong> — rent minus debt service minus
              taxes and insurance, from your numbers. Vacancy, maintenance, management, and reserves come out of
              this next; a positive line here is not yet cash flow, and nothing here is a return promised.
            </Result>
          ) : (
            <p style={{ fontSize: 13, color: '#475569' }}>Type the rent, the total monthly debt service, and the yearly taxes and insurance to see the hold check.</p>
          )}
        </div>
      )}

      <div style={{ borderTop: '1px solid #e2e8f0', marginTop: 20, paddingTop: 16 }}>
        <h3 style={{ fontSize: 16, margin: '0 0 4px' }}>State rules &amp; Florida closing taxes</h3>
        <p style={{ fontSize: 13, color: '#475569', margin: '0 0 10px', maxWidth: 720 }}>
          State creative-finance rules verified in this platform: <strong>{VERIFIED_CREATIVE_STATES} of {STATE_CREATIVE_RULES.length}</strong> (Florida).
          A state is added only when its figures have been checked against its actual statutes — never from a
          summary, a course, or a paste.
        </p>
        <label style={{ ...labelStyle, maxWidth: 420 }}>
          Property state
          <select value={ruleState} onChange={(e) => setRuleState(e.target.value)} style={inputStyle}>
            <option value="">Choose a state…</option>
            {STATE_CREATIVE_RULES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name} ({s.code}){s.verified ? ' — verified' : ' — not yet verified'}
              </option>
            ))}
          </select>
        </label>

        {rule && !rule.verified && (
          <p style={{ fontSize: 13.5, color: '#92400e', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '10px 12px', maxWidth: 720 }}>
            State rules not yet verified for {rule.name} — the Florida figures do not apply. Confirm taxes,
            instruments, and wholesaling rules with a local real estate attorney.
          </p>
        )}

        {rule && rule.verified && (
          <div>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 12px', marginBottom: 12, maxWidth: 720 }}>
              <p style={{ fontSize: 13.5, margin: '0 0 4px' }}>
                <strong>{rule.name}:</strong> {rule.securityInstrument} · {rule.foreclosureType} foreclosure · {rule.closingAgentType}
              </p>
              <p style={{ fontSize: 13, color: '#334155', margin: '0 0 4px' }}>
                Deed doc stamps: {rule.deedDocStamps}. {rule.miamiDadeRule} Note doc stamps: {rule.noteDocStamps}.
                Intangible tax: {rule.intangibleTax}.
              </p>
              <p style={{ fontSize: 13, color: '#334155', margin: '0 0 4px' }}>{rule.wholesalingTier}</p>
              <p style={{ fontSize: 12.5, color: '#475569', margin: 0 }}>{rule.complianceNotes}</p>
            </div>

            <p style={{ fontSize: 13, fontWeight: 700, margin: '0 0 6px' }}>Florida closing taxes — estimate from your numbers</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <NumField
                label="Total consideration ($) — the full price on the deed. Florida taxes the total, INCLUDING any subject-to loan balance, not just your cash down."
                value={taxConsideration}
                onChange={setTaxConsideration}
                placeholder="Total consideration"
              />
              <NumField
                label="New seller-carry note / mortgage amount ($) — the new note the seller carries, if any"
                value={taxNoteAmount}
                onChange={setTaxNoteAmount}
                placeholder="Seller-carry amount"
              />
            </div>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, margin: '2px 0 10px', maxWidth: 720 }}>
              <input type="checkbox" checked={miamiDade} onChange={(e) => setMiamiDade(e.target.checked)} style={{ marginTop: 2 }} />
              <span>Miami-Dade County, and the property is <strong>not</strong> a single-family residence (deed stamps become $0.60/$100 + $0.45/$100 surtax = 1.05%)</span>
            </label>
            {tax && (tax.deed !== null || tax.noteStamps !== null) ? (
              <Result>
                {tax.deed !== null && (
                  <div>Deed documentary stamps: <strong>{money2(roundCents(tax.deed))}</strong> — on the total consideration you typed, underlying subject-to balance included.</div>
                )}
                {tax.noteStamps !== null && (
                  <div>Note documentary stamps: <strong>{money2(roundCents(tax.noteStamps))}</strong> · Nonrecurring intangible tax: <strong>{money2(tax.intangible !== null ? roundCents(tax.intangible) : null)}</strong></div>
                )}
                {tax.total !== null && (
                  <div>Total of the three: <strong>{money2(roundCents(tax.total))}</strong></div>
                )}
                <div style={{ fontSize: 12.5, color: '#475569' }}>
                  Estimates for the settlement statement, computed from your typed numbers only. Your closing
                  attorney or title company computes the official figures — if their statement differs, theirs
                  governs.
                </div>
              </Result>
            ) : (
              <p style={{ fontSize: 13, color: '#475569' }}>Type the total consideration (and a seller-carry amount, if the deal has one) to see the three Florida taxes.</p>
            )}

            <p style={{ fontSize: 13, fontWeight: 700, margin: '16px 0 6px' }}>Double-close exit — two closings instead of an assignment</p>
            <p style={{ fontSize: 13, color: '#475569', margin: '0 0 8px', maxWidth: 720 }}>
              Where assignment is restricted, the route is a same-day double close: you close A→B on
              transactional funding, then B→C to your end buyer. This card subtracts exactly three things:
              your fee, the transactional funding fee <em>you</em> type (lenders&apos; fees vary — the platform
              quotes none), and the deed doc stamps <em>twice</em>, because two deeds are recorded.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <NumField label="Your assignment / wholesale fee ($)" value={dcFee} onChange={setDcFee} placeholder="Your fee" />
              <label style={labelStyle}>
                Transactional fee is charged as
                <select value={dcMode} onChange={(e) => setDcMode(e.target.value)} style={inputStyle}>
                  <option value="">Choose…</option>
                  <option value="percent">A percent of the amount funded</option>
                  <option value="flat">A flat dollar fee</option>
                </select>
              </label>
              {dcMode === 'percent' && (
                <>
                  <NumField label="Amount funded by the transactional lender ($)" value={dcFunded} onChange={setDcFunded} placeholder="Amount funded" />
                  <NumField label="Transactional fee (%)" value={dcPct} onChange={setDcPct} placeholder="Fee percent" />
                </>
              )}
              {dcMode === 'flat' && (
                <NumField label="Transactional fee ($)" value={dcFlat} onChange={setDcFlat} placeholder="Fee in dollars" />
              )}
            </div>
            {tax && tax.deed === null ? (
              <p style={{ fontSize: 13, color: '#475569' }}>Type the total consideration in the tax panel above first — this card subtracts the deed doc stamps twice, so it needs that figure.</p>
            ) : dc !== null ? (
              <Result>
                <div>Your fee: <strong>{money2(roundCents(dc.fee))}</strong> − transactional funding fee you typed: <strong>{money2(roundCents(dc.tfFee))}</strong> − deed doc stamps charged twice: <strong>{money2(roundCents(dc.twoDeedTaxes))}</strong></div>
                <div>Net before any other closing costs: <strong>{money2(roundCents(dc.net))}</strong>{dc.net < 0 ? ' — negative on your numbers: this double close costs more than the fee it earns.' : ''}</div>
                <div style={{ fontSize: 12.5, color: '#475569' }}>Title, escrow, recording, and the transactional lender&apos;s other charges come out of this next — get the lender&apos;s full fee in writing before you rely on it (see the Partner Vetting Checklist in the Under Contract Kit).</div>
              </Result>
            ) : (
              <p style={{ fontSize: 13, color: '#475569' }}>Type your fee and the transactional lender&apos;s fee — as a percent of the funded amount or a flat dollar figure — to see the double-close net.</p>
            )}
          </div>
        )}
      </div>

      <div style={{ border: '1px dashed #94a3b8', borderRadius: 8, padding: '12px 14px', marginTop: 16, background: '#f8fafc' }}>
        <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.4, margin: '0 0 6px', color: '#475569' }}>
          WORKED EXAMPLE — EXAMPLE NUMBERS, NOT YOUR DEAL
        </p>
        <p style={{ fontSize: 13.5, margin: '0 0 6px' }}>
          A $250,000 property. The seller owes $200,000 at 3.5% and wants $50,000 for their equity. The hybrid
          structure: $10,000 cash down, take the $200,000 loan subject-to, and the seller carries the other $40,000
          at 5%, amortized over 30 years.
        </p>
        <p style={{ fontSize: 13.5, margin: '0 0 6px' }}>
          First lien: $200,000 at 3.5% = <strong>{money2(ex.firstLien.payment)}/mo</strong> · Second lien: $40,000
          at 5% = <strong>{money2(ex.secondLien.payment)}/mo</strong> · Combined debt service:{' '}
          <strong>{money2(ex.combinedPayment)}/mo</strong>, plus the $10,000 down.
        </p>
        <p style={{ fontSize: 13.5, margin: 0 }}>
          The wrap exit on the same house: resell with a $250,000 wrap at 7.5% ={' '}
          <strong>{money2(ex.wrap.payment)}/mo</strong> coming in, against {money2(ex.combinedPayment)}/mo going
          out underneath — a spread of <strong>{money2(ex.wrapSpread)}/mo</strong> before servicing costs. Type
          these same numbers into the Hybrid and Wraparound structures above and the calculator reproduces them —
          that is all this card is for. It loads nothing into the calculator and saves nothing.
        </p>
      </div>

      <h3 style={{ fontSize: 16, margin: '18px 0 8px' }}>The five structures, in plain words</h3>
      <div style={{ display: 'grid', gap: 10 }}>
        {CREATIVE_STRATEGIES.map((s) => (
          <div key={s.id} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 12px' }}>
            <p style={{ fontSize: 14, fontWeight: 700, margin: '0 0 4px' }}>{s.name}</p>
            <p style={{ fontSize: 13, color: '#334155', margin: '0 0 4px' }}>{s.howItWorks}</p>
            <p style={{ fontSize: 13, color: '#475569', margin: '0 0 4px' }}>
              <strong>Best fit:</strong> {s.bestSeller}
            </p>
            <p style={{ fontSize: 13, color: '#b91c1c', margin: 0 }}>
              <strong>Primary risk:</strong> {s.primaryRisk}
            </p>
          </div>
        ))}
      </div>
      <p style={{ fontSize: 12.5, color: '#475569', margin: '12px 0 0' }}>
        Full lessons — strategies by property type, the Florida guardrails, and the three exits — are in the
        Creative Finance module in <a href="/school" style={{ color: '#1d4ed8', fontWeight: 700 }}>School</a>. The
        Subject-To and Seller Financing checklists print from the Under Contract Kit on any offer above.
      </p>

      <h3 style={{ fontSize: 16, margin: '20px 0 4px' }}>Florida creative closing workflow — the five steps, in order</h3>
      <p style={{ fontSize: 12.5, color: '#92400e', margin: '0 0 10px', maxWidth: 720 }}>{WORKFLOW_TYPICAL_NOTE}</p>
      <div style={{ display: 'grid', gap: 10 }}>
        {FLORIDA_CLOSING_WORKFLOW.map((s) => (
          <div key={s.step} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 12px' }}>
            <p style={{ fontSize: 14, fontWeight: 700, margin: '0 0 4px' }}>
              Step {s.step} — {s.title}{' '}
              <span style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>({s.typicalDays}, typical)</span>
            </p>
            <ul style={{ margin: '0 0 4px', paddingLeft: 18 }}>
              {s.points.map((pt, i) => (
                <li key={i} style={{ fontSize: 13, color: '#334155', marginBottom: 3 }}>{pt}</li>
              ))}
            </ul>
            {s.platformPointer && (
              <p style={{ fontSize: 12.5, color: '#475569', margin: 0 }}>
                In this platform: {s.platformPointer.text}{' '}
                <a href={s.platformPointer.href} style={{ color: '#1d4ed8', fontWeight: 700 }}>Open it</a>
              </p>
            )}
          </div>
        ))}
      </div>
      <p style={{ fontSize: 12.5, color: '#475569', margin: '12px 0 0' }}>
        The clause templates, the Authorization to Release Information, the Due-on-Sale Acknowledgment, the
        seller intake sheet, and the partner vetting checklist all print from the Under Contract Kit on any
        offer — blanks only, for your attorney to adapt and approve.
      </p>
    </section>
  );
}
