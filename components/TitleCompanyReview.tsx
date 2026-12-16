'use client';

// Slice 157 — Title company submissions, operator review.
//
// Rendered in the existing operator view (opstats) next to the
// Slice 135 pocket-listing table. A title company submits itself
// on the public /title-companies form; the row lands in
// public.title_companies as listing_status = 'pending_review',
// invisible to everyone else — the directory policy ("seed title
// companies readable") only returns approved rows, so nothing
// pending ever renders in the Titles directory or the escrow
// title picker. The operator approves a submission here (the row
// flips to 'approved' and joins the directory exactly like the
// legacy seed rows) or rejects it.
//
// Slice 171 — rejection is a STATUS, never a delete: the row
// flips to 'rejected' (migration 20261216180000 widened the
// CHECK), the record is kept, and the company can learn the
// outcome through the /title-companies status lookup with its
// submission ID. The same action is the approved list's remove
// control — it unlists the company the same way. A rejected row
// can be approved again from the Not approved list below.
// Nothing in this queue deletes a row.
//
// RLS is the real gate (operator-only SELECT / UPDATE / DELETE
// via public.is_operator(), migration 20261215224500). This
// component also checks is_operator() on load and renders an
// operator-only note for anyone else, so a non-operator never
// sees a row — the same shape as RealtorPocketListings. A
// missing listing_status column (migration not applied yet)
// shows its own plain note instead of breaking the panel.
//
// No auto-anything: approving only flips the row's status in the
// directory. Nothing is emailed, texted, or published anywhere
// else by this component.

import { useEffect, useState } from 'react';
import { supabase, supabaseConfigured } from '../lib/supabase';
import {
  loadTitleCompaniesByStatus,
  approveTitleCompany,
  rejectTitleCompany,
  type TitleCompanyAdminRow,
} from '../lib/title-companies';

function isMissingSetup(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /does not exist|relation .* does not exist|PGRST205|column .* does not exist|PGRST204/i.test(msg);
}

