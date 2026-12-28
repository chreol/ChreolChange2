import {
  CASH_BOXES,
  cashAmountToEur,
  cashBoxCurrency,
  cashBoxLabel,
  eurToCashAmount,
  normalizeCashBoxId,
  roundCashAmount,
  type CashBoxId,
  type CashDirection,
} from '@/services/cashCount';
import { getSendRate } from '@/services/dailyRates';

export interface CashSourceAnswer {
  amountEur: number;
  cashBox: CashBoxId;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function amountForBox(cashBox: CashBoxId | null, amountEur: number, rateFcfa: number): string {
  if (!cashBox || !(amountEur > 0)) return '';
  const native = eurToCashAmount(cashBox, amountEur, rateFcfa);
  return cashBoxCurrency(cashBox) === 'FCFA' ? String(native) : native.toFixed(2);
}

export function promptCashSource(input: {
  mode: CashDirection;
  defaultAmount: number;
  defaultBox?: string | null;
  title?: string;
  rateFcfa?: number;
  defaultAmountNative?: boolean;
}): Promise<CashSourceAnswer | null> {
  const rateFcfa = input.rateFcfa && input.rateFcfa > 0 ? input.rateFcfa : getSendRate();
  const selected = normalizeCashBoxId(input.defaultBox);
  const defaultAmountEur =
    input.defaultAmountNative && selected
      ? cashAmountToEur(selected, input.defaultAmount, rateFcfa)
      : input.defaultAmount;

  if (typeof document === 'undefined') {
    if (!selected || !(defaultAmountEur > 0)) return Promise.resolve(null);
    return Promise.resolve({
      amountEur: eurToCashAmount(selected, defaultAmountEur, rateFcfa),
      cashBox: selected,
    });
  }

  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.id = 'cash-source-overlay';
    overlay.className = 'fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4';
    const incoming = input.mode === 'in';
    overlay.innerHTML = `
      <form id="cash-source-form" class="w-full max-w-md rounded-2xl border border-[#C4A46A]/40 bg-[#1A1713] p-5 shadow-2xl space-y-4">
        <div>
          <div class="text-sm font-extrabold text-[#F3EEE4]">${escapeHtml(input.title ?? 'Source des fonds')}</div>
          <p class="mt-1 text-xs text-[#B5AD9F]">
            ${
              incoming
                ? 'Choisissez le canal d’encaissement. La caisse se met à jour dès l’enregistrement.'
                : 'Indiquez de quelle caisse sortent les fonds et le montant à déduire. MOMOPAY et Mobile Money sont en FCFA.'
            }
          </p>
        </div>
        ${
          incoming
            ? ''
            : `<label class="block">
          <span id="cash-source-amount-label" class="block text-[11px] font-bold uppercase tracking-wider text-[#B5AD9F] mb-1">
            Montant à déduire
          </span>
          <input id="cash-source-amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${escapeHtml(amountForBox(selected, defaultAmountEur, rateFcfa))}" class="w-full rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none" required />
        </label>`
        }
        <label class="block">
          <span class="block text-[11px] font-bold uppercase tracking-wider text-[#B5AD9F] mb-1">
            ${incoming ? 'Caisse / canal d’encaissement' : 'Caisse source'}
          </span>
          <select id="cash-source-box" class="w-full rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none" required>
            <option value="">Choisir…</option>
            ${CASH_BOXES.map(
              (box) =>
                `<option value="${box.id}" ${selected === box.id ? 'selected' : ''}>${escapeHtml(box.label)} (${box.currency})</option>`
            ).join('')}
          </select>
        </label>
        <p id="cash-source-error" class="hidden text-xs text-red-400"></p>
        <div class="flex gap-2">
          <button type="button" id="cash-source-cancel" class="flex-1 px-3 py-2 rounded-lg border border-[#4A4338] text-xs font-bold text-[#B5AD9F] cursor-pointer">Annuler</button>
          <button type="submit" class="flex-1 px-3 py-2 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">Continuer</button>
        </div>
      </form>
    `;
    document.body.appendChild(overlay);

    const amountEl = overlay.querySelector<HTMLInputElement>('#cash-source-amount');
    const boxEl = overlay.querySelector<HTMLSelectElement>('#cash-source-box');
    const labelEl = overlay.querySelector<HTMLElement>('#cash-source-amount-label');

    const syncCurrency = (convertCurrent: boolean) => {
      const cashBox = normalizeCashBoxId(boxEl?.value);
      const fcfa = cashBox ? cashBoxCurrency(cashBox) === 'FCFA' : false;
      if (labelEl) {
        labelEl.textContent = `${incoming ? 'Montant encaissé du client' : 'Montant à déduire'} (${fcfa ? 'FCFA' : '€'})`;
      }
      if (amountEl) {
        amountEl.step = fcfa ? '1' : '0.01';
        amountEl.min = fcfa ? '1' : '0.01';
        if (convertCurrent && cashBox) {
          const current = Number.parseFloat(String(amountEl.value ?? '').replace(',', '.'));
          if (Number.isFinite(current) && current > 0) {
            const previousBox = amountEl.dataset.cashBox
              ? normalizeCashBoxId(amountEl.dataset.cashBox)
              : selected;
            const eur =
              previousBox && cashBoxCurrency(previousBox) === 'FCFA'
                ? cashAmountToEur(previousBox, current, rateFcfa)
                : current;
            amountEl.value = amountForBox(cashBox, eur, rateFcfa);
          } else {
            amountEl.value = amountForBox(cashBox, defaultAmountEur, rateFcfa);
          }
        }
        amountEl.dataset.cashBox = cashBox ?? '';
      }
    };

    syncCurrency(false);
    if (amountEl && selected) {
      amountEl.dataset.cashBox = selected;
      const fcfa = cashBoxCurrency(selected) === 'FCFA';
      amountEl.step = fcfa ? '1' : '0.01';
      amountEl.min = fcfa ? '1' : '0.01';
    }
    boxEl?.addEventListener('change', () => syncCurrency(true));

    const finish = (value: CashSourceAnswer | null) => {
      overlay.remove();
      resolve(value);
    };

    overlay.querySelector('#cash-source-cancel')?.addEventListener('click', () => finish(null));
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) finish(null);
    });
    overlay.querySelector('#cash-source-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const errorEl = overlay.querySelector<HTMLElement>('#cash-source-error');
      const cashBox = normalizeCashBoxId(boxEl?.value);
      if (incoming) {
        if (!cashBox) {
          if (errorEl) {
            errorEl.textContent = 'Choisissez la caisse / le canal d’encaissement.';
            errorEl.classList.remove('hidden');
          }
          return;
        }
        const computedAmount =
          defaultAmountEur > 0 ? eurToCashAmount(cashBox, defaultAmountEur, rateFcfa) : 0;
        finish({ amountEur: computedAmount, cashBox });
        return;
      }
      const raw = Number.parseFloat(String(amountEl?.value ?? '').replace(',', '.'));
      const amount = cashBox ? roundCashAmount(cashBox, raw) : raw;
      if (!Number.isFinite(amount) || amount <= 0 || !cashBox) {
        if (errorEl) {
          errorEl.textContent = 'Indiquez le montant et la caisse source.';
          errorEl.classList.remove('hidden');
        }
        return;
      }
      finish({ amountEur: amount, cashBox });
    });
    (incoming ? boxEl : amountEl)?.focus();
  });
}

export function cashSourceSummary(answer: CashSourceAnswer): string {
  const amount =
    cashBoxCurrency(answer.cashBox) === 'FCFA'
      ? `${Math.round(answer.amountEur).toLocaleString('fr-FR')} FCFA`
      : `${answer.amountEur.toFixed(2)} €`;
  return `${amount} · ${cashBoxLabel(answer.cashBox)}`;
}
