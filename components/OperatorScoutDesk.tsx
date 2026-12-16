'use client';

// Slice 169 — Operator Scout Desk (operator only, inside
// Operator Stats). Closes the scout money loop (audit SCO-1 +
// OPR-4): before this desk the operator saw scout leads only as
// status counts, and a lead claimed by a non-operator wholesaler
// could never reach 'closed_paid_1000' — the closing control
// rendered only for the operator, on a list that shows only the
// signed-in user's own claims. This desk lists EVERY scout lead
// (the "operator reads all scout leads" RLS policy already
// allows the read) with the program's full status control set,
// so any claimed lead can be carried to closing here. Writes go
// through the existing lib/scouts.ts functions — nothing is
// forked — and because the operator is the actor, every status
// move and W-9 tick is written to the Slice 166 audit log.
// The desk confirms and records status only: the $1,000 itself
// is paid at the closing table, outside the platform, and the
// payment record lives on the Payouts & W-9 desk below.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
  setScoutLeadStatus,
  setScoutLeadW9,
  SCOUT_STATUS_LABELS,
  SCOUT_STATUSES,
  type ScoutLead,
  type ScoutLeadStatus,
} from '../lib/scouts';
import {
  loadAllScoutLeadsForPayouts,
  loadPayoutRecords,
  totalForLead,
  type PayoutRecord,
} from '../lib/payouts';

