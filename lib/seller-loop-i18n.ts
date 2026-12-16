// Slice 174 — copy for the seller-loop surfaces added by this
// slice: the save-your-tracking-link card, the tracking-link
// recovery form on the storefront, the moving-advance panel on
// the tracker page, and the tracker's no-longer-worked notice.
// Kept apart from lib/storefront-i18n.ts so the Slice 125
// dictionary is untouched; the language set and the rules are the
// same — English / Español / Kreyòl Ayisyen, platform UI copy
// only, and the English text governs where anything differs.

import type { StorefrontLang } from './storefront-i18n';

export interface SellerLoopCopy {
  saveLinkTitle: string;
  saveLinkBody: string;
  copyLink: string;
  copied: string;
  copyFailed: string;
  finishLater: string;
  recoveryTitle: string;
  recoveryBody: string;
  recoveryLabel: string;
  recoveryPlaceholder: string;
  recoveryButton: string;
  recoverySearching: string;
  recoveryFound: string;
  recoveryFoundMultiple: string;
  recoveryNoMatch: string;
  recoveryUnavailable: string;
  advanceTitle: string;
  advanceBody: string;
  advanceAmount: string;
  advanceReason: string;
  advanceReasonPlaceholder: string;
  advanceSubmit: string;
  advanceSubmitting: string;
  advanceSent: string;
  advanceAmountRequired: string;
  advanceReasonRequired: string;
  advanceLoadError: string;
  advanceUnavailable: string;
  advanceNone: string;
  advanceYours: string;
  statusRequested: string;
  statusUnderReview: string;
  statusApproved: string;
  statusDeclined: string;
  statusRepaid: string;
  inactiveTitle: string;
  inactiveBody: string;
}

const EN: SellerLoopCopy = {
  saveLinkTitle: 'Save your tracking link',
  saveLinkBody: 'This is the private link for the submission you just made. Save it now — it is how you come back to see where your sale stands, with no account and no password.',
  copyLink: 'Copy tracking link',
  copied: 'Copied ✓',
  copyFailed: 'Copy did not work — select the link and copy it by hand.',
  finishLater: 'I’ll finish later',
  recoveryTitle: 'Get my tracking link',
  recoveryBody: 'Already submitted your property on this page and lost the link? Enter the email address or phone number you submitted with. If it matches a submission on this page, the tracking link appears here.',
  recoveryLabel: 'Email or phone',
  recoveryPlaceholder: 'Email or phone',
  recoveryButton: 'Find my link',
  recoverySearching: 'Searching…',
  recoveryFound: 'Your tracking link:',
  recoveryFoundMultiple: 'More than one submission matches that contact. Each private link is below, with its property address.',
  recoveryNoMatch: 'No match found for that email or phone.',
  recoveryUnavailable: 'Tracking-link recovery is not available right now. Please try again later.',
  advanceTitle: 'Request a moving advance',
  advanceBody: 'If you need moving money before closing, you can ask the operator to review a request. This is a request only — sending it does not promise or approve an advance, no money moves through this page, and any advance would be agreed separately and repaid out of closing proceeds.',
  advanceAmount: 'Amount requested ($)',
  advanceReason: 'Why do you need it?',
  advanceReasonPlaceholder: 'For example: moving truck, a deposit, or first month’s rent.',
  advanceSubmit: 'Send advance request',
  advanceSubmitting: 'Sending…',
  advanceSent: 'Your request was saved for the operator to review. Its status will appear on this page.',
  advanceAmountRequired: 'Enter the amount you are requesting.',
  advanceReasonRequired: 'Say briefly why you need the advance.',
  advanceLoadError: 'Your advance requests could not be loaded right now.',
  advanceUnavailable: 'Advance requests from this tracking link are not turned on yet — a database update is still needed. Your tracking page works; ask the company about an advance for now.',
  advanceNone: 'No advance request has been made from this tracking link yet.',
  advanceYours: 'Your advance requests',
  statusRequested: 'Received — waiting for review',
  statusUnderReview: 'Under review',
  statusApproved: 'Approved — the decision is recorded here. Any advance still has to be agreed separately; no money moved through this page.',
  statusDeclined: 'Declined — no advance was approved from this request.',
  statusRepaid: 'Marked repaid',
  inactiveTitle: 'This submission is no longer being worked',
  inactiveBody: 'The progress below is the last step it reached. It is not an active sale, and no closing is scheduled from it.',
};

