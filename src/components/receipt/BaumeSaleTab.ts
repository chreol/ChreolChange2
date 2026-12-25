import type { ReceiptInlineAssets } from '@/services/receiptAssets';
import { captureReceiptDataUrls } from '@/services/receiptExport';
import { generateLocalControlCode, getDateKey } from '@/services/receiptStorage';
import { saveReceiptToSupabase } from '@/services/receiptSupabase';
import { loadDispatchSettings } from '@/services/supabaseClient';
import {
  BAUME_PRODUCTS,
  BAUME_UNIT_PRICE_EUR,
  baumeProductName,
  baumeSaleTotalEur,
  isBaumeProductId,
  nextBaumeNumberFromSaved,
  normalizeBaumeQuantity,
  type BaumeProductId,
} from '@/services/baumeSale';
import type { CommissionBreakdown, ReceiptFormData, ReceiptStatus, SupabaseReceiptRow } from '@/types/receipt';
import { createDefaultFormData } from '@/services/receiptStorage';
import { BAUME_ORDER_STATUS_LABEL, type BaumeOrder } from '@/services/baumeOrders';
import { getOrderProofSignedUrl } from '@/services/clientOrders';
import { paymentMethodLabel } from '@/components/PaymentMethods';
import { linkPublicOrderToReceipt, resolveLinkedReceiptNumber } from '@/services/orderInvoice';

const INTL_PHONE_RE = /^\+?[1-9]\d{6,14}$/;

