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

export type DuplicateAction = 'proceed' | 'modify' | 'delete';

export interface DuplicateResolution {
  action: DuplicateAction;
  note: string;
}

function escHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function promptDuplicateJustification(
  candidate: DuplicateCandidate
): Promise<DuplicateResolution | null> {
  const { existing, minutesAgo } = candidate;
  const recipient = existing.recipient_data?.recipientDisplayName || 'Client';
  const row = existing as unknown as Record<string, unknown>;
  const amountVal = Number(row.amount ?? row.sent_amount ?? 0);
  const currencyVal = String(row.currency ?? row.sent_currency ?? 'EUR');
  const amountText = `${amountVal.toLocaleString('fr-FR')} ${currencyVal}`;

  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className =
      'fixed inset-0 z-[95] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4';
    overlay.innerHTML = `
      <div class="w-full max-w-lg rounded-2xl border border-[#C4A46A]/60 bg-[#1A1713] p-5 text-[#F3EEE4] shadow-2xl space-y-4">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="text-[11px] font-bold uppercase tracking-widest text-[#D0894A]">Doublon potentiel (${minutesAgo} min)</p>
            <h3 class="text-base font-extrabold text-[#F3EEE4] mt-0.5">Facture ${escHtml(existing.receipt_number)} déjà enregistrée</h3>
            <p class="text-xs text-[#B5AD9F] mt-1">${escHtml(recipient)} · <strong class="text-[#C4A46A]">${escHtml(amountText)}</strong></p>
          </div>
          <button type="button" data-dup-cancel class="px-2.5 py-1 rounded-lg border border-[#4A4338] text-xs text-[#B5AD9F] hover:text-[#F3EEE4] cursor-pointer">✕</button>
        </div>

        <div class="space-y-1.5">
          <label for="dup-reason-note" class="block text-xs font-bold text-[#C4A46A]">
            Raison / note obligatoire *
          </label>
          <textarea
            id="dup-reason-note"
            rows="3"
            placeholder="Ex : Second envoi demandé par le client, correction du montant..."
            class="w-full rounded-xl border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] placeholder-[#B5AD9F]/50 focus:border-[#C4A46A] focus:outline-none"
          ></textarea>
          <p id="dup-reason-error" class="hidden text-xs font-semibold text-red-400">
            Une note / raison est obligatoire pour valider cette action.
          </p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            data-dup-action="proceed"
            class="sm:col-span-2 w-full rounded-xl bg-gradient-to-r from-[#C4A46A] to-[#D4B67A] px-4 py-2.5 text-xs sm:text-sm font-extrabold text-[#100E0B] hover:brightness-110 cursor-pointer"
          >
            ✅ Enregistrer quand même (avec cette note)
          </button>
          <button
            type="button"
            data-dup-action="modify"
            class="w-full rounded-xl border border-[#C4A46A] bg-[#100E0B] px-3 py-2 text-xs font-bold text-[#C4A46A] hover:bg-[#C4A46A]/15 cursor-pointer"
          >
            ✏️ Modifier la facture existante
          </button>
          <button
            type="button"
            data-dup-action="delete"
            class="w-full rounded-xl border border-red-500/50 bg-red-950/30 px-3 py-2 text-xs font-bold text-red-300 hover:bg-red-950/60 cursor-pointer"
          >
            🗑️ Supprimer l’ancienne &amp; enregistrer
          </button>
          <button
            type="button"
            data-dup-cancel
            class="sm:col-span-2 w-full rounded-xl border border-[#4A4338] px-3 py-2 text-xs font-semibold text-[#B5AD9F] hover:text-[#F3EEE4] cursor-pointer"
          >
            Annuler
          </button>
        </div>
      </div>
    `;

    const textarea = overlay.querySelector<HTMLTextAreaElement>('#dup-reason-note');
    const errorEl = overlay.querySelector<HTMLElement>('#dup-reason-error');

    const close = (result: DuplicateResolution | null) => {
      document.removeEventListener('keydown', onKeyDown);
      overlay.remove();
      resolve(result);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(null);
    };
    document.addEventListener('keydown', onKeyDown);

    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) close(null);
    });

    overlay.querySelectorAll('[data-dup-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => close(null));
    });

    overlay.querySelectorAll<HTMLButtonElement>('[data-dup-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const note = textarea?.value.trim() ?? '';
        if (!note) {
          errorEl?.classList.remove('hidden');
          textarea?.focus();
          return;
        }
        const action = btn.dataset.dupAction as DuplicateAction;
        close({ action, note });
      });
    });

    textarea?.addEventListener('input', () => {
      if (textarea.value.trim()) errorEl?.classList.add('hidden');
    });

    document.body.appendChild(overlay);
    window.setTimeout(() => textarea?.focus(), 0);
  });
}
