import type { ReceiptServiceType, ReceiptStatus, SupabaseReceiptRow } from '@/types/receipt';
import { STATUS_META } from '@/components/receipt/StatusBadge';
import { commissionDeltaForRow, resolveReceiptServiceType } from '@/services/receiptAnalytics';
import { filterRowsByPeriod, type PeriodFilter } from '@/services/receiptReportExport';
import { renderPeriodSelectorBar } from '@/components/receipt/DashboardOverviewTab';
import { receiptEditDefaults } from '@/services/adminRecordMutations';
import {
  renderBulkActionBar,
  renderRowSelectCheckbox,
  renderSelectAllCheckbox,
} from '@/components/receipt/adminBulkSelect';

export interface HistoryFilters {
  query: string;
  date: string;
  status: ReceiptStatus | 'ALL';
  serviceType: ReceiptServiceType | 'ALL';
}

const SERVICE_BADGE: Record<ReceiptServiceType, { label: string; cls: string }> = {
  MM_ENVOI: {
    label: 'Envoi MM',
    cls: 'bg-[#D0894A]/15 text-[#D0894A] border-[#D0894A]/40',
  },
  MM_RETRAIT: {
    label: 'Retrait MM',
    cls: 'bg-[#8EAA88]/15 text-[#8EAA88] border-[#8EAA88]/40',
  },
  PAYPAL: {
    label: 'PayPal',
    cls: 'bg-[#C4A46A]/15 text-[#C4A46A] border-[#C4A46A]/40',
  },
  B2B: {
    label: 'B2B',
    cls: 'bg-[#F3EEE4]/15 text-[#F3EEE4] border-[#4A4338]',
  },
  VIREMENT: {
    label: 'Virement',
    cls: 'bg-[#B5AD9F]/15 text-[#B5AD9F] border-[#B5AD9F]/40',
  },
  SORTIES: {
    label: 'Sorties',
    cls: 'bg-red-500/15 text-red-300 border-red-500/40',
  },
  BAUME: {
    label: 'Baume',
    cls: 'bg-[#8EAA88]/15 text-[#8EAA88] border-[#8EAA88]/40',
  },
};

