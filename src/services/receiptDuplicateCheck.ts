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

/**
 * Affiche une modale d'alerte anti-doublon et exige un motif obligatoire (min. 5 caractères)
 * si l'opérateur souhaite confirmer la création d'une double facture.
 * Retourne le motif saisi, ou `null` si l'opérateur annule.
 */
export function promptDuplicateJustification(candidate: DuplicateCandidate): Promise<string | null> {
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
      <div class="w-full max-w-md rounded-2xl border border-amber-500/60 bg-[#18181D] p-5 text-zinc-100 shadow-2xl space-y-4">
        <div class="flex items-start gap-3">
          <div class="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-xl shrink-0">⚠️</div>
          <div>
            <h3 class="text-base font-extrabold text-amber-300">Alerte doublon détecté (il y a ${minutesAgo} min)</h3>
            <p class="text-xs text-zinc-400 mt-1">
              Une facture existe déjà pour ce bénéficiaire aujourd'hui à <strong>${timeStr}</strong> :
            </p>
          </div>
        </div>

        <div class="rounded-xl border border-[#27272A] bg-[#0F0F12] p-3 text-xs space-y-1">
          <div><span class="text-zinc-400">Numéro :</span> <strong class="text-[#C59A4A] font-mono">${existing.receipt_number}</strong></div>
          <div><span class="text-zinc-400">Bénéficiaire :</span> <strong class="text-white">${recipient}</strong></div>
          <div><span class="text-zinc-400">Montant :</span> <strong class="text-emerald-400">${Number(existing.amount_eur).toFixed(2)} €</strong></div>
        </div>

        <div>
          <label for="dup-reason-input" class="block text-xs font-bold uppercase tracking-wider text-amber-300 mb-1.5">
            Motif obligatoire pour confirmer la double facture *
          </label>
          <textarea
            id="dup-reason-input"
            rows="2"
            placeholder="Ex: Deuxième tranche demandée par le client sur WhatsApp..."
            class="w-full rounded-lg border border-amber-500/40 bg-[#0B0B0D] px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
          ></textarea>
          <p id="dup-reason-error" class="text-xs text-red-400 mt-1 hidden">
            Veuillez saisir un motif d'au moins 5 caractères.
          </p>
        </div>

        <div class="flex justify-end gap-2.5 pt-2">
          <button type="button" id="dup-btn-cancel" class="px-4 py-2 rounded-lg border border-[#27272A] text-xs font-bold text-zinc-300 hover:bg-white/5 cursor-pointer">
            Annuler
          </button>
          <button type="button" id="dup-btn-confirm" class="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0B0B0D] text-xs font-extrabold cursor-pointer">
            Confirmer avec ce motif
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const input = overlay.querySelector<HTMLTextAreaElement>('#dup-reason-input');
    const errEl = overlay.querySelector<HTMLElement>('#dup-reason-error');

    const cleanup = (val: string | null) => {
      overlay.remove();
      resolve(val);
    };

    overlay.querySelector('#dup-btn-cancel')?.addEventListener('click', () => cleanup(null));
    overlay.querySelector('#dup-btn-confirm')?.addEventListener('click', () => {
      const reason = input?.value.trim() ?? '';
      if (reason.length < 5) {
        errEl?.classList.remove('hidden');
        input?.focus();
        return;
      }
      cleanup(reason);
    });
    input?.focus();
  });
}