function esc(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class BaumeSaleController {
  private container: HTMLElement;
  private assets: ReceiptInlineAssets;
  private history: SupabaseReceiptRow[];
  private onToast: (msg: string, variant?: 'success' | 'error' | 'info') => void;
  private onSaved: () => Promise<void>;
  private quantity = 1;
  private productId: BaumeProductId = 'francois';
  private receiptNumber: string;
  private publicOrders: BaumeOrder[];
  private clientName = '';
  private clientPhone = '';
  private extraFeeEur = 0;
  private pendingOrder: BaumeOrder | null = null;

  constructor(
    container: HTMLElement,
    assets: ReceiptInlineAssets,
    history: SupabaseReceiptRow[],
    onToast: (msg: string, variant?: 'success' | 'error' | 'info') => void,
    onSaved: () => Promise<void>,
    publicOrders: BaumeOrder[] = []
  ) {
    this.container = container;
    this.assets = assets;
    this.history = history;
    this.onToast = onToast;
    this.onSaved = onSaved;
    this.publicOrders = publicOrders;
    this.receiptNumber = nextBaumeNumberFromSaved(history.map((row) => row.receipt_number));
  }

  public loadFromPublicOrder(order: BaumeOrder): void {
    this.pendingOrder = order;
    this.productId = isBaumeProductId(order.product_id) ? order.product_id : 'francois';
    this.quantity = normalizeBaumeQuantity(order.quantity);
    this.extraFeeEur = Number(order.delivery_fee_eur) || 0;
    this.clientName = order.client_name;
    this.clientPhone = order.client_phone;
    this.render();
  }

  private currentTotal(): number {
    return Number((baumeSaleTotalEur(this.quantity) + this.extraFeeEur).toFixed(2));
  }

  public render(): void {
    const total = this.currentTotal();
    const sales = this.history.filter(
      (row) => row.service_type === 'BAUME' || row.receipt_number.startsWith('BAU-')
    );
    this.container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section class="lg:col-span-6 space-y-4 bg-[#1F1A16] border border-[#C59A4A]/30 rounded-2xl p-4 shadow-xl">
          <div>
            <h2 class="text-lg font-extrabold text-white">Baumes</h2>
            <p class="text-xs text-[#E8D8B8]/80 mt-1">Choix entre Baume François et Baume Leon à ${BAUME_UNIT_PRICE_EUR} € sans commission. Le montant s’ajoute aux commissions.</p>
          </div>
          <div>
            <label for="baume-admin-product" class="block text-xs font-semibold uppercase tracking-wider text-[#E8D8B8]/80 mb-1">Baume *</label>
            <select id="baume-admin-product" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#120E0C] px-3 py-2 text-sm text-white">
              ${BAUME_PRODUCTS.map(
                (product) =>
                  `<option value="${product.id}" ${product.id === this.productId ? 'selected' : ''}>${product.name}</option>`
              ).join('')}
            </select>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="baume-admin-name" class="block text-xs font-semibold uppercase tracking-wider text-[#E8D8B8]/80 mb-1">Client *</label>
              <input id="baume-admin-name" type="text" value="${esc(this.clientName)}" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#120E0C] px-3 py-2 text-sm text-white" />
            </div>
            <div>
              <label for="baume-admin-phone" class="block text-xs font-semibold uppercase tracking-wider text-[#E8D8B8]/80 mb-1">WhatsApp *</label>
              <input id="baume-admin-phone" type="tel" value="${esc(this.clientPhone)}" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#120E0C] px-3 py-2 text-sm text-white" placeholder="+33612345678" />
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
          ${
            this.pendingOrder
              ? `<p class="text-xs text-[#E8D8B8]">Facture préremplie depuis ${esc(this.pendingOrder.order_number)} · ${esc(paymentMethodLabel(this.pendingOrder.payment_method))}${this.extraFeeEur > 0 ? ` · livraison ${this.extraFeeEur.toFixed(2)} €` : ''}.</p>`
              : ''
          }
          <p id="baume-admin-error" class="text-xs text-red-400 hidden"></p>
          <button type="button" id="baume-admin-save" class="w-full py-2.5 rounded-xl bg-[#C59A4A] text-[#171310] text-sm font-extrabold cursor-pointer">
            ${this.pendingOrder ? 'Émettre la facture' : 'Enregistrer la vente'} · ${total.toFixed(2)} €
          </button>
        </section>

        <section class="lg:col-span-6 space-y-4">
          <div id="baume-preview-slot" class="flex justify-center">${this.renderPreview(total)}</div>
          <div class="rounded-2xl border border-[#27272A] bg-[#121214] p-4 space-y-2">
            <h3 class="text-sm font-extrabold text-white">Commandes publiques</h3>
            ${
              this.publicOrders.length === 0
                ? '<p class="text-xs text-zinc-400">Aucune commande baume publique pour le moment.</p>'
                : `<div class="space-y-2 max-h-[420px] overflow-y-auto pr-1">${this.publicOrders
                    .map((order) => {
                      const linkedReceipt = resolveLinkedReceiptNumber(
                        order.order_number,
                        order.linked_receipt_number,
                        this.history
                      );
                      return `<div class="text-xs text-zinc-200 border-b border-white/5 py-1.5 space-y-0.5">
                        <div class="flex justify-between gap-2"><span class="font-mono text-[#C59A4A]">${esc(order.order_number)}</span><span>${esc(BAUME_ORDER_STATUS_LABEL[order.status])}</span></div>
                        <div>${esc(order.client_name)} · ${esc(order.product_name)} × ${order.quantity} · ${Number(order.total_eur).toFixed(2)} €</div>
                        <div class="text-zinc-400">${order.fulfillment === 'LIVRAISON' ? `Livraison 5 km : ${esc(order.delivery_address ?? '')}` : `Retrait : ${esc(order.pickup_place ?? 'Platia Amerikis')}`} · ${esc(paymentMethodLabel(order.payment_method))}</div>
                        ${
                          linkedReceipt
                            ? `<div class="text-emerald-300 font-bold">Facture ${esc(linkedReceipt)}</div>`
                            : ''
                        }
                        ${
                          order.payment_proof_path
                            ? `<button type="button" data-baume-open-proof="${esc(order.payment_proof_path)}" class="mt-1 px-2 py-1 rounded-lg border border-amber-400/50 text-amber-300 text-[11px] font-bold cursor-pointer">Voir la preuve</button>`
                            : '<div class="text-zinc-500">Aucune preuve de paiement</div>'
                        }
                        <button type="button" data-baume-order-to-invoice="${esc(order.id)}" class="mt-1 px-2 py-1 rounded-lg bg-[#C59A4A] text-[#171310] text-[11px] font-extrabold cursor-pointer">${linkedReceipt ? 'Réémettre la facture' : 'Émettre la facture'}</button>
                      </div>`;
                    })
                    .join('')}</div>`
            }
          </div>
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
            <div style="font-size:13px;font-weight:900;color:#92400E;">${baumeProductName(this.productId)}</div>
            <div style="font-size:11px;color:#6B5E4F;">Vente sans commission · ajoutée aux commissions</div>
          </div>
        </div>
        <div style="font-size:12px;line-height:1.6;">
          <div><strong>N°</strong> ${this.receiptNumber}</div>
          <div><strong>Prix unitaire</strong> ${BAUME_UNIT_PRICE_EUR.toFixed(2)} €</div>
          <div><strong>Quantité</strong> ${this.quantity}</div>
          ${this.extraFeeEur > 0 ? `<div><strong>Livraison</strong> ${this.extraFeeEur.toFixed(2)} €</div>` : ''}
          ${this.pendingOrder ? `<div><strong>Commande</strong> ${esc(this.pendingOrder.order_number)}</div>` : ''}
          ${this.pendingOrder ? `<div><strong>Paiement</strong> ${esc(paymentMethodLabel(this.pendingOrder.payment_method))}</div>` : ''}
          <div><strong>Commission</strong> 0,00 €</div>
          <div><strong>Total</strong> ${total.toFixed(2)} €</div>
        </div>
      </div>
    `;
  }

  private bind(): void {
    const product = this.container.querySelector<HTMLSelectElement>('#baume-admin-product');
    product?.addEventListener('change', () => {
      if (!isBaumeProductId(product.value)) return;
      this.productId = product.value;
      const total = this.currentTotal();
      const slot = this.container.querySelector('#baume-preview-slot');
      if (slot) slot.innerHTML = this.renderPreview(total);
    });

    const qty = this.container.querySelector<HTMLInputElement>('#baume-admin-qty');
    qty?.addEventListener('input', () => {
      this.quantity = normalizeBaumeQuantity(Number(qty.value));
      qty.value = String(this.quantity);
      const total = this.currentTotal();
      const slot = this.container.querySelector('#baume-preview-slot');
      if (slot) slot.innerHTML = this.renderPreview(total);
      const save = this.container.querySelector('#baume-admin-save');
      if (save) {
        save.textContent = `${this.pendingOrder ? 'Émettre la facture' : 'Enregistrer la vente'} · ${total.toFixed(2)} €`;
      }
    });

    this.container.querySelector<HTMLInputElement>('#baume-admin-name')?.addEventListener('input', (event) => {
      this.clientName = (event.target as HTMLInputElement).value;
    });
    this.container.querySelector<HTMLInputElement>('#baume-admin-phone')?.addEventListener('input', (event) => {
      this.clientPhone = (event.target as HTMLInputElement).value;
    });

    this.container.querySelector('#baume-admin-save')?.addEventListener('click', () => {
      void this.saveSale();
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-baume-open-proof]').forEach((button) => {
      button.addEventListener('click', async () => {
        const path = button.dataset.baumeOpenProof;
        if (!path) return;
        const url = await getOrderProofSignedUrl(path);
        if (!url) {
          this.onToast('Impossible d’ouvrir la preuve de paiement.', 'error');
          return;
        }
        window.open(url, '_blank', 'noopener,noreferrer');
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-baume-order-to-invoice]').forEach((button) => {
      button.addEventListener('click', () => {
        const orderId = button.dataset.baumeOrderToInvoice;
        const order = this.publicOrders.find((row) => row.id === orderId);
        if (!order) return;
        this.loadFromPublicOrder(order);
        this.onToast(`Commande ${order.order_number} chargée pour émettre la facture.`, 'info');
      });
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

    const productName = baumeProductName(this.productId);
    const total = this.currentTotal();
    const issuedAt = new Date();
    this.receiptNumber = nextBaumeNumberFromSaved(
      this.history.map((row) => row.receipt_number),
      issuedAt
    );
    const fulfillmentNote = this.pendingOrder
      ? this.pendingOrder.fulfillment === 'LIVRAISON'
        ? `Livraison : ${this.pendingOrder.delivery_address ?? ''}`
        : `Retrait : ${this.pendingOrder.pickup_place ?? 'Platia Amerikis'}`
      : '';
    const paymentNote = this.pendingOrder
      ? paymentMethodLabel(this.pendingOrder.payment_method)
      : '';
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
      transactionNumber: this.pendingOrder?.order_number,
      operatorNote: [
        `${productName} × ${this.quantity}`,
        this.pendingOrder?.order_number,
        paymentNote,
        fulfillmentNote,
        this.extraFeeEur > 0 ? `Livraison ${this.extraFeeEur.toFixed(2)} €` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      receiptHeaderTitle: productName,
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
          recipientDisplayName: `${productName} × ${this.quantity}`,
          pngDataUrl,
          pdfDataUrl,
        },
        loadDispatchSettings()
      );
      if (this.pendingOrder) {
        await linkPublicOrderToReceipt(this.pendingOrder.order_number, this.receiptNumber).catch(
          () => undefined
        );
      }
      this.onToast(
        this.pendingOrder
          ? `Facture ${this.receiptNumber} émise pour ${this.pendingOrder.order_number} · +${total.toFixed(2)} €.`
          : `Vente ${this.receiptNumber} enregistrée · +${total.toFixed(2)} € aux commissions.`,
        'success'
      );
      this.pendingOrder = null;
      this.extraFeeEur = 0;
      await this.onSaved();
    } catch (err) {
      this.onToast(err instanceof Error ? err.message : 'Enregistrement de la vente impossible.', 'error');
    }
  }
}