const ES: SellerLoopCopy = {
  saveLinkTitle: 'Guarde su enlace de seguimiento',
  saveLinkBody: 'Este es el enlace privado de la solicitud que acaba de enviar. Guárdelo ahora — es así como usted vuelve para ver en qué punto está su venta, sin cuenta y sin contraseña.',
  copyLink: 'Copiar enlace de seguimiento',
  copied: 'Copiado ✓',
  copyFailed: 'No se pudo copiar — seleccione el enlace y cópielo a mano.',
  finishLater: 'Termino más tarde',
  recoveryTitle: 'Recuperar mi enlace de seguimiento',
  recoveryBody: '¿Ya envió su propiedad en esta página y perdió el enlace? Escriba el correo electrónico o el número de teléfono que usó al enviarla. Si coincide con una solicitud de esta página, el enlace de seguimiento aparece aquí.',
  recoveryLabel: 'Correo electrónico o teléfono',
  recoveryPlaceholder: 'Correo electrónico o teléfono',
  recoveryButton: 'Buscar mi enlace',
  recoverySearching: 'Buscando…',
  recoveryFound: 'Su enlace de seguimiento:',
  recoveryFoundMultiple: 'Más de una solicitud coincide con ese contacto. Cada enlace privado está abajo, con la dirección de su propiedad.',
  recoveryNoMatch: 'No se encontró ninguna coincidencia para ese correo electrónico o teléfono.',
  recoveryUnavailable: 'La recuperación del enlace no está disponible ahora. Intente de nuevo más tarde.',
  advanceTitle: 'Pedir un adelanto para la mudanza',
  advanceBody: 'Si necesita dinero para mudarse antes del cierre, puede pedirle al operador que revise una solicitud. Es solo una solicitud — enviarla no promete ni aprueba un adelanto, ningún dinero pasa por esta página, y cualquier adelanto se acordaría por separado y se pagaría de los fondos del cierre.',
  advanceAmount: 'Cantidad que pide ($)',
  advanceReason: '¿Por qué lo necesita?',
  advanceReasonPlaceholder: 'Por ejemplo: camión de mudanza, un depósito, o el primer mes de alquiler.',
  advanceSubmit: 'Enviar la solicitud de adelanto',
  advanceSubmitting: 'Enviando…',
  advanceSent: 'Su solicitud quedó guardada para que el operador la revise. Su estado aparecerá en esta página.',
  advanceAmountRequired: 'Escriba la cantidad que está pidiendo.',
  advanceReasonRequired: 'Diga brevemente por qué necesita el adelanto.',
  advanceLoadError: 'Sus solicitudes de adelanto no se pudieron cargar ahora.',
  advanceUnavailable: 'Las solicitudes de adelanto desde este enlace aún no están activadas — todavía falta una actualización de la base de datos. Su página de seguimiento sí funciona; por ahora pregúntele a la empresa por un adelanto.',
  advanceNone: 'Aún no se ha hecho ninguna solicitud de adelanto desde este enlace.',
  advanceYours: 'Sus solicitudes de adelanto',
  statusRequested: 'Recibida — esperando revisión',
  statusUnderReview: 'En revisión',
  statusApproved: 'Aprobada — la decisión queda registrada aquí. Cualquier adelanto todavía debe acordarse por separado; ningún dinero pasó por esta página.',
  statusDeclined: 'Rechazada — no se aprobó ningún adelanto de esta solicitud.',
  statusRepaid: 'Marcada como pagada',
  inactiveTitle: 'Esta solicitud ya no se está trabajando',
  inactiveBody: 'El progreso de abajo es el último paso al que llegó. No es una venta activa, y no hay ningún cierre programado de ella.',
};

