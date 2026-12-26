import {
  computeOrderMarginAndGain,
  type ClientOrder,
  type ClientOrderStatus,
} from '@/services/clientOrders';
import {
  BAUME_ORDER_STATUS_LABEL,
  type BaumeOrder,
  type BaumeOrderStatus,
} from '@/services/baumeOrders';
import { ACCEPTED_PAYMENT_METHODS, paymentMethodLabel } from '@/components/PaymentMethods';
import { resolveLinkedReceiptNumber } from '@/services/orderInvoice';
import { BAUME_PRODUCTS } from '@/services/baumeSale';
import type { SupabaseReceiptRow } from '@/types/receipt';
import {
  renderBulkActionBar,
  renderRowSelectCheckbox,
  renderSelectAllCheckbox,
} from '@/components/receipt/adminBulkSelect';
import {
  formatWaitingAge,
  isTransferOverdue,
  waitingAgeMs,
  ANNOUNCED_DELAY_MS,
} from '@/services/dashboardDay';

export interface OrdersFilter {
  query: string;
  status: ClientOrderStatus | 'ALL';
}

export interface OrdersEditState {
  orderId: string | null;
  baumeOrderId: string | null;
}

const ORDER_STATUS_META: Record<ClientOrderStatus, { label: string; cls: string }> = {
  EN_ATTENTE: { label: 'En attente', cls: 'bg-[#B5AD9F]/20 text-[#F3EEE4] border-[#4A4338]' },
  ENCAISSE: { label: 'Encaissé', cls: 'bg-[#D0894A]/20 text-[#D0894A] border-[#D0894A]/50' },
  EN_COURS: { label: 'En cours', cls: 'bg-[#B5AD9F]/20 text-[#B5AD9F] border-[#B5AD9F]/50' },
  ENVOYE: { label: 'Envoyé', cls: 'bg-[#8EAA88]/20 text-[#8EAA88] border-[#8EAA88]/50' },
  PAYE: { label: 'Payé', cls: 'bg-[#8EAA88]/20 text-[#8EAA88] border-[#8EAA88]/50' },
  ANNULE: { label: 'Annulé', cls: 'bg-red-500/20 text-red-300 border-red-500/50' },
};

const inputCls =
  'w-full rounded-lg border border-[#4A4338] bg-[#1A1713] px-2.5 py-1.5 text-xs text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none';
const labelCls = 'block text-[10px] font-bold uppercase tracking-wider text-[#B5AD9F] mb-1';

