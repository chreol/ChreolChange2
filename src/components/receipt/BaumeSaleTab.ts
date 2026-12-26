import type { ReceiptInlineAssets } from '@/services/receiptAssets';
import { captureReceiptDataUrls } from '@/services/receiptExport';
import { generateLocalControlCode, getDateKey } from '@/services/receiptStorage';
import {
  deleteReceiptFromSupabase,
  saveReceiptToSupabase,
  updateReceiptRecordInSupabase,
  updateReceiptStatusInSupabase,
} from '@/services/receiptSupabase';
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
import {
  BAUME_ORDER_STATUS_LABEL,
  deleteBaumeOrder,
  updateBaumeOrder,
  updateBaumeOrderStatus,
  type BaumeOrder,
  type BaumeOrderStatus,
} from '@/services/baumeOrders';
import { receiptEditDefaults } from '@/services/adminRecordMutations';
import { ACCEPTED_PAYMENT_METHODS, paymentMethodLabel } from '@/components/PaymentMethods';
import { linkPublicOrderToReceipt, resolveLinkedReceiptNumber } from '@/services/orderInvoice';
import { getOrderProofSignedUrl } from '@/services/clientOrders';
import { getSendRate } from '@/services/dailyRates';
import { normalizeCashBoxId } from '@/services/cashCount';
import { promptCashSource } from '@/services/cashSourcePrompt';
import {
  bindAdminBulkSelection,
  renderBulkActionBar,
  renderRowSelectCheckbox,
  renderSelectAllCheckbox,
} from '@/components/receipt/adminBulkSelect';
import { formatBulkMutationMessage, runBulkMutations } from '@/services/adminBulkMutations';
import { STATUS_META } from '@/components/receipt/StatusBadge';
import { renderInvoiceHeader } from '@/components/receipt/invoiceHeader';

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
  private editingOrderId: string | null = null;
  private editingSaleId: string | null = null;
  private editingReceiptNumber: string | null = null;
  private selectedOrderIds = new Set<string>();
  private selectedSaleIds = new Set<string>();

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
    this.editingReceiptNumber = null;
    this.productId = isBaumeProductId(order.product_id) ? order.product_id : 'francois';
    this.quantity = normalizeBaumeQuantity(order.quantity);
    this.extraFeeEur = Number(order.delivery_fee_eur) || 0;
    this.clientName = order.client_name;
    this.clientPhone = order.client_phone;
    this.render();
  }

  public loadFromSale(row: SupabaseReceiptRow): void {
    const form = row.recipient_data?.form;
    this.pendingOrder = null;
    this.editingReceiptNumber = row.receipt_number;
    this.clientName = row.sender_name || form?.senderName || '';
    this.clientPhone = row.sender_phone || form?.senderPhone || '';
    const note = form?.operatorNote ?? row.recipient_data?.recipientDisplayName ?? '';
    const qtyMatch = note.match(/×\s*(\d+)/);
    this.quantity = normalizeBaumeQuantity(qtyMatch ? Number(qtyMatch[1]) : 1);
    this.productId = /leon/i.test(note) || /leon/i.test(form?.receiptHeaderTitle ?? '') ? 'leon' : 'francois';
    const feeMatch = note.match(/Livraison\s+([\d.,]+)/i);
    this.extraFeeEur = feeMatch ? Number(feeMatch[1].replace(',', '.')) || 0 : 0;
    this.receiptNumber = row.receipt_number;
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
        <section class="lg:col-span-6 space-y-4 bg-[#1A1713] border border-[#C4A46A]/30 rounded-2xl p-4 shadow-xl">
          <div>
            <h2 class="text-lg font-extrabold text-[#F3EEE4]">Baumes</h2>
            <p class="text-xs text-[#B5AD9F] mt-1">Choix entre Baume François et Baume Leon à ${BAUME_UNIT_PRICE_EUR} € sans commission. Le montant s’ajoute aux commissions.</p>
          </div>
          <div>
            <label for="baume-admin-product" class="block text-xs font-semibold uppercase tracking-wider text-[#B5AD9F] mb-1">Baume *</label>
            <select id="baume-admin-product" class="w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4]">
              ${BAUME_PRODUCTS.map(
                (product) =>
                  `<option value="${product.id}" ${product.id === this.productId ? 'selected' : ''}>${product.name}</option>`
              ).join('')}
            </select>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="baume-admin-name" class="block text-xs font-semibold uppercase tracking-wider text-[#B5AD9F] mb-1">Client *</label>
              <input id="baume-admin-name" type="text" value="${esc(this.clientName)}" class="w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4]" />
            </div>
            <div>
              <label for="baume-admin-phone" class="block text-xs font-semibold uppercase tracking-wider text-[#B5AD9F] mb-1">WhatsApp *</label>
              <input id="baume-admin-phone" type="tel" value="${esc(this.clientPhone)}" class="w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4]" placeholder="+33612345678" />
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label for="baume-admin-qty" class="block text-xs font-semibold uppercase tracking-wider text-[#B5AD9F] mb-1">Quantité *</label>
              <input id="baume-admin-qty" type="number" min="1" max="99" value="${this.quantity}" class="w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4]" />
            </div>
            <div>
              <label for="baume-admin-operator" class="block text-xs font-semibold uppercase tracking-wider text-[#B5AD9F] mb-1">Opérateur *</label>
              <input id="baume-admin-operator" type="text" value="CHREOL-OP1" class="w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4]" />
            </div>
            <div>
              <label for="baume-admin-status" class="block text-xs font-semibold uppercase tracking-wider text-[#B5AD9F] mb-1">État *</label>
              <select id="baume-admin-status" class="w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4]">
                <option value="PAYE">Payé</option>
                <option value="ENCAISSE">Encaissé</option>
                <option value="EN_COURS">En cours</option>
                <option value="ANNULE">Annulé</option>
              </select>
            </div>
          </div>
          ${
            this.pendingOrder
              ? `<p class="text-xs text-[#F3EEE4]">Facture préremplie depuis ${esc(this.pendingOrder.order_number)} · ${esc(paymentMethodLabel(this.pendingOrder.payment_method))}${this.extraFeeEur > 0 ? ` · livraison ${this.extraFeeEur.toFixed(2)} €` : ''}.</p>`
              : ''
          }
          <p id="baume-admin-error" class="text-xs text-red-400 hidden"></p>
          <button type="button" id="baume-admin-save" class="w-full py-2.5 rounded-xl bg-[#C4A46A] text-[#100E0B] text-sm font-extrabold cursor-pointer">
            ${
              this.editingReceiptNumber
                ? `Mettre à jour ${this.editingReceiptNumber}`
                : this.pendingOrder
                  ? 'Émettre la facture'
                  : 'Enregistrer la vente'
            } · ${total.toFixed(2)} €
          </button>
        </section>

        <section class="lg:col-span-6 space-y-4">
          <div id="baume-preview-slot" class="flex justify-center">${this.renderPreview(total)}</div>
          <div class="rounded-2xl border border-[#4A4338] bg-[#1A1713] p-4 space-y-2">
            <h3 class="text-sm font-extrabold text-[#F3EEE4]">Commandes publiques</h3>
            ${renderSelectAllCheckbox(
              'baume-tab-orders',
              this.publicOrders.map((order) => order.id),
              this.selectedOrderIds
            )}
            ${renderBulkActionBar({
              list: 'baume-tab-orders',
              count: this.selectedOrderIds.size,
              statusOptions: (['EN_ATTENTE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE'] as BaumeOrderStatus[]).map(
                (status) => ({ value: status, label: BAUME_ORDER_STATUS_LABEL[status] })
              ),
            })}
            ${
              this.publicOrders.length === 0
                ? '<p class="text-xs text-[#B5AD9F]">Aucune commande baume publique pour le moment.</p>'
                : `<div class="space-y-2 max-h-[420px] overflow-y-auto pr-1">${this.publicOrders
                    .map((order) => {
                      const linkedReceipt = resolveLinkedReceiptNumber(
                        order.order_number,
                        order.linked_receipt_number,
                        this.history
                      );
                      const isEditing = this.editingOrderId === order.id;
                      return `<div class="text-xs text-[#F3EEE4] border-b border-[#4A4338] py-1.5 space-y-1">
                        <div class="flex justify-between gap-2 items-center"><span class="inline-flex items-center gap-2">${renderRowSelectCheckbox('baume-tab-orders', order.id, this.selectedOrderIds.has(order.id))}<span class="font-mono text-[#C4A46A]">${esc(order.order_number)}</span></span><span>${esc(BAUME_ORDER_STATUS_LABEL[order.status])}</span></div>
                        <div>${esc(order.client_name)} · ${esc(order.product_name)} × ${order.quantity} · ${Number(order.total_eur).toFixed(2)} €</div>
                        <div class="text-[#B5AD9F]">${order.fulfillment === 'LIVRAISON' ? `Livraison 5 km : ${esc(order.delivery_address ?? '')}` : `Retrait : ${esc(order.pickup_place ?? 'Platia Amerikis')}`} · ${esc(paymentMethodLabel(order.payment_method))}</div>
                        ${
                          linkedReceipt
                            ? `<div class="text-[#8EAA88] font-bold">Facture ${esc(linkedReceipt)}</div>`
                            : ''
                        }
                        ${
                          order.payment_proof_path
                            ? `<button type="button" data-baume-open-proof="${esc(order.payment_proof_path)}" class="mt-1 px-2 py-1 rounded-lg border border-[#D0894A]/50 text-[#D0894A] text-[11px] font-bold cursor-pointer">Voir la preuve</button>`
                            : '<div class="text-[#B5AD9F]">Aucune preuve de paiement</div>'
                        }
                        <div class="flex flex-wrap gap-1.5 pt-1">
                          <select data-baume-tab-status="${esc(order.id)}" class="rounded-lg border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[11px] font-bold text-[#F3EEE4]">
                            ${(['EN_ATTENTE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE'] as BaumeOrderStatus[])
                              .map(
                                (status) =>
                                  `<option value="${status}" ${order.status === status ? 'selected' : ''}>${BAUME_ORDER_STATUS_LABEL[status]}</option>`
                              )
                              .join('')}
                          </select>
                          <button type="button" data-baume-tab-edit="${esc(order.id)}" class="px-2 py-1 rounded-lg border border-[#C4A46A]/45 text-[#F3EEE4] text-[11px] font-bold cursor-pointer">${isEditing ? 'Fermer' : 'Modifier'}</button>
                          <button type="button" data-baume-tab-delete="${esc(order.id)}" class="px-2 py-1 rounded-lg border border-red-500/40 text-red-300 text-[11px] font-bold cursor-pointer">Supprimer</button>
                          <button type="button" data-baume-order-to-invoice="${esc(order.id)}" class="px-2 py-1 rounded-lg bg-[#C4A46A] text-[#100E0B] text-[11px] font-extrabold cursor-pointer">${linkedReceipt ? 'Réémettre la facture' : 'Émettre la facture'}</button>
                        </div>
                        ${
                          isEditing
                            ? `<form data-baume-tab-edit-form="${esc(order.id)}" class="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-[#C4A46A]/30 p-2">
                                <input name="client_name" value="${esc(order.client_name)}" class="rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]" />
                                <input name="client_phone" value="${esc(order.client_phone)}" class="rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]" />
                                <input name="client_email" value="${esc(order.client_email ?? '')}" class="rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]" />
                                <select name="product_id" class="rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]">${BAUME_PRODUCTS.map((p) => `<option value="${p.id}" ${order.product_id === p.id ? 'selected' : ''}>${p.name}</option>`).join('')}</select>
                                <input name="quantity" type="number" min="1" max="99" value="${order.quantity}" class="rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]" />
                                <select name="payment_method" class="rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]">${ACCEPTED_PAYMENT_METHODS.map((m) => `<option value="${m.id}" ${order.payment_method === m.id ? 'selected' : ''}>${m.label}</option>`).join('')}</select>
                                <select name="fulfillment" class="rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]"><option value="RETRAIT" ${order.fulfillment === 'RETRAIT' ? 'selected' : ''}>Retrait</option><option value="LIVRAISON" ${order.fulfillment === 'LIVRAISON' ? 'selected' : ''}>Livraison</option></select>
                                <select name="status" class="rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]">${(['EN_ATTENTE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE'] as BaumeOrderStatus[]).map((s) => `<option value="${s}" ${order.status === s ? 'selected' : ''}>${BAUME_ORDER_STATUS_LABEL[s]}</option>`).join('')}</select>
                                <input name="delivery_address" value="${esc(order.delivery_address ?? '')}" placeholder="Adresse" class="sm:col-span-2 rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]" />
                                <input name="notes" value="${esc(order.notes ?? '')}" placeholder="Notes" class="sm:col-span-2 rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]" />
                                <button type="submit" class="sm:col-span-2 px-2 py-1 rounded-lg bg-[#C4A46A] text-[#100E0B] font-extrabold cursor-pointer">Enregistrer</button>
                              </form>`
                            : ''
                        }
                      </div>`;
                    })
                    .join('')}</div>`
            }
          </div>
          <div class="rounded-2xl border border-[#4A4338] bg-[#1A1713] p-4 space-y-2">
            <h3 class="text-sm font-extrabold text-[#F3EEE4]">Ventes enregistrées</h3>
            ${renderSelectAllCheckbox(
              'baume-sales',
              sales.slice(0, 20).map((row) => row.id),
              this.selectedSaleIds
            )}
            ${renderBulkActionBar({
              list: 'baume-sales',
              count: this.selectedSaleIds.size,
              statusOptions: (['ENCAISSE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE'] as ReceiptStatus[]).map((status) => ({
                value: status,
                label: STATUS_META[status].shortLabel,
              })),
            })}
            ${
              sales.length === 0
                ? '<p class="text-xs text-[#B5AD9F]">Aucune vente de baume pour le moment.</p>'
                : sales
                    .slice(0, 20)
                    .map((row) => {
                      const isEditing = this.editingSaleId === row.id;
                      const values = receiptEditDefaults(row);
                      return `<div class="text-xs text-[#F3EEE4] border-b border-[#4A4338] py-1.5 space-y-1">
                        <div class="flex justify-between gap-2">
                          <span class="inline-flex items-center gap-2">${renderRowSelectCheckbox('baume-sales', row.id, this.selectedSaleIds.has(row.id))}${esc(row.receipt_number)} · ${esc(row.sender_name || 'Client')} · ${esc(row.status)}</span>
                          <span class="text-[#8EAA88] font-bold">+${Number(row.amount_eur).toFixed(2)} €</span>
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                          <select data-baume-sale-status="${esc(row.id)}" class="rounded-lg border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[11px] font-bold text-[#F3EEE4]">
                            ${(['ENCAISSE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE'] as ReceiptStatus[])
                              .map((status) => `<option value="${status}" ${row.status === status ? 'selected' : ''}>${status}</option>`)
                              .join('')}
                          </select>
                          <button type="button" data-baume-sale-edit="${esc(row.id)}" class="px-2 py-1 rounded-lg border border-[#C4A46A]/45 text-[#F3EEE4] text-[11px] font-bold cursor-pointer">${isEditing ? 'Fermer' : 'Modifier'}</button>
                          <button type="button" data-baume-sale-reload="${esc(row.id)}" class="px-2 py-1 rounded-lg bg-[#C4A46A] text-[#100E0B] text-[11px] font-extrabold cursor-pointer">Recharger</button>
                          <button type="button" data-baume-sale-delete="${esc(row.id)}" class="px-2 py-1 rounded-lg border border-red-500/40 text-red-300 text-[11px] font-bold cursor-pointer">Supprimer</button>
                        </div>
                        ${
                          isEditing
                            ? `<form data-baume-sale-edit-form="${esc(row.id)}" class="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-[#C4A46A]/30 p-2">
                                <input name="senderName" value="${esc(values.senderName)}" class="rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]" />
                                <input name="senderPhone" value="${esc(values.senderPhone)}" class="rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]" />
                                <input name="amountEur" type="number" min="0.01" step="0.01" value="${values.amountEur}" class="rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]" />
                                <input name="recipientName" value="${esc(values.recipientName)}" class="rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]" />
                                <input name="operatorName" value="${esc(values.operatorName)}" class="rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]" />
                                <select name="status" class="rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]">${(['ENCAISSE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE'] as ReceiptStatus[]).map((s) => `<option value="${s}" ${values.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
                                <input type="hidden" name="recipientContact" value="${esc(values.recipientContact)}" />
                                <input name="operatorNote" value="${esc(values.operatorNote)}" class="sm:col-span-2 rounded border border-[#4A4338] bg-[#1A1713] px-2 py-1 text-[#F3EEE4]" />
                                <button type="submit" class="sm:col-span-2 px-2 py-1 rounded-lg bg-[#C4A46A] text-[#100E0B] font-extrabold cursor-pointer">Enregistrer</button>
                              </form>`
                            : ''
                        }
                      </div>`;
                    })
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
      <div id="baume-export-node" style="width:440px;background:#FAF6EE;color:#171310;border:2px solid #C59A4A;border-radius:12px;padding:14px 22px 12px;font-family:Inter,system-ui,sans-serif;box-sizing:border-box;overflow:hidden;">
        ${renderInvoiceHeader({
          logoSrc: this.assets.logoDataUrl,
          documentTitle: 'Facture',
          reference: this.receiptNumber,
          brandName: 'CHREOL EMPIRE TRANSFERT',
          bleedTop: 14,
          bleedX: 22,
          bleedBottom: 4,
        })}
        <div style="font-size:13px;font-weight:900;color:#92400E;margin-bottom:2px;">${baumeProductName(this.productId)}</div>
        <div style="font-size:11px;color:#6B5E4F;margin-bottom:6px;">Vente sans commission · ajoutée aux commissions</div>
        <div style="font-size:12px;line-height:1.4;">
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
        save.textContent = `${
          this.editingReceiptNumber
            ? `Mettre à jour ${this.editingReceiptNumber}`
            : this.pendingOrder
              ? 'Émettre la facture'
              : 'Enregistrer la vente'
        } · ${total.toFixed(2)} €`;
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

    bindAdminBulkSelection(
      this.container,
      { 'baume-tab-orders': this.selectedOrderIds, 'baume-sales': this.selectedSaleIds },
      () => this.render()
    );
    this.bindBaumeBulkActions();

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

    this.container.querySelectorAll<HTMLSelectElement>('[data-baume-tab-status]').forEach((select) => {
      select.addEventListener('change', async () => {
        const orderId = select.dataset.baumeTabStatus;
        if (!orderId) return;
        try {
          await updateBaumeOrderStatus(orderId, select.value as BaumeOrderStatus);
          this.onToast('Statut de commande baume mis à jour.');
          await this.onSaved();
        } catch (err) {
          this.onToast(err instanceof Error ? err.message : 'Erreur statut baume', 'error');
        }
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-baume-tab-edit]').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.dataset.baumeTabEdit ?? null;
        this.editingOrderId = this.editingOrderId === id ? null : id;
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLFormElement>('[data-baume-tab-edit-form]').forEach((form) => {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const orderId = form.dataset.baumeTabEditForm;
        if (!orderId) return;
        const data = new FormData(form);
        try {
          await updateBaumeOrder(orderId, {
            client_name: String(data.get('client_name') ?? ''),
            client_phone: String(data.get('client_phone') ?? ''),
            client_email: String(data.get('client_email') ?? '') || null,
            product_id: String(data.get('product_id') ?? 'francois') as BaumeOrder['product_id'],
            quantity: Number(data.get('quantity') ?? 1),
            fulfillment: String(data.get('fulfillment') ?? 'RETRAIT') as BaumeOrder['fulfillment'],
            delivery_address: String(data.get('delivery_address') ?? '') || null,
            payment_method: String(data.get('payment_method') ?? 'ESPECES') as BaumeOrder['payment_method'],
            notes: String(data.get('notes') ?? '') || null,
            status: String(data.get('status') ?? 'EN_ATTENTE') as BaumeOrderStatus,
          });
          this.editingOrderId = null;
          this.onToast('Commande baume mise à jour.');
          await this.onSaved();
        } catch (err) {
          this.onToast(err instanceof Error ? err.message : 'Modification baume impossible', 'error');
        }
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-baume-tab-delete]').forEach((button) => {
      button.addEventListener('click', async () => {
        const orderId = button.dataset.baumeTabDelete;
        const order = this.publicOrders.find((row) => row.id === orderId);
        if (!order) return;
        const linked = resolveLinkedReceiptNumber(order.order_number, order.linked_receipt_number, this.history);
        const extra = linked ? ` La facture liée ${linked} sera aussi supprimée.` : '';
        if (!window.confirm(`Supprimer la commande ${order.order_number} ?${extra}`)) return;
        try {
          if (linked) {
            const receipt = this.history.find((row) => row.receipt_number === linked);
            if (receipt) await deleteReceiptFromSupabase(receipt, loadDispatchSettings());
          }
          await deleteBaumeOrder(order.id);
          this.onToast(`Commande ${order.order_number} supprimée.`, 'info');
          await this.onSaved();
        } catch (err) {
          this.onToast(err instanceof Error ? err.message : 'Suppression baume impossible', 'error');
        }
      });
    });

    this.container.querySelectorAll<HTMLSelectElement>('[data-baume-sale-status]').forEach((select) => {
      select.addEventListener('change', async () => {
        const id = select.dataset.baumeSaleStatus;
        const row = this.history.find((item) => item.id === id);
        if (!row) return;
        try {
          await updateReceiptStatusInSupabase(row, select.value as ReceiptStatus, loadDispatchSettings());
          this.onToast(`État de ${row.receipt_number} mis à jour.`);
          await this.onSaved();
        } catch (err) {
          this.onToast(err instanceof Error ? err.message : 'Erreur état facture', 'error');
        }
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-baume-sale-edit]').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.dataset.baumeSaleEdit ?? null;
        this.editingSaleId = this.editingSaleId === id ? null : id;
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-baume-sale-reload]').forEach((button) => {
      button.addEventListener('click', () => {
        const row = this.history.find((item) => item.id === button.dataset.baumeSaleReload);
        if (!row) return;
        this.loadFromSale(row);
        this.onToast(`Vente ${row.receipt_number} rechargée pour modification.`, 'info');
      });
    });

    this.container.querySelectorAll<HTMLFormElement>('[data-baume-sale-edit-form]').forEach((form) => {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const row = this.history.find((item) => item.id === form.dataset.baumeSaleEditForm);
        if (!row) return;
        const data = new FormData(form);
        try {
          await updateReceiptRecordInSupabase(
            row,
            {
              status: String(data.get('status') ?? row.status) as ReceiptStatus,
              senderName: String(data.get('senderName') ?? ''),
              senderPhone: String(data.get('senderPhone') ?? ''),
              amountEur: Number(data.get('amountEur') ?? row.amount_eur),
              operatorName: String(data.get('operatorName') ?? ''),
              operatorNote: String(data.get('operatorNote') ?? ''),
              recipientName: String(data.get('recipientName') ?? ''),
              recipientContact: String(data.get('recipientContact') ?? ''),
            },
            loadDispatchSettings()
          );
          this.editingSaleId = null;
          this.onToast(`Facture ${row.receipt_number} mise à jour.`);
          await this.onSaved();
        } catch (err) {
          this.onToast(err instanceof Error ? err.message : 'Modification facture impossible', 'error');
        }
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-baume-sale-delete]').forEach((button) => {
      button.addEventListener('click', async () => {
        const row = this.history.find((item) => item.id === button.dataset.baumeSaleDelete);
        if (!row || !window.confirm(`Supprimer la facture ${row.receipt_number} ?`)) return;
        try {
          await deleteReceiptFromSupabase(row, loadDispatchSettings());
          this.onToast(`Facture ${row.receipt_number} supprimée.`, 'info');
          await this.onSaved();
        } catch (err) {
          this.onToast(err instanceof Error ? err.message : 'Suppression facture impossible', 'error');
        }
      });
    });
  }

  private bindBaumeBulkActions(): void {
    this.container.querySelector<HTMLButtonElement>('[data-bulk-apply-status="baume-tab-orders"]')?.addEventListener('click', async () => {
      const status = this.container.querySelector<HTMLSelectElement>('[data-bulk-status="baume-tab-orders"]')?.value as
        | BaumeOrderStatus
        | '';
      if (!status) {
        this.onToast('Choisissez un état à appliquer.', 'error');
        return;
      }
      const result = await runBulkMutations([...this.selectedOrderIds], async (id) => {
        await updateBaumeOrderStatus(id, status);
      });
      this.selectedOrderIds.clear();
      this.onToast(formatBulkMutationMessage('État des commandes baume', result), result.failed.length ? 'error' : 'success');
      await this.onSaved();
    });

    this.container.querySelector<HTMLButtonElement>('[data-bulk-delete="baume-tab-orders"]')?.addEventListener('click', async () => {
      const count = this.selectedOrderIds.size;
      if (!count || !window.confirm(`Supprimer ${count} commande${count > 1 ? 's' : ''} baume ?`)) return;
      const result = await runBulkMutations([...this.selectedOrderIds], async (id) => {
        const order = this.publicOrders.find((row) => row.id === id);
        if (!order) throw new Error('Commande introuvable.');
        const linked = resolveLinkedReceiptNumber(order.order_number, order.linked_receipt_number, this.history);
        if (linked) {
          const receipt = this.history.find((row) => row.receipt_number === linked);
          if (receipt) await deleteReceiptFromSupabase(receipt, loadDispatchSettings());
        }
        await deleteBaumeOrder(order.id);
      });
      this.selectedOrderIds.clear();
      this.onToast(formatBulkMutationMessage('Suppression des commandes baume', result), result.failed.length ? 'error' : 'info');
      await this.onSaved();
    });

    this.container.querySelector<HTMLButtonElement>('[data-bulk-apply-status="baume-sales"]')?.addEventListener('click', async () => {
      const status = this.container.querySelector<HTMLSelectElement>('[data-bulk-status="baume-sales"]')?.value as
        | ReceiptStatus
        | '';
      if (!status) {
        this.onToast('Choisissez un état à appliquer.', 'error');
        return;
      }
      const result = await runBulkMutations([...this.selectedSaleIds], async (id) => {
        const row = this.history.find((item) => item.id === id);
        if (!row) throw new Error('Facture introuvable.');
        await updateReceiptStatusInSupabase(row, status, loadDispatchSettings());
      });
      this.selectedSaleIds.clear();
      this.onToast(formatBulkMutationMessage('État des ventes baume', result), result.failed.length ? 'error' : 'success');
      await this.onSaved();
    });

    this.container.querySelector<HTMLButtonElement>('[data-bulk-delete="baume-sales"]')?.addEventListener('click', async () => {
      const count = this.selectedSaleIds.size;
      if (!count || !window.confirm(`Supprimer ${count} facture${count > 1 ? 's' : ''} baume ?`)) return;
      const result = await runBulkMutations([...this.selectedSaleIds], async (id) => {
        const row = this.history.find((item) => item.id === id);
        if (!row) throw new Error('Facture introuvable.');
        await deleteReceiptFromSupabase(row, loadDispatchSettings());
      });
      this.selectedSaleIds.clear();
      this.onToast(formatBulkMutationMessage('Suppression des ventes baume', result), result.failed.length ? 'error' : 'info');
      await this.onSaved();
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
    if (this.editingReceiptNumber) {
      this.receiptNumber = this.editingReceiptNumber;
    } else {
      this.receiptNumber = nextBaumeNumberFromSaved(
        this.history.map((row) => row.receipt_number),
        issuedAt
      );
    }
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
      cashBox: this.pendingOrder?.payment_method,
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
      exchangeRate: getSendRate(),
      netAmountFcfa: null,
    };

    const node = this.container.querySelector<HTMLElement>('#baume-export-node');
    if (!node) {
      this.onToast('Aperçu de vente introuvable.', 'error');
      return;
    }

    const cashSource = await promptCashSource({
      mode: 'in',
      defaultAmount: total,
      defaultBox: normalizeCashBoxId(this.pendingOrder?.payment_method) ?? 'ESPECES',
      title: 'Source des fonds de la vente',
    });
    if (!cashSource) {
      this.onToast('Enregistrement annulé : indiquez la source des fonds.', 'info');
      return;
    }
    form.cashReceivedEur = cashSource.amountEur;
    form.cashBox = cashSource.cashBox;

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
      this.editingReceiptNumber = null;
      this.extraFeeEur = 0;
      await this.onSaved();
    } catch (err) {
      this.onToast(err instanceof Error ? err.message : 'Enregistrement de la vente impossible.', 'error');
    }
  }
}