const HT: SellerLoopCopy = {
  saveLinkTitle: 'Anrejistre lyen swivi ou a',
  saveLinkBody: 'Sa a se lyen prive pou demann ou fèk voye a. Anrejistre li kounye a — se konsa ou retounen pou wè ki kote vant ou ye, san kont epi san modpas.',
  copyLink: 'Kopye lyen swivi a',
  copied: 'Kopye ✓',
  copyFailed: 'Kopye a pa t mache — chwazi lyen an epi kopye li ak men ou.',
  finishLater: 'M ap fini pita',
  recoveryTitle: 'Pran lyen swivi mwen',
  recoveryBody: 'Ou te deja voye pwopriyete w la sou paj sa a epi ou pèdi lyen an? Mete adrès imèl oswa nimewo telefòn ou te itilize lè w te voye li a. Si li koresponn ak yon demann sou paj sa a, lyen swivi a ap parèt isit la.',
  recoveryLabel: 'Imèl oswa telefòn',
  recoveryPlaceholder: 'Imèl oswa telefòn',
  recoveryButton: 'Chèche lyen mwen',
  recoverySearching: 'N ap chèche…',
  recoveryFound: 'Lyen swivi ou a:',
  recoveryFoundMultiple: 'Plis pase yon demann koresponn ak kontak sa a. Chak lyen prive anba a, ak adrès pwopriyete li.',
  recoveryNoMatch: 'Pa gen anyen ki koresponn ak imèl oswa telefòn sa a.',
  recoveryUnavailable: 'Nou pa ka reprann lyen an kounye a. Tanpri eseye ankò pita.',
  advanceTitle: 'Mande yon avans pou demenajman',
  advanceBody: 'Si ou bezwen lajan pou demenaje anvan fèmti a, ou ka mande operatè a revize yon demann. Sa a se yon demann sèlman — voye li pa pwomèt ni apwouve yon avans, okenn lajan pa pase nan paj sa a, epi nenpòt avans ta dwe antann separeman epi li ta remèt nan lajan fèmti a.',
  advanceAmount: 'Kantite w ap mande ($)',
  advanceReason: 'Pouki ou bezwen li?',
  advanceReasonPlaceholder: 'Pa egzanp: kamyon demenajman, yon depo, oswa premye mwa lwaye.',
  advanceSubmit: 'Voye demann avans la',
  advanceSubmitting: 'N ap voye…',
  advanceSent: 'Demann ou an anrejistre pou operatè a revize li. Estati li ap parèt sou paj sa a.',
  advanceAmountRequired: 'Mete kantite w ap mande a.',
  advanceReasonRequired: 'Di yon ti mo pouki ou bezwen avans la.',
  advanceLoadError: 'Nou pa t ka chaje demann avans ou yo kounye a.',
  advanceUnavailable: 'Demann avans depi lyen sa a poko aktive — yon mizajou baz done a toujou bezwen. Paj swivi ou a mache; pou kounye a mande konpayi an pou yon avans.',
  advanceNone: 'Poko gen okenn demann avans ki fèt depi lyen sa a.',
  advanceYours: 'Demann avans ou yo',
  statusRequested: 'Resevwa — n ap tann revizyon',
  statusUnderReview: 'Nan revizyon',
  statusApproved: 'Apwouve — desizyon an anrejistre isit la. Nenpòt avans toujou dwe antann separeman; okenn lajan pa t pase nan paj sa a.',
  statusDeclined: 'Refize — okenn avans pa t apwouve nan demann sa a.',
  statusRepaid: 'Make kòm remèt',
  inactiveTitle: 'Yo pa ap travay sou demann sa a ankò',
  inactiveBody: 'Pwogrè anba a se dènye etap li te rive. Li pa yon vant aktif, epi pa gen okenn fèmti ki pwograme depi li.',
};

export const SELLER_LOOP_DICTS: Record<StorefrontLang, SellerLoopCopy> = {
  en: EN,
  es: ES,
  ht: HT,
};

export function getSellerLoopCopy(lang: StorefrontLang): SellerLoopCopy {
  return SELLER_LOOP_DICTS[lang] || EN;
}