const money = (n: number) =>
  `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

interface ProfileLite {
  id: string;
  email?: string | null;
  full_name?: string | null;
  company?: string | null;
}

// The program's status control set — the same progression
// MyClaimedLeads offers the claiming wholesaler, minus the old
// operator-only gate on the closing step (this desk IS the
// operator's surface). 'submitted' leads can only be passed
// here: claiming belongs to a wholesaler's own office.
function nextOptions(l: ScoutLead): { value: ScoutLeadStatus; label: string }[] {
  const opts: { value: ScoutLeadStatus; label: string }[] = [];
  if (l.status === 'claimed_reviewing') opts.push({ value: 'under_contract', label: 'Mark Under Contract' });
  if (l.status === 'under_contract') opts.push({ value: 'in_escrow', label: 'Mark In Escrow' });
  if (l.status === 'in_escrow') opts.push({ value: 'closed_paid_1000', label: 'Mark Closed — $1,000 Paid' });
  if (l.status !== 'passed' && l.status !== 'closed_paid_1000') opts.push({ value: 'passed', label: 'Pass on this lead' });
  return opts;
}

export default function OperatorScoutDesk() {
  const [leads, setLeads] = useState<ScoutLead[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [profiles, setProfiles] = useState<Map<string, ProfileLite>>(new Map());
  const [operatorUserId, setOperatorUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [l, p] = await Promise.all([loadAllScoutLeadsForPayouts(), loadPayoutRecords()]);
      setLeads(l);
      setPayouts(p);
      // Names for the scout + claiming wholesaler columns. A
      // profiles read that comes back empty (or refused) simply
      // leaves the desk showing account ids — never a fake name.
      const ids = [
        ...new Set(
          l.flatMap((x) => [x.scout_id, x.claimed_by_wholesaler_id]).filter(Boolean) as string[]
        ),
      ];
      if (supabase && ids.length > 0) {
        const { data } = await supabase
          .from('profiles')
          .select('id, email, full_name, company')
          .in('id', ids);
        const m = new Map<string, ProfileLite>();
        for (const row of (data || []) as ProfileLite[]) m.set(row.id, row);
        setProfiles(m);
      }
    } catch (e) {
      setLoadError(
        (e instanceof Error ? e.message : 'Could not load scout leads.') +
          ' If the scout_leads table does not exist yet, run migration 20261115110000_winwin_ecosystem.sql first.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!supabase) return;
      const { data } = await supabase.auth.getUser();
      if (live) setOperatorUserId(data?.user?.id ?? null);
    })();
    return () => {
      live = false;
    };
  }, []);

  const nameFor = useCallback(
    (id?: string | null): string => {
      if (!id) return '';
      const p = profiles.get(id);
      return p?.full_name || p?.company || p?.email || `Account ${id.slice(0, 8)}…`;
    },
    [profiles]
  );

  const shown = useMemo(
    () => (statusFilter === 'all' ? leads : leads.filter((l) => l.status === statusFilter)),
    [leads, statusFilter]
  );

  const advance = async (lead: ScoutLead, status: ScoutLeadStatus) => {
    if (!lead.id) return;
    setErr('');
    setMsg('');
    // Slice 130 — W-9 gate, friendly path: the database CHECK
    // refuses 'closed_paid_1000' while the W-9 flag is false, so
    // say it here first in plain words. The CHECK is still the
    // real guard; if it refuses anyway, its error is shown as-is.
    if (status === 'closed_paid_1000' && !lead.w9_received) {
      setErr(
        `W-9 blocker on ${lead.property_address}: the scout's W-9 is not on file, and the database refuses the Closed — $1,000 Paid mark until it is. Tick "W-9 received" on the lead first.`
      );
      return;
    }
    setBusyId(lead.id);
    try {
      await setScoutLeadStatus(lead.id, status, operatorUserId);
      setMsg(`Status saved: ${lead.property_address} is now "${SCOUT_STATUS_LABELS[status]}". The move was written to the audit log.`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'The status did not save.');
    } finally {
      setBusyId(null);
    }
  };

  const toggleW9 = async (lead: ScoutLead, received: boolean) => {
    if (!lead.id) return;
    setErr('');
    setMsg('');
    setBusyId(lead.id);
    try {
      await setScoutLeadW9(lead.id, received, operatorUserId);
      setMsg(
        received
          ? `W-9 marked received for ${lead.property_address}. The tick was written to the audit log.`
          : `W-9 mark cleared for ${lead.property_address}. The change was written to the audit log.`
      );
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'The W-9 flag did not save.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <p style={{ fontSize: 13, color: '#cbd5e1' }}>Loading scout leads…</p>;
  if (loadError) return <p style={{ fontSize: 13, color: '#fca5a5' }}>{loadError}</p>;

  return (
    <div>
      <p style={{ fontSize: 13, color: '#94a3b8', margin: '0 0 10px' }}>
        Every scout lead on the platform — submitted, claimed, in escrow, and closed — with the status controls to carry
        any of them to closing. Before this desk, a lead claimed by another wholesaler could never be marked Closed —
        $1,000 Paid: the closing control existed only on the operator&apos;s own claimed list. Status moves and W-9 ticks
        made here are written to the audit log. This desk confirms status only — the $1,000 is paid at the closing
        table, outside the platform, and the payment itself is recorded on the Payouts &amp; W-9 desk.
      </p>
      <label style={{ display: 'block', fontSize: 13, marginBottom: 10 }}>
        Show{' '}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{ padding: 6, borderRadius: 6, fontSize: 13 }}
        >
          <option value="all">All statuses ({leads.length})</option>
          {SCOUT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {SCOUT_STATUS_LABELS[s]} ({leads.filter((l) => l.status === s).length})
            </option>
          ))}
        </select>
      </label>
      {msg && <p style={{ fontSize: 13, color: '#6ee7b7' }}>{msg}</p>}
      {err && <p style={{ fontSize: 13, color: '#fca5a5' }}>{err}</p>}
      {shown.length === 0 ? (
        <p style={{ fontSize: 13 }}>
          {leads.length === 0
            ? 'No scout leads yet. When a scout submits a property, it appears here.'
            : 'No scout leads with that status right now.'}
        </p>
      ) : (
        shown.map((l) => {
          const paidToDate = l.id ? totalForLead(payouts, l.id) : 0;
          return (
            <div
              key={l.id}
              style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 12, marginBottom: 10, background: '#fff', color: '#0f172a' }}
            >
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                {l.property_address}
                {l.city ? `, ${l.city}` : ''}
                {l.state ? `, ${l.state}` : ''}
                {l.zip_code ? ` ${l.zip_code}` : ''}
              </div>
              <p style={{ fontSize: 12, color: '#475569', margin: '4px 0' }}>
                Status: <strong>{SCOUT_STATUS_LABELS[l.status] || l.status}</strong>
                {' · '}Scout: {nameFor(l.scout_id) || '—'}
                {' · '}
                {l.claimed_by_wholesaler_id
                  ? `Claimed by: ${nameFor(l.claimed_by_wholesaler_id)}`
                  : 'Unclaimed'}
                {l.created_at ? ` · Submitted ${new Date(l.created_at).toLocaleDateString()}` : ''}
              </p>
              <p style={{ fontSize: 12, color: '#475569', margin: '4px 0' }}>
                {l.w9_received
                  ? `W-9 on file${l.w9_received_at ? ` (marked ${new Date(l.w9_received_at).toLocaleDateString()})` : ''}`
                  : 'W-9 not on file'}
                {' · '}
                {paidToDate > 0
                  ? `${money(paidToDate)} recorded paid to date`
                  : 'No payment recorded yet'}
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {nextOptions(l).map((o) => (
                  <button
                    key={o.value}
                    onClick={() => advance(l, o.value)}
                    disabled={busyId === l.id}
                    style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: busyId === l.id ? 'wait' : 'pointer', fontSize: 13 }}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              {l.status === 'in_escrow' && !l.w9_received && (
                <p style={{ fontSize: 12, color: '#b45309', margin: '6px 0 0' }}>
                  W-9 needed before payout — mark W-9 received first; the database refuses the closing mark without it.
                </p>
              )}
              {/* Slice 130 — W-9 gate. The checkbox asserts the
                  scout's paper IRS Form W-9 is on file; it is a
                  checkbox state, never a verified document. */}
              <label style={{ display: 'block', fontSize: 13, marginTop: 10 }}>
                <input
                  type="checkbox"
                  checked={l.w9_received === true}
                  disabled={busyId === l.id}
                  onChange={(e) => toggleW9(l, e.target.checked)}
                />{' '}
                W-9 received — the scout&apos;s IRS Form W-9 is on file
              </label>
            </div>
          );
        })
      )}
    </div>
  );
}
