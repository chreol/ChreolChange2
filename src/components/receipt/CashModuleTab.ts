import {
  CASH_BOXES,
  cashBoxLabel,
  formatCashAmount,
  getCashDaySnapshot,
  type CashDaySnapshot,
  type CashMovementRecord,
  type CashReviewStatus,
} from '@/services/cashCount';
import {
  renderBulkActionBar,
  renderRowSelectCheckbox,
  renderSelectAllCheckbox,
} from '@/components/receipt/adminBulkSelect';

function esc(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtEur(val: number): string {
  return `${val.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

function fmtFcfa(val: number): string {
  return `${Math.round(val).toLocaleString('fr-FR')} FCFA`;
}

function movementLabel(row: CashMovementRecord): string {
  if (row.kind === 'invoice_in') return 'Facture · entrée';
  if (row.kind === 'withdrawal_out') return 'Retrait · sortie';
  if (row.kind === 'sortie_out') return 'Sortie · déduction';
  if (row.kind === 'adjustment_in') return 'Ajout manuel';
  return 'Diminution manuelle';
}

function reviewLabel(status: CashReviewStatus): string {
  if (status === 'exact') return 'Exact';
  if (status === 'review') return 'À revoir';
  return 'En attente';
}

function reviewClass(status: CashReviewStatus): string {
  if (status === 'exact') return 'text-[#8EAA88] border-[#8EAA88]/40';
  if (status === 'review') return 'text-[#D0894A] border-[#D0894A]/40';
  return 'text-[#B5AD9F] border-[#4A4338]';
}

export function renderCashModuleTab(
  snapshot: CashDaySnapshot = getCashDaySnapshot(),
  selectedIds: Iterable<string> = []
): string {
  const selected = new Set(selectedIds);
  const visibleIds = snapshot.movements.map((row) => row.id);
  const totalEur = snapshot.boxes
    .filter((box) => box.currency === 'EUR')
    .reduce((sum, box) => sum + box.balanceEur, 0);
  const totalFcfa = snapshot.boxes
    .filter((box) => box.currency === 'FCFA')
    .reduce((sum, box) => sum + box.balanceEur, 0);
  return `
    <div id="caisse-module" class="space-y-5">
      <div class="rounded-2xl border border-[#4A4338] bg-[#1A1713] p-5 shadow-xl">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 class="text-sm font-extrabold text-[#F3EEE4]">Soldes des caisses</h3>
            <p class="text-xs text-[#B5AD9F] mt-1">IRIS et le virement bancaire sont le même service, en euros. MOMOPAY et Mobile Money sont en FCFA. Ajoutez ou diminuez un solde, puis chaque facture met la caisse à jour.</p>
          </div>
          <div class="text-right space-y-1">
            <div>
              <div class="text-[11px] uppercase tracking-wider text-[#B5AD9F] font-bold">Total euros</div>
              <div class="text-lg font-extrabold text-[#8EAA88] tabular-nums">${fmtEur(totalEur)}</div>
            </div>
            <div>
              <div class="text-[11px] uppercase tracking-wider text-[#B5AD9F] font-bold">Total FCFA</div>
              <div class="text-lg font-extrabold text-[#8EAA88] tabular-nums">${fmtFcfa(totalFcfa)}</div>
            </div>
          </div>
        </div>
        <p class="mt-3 text-[11px] ${snapshot.persistedRemote ? 'text-[#8EAA88]' : 'text-[#D0894A]'}">${esc(snapshot.persistHint)}</p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        ${snapshot.boxes
          .map(
            (box) => `
          <article class="rounded-2xl border border-[#4A4338] bg-[#1A1713] p-4 shadow-xl space-y-3" data-cash-box="${esc(box.id)}">
            <div class="flex items-start justify-between gap-2">
              <div>
                <div class="text-[11px] uppercase tracking-wider text-[#B5AD9F] font-bold">${esc(box.label)} · ${esc(box.currency)}</div>
                <div class="text-xl font-extrabold text-[#F3EEE4] mt-1 tabular-nums">${formatCashAmount(box.id, box.balanceEur)}</div>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2 text-[11px] text-[#B5AD9F]">
              <div>Entrées du jour <span class="block font-bold text-[#8EAA88] tabular-nums">${formatCashAmount(box.id, box.receivedTodayEur)}</span></div>
              <div>Sorties du jour <span class="block font-bold text-[#D0894A] tabular-nums">${formatCashAmount(box.id, box.deductedTodayEur)}</span></div>
            </div>
            <div class="flex gap-2">
              <button type="button" data-cash-adjust="${esc(box.id)}" data-cash-direction="in" class="flex-1 px-3 py-2 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">Ajouter</button>
              <button type="button" data-cash-adjust="${esc(box.id)}" data-cash-direction="out" class="flex-1 px-3 py-2 rounded-lg border border-[#D0894A]/50 text-[#D0894A] text-xs font-extrabold cursor-pointer">Diminuer</button>
            </div>
          </article>
        `
          )
          .join('')}
      </div>

      <div class="rounded-2xl border border-[#4A4338] bg-[#1A1713] p-5 shadow-xl space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-sm font-extrabold text-[#F3EEE4]">Mouvements</h3>
          ${renderSelectAllCheckbox('cash-movements', visibleIds, selected)}
        </div>
        ${renderBulkActionBar({
          list: 'cash-movements',
          count: selected.size,
          extraButtons: `
            <button type="button" data-cash-bulk-review="exact" class="px-3 py-1.5 rounded-lg border border-[#8EAA88]/50 text-xs font-bold text-[#8EAA88] cursor-pointer">Marquer exact</button>
            <button type="button" data-cash-bulk-review="review" class="px-3 py-1.5 rounded-lg border border-[#D0894A]/50 text-xs font-bold text-[#D0894A] cursor-pointer">Marquer à revoir</button>
          `,
        })}
        ${
          snapshot.movements.length === 0
            ? '<p class="text-xs text-[#B5AD9F]">Aucun mouvement pour le moment.</p>'
            : `<div class="space-y-2 max-h-[640px] overflow-y-auto pr-1">
                ${snapshot.movements
                  .map(
                    (row) => `
                  <div class="rounded-xl border border-[#4A4338] bg-[#100E0B] px-3 py-2 space-y-2" data-cash-movement="${esc(row.id)}">
                    <div class="flex flex-wrap items-start justify-between gap-2">
                      <div class="flex items-start gap-2 min-w-0">
                        ${renderRowSelectCheckbox('cash-movements', row.id, selected.has(row.id))}
                        <div>
                          <div class="text-xs font-bold text-[#F3EEE4]">${esc(cashBoxLabel(row.cashBox))} · ${esc(movementLabel(row))}</div>
                          <div class="text-[11px] text-[#B5AD9F]">${esc(row.receiptNumber || 'Sans reçu')} · ${esc(new Date(row.createdAt).toLocaleString('fr-FR'))}</div>
                          ${
                            row.note
                              ? `<p class="mt-1 text-[11px] text-[#F3EEE4] whitespace-pre-wrap">${esc(row.note)}</p>`
                              : '<p class="mt-1 text-[11px] text-[#B5AD9F]">Aucune note</p>'
                          }
                        </div>
                      </div>
                      <div class="text-right">
                        <div class="text-sm font-extrabold tabular-nums ${row.direction === 'in' ? 'text-[#8EAA88]' : 'text-[#D0894A]'}">
                          ${row.direction === 'in' ? '+' : '−'}${formatCashAmount(row.cashBox, row.amountEur)}
                        </div>
                        <span class="inline-flex mt-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${reviewClass(row.reviewStatus)}">${esc(reviewLabel(row.reviewStatus))}</span>
                      </div>
                    </div>
                    <div class="flex flex-wrap gap-1.5">
                      <button type="button" data-cash-movement-edit="${esc(row.id)}" class="px-2.5 py-1 rounded-lg border border-[#C4A46A]/50 text-[11px] font-bold text-[#C4A46A] cursor-pointer">Modifier</button>
                      <button type="button" data-cash-movement-note="${esc(row.id)}" class="px-2.5 py-1 rounded-lg border border-[#C4A46A]/50 text-[11px] font-bold text-[#C4A46A] cursor-pointer">Note</button>
                      <button type="button" data-cash-movement-adjust="${esc(row.id)}" class="px-2.5 py-1 rounded-lg border border-[#C4A46A]/50 text-[11px] font-bold text-[#C4A46A] cursor-pointer">Ajuster</button>
                      <button type="button" data-cash-movement-review="${esc(row.id)}" data-cash-review="exact" class="px-2.5 py-1 rounded-lg border border-[#8EAA88]/40 text-[11px] font-bold text-[#8EAA88] cursor-pointer">Exact</button>
                      <button type="button" data-cash-movement-review="${esc(row.id)}" data-cash-review="review" class="px-2.5 py-1 rounded-lg border border-[#D0894A]/40 text-[11px] font-bold text-[#D0894A] cursor-pointer">À revoir</button>
                      <button type="button" data-cash-movement-delete="${esc(row.id)}" class="px-2.5 py-1 rounded-lg border border-red-400/40 text-[11px] font-bold text-red-300 cursor-pointer">Supprimer</button>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
        }
      </div>
    </div>
  `;
}

export function renderCashAdjustModal(): string {
  return `
    <div id="cash-adjust-overlay" class="hidden fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4">
      <form id="cash-adjust-form" class="w-full max-w-md rounded-2xl border border-[#C4A46A]/40 bg-[#1A1713] p-5 shadow-2xl space-y-4">
        <div>
          <div id="cash-adjust-title" class="text-sm font-extrabold text-[#F3EEE4]">Ajuster le solde</div>
          <p id="cash-adjust-help" class="mt-1 text-xs text-[#B5AD9F]">Indiquez le montant à ajouter ou à retirer.</p>
        </div>
        <input type="hidden" id="cash-adjust-box" />
        <input type="hidden" id="cash-adjust-direction" />
        <label class="block">
          <span id="cash-adjust-amount-label" class="block text-[11px] font-bold uppercase tracking-wider text-[#B5AD9F] mb-1">Montant (€)</span>
          <input id="cash-adjust-amount" type="number" min="0.01" step="0.01" inputmode="decimal" class="w-full rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none" required />
        </label>
        <label class="block">
          <span class="block text-[11px] font-bold uppercase tracking-wider text-[#B5AD9F] mb-1">Note</span>
          <textarea id="cash-adjust-note" rows="3" maxlength="500" class="w-full rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none resize-y" placeholder="Écrire une note sur cet ajout ou cette diminution"></textarea>
        </label>
        <p id="cash-adjust-error" class="hidden text-xs text-red-400"></p>
        <div class="flex gap-2">
          <button type="button" id="cash-adjust-cancel" class="flex-1 px-3 py-2 rounded-lg border border-[#4A4338] text-xs font-bold text-[#B5AD9F] cursor-pointer">Annuler</button>
          <button type="submit" class="flex-1 px-3 py-2 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">Enregistrer</button>
        </div>
      </form>
    </div>
    <div id="cash-movement-overlay" class="hidden fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4">
      <form id="cash-movement-form" class="w-full max-w-md rounded-2xl border border-[#C4A46A]/40 bg-[#1A1713] p-5 shadow-2xl space-y-4">
        <div>
          <div id="cash-movement-title" class="text-sm font-extrabold text-[#F3EEE4]">Modifier le mouvement</div>
          <p id="cash-movement-help" class="mt-1 text-xs text-[#B5AD9F]">Corrigez le montant, la caisse ou le motif. Le solde se recalcule tout de suite.</p>
        </div>
        <input type="hidden" id="cash-movement-id" />
        <label class="block">
          <span class="block text-[11px] font-bold uppercase tracking-wider text-[#B5AD9F] mb-1">Caisse</span>
          <select id="cash-movement-box" class="w-full rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none">
            ${CASH_BOXES.map((box) => `<option value="${box.id}">${esc(box.label)} (${box.currency})</option>`).join('')}
          </select>
        </label>
        <label class="block">
          <span class="block text-[11px] font-bold uppercase tracking-wider text-[#B5AD9F] mb-1">Sens</span>
          <select id="cash-movement-direction" class="w-full rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none">
            <option value="in">Entrée</option>
            <option value="out">Sortie</option>
          </select>
        </label>
        <label class="block">
          <span id="cash-movement-amount-label" class="block text-[11px] font-bold uppercase tracking-wider text-[#B5AD9F] mb-1">Montant</span>
          <input id="cash-movement-amount" type="number" min="0.01" step="0.01" inputmode="decimal" class="w-full rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none" required />
        </label>
        <label class="block">
          <span class="block text-[11px] font-bold uppercase tracking-wider text-[#B5AD9F] mb-1">Note</span>
          <textarea id="cash-movement-note" rows="4" maxlength="500" class="w-full rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none resize-y" placeholder="Écrire une note sur ce mouvement"></textarea>
        </label>
        <p id="cash-movement-error" class="hidden text-xs text-red-400"></p>
        <div class="flex gap-2">
          <button type="button" id="cash-movement-cancel" class="flex-1 px-3 py-2 rounded-lg border border-[#4A4338] text-xs font-bold text-[#B5AD9F] cursor-pointer">Annuler</button>
          <button type="submit" class="flex-1 px-3 py-2 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">Enregistrer</button>
        </div>
      </form>
    </div>
  `;
}

export { CASH_BOXES };
