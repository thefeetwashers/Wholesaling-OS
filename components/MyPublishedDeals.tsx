// Slice 133 — "My Published Deals" table in the dashboard.
//
// There was NO table listing the wholesaler's own published deals
// before this: PublishDealButton (components/PublishDealButton.tsx)
// publishes from a lead row in components/Leads.tsx, and the deal
// then lived only on the public /deals pages. This table is wired
// into that same Leads view (the dashboard view where the
// wholesaler's deals live), in the Leads section's own dark-card
// styling — no new dashboard shell, no new route.
//
// Each row shows the deal (ZIP-only location, never a street
// address), its status badge (components/DealStatusBadge.tsx), a
// status dropdown the owner uses to change it (Active / Under
// Contract / Sold — lib/deal-status.ts, owner-only via the Slice
// 132 owner-update RLS policy), and the owner-only "Copy Deal &
// Open OBL" button (components/CopyDealToOblButton.tsx).
//
// Published deals only: the Slice 132 public-read policy serves
// published = true rows. NOTE (pre-existing Slice 132 gap, not
// fixed here): there is no owner SELECT policy for a wholesaler's
// own UNPUBLISHED rows, so an owner cannot list unpublished deals
// through this table — only published ones appear. The detail
// page's fetchMyPublishedDealById has the same limit for an
// unpublished own deal unless the caller is the operator.

'use client';

import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  fetchMyPublishedDeals,
  updateDealStatus,
  normalizeDealStatus,
  DEAL_STATUSES,
  type DealStatus,
  type PublishedDealWithStatus,
} from '../lib/deal-status';
import { deletePublishedDeal } from '../lib/published-deals';
import DealStatusBadge from './DealStatusBadge';
import CopyDealToOblButton from './CopyDealToOblButton';
import PortfolioBuilder from './PortfolioBuilder';
import SendDealToFund from './SendDealToFund';

const money = (n: number | null | undefined): string =>
  n == null ? 'not provided' : `$${Math.round(n).toLocaleString()}`;

