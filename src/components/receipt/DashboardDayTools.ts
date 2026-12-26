import type { DailyRates } from '@/services/dailyRates';
import { DAILY_RATES_MIGRATION, formatSendRateLabel, formatWithdrawalRateLabel, getSendRate } from '@/services/dailyRates';
import {
  CASH_COUNT_SECTION_ID,
  cashBoxCurrency,
  eurToCashAmount,
  formatCashAmount,
  getCashDaySnapshot,
  normalizeCashBoxId,
  type CashDaySnapshot,
} from '@/services/cashCount';
import {
  buildDayQueue,
  computeDayCash,
  computeVolumeByCountry,
  computeVolumeByOperator,
  findPaidOrdersWithoutReceipt,
  findSentReceiptsWithoutOrder,
  type VolumeRow,
} from '@/services/dashboardDay';
import type { BaumeOrder } from '@/services/baumeOrders';
import type { ClientMessage, ClientOrder } from '@/services/clientOrders';
import type { SupabaseReceiptRow } from '@/types/receipt';
import {
  filterRowsByPeriod,
  getPresetDateRange,
  type PeriodFilter,
} from '@/services/receiptReportExport';

export interface DashboardDayContext {
  orders: ClientOrder[];
  baumeOrders: BaumeOrder[];
  messages: ClientMessage[];
  receipts: SupabaseReceiptRow[];
  rates: DailyRates;
  periodFilter: PeriodFilter;
  cashSnapshot?: CashDaySnapshot;
}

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

