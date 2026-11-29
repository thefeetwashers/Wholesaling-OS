// Slice 144 — portfolio builder (dashboard, My Published Deals).
//
// The owner creates a portfolio (name typed in, empty by
// default) and adds/removes their own published deals. One
// portfolio = one fund conversation: the private link is copied
// only when the owner taps "Copy private link" and sends it
// themselves — nothing is ever sent automatically, and the
// portfolio is NOT listed publicly unless the owner explicitly
// publishes it with a separate tap.
//
// Portfolio view shows each home's city/state/ZIP only — NEVER
// a street address. Totals compute ONLY from numbers already
// typed on those deals (sum of asking prices where set, count,
// average ARV where set); blanks stay blank, never 0.
// Pre-migration (the portfolios tables absent) the builder hides
// behind an honest "not available yet" note.

'use client';

import { useEffect, useState } from 'react';
import {
  createPortfolio,
  listMyPortfolios,
  addDealToPortfolio,
  removeDealFromPortfolio,
  listPortfolioDealIds,
  setPortfolioPublished,
  portfolioTotals,
  type Portfolio,
} from '../lib/portfolio';
import { fetchMyPublishedDeals, type PublishedDealWithStatus } from '../lib/deal-status';
import { fetchFundReadyMap } from '../lib/fund-ready';
import FundReadyBadge from './FundReadyBadge';

const money = (n: number | null | undefined): string =>
  n == null ? 'not provided' : `$${Math.round(n).toLocaleString()}`;

