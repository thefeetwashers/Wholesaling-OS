'use client';

import { useEffect, useState } from 'react';
import { supabaseConfigured } from '../lib/supabase';
import { loadLeads, saveLead, updateLead, updateLeadFields, deleteLead, leadsToCsv, isOutOfStateOwner, estimatedEquity, rentFlag, type Lead, type LeadStatus, LEAD_STATUSES } from '../lib/leads';
import LeadLetter from './LeadLetter';
import ScreenGuard from './ScreenGuard';
import { DISTRESS_TAGS, loadAllTags, sortCallQueue, type DistressTagRow } from '../lib/distress';
import { DISTRESS_TAGS as IMPORTER_DISTRESS_TAGS } from './CsvLeadImporter';
import type { ContractPrefill } from './WholesaleContractGenerator';
import { courtesyHold } from '../lib/courtesy';
import ResearchLinks from './ResearchLinks';
import LeadTags from './LeadTags';
import LeadPhotos from './LeadPhotos';
import ConsentPassport from './ConsentPassport';
import RollCheck from './RollCheck';
import LeadOfferTracker from './LeadOfferTracker';
import GoogleSkipTraceModal from './GoogleSkipTraceModal';
import PublishDealButton from './PublishDealButton';
import MyPublishedDeals from './MyPublishedDeals';

const EMPTY: Lead = { property_address: '', status: 'new' };

