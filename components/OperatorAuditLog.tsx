'use client';

import { useEffect, useState } from 'react';
import {
  loadOperatorAuditLog,
  OPERATOR_ACTION_LABELS,
  type OperatorAuditEntry,
} from '../lib/operator-audit';

// Slice 166 — the Audit Log section inside Operator Stats.
// Operator only in practice AND in enforcement: OperatorStats
// renders only for the operator account (app/page.tsx gates the
// opstats view on the operator email, and OperatorStats itself
// returns "Operator only." for anyone else), and RLS on
// public.operator_audit_log returns rows only when
// public.is_operator() is true.
//
// States are kept distinct on purpose: a load error (for
// example the Slice 166 migration not applied yet) shows the
// error state; a loaded-but-empty log shows the honest empty
// state — the log starts now, and actions taken before this
// slice are not in it. Nothing here is seeded or backfilled.

function detailText(detail: Record<string, unknown> | null): string {
  if (!detail) return '';
  const parts = Object.entries(detail)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${String(v)}`);
  return parts.join(' · ');
}

export default function OperatorAuditLog() {
  const [rows, setRows] = useState<OperatorAuditEntry[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    loadOperatorAuditLog(100)
      .then((r) => { if (live) setRows(r); })
      .catch((e) => {
        if (live) setError(e instanceof Error ? e.message : 'Could not load the audit log.');
      });
    return () => { live = false; };
  }, []);

  return (
    <div>
      <p style={{ fontSize: 13, color: '#94a3b8' }}>
        Every operator action taken from here on — approvals, verification decisions, status
        moves, plan changes — is recorded here, newest first. Only the operator can read this log.
      </p>
      {error ? (
        <p style={{ fontSize: 13, color: '#fca5a5' }}>
          The audit log could not load ({error}). If the Slice 166 migration
          (20261216140000_slice166_operator_audit_log.sql) has not been applied yet, that is why —
          operator actions still work; they are just not recorded until the table exists.
        </p>
      ) : rows === null ? (
        <p style={{ fontSize: 13, color: '#cbd5e1' }}>Loading the audit log…</p>
      ) : rows.length === 0 ? (
        <p style={{ fontSize: 13 }}>
          No operator actions are in the log yet — the log starts now. Actions taken before this
          log existed were not recorded and are not backfilled.
        </p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: 13 }}>
          {rows.map((r) => {
            const detail = detailText(r.detail);
            return (
              <li key={r.id} style={{ marginBottom: 8, background: '#0f172a', padding: '10px 12px', borderRadius: 10, color: '#e2e8f0' }}>
                <strong>{OPERATOR_ACTION_LABELS[r.action] || r.action}</strong>
                {r.target_type ? ` · ${r.target_type.replace(/_/g, ' ')}` : ''}
                {r.created_at ? ` · ${new Date(r.created_at).toLocaleString()}` : ''}
                {detail ? <><br />{detail}</> : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
