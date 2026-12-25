import type { ReceiptInlineAssets } from '@/services/receiptAssets';
import { captureReceiptDataUrls } from '@/services/receiptExport';
import { generateLocalControlCode, getDateKey } from '@/services/receiptStorage';
import { saveReceiptToSupabase } from '@/services/receiptSupabase';
import { loadDispatchSettings } from '@/services/supabaseClient';
import {
  BAUME_PRODUCT_NAME,
  BAUME_UNIT_PRICE_EUR,
  baumeSaleTotalEur,
  nextBaumeNumberFromSaved,
  normalizeBaumeQuantity,
} from '@/services/baumeSale';
import type { CommissionBreakdown, ReceiptFormData, ReceiptStatus, SupabaseReceiptRow } from '@/types/receipt';
import { createDefaultFormData } from '@/services/receiptStorage';

const INTL_PHONE_RE = /^\+?[1-9]\d{6,14}$/;

export class BaumeSaleController {
  private container: HTMLElement;
  private assets: ReceiptInlineAssets;
  private history: SupabaseReceiptRow[];
  private onToast: (msg: string, variant?: 'success' | 'error' | 'info') => void;
  private onSaved: () => Promise<void>;
  private quantity = 1;
  private receiptNumber: string;

  constructor(
    container: HTMLElement,
    assets: ReceiptInlineAssets,
    history: SupabaseReceiptRow[],
    onToast: (msg: string, variant?: 'success' | 'error' | 'info') => void,
    onSaved: () => Promise<void>
  ) {
    this.container = container;
    this.assets = assets;
    this.history = history;
    this.onToast = onToast;
    this.onSaved = onSaved;
    this.receiptNumber = nextBaumeNumberFromSaved(history.map((row) => row.receipt_number));
  }