export default function Leads({ userId, userEmail, onLeads, onDraftContract }: { userId: string | null; userEmail?: string | null; onLeads: (leads: Lead[]) => void; onDraftContract?: (prefill: ContractPrefill) => void }) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [form, setForm] = useState<Lead>(EMPTY);
  const [filter, setFilter] = useState<string>('all');
  const [mode, setMode] = useState<'local' | 'synced'>('local');
  const [confirmId, setConfirmId] = useState<string>('');
  const [editingId, setEditingId] = useState<string>('');
  const [delMsg, setDelMsg] = useState<string>('');
  // Slice 129 — Google Lookup modal target (distressed + inbound
  // rows only). The save writes owner_phone/owner_email onto
  // public.leads via updateLeadFields — never to a distressed_leads
  // table, which does not exist.
  const [googleTarget, setGoogleTarget] = useState<Lead | null>(null);
  // Slice 42 — distress tags + the human call queue.
  const [tagsByLead, setTagsByLead] = useState<Record<string, DistressTagRow[]>>({});
  const [queueMode, setQueueMode] = useState(false);
  const [queueTag, setQueueTag] = useState<string>('any');

  const refreshTags = () => {
    if (userId && supabaseConfigured) {
      loadAllTags(userId).then(setTagsByLead).catch(() => {});
    }
  };

  useEffect(() => {
    if (userId && supabaseConfigured) {
      loadLeads(userId).then((rows) => {
        if (rows) { setLeads(rows); setMode('synced'); onLeads(rows); }
      }).catch(() => {});
      refreshTags();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const onContactsChanged = (lead: Lead, phones: string[], emails: string[]) => {
    const next = leads.map((x) => (x === lead ? { ...x, phones, emails } : x));
    setLeads(next); onLeads(next);
  };

  // Slice 114 fix — a roll-check stamp refreshes this lead's notes
  // in the list immediately (same pattern as onContactsChanged), so
  // the Edit form cannot open on pre-check notes and overwrite the
  // stamp on save.
  const onLeadNotesChanged = (lead: Lead, notes: string) => {
    const next = leads.map((x) => (x === lead ? { ...x, notes } : x));
    setLeads(next); onLeads(next);
  };

  // Slice 125 — the Offer & Tracker panel saves seller status and
  // offer numbers; refresh the row in the list immediately so the
  // panel never shows stale numbers after a save.
  const onLeadChanged = (lead: Lead) => {
    const next = leads.map((x) => (x.id === lead.id ? lead : x));
    setLeads(next); onLeads(next);
  };

  const addLead = async () => {
    if (!form.property_address.trim()) return;
    // Slice 61 — the same form now edits: with an editing target it
    // updates that row instead of inserting a duplicate.
    if (editingId && userId && supabaseConfigured) {
      // Slice 62 fix (found by the Slice 61 live verification): cleared
      // numeric inputs become undefined, which the update serializer drops —
      // so the stored values survived "clearing". On edit, an emptied
      // numeric field must be sent as null so the database actually clears.
      const editForm: Lead = {
        ...form,
        year_built: form.year_built ?? null,
        assessed_value: form.assessed_value ?? null,
        liens_amount: form.liens_amount ?? null,
        monthly_rent: form.monthly_rent ?? null,
        asking_price: form.asking_price ?? null,
      } as Lead;
      const row = await updateLead(userId, { ...editForm, id: editingId }).catch(() => null);
      if (row) {
        const next = leads.map((x) => (x.id === editingId ? row : x));
        setLeads(next); onLeads(next);
      }
      setForm(EMPTY); setEditingId('');
      return;
    }
    let saved: Lead = { ...form, id: `local-${Date.now()}` };
    if (userId && supabaseConfigured) {
      const row = await saveLead(userId, form).catch(() => null);
      if (row) saved = row;
    }
    const next = [saved, ...leads];
    setLeads(next); onLeads(next); setForm(EMPTY);
  };

  const startEdit = (lead: Lead) => {
    setForm({ ...lead });
    setEditingId(lead.id || '');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Slice 33 — two-step delete: the button arms a confirm on that row
  // only; confirming removes the row from Supabase (synced mode) and
  // from the list either way. No silent one-click destruction.
  const removeLead = async (lead: Lead) => {
    setDelMsg('');
    try {
      if (userId && supabaseConfigured && lead.id && !lead.id.startsWith('local-')) {
        await deleteLead(userId, lead.id);
      }
      const next = leads.filter((x) => x !== lead);
      setLeads(next); onLeads(next);
      setConfirmId('');
      setDelMsg(`Deleted: ${lead.property_address}`);
    } catch (e) {
      setDelMsg(`Could not delete ${lead.property_address}: ${(e as { message?: string })?.message || 'unknown error'}`);
    }
  };

  const todayISO = new Date().toISOString().slice(0, 10);
  // Slice 127 — two extra filters ride the same dropdown: Probate
  // Linked (the ?case= tag landed on the lead) and Step-1 Partial
  // (the seller finished step 1 but not step 2). The row already
  // rendered "Partial — step 1 only"; that wording is kept.
  let shown = leads;
  if (filter === 'probate') shown = leads.filter((l) => !!l.probate_case_number);
  else if (filter === 'partial') shown = leads.filter((l) => l.is_partial === true);
  else if (filter === 'aged100') shown = leads.filter((l) => l.created_at != null && Date.now() - new Date(l.created_at).getTime() >= 100 * 86400000);
  else if (filter.startsWith('distress:')) shown = leads.filter((l) => l.distress_tag === filter.slice('distress:'.length));
  else if (filter !== 'all') shown = leads.filter((l) => l.status === filter);
  let queueHeldBack = 0;
  if (queueMode) {
    shown = shown.filter((l) => {
      const ts = tagsByLead[l.id || ''] || [];
      return ts.length > 0 && (queueTag === 'any' || ts.some((t) => t.tag === queueTag));
    });
    // Slice 115 — courtesy holds stay OUT of the call queue while
    // they run, and the held-back count is stated, never silent.
    const beforeHold = shown.length;
    shown = shown.filter((l) => !courtesyHold(tagsByLead[l.id || ''] || [], todayISO));
    queueHeldBack = beforeHold - shown.length;
    shown = sortCallQueue(shown, tagsByLead, todayISO);
  }

  const downloadCsv = () => {
    const blob = new Blob([leadsToCsv(leads)], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'wholesalingos-leads.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section style={{ background: '#1e293b', padding: 20, borderRadius: 12, marginTop: 24 }}>
      <h2>Leads — Lead CRM</h2>
      <p style={{ fontSize: 13, color: '#94a3b8' }}>
        Mode: {mode === 'synced' ? 'Synced to Supabase (your rows only, RLS)' : 'Local only — Supabase not configured or not signed in, so these leads live in this browser session only and will NOT sync yet.'}
        {' '}No leads are seeded. CSV export includes only leads you entered.
      </p>
      {/* Slice 133 — the wholesaler's own published deals live
          here, in the Leads view where deals are published from:
          status badge + changer + Copy Deal & Open OBL per deal. */}
      {userId && <MyPublishedDeals userId={userId} />}
      <div style={{ display: 'grid', gap: 8, maxWidth: 520 }}>
        <input placeholder="Property address *" value={form.property_address} onChange={(e) => setForm({ ...form, property_address: e.target.value })} />
        <input placeholder="City" value={form.city || ''} onChange={(e) => setForm({ ...form, city: e.target.value })} />
        <input placeholder="State" value={form.state || ''} onChange={(e) => setForm({ ...form, state: e.target.value })} />
        <input placeholder="ZIP" value={form.zip || ''} onChange={(e) => setForm({ ...form, zip: e.target.value })} />
        <input placeholder="County" value={form.county || ''} onChange={(e) => setForm({ ...form, county: e.target.value })} />
        <input placeholder="Owner name" value={form.owner_name || ''} onChange={(e) => setForm({ ...form, owner_name: e.target.value })} />
        <input placeholder="Parcel / APN (from the county appraiser)" value={form.parcel_id || ''} onChange={(e) => setForm({ ...form, parcel_id: e.target.value })} />
        <input placeholder="Year built" type="number" value={form.year_built ?? ''} onChange={(e) => setForm({ ...form, year_built: e.target.value === '' ? undefined : Number(e.target.value) })} />
        <input placeholder="Owner mailing address" value={form.mailing_address || ''} onChange={(e) => setForm({ ...form, mailing_address: e.target.value })} />
        <input placeholder="Mailing city" value={form.mailing_city || ''} onChange={(e) => setForm({ ...form, mailing_city: e.target.value })} />
        <input placeholder="Mailing state (e.g. NY)" value={form.mailing_state || ''} onChange={(e) => setForm({ ...form, mailing_state: e.target.value })} />
        <input placeholder="Mailing ZIP" value={form.mailing_zip || ''} onChange={(e) => setForm({ ...form, mailing_zip: e.target.value })} />
        <input placeholder="Assessed value (county figure)" type="number" value={form.assessed_value ?? ''} onChange={(e) => setForm({ ...form, assessed_value: e.target.value === '' ? undefined : Number(e.target.value) })} />
        <input placeholder="Total liens / mortgage balance" type="number" value={form.liens_amount ?? ''} onChange={(e) => setForm({ ...form, liens_amount: e.target.value === '' ? undefined : Number(e.target.value) })} />
        <input placeholder="Monthly rent (if rented)" type="number" value={form.monthly_rent ?? ''} onChange={(e) => setForm({ ...form, monthly_rent: e.target.value === '' ? undefined : Number(e.target.value) })} />
        <input placeholder="Asking price (if listed)" type="number" value={form.asking_price ?? ''} onChange={(e) => setForm({ ...form, asking_price: e.target.value === '' ? undefined : Number(e.target.value) })} />
        <input placeholder="List source (e.g. driving for dollars)" value={form.list_source || ''} onChange={(e) => setForm({ ...form, list_source: e.target.value })} />
        <input type="date" value={form.follow_up_date || ''} onChange={(e) => setForm({ ...form, follow_up_date: e.target.value })} />
        <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as LeadStatus })}>
          {LEAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <textarea placeholder="Notes" value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        <button onClick={addLead}>{editingId ? 'Save changes' : 'Add lead'}</button>
        {editingId && <button onClick={() => { setForm(EMPTY); setEditingId(''); }}>Cancel edit</button>}
        {editingId && <span style={{ fontSize: 13, color: '#fbbf24' }}>Editing: {form.property_address}</span>}
      </div>

      <div style={{ marginTop: 16 }}>
        <label>Filter: <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All</option>
          <option value="probate">Probate Linked</option>
          <option value="partial">Step-1 Partial</option>
          <option value="aged100">100+ days old</option>
          {IMPORTER_DISTRESS_TAGS.map((t) => <option key={t.value} value={`distress:${t.value}`}>Distress: {t.label}</option>)}
          {LEAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select></label>{' '}
        <button onClick={downloadCsv} disabled={leads.length === 0}>Export CSV ({leads.length})</button>
      </div>

      <div style={{ marginTop: 8 }}>
        <label>
          <input type="checkbox" checked={queueMode} onChange={(e) => setQueueMode(e.target.checked)} />{' '}
          Call queue — tagged leads only, in follow-up order
        </label>
        {queueMode && (
          <>{' '}
            <select value={queueTag} onChange={(e) => setQueueTag(e.target.value)}>
              <option value="any">Any tag</option>
              {DISTRESS_TAGS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
            <span style={{ fontSize: 12.5, color: '#94a3b8' }}> Overdue follow-ups first. You make the calls — the Comms Center checks consent and the blocklist before any channel opens.</span>
            {queueHeldBack > 0 && (
              <span style={{ fontSize: 12.5, color: '#fbbf24' }}> 🤝 {queueHeldBack} {queueHeldBack === 1 ? 'lead' : 'leads'} held back by courtesy holds — {queueHeldBack === 1 ? 'it returns' : 'they return'} to the queue when the hold lifts.</span>
            )}
          </>
        )}
      </div>

      {delMsg && <p style={{ fontSize: 13 }}>{delMsg}</p>}
      {shown.length === 0 && <p>No leads yet. Add your first lead above.</p>}
      <ScreenGuard email={userEmail || ''}>
      <ul>
        {shown.map((l) => (
          <li key={l.id || l.property_address}>
            <strong>{l.property_address}</strong> {l.city ? `— ${l.city}, ${l.state || ''} ${l.zip || ''}` : ''}
            {' '}· {l.status}
            {l.is_partial ? <span style={{ color: '#fbbf24' }}> · ⚠️ Partial — step 1 only</span> : ''}
            {l.probate_case_number ? <span style={{ color: '#4ade80' }}> · 📁 Probate #{l.probate_case_number}</span> : ''}
            {!l.property_address?.trim() ? <span style={{ color: '#fbbf24' }}> · ⚠️ Address needed — Clerk case lookup → appraiser mailing address</span> : ''}
            {l.property_type ? ` · ${l.property_type}` : ''}
            {l.condition ? ` · ${l.condition}` : ''}
            {l.occupancy ? ` · ${l.occupancy}` : ''}
            {l.timeline ? ` · ${l.timeline}` : ''}
            {l.follow_up_date ? ` · follow-up ${l.follow_up_date}` : ''}
            {l.owner_name ? ` · owner: ${l.owner_name}` : ''}
            {l.list_source ? ` · source: ${l.list_source}` : ''}
            {l.parcel_id ? ` · parcel: ${l.parcel_id}` : ''}
            {l.year_built ? ` · built ${l.year_built}` : ''}
            {isOutOfStateOwner(l) ? ' · 📬 out-of-state owner' : ''}
            {(() => { const eq = estimatedEquity(l); return eq ? ` · equity ≈ $${eq.equity.toLocaleString()} (${eq.pct}% of assessed)${eq.pct < 30 ? ' · ⚠️ thin equity — verify before spending' : ''}` : ''; })()}
            {(() => { const rf = rentFlag(l); return rf ? ` · rent $${Number(l.monthly_rent).toLocaleString()}/mo = ${rf.pct.toFixed(2)}% of asking${rf.clears ? ' · ✓ clears the 1% rule' : ' · under the 1% rule'}` : ''; })()}
            {(() => { const h = courtesyHold(tagsByLead[l.id || ''] || [], todayISO); return h ? <span style={{ color: '#fbbf24' }}> · 🤝 courtesy hold until {h.until}</span> : null; })()}
            <ResearchLinks
              lead={l}
              userId={userId && mode === 'synced' ? userId : null}
              onNotesChanged={(notes) => onLeadNotesChanged(l, notes)}
            />
            {userId && mode === 'synced' && l.id && !l.id.startsWith('local-') && (
              <LeadTags userId={userId} lead={l} tags={tagsByLead[l.id] || []}
                onTagsChanged={refreshTags} onContactsChanged={onContactsChanged} />
            )}
            {userId && mode === 'synced' && l.id && !l.id.startsWith('local-') && (
              <LeadPhotos userId={userId} lead={l} />
            )}
            {userId && mode === 'synced' && l.id && !l.id.startsWith('local-') && (
              <ConsentPassport userId={userId} lead={l} />
            )}
            {userId && mode === 'synced' && l.id && !l.id.startsWith('local-') && (
              <RollCheck userId={userId} lead={l} onStamped={(notes) => onLeadNotesChanged(l, notes)} />
            )}
            {userId && mode === 'synced' && l.id && !l.id.startsWith('local-') &&
              (l.list_source === 'Seller landing page' || l.list_source === 'Seller page voice intake') && (
              <LeadOfferTracker userId={userId} lead={l} onLeadChanged={onLeadChanged} />
            )}
            {' '}
            {userId && mode === 'synced' && l.id && !l.id.startsWith('local-') &&
              (l.distress_tag || l.list_source === 'Seller landing page' || l.list_source === 'Seller page voice intake') && (
              <button onClick={() => setGoogleTarget(l)}>🔎 Google Lookup</button>
            )}{' '}
            {userId && mode === 'synced' && l.id && !l.id.startsWith('local-') && (
              <button onClick={() => startEdit(l)}>Edit</button>
            )}{' '}
            {userId && mode === 'synced' && l.id && !l.id.startsWith('local-') && (
              <PublishDealButton lead={l} userId={userId} />
            )}{' '}
            {onDraftContract && (
              <button onClick={() => onDraftContract({
                sellerName: l.owner_name || '',
                propertyAddress: l.property_address,
                city: l.city || '',
                county: l.county || '',
                parcelId: l.parcel_id || '',
                probateCaseNumber: l.probate_case_number || '',
                isProbate: !!l.probate_case_number,
                // Purchase price comes from the wholesaler's own
                // entered offer_amount ONLY when set — never from
                // MAO (a ceiling, not the price). There is no
                // stored assignment fee on a lead; the wholesaler
                // types it in the generator.
                purchasePrice: l.offer_amount ?? null,
              })}>Draft Contract</button>
            )}{' '}
            <LeadLetter lead={l} tags={tagsByLead[l.id || ''] || []} />{' '}
            {confirmId === (l.id || l.property_address) ? (
              <>
                <button onClick={() => removeLead(l)}>Confirm delete</button>{' '}
                <button onClick={() => setConfirmId('')}>Cancel</button>
              </>
            ) : (
              <button onClick={() => setConfirmId(l.id || l.property_address)}>Delete</button>
            )}
          </li>
        ))}
      </ul>
      {googleTarget && userId && (
        <GoogleSkipTraceModal
          target={{ kind: 'lead', leadId: googleTarget.id || '' }}
          ownerName={googleTarget.owner_name || ''}
          propertyAddress={googleTarget.property_address || ''}
          cityState={googleTarget.county || ''}
          currentPhone={googleTarget.owner_phone || null}
          currentEmail={googleTarget.owner_email || null}
          onSave={async (phone, email) => {
            await updateLeadFields(userId, googleTarget.id || '', { owner_phone: phone, owner_email: email });
            const next = leads.map((x) => (x === googleTarget ? { ...x, owner_phone: phone, owner_email: email } : x));
            setLeads(next);
            onLeads(next);
          }}
          onClose={() => setGoogleTarget(null)}
        />
      )}
      </ScreenGuard>
    </section>
  );
}
