// Slice 151 builders, extracted in Slice 177 — the Under
// Contract Kit's three documents for one acquisition offer,
// built ONLY from what the wholesaler typed on the offer (plus
// their own profile name):
//
//   * Purchase & Sale Agreement (DRAFT)
//   * Assignment of Contract (DRAFT)
//   * Realtor cover note (DRAFT)
//
// They live in lib (not in the component) since Slice 177 so the
// in-portal document send (app/api/document-send) builds the
// EXACT same note text server-side from the stored offer row —
// one builder, two callers, no drift and no client-supplied
// document text. These drafts are not legal advice and are never
// described as attorney-reviewed. Nothing here sends anything.

import type { AcquisitionOffer } from './acquisition-offers';
import { buyerTotal, money } from './deal-pricing';

export const OFFER_DRAFT_HEADER =
  'DRAFT — prepared by the buyer (wholesaler). This is not legal advice. Have your own attorney or title company review before signing or relying on it.';

export const OFFER_BLANK = '________________';

export const cleanOfferText = (v: string | null | undefined): string => (v || '').trim();

export function offerPropertyLine(offer: AcquisitionOffer): string {
  const street = cleanOfferText(offer.property_address) || OFFER_BLANK;
  const cityState = [cleanOfferText(offer.city), cleanOfferText(offer.state)].filter(Boolean).join(', ');
  const tail = [cityState, cleanOfferText(offer.zip)].filter(Boolean).join(' ');
  return tail ? `${street}, ${tail}` : street;
}

export function buildPurchaseAgreement(offer: AcquisitionOffer, buyerName: string): string {
  const seller = cleanOfferText(offer.lead_name) || OFFER_BLANK;
  const buyer = buyerName || OFFER_BLANK;
  const price = money(offer.offer_amount);
  const lines = [
    OFFER_DRAFT_HEADER,
    '',
    'PURCHASE AND SALE AGREEMENT (DRAFT)',
    '',
    `This Purchase and Sale Agreement (the "Agreement") is made between ${seller} ("Seller") and ${buyer} ("Buyer").`,
    '',
    '1. Property. Seller agrees to sell, and Buyer agrees to buy, the property at:',
    `   ${offerPropertyLine(offer)}`,
    '   together with the land and the buildings on it (the "Property").',
    '',
    price != null
      ? `2. Purchase price. The purchase price for the Property is ${price}, payable at closing.`
      : `2. Purchase price. The purchase price for the Property is $ ${OFFER_BLANK}, payable at closing.`,
    '',
    `3. Earnest money. Buyer will deposit earnest money of $ ${OFFER_BLANK} with the title company or escrow holder agreed by the parties.`,
    '',
    `4. Closing. Closing will take place on or before ${OFFER_BLANK} (date), at a title company chosen by Buyer, unless the parties agree in writing to a different date or place.`,
    '',
    "5. Assignment. Buyer may assign this contract and all of Buyer's interest in it.",
    '',
    '6. Whole agreement. This document is the whole agreement between Seller and Buyer for the Property. Any change must be in writing and signed by both.',
    '',
    'Agreed and signed:',
    '',
    `Seller signature: ${OFFER_BLANK}    Date: ${OFFER_BLANK}`,
    `Buyer signature: ${OFFER_BLANK}    Date: ${OFFER_BLANK}`,
  ];
  return lines.join('\n');
}

export function buildAssignmentContract(offer: AcquisitionOffer, buyerName: string): string {
  const assignor = buyerName || OFFER_BLANK;
  const seller = cleanOfferText(offer.lead_name) || OFFER_BLANK;
  const price = money(offer.offer_amount);
  const fee = money(offer.target_assignment_fee);
  const total = buyerTotal(offer);
  const lines = [
    OFFER_DRAFT_HEADER,
    '',
    'ASSIGNMENT OF CONTRACT (DRAFT)',
    '',
    `This Assignment of Contract (the "Assignment") is made between ${assignor} ("Assignor") and ${OFFER_BLANK} ("Assignee").`,
    '',
    `1. The contract. Assignor is the buyer under a Purchase and Sale Agreement with ${seller} for the property at:`,
    `   ${offerPropertyLine(offer)}`,
    '   (that agreement is the "Contract").',
    '',
    "2. Assignment. Assignor assigns to Assignee all of Assignor's rights and interest in the Contract, and Assignee accepts the assignment and agrees to perform the buyer's duties under the Contract.",
    '',
    fee != null
      ? `3. Assignment fee. Assignee will pay Assignor an assignment fee of ${fee}, payable as the parties agree in writing.`
      : `3. Assignment fee. Assignee will pay Assignor an assignment fee of $ ${OFFER_BLANK}, payable as the parties agree in writing.`,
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
    `Assignor signature: ${OFFER_BLANK}    Date: ${OFFER_BLANK}`,
    `Assignee signature: ${OFFER_BLANK}    Date: ${OFFER_BLANK}`
  );
  return lines.join('\n');
}

export function buildRealtorNote(offer: AcquisitionOffer, buyerName: string): string {
  const realtor = cleanOfferText(offer.realtor_name);
  const price = money(offer.offer_amount);
  const lines = [
    realtor ? `Hi ${realtor},` : 'Hello,',
    '',
    `I am ${buyerName || OFFER_BLANK}. I buy investment properties, and I am writing about the property at ${offerPropertyLine(offer)}.`,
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
    buyerName || OFFER_BLANK
  );
  return lines.join('\n');
}
