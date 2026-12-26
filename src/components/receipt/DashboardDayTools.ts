import type { DailyRates } from '@/services/dailyRates';
import { DAILY_RATES_MIGRATION, formatSendRateLabel, formatWithdrawalRateLabel } from '@/services/dailyRates';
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
    <div class="rounded-2xl border border-[#27272A] bg-[#141418] p-5 shadow-xl space-y-3">
      <h3 class="text-sm font-bold text-white">${title}</h3>
      ${
        rows.length === 0
          ? `<p class="text-xs text-zinc-500">${empty}</p>`
          : `<div class="space-y-2">
              ${rows
                .slice(0, 12)
                .map((row) => {
                  const pct = Math.max(6, Math.round((row.volumeEur / max) * 100));
                  return `
                    <div>
                      <div class="flex items-center justify-between gap-2 text-xs">
                        <span class="font-semibold text-zinc-200 truncate">${esc(row.label)}</span>
                        <span class="tabular-nums text-zinc-300">${row.count} · ${fmtEur(row.volumeEur)}</span>
                      </div>
                      <div class="mt-1 h-1.5 rounded-full bg-[#27272A] overflow-hidden">
                        <div class="h-full rounded-full bg-[#C59A4A]" style="width:${pct}%"></div>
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

export function renderDashboardDayTools(ctx: DashboardDayContext): string {
  const now = new Date();
  const queue = buildDayQueue({
    orders: ctx.orders,
    baumeOrders: ctx.baumeOrders,
    messages: ctx.messages,
    now,
  });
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
  const cash = computeDayCash({ orders: ctx.orders, baumeOrders: ctx.baumeOrders, now });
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
    <div class="space-y-5" data-dashboard-day-tools>
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div class="xl:col-span-7 rounded-2xl border border-[#C59A4A]/40 bg-[#141418] p-5 shadow-xl space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-extrabold text-white">File du jour</h3>
              <p class="text-xs text-zinc-400">Commandes en attente, preuves à voir et messages non lus. Un clic ouvre le dossier.</p>
            </div>
            <span class="px-2.5 py-1 rounded-full bg-[#C59A4A]/15 text-[#C59A4A] text-[11px] font-bold">${queue.length} à traiter</span>
          </div>
          ${
            queue.length === 0
              ? `<p class="text-xs text-zinc-500 py-6 text-center border border-dashed border-[#27272A] rounded-xl">Rien à traiter pour le moment.</p>`
              : `<div class="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                  ${queue
                    .map(
                      (item) => `
                    <button type="button" data-day-queue="${esc(item.kind)}" data-day-id="${esc(item.id)}" class="w-full text-left rounded-xl border ${
                      item.overdue ? 'border-red-500/50 bg-red-500/10' : 'border-[#27272A] bg-[#0B0B0D]'
                    } px-3 py-2.5 hover:border-[#C59A4A]/50 cursor-pointer">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="text-[10px] font-bold uppercase tracking-wider text-[#C59A4A]">${queueKindLabel[item.kind]}</span>
                        <span class="text-[11px] font-bold ${item.overdue ? 'text-red-300' : 'text-zinc-400'}">${esc(item.waitingLabel)}${
                          item.overdue ? ' · délai dépassé' : ''
                        }</span>
                      </div>
                      <div class="text-sm font-semibold text-white mt-0.5">${esc(item.title)}</div>
                      <div class="text-xs text-zinc-400 truncate">${esc(item.subtitle)}</div>
                    </button>
                  `
                    )
                    .join('')}
                </div>`
          }
        </div>

        <div class="xl:col-span-5 rounded-2xl border border-[#27272A] bg-[#141418] p-5 shadow-xl space-y-3">
          <h3 class="text-sm font-extrabold text-white">Taux du jour</h3>
          <p class="text-xs text-zinc-400">Saisissez le taux d’envoi et le taux de retrait. Le site public lit ces valeurs.</p>
          <form id="daily-rates-form" class="space-y-3">
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1" for="daily-send-rate">Envoi (FCFA / €)</label>
                <input id="daily-send-rate" name="sendRate" type="number" min="1" step="0.01" required value="${esc(ctx.rates.sendRateFcfa)}" class="w-full rounded-lg border border-[#27272A] bg-[#0B0B0D] px-3 py-2 text-sm text-white focus:border-[#C59A4A] focus:outline-none" />
              </div>
              <div>
                <label class="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1" for="daily-withdrawal-rate">Retrait (FCFA / €)</label>
                <input id="daily-withdrawal-rate" name="withdrawalRate" type="number" min="1" step="0.01" required value="${esc(ctx.rates.withdrawalRateFcfa)}" class="w-full rounded-lg border border-[#27272A] bg-[#0B0B0D] px-3 py-2 text-sm text-white focus:border-[#C59A4A] focus:outline-none" />
              </div>
            </div>
            <p class="text-[11px] text-zinc-500">${esc(formatSendRateLabel(ctx.rates.sendRateFcfa))} · ${esc(formatWithdrawalRateLabel(ctx.rates.withdrawalRateFcfa))}</p>
            <p class="text-[11px] text-amber-200/80">${esc(persistHint)}</p>
            <button type="submit" class="w-full px-3 py-2 rounded-lg bg-[#C59A4A] text-[#0B0B0D] text-xs font-extrabold cursor-pointer">Enregistrer les taux</button>
          </form>
        </div>
      </div>

      <div class="rounded-2xl border border-[#27272A] bg-[#141418] p-5 shadow-xl space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-extrabold text-white">Caisse du jour</h3>
            <p class="text-xs text-zinc-400">Totaux selon les modes réellement proposés, plus le Mobile Money encore à envoyer.</p>
          </div>
          <span class="text-sm font-extrabold text-emerald-400 tabular-nums">${fmtEur(cash.totalEur)}</span>
        </div>
        <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          ${cash.rows
            .map(
              (row) => `
            <div class="rounded-xl border border-[#27272A] bg-[#0B0B0D] p-3">
              <div class="text-[11px] uppercase tracking-wider text-zinc-400 font-bold">${esc(row.label)}</div>
              <div class="text-base font-extrabold text-white mt-1 tabular-nums">${fmtEur(row.amountEur)}</div>
              <div class="text-[11px] text-zinc-500">${row.count} opération(s)</div>
            </div>
          `
            )
            .join('')}
        </div>
        <div class="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="text-xs font-bold text-amber-200">Mobile Money encore à envoyer</div>
            <div class="text-[11px] text-zinc-400">${cash.mobileMoneyToSendCount} commande(s) ouverte(s)</div>
          </div>
          <div class="text-right">
            <div class="text-sm font-extrabold text-white tabular-nums">${cash.mobileMoneyToSendFcfa.toLocaleString('fr-FR')} FCFA</div>
            <div class="text-[11px] text-zinc-400">${fmtEur(cash.mobileMoneyToSendEur)}</div>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        ${renderVolumeList('Volume par pays de destination', byCountry, 'Aucun volume pays sur la période.')}
        ${renderVolumeList('Volume par opérateur', byOperator, 'Aucun volume opérateur sur la période.')}
      </div>

      <div class="rounded-2xl border border-[#27272A] bg-[#141418] p-5 shadow-xl space-y-4">
        <div>
          <h3 class="text-sm font-extrabold text-white">Rapprochement</h3>
          <p class="text-xs text-zinc-400">Commandes payées sans reçu, et reçus marqués envoyés sans commande liée.</p>
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="space-y-2">
            <div class="text-xs font-bold text-amber-200">Payées sans reçu (${paidWithoutReceipt.length})</div>
            ${
              paidWithoutReceipt.length === 0
                ? `<p class="text-xs text-zinc-500">Aucune commande payée sans reçu.</p>`
                : paidWithoutReceipt
                    .map(
                      (item) => `
                  <button type="button" data-day-queue="${item.id.startsWith('baume:') ? 'baume' : 'order'}" data-day-id="${esc(item.id.replace(/^baume:/, ''))}" class="w-full text-left rounded-lg border border-[#27272A] bg-[#0B0B0D] px-3 py-2 hover:border-[#C59A4A]/50 cursor-pointer">
                    <div class="text-xs font-bold text-white">${esc(item.title)}</div>
                    <div class="text-[11px] text-zinc-400">${esc(item.subtitle)}</div>
                  </button>
                `
                    )
                    .join('')
            }
          </div>
          <div class="space-y-2">
            <div class="text-xs font-bold text-sky-200">Reçus envoyés sans commande (${sentWithoutOrder.length})</div>
            ${
              sentWithoutOrder.length === 0
                ? `<p class="text-xs text-zinc-500">Aucun reçu envoyé sans commande liée.</p>`
                : sentWithoutOrder
                    .map(
                      (item) => `
                  <button type="button" data-day-queue="receipt" data-day-id="${esc(item.id)}" class="w-full text-left rounded-lg border border-[#27272A] bg-[#0B0B0D] px-3 py-2 hover:border-[#C59A4A]/50 cursor-pointer">
                    <div class="text-xs font-bold text-white">${esc(item.title)}</div>
                    <div class="text-[11px] text-zinc-400">${esc(item.subtitle)}</div>
                  </button>
                `
                    )
                    .join('')
            }
          </div>
        </div>
      </div>
    </div>
  `;
}
