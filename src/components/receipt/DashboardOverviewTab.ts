import type { ReceiptStats, SupabaseReceiptRow } from '@/types/receipt';
import { computeFinancialReport } from '@/services/receiptAnalytics';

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

export function renderDashboardOverviewTab(
  rows: SupabaseReceiptRow[],
  stats: ReceiptStats
): string {
  const report = computeFinancialReport(rows);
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

  // Courbe / Histogramme des 7 derniers jours
  const days: Array<{ key: string; label: string; count: number; eur: number; comm: number }> = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit' });
    days.push({ key, label, count: 0, eur: 0, comm: 0 });
  }
  for (const r of rows) {
    if (r.status === 'ANNULE') continue;
    const dayKey = r.created_at.slice(0, 10);
    const target = days.find((d) => d.key === dayKey);
    if (target) {
      target.count += 1;
      target.eur += Number(r.amount_eur) || 0;
      target.comm += Number(r.commission) || 0;
    }
  }
  const maxDayEur = Math.max(1, ...days.map((d) => d.eur));

  return `
    <div class="space-y-5">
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
                .map(
                  (s) => `
                <div class="flex items-center justify-between text-xs">
                  <div class="flex items-center gap-2">
                    <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${s.color};"></span>
                    <span class="text-zinc-200 font-medium">${s.label}</span>
                  </div>
                  <span class="font-bold text-emerald-400 tabular-nums">${fmtEur(s.commissionEur)}</span>
                </div>
              `
                )
                .join('')}
            </div>
          </div>
        </div>
      </div>

      <!-- Tableau récapitulatif détaillé A / B / C / D / E + Total -->
      <div class="rounded-2xl border border-[#27272A] bg-[#141418] p-5 shadow-xl overflow-x-auto">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 class="text-sm font-bold text-white">Bilan financier détaillé par section</h3>
            <p class="text-xs text-zinc-400">Brut encaissé = Commissions gardées + Net reversé / payé aux bénéficiaires</p>
          </div>
          <span class="px-3 py-1 rounded-full border border-[#C59A4A]/40 bg-[#C59A4A]/10 text-xs font-semibold text-[#C59A4A]">
            ${stats.todayCount} opération(s) aujourd'hui
          </span>
        </div>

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
              .map(
                (s) => `
              <tr class="hover:bg-white/[0.02]">
                <td class="py-2.5 pr-4 font-semibold text-zinc-200 flex items-center gap-2">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${s.color};"></span>
                  ${s.label}
                </td>
                <td class="py-2.5 px-3 text-right tabular-nums text-zinc-300">${s.count}</td>
                <td class="py-2.5 px-3 text-right tabular-nums font-semibold text-white">${fmtEur(s.grossEur)}</td>
                <td class="py-2.5 px-3 text-right tabular-nums font-bold text-emerald-400">${fmtEur(s.commissionEur)}</td>
                <td class="py-2.5 pl-3 text-right tabular-nums font-semibold text-[#C59A4A]">${fmtEur(s.netEur)}</td>
              </tr>
            `
              )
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
      </div>

      <!-- Graphe d'activité sur 7 jours -->
      <div class="rounded-2xl border border-[#27272A] bg-[#141418] p-5 shadow-xl">
        <div class="flex items-center justify-between mb-4">
          <div>
            <h3 class="text-sm font-bold text-white">Activité des 7 derniers jours</h3>
            <p class="text-xs text-zinc-400">Volume brut encaissé (€) et commissions par jour</p>
          </div>
        </div>
        <div class="grid grid-cols-7 gap-2.5 items-end h-40 pt-4">
          ${days
            .map((d) => {
              const pct = d.eur > 0 ? Math.max(10, Math.round((d.eur / maxDayEur) * 100)) : 4;
              return `
                <div class="flex flex-col items-center h-full justify-end gap-1.5">
                  <div class="text-[10px] font-semibold text-zinc-300 tabular-nums">${d.count > 0 ? `${Math.round(d.eur)}€` : '—'}</div>
                  <div class="w-full max-w-[38px] rounded-t-md transition-all" style="height:${pct}%;background-color:${d.count > 0 ? '#C59A4A' : '#27272A'};" title="${d.label}: ${d.count} facture(s) · Brut ${fmtEur(d.eur)} · Comm ${fmtEur(d.comm)}"></div>
                  <div class="text-[10px] text-zinc-400 text-center leading-tight">${d.label}</div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    </div>
  `;
}
