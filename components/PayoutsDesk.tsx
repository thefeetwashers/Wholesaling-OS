'use client';

// Slice 167 — Payouts & W-9 desk (operator only, inside
// Operator Stats). Records of payments the founder made herself
// outside the platform, plus the W-9 on-file state from the
// Slice 130 checkbox on each scout lead. The platform never
// holds, moves, or disburses money; there is no bank, card, or
// account field anywhere on this desk. Amounts start empty and
// are never prefilled — the $1,000 scout figure lives only in
// the scout program's own copy, never in this form.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { ScoutLead } from '../lib/scouts';
import {
  loadAllScoutLeadsForPayouts,
  loadPayoutRecords,
  recordPayout,
  voidPayout,
  scoutReadiness,
  totalsByPayee,
  payoutsInYear,
  PAYOUT_METHODS,
  PAYOUT_METHOD_LABELS,
  PAYOUT_YEAR_END_LABEL,
  W9_MISSING_WARNING,
  type PayoutMethod,
  type PayoutRecord,
} from '../lib/payouts';
import { downloadCsv } from '../lib/data-export';

const money = (n: number) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

export default function PayoutsDesk() {
  const [leads, setLeads] = useState<ScoutLead[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [year, setYear] = useState<number>(new Date().getFullYear());

  // Record-a-payment form. The amount starts EMPTY and is never
  // prefilled; the date starts empty too.
  const [leadId, setLeadId] = useState('');
  const [payeeLabel, setPayeeLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState('');
  const [method, setMethod] = useState<PayoutMethod>('check');
  const [referenceNote, setReferenceNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [voidReasonFor, setVoidReasonFor] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [l, p] = await Promise.all([loadAllScoutLeadsForPayouts(), loadPayoutRecords()]);
      setLeads(l);
      setPayouts(p);
    } catch (e) {
      setLoadError(
        (e instanceof Error ? e.message : 'Could not load payout records.') +
          ' If the payout_records table does not exist yet, run migration 20261216150000_slice167_payout_records.sql first.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selectedLead = useMemo(() => leads.find((l) => l.id === leadId) || null, [leads, leadId]);
  const yearTotals = useMemo(() => totalsByPayee(payouts, year), [payouts, year]);
  const yearRows = useMemo(() => payoutsInYear(payouts, year), [payouts, year]);
  const yearGrandTotal = yearTotals.reduce((s, t) => s + t.total, 0);
  const w9ByLead = useMemo(() => {
    const m = new Map<string, boolean>();
    for (const l of leads) if (l.id) m.set(l.id, l.w9_received === true);
    return m;
  }, [leads]);
  const w9ForPayee = (t: { payeeUserId: string | null; payeeLabel: string }): boolean | null => {
    const mine = leads.filter((l) => (t.payeeUserId ? l.scout_id === t.payeeUserId : false));
    if (mine.length === 0) return null;
    return mine.some((l) => l.w9_received === true);
  };

  async function save() {
    setErr('');
    setMsg('');
    if (!selectedLead) {
      setErr('Pick the scout lead this payment belongs to.');
      return;
    }
    setSaving(true);
    try {
      const { data } = await supabase!.auth.getUser();
      const operatorUserId = data?.user?.id;
      if (!operatorUserId) throw new Error('Sign in as the operator to record a payment.');
      await recordPayout({
        operatorUserId,
        lead: selectedLead,
        payeeLabel,
        amount: Number(amount),
        paidOn,
        method,
        referenceNote,
      });
      setMsg('Payment recorded. This is a record of a payment you made outside the platform — no money moved here.');
      setAmount('');
      setPaidOn('');
      setReferenceNote('');
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'The payment record did not save.');
    } finally {
      setSaving(false);
    }
  }

  async function doVoid(p: PayoutRecord) {
    if (!p.id) return;
    setErr('');
    try {
      await voidPayout(p.id, voidReason);
      setVoidReasonFor(null);
      setVoidReason('');
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'The void did not save.');
    }
  }

  function exportCsv() {
    const rows = yearTotals.map((t) => {
      const w9 = w9ForPayee(t);
      return [t.payeeLabel, w9 == null ? 'not on file' : w9 ? 'yes' : 'no', t.payments, t.total.toFixed(2)];
    });
    downloadCsv(`payouts-${year}`, ['Payee', 'W-9 on file', 'Payments in year', 'Total paid in year'], [
      [PAYOUT_YEAR_END_LABEL],
      ...rows,
      ['TOTAL', '', yearRows.length, yearGrandTotal.toFixed(2)],
    ]);
  }

  if (loading) return <p style={{ fontSize: 13, color: '#cbd5e1' }}>Loading payouts &amp; W-9…</p>;
  if (loadError) return <p style={{ fontSize: 13, color: '#fca5a5' }}>{loadError}</p>;

  const inputStyle = { padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, width: '100%' } as const;

  return (
    <div style={{ fontSize: 13 }}>
      <p style={{ color: '#94a3b8', marginTop: 0 }}>
        Record only — not tax advice. This desk records payments <strong>you</strong> made yourself, outside this platform. The
        platform never holds, moves, or disburses money, and no bank or card numbers are stored here. W-9 state is the
        Slice 130 checkbox on each scout lead — it means the paper W-9 was marked on file, not that a document was verified here.
        No SSN or EIN is ever collected or shown on this desk.
      </p>

      <h5 style={{ margin: '14px 0 6px', fontSize: 14 }}>Scout payee readiness</h5>
      {leads.length === 0 ? (
        <p>No scout leads yet — readiness appears with the first real scout lead.</p>
      ) : (
        <ul style={{ paddingLeft: 18, margin: 0 }}>
          {leads.map((l) => {
            const r = scoutReadiness(l, payouts);
            return (
              <li key={l.id} style={{ marginBottom: 6 }}>
                <strong>{l.property_address}</strong>
                {l.city ? `, ${l.city}` : ''} — {r.line}
                {l.w9_received && l.w9_received_at ? ` (W-9 marked ${new Date(l.w9_received_at).toLocaleDateString()})` : ''}
              </li>
            );
          })}
        </ul>
      )}

      <h5 style={{ margin: '18px 0 6px', fontSize: 14 }}>Record a payment you made</h5>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8, maxWidth: 760 }}>
        <label>
          Scout lead
          <select value={leadId} onChange={(e) => setLeadId(e.target.value)} style={inputStyle}>
            <option value="">Pick the lead…</option>
            {leads.map((l) => (
              <option key={l.id} value={l.id}>
                {l.property_address}
                {l.city ? `, ${l.city}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          Payee name (as on their W-9)
          <input value={payeeLabel} onChange={(e) => setPayeeLabel(e.target.value)} style={inputStyle} placeholder="Type the name you paid" />
        </label>
        <label>
          Amount paid ($)
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" style={inputStyle} placeholder="Type the amount" />
        </label>
        <label>
          Date paid
          <input type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} style={inputStyle} />
        </label>
        <label>
          How you paid (label only — no account numbers)
          <select value={method} onChange={(e) => setMethod(e.target.value as PayoutMethod)} style={inputStyle}>
            {PAYOUT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Reference / note (check number, closing, anything)
          <input value={referenceNote} onChange={(e) => setReferenceNote(e.target.value)} style={inputStyle} placeholder="Optional" />
        </label>
      </div>
      {selectedLead && selectedLead.w9_received !== true && (
        <p style={{ color: '#fcd34d', maxWidth: 760 }}>{W9_MISSING_WARNING}</p>
      )}
      {err && <p style={{ color: '#fca5a5' }}>{err}</p>}
      {msg && <p style={{ color: '#86efac' }}>{msg}</p>}
      <button disabled={saving} onClick={save} style={{ padding: '8px 14px', borderRadius: 8, fontWeight: 700, cursor: 'pointer', marginTop: 8 }}>
        {saving ? 'Saving…' : 'Save payment record'}
      </button>

      <h5 style={{ margin: '22px 0 6px', fontSize: 14 }}>Year-end paper — {year}</h5>
      <p style={{ maxWidth: 760 }}>{PAYOUT_YEAR_END_LABEL}</p>
      <label>
        Year{' '}
        <input
          type="number"
          value={year}
          onChange={(e) => setYear(Number(e.target.value) || new Date().getFullYear())}
          style={{ width: 90, padding: '6px 8px', borderRadius: 8, border: '1px solid #cbd5e1' }}
        />
      </label>{' '}
      <button onClick={exportCsv} style={{ padding: '6px 12px', borderRadius: 8, cursor: 'pointer' }}>
        Download CSV
      </button>{' '}
      <button onClick={() => window.print()} style={{ padding: '6px 12px', borderRadius: 8, cursor: 'pointer' }}>
        Print
      </button>
      {yearTotals.length === 0 ? (
        <p>No recorded payments in {year} yet — voided records never count toward these totals.</p>
      ) : (
        <table style={{ borderCollapse: 'collapse', marginTop: 8 }}>
          <thead>
            <tr>
              {['Payee', 'W-9 on file', 'Payments', 'Total paid'].map((h) => (
                <th key={h} style={{ textAlign: 'left', padding: '4px 12px 4px 0', borderBottom: '1px solid #475569' }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {yearTotals.map((t) => {
              const w9 = w9ForPayee(t);
              return (
                <tr key={t.payeeKey}>
                  <td style={{ padding: '4px 12px 4px 0' }}>{t.payeeLabel}</td>
                  <td style={{ padding: '4px 12px 4px 0' }}>{w9 ? 'W-9 on file' : 'W-9 not on file — do not pay yet'}</td>
                  <td style={{ padding: '4px 12px 4px 0' }}>{t.payments}</td>
                  <td style={{ padding: '4px 12px 4px 0' }}>{money(t.total)}</td>
                </tr>
              );
            })}
            <tr>
              <td style={{ padding: '4px 12px 4px 0', fontWeight: 700 }}>Total</td>
              <td />
              <td style={{ padding: '4px 12px 4px 0', fontWeight: 700 }}>{yearRows.length}</td>
              <td style={{ padding: '4px 12px 4px 0', fontWeight: 700 }}>{money(yearGrandTotal)}</td>
            </tr>
          </tbody>
        </table>
      )}

      <h5 style={{ margin: '22px 0 6px', fontSize: 14 }}>All payment records</h5>
      {payouts.length === 0 ? (
        <p>No payment records yet. Record the first one above after you pay someone outside the platform.</p>
      ) : (
        <ul style={{ paddingLeft: 18, margin: 0 }}>
          {payouts.map((p) => (
            <li key={p.id} style={{ marginBottom: 8 }}>
              <strong>{p.payee_label}</strong> — {money(p.amount)} · {p.paid_on} · {PAYOUT_METHOD_LABELS[p.method]}
              {p.reference_note ? ` · ${p.reference_note}` : ''}
              {p.status === 'voided' ? ` · VOIDED${p.void_reason ? ` — ${p.void_reason}` : ''}` : ' · recorded'}
              {p.scout_lead_id && w9ByLead.get(p.scout_lead_id) === false ? ' · W-9 not on file' : ''}
              {p.status === 'recorded' &&
                (voidReasonFor === p.id ? (
                  <span>
                    {' '}
                    <input
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      placeholder="Reason for voiding"
                      style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                    />{' '}
                    <button onClick={() => doVoid(p)}>Confirm void</button>{' '}
                    <button
                      onClick={() => {
                        setVoidReasonFor(null);
                        setVoidReason('');
                      }}
                    >
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button onClick={() => setVoidReasonFor(p.id || null)} style={{ marginLeft: 8 }}>
                    Void this record
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
