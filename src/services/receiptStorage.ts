import type { ReceiptChannel, ReceiptFormData } from '@/types/receipt';
import { DEFAULT_EXCHANGE_RATE_FCFA } from '@/services/receiptCommission';

const COUNTER_PREFIX = 'chreol_receipt_counter_';
const DRAFT_KEY = 'chreol_receipt_draft_v1';
const SORTIES_DRAFT_KEY = 'chreol_receipt_draft_sorties_v1';
const CHANNEL_DRAFT_PREFIX = 'chreol_receipt_draft_channel_v1_';
const FOOTER_TEXT_PREFIX = 'chreol_footer_text_action_v1_';

export const DEFAULT_RECEIPT_FOOTER_TEXT =
  "Ce document atteste de l'encaissement des fonds et du montant net à envoyer. Il ne constitue pas une facture fiscale.";

export function loadActionFooterText(actionKey: string): string {
  try {
    const val = localStorage.getItem(`${FOOTER_TEXT_PREFIX}${actionKey}`);
    return val !== null && val.trim().length > 0 ? val : DEFAULT_RECEIPT_FOOTER_TEXT;
  } catch {
    return DEFAULT_RECEIPT_FOOTER_TEXT;
  }
}

export function saveActionFooterText(actionKey: string, text: string): void {
  try {
    localStorage.setItem(`${FOOTER_TEXT_PREFIX}${actionKey}`, text);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Retourne la clé YYYYMMDD locale du jour.
 */
export function getDateKey(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

export function formatReceiptNumber(dateKey: string, sequence: number): string {
  const seqStr = String(Math.max(1, sequence)).padStart(4, '0');
  return `CET-${dateKey}-${seqStr}`;
}

export function getDailyCounter(date: Date = new Date()): number {
  const key = `${COUNTER_PREFIX}${getDateKey(date)}`;
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? Number.parseInt(raw, 10) : 1;
    return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
  } catch {
    return 1;
  }
}

export function peekNextReceiptNumber(date: Date = new Date()): string {
  const dateKey = getDateKey(date);
  const seq = getDailyCounter(date);
  return formatReceiptNumber(dateKey, seq);
}

export function maxSavedSequenceForPrefix(
  prefix: string,
  receiptNumbers: string[],
  date: Date = new Date()
): number {
  const dateKey = getDateKey(date);
  const pattern = new RegExp(`^${prefix}-${dateKey}-(\\d+)$`, 'i');
  let maxSaved = 0;
  for (const receiptNumber of receiptNumbers) {
    const match = receiptNumber.trim().match(pattern);
    if (!match) continue;
    const seq = Number.parseInt(match[1], 10);
    if (Number.isFinite(seq)) maxSaved = Math.max(maxSaved, seq);
  }
  return maxSaved;
}

export function nextPrefixedNumberFromSaved(
  prefix: string,
  receiptNumbers: string[],
  date: Date = new Date()
): string {
  const dateKey = getDateKey(date);
  const next = Math.max(1, maxSavedSequenceForPrefix(prefix, receiptNumbers, date) + 1);
  return `${prefix}-${dateKey}-${String(next).padStart(4, '0')}`;
}

/** Prochain numéro de bon de sortie SOR du jour. */
export function nextSortieNumberFromSaved(receiptNumbers: string[], date: Date = new Date()): string {
  return nextPrefixedNumberFromSaved('SOR', receiptNumbers, date);
}

/** Prochain numéro de retrait RET du jour. */
export function nextWithdrawalNumberFromSaved(
  receiptNumbers: string[],
  date: Date = new Date()
): string {
  const next = nextPrefixedNumberFromSaved('RET', receiptNumbers, date);
  const dateKey = getDateKey(date);
  try {
    localStorage.setItem(
      `chreol_mm_withdrawal_counter_${dateKey}`,
      String(maxSavedSequenceForPrefix('RET', receiptNumbers, date) + 1)
    );
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function saveSortiesDraft(data: ReceiptFormData): void {
  try {
    localStorage.setItem(SORTIES_DRAFT_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

export function loadSortiesDraft(): ReceiptFormData {
  const defaults = createDefaultFormData();
  try {
    const raw = localStorage.getItem(SORTIES_DRAFT_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ReceiptFormData>;
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

export function clearSortiesDraft(): ReceiptFormData {
  const defaults = createDefaultFormData();
  try {
    localStorage.removeItem(SORTIES_DRAFT_KEY);
  } catch {
    // Ignore storage errors
  }
  return defaults;
}

/**
 * Prochain numéro CET : plus haut numéro déjà émis pour la série du jour, puis +1.
 * Le format CET-YYYYMMDD-NNNN est conservé, car les factures déjà établies l'utilisent
 * avec une séquence qui reprend à 0001 chaque jour.
 */
export function nextReceiptNumberFromSaved(receiptNumbers: string[], date: Date = new Date()): string {
  const dateKey = getDateKey(date);
  const next = Math.max(1, maxSavedSequenceForPrefix('CET', receiptNumbers, date) + 1);
  try {
    localStorage.setItem(`${COUNTER_PREFIX}${dateKey}`, String(next));
  } catch {
    // Ignore storage errors
  }
  return formatReceiptNumber(dateKey, next);
}

export function advanceReceiptCounter(date: Date = new Date()): string {
  const dateKey = getDateKey(date);
  const key = `${COUNTER_PREFIX}${dateKey}`;
  const nextSeq = getDailyCounter(date) + 1;
  try {
    localStorage.setItem(key, String(nextSeq));
  } catch {
    // Ignore storage quota errors
  }
  return formatReceiptNumber(dateKey, nextSeq);
}

export function resetDailyCounter(date: Date = new Date()): string {
  const dateKey = getDateKey(date);
  const key = `${COUNTER_PREFIX}${dateKey}`;
  try {
    localStorage.setItem(key, '1');
  } catch {
    // Ignore storage quota errors
  }
  return formatReceiptNumber(dateKey, 1);
}

/**
 * Génère un code de contrôle local déterministe au format XXXX-XXXX-XXXX
 * à partir du numéro de reçu, du montant et de la date.
 */
export function generateLocalControlCode(
  receiptNumber: string,
  amountEur: number,
  dateKey: string
): string {
  const payload = `${receiptNumber}|${amountEur.toFixed(2)}|${dateKey}|CHREOL`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i += 1) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const partA = (h1 >>> 0).toString(16).toUpperCase().padStart(8, '0');
  const partB = (h2 >>> 0).toString(16).toUpperCase().padStart(8, '0');
  const combined = (partA + partB).slice(0, 12);
  return `${combined.slice(0, 4)}-${combined.slice(4, 8)}-${combined.slice(8, 12)}`;
}

export function createDefaultFormData(channel: ReceiptChannel = 'mobile_money'): ReceiptFormData {
  return {
    senderName: '',
    senderPhone: '',
    executingService: 'Chreol Empire Transfert',
    transactionNumber: '',
    issuingBank: '',
    amountEur: 100,
    status: 'ENCAISSE',
    statusChosen: false,
    operatorName: 'CHREOL-OP1',
    channel,

    commissionManual: false,
    manualCommissionEur: channel === 'virement' ? 5 : channel === 'paypal' ? 6 : 3,
    commissionReason: '',

    mmCountry: 'Cameroun',
    mmCustomCountry: '',
    mmRecipientName: '',
    mmRecipientPhone: '',
    mmOperator: 'Orange Money',
    exchangeRate: DEFAULT_EXCHANGE_RATE_FCFA,

    virRecipientName: '',
    virIban: '',
    virBic: '',
    virBankName: '',

    ppRecipientName: '',
    ppIdentifierType: 'email',
    ppIdentifierValue: '',

    operatorNote: '',
    customFooterText: loadActionFooterText(channel),
    showSignaturesAndStamp: true,
    actualCostEur: null,
    adjustmentType: 'NONE',
    adjustmentAmountEur: 0,
    adjustmentReason: '',
  };
}

export function saveChannelDraft(channel: ReceiptChannel, data: ReceiptFormData): void {
  try {
    localStorage.setItem(`${CHANNEL_DRAFT_PREFIX}${channel}`, JSON.stringify(data));
    localStorage.setItem(DRAFT_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

export function loadChannelDraft(channel: ReceiptChannel): ReceiptFormData {
  const defaults = createDefaultFormData(channel);
  try {
    const raw = localStorage.getItem(`${CHANNEL_DRAFT_PREFIX}${channel}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ReceiptFormData>;
    return {
      ...defaults,
      ...parsed,
      channel,
      customFooterText:
        parsed.customFooterText !== undefined
          ? parsed.customFooterText
          : loadActionFooterText(channel),
    };
  } catch {
    return defaults;
  }
}

export function clearChannelDraft(channel: ReceiptChannel): ReceiptFormData {
  const defaults = createDefaultFormData(channel);
  try {
    localStorage.removeItem(`${CHANNEL_DRAFT_PREFIX}${channel}`);
  } catch {
    // Ignore
  }
  return defaults;
}

export function saveDraft(data: ReceiptFormData): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

export function loadDraft(): ReceiptFormData {
  const defaults = createDefaultFormData();
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ReceiptFormData>;
    return {
      ...defaults,
      ...parsed,
    };
  } catch {
    return defaults;
  }
}

export function clearDraft(): ReceiptFormData {
  const defaults = createDefaultFormData();
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Ignore storage errors
  }
  return defaults;
}