export default function MyPublishedDeals({ userId }: { userId: string }) {
  const [deals, setDeals] = useState<PublishedDealWithStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [savingId, setSavingId] = useState('');
  // Slice 146 — per-row delete: confirmDeleteId is the deal
  // awaiting its second tap ("Delete this deal? ... This cannot
  // be undone."), deletingId is the deal whose delete is in
  // flight. Edit is a link to the deal page, where the owner
  // edit form lives.
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  // Slice 176 — which row's "Send to a fund" panel is open.
  const [fundOpenId, setFundOpenId] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setDeals(await fetchMyPublishedDeals(userId));
    } catch (e) {
      setError((e as Error)?.message || 'Your published deals could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // Slice 146 — owner-only delete from the table. The row
  // leaves the list only after the delete really succeeded;
  // a refused delete keeps the row and says why. Deleting
  // removes the deal's price history, views, responses, and
  // offers with it (ON DELETE CASCADE — see
  // deletePublishedDeal in lib/published-deals.ts).
  const deleteDeal = async (deal: PublishedDealWithStatus) => {
    if (!deal.id || deletingId === deal.id) return;
    setMsg('');
    setError('');
    setDeletingId(deal.id);
    try {
      await deletePublishedDeal(userId, deal.id);
      setDeals((rows) => rows.filter((r) => r.id !== deal.id));
      setConfirmDeleteId('');
      setMsg('Deal deleted — it no longer appears on the public deals page.');
    } catch (e) {
      setConfirmDeleteId('');
      setError((e as Error)?.message || 'The deal could not be deleted.');
    } finally {
      setDeletingId('');
    }
  };

  const changeStatus = async (deal: PublishedDealWithStatus, next: DealStatus) => {    if (!deal.id) return;
    setMsg('');
    setError('');
    setSavingId(deal.id);
    const prev = normalizeDealStatus(deal.status);
    setDeals((rows) => rows.map((r) => (r.id === deal.id ? { ...r, status: next } : r)));
    try {
      await updateDealStatus(userId, deal.id, next);
      setMsg(
        next === 'Active'
          ? 'Deal is Active — it stays on the public deals page and open to offers.'
          : `Deal is now ${next} — new offers are blocked on it.`
      );
    } catch (e) {
      setDeals((rows) => rows.map((r) => (r.id === deal.id ? { ...r, status: prev } : r)));
      setError((e as Error)?.message || 'The deal status could not be changed.');
    } finally {
      setSavingId('');
    }
  };

  return (
    <div
      style={{
        background: '#0f172a',
        border: '1px solid #334155',
        borderRadius: 10,
        padding: 16,
        marginTop: 16,
      }}
    >
      <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>My Published Deals</h3>
      <p style={{ fontSize: 13, color: '#94a3b8', margin: '0 0 12px' }}>
        Deals you published to the public Off-Market Deals page. Locations show the ZIP area only — no street
        address is ever shown. Change a deal&apos;s status here; Under Contract and Sold deals take no new offers.
        Edit opens the deal page&apos;s owner edit form; Delete removes the deal from the public directory and
        cannot be undone.
      </p>
      {loading && <p style={{ fontSize: 14, color: '#94a3b8' }}>Loading your published deals…</p>}
      {error && <p style={{ fontSize: 13, color: '#f87171' }}>{error}</p>}
      {msg && <p style={{ fontSize: 13, color: '#4ade80' }}>{msg}</p>}
      {!loading && !error && deals.length === 0 && (
        <p style={{ fontSize: 14, color: '#94a3b8', margin: 0 }}>
          No deals published yet. Publish one from a lead row below — use the &ldquo;Publish as a deal&rdquo; button
          on your own lead.
        </p>
      )}
      {!loading && deals.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
            <thead>
              <tr style={{ textAlign: 'left', color: '#94a3b8' }}>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #334155' }}>Deal</th>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #334155' }}>Asking</th>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #334155' }}>Status</th>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #334155' }}>Change status</th>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #334155' }}>Cross-post</th>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #334155' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {deals.map((d) => (
                <Fragment key={d.id}>
                <tr key={d.id}>
                  <td style={{ padding: '8px', borderBottom: '1px solid #1e293b', verticalAlign: 'top' }}>
                    <Link href={`/deals/${d.id}`} style={{ color: '#7dd3fc', fontWeight: 700 }}>
                      {d.city || 'City not given'}
                      {d.state ? `, ${d.state}` : ''} {d.zip || ''}
                    </Link>
                    <span style={{ display: 'block', color: '#94a3b8', fontSize: 12.5 }}>
                      {d.property_type || 'Property type not given'}
                      {d.strategy ? ` · ${d.strategy}` : ''}
                    </span>
                  </td>
                  <td style={{ padding: '8px', borderBottom: '1px solid #1e293b', verticalAlign: 'top' }}>{money(d.asking_price)}</td>
                  <td style={{ padding: '8px', borderBottom: '1px solid #1e293b', verticalAlign: 'top' }}>
                    <DealStatusBadge status={d.status} />
                  </td>
                  <td style={{ padding: '8px', borderBottom: '1px solid #1e293b', verticalAlign: 'top' }}>
                    <select
                      value={normalizeDealStatus(d.status)}
                      disabled={savingId === d.id}
                      onChange={(e) => changeStatus(d, e.target.value as DealStatus)}
                      aria-label={`Change status for deal in ${d.city || 'unknown city'} ${d.zip || ''}`}
                      style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #475569', background: '#1e293b', color: '#fff', fontSize: 13 }}
                    >
                      {DEAL_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                  <td style={{ padding: '8px', borderBottom: '1px solid #1e293b', verticalAlign: 'top' }}>
                    <CopyDealToOblButton deal={d} />
                  </td>
                  {/* Slice 146 — per-row owner actions. Edit opens
                      the deal page, where the owner edit form
                      lives; Delete asks first and only deletes
                      on the second tap. */}
                  <td style={{ padding: '8px', borderBottom: '1px solid #1e293b', verticalAlign: 'top' }}>
                    <Link href={`/deals/${d.id}`} style={{ color: '#7dd3fc', marginRight: 10 }}>
                      Edit
                    </Link>
                    {confirmDeleteId === d.id ? (
                      <span>
                        <span style={{ display: 'block', color: '#fca5a5', fontSize: 12.5, marginBottom: 4 }}>
                          Delete this deal? It will be removed from the public directory. This cannot be undone.
                        </span>
                        <button
                          type="button"
                          onClick={() => deleteDeal(d)}
                          disabled={deletingId === d.id}
                          style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: '#b91c1c', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 12, marginRight: 6 }}
                        >
                          {deletingId === d.id ? 'Deleting…' : 'Yes, delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId('')}
                          disabled={deletingId === d.id}
                          style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #475569', background: 'transparent', color: '#cbd5e1', cursor: 'pointer', fontSize: 12 }}
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(d.id || '')}
                        style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #7f1d1d', background: 'transparent', color: '#fca5a5', cursor: 'pointer', fontSize: 12 }}
                      >
                        Delete deal
                      </button>
                    )}
                    {/* Slice 176 — send this one deal to one fund
                        from your own Cash Buyers fund rows. */}
                    <button
                      type="button"
                      onClick={() => setFundOpenId(fundOpenId === d.id ? '' : d.id || '')}
                      style={{ display: 'block', marginTop: 6, padding: '6px 10px', borderRadius: 6, border: '1px solid #059669', background: 'transparent', color: '#6ee7b7', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}
                    >
                      {fundOpenId === d.id ? 'Close fund send' : 'Send to a fund'}
                    </button>
                  </td>
                </tr>
                {fundOpenId === d.id && (
                  <tr key={`${d.id}-fund`}>
                    <td colSpan={6} style={{ padding: '4px 8px 12px', borderBottom: '1px solid #1e293b' }}>
                      <SendDealToFund
                        userId={userId}
                        deal={{ id: d.id || '', city: d.city, state: d.state, zip: d.zip, asking_price: d.asking_price }}
                      />
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!loading && deals.length > 0 && (
        <button
          type="button"
          onClick={load}
          style={{ marginTop: 10, padding: '6px 12px', borderRadius: 6, border: '1px solid #475569', background: 'transparent', color: '#cbd5e1', cursor: 'pointer', fontSize: 13 }}
        >
          Refresh list
        </button>
      )}
      {/* Slice 144 — deal portfolios for funds: the owner bundles
          their published deals and shares each portfolio by a
          private link. Mounted here, where their published deals
          are listed. */}
      <PortfolioBuilder userId={userId} />
    </div>
  );
}
