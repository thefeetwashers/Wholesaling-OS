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
//     a realtor name or email. Copyable text with a Copy button.
//     There is NO send button and NO email integration here:
//     the wholesaler copies the note and sends it from their
//     own email, like every other outreach on this desk.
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
import type { AcquisitionOffer } from '../lib/acquisition-offers';
import { buyerTotal, money } from '../lib/deal-pricing';

const DRAFT_HEADER =
  'DRAFT — prepared by the buyer (wholesaler). This is not legal advice. Have your own attorney or title company review before signing or relying on it.';

const BLANK = '________________';

const clean = (v: string | null | undefined): string => (v || '').trim();

function propertyLine(offer: AcquisitionOffer): string {
  const street = clean(offer.property_address) || BLANK;
  const cityState = [clean(offer.city), clean(offer.state)].filter(Boolean).join(', ');
  const tail = [cityState, clean(offer.zip)].filter(Boolean).join(' ');
  return tail ? `${street}, ${tail}` : street;
}

function buildAgreement(offer: AcquisitionOffer, buyerName: string): string {
  const seller = clean(offer.lead_name) || BLANK;
  const buyer = buyerName || BLANK;
  const price = money(offer.offer_amount);
  const lines = [
    DRAFT_HEADER,
    '',
    'PURCHASE AND SALE AGREEMENT (DRAFT)',
    '',
    `This Purchase and Sale Agreement (the "Agreement") is made between ${seller} ("Seller") and ${buyer} ("Buyer").`,
    '',
    '1. Property. Seller agrees to sell, and Buyer agrees to buy, the property at:',
    `   ${propertyLine(offer)}`,
    '   together with the land and the buildings on it (the "Property").',
    '',
    price != null
      ? `2. Purchase price. The purchase price for the Property is ${price}, payable at closing.`
      : `2. Purchase price. The purchase price for the Property is $ ${BLANK}, payable at closing.`,
    '',
    `3. Earnest money. Buyer will deposit earnest money of $ ${BLANK} with the title company or escrow holder agreed by the parties.`,
    '',
    `4. Closing. Closing will take place on or before ${BLANK} (date), at a title company chosen by Buyer, unless the parties agree in writing to a different date or place.`,
    '',
    "5. Assignment. Buyer may assign this contract and all of Buyer's interest in it.",
    '',
    '6. Whole agreement. This document is the whole agreement between Seller and Buyer for the Property. Any change must be in writing and signed by both.',
    '',
    'Agreed and signed:',
    '',
    `Seller signature: ${BLANK}    Date: ${BLANK}`,
    `Buyer signature: ${BLANK}    Date: ${BLANK}`,
  ];
  return lines.join('\n');
}

function buildAssignment(offer: AcquisitionOffer, buyerName: string): string {
  const assignor = buyerName || BLANK;
  const seller = clean(offer.lead_name) || BLANK;
  const price = money(offer.offer_amount);
  const fee = money(offer.target_assignment_fee);
  const total = buyerTotal(offer);
  const lines = [
    DRAFT_HEADER,
    '',
    'ASSIGNMENT OF CONTRACT (DRAFT)',
    '',
    `This Assignment of Contract (the "Assignment") is made between ${assignor} ("Assignor") and ${BLANK} ("Assignee").`,
    '',
    `1. The contract. Assignor is the buyer under a Purchase and Sale Agreement with ${seller} for the property at:`,
    `   ${propertyLine(offer)}`,
    '   (that agreement is the "Contract").',
    '',
    "2. Assignment. Assignor assigns to Assignee all of Assignor's rights and interest in the Contract, and Assignee accepts the assignment and agrees to perform the buyer's duties under the Contract.",
    '',
    fee != null
      ? `3. Assignment fee. Assignee will pay Assignor an assignment fee of ${fee}, payable as the parties agree in writing.`
      : `3. Assignment fee. Assignee will pay Assignor an assignment fee of $ ${BLANK}, payable as the parties agree in writing.`,
  ];
  if (total != null) {
    lines.push(
      '',
      `4. Total price to Assignee. The total price Assignee pays for the Property is ${money(total)} — the contract price of ${price} under the Contract plus the assignment fee of ${fee} above.`
    );
  }
  lines.push(
    '',
    'Agreed and signed:',
    '',
    `Assignor signature: ${BLANK}    Date: ${BLANK}`,
    `Assignee signature: ${BLANK}    Date: ${BLANK}`
  );
  return lines.join('\n');
}

function buildRealtorNote(offer: AcquisitionOffer, buyerName: string): string {
  const realtor = clean(offer.realtor_name);
  const price = money(offer.offer_amount);
  const lines = [
    realtor ? `Hi ${realtor},` : 'Hello,',
    '',
    `I am ${buyerName || BLANK}. I buy investment properties, and I am writing about the property at ${propertyLine(offer)}.`,
    '',
  ];
  if (price != null) {
    lines.push(`I would like to offer ${price} for the property.`, '');
  }
  lines.push(
    'I have a short draft purchase contract ready to share for your seller\'s review. My contract is assignable, and I work with cash buyers and investment funds, so closing does not wait on a bank loan decision.',
    '',
    'If the number does not work for your seller, I welcome a counter — and a simple no is fine too. Thank you for your time.',
    '',
    buyerName || BLANK
  );
  return lines.join('\n');
}

type DocTab = 'agreement' | 'assignment' | 'note';

export default function OfferDocuments({ offer, userId }: { offer: AcquisitionOffer; userId: string }) {
  const [tab, setTab] = useState<DocTab>('agreement');
  // The wholesaler's own name for the buyer / assignor line:
  // their profiles company first, then their full name, else a
  // blank line. Never invented, never anyone else's.
  const [buyerName, setBuyerName] = useState<string | null>(null);
  const [printMsg, setPrintMsg] = useState('');
  const [copyMsg, setCopyMsg] = useState('');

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
  const printBlocked = activeReason !== '';

  const printId = `offer-docs-print-${offer.id || 'new'}`;
  const docText =
    tab === 'agreement' ? buildAgreement(offer, name) : tab === 'assignment' ? buildAssignment(offer, name) : '';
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
        Drafts generated from this offer&apos;s own numbers each time you open them — nothing is stored, and nothing
        here is sent to anyone. Blank lines stay blank: earnest money, dates, and the end buyer are filled in by
        hand when they are real. These drafts are not legal advice — have your own attorney or title company
        review before signing or relying on them.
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
                style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#0f172a', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
              >
                Copy the note
              </button>
              <span style={{ fontSize: 12.5, color: '#475569' }}>
                Copy this note and send it from your own email — this page never sends it for you.
              </span>
            </div>
            {copyMsg && <p style={{ fontSize: 12.5, color: '#0f766e', margin: '8px 0 0' }}>{copyMsg}</p>}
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
