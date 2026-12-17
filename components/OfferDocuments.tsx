'use client';

// Slice 151 — Under Contract Kit: the papers for one acquisition
// offer, generated from the offer row itself.
//
// Three documents, all DRAFTS, all built ONLY from what the
// wholesaler typed on this offer (plus their own profile name):
//   * Purchase & Sale Agreement (DRAFT) — seller = the offer's
//     lead_name, buyer = the signed-in wholesaler's own profile
//     company or full name, contract price = offer_amount.
//     Earnest money and the closing date are BLANK lines — this
//     kit never fills in an earnest-money amount or a date the
//     wholesaler did not type.
//   * Assignment of Contract (DRAFT) — assignor = the
//     wholesaler, assignee = a blank line for the end buyer,
//     assignment fee = target_assignment_fee, and the total
//     price to the assignee shown ONLY when both numbers exist
//     (lib/deal-pricing buyerTotal).
//   * Realtor cover note (DRAFT) — only when the offer carries
//     a realtor name or email. Copyable text with a Copy button,
//     and (Slice 177) a real Send button when a realtor email
//     is saved on the offer: the note is rebuilt on the server
//     from this stored offer and sent through the wholesaler's
//     OWN email provider keys (app/api/document-send) — never
//     a shared account, and a send is claimed only when the
//     provider accepted it. Copy stays as the fallback.
//
// The document pattern is the platform's existing one (Slice
// 128 WholesaleContractGenerator): a plain-text document in a
// printable area, @media print visibility CSS, window.print(),
// and Print DISABLED with the reason shown until the required
// numbers are typed. Nothing is stored in any table — each
// document is generated from the offer row every time it is
// opened. These drafts are not legal advice and are never
// described as attorney-reviewed.

import { useEffect, useState } from 'react';
import { supabase, supabaseConfigured } from '../lib/supabase';
import { setAcquisitionOfferStatus, type AcquisitionOffer } from '../lib/acquisition-offers';
import {
  buildAssignmentContract,
  buildPurchaseAgreement,
  buildRealtorNote,
  cleanOfferText as clean,
} from '../lib/offer-documents';
import { documentEmailConfigured, sendDocumentEmail, DOCUMENT_PROVIDER_LABELS } from '../lib/document-send';
import { CONTRACT_CHECKLISTS, buildChecklistText } from '../lib/creative-finance';
import { buildClausePacketText, buildIntakeSheetText, buildVettingChecklistText, buildAssignmentDisclosureText, buildDisbursementInstructionText, buildFeeCollectionChecklistText } from '../lib/creative-finance-kit';

type DocTab =
  | 'agreement'
  | 'assignment'
  | 'note'
  | 'checklist-subto'
  | 'checklist-sellerfin'
  | 'clauses'
  | 'intake'
  | 'vetting'
  | 'disclosure'
  | 'disbursement'
  | 'feechecklist';

