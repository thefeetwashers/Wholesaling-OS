'use client';

import { useEffect, useState } from 'react';
import { supabaseConfigured } from '../lib/supabase';
import { loadVendors, saveVendor, deleteVendor, setVendorPinned, categoryLabel, VENDOR_CATEGORIES, type VendorRow } from '../lib/vendors';
import VendorBidModal from './VendorBidModal';
import MyBidRequests from './MyBidRequests';

// Slice 39 — My Lenders & Vendors. The wholesaler's own address book
// of funding contacts and trades, stored privately under RLS
// (schema v4.3). The platform ships with NO entries and verifies
// NONE: no rates, no approvals, no endorsements are implied. Contact
// is click-to-call / click-to-email through the wholesaler's own
// apps — the platform never submits anything to a lender.

const EMPTY: VendorRow = { category: 'hard_money_lender', name: '', phone: '', email: '', website: '', service_area: '', notes: '' };

export default function VendorDirectory({ userId }: { userId: string | null }) {
  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [form, setForm] = useState<VendorRow>(EMPTY);
  const [mode, setMode] = useState<'local' | 'synced'>('local');
  const [msg, setMsg] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  // Slice 182 — the marketplace bid door (see the section at the
  // bottom of this component): showBid mirrors the pattern the
  // modal's original home used — the sent-bids list reloads when
  // the modal closes.
  const [showBid, setShowBid] = useState(false);

  useEffect(() => {
    if (userId && supabaseConfigured) {
      loadVendors(userId).then((rows) => { if (rows) { setVendors(rows); setMode('synced'); } }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const add = async () => {
    if (!form.name.trim()) { setMsg('A name is required.'); return; }
    let saved: VendorRow = { ...form, id: `local-${Date.now()}` };
    if (userId && supabaseConfigured) {
      const row = await saveVendor(userId, form).catch(() => null);
      if (!row) { setMsg('Save failed — the contact was not added. Try again.'); return; }
      saved = row;
    }
    setVendors([...vendors, saved].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)));
    setForm(EMPTY);
    setMsg(`Added: ${saved.name}`);
  };

  // Slice 87 — the Fast Lane pin: the wholesaler's own "I actually
  // use this person" flag. Optimistic in the UI, persisted to the
  // row; a failed save restores the true state with a message.
  const togglePin = async (v: VendorRow) => {
    const next = !v.pinned;
    setVendors((prev) => prev.map((x) => (x === v ? { ...x, pinned: next } : x)));
    if (v.id && userId && supabaseConfigured && !v.id.startsWith('local-')) {
      try { await setVendorPinned(userId, v.id, next); }
      catch {
        setVendors((prev) => prev.map((x) => (x.id === v.id ? { ...x, pinned: v.pinned } : x)));
        setMsg('That pin did not save — try again.');
      }
    }
  };

  const remove = async (v: VendorRow) => {
    if (v.id && userId && supabaseConfigured && !v.id.startsWith('local-')) {
      try { await deleteVendor(userId, v.id); } catch { setMsg('Delete failed — the contact is still in your directory.'); return; }
    }
    setVendors(vendors.filter((x) => x.id !== v.id));
    setConfirming(null);
    setMsg(`Deleted: ${v.name}`);
  };

  const fld = (key: keyof VendorRow, placeholder: string, width = 220) => (
    <input placeholder={placeholder} style={{ width }} value={(form[key] as string) || ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
  );

  return (
    <section style={{ background: '#1e293b', padding: 20, borderRadius: 12, marginTop: 24 }}>
      <h2>Lenders &amp; Vendors — Your Directory</h2>
      <p style={{ fontSize: 13, color: '#94a3b8', marginTop: 0 }}>
        Your own funding contacts and trades — private to your account, never shared, never shown to any
        other wholesaler. The platform owner can open them for support and oversight, and never shares, sells, or contacts them. The platform ships with no entries and verifies none of them: no rates,
        approvals, or endorsements are implied by a listing here. This is an address book, not a loan
        application — nothing is packaged or submitted to anyone.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
          {VENDOR_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        {fld('name', 'Name / company *')}
        {fld('phone', 'Phone', 150)}
        {fld('email', 'Email')}
        {fld('website', 'Website')}
        {fld('service_area', 'Service area — e.g. Broward, Palm Beach', 260)}
        {fld('notes', 'Notes — terms they quoted YOU, specialties', 300)}
        <button onClick={add}>Add contact</button>
      </div>
      {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
      <p style={{ fontSize: 12.5, color: '#94a3b8' }}>Mode: {mode === 'synced' ? 'Synced to Supabase (your rows only, RLS)' : 'Local only — sign in with Supabase configured to sync.'}</p>
      {vendors.some((v) => v.pinned) && (
        <div style={{ background: '#0f172a', borderRadius: 10, padding: 14, marginBottom: 14 }}>
          <strong style={{ fontSize: 14 }}>⚡ Your fast lane — the people you actually use</strong>
          <ul style={{ fontSize: 13.5, marginTop: 8 }}>
            {vendors.filter((v) => v.pinned).map((v) => (
              <li key={`lane-${v.id || v.name}`}>
                <strong>{v.name}</strong> — {categoryLabel(v.category)}
                {v.phone ? <> · <a href={`tel:${v.phone}`}>{v.phone}</a></> : ''}
                {v.email ? <> · <a href={`mailto:${v.email}`}>{v.email}</a></> : ''}
              </li>
            ))}
          </ul>
          <p style={{ fontSize: 12, color: '#94a3b8', margin: 0 }}>Your own pins, in your own directory — nobody pays to be here and the platform endorses no one.</p>
        </div>
      )}
      {vendors.length === 0 ? (
        <p style={{ fontSize: 13.5 }}>No lenders or vendors yet. Add the hard-money lender, contractor, or inspector you already work with — your first closing team starts here.</p>
      ) : (
        <ul style={{ fontSize: 13.5 }}>
          {vendors.map((v) => (
            <li key={v.id || v.name} style={{ marginBottom: 8 }}>
              <strong>{v.name}</strong> — {categoryLabel(v.category)}
              {v.service_area ? ` · ${v.service_area}` : ''}
              {v.phone ? <> · <a href={`tel:${v.phone}`}>{v.phone}</a></> : ''}
              {v.email ? <> · <a href={`mailto:${v.email}`}>{v.email}</a></> : ''}
              {v.website ? <> · <a href={v.website} target="_blank" rel="noreferrer">{v.website}</a></> : ''}
              {v.notes ? <><br /><span style={{ color: '#94a3b8' }}>{v.notes}</span></> : ''}
              {' '}
              <button onClick={() => void togglePin(v)}>{v.pinned ? '📌 In your fast lane — Unpin' : '📌 Pin to fast lane'}</button>
              {' '}
              {confirming === v.id ? (
                <>Delete this contact? <button onClick={() => void remove(v)}>Confirm delete</button> <button onClick={() => setConfirming(null)}>Cancel</button></>
              ) : (
                <button onClick={() => setConfirming(v.id || v.name)}>Delete</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {/* Slice 182 (audit gap 1) — the Vendor Marketplace door.
          VendorBidModal and MyBidRequests were mounted only inside
          the homepage calculator, which renders only for signed-out
          visitors — so the requester's half of the marketplace
          (Slice 173) could never appear for the signed-in
          wholesalers it serves. It lives here now, in the directory
          view's own home: send a bid request to an operator-verified
          vendor, and read the vendor's answer on each request you
          sent. Nothing new was built — the existing modal and list
          were given the door they were missing. */}
      <div style={{ background: '#0f172a', border: '1px solid rgba(148,163,184,0.25)', borderRadius: 10, padding: 14, marginTop: 16 }}>
        <strong style={{ fontSize: 14 }}>🧰 Vendor Marketplace — verified vendors &amp; bid requests</strong>
        <p style={{ fontSize: 13, color: '#cbd5e1', margin: '6px 0 10px' }}>
          Separate from your private address book above: these are the vendors the operator has
          verified into the marketplace directory. Send one a bid request for a property, and their
          answer — accepted, declined, or bid sent — shows on your sent list below. A vendor who has
          not been verified yet cannot be picked, and no request is sent to anyone you did not choose.
        </p>
        {userId ? (
          <button type="button" onClick={() => setShowBid(true)} style={{ background: '#059669', color: '#fff', border: 'none', borderRadius: 8, padding: '9px 16px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>
            Request a bid from a verified vendor
          </button>
        ) : (
          <p style={{ fontSize: 13, color: '#94a3b8', margin: 0 }}>Sign in to send a bid request — requests are tied to your account.</p>
        )}
        {userId && <MyBidRequests userId={userId} refreshKey={showBid} />}
        {showBid && userId && (
          <VendorBidModal userId={userId} onClose={() => setShowBid(false)} />
        )}
      </div>
    </section>
  );
}