function renderVolumeList(title: string, rows: VolumeRow[], empty: string): string {
  const max = Math.max(1, ...rows.map((row) => row.volumeEur));
  return `
    <div class="rounded-2xl border border-[#4A4338] bg-[#1A1713] p-5 shadow-xl space-y-3">
      <h3 class="text-sm font-bold text-[#F3EEE4]">${title}</h3>
      ${
        rows.length === 0
          ? `<p class="text-xs text-[#B5AD9F]">${empty}</p>`
          : `<div class="space-y-2">
              ${rows
                .slice(0, 12)
                .map((row) => {
                  const pct = Math.max(6, Math.round((row.volumeEur / max) * 100));
                  return `
                    <div>
                      <div class="flex items-center justify-between gap-2 text-xs">
                        <span class="font-semibold text-[#F3EEE4] truncate">${esc(row.label)}</span>
                        <span class="tabular-nums text-[#E8DFD0]">${row.count} · ${fmtEur(row.volumeEur)}</span>
                      </div>
                      <div class="mt-1 h-1.5 rounded-full bg-[#4A4338] overflow-hidden">
                        <div class="h-full rounded-full bg-[#FDE047]" style="width:${pct}%"></div>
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

export interface DashboardDayToolsOpenState {
  fileOpen?: boolean;
  tauxOpen?: boolean;
  rapprochementOpen?: boolean;
}

export function renderDashboardDayTools(
  ctx: DashboardDayContext,
  open: DashboardDayToolsOpenState = {}
): string {
  const fileOpen = Boolean(open.fileOpen);
  const tauxOpen = Boolean(open.tauxOpen);
  const now = new Date();
  const queue = buildDayQueue({
    orders: ctx.orders,
    baumeOrders: ctx.baumeOrders,
    messages: ctx.messages,
    now,
  });
  const cash = computeDayCash({
    orders: ctx.orders,
    baumeOrders: ctx.baumeOrders,
    receipts: ctx.receipts,
    now,
  });
  const cashSnapshot = ctx.cashSnapshot ?? getCashDaySnapshot();
  const persistHint =
    ctx.rates.source === 'remote'
      ? 'Taux lus depuis la base. Le site public utilise ces valeurs.'
      : `Taux locaux ou par défaut (650 / 660). Pour publier au site, appliquez la migration ${DAILY_RATES_MIGRATION}.`;

  const queueKindLabel: Record<string, string> = {
    order: 'Commande',
    baume: 'Baume',
    proof: 'Preuve',
    message: 'Message',
  };

  return `
    <div class="space-y-5" data-dashboard-day-tools data-layout-group="overview:day-tools">
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-5">
        ${
          fileOpen
            ? `<div class="xl:col-span-7 rounded-2xl border border-[#C4A46A]/40 bg-[#1A1713] p-5 shadow-xl space-y-3" data-file-jour-panel>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <button type="button" data-overview-detail="file" class="text-left cursor-pointer">
              <h3 class="text-sm font-extrabold text-[#F3EEE4]">File du jour</h3>
              <p class="text-xs text-[#B5AD9F]">Commandes en attente, preuves à voir et messages non lus. Un clic ouvre le dossier.</p>
            </button>
            <div class="flex flex-wrap items-center gap-2">
              <span class="px-2.5 py-1 rounded-full bg-[#C4A46A]/15 text-[#C4A46A] text-[11px] font-bold">${queue.length} à traiter</span>
              <button type="button" data-overview-detail="file" class="px-2.5 py-1 rounded-lg border border-[#4A4338] text-xs font-semibold text-[#B5AD9F] hover:bg-[#F3EEE4]/10 cursor-pointer">Masquer le détail</button>
            </div>
          </div>
          ${
            queue.length === 0
              ? `<p class="text-xs text-[#B5AD9F] py-6 text-center border border-dashed border-[#4A4338] rounded-xl">Rien à traiter pour le moment.</p>`
              : `<div class="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                  ${queue
                    .map(
                      (item) => `
                    <button type="button" data-day-queue="${esc(item.kind)}" data-day-id="${esc(item.id)}" class="w-full text-left rounded-xl border ${
                      item.overdue ? 'border-[#D0894A]/50 bg-[#D0894A]/10' : 'border-[#4A4338] bg-[#100E0B]'
                    } px-3 py-2.5 hover:border-[#C4A46A]/50 cursor-pointer">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="text-[10px] font-bold uppercase tracking-wider text-[#C4A46A]">${queueKindLabel[item.kind]}</span>
                        <span class="text-[11px] font-bold ${item.overdue ? 'text-[#D0894A]' : 'text-[#B5AD9F]'}">${esc(item.waitingLabel)}${
                          item.overdue ? ' · délai dépassé' : ''
                        }</span>
                      </div>
                      <div class="text-sm font-semibold text-[#F3EEE4] mt-0.5">${esc(item.title)}</div>
                      <div class="text-xs text-[#B5AD9F] truncate">${esc(item.subtitle)}</div>
                    </button>
                  `
                    )
                    .join('')}
                </div>`
          }
        </div>`
            : `<button type="button" data-overview-detail="file" class="xl:col-span-7 w-full text-left rounded-2xl border border-[#C4A46A]/40 bg-[#1A1713] p-5 shadow-xl cursor-pointer hover:border-[#C4A46A]/60 transition-all">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-extrabold text-[#F3EEE4]">File du jour</h3>
              <p class="text-xs text-[#B5AD9F]">Commandes en attente, preuves à voir et messages non lus. Un clic ouvre le dossier.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="px-2.5 py-1 rounded-full bg-[#C4A46A]/15 text-[#C4A46A] text-[11px] font-bold">${queue.length} à traiter</span>
              <span class="text-[11px] font-bold text-[#C4A46A]">Cliquer pour voir le détail</span>
            </div>
          </div>
        </button>`
        }

        ${
          tauxOpen
            ? `<div class="xl:col-span-5 rounded-2xl border border-[#4A4338] bg-[#1A1713] p-5 shadow-xl space-y-3" data-taux-jour-panel>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <button type="button" data-overview-detail="taux" class="text-left cursor-pointer">
              <h3 class="text-sm font-extrabold text-[#F3EEE4]">Taux du jour</h3>
              <p class="text-xs text-[#B5AD9F]">Saisissez le taux d’envoi et le taux de retrait. Le site public lit ces valeurs.</p>
            </button>
            <button type="button" data-overview-detail="taux" class="px-2.5 py-1 rounded-lg border border-[#4A4338] text-xs font-semibold text-[#B5AD9F] hover:bg-[#F3EEE4]/10 cursor-pointer">Masquer le détail</button>
          </div>
          <form id="daily-rates-form" class="space-y-3">
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[10px] font-bold uppercase tracking-wider text-[#B5AD9F] mb-1" for="daily-send-rate">Envoi (FCFA / €)</label>
                <input id="daily-send-rate" name="sendRate" type="number" min="1" step="0.01" required value="${esc(ctx.rates.sendRateFcfa)}" class="w-full rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none" />
              </div>
              <div>
                <label class="block text-[10px] font-bold uppercase tracking-wider text-[#B5AD9F] mb-1" for="daily-withdrawal-rate">Retrait (FCFA / €)</label>
                <input id="daily-withdrawal-rate" name="withdrawalRate" type="number" min="1" step="0.01" required value="${esc(ctx.rates.withdrawalRateFcfa)}" class="w-full rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none" />
              </div>
            </div>
            <p class="text-[11px] text-[#B5AD9F]">${esc(formatSendRateLabel(ctx.rates.sendRateFcfa))} · ${esc(formatWithdrawalRateLabel(ctx.rates.withdrawalRateFcfa))}</p>
            <p class="text-[11px] text-[#D0894A]/80">${esc(persistHint)}</p>
            <button type="submit" class="w-full px-3 py-2 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">Enregistrer les taux</button>
          </form>
        </div>`
            : `<button type="button" data-overview-detail="taux" class="xl:col-span-5 w-full text-left rounded-2xl border border-[#4A4338] bg-[#1A1713] p-5 shadow-xl cursor-pointer hover:border-[#C4A46A]/60 transition-all">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-extrabold text-[#F3EEE4]">Taux du jour</h3>
              <p class="text-xs text-[#B5AD9F]">Saisissez le taux d’envoi et le taux de retrait. Le site public lit ces valeurs.</p>
            </div>
            <span class="text-[11px] font-bold text-[#C4A46A]">Cliquer pour voir le détail</span>
          </div>
        </button>`
        }
      </div>

      <div id="${CASH_COUNT_SECTION_ID}" class="rounded-2xl border border-[#4A4338] bg-[#1A1713] p-5 shadow-xl space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-extrabold text-[#F3EEE4]">Caisse du jour</h3>
            <p class="text-xs text-[#B5AD9F]">Soldes en ligne. IRIS et le virement bancaire sont en euros. MOMOPAY et Mobile Money sont en FCFA. Ouvrez le module Caisse pour ajouter ou diminuer un solde.</p>
          </div>
          <div class="flex items-center gap-2">
            <div class="text-right">
              <div class="text-sm font-extrabold text-[#8EAA88] tabular-nums">${fmtEur(cashSnapshot.boxes.filter((box) => box.currency === 'EUR').reduce((sum, box) => sum + box.balanceEur, 0))}</div>
              <div class="text-[11px] font-bold text-[#8EAA88] tabular-nums">${Math.round(cashSnapshot.boxes.filter((box) => box.currency === 'FCFA').reduce((sum, box) => sum + box.balanceEur, 0)).toLocaleString('fr-FR')} FCFA</div>
            </div>
            <button type="button" data-admin-tab="caisse" class="px-2.5 py-1 rounded-lg border border-[#C4A46A]/50 text-[11px] font-bold text-[#C4A46A] cursor-pointer">Ouvrir Caisse</button>
          </div>
        </div>
        <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
          ${cash.rows
            .map((row) => {
              const snap = cashSnapshot.boxes.find((box) => box.id === row.method);
              const boxId = normalizeCashBoxId(row.method);
              const nativeAmount =
                boxId && cashBoxCurrency(boxId) === 'FCFA'
                  ? eurToCashAmount(boxId, row.amountEur, getSendRate())
                  : row.amountEur;
              return `
            <div class="rounded-xl border border-[#4A4338] bg-[#100E0B] p-3">
              <div class="text-[11px] uppercase tracking-wider text-[#B5AD9F] font-bold">${esc(row.label)}${boxId ? ` · ${cashBoxCurrency(boxId)}` : ''}</div>
              <div class="text-base font-extrabold text-[#F3EEE4] mt-1 tabular-nums">${boxId ? formatCashAmount(boxId, nativeAmount) : fmtEur(row.amountEur)}</div>
              <div class="text-[11px] text-[#B5AD9F]">${row.count} opération(s)</div>
              ${
                snap
                  ? `<div class="mt-2 space-y-0.5 text-[11px] text-[#B5AD9F]">
                      <div>Solde : <span class="font-bold text-[#F3EEE4] tabular-nums">${formatCashAmount(snap.id, snap.balanceEur)}</span></div>
                      <div>Entrées : <span class="tabular-nums">${formatCashAmount(snap.id, snap.receivedTodayEur)}</span></div>
                      <div>Sorties : <span class="tabular-nums">${formatCashAmount(snap.id, snap.deductedTodayEur)}</span></div>
                    </div>`
                  : ''
              }
            </div>
          `;
            })
            .join('')}
        </div>
        <p class="text-[11px] ${cashSnapshot.persistedRemote ? 'text-[#8EAA88]' : 'text-[#D0894A]'}">${esc(cashSnapshot.persistHint)}</p>
        <div class="rounded-xl border border-[#D0894A]/35 bg-[#D0894A]/10 p-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="text-xs font-bold text-[#D0894A]">Mobile Money encore à envoyer</div>
            <div class="text-[11px] text-[#B5AD9F]">${cash.mobileMoneyToSendCount} commande(s) ouverte(s)</div>
          </div>
          <div class="text-right">
            <div class="text-sm font-extrabold text-[#F3EEE4] tabular-nums">${cash.mobileMoneyToSendFcfa.toLocaleString('fr-FR')} FCFA</div>
            <div class="text-[11px] text-[#B5AD9F]">${fmtEur(cash.mobileMoneyToSendEur)}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderDashboardVolumeTools(
  ctx: DashboardDayContext,
  open: DashboardDayToolsOpenState = {}
): string {
  const rapprochementOpen = Boolean(open.rapprochementOpen);
  const periodOrders =
    ctx.periodFilter.preset === 'all'
      ? ctx.orders
      : ctx.orders.filter((order) => {
          const range =
            ctx.periodFilter.preset === 'custom'
              ? { startDate: ctx.periodFilter.startDate, endDate: ctx.periodFilter.endDate }
              : getPresetDateRange(ctx.periodFilter.preset);
          const day = order.created_at.slice(0, 10);
          if (range.startDate && day < range.startDate) return false;
          if (range.endDate && day > range.endDate) return false;
          return true;
        });
  const periodReceipts = filterRowsByPeriod(ctx.receipts, ctx.periodFilter);
  const byCountry = computeVolumeByCountry(periodOrders, periodReceipts);
  const byOperator = computeVolumeByOperator(periodOrders, periodReceipts);
  const paidWithoutReceipt = findPaidOrdersWithoutReceipt(ctx.orders, ctx.baumeOrders, ctx.receipts);
  const sentWithoutOrder = findSentReceiptsWithoutOrder(ctx.orders, ctx.baumeOrders, ctx.receipts);

  return `
    <div class="space-y-5" data-dashboard-volume-tools data-layout-group="overview:volume-bottom">
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        ${renderVolumeList('Volume par pays de destination', byCountry, 'Aucun volume pays sur la période.')}
        ${renderVolumeList('Volume par opérateur', byOperator, 'Aucun volume opérateur sur la période.')}
      </div>

      ${
        rapprochementOpen
          ? `<div class="rounded-2xl border border-[#4A4338] bg-[#1A1713] p-5 shadow-xl space-y-4" data-rapprochement-panel>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <button type="button" data-overview-detail="rapprochement" class="text-left cursor-pointer">
            <h3 class="text-sm font-extrabold text-[#F3EEE4]">Rapprochement</h3>
            <p class="text-xs text-[#B5AD9F]">Commandes payées sans reçu, et reçus marqués envoyés sans commande liée.</p>
          </button>
          <button type="button" data-overview-detail="rapprochement" class="px-2.5 py-1 rounded-lg border border-[#4A4338] text-xs font-semibold text-[#B5AD9F] hover:bg-[#F3EEE4]/10 cursor-pointer">Masquer le détail</button>
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="space-y-2">
            <div class="text-xs font-bold text-[#D0894A]">Payées sans reçu (${paidWithoutReceipt.length})</div>
            ${
              paidWithoutReceipt.length === 0
                ? `<p class="text-xs text-[#B5AD9F]">Aucune commande payée sans reçu.</p>`
                : paidWithoutReceipt
                    .map(
                      (item) => `
                  <button type="button" data-day-queue="${item.id.startsWith('baume:') ? 'baume' : 'order'}" data-day-id="${esc(item.id.replace(/^baume:/, ''))}" class="w-full text-left rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 hover:border-[#C4A46A]/50 cursor-pointer">
                    <div class="text-xs font-bold text-[#F3EEE4]">${esc(item.title)}</div>
                    <div class="text-[11px] text-[#B5AD9F]">${esc(item.subtitle)}</div>
                  </button>
                `
                    )
                    .join('')
            }
          </div>
          <div class="space-y-2">
            <div class="text-xs font-bold text-[#B5AD9F]">Reçus envoyés sans commande (${sentWithoutOrder.length})</div>
            ${
              sentWithoutOrder.length === 0
                ? `<p class="text-xs text-[#B5AD9F]">Aucun reçu envoyé sans commande liée.</p>`
                : sentWithoutOrder
                    .map(
                      (item) => `
                  <button type="button" data-day-queue="receipt" data-day-id="${esc(item.id)}" class="w-full text-left rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-2 hover:border-[#C4A46A]/50 cursor-pointer">
                    <div class="text-xs font-bold text-[#F3EEE4]">${esc(item.title)}</div>
                    <div class="text-[11px] text-[#B5AD9F]">${esc(item.subtitle)}</div>
                  </button>
                `
                    )
                    .join('')
            }
          </div>
        </div>
      </div>`
          : `<button type="button" data-overview-detail="rapprochement" class="w-full text-left rounded-2xl border border-[#4A4338] bg-[#1A1713] p-5 shadow-xl cursor-pointer hover:border-[#C4A46A]/60 transition-all">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-extrabold text-[#F3EEE4]">Rapprochement</h3>
            <p class="text-xs text-[#B5AD9F]">Commandes payées sans reçu, et reçus marqués envoyés sans commande liée.</p>
          </div>
          <span class="text-[11px] font-bold text-[#C4A46A]">Cliquer pour voir le détail</span>
        </div>
      </button>`
      }
    </div>
  `;
}
