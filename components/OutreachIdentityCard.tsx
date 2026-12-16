'use client';

import { useEffect, useState } from 'react';
import {
  loadOutreachIdentity,
  saveOutreachIdentity,
  type OutreachIdentity,
} from '../lib/outreach-identity';

// Slice 160 — "Your outreach identity": the compact card on
// the Pipeline Board where the wholesaler saves the company
// name, their name, phone, and email that ride on every first
// text and email the boards compose for a seller. Prefilled
// from the signed-in user's OWN profiles row (see
// lib/outreach-identity.ts for the field mapping) and saved
// back to that same row — nobody else's profile is reachable
// from here. Blank is honest: leave a field empty and the
// composed messages simply leave that piece out.

export default function OutreachIdentityCard({
  userId,
  onSaved,
}: {
  userId: string;
  onSaved?: (identity: OutreachIdentity) => void;
}) {
  const [company, setCompany] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    loadOutreachIdentity(userId)
      .then((id) => {
        if (!live) return;
        if (id) {
          setCompany(id.company);
          setName(id.name);
          setPhone(id.phone);
          setEmail(id.email);
        }
        setLoaded(true);
      })
      .catch(() => { if (live) setLoaded(true); });
    return () => { live = false; };
  }, [userId]);

  const save = async () => {
    setBusy(true);
    setError('');
    setSavedMsg('');
    const v: OutreachIdentity = { company, name, phone, email };
    try {
      await saveOutreachIdentity(userId, v);
      setSavedMsg('Saved — the Text and Email buttons on your leads now write the message with this name.');
      onSaved?.(v);
    } catch {
      setError('That did not save — check your connection and try again. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };

  const input: React.CSSProperties = {
    fontSize: 14.5, padding: '9px 10px', borderRadius: 8, width: '100%', boxSizing: 'border-box',
  };

  return (
    <section style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 12, padding: 16, marginBottom: 16 }}>
      <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>✉️ Your outreach identity</h3>
      <p style={{ fontSize: 13, color: '#94a3b8', margin: '0 0 12px' }}>
        When you tap Text or Email on a lead, the message is written with this name, so the seller knows
        who is reaching out. It saves to your own profile. The platform never sends anything for you —
        the buttons open your own text and email apps with the message ready.
      </p>
      {!loaded ? (
        <p style={{ fontSize: 13.5, color: '#94a3b8' }}>Loading your saved identity…</p>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <label style={{ fontSize: 13, color: '#cbd5e1' }}>
              Company name
              <input style={input} value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Your company name" />
            </label>
            <label style={{ fontSize: 13, color: '#cbd5e1' }}>
              Your name
              <input style={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
            </label>
            <label style={{ fontSize: 13, color: '#cbd5e1' }}>
              Phone
              <input style={input} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Your phone number" />
            </label>
            <label style={{ fontSize: 13, color: '#cbd5e1' }}>
              Email
              <input style={input} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email" />
            </label>
          </div>
          {!company.trim() && (
            <p style={{ fontSize: 13.5, color: '#fbbf24', margin: '10px 0 0' }}>
              Add your company name so sellers know who is reaching out.
            </p>
          )}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy}
              style={{ fontSize: 14.5, padding: '10px 18px', borderRadius: 8, cursor: 'pointer', background: '#065f46', color: '#fff', border: 'none' }}
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
            {savedMsg && <span style={{ fontSize: 13.5, color: '#34d399' }}>{savedMsg}</span>}
            {error && <span style={{ fontSize: 13.5, color: '#fca5a5' }}>{error}</span>}
          </div>
        </>
      )}
    </section>
  );
}