export default function TitleCompanyReview({ operatorEmail }: { userId: string; operatorEmail: string | null }) {
  const [pending, setPending] = useState<TitleCompanyAdminRow[]>([]);
  const [approved, setApproved] = useState<TitleCompanyAdminRow[]>([]);
  const [rejected, setRejected] = useState<TitleCompanyAdminRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [isOperator, setIsOperator] = useState(false);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRejectId, setConfirmRejectId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setMissing(false);
    setError('');
    try {
      if (!supabaseConfigured || !supabase) {
        setError('Supabase is not configured on this deployment — title submissions cannot load.');
        setPending([]);
        setApproved([]);
        setRejected([]);
        return;
      }
      const { data: op, error: opErr } = await supabase.rpc('is_operator');
      if (opErr || !op) {
        setIsOperator(false);
        setPending([]);
        setApproved([]);
        setRejected([]);
        return;
      }
      setIsOperator(true);
      const [p, a, rj] = await Promise.all([
        loadTitleCompaniesByStatus('pending_review'),
        loadTitleCompaniesByStatus('approved'),
        loadTitleCompaniesByStatus('rejected'),
      ]);
      setPending(p);
      setApproved(a);
      setRejected(rj);
    } catch (e) {
      if (isMissingSetup(e)) {
        setMissing(true);
      } else {
        setError(e instanceof Error ? e.message : 'Could not load title submissions.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!operatorEmail) {
      setLoading(false);
      setIsOperator(false);
      return;
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [operatorEmail]);

  const approve = async (row: TitleCompanyAdminRow) => {
    setError('');
    setMsg('');
    setBusyId(row.id);
    try {
      await approveTitleCompany(row.id);
      setMsg(`${row.name} approved — it now appears in the title directory.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The submission could not be approved.');
    } finally {
      setBusyId(null);
    }
  };

  // Slice 171 — reject / unlist: flips the row to 'rejected'.
  // Used for a pending submission (reject) and for an approved
  // directory row (remove from directory). Never a delete — the
  // record is kept and the company can see Not approved through
  // its submission-ID status lookup.
  const reject = async (row: TitleCompanyAdminRow) => {
    setError('');
    setMsg('');
    setBusyId(row.id);
    try {
      await rejectTitleCompany(row.id);
      setConfirmRejectId(null);
      setMsg(
        row.listing_status === 'approved'
          ? `${row.name} removed from the directory — its status is now Not approved and the record is kept.`
          : `${row.name} marked Not approved — it is not in the directory, and the company can see this status with its submission ID.`,
      );
      await load();
    } catch (e) {
      const raw = e instanceof Error ? e.message : 'The listing could not be marked Not approved.';
      setError(
        /violates check constraint/i.test(raw)
          ? 'The Not approved status is not set up yet — run migration 20261216180000_slice171_title_loop.sql, then try again.'
          : raw,
      );
    } finally {
      setBusyId(null);
    }
  };

  if (!operatorEmail || (!loading && !isOperator && !error && !missing)) {
    return (
      <p style={{ fontSize: 13, color: '#cbd5e1' }}>
        Title company submissions are operator-only.
      </p>
    );
  }

  const rowLine = (r: TitleCompanyAdminRow) => (
    <>
      <strong>{r.name}</strong>
      {r.states && r.states.length ? ` — ${r.states.join(', ')}` : ''}
      {r.phone ? ` · ${r.phone}` : ''}
      {r.website ? (
        <>
          {' · '}
          <a href={r.website} target="_blank" rel="noreferrer" style={{ color: '#93c5fd' }}>{r.website}</a>
        </>
      ) : ''}
      <br />
      <span style={{ fontSize: 12, color: '#94a3b8' }}>
        Assignments: {r.assignment_friendly ? 'yes' : 'no'} · Double closings: {r.double_close_friendly ? 'yes' : 'no'}
        {r.owner_id ? ' · user-added row' : ' · directory row'}
        {r.portal_user ? ' · claimed by a title portal user' : ''}
      </span>
      {r.notes ? <div style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 2 }}>{r.notes}</div> : null}
    </>
  );

  return (
    <div>
      <h2 style={{ fontSize: 20, margin: '0 0 4px' }}>Title Company Submissions</h2>
      <p style={{ fontSize: 13, color: '#cbd5e1', margin: '0 0 12px' }}>
        Companies that submitted themselves on /title-companies. A pending submission is visible only here —
        approving it adds it to the title directory wholesalers pick from; rejecting it marks it Not approved
        and keeps the record, so the company can learn the outcome with its submission ID. Nothing here is
        deleted. Approving sends nothing anywhere; it only lists the company.
      </p>
      {error && <p style={{ color: '#fca5a5', fontSize: 13 }}>{error}</p>}
      {msg && <p style={{ color: '#6ee7b7', fontSize: 13 }}>{msg}</p>}
      {missing && (
        <p style={{ fontSize: 13, color: '#cbd5e1' }}>
          Title self-registration is not set up yet — run migration 20261215224500_slice157_title_self_registration.sql, then reload.
        </p>
      )}
      {loading ? (
        <p style={{ fontSize: 14, color: '#cbd5e1' }}>Loading title submissions…</p>
      ) : !missing ? (
        <>
          <h3 style={{ fontSize: 15, margin: '14px 0 6px' }}>Pending review ({pending.length})</h3>
          {pending.length === 0 ? (
            <p style={{ fontSize: 14, color: '#cbd5e1' }}>No title company submissions are waiting — none have been submitted.</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {pending.map((r) => (
                <li key={r.id} style={{ background: '#1e293b', borderRadius: 10, padding: '10px 14px', marginBottom: 8, fontSize: 13.5 }}>
                  {rowLine(r)}
                  <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
                    <button
                      onClick={() => approve(r)}
                      disabled={busyId === r.id}
                      style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: busyId === r.id ? 'wait' : 'pointer', fontSize: 13 }}
                    >
                      {busyId === r.id ? 'Working…' : 'Approve — list in directory'}
                    </button>
                    {confirmRejectId === r.id ? (
                      <>
                        <button
                          onClick={() => reject(r)}
                          disabled={busyId === r.id}
                          style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: '#b91c1c', color: '#fff', fontWeight: 700, cursor: busyId === r.id ? 'wait' : 'pointer', fontSize: 13 }}
                        >
                          Yes, mark Not approved
                        </button>
                        <button
                          onClick={() => setConfirmRejectId(null)}
                          style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid #cbd5e1', background: 'transparent', color: '#e2e8f0', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}
                        >
                          Keep it
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => setConfirmRejectId(r.id)}
                        disabled={busyId === r.id}
                        style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid #cbd5e1', background: 'transparent', color: '#e2e8f0', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}
                      >
                        Reject — do not list
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <h3 style={{ fontSize: 15, margin: '18px 0 6px' }}>In the directory now ({approved.length})</h3>
          {approved.length === 0 ? (
            <p style={{ fontSize: 14, color: '#cbd5e1' }}>No approved title companies loaded.</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {approved.map((r) => (
                <li key={r.id} style={{ background: '#16213a', borderRadius: 10, padding: '8px 14px', marginBottom: 6, fontSize: 13.5 }}>
                  {rowLine(r)}
                  <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
                    {confirmRejectId === r.id ? (
                      <>
                        <button
                          onClick={() => reject(r)}
                          disabled={busyId === r.id}
                          style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: '#b91c1c', color: '#fff', fontWeight: 700, cursor: busyId === r.id ? 'wait' : 'pointer', fontSize: 13 }}
                        >
                          Yes, remove from directory
                        </button>
                        <button
                          onClick={() => setConfirmRejectId(null)}
                          style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid #cbd5e1', background: 'transparent', color: '#e2e8f0', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}
                        >
                          Keep it listed
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => setConfirmRejectId(r.id)}
                        disabled={busyId === r.id}
                        style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid #cbd5e1', background: 'transparent', color: '#e2e8f0', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}
                      >
                        Remove from directory
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <h3 style={{ fontSize: 15, margin: '18px 0 6px' }}>Not approved ({rejected.length})</h3>
          {rejected.length === 0 ? (
            <p style={{ fontSize: 14, color: '#cbd5e1' }}>No title companies are marked Not approved.</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {rejected.map((r) => (
                <li key={r.id} style={{ background: '#1e293b', borderRadius: 10, padding: '10px 14px', marginBottom: 8, fontSize: 13.5 }}>
                  {rowLine(r)}
                  <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
                    <button
                      onClick={() => approve(r)}
                      disabled={busyId === r.id}
                      style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: busyId === r.id ? 'wait' : 'pointer', fontSize: 13 }}
                    >
                      {busyId === r.id ? 'Working…' : 'Approve — list in directory'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </div>
  );
}