const ADMIN_STATUS_CHIP: Record<ReceiptStatus, string> = {
  ENCAISSE: 'bg-[#D0894A]/15 text-[#D0894A] border-[#D0894A]/40',
  EN_COURS: 'bg-[#B5AD9F]/15 text-[#F3EEE4] border-[#4A4338]',
  ENVOYE: 'bg-[#8EAA88]/15 text-[#8EAA88] border-[#8EAA88]/40',
  PAYE: 'bg-[#8EAA88]/15 text-[#8EAA88] border-[#8EAA88]/40',
  ANNULE: 'bg-red-500/15 text-red-300 border-red-500/40',
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderSentBadge(label: string, sentAt: string | null): string {
  if (sentAt) {
    const timeStr = new Date(sentAt).toLocaleString('fr-FR');
    return `<span class="inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold bg-[#8EAA88]/15 text-[#8EAA88] border-[#8EAA88]/40" title="${escapeHtml(timeStr)}">${escapeHtml(label)}: Envoyé</span>`;
  }
  return `<span class="inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold bg-[#D0894A]/10 text-[#D0894A] border-[#D0894A]/30">${escapeHtml(label)}: Non envoyé</span>`;
}

export function filterSupabaseReceipts(
  rows: SupabaseReceiptRow[],
  filters: HistoryFilters,
  periodFilter?: PeriodFilter
): SupabaseReceiptRow[] {
  const periodRows = periodFilter ? filterRowsByPeriod(rows, periodFilter) : rows;
  const q = filters.query.trim().toLowerCase();
  return periodRows.filter((row) => {
    if (filters.status !== 'ALL' && row.status !== filters.status) return false;
    if (filters.serviceType !== 'ALL' && resolveReceiptServiceType(row) !== filters.serviceType) {
      return false;
    }
    if (filters.date && !row.created_at.startsWith(filters.date)) return false;
    if (q) {
      const fullPayload = [
        row.receipt_number,
        row.control_code,
        row.status,
        row.service_executant,
        row.duplicate_note ?? '',
        row.canal,
        row.sender_name ?? '',
        row.sender_phone,
        row.operator_name,
        String(row.amount_eur),
        String(row.net_amount),
        String(row.net_amount_fcfa ?? ''),
        JSON.stringify(row.recipient_data ?? {}),
      ]
        .join(' ')
        .toLowerCase();
      if (!fullPayload.includes(q)) return false;
    }
    return true;
  });
}

const RECEIPT_STATUSES: ReceiptStatus[] = ['ENCAISSE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE'];

function renderReceiptEditForm(row: SupabaseReceiptRow): string {
  const values = receiptEditDefaults(row);
  const inputCls =
    'w-full rounded-lg border border-[#4A4338] bg-[#1A1713] px-2.5 py-1.5 text-xs text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none';
  const labelCls = 'block text-[10px] font-bold uppercase tracking-wider text-[#B5AD9F] mb-1';
  const contactLabel =
    row.canal === 'paypal' ? 'Identifiant PayPal' : row.canal === 'virement' ? 'IBAN / compte' : 'Téléphone bénéficiaire';
  return `
    <form data-receipt-edit-form="${escapeHtml(row.id)}" class="mt-3 rounded-xl border border-[#C4A46A]/35 bg-[#1A1713] p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      <div>
        <label class="${labelCls}">Expéditeur</label>
        <input name="senderName" value="${escapeHtml(values.senderName)}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">Téléphone expéditeur</label>
        <input name="senderPhone" required value="${escapeHtml(values.senderPhone)}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">Montant (€)</label>
        <input name="amountEur" type="number" min="0.01" step="0.01" required value="${escapeHtml(String(values.amountEur))}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">Bénéficiaire</label>
        <input name="recipientName" value="${escapeHtml(values.recipientName)}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">${contactLabel}</label>
        <input name="recipientContact" value="${escapeHtml(values.recipientContact)}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">Opérateur</label>
        <input name="operatorName" value="${escapeHtml(values.operatorName)}" class="${inputCls}" />
      </div>
      <div>
        <label class="${labelCls}">État</label>
        <select name="status" class="${inputCls}">
          ${RECEIPT_STATUSES.map(
            (status) =>
              `<option value="${status}" ${values.status === status ? 'selected' : ''}>${STATUS_META[status].shortLabel}</option>`
          ).join('')}
        </select>
      </div>
      <div class="sm:col-span-2">
        <label class="${labelCls}">Note</label>
        <input name="operatorNote" value="${escapeHtml(values.operatorNote)}" class="${inputCls}" />
      </div>
      <p class="sm:col-span-2 lg:col-span-3 text-[11px] text-[#B5AD9F]">L’enregistrement met à jour la base. Rechargez puis réenregistrez pour régénérer le PNG/PDF.</p>
      <div class="sm:col-span-2 lg:col-span-3 flex flex-wrap gap-2">
        <button type="submit" class="px-3 py-1.5 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">💾 Enregistrer</button>
        <button type="button" data-receipt-edit-cancel="${escapeHtml(row.id)}" class="px-3 py-1.5 rounded-lg border border-[#4A4338] text-xs font-bold text-[#B5AD9F] cursor-pointer">Annuler</button>
      </div>
    </form>
  `;
}

export function renderHistoryTab(
  rows: SupabaseReceiptRow[],
  filters: HistoryFilters,
  supabaseConfigured: boolean,
  periodFilter: PeriodFilter,
  periodOpen = false,
  editingReceiptId: string | null = null,
  selectedReceiptIds: Iterable<string> = []
): string {
  const filtered = filterSupabaseReceipts(rows, filters, periodFilter);
  const selectedIds = new Set(selectedReceiptIds);

  const servicePill = (val: ReceiptServiceType | 'ALL', label: string) =>
    `<button type="button" data-history-service="${val}" class="px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
      filters.serviceType === val
        ? 'bg-[#C4A46A] text-[#100E0B] border-[#C4A46A]'
        : 'bg-[#100E0B] text-[#B5AD9F] border-[#4A4338] hover:border-[#C4A46A]'
    }">${label}</button>`;

  return `
    <div class="bg-[#1A1713] border border-[#4A4338] rounded-2xl p-5 space-y-4 shadow-xl">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#4A4338] pb-3">
        <div>
          <h2 class="text-base font-extrabold text-[#F3EEE4]">Historique unifié Supabase (tous services)</h2>
          <p class="text-xs text-[#B5AD9F]">
            ${
              supabaseConfigured
                ? `${filtered.length} reçu(s) affiché(s) sur ${rows.length} enregistré(s) · Modifier, changer l’état ou supprimer une facture.`
                : 'Supabase non configuré — vérifiez Paramètres.'
            }
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" id="btn-refresh-supabase" class="px-3 py-1.5 rounded-lg bg-[#C4A46A]/20 border border-[#C4A46A]/50 text-xs font-bold text-[#F3EEE4] hover:bg-[#C4A46A]/30 cursor-pointer">
            ↻ Actualiser
          </button>
          <button type="button" id="btn-export-json" class="px-3 py-1.5 rounded-lg border border-[#4A4338] text-xs font-bold text-[#F3EEE4] hover:bg-[#F3EEE4]/10 cursor-pointer">
            📤 Exporter JSON
          </button>
        </div>
      </div>

      <!-- Filtre de période + Exports multi-format -->
      ${renderPeriodSelectorBar(periodFilter, 'hist', periodOpen)}

      <!-- Filtres rapides par service -->
      <div class="flex flex-wrap gap-2">
        ${servicePill('ALL', 'Tous')}
        ${servicePill('MM_ENVOI', 'Envoi Mobile Money')}
        ${servicePill('MM_RETRAIT', 'Retrait Mobile Money')}
        ${servicePill('PAYPAL', 'PayPal')}
        ${servicePill('B2B', 'B2B')}
        ${servicePill('VIREMENT', 'Virement')}
        ${servicePill('SORTIES', 'Sorties')}
        ${servicePill('BAUME', 'Baume')}
      </div>

      <!-- Filtres recherche / date / état -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input
          id="history-filter-query"
          type="text"
          value="${escapeHtml(filters.query)}"
          placeholder="Rechercher code confidentiel, email, tél, n° commande, pays, banque..."
          class="rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] placeholder-[#B5AD9F] focus:border-[#C4A46A] focus:outline-none"
        />
        <input
          id="history-filter-date"
          type="date"
          lang="fr"
          title="Choisir une date"
          value="${escapeHtml(filters.date)}"
          class="rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none"
        />
        <select
          id="history-filter-status"
          class="rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none"
        >
          <option value="ALL" ${filters.status === 'ALL' ? 'selected' : ''}>Tous les états</option>
          <option value="ENCAISSE" ${filters.status === 'ENCAISSE' ? 'selected' : ''}>Encaissé</option>
          <option value="EN_COURS" ${filters.status === 'EN_COURS' ? 'selected' : ''}>En cours</option>
          <option value="ENVOYE" ${filters.status === 'ENVOYE' ? 'selected' : ''}>Envoyé</option>
          <option value="PAYE" ${filters.status === 'PAYE' ? 'selected' : ''}>Payé (décaissé)</option>
          <option value="ANNULE" ${filters.status === 'ANNULE' ? 'selected' : ''}>Annulé</option>
        </select>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        ${renderSelectAllCheckbox(
          'receipts',
          filtered.map((row) => row.id),
          selectedIds
        )}
      </div>
      ${renderBulkActionBar({
        list: 'receipts',
        count: selectedIds.size,
        statusOptions: RECEIPT_STATUSES.map((status) => ({
          value: status,
          label: STATUS_META[status].shortLabel,
        })),
      })}

      <!-- Liste -->
      ${
        filtered.length === 0
          ? `<div class="py-10 text-center text-sm text-[#B5AD9F] border border-dashed border-[#4A4338] rounded-xl">
               Aucun reçu enregistré dans Supabase ne correspond aux filtres.
             </div>`
          : `<div class="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
               ${filtered
                 .map((row) => {
                   const st = STATUS_META[row.status] ?? STATUS_META.ENCAISSE;
                   const svcType = resolveReceiptServiceType(row);
                   const svcMeta = SERVICE_BADGE[svcType];
                   const dateStr = new Date(row.created_at).toLocaleString('fr-FR');
                   const recipientName = row.recipient_data?.recipientDisplayName ?? 'Bénéficiaire';
                   const isEditing = editingReceiptId === row.id;
                   const isWithdrawal = svcType === 'MM_RETRAIT';
                   const netDisplay =
                     !isWithdrawal && row.canal === 'mobile_money' && row.net_amount_fcfa !== null
                       ? `${Number(row.net_amount_fcfa).toLocaleString('fr-FR')} FCFA`
                       : isWithdrawal && row.net_amount_fcfa !== null
                         ? `${Number(row.net_amount_fcfa).toLocaleString('fr-FR')} FCFA`
                         : `${Number(row.net_amount).toFixed(2)} €${isWithdrawal ? ' (payé)' : ''}`;

                   return `
                     <div class="rounded-xl border border-[#4A4338] bg-[#100E0B] p-3.5 space-y-3">
                     <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                       <div class="space-y-1">
                         <div class="flex flex-wrap items-center gap-2">
                           ${renderRowSelectCheckbox('receipts', row.id, selectedIds.has(row.id))}
                           <span class="font-mono text-sm font-extrabold text-[#C4A46A]">${escapeHtml(row.receipt_number)}</span>
                           <span class="px-2 py-0.5 rounded border text-[11px] font-bold ${svcMeta.cls}">
                             ${svcMeta.label}
                           </span>
                           <span class="px-2 py-0.5 rounded border text-[11px] font-bold ${ADMIN_STATUS_CHIP[row.status] ?? ADMIN_STATUS_CHIP.ENCAISSE}">
                             ${escapeHtml(st.shortLabel)}
                           </span>
                           ${
                             row.margin_eur !== null && row.margin_eur !== undefined && Number(row.margin_eur) !== 0
                               ? `<span class="px-2 py-0.5 rounded border text-[11px] font-bold ${
                                   Number(row.margin_eur) >= 0
                                     ? 'bg-[#8EAA88]/15 text-[#8EAA88] border-[#8EAA88]/40'
                                     : 'bg-red-500/15 text-red-300 border-red-500/40'
                                 }">Marge : ${Number(row.margin_eur) >= 0 ? '+' : ''}${Number(row.margin_eur).toFixed(2)} €</span>`
                               : ''
                           }
                           ${
                             row.adjustment_type && row.adjustment_type !== 'NONE'
                               ? (() => {
                                   const adjAmt = Number(row.adjustment_amount_eur ?? 0);
                                   const adjMeta =
                                     row.adjustment_type === 'ERROR'
                                       ? { label: '🚨 Erreur', cls: 'bg-red-500/20 text-red-300 border-red-500/50', sign: '-' }
                                       : row.adjustment_type === 'LOSS'
                                         ? { label: '📉 Perte', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/50', sign: '-' }
                                         : row.adjustment_type === 'BONUS'
                                           ? { label: '🎁 Bonus', cls: 'bg-[#8EAA88]/20 text-[#8EAA88] border-[#8EAA88]/50', sign: '+' }
                                           : { label: '💹 Marge', cls: 'bg-[#D0894A]/20 text-[#D0894A] border-[#D0894A]/50', sign: '+' };
                                   return `<span class="px-2 py-0.5 rounded border text-[11px] font-bold ${adjMeta.cls}">${adjMeta.label} (${adjMeta.sign}${Math.abs(adjAmt).toFixed(2)} €)</span>`;
                                 })()
                               : ''
                           }
                           ${
                             row.linked_receipt_number
                               ? `<span class="px-2 py-0.5 rounded border border-[#4A4338] bg-[#4A4338]/70 text-[11px] text-[#B5AD9F]">Liée à ${escapeHtml(row.linked_receipt_number)}</span>`
                               : ''
                           }
                           <span class="text-xs text-[#B5AD9F]">${escapeHtml(dateStr)}</span>
                         </div>
                         <div class="text-sm font-semibold text-[#F3EEE4]">
                           ${escapeHtml(recipientName)} ·
                           <span class="text-[#C4A46A]">Brut ${Number(row.amount_eur).toFixed(2)} €</span>
                           · <span class="text-[#B5AD9F]">Comm. ${commissionDeltaForRow(row).toFixed(2)} €</span>
                           → <span class="text-[#8EAA88]">${escapeHtml(netDisplay)}</span>
                         </div>
                         ${
                           row.duplicate_note
                             ? `<div class="text-[11px] text-[#D0894A]">⚠️ Motif doublon : ${escapeHtml(row.duplicate_note)}</div>`
                             : ''
                         }
                         ${
                           row.adjustment_reason
                             ? `<div class="text-[11px] text-[#B5AD9F]">📝 Motif comptable : ${escapeHtml(row.adjustment_reason)}</div>`
                             : ''
                         }
                         <div class="flex flex-wrap gap-1.5 pt-0.5">
                           ${renderSentBadge('Email (Brevo)', row.email_sent_at)}
                           ${renderSentBadge('Telegram', row.telegram_sent_at)}
                           ${row.last_error ? `<span class="text-[11px] text-red-400">${escapeHtml(row.last_error)}</span>` : ''}
                         </div>
                       </div>

                       <div class="flex flex-wrap items-center gap-2">
                         <select data-receipt-status="${escapeHtml(row.id)}" class="rounded-lg border border-[#4A4338] bg-[#1A1713] px-2.5 py-1.5 text-xs font-bold text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none">
                           ${RECEIPT_STATUSES.map(
                             (status) =>
                               `<option value="${status}" ${row.status === status ? 'selected' : ''}>${STATUS_META[status].shortLabel}</option>`
                           ).join('')}
                         </select>
                         <button type="button" data-receipt-edit="${escapeHtml(row.id)}" class="px-2.5 py-1.5 rounded-lg border border-[#C4A46A]/45 text-[#F3EEE4] text-xs font-bold hover:bg-[#C4A46A]/15 cursor-pointer">
                           ${isEditing ? '✖ Fermer' : '✏️ Modifier'}
                         </button>
                         <button type="button" data-supa-reload="${escapeHtml(row.id)}" class="px-3 py-1.5 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold hover:bg-[#D4B67A] cursor-pointer">
                           🔄 Recharger
                         </button>
                         <button type="button" data-supa-resend-email="${escapeHtml(row.id)}" class="px-2.5 py-1.5 rounded-lg border border-[#B5AD9F]/40 text-[#B5AD9F] text-xs font-bold hover:bg-[#B5AD9F]/15 cursor-pointer">
                           📧 Email
                         </button>
                         <button type="button" data-supa-resend-tg="${escapeHtml(row.id)}" class="px-2.5 py-1.5 rounded-lg border border-[#B5AD9F]/40 text-[#B5AD9F] text-xs font-bold hover:bg-[#B5AD9F]/15 cursor-pointer">
                           ✈️ Telegram
                         </button>
                         ${
                           row.png_url
                             ? `<button type="button" data-supa-open-png="${escapeHtml(row.png_url)}" class="px-2.5 py-1.5 rounded-lg border border-[#8EAA88]/40 text-[#8EAA88] text-xs font-bold hover:bg-[#8EAA88]/15 cursor-pointer">
                                  🔗 Visualiser
                                </button>`
                             : ''
                         }
                         ${
                           row.pdf_url
                             ? `<button type="button" data-supa-open-pdf="${escapeHtml(row.pdf_url)}" class="px-2.5 py-1.5 rounded-lg border border-[#4A4338] text-[#F3EEE4] text-xs font-semibold hover:bg-[#F3EEE4]/10 cursor-pointer">
                                  📄 PDF
                                </button>`
                             : ''
                         }
                         ${
                           !row.is_accounting_only
                             ? `<button type="button" data-receipt-adjust="${escapeHtml(row.id)}" class="px-2.5 py-1.5 rounded-lg border border-[#D0894A]/40 text-[#D0894A] text-xs font-bold hover:bg-[#D0894A]/15 cursor-pointer" title="Déclarer une erreur, perte, bonus ou marge liée à cette facture">
                                  ⚠️ Erreur / Perte / Bonus
                                </button>`
                             : ''
                         }
                         <button type="button" data-supa-delete="${escapeHtml(row.id)}" class="px-2.5 py-1.5 rounded-lg border border-red-500/35 text-red-300 text-xs font-semibold hover:bg-red-500/15 cursor-pointer">
                           🗑️ Supprimer
                         </button>
                       </div>
                     </div>
                     ${isEditing ? renderReceiptEditForm(row) : ''}
                     </div>
                   `;
                 })
                 .join('')}
             </div>`
      }
    </div>
  `;
}
