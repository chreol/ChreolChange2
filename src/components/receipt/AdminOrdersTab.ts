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
import { paymentMethodLabel } from '@/components/PaymentMethods';
import { resolveLinkedReceiptNumber } from '@/services/orderInvoice';
import type { SupabaseReceiptRow } from '@/types/receipt';

export interface OrdersFilter {
  query: string;
  status: ClientOrderStatus | 'ALL';
}

const ORDER_STATUS_META: Record<ClientOrderStatus, { label: string; cls: string }> = {
  EN_ATTENTE: { label: 'En attente', cls: 'bg-zinc-500/20 text-zinc-200 border-zinc-400/40' },
  ENCAISSE: { label: 'Encaissé', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/50' },
  EN_COURS: { label: 'En cours', cls: 'bg-blue-500/20 text-blue-300 border-blue-500/50' },
  ENVOYE: { label: 'Envoyé', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50' },
  PAYE: { label: 'Payé', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50' },
  ANNULE: { label: 'Annulé', cls: 'bg-red-500/20 text-red-300 border-red-500/50' },
};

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

export function renderAdminOrdersTab(
  orders: ClientOrder[],
  filter: OrdersFilter,
  baumeOrders: BaumeOrder[] = [],
  history: SupabaseReceiptRow[] = []
): string {
  const filtered = filterClientOrders(orders, filter);
  const statusOptions: ClientOrderStatus[] = [
    'EN_ATTENTE',
    'ENCAISSE',
    'EN_COURS',
    'ENVOYE',
    'PAYE',
    'ANNULE',
  ];

  return `
    <div class="bg-[#141418] border border-[#27272A] rounded-2xl p-5 space-y-4 shadow-xl">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#27272A] pb-3">
        <div>
          <h2 class="text-base font-extrabold text-white">🛒 Commandes clients (plateforme en ligne)</h2>
          <p class="text-xs text-zinc-400">
            ${filtered.length} commande(s) transfert affichée(s) sur ${orders.length} · ${baumeOrders.length} commande(s) baume · Le changement de statut notifie le client par email s'il en a fourni un.
          </p>
        </div>
        <button type="button" id="btn-refresh-orders" class="px-3 py-1.5 rounded-lg bg-[#C59A4A]/20 border border-[#C59A4A]/50 text-xs font-bold text-[#E8D8B8] hover:bg-[#C59A4A]/30 cursor-pointer">
          ↻ Actualiser
        </button>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input
          id="orders-filter-query"
          type="text"
          value="${esc(filter.query)}"
          placeholder="Rechercher CMD-..., nom, téléphone, email, bénéficiaire..."
          class="rounded-lg border border-[#27272A] bg-[#0B0B0D] px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-[#C59A4A] focus:outline-none"
        />
        <select
          id="orders-filter-status"
          class="rounded-lg border border-[#27272A] bg-[#0B0B0D] px-3 py-2 text-sm text-white focus:border-[#C59A4A] focus:outline-none"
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

      ${
        filtered.length === 0
          ? `<div class="py-10 text-center text-sm text-zinc-500 border border-dashed border-[#27272A] rounded-xl">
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
                   return `
                     <div data-order-id="${esc(o.id)}" class="rounded-xl border border-[#27272A] bg-[#0B0B0D] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                       <div class="space-y-1">
                         <div class="flex flex-wrap items-center gap-2">
                           <span class="font-mono text-sm font-extrabold text-[#C59A4A]">${esc(o.order_number)}</span>
                           <span class="px-2 py-0.5 rounded-full border text-[11px] font-bold ${st.cls}">${st.label}</span>
                           <span class="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[11px] font-semibold">${esc(o.service_type)}</span>
                           <span class="text-xs text-zinc-500">${new Date(o.created_at).toLocaleString('fr-FR')}</span>
                           ${
                             linkedReceipt
                               ? `<span class="px-2 py-0.5 rounded border border-emerald-400/40 bg-emerald-500/10 text-emerald-300 text-[11px] font-bold">Facture ${esc(linkedReceipt)}</span>`
                               : ''
                           }
                         </div>
                         <div class="text-sm font-semibold text-white">
                           Client : ${esc(o.client_name)} (${esc(o.client_phone)})
                           ${o.client_email ? `<span class="text-xs text-blue-300 ml-1">· 📧 ${esc(o.client_email)}</span>` : ''}
                         </div>
                         <div class="text-xs text-zinc-300">
                           Bénéficiaire : <strong>${esc(o.beneficiary_name || '—')}</strong> (${esc(o.beneficiary_contact || '—')})
                           · <span class="text-[#C59A4A] font-bold">${Number(o.amount_sent).toLocaleString('fr-FR')} ${esc(o.currency_sent)}</span>
                           · Comm. <span class="text-zinc-200 font-semibold">${Number(o.commission_eur).toFixed(2)} €</span>
                           → <span class="text-emerald-400 font-bold">${Number(o.net_receive).toLocaleString('fr-FR')} ${esc(o.currency_receive)}</span>
                         </div>
                         ${
                           marginInfo
                             ? `<div class="inline-flex flex-wrap items-center gap-2 mt-1 px-2.5 py-1 rounded-lg border border-amber-400/35 bg-[#120E0C] text-[11px] tabular-nums">
                                  <span class="text-zinc-300">Déboursé : <strong class="text-white">${Number(o.actual_cost_eur).toFixed(2)} €</strong></span>
                                  <span class="text-zinc-500">·</span>
                                  <span class="text-zinc-300">Marge : <strong class="${marginInfo.marginEur >= 0 ? 'text-emerald-400' : 'text-red-400'}">${marginInfo.marginEur >= 0 ? '+' : ''}${marginInfo.marginEur.toFixed(2)} €</strong></span>
                                  <span class="text-zinc-500">·</span>
                                  <span class="text-amber-300 font-bold">Gain total (comm. + marge) : ${marginInfo.totalGainEur.toFixed(2)} €</span>
                                </div>`
                             : ''
                         }
                         ${o.notes ? `<div class="text-[11px] text-amber-300">Note : ${esc(o.notes)}</div>` : ''}
                       </div>

                       <div class="flex flex-wrap items-center gap-2">
                         <div class="flex items-center gap-1 rounded-lg border border-[#27272A] bg-[#141418] px-2 py-1">
                           <label class="text-[10px] font-bold text-zinc-400 whitespace-nowrap" for="cost-${esc(o.id)}">Déboursé (€)</label>
                           <input
                             id="cost-${esc(o.id)}"
                             type="number"
                             min="0"
                             step="0.01"
                             data-order-cost-input="${esc(o.id)}"
                             value="${hasDisbursed ? esc(o.actual_cost_eur) : ''}"
                             placeholder="Ex: 975"
                             class="w-20 bg-transparent text-xs font-bold text-white tabular-nums focus:outline-none placeholder-zinc-600"
                           />
                           <button
                             type="button"
                             data-order-save-cost="${esc(o.id)}"
                             title="Enregistrer le montant déboursé et additionner la marge à la commission"
                             class="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-extrabold cursor-pointer"
                           >
                             💾
                           </button>
                         </div>
                         ${
                           o.payment_proof_path
                             ? `<button type="button" data-order-open-proof="${esc(o.payment_proof_path)}" class="px-2.5 py-1.5 rounded-lg border border-amber-400/50 bg-amber-500/10 text-amber-300 text-xs font-bold hover:bg-amber-500/20 cursor-pointer">
                                  📄 Preuve
                                </button>`
                             : ''
                         }
                         <select data-order-status-select="${esc(o.id)}" class="rounded-lg border border-[#27272A] bg-[#141418] px-2.5 py-1.5 text-xs font-bold text-white focus:border-[#C59A4A] focus:outline-none">
                           ${statusOptions
                             .map(
                               (s) =>
                                 `<option value="${s}" ${o.status === s ? 'selected' : ''}>${ORDER_STATUS_META[s].label}</option>`
                             )
                             .join('')}
                         </select>
                         <button type="button" data-order-to-invoice="${esc(o.id)}" class="px-3 py-1.5 rounded-lg bg-[#C59A4A] hover:bg-[#d8ad5d] text-[#0B0B0D] text-xs font-extrabold cursor-pointer">
                           ⚡ ${linkedReceipt ? 'Réémettre la facture' : 'Émettre la facture'}
                         </button>
                       </div>
                     </div>
                   `;
                 })
                 .join('')}
             </div>`
      }
    </div>
    ${renderBaumeOrdersPanel(filterBaumeOrders(baumeOrders, filter), history)}
  `;
}

