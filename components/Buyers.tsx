'use client';

import { useEffect, useState } from 'react';
import { supabaseConfigured } from '../lib/supabase';
import { loadBuyers, saveBuyer, statesFromInput, type BuyerRow } from '../lib/buyers';
import { BUYER_TYPES, buyerTypeLabel } from '../lib/buyer-types';
import ScreenGuard from './ScreenGuard';

// Buyer CRM, ported from the old prototype. Buyers are the wholesaler's own list only.
// No list of "all buyers in the US" exists — the user builds this list themselves.
// Buyer Demand Map below counts only buyers entered here, labeled as such.
interface Buyer { name: string; type: string; states: string; buy_box: string; tier: number; verified_pof: boolean; }

export default function Buyers({ userId, userEmail }: { userId: string | null; userEmail?: string | null }) {
  const [buyers, setBuyers] = useState<BuyerRow[]>([]);
  // Slice 142 — buyer type starts BLANK: no type is pre-selected.
  // buyers.buyer_type is NOT NULL (default 'cash_buyer'), so a
  // blank type cannot be stored as "no type" — the buyer is only
  // added once a type is picked (see addBuyer), and nothing is
  // ever saved with a guessed type.
  const [form, setForm] = useState<Buyer>({ name: '', type: '', states: '', buy_box: '', tier: 3, verified_pof: false });
  const [formNote, setFormNote] = useState('');
  const [mode, setMode] = useState<'local' | 'synced'>('local');

  useEffect(() => {
    if (userId && supabaseConfigured) {
      loadBuyers(userId).then((rows) => { if (rows) { setBuyers(rows); setMode('synced'); } }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const addBuyer = async () => {
    if (!form.name.trim()) return;
    if (!form.type) { setFormNote('Pick a buyer type first — no type is pre-selected.'); return; }
    setFormNote('');
    let saved: BuyerRow = { name: form.name, buyer_type: form.type, states: statesFromInput(form.states), buy_box: form.buy_box, tier: form.tier, verified_pof: form.verified_pof, id: `local-${Date.now()}` };
    if (userId && supabaseConfigured) {
      const row = await saveBuyer(userId, saved).catch(() => null);
      if (row) saved = row;
    }
    setBuyers([saved, ...buyers]);
    setForm({ name: '', type: '', states: '', buy_box: '', tier: 3, verified_pof: false });
  };

  return (
    <section style={{ background: '#1e293b', padding: 20, borderRadius: 12, marginTop: 24 }}>
      <h2>Buyers — Your Buyer List + Demand Map</h2>
      <p style={{ fontSize: 13, color: '#94a3b8' }}>
        Your private buyer list only. It is never shared with other users. The platform owner can open it for support and oversight, and never shares, sells, or contacts your buyers.
        The demand count below is buyers YOU entered, by state — not live corporate orders. The tier saved here is
        your private working label; tiers in Your Portal come from the closing record the platform holds for that buyer.
      </p>
      <div style={{ display: 'grid', gap: 8, maxWidth: 520 }}>
        <input placeholder="Buyer name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        {/* Slice 142 — buyer type picker: all five types with
            their one-line descriptions, from the one shared list
            (lib/buyer-types.ts). Blank by default; the buyer is
            only added once a type is picked. */}
        <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
          <option value="">Buyer type — pick one</option>
          {BUYER_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label} — {t.description}</option>)}
        </select>
        {formNote && <p style={{ fontSize: 13, color: '#fcd34d', margin: 0 }}>{formNote}</p>}
        <input placeholder="States, e.g. FL" value={form.states} onChange={(e) => setForm({ ...form, states: e.target.value })} />
        <input placeholder="Buy box, e.g. single-family under 70% ARV in 34982" value={form.buy_box} onChange={(e) => setForm({ ...form, buy_box: e.target.value })} />
        <label>Your working tier (manual, 1–3) <input type="number" min={1} max={3} value={form.tier} onChange={(e) => setForm({ ...form, tier: Number(e.target.value) })} /></label>
        <label><input type="checkbox" checked={form.verified_pof} onChange={(e) => setForm({ ...form, verified_pof: e.target.checked })} /> Proof of funds verified by me (private note — not the platform&apos;s verified badge)</label>
        <button onClick={addBuyer}>Add buyer</button>
      </div>
      {buyers.length === 0 && <p>No buyers yet. Add your first buyer above. Empty areas mean: no buyer data yet.</p>}
      <p style={{ fontSize: 13, color: '#94a3b8' }}>Mode: {mode === 'synced' ? 'Synced to Supabase (your rows only, RLS)' : 'Local only — sign in with Supabase configured to sync.'}</p>
      {/* Slice 142 — the stored type shows as its label; blank
          when unset (never a guessed type, never a raw value). */}
      <ScreenGuard email={userEmail || ''}><ul>{buyers.map((b) => {
        const typeLabel = buyerTypeLabel(b.buyer_type);
        return <li key={b.id || b.name}><strong>{b.name}</strong>{typeLabel ? ` — ${typeLabel}` : ''}, {(b.states || []).join(', ')}, Your working tier {b.tier}, POF (my note): {b.verified_pof ? 'Yes' : 'No'} — {b.buy_box}</li>;
      })}</ul></ScreenGuard>
    </section>
  );
}
