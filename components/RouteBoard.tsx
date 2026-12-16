'use client';

import { useEffect, useMemo, useState } from 'react';
import { loadLeads, type Lead } from '../lib/leads';
import { leadAddress, stopUrl, routeUrl } from '../lib/route';
import { loadOutreachIdentity, type OutreachIdentity } from '../lib/outreach-identity';
import { LeadRouteRow } from './LeadCard';

// Slice 86 — the Route Board (Field view, under Field Capture).
// Turn today's open leads into a driving route: tick the stops,
// order them with ↑ ↓, and open the whole run in Google Maps —
// plain links built from your own leads' addresses, no map API,
// no key, and the platform never tracks the trip. A stop you have
// not worked yet keeps its place in your pipeline; the board is
// a plan, not a status change.
//
// Slice 160 — the rows are rich now (components/LeadCard.tsx
// LeadRouteRow): the same address, owner name, tap-to-call
// phone, email, badge, next step, and Text / Email compose
// actions as the Pipeline Board cards, so a lead can be worked
// from the curb, not just driven to. Compose uses the outreach
// identity saved on the Pipeline Board. A lead with NO property
// address cannot be ticked — there is nothing to drive to —
// and its row says why.

export default function RouteBoard({ userId, onOpenCounties }: { userId: string; onOpenCounties?: () => void }) {
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [identity, setIdentity] = useState<OutreachIdentity | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  // Slice 163 (G-DATA-3): a failed lead load is its own state —
  // never silently an empty board (which reads as data loss).
  const [loadError, setLoadError] = useState('');

  const todayISO = useMemo(() => new Date().toISOString().slice(0, 10), []);

  useEffect(() => {
    let live = true;
    loadLeads(userId)
      .then((rows) => { if (live) { setLeads(rows.filter((l) => l.status !== 'closed' && l.status !== 'dead')); setLoadError(''); } })
      .catch((e: unknown) => { if (live) setLoadError(e instanceof Error ? e.message : 'the load failed'); });
    loadOutreachIdentity(userId).then((id) => { if (live) setIdentity(id); }).catch(() => {});
    return () => { live = false; };
  }, [userId]);

  if (leads === null) {
    if (loadError) {
      return (
        <section style={{ background: '#1e293b', padding: 20, borderRadius: 12, marginTop: 24, maxWidth: 720 }}>
          <h2>🗺️ Route board — plan the drive</h2>
          <p style={{ fontSize: 13.5, color: '#fca5a5' }}>
            Your leads could not load — {loadError}. Refresh to try again; nothing was deleted.
          </p>
        </section>
      );
    }
    return null;
  }

  // Slice 161 — a row edited its own lead (a phone number
  // added or removed on the row): swap the updated row into
  // local state so the list and the run stay in step.
  const onLeadUpdated = (updated: Lead) => {
    setLeads((prev) => (prev || []).map((x) => (x.id === updated.id ? updated : x)));
  };

  const toggle = (id: string) =>
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const move = (id: string, dir: -1 | 1) =>
    setPicked((prev) => {
      const i = prev.indexOf(id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const stops = picked
    .map((id) => leads.find((l) => l.id === id))
    .filter((l): l is Lead => !!l);

  return (
    <section style={{ background: '#1e293b', padding: 20, borderRadius: 12, marginTop: 24, maxWidth: 720 }}>
      <h2>🗺️ Route board — plan the drive</h2>
      <p style={{ fontSize: 13.5, color: '#94a3b8' }}>
        Tick the open leads you want to drive today, put them in the order that makes sense from behind
        the wheel, then open the run in Google Maps. Each row shows the owner, phone, and email when you
        have them — call or text from the curb with the same buttons as the Pipeline Board. The links are
        plain Maps links built from your own addresses — no map account, no tracking; the platform never
        sees your trip.
      </p>
      {leads.length === 0 ? (
        <p style={{ fontSize: 13.5 }}>No open leads to route yet. Capture one above or add one in Leads and it shows up here.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>
          {leads.map((l) => (
            <LeadRouteRow
              key={l.id || l.property_address}
              lead={l}
              identity={identity}
              todayISO={todayISO}
              checked={!!l.id && picked.includes(l.id)}
              onToggle={(lead) => lead.id && toggle(lead.id)}
              userId={userId}
              onLeadUpdated={onLeadUpdated}
              onOpenCounties={onOpenCounties}
            />
          ))}
        </ul>
      )}
      {stops.length > 0 && (
        <div style={{ marginTop: 14, background: '#0f172a', borderRadius: 10, padding: 14 }}>
          <strong style={{ fontSize: 14.5 }}>Today's run — {stops.length} stop{stops.length === 1 ? '' : 's'}</strong>
          <ol style={{ paddingLeft: 20, display: 'grid', gap: 6, marginTop: 8 }}>
            {stops.map((l, i) => (
              <li key={l.id || i} style={{ fontSize: 14 }}>
                {leadAddress(l)}{' '}
                <a href={stopUrl(l)} target="_blank" rel="noreferrer">Navigate ↗</a>{' '}
                <button type="button" onClick={() => l.id && move(l.id, -1)} disabled={i === 0}>↑</button>{' '}
                <button type="button" onClick={() => l.id && move(l.id, 1)} disabled={i === stops.length - 1}>↓</button>
              </li>
            ))}
          </ol>
          <a href={routeUrl(stops)} target="_blank" rel="noreferrer"
            style={{ display: 'inline-block', marginTop: 10, background: '#065f46', color: '#fff', padding: '12px 18px', borderRadius: 10, fontSize: 16, textDecoration: 'none' }}>
            Open the full route in Google Maps ↗
          </a>
        </div>
      )}
    </section>
  );
}
