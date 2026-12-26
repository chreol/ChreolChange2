import type { ReceiptStats, SupabaseReceiptRow } from '@/types/receipt';
import {
  buildAccountingAdjustmentGraph,
  computeAccountingSummary,
  computeFinancialReport,
  filterRowsByAccountingKey,
  type AccountingFilterKey,
} from '@/services/receiptAnalytics';
import {
  PERIOD_LABELS,
  describePeriod,
  filterRowsByPeriod,
  type PeriodFilter,
  type PeriodPreset,
} from '@/services/receiptReportExport';

interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

function fmtEur(val: number): string {
  return `${val.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

function buildDonutSvg(
  slices: DonutSlice[],
  centerTop: string,
  centerBottom: string
): string {
  const size = 160;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = slices.reduce((acc, s) => acc + Math.max(0, s.value), 0);

  if (total <= 0) {
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="shrink-0">
        <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="#27272A" stroke-width="${strokeWidth}" />
        <text x="50%" y="48%" text-anchor="middle" fill="#FFFFFF" font-size="18" font-weight="800">${centerTop}</text>
        <text x="50%" y="63%" text-anchor="middle" fill="#A1A1AA" font-size="10">${centerBottom}</text>
      </svg>
    `;
  }

  let offset = 0;
  const arcs = slices
    .filter((s) => s.value > 0)
    .map((slice) => {
      const ratio = slice.value / total;
      const dash = ratio * circumference;
      const gap = circumference - dash;
      const arc = `
        <circle
          cx="${size / 2}"
          cy="${size / 2}"
          r="${radius}"
          fill="none"
          stroke="${slice.color}"
          stroke-width="${strokeWidth}"
          stroke-dasharray="${dash.toFixed(2)} ${gap.toFixed(2)}"
          stroke-dashoffset="${(-offset).toFixed(2)}"
          transform="rotate(-90 ${size / 2} ${size / 2})"
        />
      `;
      offset += dash;
      return arc;
    })
    .join('');

  return `
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="shrink-0">
      <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="#27272A" stroke-width="${strokeWidth}" />
      ${arcs}
      <text x="50%" y="48%" text-anchor="middle" fill="#FFFFFF" font-size="16" font-weight="800">${centerTop}</text>
      <text x="50%" y="63%" text-anchor="middle" fill="#A1A1AA" font-size="10">${centerBottom}</text>
    </svg>
  `;
}

