import type { ReceiptStatus, SupabaseReceiptRow } from '@/types/receipt';
import { STATUS_META } from '@/components/receipt/StatusBadge';

export interface HistoryFilters {
  query: string;
  date: string;
  status: ReceiptStatus | 'ALL';
}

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
    return `<span class="inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border-emerald-500/40" title="${escapeHtml(timeStr)}">${escapeHtml(label)}: Envoyé</span>`;
  }
  return `<span class="inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold bg-amber-500/10 text-amber-300 border-amber-500/30">${escapeHtml(label)}: Non envoyé</span>`;
}

export function filterSupabaseReceipts(
  rows: SupabaseReceiptRow[],
  filters: HistoryFilters
): SupabaseReceiptRow[] {
  const q = filters.query.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.status !== 'ALL' && row.status !== filters.status) return false;
    if (filters.date && !row.created_at.startsWith(filters.date)) return false;
    if (q) {
      // Recherche globale sur toutes les informations de la facture :
      // code confidentiel, email, téléphone, n° commande, pays, banque émettrice, n° transaction, bénéficiaire...
      const fullPayload = [
        row.receipt_number,
        row.control_code,
        row.status,
        row.service_executant,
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

export function renderHistoryTab(
  rows: SupabaseReceiptRow[],
  filters: HistoryFilters,
  supabaseConfigured: boolean
): string {
  const filtered = filterSupabaseReceipts(rows, filters);

  return `
    <div class="bg-[#1F1A16] border border-[#C59A4A]/30 rounded-2xl p-5 space-y-4 shadow-xl">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#C59A4A]/20 pb-3">
        <div>
          <h2 class="text-base font-extrabold text-[#C59A4A]">Historique Supabase (table <code>receipts</code>)</h2>
          <p class="text-xs text-[#E8D8B8]/70">
            ${
              supabaseConfigured
                ? `${filtered.length} reçu(s) affiché(s) sur ${rows.length} chargé(s) depuis Supabase`
                : 'Supabase non configuré — renseignez URL et clé anon dans Paramètres.'
            }
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" id="btn-refresh-supabase" class="px-3 py-1.5 rounded-lg bg-[#C59A4A]/20 border border-[#C59A4A]/50 text-xs font-bold text-[#E8D8B8] hover:bg-[#C59A4A]/30 cursor-pointer">
            ↻ Actualiser
          </button>
          <button type="button" id="btn-export-json" class="px-3 py-1.5 rounded-lg border border-white/20 text-xs font-bold text-[#E8D8B8] hover:bg-white/10 cursor-pointer">
            📤 Exporter JSON
          </button>
        </div>
      </div>

      <!-- Filtres -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input
          id="history-filter-query"
          type="text"
          value="${escapeHtml(filters.query)}"
          placeholder="Rechercher code confidentiel, email, tél, n° commande, pays, banque..."
          class="rounded-lg border border-[#C59A4A]/35 bg-[#120E0C] px-3 py-2 text-sm text-white placeholder-[#E8D8B8]/40 focus:border-[#C59A4A] focus:outline-none"
        />
        <input
          id="history-filter-date"
          type="date"
          value="${escapeHtml(filters.date)}"
          class="rounded-lg border border-[#C59A4A]/35 bg-[#120E0C] px-3 py-2 text-sm text-white focus:border-[#C59A4A] focus:outline-none"
        />
        <select
          id="history-filter-status"
          class="rounded-lg border border-[#C59A4A]/35 bg-[#120E0C] px-3 py-2 text-sm text-white focus:border-[#C59A4A] focus:outline-none"
        >
          <option value="ALL" ${filters.status === 'ALL' ? 'selected' : ''}>Tous les états</option>
          <option value="ENCAISSE" ${filters.status === 'ENCAISSE' ? 'selected' : ''}>Encaissé</option>
          <option value="EN_COURS" ${filters.status === 'EN_COURS' ? 'selected' : ''}>En cours</option>
          <option value="ENVOYE" ${filters.status === 'ENVOYE' ? 'selected' : ''}>Envoyé</option>
          <option value="ANNULE" ${filters.status === 'ANNULE' ? 'selected' : ''}>Annulé</option>
        </select>
      </div>

      <!-- Liste -->
      ${
        filtered.length === 0
          ? `<div class="py-10 text-center text-sm text-[#E8D8B8]/60 border border-dashed border-[#C59A4A]/25 rounded-xl">
               Aucun reçu enregistré dans Supabase ne correspond aux filtres.
             </div>`
          : `<div class="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
               ${filtered
                 .map((row) => {
                   const st = STATUS_META[row.status];
                   const dateStr = new Date(row.created_at).toLocaleString('fr-FR');
                   const recipientName = row.recipient_data?.recipientDisplayName ?? 'Bénéficiaire';
                   const isWithdrawal = row.receipt_number.startsWith('RET-');
                   const netDisplay =
                     !isWithdrawal && row.canal === 'mobile_money' && row.net_amount_fcfa !== null
                       ? `${Number(row.net_amount_fcfa).toLocaleString('fr-FR')} FCFA`
                       : isWithdrawal && row.net_amount_fcfa !== null
                         ? `${Number(row.net_amount_fcfa).toLocaleString('fr-FR')} FCFA`
                         : `${Number(row.net_amount).toFixed(2)} € (payé)`;

                   return `
                     <div class="rounded-xl border border-[#C59A4A]/25 bg-[#120E0C] p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                       <div class="space-y-1">
                         <div class="flex flex-wrap items-center gap-2">
                           <span class="font-mono text-sm font-extrabold text-[#C59A4A]">${escapeHtml(row.receipt_number)}</span>
                           <span class="px-2 py-0.5 rounded text-[11px] font-bold" style="background:${st.bgColor};color:${st.textColor};border:1px solid ${st.borderColor};">
                             ${escapeHtml(st.shortLabel)}
                           </span>
                           <span class="text-xs text-[#E8D8B8]/60">${escapeHtml(dateStr)}</span>
                         </div>
                         <div class="text-sm font-semibold text-white">
                           ${escapeHtml(recipientName)} ·
                           <span class="text-[#C59A4A]">${Number(row.amount_eur).toFixed(2)} €</span>
                           → <span class="text-emerald-400">${escapeHtml(netDisplay)}</span>
                         </div>
                         <div class="flex flex-wrap gap-1.5 pt-0.5">
                           ${renderSentBadge('Email (Brevo)', row.email_sent_at)}
                           ${renderSentBadge('Telegram', row.telegram_sent_at)}
                           ${row.last_error ? `<span class="text-[11px] text-red-400">${escapeHtml(row.last_error)}</span>` : ''}
                         </div>
                       </div>

                       <div class="flex flex-wrap items-center gap-2">
                         <button type="button" data-supa-reload="${escapeHtml(row.id)}" class="px-3 py-1.5 rounded-lg bg-[#C59A4A] text-[#171310] text-xs font-extrabold hover:bg-[#d8ad5d] cursor-pointer">
                           🔄 Recharger / Refaire
                         </button>
                         <button type="button" data-supa-resend-email="${escapeHtml(row.id)}" class="px-2.5 py-1.5 rounded-lg border border-blue-400/40 text-blue-300 text-xs font-bold hover:bg-blue-500/15 cursor-pointer">
                           📧 Renvoyer email
                         </button>
                         <button type="button" data-supa-resend-tg="${escapeHtml(row.id)}" class="px-2.5 py-1.5 rounded-lg border border-sky-400/40 text-sky-300 text-xs font-bold hover:bg-sky-500/15 cursor-pointer">
                           ✈️ Renvoyer Telegram
                         </button>
                         ${
                           row.png_url
                             ? `<button type="button" data-supa-open-png="${escapeHtml(row.png_url)}" class="px-2.5 py-1.5 rounded-lg border border-emerald-400/40 text-emerald-300 text-xs font-bold hover:bg-emerald-500/15 cursor-pointer">
                                  🔗 Visualiser
                                </button>`
                             : ''
                         }
                         ${
                           row.pdf_url
                             ? `<button type="button" data-supa-open-pdf="${escapeHtml(row.pdf_url)}" class="px-2.5 py-1.5 rounded-lg border border-white/20 text-[#E8D8B8] text-xs font-semibold hover:bg-white/10 cursor-pointer">
                                  📄 PDF
                                </button>`
                             : ''
                         }
                         <button type="button" data-supa-delete="${escapeHtml(row.id)}" class="px-2.5 py-1.5 rounded-lg border border-red-500/35 text-red-300 text-xs font-semibold hover:bg-red-500/15 cursor-pointer">
                           🗑️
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
