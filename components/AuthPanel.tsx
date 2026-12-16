'use client';

import { useEffect, useRef, useState } from 'react';
import { supabase, supabaseConfigured } from '../lib/supabase';

// Sign-in panel. Email/password uses Supabase Auth directly — it is
// the only sign-in door: Google OAuth is NOT enabled in Supabase
// Auth (owner decision), so no Google button is offered here.
// Owner/admin account: thefeetwashers@gmail.com. ejulien@ is NOT the owner.

const ROLE_LABELS: Record<string, string> = {
  wholesaler: 'Wholesaler',
  buyer: 'Cash Buyer',
  seller: 'Property owner',
  title: 'Title Company',
  referrer: 'Referrer',
  lender: 'Capital & Lending Partner',
};
export default function AuthPanel({ onUser }: { onUser: (id: string | null, email: string | null) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [userEmail, setUserEmail] = useState<string | null>(null);
  // Slice 60: a role door on the homepage stashes the picked role;
  // when this panel (re)mounts it opens with that role preselected.
  const [role, setRole] = useState(() => {
    try { return localStorage.getItem('ws_pending_role') || 'wholesaler'; } catch { return 'wholesaler'; }
  });
  const [message, setMessage] = useState('');
  // Slice 163 (G-NEW-2): the role door picked on /join, re-shown on
  // this panel so the newcomer can confirm it before creating the
  // account — the select below can still change it.
  const [stashedRole] = useState<string | null>(() => {
    try { return localStorage.getItem('ws_pending_role'); } catch { return null; }
  });
  // Slice 163 (G-NEW-3): ensureProfile failures are surfaced in
  // this panel with a retry button instead of failing silently.
  const [profileError, setProfileError] = useState('');
  const ensureArgsRef = useRef<{ id: string; email: string | null } | null>(null);

  // Fallback for the profiles row: the Supabase signup trigger normally
  // creates it, but if it ever misses, a lead save would fail on the
  // profiles foreign key. This upserts only the signed-in user's own row.
  const ensureProfile = async (id: string, email: string | null) => {
    if (!supabase || !email) return;
    ensureArgsRef.current = { id, email };
    // Slice 163 (G-NEW-3): the upsert result is checked — a failure
    // is shown in the panel with a retry button, never swallowed.
    const { error: upsertError } = await supabase.from('profiles').upsert({ id, email }, { onConflict: 'id', ignoreDuplicates: true });
    if (upsertError) {
      setProfileError('Your profile could not be created — tap to retry.');
      return;
    }
    // Slice 9: a role picked at Create-account time is stashed locally and
    // applied to the user's own profile row on first sign-in (RLS allows
    // updating your own profile). Email sign-ups default to wholesaler and
    // can switch role in Your Portal.
    try {
      const pending = localStorage.getItem('ws_pending_role');
      if (pending && ['wholesaler', 'buyer', 'seller', 'title', 'referrer', 'lender'].includes(pending)) {
        // Slice 163 (G-NEW-3): the role update's error is checked
        // too — on failure the stash is kept so the retry re-applies it.
        const { error: roleError } = await supabase.from('profiles').update({ role: pending }).eq('id', id);
        if (roleError) throw roleError;
        localStorage.removeItem('ws_pending_role');
      }
      setProfileError('');
    } catch {
      setProfileError('Your profile was created, but your picked role could not be saved — tap to retry.');
      return;
    }
    // Slice 71: subscriber-referral attribution. A ?ref=<slug> seen on
    // any page is stashed as ws_ref; here it is resolved once and
    // written to this profile's referred_by — only while still empty,
    // and never to yourself. Best-effort: signup never fails over it.
    // Slice 145 (audit A25): /join stashes ?ref= under a DIFFERENT
    // key, ws_invite_ref, and nothing read it — invite-link
    // registrations got no attribution at all. Consume it here too
    // (ws_ref first, then ws_invite_ref); both keys are cleared
    // after one attempt so a stale slug is never reused.
    try {
      const ref = localStorage.getItem('ws_ref') || localStorage.getItem('ws_invite_ref');
      if (ref) {
        const { data } = await supabase.rpc('public_referrer_id', { p_slug: ref });
        const rid = (Array.isArray(data) ? data[0] : data) as string | null;
        if (rid && rid !== id) {
          await supabase.from('profiles').update({ referred_by: rid }).eq('id', id).is('referred_by', null);
        }
        localStorage.removeItem('ws_ref');
        localStorage.removeItem('ws_invite_ref');
      }
    } catch { /* attribution skipped; nothing else depends on it */ }
  };

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      const u = data.session?.user;
      setUserEmail(u?.email ?? null);
      onUser(u?.id ?? null, u?.email ?? null);
      if (u) void ensureProfile(u.id, u.email ?? null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      const u = session?.user;
      setUserEmail(u?.email ?? null);
      onUser(u?.id ?? null, u?.email ?? null);
      if (u) void ensureProfile(u.id, u.email ?? null);
    });
    return () => sub.subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!supabaseConfigured || !supabase) {
    return (
      <section style={{ background: '#422006', padding: 16, borderRadius: 12 }}>
        <strong>Sign-in not available yet — Supabase is not configured.</strong>
        <p style={{ fontSize: 13 }}>
          Set NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY, run
          the database migrations in that project, and this panel will offer
          email/password sign-in. No sign-in is faked here.
        </p>
      </section>
    );
  }

  if (userEmail) {
    return (
      <section style={{ background: '#052e16', padding: 16, borderRadius: 12 }}>
        <strong>Signed in as {userEmail}</strong>
        {userEmail === 'thefeetwashers@gmail.com' && <span> — owner/admin account</span>}
        <button style={{ marginLeft: 12 }} onClick={async () => { await supabase.auth.signOut(); }}>Sign out</button>
        {profileError && (
          <p style={{ fontSize: 13, color: '#f87171', margin: '10px 0 0' }}>
            {profileError}{' '}
            <button onClick={() => { const a = ensureArgsRef.current; if (a) void ensureProfile(a.id, a.email); }}>Retry</button>
          </p>
        )}
      </section>
    );
  }

  return (
    <section style={{ background: '#1e293b', padding: 16, borderRadius: 12 }}>
      <h2>Sign in</h2>
      {stashedRole && (
        <p style={{ fontSize: 13, color: '#cbd5e1', margin: '0 0 10px' }}>
          Joining as: {ROLE_LABELS[stashedRole] || stashedRole} (picked on the Join page) — change it here if that&apos;s wrong.
        </p>
      )}
      <input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} style={{ marginRight: 8 }} />
      <input placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} style={{ marginRight: 8 }} />
      <label style={{ fontSize: 13, marginRight: 8 }}>
        I am a:{' '}
        <select value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="wholesaler">Wholesaler</option>
          <option value="buyer">Cash Buyer</option>
          <option value="seller">Property owner</option>
          <option value="title">Title Company</option>
          <option value="referrer">Referrer — earn $1,000 per closed referral</option>
          <option value="lender">Capital &amp; Lending Partner</option>
        </select>
      </label>
      <button onClick={async () => {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        setMessage(error ? error.message : '');
      }}>Sign in</button>{' '}
      <button onClick={async () => {
        try { localStorage.setItem('ws_pending_role', role); } catch { /* ignore */ }
        const { error } = await supabase.auth.signUp({ email, password });
        setMessage(error ? error.message : 'Check your email to confirm, if confirmation is enabled.');
      }}>Create account</button>
      {message && <p style={{ fontSize: 13, color: '#f87171' }}>{message}</p>}
      {profileError && (
        <p style={{ fontSize: 13, color: '#f87171' }}>
          {profileError}{' '}
          <button onClick={() => { const a = ensureArgsRef.current; if (a) void ensureProfile(a.id, a.email); }}>Retry</button>
        </p>
      )}
      <p style={{ fontSize: 12, color: '#94a3b8' }}>
        Owner account is thefeetwashers@gmail.com.
      </p>
    </section>
  );
}