export default function OfferDocuments({
  offer,
  userId,
  onOfferUpdated,
}: {
  offer: AcquisitionOffer;
  userId: string;
  onOfferUpdated?: (row: AcquisitionOffer) => void;
}) {
  const [tab, setTab] = useState<DocTab>('agreement');
  // The wholesaler's own name for the buyer / assignor line:
  // their profiles company first, then their full name, else a
  // blank line. Never invented, never anyone else's.
  const [buyerName, setBuyerName] = useState<string | null>(null);
  const [printMsg, setPrintMsg] = useState('');
  const [copyMsg, setCopyMsg] = useState('');
  // Slice 177 — the note's in-portal send: whether the caller's
  // own email provider is keyed for document sends (null = not
  // checked yet / could not be checked), plus the send state.
  const [emailCfg, setEmailCfg] = useState<boolean | null>(null);
  const [sending, setSending] = useState(false);
  const [sendMsg, setSendMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    documentEmailConfigured().then((v) => { if (!cancelled) setEmailCfg(v); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!supabaseConfigured || !supabase) {
        if (!cancelled) setBuyerName('');
        return;
      }
      const { data } = await supabase
        .from('profiles')
        .select('company, full_name')
        .eq('id', userId)
        .maybeSingle();
      if (cancelled) return;
      const d = (data || {}) as Record<string, unknown>;
      const company = typeof d.company === 'string' ? d.company.trim() : '';
      const fullName = typeof d.full_name === 'string' ? d.full_name.trim() : '';
      setBuyerName(company || fullName);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const name = buyerName ?? '';
  const hasRealtor = !!(clean(offer.realtor_name) || clean(offer.realtor_email));
  const priceMissing = offer.offer_amount == null;
  const feeMissing = offer.target_assignment_fee == null;

  const agreementReason = 'Type your contract price on the offer first';
  const assignmentReason =
    priceMissing && feeMissing
      ? 'Type your contract price and your assignment fee on the offer first'
      : priceMissing
        ? agreementReason
        : 'Type your assignment fee on the offer first';
  const activeReason =
    tab === 'agreement'
      ? priceMissing
        ? agreementReason
        : ''
      : tab === 'assignment'
        ? priceMissing || feeMissing
          ? assignmentReason
          : ''
        : '';
  // Slice 179 — the two creative-finance checklists need no
  // typed numbers, so Print is never gated on their tabs.
  const printBlocked = activeReason !== '';

  const printId = `offer-docs-print-${offer.id || 'new'}`;
  const docText =
    tab === 'agreement'
      ? buildPurchaseAgreement(offer, name)
      : tab === 'assignment'
        ? buildAssignmentContract(offer, name)
        : tab === 'checklist-subto'
          ? buildChecklistText(CONTRACT_CHECKLISTS[0])
          : tab === 'checklist-sellerfin'
            ? buildChecklistText(CONTRACT_CHECKLISTS[1])
            : tab === 'clauses'
              ? buildClausePacketText()
              : tab === 'intake'
                ? buildIntakeSheetText()
                : tab === 'vetting'
                  ? buildVettingChecklistText()
                  : tab === 'disclosure'
                    ? buildAssignmentDisclosureText()
                    : tab === 'disbursement'
                      ? buildDisbursementInstructionText()
                      : tab === 'feechecklist'
                        ? buildFeeCollectionChecklistText()
                        : '';
  const noteText = buildRealtorNote(offer, name);

  function printDoc() {
    if (printBlocked) {
      setPrintMsg(activeReason);
      return;
    }
    setPrintMsg('');
    window.print();
  }

  async function copyNote() {
    try {
      await navigator.clipboard.writeText(noteText);
      setCopyMsg('Copied — paste it into your own email and send it from there.');
    } catch {
      setCopyMsg('Copy did not work in this browser — select the note text above and copy it by hand.');
    }
  }

  // Slice 177 — send the note from inside the portal. The
  // server rebuilds this exact note from the stored offer and
  // sends it to the realtor email saved on the offer, through
  // the wholesaler's own email provider. Only a confirmed send
  // moves a draft offer to Sent — through the same owner-fenced
  // status write the desk's own status control uses.
  async function sendNote() {
    if (!offer.id || sending) return;
    setSending(true);
    setSendMsg('');
    const result = await sendDocumentEmail({ kind: 'acquisition_offer_note', recordId: offer.id });
    if (!result.ok) {
      setSendMsg(`Not sent: ${result.error || 'the send did not complete.'}`);
      setSending(false);
      return;
    }
    const provider = result.provider ? DOCUMENT_PROVIDER_LABELS[result.provider] || result.provider : 'your email provider';
    let msg = `Sent to ${result.to || clean(offer.realtor_email)} through your own ${provider} account. The realtor's reply will land in that account's inbox — replies do not come back into this page.`;
    if ((offer.status || 'draft') === 'draft') {
      try {
        const updated = await setAcquisitionOfferStatus(userId, offer.id, 'sent');
        onOfferUpdated?.(updated);
        msg += ' This offer is now marked Sent.';
      } catch {
        msg += ' The email went out, but the offer could not be marked Sent — set its status above so your records match.';
      }
    }
    setSendMsg(msg);
    setSending(false);
  }

  const tabBtn = (active: boolean): React.CSSProperties => ({
    padding: '7px 12px',
    borderRadius: 999,
    border: active ? '2px solid #0f172a' : '1px solid #cbd5e1',
    background: active ? '#0f172a' : '#fff',
    color: active ? '#fff' : '#0f172a',
    fontWeight: 700,
    cursor: 'pointer',
    fontSize: 12.5,
  });

  return (
    <div style={{ borderTop: '1px solid #e2e8f0', marginTop: 12, paddingTop: 12 }}>
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #${printId}, #${printId} * { visibility: visible !important; }
          #${printId} { position: absolute; left: 0; top: 0; width: 100%; }
        }
      `}</style>
      <h4 style={{ fontSize: 15, margin: '0 0 4px' }}>Under Contract Kit — papers for this offer</h4>
      <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 10px' }}>
        Drafts generated from this offer&apos;s own numbers each time you open them — nothing is stored. The two
        contracts are never sent from here; the realtor cover note can be, through your own email provider, from
        its own tab below. Blank lines stay blank: earnest money, dates, and the end buyer are filled in by
        hand when they are real. These drafts are not legal advice — have your own attorney or title company
        review before signing or relying on them. Two tabs are Florida checklists for a Subject-To or a
        Seller Financing structure — checklists for working with your own Florida real estate attorney. The
        platform does not draft the addenda, notes, or mortgages on those lists. The final three tabs are the
        Creative Finance Execution Kit: clause templates with blank fields for your attorney to adapt and
        approve (never filled in by the platform), a blank seller intake sheet, and the partner vetting
        checklist. Printing is the only action those tabs offer. The last three tabs are the Slice 181
        fee-collection papers: the Florida Written Assignment &amp; Equitable Interest Disclosure (blanks
        only, under the same attorney header), the Title Company Disbursement Instruction Sheet (every
        amount a blank — this platform sets no fee and no earnest-money amount), and the Collecting Your
        Fee checklist, which points back at the Assignment of Contract draft above rather than replacing it.
      </p>
      {buyerName === '' && (
        <p style={{ fontSize: 12.5, color: '#92400e', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '8px 10px', margin: '0 0 10px' }}>
          Your company and name are blank on your profile, so the buyer line in these drafts stays blank too. Add
          them on your profile and they fill in here — they are never filled in with anyone else&apos;s details.
        </p>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <button type="button" style={tabBtn(tab === 'agreement')} onClick={() => setTab('agreement')}>
          Purchase &amp; Sale Agreement (DRAFT)
        </button>
        <button type="button" style={tabBtn(tab === 'assignment')} onClick={() => setTab('assignment')}>
          Assignment of Contract (DRAFT)
        </button>
        <button type="button" style={tabBtn(tab === 'note')} onClick={() => setTab('note')}>
          Realtor cover note
        </button>
        <button type="button" style={tabBtn(tab === 'checklist-subto')} onClick={() => setTab('checklist-subto')}>
          Subject-To checklist
        </button>
        <button type="button" style={tabBtn(tab === 'checklist-sellerfin')} onClick={() => setTab('checklist-sellerfin')}>
          Seller Financing checklist
        </button>
        <button type="button" style={tabBtn(tab === 'clauses')} onClick={() => setTab('clauses')}>
          Creative clause templates
        </button>
        <button type="button" style={tabBtn(tab === 'intake')} onClick={() => setTab('intake')}>
          Seller intake sheet
        </button>
        <button type="button" style={tabBtn(tab === 'vetting')} onClick={() => setTab('vetting')}>
          Partner vetting checklist
        </button>
        <button type="button" style={tabBtn(tab === 'disclosure')} onClick={() => setTab('disclosure')}>
          Assignment disclosure (FL)
        </button>
        <button type="button" style={tabBtn(tab === 'disbursement')} onClick={() => setTab('disbursement')}>
          Disbursement instruction sheet
        </button>
        <button type="button" style={tabBtn(tab === 'feechecklist')} onClick={() => setTab('feechecklist')}>
          Collecting your fee — checklist
        </button>
      </div>

      {tab === 'note' ? (
        !hasRealtor ? (
          <p style={{ fontSize: 13, color: '#475569', margin: 0 }}>
            No realtor on this offer — this note appears when a listing realtor is saved on the offer.
          </p>
        ) : (
          <>
            <p style={{ fontSize: 12.5, color: '#475569', margin: '0 0 8px' }}>
              To: {clean(offer.realtor_name) || 'the listing realtor'}
              {clean(offer.realtor_email) ? ` <${clean(offer.realtor_email)}>` : ''}
            </p>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 16, background: '#fff', color: '#0f172a' }}>
              <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 13, lineHeight: 1.6, margin: 0 }}>{noteText}</pre>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 10 }}>
              <button
                type="button"
                onClick={copyNote}
                style={{ padding: '8px 16px', borderRadius: 6, border: '1px solid #0f172a', background: '#fff', color: '#0f172a', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
              >
                Copy the note
              </button>
              {clean(offer.realtor_email) ? (
                emailCfg === false ? (
                  <span style={{ fontSize: 12.5, color: '#475569' }}>
                    Sending from inside the portal runs on your own email provider — connect Resend, SendGrid,
                    or SES in My Providers and this note can be sent from here. Until then, copy it and send
                    it from your own email.
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={sendNote}
                    disabled={sending || !offer.id}
                    style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#0f172a', color: '#fff', fontWeight: 700, cursor: sending ? 'wait' : 'pointer', fontSize: 13 }}
                  >
                    {sending ? 'Sending…' : `Send this note to ${clean(offer.realtor_email)}`}
                  </button>
                )
              ) : (
                <span style={{ fontSize: 12.5, color: '#475569' }}>
                  Add the listing realtor&apos;s email on this offer and this note can be sent from here,
                  through your own email provider. Copy works either way.
                </span>
              )}
            </div>
            {copyMsg && <p style={{ fontSize: 12.5, color: '#0f766e', margin: '8px 0 0' }}>{copyMsg}</p>}
            {sendMsg && <p style={{ fontSize: 12.5, color: '#0f766e', margin: '8px 0 0' }}>{sendMsg}</p>}
          </>
        )
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 10 }}>
            <button
              type="button"
              onClick={printDoc}
              disabled={printBlocked}
              title={printBlocked ? activeReason : 'Print this document'}
              style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#0f172a', color: '#fff', fontWeight: 700, cursor: printBlocked ? 'not-allowed' : 'pointer', opacity: printBlocked ? 0.5 : 1, fontSize: 13 }}
            >
              Print / save as PDF
            </button>
            {printBlocked && <span style={{ fontSize: 12.5, color: '#b91c1c' }}>{activeReason}.</span>}
          </div>
          {printMsg && <p style={{ fontSize: 12.5, color: '#b91c1c', margin: '0 0 8px' }}>{printMsg}</p>}
          <div id={printId} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 20, background: '#fff', color: '#0f172a' }}>
            <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 13, lineHeight: 1.6, margin: 0 }}>{docText}</pre>
          </div>
        </>
      )}
    </div>
  );
}