export default function PortfolioBuilder({ userId }: { userId: string }) {
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [deals, setDeals] = useState<PublishedDealWithStatus[]>([]);
  const [dealIdsByPortfolio, setDealIdsByPortfolio] = useState<Record<string, string[]>>({});
  const [fundReady, setFundReady] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [addSelect, setAddSelect] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [copiedToken, setCopiedToken] = useState('');
  const [publishArmed, setPublishArmed] = useState<Record<string, boolean>>({});

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [ports, myDeals] = await Promise.all([
        listMyPortfolios(userId),
        fetchMyPublishedDeals(userId),
      ]);
      setPortfolios(ports);
      setDeals(myDeals);
      const ids: Record<string, string[]> = {};
      for (const p of ports) {
        if (p.id) ids[p.id] = await listPortfolioDealIds(userId, p.id);
      }
      setDealIdsByPortfolio(ids);
      const allIds = [...new Set(Object.values(ids).flat())];
      if (allIds.length > 0) {
        const map = await fetchFundReadyMap(allIds);
        setFundReady(Object.fromEntries(map));
      }
    } catch (e) {
      const msg = (e as Error)?.message || 'Portfolios could not be loaded.';
      // Pre-migration the tables do not exist — say so honestly
      // instead of showing a bare database error.
      if (/relation .* does not exist|Could not find the table|PGRST205/i.test(msg)) {
        setUnavailable(true);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const create = async () => {
    if (!newName.trim() || creating) return;
    setCreating(true);
    setBanner('');
    setError('');
    try {
      const p = await createPortfolio(userId, newName.trim());
      setNewName('');
      setBanner(`Portfolio “${p.name}” created — private until you share its link or publish it.`);
      await load();
    } catch (e) {
      setError((e as Error)?.message || 'The portfolio could not be created.');
    } finally {
      setCreating(false);
    }
  };

  const addDeal = async (portfolioId: string) => {
    const dealId = addSelect[portfolioId];
    if (!dealId || busy) return;
    setBusy(`${portfolioId}:add`);
    setBanner('');
    setError('');
    try {
      await addDealToPortfolio(userId, portfolioId, dealId);
      setAddSelect((prev) => ({ ...prev, [portfolioId]: '' }));
      await load();
    } catch (e) {
      setError((e as Error)?.message || 'That deal could not be added to the portfolio.');
    } finally {
      setBusy('');
    }
  };

  const removeDeal = async (portfolioId: string, dealId: string) => {
    if (busy) return;
    setBusy(`${portfolioId}:${dealId}`);
    setBanner('');
    setError('');
    try {
      await removeDealFromPortfolio(userId, portfolioId, dealId);
      await load();
    } catch (e) {
      setError((e as Error)?.message || 'That deal could not be removed from the portfolio.');
    } finally {
      setBusy('');
    }
  };

  const copyLink = async (portfolio: Portfolio) => {
    if (!portfolio.share_token) return;
    const url = `${window.location.origin}/portfolio/${portfolio.share_token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(portfolio.share_token);
      setTimeout(() => setCopiedToken(''), 4000);
    } catch {
      setError('Copy failed — select the link manually.');
    }
  };

  const publish = async (portfolio: Portfolio) => {
    if (!portfolio.id || busy) return;
    if (!publishArmed[portfolio.id]) {
      setPublishArmed((prev) => ({ ...prev, [portfolio.id!]: true }));
      return;
    }
    setBusy(`${portfolio.id}:publish`);
    setError('');
    try {
      await setPortfolioPublished(userId, portfolio.id, true);
      setPublishArmed((prev) => ({ ...prev, [portfolio.id!]: false }));
      setBanner(`Portfolio “${portfolio.name}” is now listed publicly.`);
      await load();
    } catch (e) {
      setError((e as Error)?.message || 'The portfolio could not be published.');
    } finally {
      setBusy('');
    }
  };

  const unlist = async (portfolio: Portfolio) => {
    if (!portfolio.id || busy) return;
    setBusy(`${portfolio.id}:unlist`);
    setError('');
    try {
      await setPortfolioPublished(userId, portfolio.id, false);
      setBanner(`Portfolio “${portfolio.name}” is private again — visible only through its link.`);
      await load();
    } catch (e) {
      setError((e as Error)?.message || 'The portfolio could not be unlisted.');
    } finally {
      setBusy('');
    }
  };

  if (unavailable) {
    return (
      <div style={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 10, padding: 16, marginTop: 16 }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>Deal portfolios</h3>
        <p style={{ fontSize: 13, color: '#94a3b8', margin: 0 }}>
          Portfolios are not available yet — the Slice 144 update has not been applied. Your deals are
          unaffected.
        </p>
      </div>
    );
  }

  return (
    <div style={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 10, padding: 16, marginTop: 16 }}>
      <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>Deal portfolios — for funds</h3>
      <p style={{ fontSize: 13, color: '#94a3b8', margin: '0 0 12px' }}>
        Bundle your published deals into a named portfolio and share it with one fund by its private
        link. One portfolio = one fund conversation. Locations show the ZIP area only — no street
        address is ever shown. Nothing is ever sent automatically.
      </p>
      {loading && <p style={{ fontSize: 14, color: '#94a3b8' }}>Loading portfolios…</p>}
      {error && <p style={{ fontSize: 13, color: '#f87171' }}>{error}</p>}
      {banner && <p style={{ fontSize: 13, color: '#4ade80' }}>{banner}</p>}

      {!loading && (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Portfolio name — e.g. the fund conversation it is for"
              aria-label="New portfolio name"
              style={{ flex: '1 1 260px', padding: '8px 10px', borderRadius: 6, border: '1px solid #475569', background: '#1e293b', color: '#fff', fontSize: 13 }}
            />
            <button
              type="button"
              onClick={create}
              disabled={creating || newName.trim() === ''}
              style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
            >
              {creating ? 'Creating…' : 'Create portfolio'}
            </button>
          </div>

          {portfolios.length === 0 && (
            <p style={{ fontSize: 14, color: '#94a3b8', margin: 0 }}>
              No portfolios yet — create one above, then add your published deals to it. No portfolios
              are seeded.
            </p>
          )}

          {portfolios.map((p) => {
            const ids = (p.id && dealIdsByPortfolio[p.id]) || [];
            const inDeals = ids
              .map((id) => deals.find((d) => d.id === id))
              .filter((d): d is PublishedDealWithStatus => !!d);
            const totals = portfolioTotals(inDeals);
            const notIn = deals.filter((d) => d.id && !ids.includes(d.id));
            const link = p.share_token ? `/portfolio/${p.share_token}` : '';
            return (
              <div key={p.id} style={{ border: '1px solid #334155', borderRadius: 8, padding: 12, marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
                  <strong style={{ fontSize: 15 }}>{p.name}</strong>
                  <span style={{ fontSize: 12, color: '#94a3b8' }}>
                    {p.is_published ? 'Listed publicly' : 'Private — link only'}
                  </span>
                </div>
                <p style={{ fontSize: 13, color: '#94a3b8', margin: '6px 0' }}>
                  {totals.dealCount} {totals.dealCount === 1 ? 'home' : 'homes'}
                  {' · '}Asking prices total:{' '}
                  {totals.askingPriceSum != null ? `$${Math.round(totals.askingPriceSum).toLocaleString()}` : 'not provided'}
                  {totals.askingPriceCount > 0 ? ` (${totals.askingPriceCount} of ${totals.dealCount} priced)` : ''}
                  {' · '}Average ARV:{' '}
                  {totals.averageArv != null ? `$${Math.round(totals.averageArv).toLocaleString()}` : 'not provided'}
                  {totals.arvCount > 0 ? ` (${totals.arvCount} of ${totals.dealCount} with an ARV)` : ''}
                </p>
                {inDeals.length === 0 ? (
                  <p style={{ fontSize: 13, color: '#94a3b8' }}>No deals in this portfolio yet — add one below.</p>
                ) : (
                  <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 8px' }}>
                    {inDeals.map((d) => (
                      <li key={d.id} style={{ fontSize: 13, padding: '6px 0', borderBottom: '1px solid #1e293b' }}>
                        {d.city || 'City not given'}
                        {d.state ? `, ${d.state}` : ''} {d.zip || ''}
                        {d.property_type ? ` · ${d.property_type}` : ''}
                        {d.asking_price != null ? ` · ${money(d.asking_price)}` : ' · Asking price not provided'}
                        <FundReadyBadge fundReady={d.id ? fundReady[d.id] === true : false} />
                        <button
                          type="button"
                          onClick={() => removeDeal(p.id!, d.id!)}
                          disabled={busy === `${p.id}:${d.id}`}
                          style={{ marginLeft: 8, fontSize: 12, padding: '3px 9px', borderRadius: 6, border: '1px solid #475569', background: 'transparent', color: '#cbd5e1', cursor: 'pointer' }}
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {notIn.length > 0 && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    <select
                      value={addSelect[p.id!] || ''}
                      onChange={(e) => setAddSelect((prev) => ({ ...prev, [p.id!]: e.target.value }))}
                      aria-label={`Add a deal to ${p.name}`}
                      style={{ flex: '1 1 220px', padding: '7px 8px', borderRadius: 6, border: '1px solid #475569', background: '#1e293b', color: '#fff', fontSize: 13 }}
                    >
                      <option value="">Add one of your published deals…</option>
                      {notIn.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.city || 'City not given'}
                          {d.state ? `, ${d.state}` : ''} {d.zip || ''}
                          {d.property_type ? ` — ${d.property_type}` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => addDeal(p.id!)}
                      disabled={busy === `${p.id}:add` || !addSelect[p.id!]}
                      style={{ padding: '7px 14px', borderRadius: 6, border: 'none', background: '#334155', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
                    >
                      Add deal
                    </button>
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => copyLink(p)}
                    disabled={!p.share_token}
                    style={{ padding: '7px 14px', borderRadius: 6, border: 'none', background: '#0f172a', color: '#fff', borderColor: '#475569', borderWidth: 1, borderStyle: 'solid', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
                  >
                    Copy private link
                  </button>
                  {copiedToken === p.share_token && p.share_token && (
                    <span style={{ fontSize: 13, color: '#4ade80' }}>
                      Copied: {link} — this link is private. Share it only when you send it to a fund;
                      nothing is ever sent automatically.
                    </span>
                  )}
                  {p.is_published ? (
                    <button
                      type="button"
                      onClick={() => unlist(p)}
                      disabled={busy === `${p.id}:unlist`}
                      style={{ padding: '7px 14px', borderRadius: 6, border: '1px solid #475569', background: 'transparent', color: '#cbd5e1', cursor: 'pointer', fontSize: 13 }}
                    >
                      Unlist — make private again
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => publish(p)}
                      disabled={busy === `${p.id}:publish`}
                      style={{ padding: '7px 14px', borderRadius: 6, border: '1px solid #f59e0b', background: publishArmed[p.id!] ? '#f59e0b' : 'transparent', color: publishArmed[p.id!] ? '#0f172a' : '#fcd34d', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
                    >
                      {publishArmed[p.id!] ? 'Tap again to list publicly' : 'Publish this portfolio'}
                    </button>
                  )}
                </div>
                <p style={{ fontSize: 12, color: '#94a3b8', margin: '8px 0 0' }}>
                  The private link is visible only to someone you send it to. Publishing lists this
                  portfolio publicly — anyone who finds the listing can view it. Until you publish it,
                  it stays private.
                </p>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