  public render(): void {
    const total = baumeSaleTotalEur(this.quantity);
    const sales = this.history.filter(
      (row) => row.service_type === 'BAUME' || row.receipt_number.startsWith('BAU-')
    );
    this.container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section class="lg:col-span-6 space-y-4 bg-[#1F1A16] border border-[#C59A4A]/30 rounded-2xl p-4 shadow-xl">
          <div>
            <h2 class="text-lg font-extrabold text-white">${BAUME_PRODUCT_NAME}</h2>
            <p class="text-xs text-[#E8D8B8]/80 mt-1">Vente à ${BAUME_UNIT_PRICE_EUR} € sans commission. Le montant s’ajoute aux commissions.</p>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="baume-admin-name" class="block text-xs font-semibold uppercase tracking-wider text-[#E8D8B8]/80 mb-1">Client *</label>
              <input id="baume-admin-name" type="text" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#120E0C] px-3 py-2 text-sm text-white" />
            </div>
            <div>
              <label for="baume-admin-phone" class="block text-xs font-semibold uppercase tracking-wider text-[#E8D8B8]/80 mb-1">WhatsApp *</label>
              <input id="baume-admin-phone" type="tel" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#120E0C] px-3 py-2 text-sm text-white" placeholder="+33612345678" />
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label for="baume-admin-qty" class="block text-xs font-semibold uppercase tracking-wider text-[#E8D8B8]/80 mb-1">Quantité *</label>
              <input id="baume-admin-qty" type="number" min="1" max="99" value="${this.quantity}" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#120E0C] px-3 py-2 text-sm text-white" />
            </div>
            <div>
              <label for="baume-admin-operator" class="block text-xs font-semibold uppercase tracking-wider text-[#E8D8B8]/80 mb-1">Opérateur *</label>
              <input id="baume-admin-operator" type="text" value="CHREOL-OP1" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#120E0C] px-3 py-2 text-sm text-white" />
            </div>
            <div>
              <label for="baume-admin-status" class="block text-xs font-semibold uppercase tracking-wider text-[#E8D8B8]/80 mb-1">État *</label>
              <select id="baume-admin-status" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#120E0C] px-3 py-2 text-sm text-white">
                <option value="PAYE">Payé</option>
                <option value="ENCAISSE">Encaissé</option>
                <option value="EN_COURS">En cours</option>
                <option value="ANNULE">Annulé</option>
              </select>
            </div>
          </div>
          <p id="baume-admin-error" class="text-xs text-red-400 hidden"></p>
          <button type="button" id="baume-admin-save" class="w-full py-2.5 rounded-xl bg-[#C59A4A] text-[#171310] text-sm font-extrabold cursor-pointer">
            Enregistrer la vente · ${total.toFixed(2)} €
          </button>
        </section>

        <section class="lg:col-span-6 space-y-4">
          <div id="baume-preview-slot" class="flex justify-center">${this.renderPreview(total)}</div>
          <div class="rounded-2xl border border-[#27272A] bg-[#121214] p-4 space-y-2">
            <h3 class="text-sm font-extrabold text-white">Ventes enregistrées</h3>
            ${
              sales.length === 0
                ? '<p class="text-xs text-zinc-400">Aucune vente de baume pour le moment.</p>'
                : sales
                    .slice(0, 8)
                    .map(
                      (row) => `<div class="flex justify-between gap-2 text-xs text-zinc-200 border-b border-white/5 py-1.5">
                        <span>${row.receipt_number} · ${row.sender_name || 'Client'}</span>
                        <span class="text-emerald-300 font-bold">+${Number(row.amount_eur).toFixed(2)} €</span>
                      </div>`
                    )
                    .join('')
            }
          </div>
        </section>
      </div>
    `;
    this.bind();
  }

  private renderPreview(total: number): string {
    return `
      <div id="baume-export-node" style="width:440px;background:#FAF6EE;color:#171310;border:2px solid #C59A4A;border-radius:12px;padding:18px 22px;font-family:Inter,system-ui,sans-serif;box-sizing:border-box;">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;">
          <img src="${this.assets.logoDataUrl}" alt="CHREOL" style="width:44px;height:44px;object-fit:contain;border-radius:8px;background:#171310;padding:3px;" />
          <div>
            <div style="font-size:13px;font-weight:900;color:#92400E;">${BAUME_PRODUCT_NAME}</div>
            <div style="font-size:11px;color:#6B5E4F;">Vente sans commission · ajoutée aux commissions</div>
          </div>
        </div>
        <div style="font-size:12px;line-height:1.6;">
          <div><strong>N°</strong> ${this.receiptNumber}</div>
          <div><strong>Prix unitaire</strong> ${BAUME_UNIT_PRICE_EUR.toFixed(2)} €</div>
          <div><strong>Quantité</strong> ${this.quantity}</div>
          <div><strong>Commission</strong> 0,00 €</div>
          <div><strong>Total</strong> ${total.toFixed(2)} €</div>
        </div>
      </div>
    `;
  }

  private bind(): void {
    const qty = this.container.querySelector<HTMLInputElement>('#baume-admin-qty');
    qty?.addEventListener('input', () => {
      this.quantity = normalizeBaumeQuantity(Number(qty.value));
      qty.value = String(this.quantity);
      const total = baumeSaleTotalEur(this.quantity);
      const slot = this.container.querySelector('#baume-preview-slot');
      if (slot) slot.innerHTML = this.renderPreview(total);
      const save = this.container.querySelector('#baume-admin-save');
      if (save) save.textContent = `Enregistrer la vente · ${total.toFixed(2)} €`;
    });

    this.container.querySelector('#baume-admin-save')?.addEventListener('click', () => {
      void this.saveSale();
    });
  }

  private async saveSale(): Promise<void> {
    const name = this.container.querySelector<HTMLInputElement>('#baume-admin-name')?.value.trim() ?? '';
    const phone = (this.container.querySelector<HTMLInputElement>('#baume-admin-phone')?.value ?? '').replace(/[\s\-().]/g, '');
    const operator = this.container.querySelector<HTMLInputElement>('#baume-admin-operator')?.value.trim() ?? '';
    const status = (this.container.querySelector<HTMLSelectElement>('#baume-admin-status')?.value ?? 'PAYE') as ReceiptStatus;
    const error = this.container.querySelector<HTMLElement>('#baume-admin-error');
    if (!name || !INTL_PHONE_RE.test(phone) || !operator) {
      if (error) {
        error.textContent = 'Nom, WhatsApp international et opérateur sont requis.';
        error.classList.remove('hidden');
      }
      return;
    }
    error?.classList.add('hidden');

    const total = baumeSaleTotalEur(this.quantity);
    const issuedAt = new Date();
    this.receiptNumber = nextBaumeNumberFromSaved(
      this.history.map((row) => row.receipt_number),
      issuedAt
    );
    const form: ReceiptFormData = {
      ...createDefaultFormData(),
      senderName: name,
      senderPhone: phone,
      operatorName: operator,
      amountEur: total,
      status,
      statusChosen: true,
      commissionManual: true,
      manualCommissionEur: 0,
      commissionReason: 'Vente baume sans commission',
      mmRecipientName: name,
      mmRecipientPhone: phone,
      operatorNote: `${BAUME_PRODUCT_NAME} × ${this.quantity}`,
      receiptHeaderTitle: BAUME_PRODUCT_NAME,
    };
    const breakdown: CommissionBreakdown = {
      amountEur: total,
      tranches: 0,
      baseFeePerTranche: 0,
      calculatedCommission: 0,
      appliedCommission: 0,
      commissionManual: true,
      commissionReason: 'Vente baume sans commission',
      netAmountEur: total,
      exchangeRate: 650,
      netAmountFcfa: null,
    };

    const node = this.container.querySelector<HTMLElement>('#baume-export-node');
    if (!node) {
      this.onToast('Aperçu de vente introuvable.', 'error');
      return;
    }

    try {
      const { pngDataUrl, pdfDataUrl } = await captureReceiptDataUrls(node);
      await saveReceiptToSupabase(
        {
          receiptNumber: this.receiptNumber,
          issuedAt,
          controlCode: generateLocalControlCode(this.receiptNumber, total, getDateKey(issuedAt)),
          serviceType: 'BAUME',
          form,
          breakdown,
          recipientDisplayName: `${BAUME_PRODUCT_NAME} × ${this.quantity}`,
          pngDataUrl,
          pdfDataUrl,
        },
        loadDispatchSettings()
      );
      this.onToast(`Vente ${this.receiptNumber} enregistrée · +${total.toFixed(2)} € aux commissions.`, 'success');
      await this.onSaved();
    } catch (err) {
      this.onToast(err instanceof Error ? err.message : 'Enregistrement de la vente impossible.', 'error');
    }
  }
}