export function renderPeriodSelectorBar(filter: PeriodFilter, scopePrefix: 'ov' | 'hist', open = false): string {
  const presets: PeriodPreset[] = [
    'day',
    'week',
    'month',
    'quarter',
    'semester',
    'year',
    'all',
    'custom',
  ];

  if (!open) {
    return `
    <button type="button" data-period-toggle="${scopePrefix}" class="w-full rounded-xl border border-[#27272A]/80 bg-[#141418]/60 px-3 py-2 flex items-center justify-between gap-3 text-left cursor-pointer hover:border-[#C59A4A]/40">
      <span class="text-[11px] uppercase tracking-wider text-zinc-500">Période</span>
      <span class="text-xs font-semibold text-[#C59A4A]/80 truncate">${describePeriod(filter)}</span>
      <span class="text-[11px] text-zinc-500 shrink-0">Afficher</span>
    </button>`;
  }

  return `
    <div class="rounded-2xl border border-[#27272A] bg-[#141418] p-4 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] uppercase tracking-wider text-zinc-500">Période</span>
        <button type="button" data-period-toggle="${scopePrefix}" class="text-[11px] font-semibold text-zinc-400 hover:text-white cursor-pointer">Réduire</button>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap gap-1.5">
          ${presets
            .map(
              (p) => `
            <button
              type="button"
              data-period-preset="${p}"
              data-period-scope="${scopePrefix}"
              class="px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                filter.preset === p
                  ? 'bg-white text-[#0B0B0D] border-white'
                  : 'bg-[#0B0B0D] text-zinc-300 border-[#27272A] hover:border-zinc-500'
              }"
            >
              ${PERIOD_LABELS[p]}
            </button>
          `
            )
            .join('')}
        </div>

        <span class="text-xs font-semibold text-[#C59A4A]">
          ${describePeriod(filter)}
        </span>
      </div>

      ${
        filter.preset === 'custom'
          ? `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#27272A]">
          <div>
            <label class="block text-[11px] uppercase tracking-wider text-zinc-400 mb-1">Du</label>
            <input
              type="date"
              lang="fr"
              data-period-start="${scopePrefix}"
              value="${filter.startDate}"
              title="Choisir la date de début"
              class="w-full rounded-lg border border-[#27272A] bg-[#0B0B0D] px-3 py-1.5 text-sm text-white focus:border-[#C59A4A] focus:outline-none"
            />
          </div>
          <div>
            <label class="block text-[11px] uppercase tracking-wider text-zinc-400 mb-1">Au</label>
            <input
              type="date"
              lang="fr"
              data-period-end="${scopePrefix}"
              value="${filter.endDate}"
              title="Choisir la date de fin"
              class="w-full rounded-lg border border-[#27272A] bg-[#0B0B0D] px-3 py-1.5 text-sm text-white focus:border-[#C59A4A] focus:outline-none"
            />
          </div>
        </div>
      `
          : ''
      }

      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#27272A]">
        <span class="text-xs text-zinc-400">Exporter le rapport &amp; la liste sur la période :</span>
        <div class="flex flex-wrap gap-1.5">
          <button type="button" data-report-export="pdf" class="px-3 py-1.5 rounded-lg bg-[#C59A4A] hover:bg-[#d8ad5d] text-[#0B0B0D] text-xs font-extrabold cursor-pointer">
            📄 PDF
          </button>
          <button type="button" data-report-export="csv" class="px-3 py-1.5 rounded-lg border border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/15 text-xs font-bold cursor-pointer">
            📊 CSV (Excel)
          </button>
          <button type="button" data-report-export="xml" class="px-3 py-1.5 rounded-lg border border-blue-500/50 text-blue-300 hover:bg-blue-500/15 text-xs font-bold cursor-pointer">
            🧾 XML
          </button>
          <button type="button" data-report-export="json" class="px-3 py-1.5 rounded-lg border border-white/20 text-zinc-200 hover:bg-white/10 text-xs font-bold cursor-pointer">
            📦 JSON
          </button>
          ${
            scopePrefix === 'ov'
              ? `
            <button type="button" data-report-export="png" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/50 text-[#E8D8B8] hover:bg-[#C59A4A]/15 text-xs font-bold cursor-pointer">
              🖼️ PNG
            </button>
            <button type="button" data-report-export="jpg" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/50 text-[#E8D8B8] hover:bg-[#C59A4A]/15 text-xs font-bold cursor-pointer">
              🖼️ JPG
            </button>
            <button type="button" data-report-export="webp" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/50 text-[#E8D8B8] hover:bg-[#C59A4A]/15 text-xs font-bold cursor-pointer">
              🖼️ WebP
            </button>
          `
              : ''
          }
        </div>
      </div>
    </div>
  `;
}

export type OverviewAcctFilter = 'ALL' | AccountingFilterKey;
export type OverviewDetailKey = 'bilan' | 'week' | 'period' | 'status';

function renderClosedDetail(key: OverviewDetailKey, title: string, hint: string): string {
  return `
    <button type="button" data-overview-detail="${key}" class="w-full text-left rounded-2xl border border-[#27272A] bg-[#141418] p-5 shadow-xl cursor-pointer hover:border-[#C59A4A]/60 transition-all">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="text-sm font-bold text-white">${title}</h3>
          <p class="text-xs text-zinc-400">${hint}</p>
        </div>
        <span class="text-[11px] font-bold text-[#C59A4A]">Cliquer pour voir le détail</span>
      </div>
    </button>
  `;
}

export function renderDashboardOverviewTab(
  allRows: SupabaseReceiptRow[],
  stats: ReceiptStats,
  periodFilter: PeriodFilter,
  acctFilter: OverviewAcctFilter = 'ALL',
  openDetails: readonly OverviewDetailKey[] = [],
  periodOpen = false
): string {
  const rows = filterRowsByPeriod(allRows, periodFilter);
  const report = computeFinancialReport(rows);
  const acct = computeAccountingSummary(rows);
  const { byService, totals } = report;

  const volumeSlices: DonutSlice[] = byService.map((s) => ({
    label: s.shortLabel,
    value: s.grossEur,
    color: s.color,
  }));

  const commissionSlices: DonutSlice[] = byService.map((s) => ({
    label: s.shortLabel,
    value: s.commissionEur,
    color: s.color,
  }));

  const marginAdjustmentEur = rows
    .filter((row) => row.status !== 'ANNULE' && row.is_accounting_only && row.adjustment_type === 'MARGIN')
    .reduce((sum, row) => sum + Math.abs(Number(row.adjustment_amount_eur) || 0), 0);
  const marginSlices: DonutSlice[] = [
    ...byService.map((s) => ({
      label: s.shortLabel,
      value: Math.max(0, s.marginEur),
      color: s.color,
    })),
    {
      label: 'Ajustements',
      value: marginAdjustmentEur,
      color: '#C59A4A',
    },
  ];
  const marginRows = filterRowsByAccountingKey(rows, 'MARGINS');
  const adjustmentGraph = buildAccountingAdjustmentGraph(acct);

  // Calcul du secteur N°1 en commissions
  const sortedByComm = [...byService].sort((a, b) => b.commissionEur - a.commissionEur);
  const topSector = sortedByComm[0];
  const topSectorShare =
    totals.commissionEur > 0 && topSector
      ? Math.round((topSector.commissionEur / totals.commissionEur) * 100)
      : 0;

  // 1) Activité des 7 derniers jours (toujours affichée)
  const weekDays: Array<{ key: string; label: string; count: number; eur: number; comm: number }> = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit' });
    weekDays.push({ key, label, count: 0, eur: 0, comm: 0 });
  }
  for (const r of allRows) {
    if (r.status === 'ANNULE') continue;
    const dayKey = r.created_at.slice(0, 10);
    const target = weekDays.find((d) => d.key === dayKey);
    if (target) {
      target.count += 1;
      target.eur += Number(r.amount_eur) || 0;
      target.comm += Number(r.commission) || 0;
    }
  }
  const maxWeekEur = Math.max(1, ...weekDays.map((d) => d.eur));

  // 2) Activité sur la période sélectionnée + Meilleurs jours
  const byDayMap = new Map<string, { key: string; label: string; count: number; eur: number; comm: number }>();
  const byMonthMap = new Map<string, { key: string; label: string; count: number; eur: number; comm: number }>();

  for (const r of rows) {
    if (r.status === 'ANNULE') continue;
    const dayKey = r.created_at.slice(0, 10);
    const monthKey = r.created_at.slice(0, 7);
    const amt = Number(r.amount_eur) || 0;
    const comm = Number(r.commission) || 0;

    const existingDay = byDayMap.get(dayKey) ?? {
      key: dayKey,
      label: new Date(r.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }),
      count: 0,
      eur: 0,
      comm: 0,
    };
    existingDay.count += 1;
    existingDay.eur += amt;
    existingDay.comm += comm;
    byDayMap.set(dayKey, existingDay);

    const existingMonth = byMonthMap.get(monthKey) ?? {
      key: monthKey,
      label: new Date(`${monthKey}-01`).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' }),
      count: 0,
      eur: 0,
      comm: 0,
    };
    existingMonth.count += 1;
    existingMonth.eur += amt;
    existingMonth.comm += comm;
    byMonthMap.set(monthKey, existingMonth);
  }

  const bestDays = Array.from(byDayMap.values())
    .sort((a, b) => b.comm - a.comm || b.eur - a.eur)
    .slice(0, 5);

  const useMonthlyBars =
    periodFilter.preset === 'quarter' ||
    periodFilter.preset === 'semester' ||
    periodFilter.preset === 'year' ||
    periodFilter.preset === 'all';

  const periodBars = useMonthlyBars
    ? Array.from(byMonthMap.values()).sort((a, b) => a.key.localeCompare(b.key))
    : Array.from(byDayMap.values()).sort((a, b) => a.key.localeCompare(b.key)).slice(-14);
  const maxPeriodEur = Math.max(1, ...periodBars.map((b) => b.eur));

  const encaissePendingCount = rows.filter((r) => r.status === 'ENCAISSE').length;
  const enCoursCount = rows.filter((r) => r.status === 'EN_COURS').length;

  return `
    <div class="space-y-5">
      ${renderPeriodSelectorBar(periodFilter, 'ov', periodOpen)}

      <div id="dashboard-export-node" class="space-y-5 bg-[#0F0F12] p-1 rounded-2xl">
        <!-- Bannière Secteur N°1 en Commissions -->
        <div class="rounded-2xl border border-[#C59A4A]/50 bg-gradient-to-r from-[#1F1A16] via-[#18181D] to-[#141418] p-4 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-[#C59A4A]/20 border border-[#C59A4A]/50 flex items-center justify-center text-xl">🏆</div>
            <div>
              <div class="text-[11px] uppercase tracking-wider font-bold text-[#C59A4A]">
                Secteur le plus rentable en commissions (${describePeriod(periodFilter)})
              </div>
              <div class="text-base font-extrabold text-white">
                ${
                  topSector && topSector.commissionEur > 0
                    ? `${topSector.label} — ${fmtEur(topSector.commissionEur)} (${topSectorShare}% de vos commissions)`
                    : 'Aucune commission enregistrée sur cette période'
                }
              </div>
            </div>
          </div>
          <div class="text-right">
            <div class="text-[11px] text-zinc-400">Total commissions</div>
            <div class="text-lg font-extrabold text-emerald-400 tabular-nums">${fmtEur(totals.commissionEur)}</div>
          </div>
        </div>

        <!-- Comptabilité complète : Transactions, Marges, Bonus, Pertes & Erreurs, Bénéfice Net Réel (cliquable) -->
        <div class="rounded-2xl border border-[#27272A] bg-[#141418] p-4 space-y-3 shadow-xl">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-white">Comptabilité réelle &amp; Ajustements (${describePeriod(periodFilter)})</h3>
              <p class="text-[11px] text-zinc-400">Cliquez sur une case pour afficher le détail des opérations correspondantes</p>
            </div>
            ${
              acctFilter !== 'ALL'
                ? `<button type="button" data-acct-filter="ALL" class="px-2.5 py-1 rounded-lg border border-zinc-600 text-xs font-semibold text-zinc-300 hover:bg-white/10 cursor-pointer">✕ Fermer le détail</button>`
                : ''
            }
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <button type="button" data-acct-filter="${acctFilter === 'TRANSACTIONS' ? 'ALL' : 'TRANSACTIONS'}" class="text-left rounded-xl border p-3 transition-all cursor-pointer ${
              acctFilter === 'TRANSACTIONS' ? 'border-[#C59A4A] bg-[#C59A4A]/15' : 'border-[#27272A] bg-[#0B0B0D] hover:border-zinc-500'
            }">
              <div class="text-[11px] uppercase tracking-wider text-zinc-400 font-bold">Transactions</div>
              <div class="text-lg font-extrabold text-white mt-0.5 tabular-nums">${acct.transactionsCount} <span class="text-xs font-normal text-zinc-400">op.</span></div>
              <div class="text-xs font-bold text-emerald-400 tabular-nums">Comm. +${fmtEur(acct.commissionsTotalEur)}</div>
            </button>

            <button type="button" data-acct-filter="${acctFilter === 'MARGINS' ? 'ALL' : 'MARGINS'}" class="text-left rounded-xl border p-3 transition-all cursor-pointer ${
              acctFilter === 'MARGINS' ? 'border-amber-400 bg-amber-500/15' : 'border-[#27272A] bg-[#0B0B0D] hover:border-zinc-500'
            }">
              <div class="text-[11px] uppercase tracking-wider text-amber-300 font-bold">Marges (+)</div>
              <div class="text-lg font-extrabold text-white mt-0.5 tabular-nums">${acct.marginsCount} <span class="text-xs font-normal text-zinc-400">op.</span></div>
              <div class="text-xs font-bold text-amber-400 tabular-nums">+${fmtEur(acct.marginsTotalEur)}</div>
            </button>

            <button type="button" data-acct-filter="${acctFilter === 'BONUSES' ? 'ALL' : 'BONUSES'}" class="text-left rounded-xl border p-3 transition-all cursor-pointer ${
              acctFilter === 'BONUSES' ? 'border-emerald-400 bg-emerald-500/15' : 'border-[#27272A] bg-[#0B0B0D] hover:border-zinc-500'
            }">
              <div class="text-[11px] uppercase tracking-wider text-emerald-300 font-bold">Bonus (+)</div>
              <div class="text-lg font-extrabold text-white mt-0.5 tabular-nums">${acct.bonusesCount} <span class="text-xs font-normal text-zinc-400">op.</span></div>
              <div class="text-xs font-bold text-emerald-400 tabular-nums">+${fmtEur(acct.bonusesTotalEur)}</div>
            </button>

            <button type="button" data-acct-filter="${acctFilter === 'LOSSES_ERRORS' ? 'ALL' : 'LOSSES_ERRORS'}" class="text-left rounded-xl border p-3 transition-all cursor-pointer ${
              acctFilter === 'LOSSES_ERRORS' ? 'border-red-400 bg-red-500/15' : 'border-[#27272A] bg-[#0B0B0D] hover:border-zinc-500'
            }">
              <div class="text-[11px] uppercase tracking-wider text-red-300 font-bold">Pertes &amp; Erreurs (-)</div>
              <div class="text-lg font-extrabold text-white mt-0.5 tabular-nums">${acct.lossesAndErrorsCount} <span class="text-xs font-normal text-zinc-400">(${acct.errorsCount} err. / ${acct.lossesCount} pert.)</span></div>
              <div class="text-xs font-bold text-red-400 tabular-nums">-${fmtEur(acct.lossesAndErrorsTotalEur)}</div>
            </button>

            <div class="rounded-xl border border-[#C59A4A]/50 bg-[#1F1A16] p-3">
              <div class="text-[11px] uppercase tracking-wider text-[#C59A4A] font-bold">Bénéfice Net Réel</div>
              <div class="text-xl font-extrabold ${acct.netProfitEur >= 0 ? 'text-emerald-400' : 'text-red-400'} mt-0.5 tabular-nums">${fmtEur(acct.netProfitEur)}</div>
              <div class="text-[10px] text-zinc-400">Comm. + Marges + Bonus - Pertes</div>
            </div>
          </div>

          ${
            acctFilter !== 'ALL'
              ? (() => {
                  const drillRows = filterRowsByAccountingKey(rows, acctFilter);
                  const filterTitle =
                    acctFilter === 'TRANSACTIONS'
                      ? 'Transactions enregistrées'
                      : acctFilter === 'MARGINS'
                        ? 'Opérations avec marge'
                        : acctFilter === 'BONUSES'
                          ? 'Bonus enregistrés'
                          : 'Pertes & Erreurs de transaction';
                  return `
                    <div class="mt-3 rounded-xl border border-[#27272A] bg-[#0B0B0D] p-3 overflow-x-auto">
                      <div class="text-xs font-bold text-[#E8D8B8] mb-2">${filterTitle} (${drillRows.length})</div>
                      ${
                        drillRows.length === 0
                          ? `<div class="text-xs text-zinc-500 py-3">Aucune opération dans cette catégorie sur la période.</div>`
                          : `<table class="w-full text-left border-collapse min-w-[560px] text-xs">
                               <thead>
                                 <tr class="border-b border-[#27272A] text-[10px] uppercase text-zinc-400">
                                   <th class="py-2 pr-3">Date</th>
                                   <th class="py-2 px-2">N° / Lien</th>
                                   <th class="py-2 px-2">Bénéficiaire / Motif</th>
                                   <th class="py-2 px-2 text-right">Brut / Coût</th>
                                   <th class="py-2 pl-2 text-right">Impact Net</th>
                                 </tr>
                               </thead>
                               <tbody class="divide-y divide-[#27272A]">
                                 ${drillRows
                                   .map((r) => {
                                     const dt = new Date(r.created_at).toLocaleString('fr-FR');
                                     const ben = r.recipient_data?.recipientDisplayName ?? '—';
                                     const impact =
                                       acctFilter === 'TRANSACTIONS'
                                         ? `+${fmtEur(Number(r.commission) || 0)}`
                                         : acctFilter === 'MARGINS'
                                           ? `+${fmtEur(r.is_accounting_only ? Number(r.adjustment_amount_eur) || 0 : Number(r.margin_eur) || 0)}`
                                           : acctFilter === 'BONUSES'
                                             ? `+${fmtEur(Math.abs(Number(r.adjustment_amount_eur) || 0))}`
                                             : `-${fmtEur(Math.abs(Number(r.adjustment_amount_eur) || 0))}`;
                                     return `
                                       <tr>
                                         <td class="py-2 pr-3 text-zinc-400 whitespace-nowrap">${dt}</td>
                                         <td class="py-2 px-2 font-mono text-[#C59A4A] whitespace-nowrap">
                                           ${r.receipt_number}${r.linked_receipt_number ? ` <span class="text-zinc-500">(${r.linked_receipt_number})</span>` : ''}
                                         </td>
                                         <td class="py-2 px-2 text-zinc-200">
                                           ${ben}${r.adjustment_reason ? ` · <span class="text-zinc-400">${r.adjustment_reason}</span>` : ''}
                                         </td>
                                         <td class="py-2 px-2 text-right tabular-nums text-zinc-300">
                                           ${Number(r.amount_eur).toFixed(2)} €${r.actual_cost_eur != null ? ` (Coût ${Number(r.actual_cost_eur).toFixed(2)} €)` : ''}
                                         </td>
                                         <td class="py-2 pl-2 text-right tabular-nums font-bold ${acctFilter === 'LOSSES_ERRORS' ? 'text-red-400' : 'text-emerald-400'}">
                                           ${impact}
                                         </td>
                                       </tr>
                                     `;
                                   })
                                   .join('')}
                               </tbody>
                             </table>`
                      }
                    </div>
                  `;
                })()
              : ''
          }
        </div>

        <!-- 2 Graphes Donut : Argent passé entre vos mains & Commissions dégagées -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <!-- Donut 1 : Volumes Bruts par service -->
          <div class="rounded-2xl border border-[#27272A] bg-[#141418] p-5 shadow-xl">
            <div class="flex items-center justify-between border-b border-[#27272A] pb-3 mb-4">
              <div>
                <h2 class="text-sm font-bold text-white">Argent passé entre vos mains (Brut)</h2>
                <p class="text-xs text-zinc-400">Hors factures annulées</p>
              </div>
              <span class="text-sm font-extrabold text-[#C59A4A]">${fmtEur(totals.grossEur)}</span>
            </div>
            <div class="flex flex-col sm:flex-row items-center gap-5">
              ${buildDonutSvg(volumeSlices, `${Math.round(totals.grossEur)} €`, 'brut total')}
              <div class="flex-1 w-full space-y-2">
                ${byService
                  .map(
                    (s) => `
                  <div class="flex items-center justify-between text-xs">
                    <div class="flex items-center gap-2">
                      <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${s.color};"></span>
                      <span class="text-zinc-200 font-medium">${s.label}</span>
                    </div>
                    <span class="font-bold text-white tabular-nums">${fmtEur(s.grossEur)}</span>
                  </div>
                `
                  )
                  .join('')}
              </div>
            </div>
          </div>

          <!-- Donut 2 : Commissions dégagées par service -->
          <div class="rounded-2xl border border-[#27272A] bg-[#141418] p-5 shadow-xl">
            <div class="flex items-center justify-between border-b border-[#27272A] pb-3 mb-4">
              <div>
                <h2 class="text-sm font-bold text-white">Commissions dégagées par service</h2>
                <p class="text-xs text-zinc-400">Part conservée par CHREOL EMPIRE</p>
              </div>
              <span class="text-sm font-extrabold text-emerald-400">${fmtEur(totals.commissionEur)}</span>
            </div>
            <div class="flex flex-col sm:flex-row items-center gap-5">
              ${buildDonutSvg(commissionSlices, `${totals.commissionEur.toFixed(0)} €`, 'commissions')}
              <div class="flex-1 w-full space-y-2">
                ${byService
                  .map((s) => {
                    const isTop = topSector && s.serviceType === topSector.serviceType && s.commissionEur > 0;
                    return `
                  <div class="flex items-center justify-between text-xs ${isTop ? 'bg-[#C59A4A]/10 px-2 py-1 rounded-md border border-[#C59A4A]/30' : ''}">
                    <div class="flex items-center gap-2">
                      <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${s.color};"></span>
                      <span class="text-zinc-200 font-medium">${s.label} ${isTop ? '🏆' : ''}</span>
                    </div>
                    <span class="font-bold text-emerald-400 tabular-nums">${fmtEur(s.commissionEur)}</span>
                  </div>
                `;
                  })
                  .join('')}
              </div>
            </div>
          </div>
        </div>

        <!-- Donut 3 : Marges dégagées, pleine largeur sous le brut et les commissions -->
        <button
          type="button"
          data-acct-filter="${acctFilter === 'MARGINS' ? 'ALL' : 'MARGINS'}"
          class="w-full text-left rounded-2xl border p-5 shadow-xl cursor-pointer transition-all ${
            acctFilter === 'MARGINS' ? 'border-amber-400 bg-amber-500/10' : 'border-[#27272A] bg-[#141418] hover:border-amber-400/60'
          }"
        >
          <div class="flex items-center justify-between border-b border-[#27272A] pb-3 mb-4">
            <div>
              <h2 class="text-sm font-bold text-white">Marges dégagées</h2>
              <p class="text-xs text-zinc-400">Cliquez pour afficher la liste des marges</p>
            </div>
            <span class="text-sm font-extrabold ${acct.marginsTotalEur >= 0 ? 'text-amber-400' : 'text-red-400'}">${acct.marginsTotalEur >= 0 ? '+' : ''}${fmtEur(acct.marginsTotalEur)}</span>
          </div>
          <div class="flex flex-col sm:flex-row items-center gap-5">
            ${buildDonutSvg(marginSlices, `${acct.marginsTotalEur.toFixed(0)} €`, 'marges')}
            <div class="flex-1 w-full space-y-2">
              ${byService
                .map(
                  (s) => `
                <div class="flex items-center justify-between text-xs">
                  <div class="flex items-center gap-2">
                    <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${s.color};"></span>
                    <span class="text-zinc-200 font-medium">${s.label}</span>
                  </div>
                  <span class="font-bold ${s.marginEur >= 0 ? 'text-amber-400' : 'text-red-400'} tabular-nums">${s.marginEur >= 0 ? '+' : ''}${fmtEur(s.marginEur)}</span>
                </div>`
                )
                .join('')}
              <div class="flex items-center justify-between text-xs">
                <div class="flex items-center gap-2">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:#C59A4A;"></span>
                  <span class="text-zinc-200 font-medium">Ajustements de marge</span>
                </div>
                <span class="font-bold text-amber-400 tabular-nums">+${fmtEur(marginAdjustmentEur)}</span>
              </div>
              <div class="text-[11px] text-zinc-500">${acct.marginsCount} opération(s) avec marge</div>
            </div>
          </div>
        </button>

        ${
          acctFilter === 'MARGINS'
            ? `
          <div id="margin-graph-list" class="rounded-2xl border border-amber-400/40 bg-[#141418] p-5 shadow-xl overflow-x-auto">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 class="text-sm font-bold text-white">Liste des marges</h3>
                <p class="text-xs text-zinc-400">${marginRows.length} opération(s) sur la période</p>
              </div>
              <button type="button" data-acct-filter="ALL" class="px-2.5 py-1 rounded-lg border border-zinc-600 text-xs font-semibold text-zinc-300 hover:bg-white/10 cursor-pointer">Fermer la liste</button>
            </div>
            ${
              marginRows.length === 0
                ? `<div class="text-xs text-zinc-500 py-3">Aucune marge enregistrée sur cette période.</div>`
                : `<table class="w-full text-left border-collapse min-w-[560px] text-xs">
                    <thead>
                      <tr class="border-b border-[#27272A] text-[10px] uppercase text-zinc-400">
                        <th class="py-2 pr-3">Date</th>
                        <th class="py-2 px-2">N° / Lien</th>
                        <th class="py-2 px-2">Bénéficiaire / Motif</th>
                        <th class="py-2 px-2 text-right">Brut / Coût</th>
                        <th class="py-2 pl-2 text-right">Marge</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-[#27272A]">
                      ${marginRows
                        .map((r) => {
                          const dt = new Date(r.created_at).toLocaleString('fr-FR');
                          const ben = r.recipient_data?.recipientDisplayName ?? '—';
                          const margin = r.is_accounting_only
                            ? Math.abs(Number(r.adjustment_amount_eur) || 0)
                            : Number(r.margin_eur) || 0;
                          return `
                            <tr>
                              <td class="py-2 pr-3 text-zinc-400 whitespace-nowrap">${dt}</td>
                              <td class="py-2 px-2 font-mono text-[#C59A4A] whitespace-nowrap">
                                ${r.receipt_number}${r.linked_receipt_number ? ` <span class="text-zinc-500">(${r.linked_receipt_number})</span>` : ''}
                              </td>
                              <td class="py-2 px-2 text-zinc-200">
                                ${ben}${r.adjustment_reason ? ` · <span class="text-zinc-400">${r.adjustment_reason}</span>` : ''}
                              </td>
                              <td class="py-2 px-2 text-right tabular-nums text-zinc-300">
                                ${Number(r.amount_eur).toFixed(2)} €${r.actual_cost_eur != null ? ` (Coût ${Number(r.actual_cost_eur).toFixed(2)} €)` : ''}
                              </td>
                              <td class="py-2 pl-2 text-right tabular-nums font-bold ${margin >= 0 ? 'text-amber-400' : 'text-red-400'}">
                                ${margin >= 0 ? '+' : ''}${fmtEur(margin)}
                              </td>
                            </tr>
                          `;
                        })
                        .join('')}
                    </tbody>
                  </table>`
            }
          </div>
        `
            : ''
        }

        <!-- Donut 4 : Bonus, pertes et erreurs -->
        <div id="adjustment-graph" class="rounded-2xl border border-[#27272A] bg-[#141418] p-5 shadow-xl">
          <div class="flex items-start justify-between gap-3 border-b border-[#27272A] pb-3 mb-4">
            <div class="min-w-0">
              <h2 class="text-sm font-bold text-white">Bonus, pertes et erreurs</h2>
              <p class="text-xs text-zinc-400">Le bonus s’ajoute. Les pertes et les erreurs se retranchent.</p>
            </div>
            <span class="shrink-0 whitespace-nowrap text-sm font-extrabold ${adjustmentGraph.netEur >= 0 ? 'text-emerald-400' : 'text-red-400'}">${adjustmentGraph.netEur >= 0 ? '+' : ''}${fmtEur(adjustmentGraph.netEur)}</span>
          </div>
          <div class="flex flex-col sm:flex-row items-center gap-5">
            ${buildDonutSvg(
              adjustmentGraph.slices.map((slice) => ({
                label: slice.label,
                value: slice.value,
                color: slice.color,
              })),
              `${adjustmentGraph.netEur.toFixed(0)} €`,
              'net ajustements'
            )}
            <div class="flex-1 w-full space-y-2">
              ${adjustmentGraph.slices
                .map((slice) => {
                  const filterKey = slice.key === 'BONUS' ? 'BONUSES' : 'LOSSES_ERRORS';
                  const active = acctFilter === filterKey;
                  return `
                <button type="button" data-acct-filter="${active ? 'ALL' : filterKey}" class="w-full flex items-center justify-between text-xs rounded-md px-2 py-1 cursor-pointer ${
                  active ? 'bg-white/10' : 'hover:bg-white/[0.04]'
                }">
                  <span class="flex items-center gap-2">
                    <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${slice.color};"></span>
                    <span class="text-zinc-200 font-medium">${slice.label}</span>
                  </span>
                  <span class="font-bold tabular-nums ${slice.key === 'BONUS' ? 'text-emerald-400' : 'text-red-400'}">${slice.signedEur >= 0 ? '+' : ''}${fmtEur(slice.signedEur)}</span>
                </button>`;
                })
                .join('')}
              <div class="text-[11px] text-zinc-500">${acct.bonusesCount} bonus · ${acct.lossesCount} perte(s) · ${acct.errorsCount} erreur(s)</div>
            </div>
          </div>
        </div>

        <!-- Tableau récapitulatif détaillé A / B / C / D / E + Total -->
        ${
          openDetails.includes('bilan')
            ? `<div class="rounded-2xl border border-[#27272A] bg-[#141418] p-5 shadow-xl overflow-x-auto">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 class="text-sm font-bold text-white">Bilan financier détaillé par section</h3>
              <p class="text-xs text-zinc-400">Brut encaissé = Commissions gardées + Net reversé / payé aux bénéficiaires</p>
            </div>
            <div class="flex items-center gap-2">
              <span class="px-3 py-1 rounded-full border border-[#C59A4A]/40 bg-[#C59A4A]/10 text-xs font-semibold text-[#C59A4A]">
                ${stats.todayCount} opération(s) aujourd'hui
              </span>
              <button type="button" data-overview-detail="bilan" class="px-2.5 py-1 rounded-lg border border-zinc-600 text-xs font-semibold text-zinc-300 hover:bg-white/10 cursor-pointer">Masquer le détail</button>
            </div>
          </div>`
            : renderClosedDetail('bilan', 'Bilan financier détaillé par section', 'Brut encaissé = Commissions gardées + Net reversé / payé aux bénéficiaires')
        }
        ${
          openDetails.includes('bilan')
            ? `

          <table class="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr class="border-b border-[#27272A] text-[11px] uppercase tracking-wider text-zinc-400">
                <th class="py-2.5 pr-4">Service / Section</th>
                <th class="py-2.5 px-3 text-right">Opérations</th>
                <th class="py-2.5 px-3 text-right">Brut encaissé (€)</th>
                <th class="py-2.5 px-3 text-right">Commissions dégagées (€)</th>
                <th class="py-2.5 pl-3 text-right">Net reversé / payé (€)</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#27272A] text-sm">
              ${byService
                .map((s) => {
                  const isTop = topSector && s.serviceType === topSector.serviceType && s.commissionEur > 0;
                  return `
                <tr class="hover:bg-white/[0.02] ${isTop ? 'bg-[#C59A4A]/[0.06]' : ''}">
                  <td class="py-2.5 pr-4 font-semibold text-zinc-200 flex items-center gap-2">
                    <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${s.color};"></span>
                    <span>${s.label}</span>
                    ${isTop ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-[#C59A4A]/20 text-[#C59A4A] font-bold">TOP COMM.</span>' : ''}
                  </td>
                  <td class="py-2.5 px-3 text-right tabular-nums text-zinc-300">${s.count}</td>
                  <td class="py-2.5 px-3 text-right tabular-nums font-semibold text-white">${fmtEur(s.grossEur)}</td>
                  <td class="py-2.5 px-3 text-right tabular-nums font-bold text-emerald-400">${fmtEur(s.commissionEur)}</td>
                  <td class="py-2.5 pl-3 text-right tabular-nums font-semibold text-[#C59A4A]">${fmtEur(s.netEur)}</td>
                </tr>
              `;
                })
                .join('')}
            </tbody>
            <tfoot>
              <tr class="border-t-2 border-[#C59A4A]/60 bg-[#18181D] text-sm font-extrabold">
                <td class="py-3 pr-4 text-white">TOTAL GÉNÉRAL</td>
                <td class="py-3 px-3 text-right tabular-nums text-white">${totals.count}</td>
                <td class="py-3 px-3 text-right tabular-nums text-white">${fmtEur(totals.grossEur)}</td>
                <td class="py-3 px-3 text-right tabular-nums text-emerald-400">${fmtEur(totals.commissionEur)}</td>
                <td class="py-3 pl-3 text-right tabular-nums text-[#C59A4A]">${fmtEur(totals.netEur)}</td>
              </tr>
            </tfoot>
          </table>
        </div>`
            : ''
        }

        <!-- Activités : 7 derniers jours + Période sélectionnée + Statuts -->
        <div class="rounded-2xl border border-[#C59A4A]/35 bg-[#121214] p-4 space-y-4">
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <!-- 7 derniers jours -->
          ${
            openDetails.includes('week')
              ? `<div class="lg:col-span-5 rounded-2xl border border-[#27272A] bg-[#141418] p-5 shadow-xl">
            <div class="mb-4 flex items-start justify-between gap-2">
              <div>
                <h3 class="text-sm font-bold text-white">Activité des 7 derniers jours</h3>
                <p class="text-xs text-zinc-400">Semaine glissante (toutes opérations actives)</p>
              </div>
              <button type="button" data-overview-detail="week" class="px-2.5 py-1 rounded-lg border border-zinc-600 text-xs font-semibold text-zinc-300 hover:bg-white/10 cursor-pointer">Masquer</button>
            </div>`
              : `<div class="lg:col-span-5">${renderClosedDetail('week', 'Activité des 7 derniers jours', 'Semaine glissante (toutes opérations actives)')}</div>`
          }
          ${
            openDetails.includes('week')
              ? `
            <div class="grid grid-cols-7 gap-2 items-end h-40 pt-4">
              ${weekDays
                .map((d) => {
                  const pct = d.eur > 0 ? Math.max(10, Math.round((d.eur / maxWeekEur) * 100)) : 4;
                  return `
                    <div class="flex flex-col items-center h-full justify-end gap-1.5">
                      <div class="text-[10px] font-semibold text-zinc-300 tabular-nums">${d.count > 0 ? `${Math.round(d.eur)}€` : '—'}</div>
                      <div class="w-full max-w-[34px] rounded-t-md" style="height:${pct}%;background-color:${d.count > 0 ? '#C59A4A' : '#27272A'};" title="${d.label}: ${d.count} op. · Brut ${fmtEur(d.eur)} · Comm ${fmtEur(d.comm)}"></div>
                      <div class="text-[10px] text-zinc-400 text-center leading-tight">${d.label}</div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>`
              : ''
          }

          <!-- Activité sur la période & Meilleurs jours -->
          ${
            openDetails.includes('period')
              ? `<div class="lg:col-span-7 rounded-2xl border border-[#27272A] bg-[#141418] p-5 shadow-xl space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-bold text-white">
                  ${useMonthlyBars ? 'Évolution mensuelle sur la période' : 'Activité détaillée sur la période'}
                </h3>
                <p class="text-xs text-zinc-400">${describePeriod(periodFilter)}</p>
              </div>
              <button type="button" data-overview-detail="period" class="px-2.5 py-1 rounded-lg border border-zinc-600 text-xs font-semibold text-zinc-300 hover:bg-white/10 cursor-pointer">Masquer</button>
            </div>`
              : `<div class="lg:col-span-7">${renderClosedDetail('period', useMonthlyBars ? 'Évolution mensuelle sur la période' : 'Activité détaillée sur la période', describePeriod(periodFilter))}</div>`
          }
          ${
            openDetails.includes('period')
              ? `

            ${
              periodBars.length === 0
                ? `<div class="py-6 text-center text-xs text-zinc-500 border border-dashed border-[#27272A] rounded-xl">Aucune activité sur cette période.</div>`
                : `<div class="flex items-end gap-2 h-28 pt-2 overflow-x-auto">
                     ${periodBars
                       .map((b) => {
                         const pct = b.eur > 0 ? Math.max(12, Math.round((b.eur / maxPeriodEur) * 100)) : 6;
                         const isBest = bestDays[0] && b.key === bestDays[0].key;
                         return `
                           <div class="flex flex-col items-center justify-end h-full min-w-[36px] flex-1 gap-1">
                             <div class="text-[10px] text-zinc-300 tabular-nums">${Math.round(b.eur)}€</div>
                             <div class="w-full max-w-[30px] rounded-t-md" style="height:${pct}%;background-color:${isBest ? '#10B981' : '#C59A4A'};" title="${b.label}: ${b.count} op. · Brut ${fmtEur(b.eur)} · Comm ${fmtEur(b.comm)}"></div>
                             <div class="text-[10px] text-zinc-400 truncate max-w-[46px]">${b.label}</div>
                           </div>
                         `;
                       })
                       .join('')}
                   </div>`
            }

            <!-- Top Meilleurs jours -->
            <div class="border-t border-[#27272A] pt-3">
              <div class="text-xs font-bold text-zinc-300 mb-2">🌟 Meilleurs jours de la période</div>
              ${
                bestDays.length === 0
                  ? `<div class="text-xs text-zinc-500">Aucun jour actif sur cette période.</div>`
                  : `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                       ${bestDays
                         .map(
                           (d, idx) => `
                         <div class="flex items-center justify-between rounded-lg border border-[#27272A] bg-[#0B0B0D] px-3 py-1.5 text-xs">
                           <span class="font-semibold text-white">${idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'} ${d.label} <span class="text-zinc-500">(${d.count} op.)</span></span>
                           <span class="font-bold text-emerald-400 tabular-nums">+${fmtEur(d.comm)} comm.</span>
                         </div>
                       `
                         )
                         .join('')}
                     </div>`
              }
            </div>
          </div>`
              : ''
          }
        </div>

        <!-- Propositions de statuts & leviers de croissance -->
        ${
          openDetails.includes('status')
            ? `<div class="rounded-2xl border border-[#27272A] bg-[#141418] p-5 shadow-xl">
          <div class="flex items-center justify-between gap-2 mb-2">
            <div class="text-sm font-bold text-white">📈 Statuts recommandés pour faire grimper l'activité</div>
            <button type="button" data-overview-detail="status" class="px-2.5 py-1 rounded-lg border border-zinc-600 text-xs font-semibold text-zinc-300 hover:bg-white/10 cursor-pointer">Masquer</button>
          </div>`
            : renderClosedDetail('status', 'Statuts recommandés pour faire grimper l’activité', 'Cliquer pour voir les propositions')
        }
        ${
          openDetails.includes('status')
            ? `
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div class="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
              <div class="font-bold text-amber-300 mb-1">1. Relance « ENCAISSÉ » (${encaissePendingCount}) &amp; « EN COURS » (${enCoursCount})</div>
              <p class="text-zinc-400">Finaliser rapidement les dossiers en attente augmente la confiance et le taux de ré-envoi client sur WhatsApp.</p>
            </div>
            <div class="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
              <div class="font-bold text-emerald-300 mb-1">2. Statut « VIP / FIDÉLITÉ » (paliers)</div>
              <p class="text-zinc-400">Proposer -1 € de commission dès la 3ᵉ opération du mois sur <strong>${topSector ? topSector.shortLabel : 'votre secteur N°1'}</strong> pour accélérer le volume.</p>
            </div>
            <div class="rounded-xl border border-sky-500/30 bg-sky-500/5 p-3">
              <div class="font-bold text-sky-300 mb-1">3. Statut « B2B PRIORITAIRE »</div>
              <p class="text-zinc-400">Mettre en avant les virements B2B avec facture PDF brandée CHREOL EMPIRE et taux de vente ajusté pour attirer les commerçants.</p>
            </div>
          </div>
        </div>`
            : ''
        }
        </div>
      </div>
    </div>
  `;
}
