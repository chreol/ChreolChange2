import type { DispatchSettings, SupabaseReceiptRow } from '@/types/receipt';
import { postChreolApi } from '@/services/chreolApi';

export interface DuplicateCandidate {
  existing: SupabaseReceiptRow;
  minutesAgo: number;
}

export async function findRecentDuplicate(
  params: {
    currentReceiptNumber: string;
    recipientName: string;
    recipientPhoneOrId: string;
    senderPhone: string;
  },
  _settings: DispatchSettings
): Promise<DuplicateCandidate | null> {
  try {
    const res = await postChreolApi<{ duplicate?: DuplicateCandidate | null }>(
      '/public/change/receipts/duplicate-check',
      params
    );
    return res?.duplicate ?? null;
  } catch {
    return null;
  }
}

export function promptDuplicateJustification(candidate: DuplicateCandidate): string | null {
  const { existing, minutesAgo } = candidate;
  const recipient = existing.recipient_data?.recipientDisplayName || 'Client';
  const row = existing as unknown as Record<string, unknown>;
  const amountVal = Number(row.amount ?? row.sent_amount ?? 0);
  const currencyVal = String(row.currency ?? row.sent_currency ?? 'EUR');
  const amountText = `${amountVal.toLocaleString('fr-FR')} ${currencyVal}`;
  const reason = window.prompt(
    `⚠️ Doublon potentiel détecté (${minutesAgo} min) :\n` +
      `Reçu ${existing.receipt_number} — ${recipient} (${amountText}).\n\n` +
      `Indiquez une justification pour continuer quand même (ou Annuler) :`
  );
  if (!reason) return null;
  const trimmed = reason.trim();
  return trimmed.length > 0 ? trimmed : null;
}