function esc(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function filterClientOrders(orders: ClientOrder[], filter: OrdersFilter): ClientOrder[] {
  const q = filter.query.trim().toLowerCase();
  return orders.filter((o) => {
    if (filter.status !== 'ALL' && o.status !== filter.status) return false;
    if (q) {
      const hay = `${o.order_number} ${o.client_name} ${o.client_phone} ${o.client_email ?? ''} ${o.beneficiary_name ?? ''} ${o.beneficiary_contact ?? ''} ${o.service_type} ${o.linked_receipt_number ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filterBaumeOrders(orders: BaumeOrder[], filter: OrdersFilter): BaumeOrder[] {
  const q = filter.query.trim().toLowerCase();
  return orders.filter((order) => {
    if (filter.status !== 'ALL') {
      if (filter.status === 'ENCAISSE') return false;
      if (order.status !== filter.status) return false;
    }
    if (q) {
      const hay = `${order.order_number} ${order.client_name} ${order.client_phone} ${order.client_email ?? ''} ${order.product_name} ${order.payment_method} ${order.linked_receipt_number ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderClientOrderEditForm(order: ClientOrder): string {
  const statuses: ClientOrderStatus[] = ['EN_ATTENTE', 'ENCAISSE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE'];
  return `
    <form data-order-edit-form="${esc(order.id)}" class="mt-3 rounded-xl border border-[#C4A46A]/35 bg-[#1A1713] p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      <div>
        <label class="${labelCls}">Nom client</label>
        <input name="client_name" required value="${esc(order.client_name)}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">Téléphone</label>
        <input name="client_phone" required value="${esc(order.client_phone)}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">Email</label>
        <input name="client_email" type="email" value="${esc(order.client_email ?? '')}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">Bénéficiaire</label>
        <input name="beneficiary_name" value="${esc(order.beneficiary_name ?? '')}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">Contact bénéficiaire</label>
        <input name="beneficiary_contact" value="${esc(order.beneficiary_contact ?? '')}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">Montant envoyé (${esc(order.currency_sent)})</label>
        <input name="amount_sent" type="number" min="0.01" step="0.01" required value="${esc(order.amount_sent)}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">Pays</label>
        <input name="country" value="${esc(order.country ?? '')}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">Opérateur / canal</label>
        <input name="operator_name" value="${esc(order.operator_name ?? '')}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">État</label>
        <select name="status" class="${inputCls}">
          ${statuses
            .map((s) => `<option value="${s}" ${order.status === s ? 'selected' : ''}>${ORDER_STATUS_META[s].label}</option>`)
            .join('')}
        </select>
      </div>
      <div class="sm:col-span-2 lg:col-span-3">
        <label class="${labelCls}">Notes</label>
        <input name="notes" value="${esc(order.notes ?? '')}" class="${inputCls}" />
      </div>
      <p class="sm:col-span-2 lg:col-span-3 text-[11px] text-[#B5AD9F]">Le changement de montant recalcule la commission et le net à recevoir.</p>
      <div class="sm:col-span-2 lg:col-span-3 flex flex-wrap gap-2">
        <button type="submit" class="px-3 py-1.5 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">💾 Enregistrer</button>
        <button type="button" data-order-edit-cancel="${esc(order.id)}" class="px-3 py-1.5 rounded-lg border border-[#4A4338] text-xs font-bold text-[#B5AD9F] cursor-pointer">Annuler</button>
      </div>
    </form>
  `;
}

function renderBaumeOrderEditForm(order: BaumeOrder): string {
  const statuses: BaumeOrderStatus[] = ['EN_ATTENTE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE'];
  return `
    <form data-baume-order-edit-form="${esc(order.id)}" class="mt-3 rounded-xl border border-[#C4A46A]/35 bg-[#1A1713] p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      <div>
        <label class="${labelCls}">Nom client</label>
        <input name="client_name" required value="${esc(order.client_name)}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">WhatsApp</label>
        <input name="client_phone" required value="${esc(order.client_phone)}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">Email</label>
        <input name="client_email" type="email" value="${esc(order.client_email ?? '')}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">Produit</label>
        <select name="product_id" class="${inputCls}">
          ${BAUME_PRODUCTS.map(
            (product) =>
              `<option value="${product.id}" ${order.product_id === product.id ? 'selected' : ''}>${product.name}</option>`
          ).join('')}
        </select>
      </div>
      <div>
        <label class="${labelCls}">Quantité</label>
        <input name="quantity" type="number" min="1" max="99" required value="${esc(order.quantity)}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">Paiement</label>
        <select name="payment_method" class="${inputCls}">
          ${ACCEPTED_PAYMENT_METHODS.map(
            (method) =>
              `<option value="${method.id}" ${order.payment_method === method.id ? 'selected' : ''}>${method.label}</option>`
          ).join('')}
        </select>
      </div>
      <div>
        <label class="${labelCls}">Retrait / livraison</label>
        <select name="fulfillment" class="${inputCls}">
          <option value="RETRAIT" ${order.fulfillment === 'RETRAIT' ? 'selected' : ''}>Retrait</option>
          <option value="LIVRAISON" ${order.fulfillment === 'LIVRAISON' ? 'selected' : ''}>Livraison</option>
        </select>
      </div>
      <div>
        <label class="${labelCls}">État</label>
        <select name="status" class="${inputCls}">
          ${statuses
            .map(
              (status) =>
                `<option value="${status}" ${order.status === status ? 'selected' : ''}>${BAUME_ORDER_STATUS_LABEL[status]}</option>`
            )
            .join('')}
        </select>
      </div>
      <div class="sm:col-span-2">
        <label class="${labelCls}">Adresse de livraison</label>
        <input name="delivery_address" value="${esc(order.delivery_address ?? '')}" class="${inputCls}" />
      </div>
      <div class="sm:col-span-2 lg:col-span-3">
        <label class="${labelCls}">Notes</label>
        <input name="notes" value="${esc(order.notes ?? '')}" class="${inputCls}" />
      </div>
      <p class="sm:col-span-2 lg:col-span-3 text-[11px] text-[#B5AD9F]">Le total est recalculé : 5 € × quantité + 2 € si livraison.</p>
      <div class="sm:col-span-2 lg:col-span-3 flex flex-wrap gap-2">
        <button type="submit" class="px-3 py-1.5 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">💾 Enregistrer</button>
        <button type="button" data-baume-order-edit-cancel="${esc(order.id)}" class="px-3 py-1.5 rounded-lg border border-[#4A4338] text-xs font-bold text-[#B5AD9F] cursor-pointer">Annuler</button>
      </div>
    </form>
  `;
}

export function renderAdminOrdersTab(
  orders: ClientOrder[],
  filter: OrdersFilter,
  baumeOrders: BaumeOrder[] = [],
  history: SupabaseReceiptRow[] = [],
  editing: OrdersEditState = { orderId: null, baumeOrderId: null },
  selection: { orderIds?: Iterable<string>; baumeOrderIds?: Iterable<string> } = {}
): string {
  const filtered = filterClientOrders(orders, filter);
  const selectedOrderIds = new Set(selection.orderIds ?? []);
  const selectedBaumeOrderIds = new Set(selection.baumeOrderIds ?? []);
  const statusOptions: ClientOrderStatus[] = [
    'EN_ATTENTE',
    'ENCAISSE',
    'EN_COURS',
    'ENVOYE',
    'PAYE',
    'ANNULE',
  ];
  const orderStatusChoices = statusOptions.map((status) => ({
    value: status,
    label: ORDER_STATUS_META[status].label,
  }));

  return `
    <div class="bg-[#1A1713] border border-[#4A4338] rounded-2xl p-5 space-y-4 shadow-xl">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#4A4338] pb-3">
        <div>
          <h2 class="text-base font-extrabold text-[#F3EEE4]">🛒 Commandes clients (plateforme en ligne)</h2>
          <p class="text-xs text-[#B5AD9F]">
            ${filtered.length} commande(s) transfert affichée(s) sur ${orders.length} · ${baumeOrders.length} commande(s) baume · Modifier, changer l’état ou supprimer. Le changement de statut notifie le client par email s'il en a fourni un.
          </p>
        </div>
        <button type="button" id="btn-refresh-orders" class="px-3 py-1.5 rounded-lg bg-[#C4A46A]/20 border border-[#C4A46A]/50 text-xs font-bold text-[#F3EEE4] hover:bg-[#C4A46A]/30 cursor-pointer">
          ↻ Actualiser
        </button>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input
          id="orders-filter-query"
          type="text"
          value="${esc(filter.query)}"
          placeholder="Rechercher CMD-..., nom, téléphone, email, bénéficiaire..."
          class="rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] placeholder-[#B5AD9F] focus:border-[#C4A46A] focus:outline-none"
        />
        <select
          id="orders-filter-status"
          class="rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none"
        >
          <option value="ALL" ${filter.status === 'ALL' ? 'selected' : ''}>Tous les statuts</option>
          ${statusOptions
            .map(
              (s) =>
                `<option value="${s}" ${filter.status === s ? 'selected' : ''}>${ORDER_STATUS_META[s].label}</option>`
            )
            .join('')}
        </select>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        ${renderSelectAllCheckbox(
          'orders',
          filtered.map((order) => order.id),
          selectedOrderIds
        )}
      </div>
      ${renderBulkActionBar({
        list: 'orders',
        count: selectedOrderIds.size,
        statusOptions: orderStatusChoices,
      })}

      ${
        filtered.length === 0
          ? `<div class="py-10 text-center text-sm text-[#B5AD9F] border border-dashed border-[#4A4338] rounded-xl">
               Aucune commande client ne correspond aux filtres.
             </div>`
          : `<div class="space-y-3 max-h-[640px] overflow-y-auto pr-1">
               ${filtered
                 .map((o) => {
                   const st = ORDER_STATUS_META[o.status];
                   const hasDisbursed =
                     typeof o.actual_cost_eur === 'number' &&
                     Number.isFinite(o.actual_cost_eur) &&
                     o.actual_cost_eur >= 0;
                   const marginInfo = hasDisbursed
                     ? computeOrderMarginAndGain(o, Number(o.actual_cost_eur))
                     : null;
                   const linkedReceipt = resolveLinkedReceiptNumber(
                     o.order_number,
                     o.linked_receipt_number,
                     history
                   );
                   const isEditing = editing.orderId === o.id;
                   return `
                     <div data-order-id="${esc(o.id)}" class="rounded-xl border border-[#4A4338] bg-[#100E0B] p-4 space-y-3">
                       <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                       <div class="space-y-1">
                         <div class="flex flex-wrap items-center gap-2">
                           ${renderRowSelectCheckbox('orders', o.id, selectedOrderIds.has(o.id))}
                           <span class="font-mono text-sm font-extrabold text-[#C4A46A]">${esc(o.order_number)}</span>
                           <span class="px-2 py-0.5 rounded-full border text-[11px] font-bold ${st.cls}">${st.label}</span>
                           <span class="px-2 py-0.5 rounded bg-[#4A4338] text-[#B5AD9F] text-[11px] font-semibold">${esc(o.service_type)}</span>
                           <span class="text-xs text-[#B5AD9F]">${new Date(o.created_at).toLocaleString('fr-FR')}</span>
                           <span class="px-2 py-0.5 rounded text-[11px] font-bold ${
                             isTransferOverdue(o.created_at, o.status)
                               ? 'bg-[#D0894A]/20 text-[#D0894A] border border-[#D0894A]/40'
                               : 'bg-[#4A4338] text-[#B5AD9F]'
                           }">Attente ${esc(formatWaitingAge(o.created_at))}${
                             isTransferOverdue(o.created_at, o.status) ? ' · délai 5 min dépassé' : ''
                           }</span>
                           ${
                             linkedReceipt
                               ? `<span class="px-2 py-0.5 rounded border border-[#8EAA88]/40 bg-[#8EAA88]/10 text-[#8EAA88] text-[11px] font-bold">Facture ${esc(linkedReceipt)}</span>`
                               : ''
                           }
                         </div>
                         <div class="text-sm font-semibold text-[#F3EEE4]">
                           Client : ${esc(o.client_name)} (${esc(o.client_phone)})
                           ${o.client_email ? `<span class="text-xs text-[#B5AD9F] ml-1">· 📧 ${esc(o.client_email)}</span>` : ''}
                         </div>
                         <div class="text-xs text-[#B5AD9F]">
                           Bénéficiaire : <strong>${esc(o.beneficiary_name || '—')}</strong> (${esc(o.beneficiary_contact || '—')})
                           · <span class="text-[#C4A46A] font-bold">${Number(o.amount_sent).toLocaleString('fr-FR')} ${esc(o.currency_sent)}</span>
                           · Comm. <span class="text-[#F3EEE4] font-semibold">${Number(o.commission_eur).toFixed(2)} €</span>
                           → <span class="text-[#8EAA88] font-bold">${Number(o.net_receive).toLocaleString('fr-FR')} ${esc(o.currency_receive)}</span>
                         </div>
                         ${
                           marginInfo
                             ? `<div class="inline-flex flex-wrap items-center gap-2 mt-1 px-2.5 py-1 rounded-lg border border-[#D0894A]/35 bg-[#100E0B] text-[11px] tabular-nums">
                                  <span class="text-[#B5AD9F]">Déboursé : <strong class="text-[#F3EEE4]">${Number(o.actual_cost_eur).toFixed(2)} €</strong></span>
                                  <span class="text-[#B5AD9F]">·</span>
                                  <span class="text-[#B5AD9F]">Marge : <strong class="${marginInfo.marginEur >= 0 ? 'text-[#8EAA88]' : 'text-red-400'}">${marginInfo.marginEur >= 0 ? '+' : ''}${marginInfo.marginEur.toFixed(2)} €</strong></span>
                                  <span class="text-[#B5AD9F]">·</span>
                                  <span class="text-[#D0894A] font-bold">Gain total (comm. + marge) : ${marginInfo.totalGainEur.toFixed(2)} €</span>
                                </div>`
                             : ''
                         }
                         ${o.notes ? `<div class="text-[11px] text-[#D0894A]">Note : ${esc(o.notes)}</div>` : ''}
                       </div>

                       <div class="flex flex-wrap items-center gap-2">
                         <div class="flex items-center gap-1 rounded-lg border border-[#4A4338] bg-[#1A1713] px-2 py-1">
                           <label class="text-[10px] font-bold text-[#B5AD9F] whitespace-nowrap" for="cost-${esc(o.id)}">Déboursé (€)</label>
                           <input
                             id="cost-${esc(o.id)}"
                             type="number"
                             min="0"
                             step="0.01"
                             data-order-cost-input="${esc(o.id)}"
                             value="${hasDisbursed ? esc(o.actual_cost_eur) : ''}"
                             placeholder="Ex: 975"
                             class="w-20 bg-transparent text-xs font-bold text-[#F3EEE4] tabular-nums focus:outline-none placeholder-[#B5AD9F]"
                           />
                           <button
                             type="button"
                             data-order-save-cost="${esc(o.id)}"
                             title="Enregistrer le montant déboursé et additionner la marge à la commission"
                             class="px-2 py-0.5 rounded bg-[#8EAA88] hover:bg-[#8EAA88] text-[#100E0B] text-[11px] font-extrabold cursor-pointer"
                           >
                             💾
                           </button>
                         </div>
                         ${
                           o.payment_proof_path
                             ? `<button type="button" data-order-open-proof="${esc(o.payment_proof_path)}" class="px-2.5 py-1.5 rounded-lg border border-[#D0894A]/50 bg-[#D0894A]/10 text-[#D0894A] text-xs font-bold hover:bg-[#D0894A]/20 cursor-pointer">
                                  📄 Preuve
                                </button>`
                             : ''
                         }
                         <select data-order-status-select="${esc(o.id)}" class="rounded-lg border border-[#4A4338] bg-[#1A1713] px-2.5 py-1.5 text-xs font-bold text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none">
                           ${statusOptions
                             .map(
                               (s) =>
                                 `<option value="${s}" ${o.status === s ? 'selected' : ''}>${ORDER_STATUS_META[s].label}</option>`
                             )
                             .join('')}
                         </select>
                         <button type="button" data-order-edit="${esc(o.id)}" class="px-2.5 py-1.5 rounded-lg border border-[#C4A46A]/45 text-[#F3EEE4] text-xs font-bold hover:bg-[#C4A46A]/15 cursor-pointer">
                           ${isEditing ? '✖ Fermer' : '✏️ Modifier'}
                         </button>
                         <button type="button" data-order-delete="${esc(o.id)}" class="px-2.5 py-1.5 rounded-lg border border-red-500/40 text-red-300 text-xs font-bold hover:bg-red-500/15 cursor-pointer">
                           🗑️ Supprimer
                         </button>
                         <button type="button" data-order-to-invoice="${esc(o.id)}" class="px-3 py-1.5 rounded-lg bg-[#C4A46A] hover:bg-[#D4B67A] text-[#100E0B] text-xs font-extrabold cursor-pointer">
                           ⚡ ${linkedReceipt ? 'Réémettre la facture' : 'Émettre la facture'}
                         </button>
                       </div>
                       </div>
                       ${isEditing ? renderClientOrderEditForm(o) : ''}
                     </div>
                   `;
                 })
                 .join('')}
             </div>`
      }
    </div>
    ${renderBaumeOrdersPanel(
      filterBaumeOrders(baumeOrders, filter),
      history,
      editing.baumeOrderId,
      selectedBaumeOrderIds
    )}
  `;
}

function renderBaumeOrdersPanel(
  baumeOrders: BaumeOrder[],
  history: SupabaseReceiptRow[],
  editingBaumeOrderId: string | null,
  selectedBaumeOrderIds: Set<string>
): string {
  const statuses: BaumeOrderStatus[] = ['EN_ATTENTE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE'];
  return `
    <div class="bg-[#1A1713] border border-[#4A4338] rounded-2xl p-5 space-y-4 shadow-xl mt-5">
      <div>
        <h2 class="text-base font-extrabold text-[#F3EEE4]">🧴 Commandes baumes</h2>
        <p class="text-xs text-[#B5AD9F]">${baumeOrders.length} commande(s) publique(s) · Modifier, changer l’état ou supprimer · livraison 2 € dans un rayon de 5 km autour de Platia Amerikis, ou retrait sur place.</p>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        ${renderSelectAllCheckbox(
          'baume-orders',
          baumeOrders.map((order) => order.id),
          selectedBaumeOrderIds
        )}
      </div>
      ${renderBulkActionBar({
        list: 'baume-orders',
        count: selectedBaumeOrderIds.size,
        statusOptions: statuses.map((status) => ({ value: status, label: BAUME_ORDER_STATUS_LABEL[status] })),
      })}
      ${
        baumeOrders.length === 0
          ? `<div class="py-8 text-center text-sm text-[#B5AD9F] border border-dashed border-[#4A4338] rounded-xl">Aucune commande baume enregistrée.</div>`
          : `<div class="space-y-3 max-h-[520px] overflow-y-auto pr-1">
              ${baumeOrders
                .map((order) => {
                  const linkedReceipt = resolveLinkedReceiptNumber(
                    order.order_number,
                    order.linked_receipt_number,
                    history
                  );
                  const isEditing = editingBaumeOrderId === order.id;
                  return `
                    <div data-baume-order-id="${esc(order.id)}" class="rounded-xl border border-[#4A4338] bg-[#100E0B] p-4 space-y-3">
                      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div class="space-y-1">
                        <div class="flex flex-wrap items-center gap-2">
                          ${renderRowSelectCheckbox('baume-orders', order.id, selectedBaumeOrderIds.has(order.id))}
                          <span class="font-mono text-sm font-extrabold text-[#C4A46A]">${esc(order.order_number)}</span>
                          <span class="px-2 py-0.5 rounded bg-[#4A4338] text-[#B5AD9F] text-[11px] font-semibold">${esc(BAUME_ORDER_STATUS_LABEL[order.status])}</span>
                          <span class="text-xs text-[#B5AD9F]">${new Date(order.created_at).toLocaleString('fr-FR')}</span>
                          <span class="px-2 py-0.5 rounded text-[11px] font-bold ${
                            (order.status === 'EN_ATTENTE' || order.status === 'EN_COURS') &&
                            waitingAgeMs(order.created_at) > ANNOUNCED_DELAY_MS
                              ? 'bg-[#D0894A]/20 text-[#D0894A] border border-[#D0894A]/40'
                              : 'bg-[#4A4338] text-[#B5AD9F]'
                          }">Attente ${esc(formatWaitingAge(order.created_at))}${
                            (order.status === 'EN_ATTENTE' || order.status === 'EN_COURS') &&
                            waitingAgeMs(order.created_at) > ANNOUNCED_DELAY_MS
                              ? ' · délai 5 min dépassé'
                              : ''
                          }</span>
                          ${
                            linkedReceipt
                              ? `<span class="px-2 py-0.5 rounded border border-[#8EAA88]/40 bg-[#8EAA88]/10 text-[#8EAA88] text-[11px] font-bold">Facture ${esc(linkedReceipt)}</span>`
                              : ''
                          }
                        </div>
                        <div class="text-sm font-semibold text-[#F3EEE4]">${esc(order.client_name)} (${esc(order.client_phone)})${order.client_email ? ` · 📧 ${esc(order.client_email)}` : ''}</div>
                        <div class="text-xs text-[#B5AD9F]">${esc(order.product_name)} × ${order.quantity} · ${Number(order.total_eur).toFixed(2)} € · ${order.fulfillment === 'LIVRAISON' ? `Livraison 5 km : ${esc(order.delivery_address)}` : `Retrait : ${esc(order.pickup_place || 'Platia Amerikis')}`} · ${esc(paymentMethodLabel(order.payment_method))}</div>
                        <div class="text-[11px] ${order.payment_proof_path ? 'text-[#D0894A]' : 'text-[#B5AD9F]'}">${order.payment_proof_path ? 'Preuve de paiement jointe' : 'Aucune preuve de paiement'}</div>
                      </div>
                      <div class="flex flex-wrap items-center gap-2">
                        ${
                          order.payment_proof_path
                            ? `<button type="button" data-order-open-proof="${esc(order.payment_proof_path)}" class="px-2.5 py-1.5 rounded-lg border border-[#D0894A]/50 bg-[#D0894A]/10 text-[#D0894A] text-xs font-bold hover:bg-[#D0894A]/20 cursor-pointer">
                                 📄 Preuve
                               </button>`
                            : ''
                        }
                        <select data-baume-order-status="${esc(order.id)}" class="rounded-lg border border-[#4A4338] bg-[#1A1713] px-2.5 py-1.5 text-xs font-bold text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none">
                          ${statuses
                            .map(
                              (status) =>
                                `<option value="${status}" ${order.status === status ? 'selected' : ''}>${BAUME_ORDER_STATUS_LABEL[status]}</option>`
                            )
                            .join('')}
                        </select>
                        <button type="button" data-baume-order-edit="${esc(order.id)}" class="px-2.5 py-1.5 rounded-lg border border-[#C4A46A]/45 text-[#F3EEE4] text-xs font-bold hover:bg-[#C4A46A]/15 cursor-pointer">
                          ${isEditing ? '✖ Fermer' : '✏️ Modifier'}
                        </button>
                        <button type="button" data-baume-order-delete="${esc(order.id)}" class="px-2.5 py-1.5 rounded-lg border border-red-500/40 text-red-300 text-xs font-bold hover:bg-red-500/15 cursor-pointer">
                          🗑️ Supprimer
                        </button>
                        <button type="button" data-baume-order-to-invoice="${esc(order.id)}" class="px-3 py-1.5 rounded-lg bg-[#C4A46A] hover:bg-[#D4B67A] text-[#100E0B] text-xs font-extrabold cursor-pointer">
                          ⚡ ${linkedReceipt ? 'Réémettre la facture' : 'Émettre la facture'}
                        </button>
                      </div>
                      </div>
                      ${isEditing ? renderBaumeOrderEditForm(order) : ''}
                    </div>
                  `;
                })
                .join('')}
            </div>`
      }
    </div>
  `;
}
