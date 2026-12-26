import type { DispatchSettings, SupabaseReceiptRow } from '@/types/receipt';
import { getSupabaseClient } from '@/services/supabaseClient';

export interface DuplicateCandidate {
  existing: SupabaseReceiptRow;
  minutesAgo: number;
}

const DUPLICATE_WINDOW_MINUTES = 15;

function normalizeText(val: string | null | undefined): string {
  return (val ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizePhone(val: string | null | undefined): string {
  return (val ?? '').replace(/[^\d]/g, '');
}

/**
 * Vérifie si un reçu similaire existe déjà dans Supabase au cours des 15 dernières minutes
 * (même jour, même bénéficiaire ou même téléphone/identifiant).
 */
export async function findRecentDuplicate(
  params: {
    currentReceiptNumber: string;
    recipientName: string;
    recipientPhoneOrId: string;
    senderPhone: string;
  },
  settings: DispatchSettings
): Promise<DuplicateCandidate | null> {
  const client = getSupabaseClient(settings);
  if (!client) return null;

  const sinceIso = new Date(Date.now() - DUPLICATE_WINDOW_MINUTES * 60 * 1000).toISOString();
  const { data, error } = await client
    .from('receipts')
    .select('*')
    .gte('created_at', sinceIso)
    .neq('status', 'ANNULE')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error || !data) return null;

  const targetName = normalizeText(params.recipientName);
  const targetRecPhone = normalizePhone(params.recipientPhoneOrId);
  const targetRecText = normalizeText(params.recipientPhoneOrId);
  const targetSenderPhone = normalizePhone(params.senderPhone);

  for (const row of data as SupabaseReceiptRow[]) {
    if (row.receipt_number === params.currentReceiptNumber) continue;

    const existingName = normalizeText(row.recipient_data?.recipientDisplayName);
    const existingSenderPhone = normalizePhone(row.sender_phone);
    const existingForm = row.recipient_data?.form;
    const existingRecPhone = normalizePhone(
      existingForm?.mmRecipientPhone || existingForm?.ppIdentifierValue || existingForm?.virIban
    );
    const existingRecText = normalizeText(
      existingForm?.ppIdentifierValue || existingForm?.virIban
    );

    const sameName = Boolean(targetName && existingName && targetName === existingName);
    const sameRecPhone = Boolean(targetRecPhone && existingRecPhone && targetRecPhone === existingRecPhone);
    const sameRecText = Boolean(targetRecText && existingRecText && targetRecText === existingRecText);
    const sameSenderPhone = Boolean(
      targetSenderPhone &&
        targetSenderPhone !== '237000000000' &&
        existingSenderPhone &&
        targetSenderPhone === existingSenderPhone &&
        sameName
    );

    if (sameName || sameRecPhone || sameRecText || sameSenderPhone) {
      const diffMs = Math.max(0, Date.now() - new Date(row.created_at).getTime());
      return {
        existing: row,
        minutesAgo: Math.max(1, Math.round(diffMs / 60000)),
      };
    }
  }

  return null;
}

export type DuplicateChoice = 'modify' | 'delete' | 'redo' | 'follow' | null;

/**
 * Doublon : modifier la facture existante, la supprimer, en refaire une,
 * ou suivre la mise à jour de la facture déjà enregistrée.
 */
export function promptDuplicateJustification(candidate: DuplicateCandidate): Promise<DuplicateChoice> {
  return new Promise((resolve) => {
    const { existing, minutesAgo } = candidate;
    const overlay = document.createElement('div');
    overlay.className =
      'fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4';

    const recipient = existing.recipient_data?.recipientDisplayName || 'Bénéficiaire';
    const timeStr = new Date(existing.created_at).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });

    overlay.innerHTML = `
      <div class="w-full max-w-md rounded-2xl border border-[#D0894A]/60 bg-[#1A1713] p-5 text-[#F3EEE4] shadow-2xl space-y-4">
        <div class="flex items-start gap-3">
          <div class="w-10 h-10 rounded-xl bg-[#D0894A]/20 border border-[#D0894A]/40 flex items-center justify-center text-xl shrink-0">⚠️</div>
          <div>
            <h3 class="text-base font-extrabold text-[#D0894A]">Facture en doublon (il y a ${minutesAgo} min)</h3>
            <p class="text-xs text-[#B5AD9F] mt-1">
              Une facture existe déjà pour ce bénéficiaire à <strong>${timeStr}</strong>. Choisissez la suite.
            </p>
          </div>
        </div>

        <div class="rounded-xl border border-[#4A4338] bg-[#100E0B] p-3 text-xs space-y-1">
          <div><span class="text-[#B5AD9F]">Numéro :</span> <strong class="text-[#C4A46A] font-mono">${existing.receipt_number}</strong></div>
          <div><span class="text-[#B5AD9F]">Bénéficiaire :</span> <strong class="text-[#F3EEE4]">${recipient}</strong></div>
          <div><span class="text-[#B5AD9F]">Montant :</span> <strong class="text-[#8EAA88]">${Number(existing.amount_eur).toFixed(2)} €</strong></div>
        </div>

        <div class="grid grid-cols-1 gap-2">
          <button type="button" data-dup-choice="modify" class="w-full px-4 py-2.5 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">
            Modifier les informations
          </button>
          <button type="button" data-dup-choice="follow" class="w-full px-4 py-2.5 rounded-lg border border-[#8EAA88]/50 text-[#8EAA88] text-xs font-extrabold cursor-pointer">
            Suivre la mise à jour
          </button>
          <button type="button" data-dup-choice="redo" class="w-full px-4 py-2.5 rounded-lg border border-[#4A4338] text-[#F3EEE4] text-xs font-bold cursor-pointer">
            Refaire la facture
          </button>
          <button type="button" data-dup-choice="delete" class="w-full px-4 py-2.5 rounded-lg border border-red-500/40 text-red-300 text-xs font-bold cursor-pointer">
            Supprimer la facture existante
          </button>
          <button type="button" data-dup-choice="cancel" class="w-full px-4 py-2 rounded-lg text-xs font-bold text-[#B5AD9F] cursor-pointer">
            Annuler
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const cleanup = (val: DuplicateChoice) => {
      overlay.remove();
      resolve(val);
    };

    overlay.querySelectorAll<HTMLButtonElement>('[data-dup-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const choice = btn.dataset.dupChoice;
        if (choice === 'modify' || choice === 'delete' || choice === 'redo' || choice === 'follow') {
          cleanup(choice);
          return;
        }
        cleanup(null);
      });
    });
  });
}