function renderBaumeOrdersPanel(baumeOrders: BaumeOrder[], history: SupabaseReceiptRow[]): string {
  const statuses: BaumeOrderStatus[] = ['EN_ATTENTE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE'];
  return `
    <div class="bg-[#141418] border border-[#27272A] rounded-2xl p-5 space-y-4 shadow-xl mt-5">
      <div>
        <h2 class="text-base font-extrabold text-white">🧴 Commandes baumes</h2>
        <p class="text-xs text-zinc-400">${baumeOrders.length} commande(s) publique(s) · livraison 2 € dans un rayon de 5 km autour de Platia Amerikis, ou retrait sur place.</p>
      </div>
      ${
        baumeOrders.length === 0
          ? `<div class="py-8 text-center text-sm text-zinc-500 border border-dashed border-[#27272A] rounded-xl">Aucune commande baume enregistrée.</div>`
          : `<div class="space-y-3 max-h-[520px] overflow-y-auto pr-1">
              ${baumeOrders
                .map((order) => {
                  const linkedReceipt = resolveLinkedReceiptNumber(
                    order.order_number,
                    order.linked_receipt_number,
                    history
                  );
                  return `
                    <div data-baume-order-id="${esc(order.id)}" class="rounded-xl border border-[#27272A] bg-[#0B0B0D] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div class="space-y-1">
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="font-mono text-sm font-extrabold text-[#C59A4A]">${esc(order.order_number)}</span>
                          <span class="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[11px] font-semibold">${esc(BAUME_ORDER_STATUS_LABEL[order.status])}</span>
                          <span class="text-xs text-zinc-500">${new Date(order.created_at).toLocaleString('fr-FR')}</span>
                          ${
                            linkedReceipt
                              ? `<span class="px-2 py-0.5 rounded border border-emerald-400/40 bg-emerald-500/10 text-emerald-300 text-[11px] font-bold">Facture ${esc(linkedReceipt)}</span>`
                              : ''
                          }
                        </div>
                        <div class="text-sm font-semibold text-white">${esc(order.client_name)} (${esc(order.client_phone)})${order.client_email ? ` · 📧 ${esc(order.client_email)}` : ''}</div>
                        <div class="text-xs text-zinc-300">${esc(order.product_name)} × ${order.quantity} · ${Number(order.total_eur).toFixed(2)} € · ${order.fulfillment === 'LIVRAISON' ? `Livraison 5 km : ${esc(order.delivery_address)}` : `Retrait : ${esc(order.pickup_place || 'Platia Amerikis')}`} · ${esc(paymentMethodLabel(order.payment_method))}</div>
                        <div class="text-[11px] ${order.payment_proof_path ? 'text-amber-300' : 'text-zinc-500'}">${order.payment_proof_path ? 'Preuve de paiement jointe' : 'Aucune preuve de paiement'}</div>
                      </div>
                      <div class="flex flex-wrap items-center gap-2">
                        ${
                          order.payment_proof_path
                            ? `<button type="button" data-order-open-proof="${esc(order.payment_proof_path)}" class="px-2.5 py-1.5 rounded-lg border border-amber-400/50 bg-amber-500/10 text-amber-300 text-xs font-bold hover:bg-amber-500/20 cursor-pointer">
                                 📄 Preuve
                               </button>`
                            : ''
                        }
                        <select data-baume-order-status="${esc(order.id)}" class="rounded-lg border border-[#27272A] bg-[#141418] px-2.5 py-1.5 text-xs font-bold text-white focus:border-[#C59A4A] focus:outline-none">
                          ${statuses
                            .map(
                              (status) =>
                                `<option value="${status}" ${order.status === status ? 'selected' : ''}>${BAUME_ORDER_STATUS_LABEL[status]}</option>`
                            )
                            .join('')}
                        </select>
                        <button type="button" data-baume-order-to-invoice="${esc(order.id)}" class="px-3 py-1.5 rounded-lg bg-[#C59A4A] hover:bg-[#d8ad5d] text-[#0B0B0D] text-xs font-extrabold cursor-pointer">
                          ⚡ ${linkedReceipt ? 'Réémettre la facture' : 'Émettre la facture'}
                        </button>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>`
      }
    </div>
  `;
}
