'use client';

// Slice 170 (LEN-4) — the operator's lender-verification queue,
// mounted inside Operator Stats.
//
// Until this slice the ONLY surface listing lender boxes for
// verification was the operator section inside LenderDashboard,
// which PortalHome mounts only for role === 'lender' — so the
// operator could reach their own verification queue only by
// switching their profile role to "lender", and nothing anywhere
// said that. This section puts the same queue where the operator
// already works, next to the title-company, proof-of-funds, scout,
// and payout queues.
//
// Nothing here is forked: the list loads through the existing
// loadAllLenderBoxesForOperator and the buttons call the existing
// setLenderVerified, both from lib/funding.ts — the exact functions
// LenderDashboard's operator section uses. setLenderVerified
// already writes the Slice 166 operator audit log after a
// successful change (actions lender_verified / lender_unverified),
// so an action taken from this desk is logged exactly like one
// taken from the lender desk. The client-side operator-email check
// inside those functions is a UI guard; the RLS policy "operator
// verifies lender boxes" is what actually allows the update, and
// the database CHECK still refuses verification for a box whose
// partner agreement was never accepted — the same rule the button
// disable below mirrors.

import { useEffect, useState } from 'react';
import {
  loadAllLenderBoxesForOperator,
  setLenderVerified,
  type LenderBoxWithEmail,
} from '../lib/funding';

export default function LenderVerification({ operatorEmail }: { operatorEmail: string | null }) {
  const [boxes, setBoxes] = useState<LenderBoxWithEmail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await loadAllLenderBoxesForOperator(operatorEmail);
      setBoxes(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load lender boxes for verification.');
      setBoxes([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [operatorEmail]);

  const pendingCount = boxes.filter((b) => !b.is_verified_partner).length;

  const toggleVerified = async (b: LenderBoxWithEmail) => {
    if (!b.id) return;
    setBusyId(b.id);
    setMsg('');
    try {
      await setLenderVerified(b.id, !b.is_verified_partner, operatorEmail);
      setMsg(
        b.is_verified_partner
          ? 'Partner verification removed.'
          : 'Lender verified — matched ISO packets can now reach this lender.'
      );
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Verification update failed.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <p style={{ fontSize: 13, color: '#cbd5e1' }}>Loading lender boxes…</p>;
  if (error) return <p style={{ fontSize: 13, color: '#fca5a5' }}>{error}</p>;

  return (
    <div>
      <p style={{ fontSize: 13, color: '#94a3b8', marginTop: 0 }}>
        {boxes.length === 0
          ? 'No lender boxes registered yet.'
          : pendingCount > 0
            ? `${pendingCount} lender box(es) waiting for verification. A verified lender whose box covers a request's state and program can open ISO-network funding packets. Verification is refused by the database until the lender has accepted the partner agreement.`
            : 'Every registered lender box is verified. A verified lender whose box covers a request\u2019s state and program can open ISO-network funding packets.'}
      </p>
      {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
      {boxes.length > 0 && (
        <ul style={{ fontSize: 13 }}>
          {boxes.map((b) => (
            <li key={b.id} style={{ marginBottom: 8 }}>
              <strong>{b.company_name || '(no company name)'}</strong> · {b.lender_email || b.lender_id} ·
              agreement {b.partner_agreement_accepted ? 'accepted' : 'NOT accepted'} ·
              programs {(b.lending_types || []).join(', ') || 'none'} · states {(b.states_covered || []).join(', ') || 'none'}
              {' '}
              <button
                disabled={busyId === b.id || (!b.partner_agreement_accepted && !b.is_verified_partner)}
                onClick={() => toggleVerified(b)}
              >
                {b.is_verified_partner ? 'Remove verification' : 'Verify partner'}
              </button>
              {!b.partner_agreement_accepted && !b.is_verified_partner && (
                <span style={{ color: '#94a3b8' }}> — cannot verify until the agreement is accepted.</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
