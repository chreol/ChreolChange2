import type { ReceiptStats, ReceiptStatus, SupabaseReceiptRow } from '@/types/receipt';

interface DonutSegment {
  label: string;
  count: number;
  amountEur: number;
  color: string;
}

function fmtEur(val: number): string {
  return `${val.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

function buildDonutSvg(segments: DonutSegment[], total: number): string {
  const size = 164;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  if (total === 0) {
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="shrink-0">
        <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="#27272A" stroke-width="${strokeWidth}" />
        <text x="50%" y="47%" text-anchor="middle" fill="#FFFFFF" font-size="26" font-weight="800">0</text>
        <text x="50%" y="62%" text-anchor="middle" fill="#A1A1AA" font-size="11">transactions</text>
      </svg>
    `;
  }

  let offset = 0;
  const arcs = segments
    .filter((s) => s.count > 0)
    .map((seg) => {
      const ratio = seg.count / total;
      const dash = ratio * circumference;
      const gap = circumference - dash;
      const arc = `
        <circle
          cx="${size / 2}"
          cy="${size / 2}"
          r="${radius}"
          fill="none"
          stroke="${seg.color}"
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
      <text x="50%" y="47%" text-anchor="middle" fill="#FFFFFF" font-size="26" font-weight="800">${total}</text>
      <text x="50%" y="62%" text-anchor="middle" fill="#A1A1AA" font-size="11">factures</text>
    </svg>
  `;
}

export function renderDashboardOverviewTab(
  rows: SupabaseReceiptRow[],
  stats: ReceiptStats
): string {
  const statusCounts: Record<ReceiptStatus, { count: number; eur: number }> = {
    ENVOYE: { count: 0, eur: 0 },
    EN_COURS: { count: 0, eur: 0 },
    ENCAISSE: { count: 0, eur: 0 },
    ANNULE: { count: 0, eur: 0 },
  };

  let totalVolumeEur = 0;
  let totalCommissionEur = 0;
  let mmSendCount = 0;
  let withdrawalCount = 0;
  let virementCount = 0;
  let paypalCount = 0;
  let b2bCount = 0;

  for (const r of rows) {
    const amt = Number(r.amount_eur) || 0;
    const comm = Number(r.commission) || 0;
    if (r.status !== 'ANNULE') {
      totalVolumeEur += amt;
      totalCommissionEur += comm;
    }
    if (statusCounts[r.status]) {
      statusCounts[r.status].count += 1;
      statusCounts[r.status].eur += amt;
    }
    if (r.receipt_number.startsWith('RET-')) {
      withdrawalCount += 1;
    } else if (r.receipt_number.startsWith('B2B-')) {
      b2bCount += 1;
    } else if (r.canal === 'mobile_money') {
      mmSendCount += 1;
    } else if (r.canal === 'virement') {
      virementCount += 1;
    } else if (r.canal === 'paypal') {
      paypalCount += 1;
    }
  }

  const totalTx = rows.length;
  const segments: DonutSegment[] = [
    { label: 'Envoyé / Payé', count: statusCounts.ENVOYE.count, amountEur: statusCounts.ENVOYE.eur, color: '#22C55E' },
    { label: 'En cours de traitement', count: statusCounts.EN_COURS.count, amountEur: statusCounts.EN_COURS.eur, color: '#3B82F6' },
    { label: 'Encaissé (attente)', count: statusCounts.ENCAISSE.count, amountEur: statusCounts.ENCAISSE.eur, color: '#F59E0B' },
    { label: 'Annulé / Remboursé', count: statusCounts.ANNULE.count, amountEur: statusCounts.ANNULE.eur, color: '#EF4444' },
  ];

  // Barre segmentée par type d'opération
  const channelBars = [
    { label: 'Envoi Mobile Money', count: mmSendCount, color: '#F59E0B' },
    { label: 'Retrait Mobile Money', count: withdrawalCount, color: '#10B981' },
    { label: 'Virement Bancaire', count: virementCount, color: '#3B82F6' },
    { label: 'PayPal', count: paypalCount, color: '#A855F7' },
    { label: 'Factures B2B', count: b2bCount, color: '#E4E4E7' },
  ];
  const barDenom = Math.max(1, totalTx);

  // Courbe / Histogramme des 7 derniers jours
  const days: Array<{ key: string; label: string; count: number; eur: number }> = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit' });
    days.push({ key, label, count: 0, eur: 0 });
  }
  for (const r of rows) {
    const dayKey = r.created_at.slice(0, 10);
    const target = days.find((d) => d.key === dayKey);
    if (target) {
      target.count += 1;
      target.eur += Number(r.amount_eur) || 0;
    }
  }
  const maxDayEur = Math.max(1, ...days.map((d) => d.eur));

  return `
    <div class="space-y-5">
      <!-- Carte principale : Donut + Répartition -->
      <div class="rounded-2xl border border-[#27272A] bg-[#141418] p-6 shadow-xl">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#27272A] pb-4 mb-5">
          <div>
            <h2 class="text-base font-bold text-white">Vue d'ensemble des opérations</h2>
            <p class="text-xs text-zinc-400">Suivi temps réel des factures, retraits et notifications depuis Supabase</p>
          </div>
          <span class="px-3 py-1 rounded-full border border-[#C59A4A]/40 bg-[#C59A4A]/10 text-xs font-semibold text-[#C59A4A]">
            ${stats.todayCount} opération(s) aujourd'hui
          </span>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <!-- Donut -->
          <div class="lg:col-span-4 flex justify-center">
            ${buildDonutSvg(segments, totalTx)}
          </div>

          <!-- Légende + Barre horizontale -->
          <div class="lg:col-span-8 space-y-5">
            <div class="space-y-2.5">
              ${segments
                .map(
                  (seg) => `
                <div class="flex items-center justify-between text-sm">
                  <div class="flex items-center gap-2.5">
                    <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${seg.color};"></span>
                    <span class="text-zinc-200 font-medium">${seg.label}</span>
                    <span class="text-xs text-zinc-500">(${fmtEur(seg.amountEur)})</span>
                  </div>
                  <span class="font-bold text-white tabular-nums">${seg.count}</span>
                </div>
              `
                )
                .join('')}
            </div>

            <div class="pt-3 border-t border-[#27272A]">
              <div class="text-xs font-semibold text-zinc-400 mb-2">
                Répartition des ${totalTx} opération(s) par canal
              </div>
              <div class="h-3 w-full rounded-full overflow-hidden bg-[#27272A] flex gap-0.5">
                ${
                  totalTx === 0
                    ? '<div class="h-full w-full bg-[#27272A]"></div>'
                    : channelBars
                        .filter((b) => b.count > 0)
                        .map(
                          (b) =>
                            `<div style="width:${((b.count / barDenom) * 100).toFixed(2)}%;background-color:${b.color};" title="${b.label}: ${b.count}"></div>`
                        )
                        .join('')
                }
              </div>
              <div class="flex flex-wrap gap-x-4 gap-y-1.5 mt-2.5 text-xs text-zinc-400">
                ${channelBars
                  .map(
                    (b) => `
                  <span class="inline-flex items-center gap-1.5">
                    <span class="w-2 h-2 rounded-sm" style="background-color:${b.color};"></span>
                    ${b.label} <strong class="text-zinc-200">${b.count}</strong>
                  </span>
                `
                  )
                  .join('')}
              </div>
            </div>
          </div>
        </div>

        <!-- 3 Cartes KPI en bas (comme le modèle) -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6 pt-5 border-t border-[#27272A]">
          <div class="rounded-xl border border-[#27272A] bg-[#18181D] p-4">
            <div class="text-2xl font-extrabold text-white tabular-nums">${fmtEur(totalVolumeEur)}</div>
            <div class="text-xs text-zinc-400 mt-1">
              Volume total traité (hors annulés) · Commissions : <span class="text-[#C59A4A] font-semibold">${fmtEur(totalCommissionEur)}</span>
            </div>
          </div>

          <div class="rounded-xl border border-[#27272A] bg-[#18181D] p-4">
            <div class="text-2xl font-extrabold text-white tabular-nums">${stats.totalEnvoyees} sur ${stats.totalFactures}</div>
            <div class="text-xs text-zinc-400 mt-1">
              Factures finalisées / envoyées au bénéficiaire (${stats.todayCount} aujourd'hui)
            </div>
          </div>

          <div class="rounded-xl border border-[#27272A] bg-[#18181D] p-4">
            <div class="text-2xl font-extrabold text-white tabular-nums">${stats.totalEmailEnvoyes} / ${stats.totalTelegramEnvoyes}</div>
            <div class="text-xs text-zinc-400 mt-1">
              Notifications envoyées : Emails Brevo · Messages Telegram
            </div>
          </div>
        </div>
      </div>

      <!-- Graphe d'activité sur 7 jours -->
      <div class="rounded-2xl border border-[#27272A] bg-[#141418] p-6 shadow-xl">
        <div class="flex items-center justify-between mb-4">
          <div>
            <h3 class="text-sm font-bold text-white">Activité des 7 derniers jours</h3>
            <p class="text-xs text-zinc-400">Volume journalier en € et nombre de reçus générés</p>
          </div>
        </div>
        <div class="grid grid-cols-7 gap-2.5 items-end h-40 pt-4">
          ${days
            .map((d) => {
              const pct = d.eur > 0 ? Math.max(10, Math.round((d.eur / maxDayEur) * 100)) : 4;
              return `
                <div class="flex flex-col items-center h-full justify-end gap-1.5">
                  <div class="text-[10px] font-semibold text-zinc-300 tabular-nums">${d.count > 0 ? `${Math.round(d.eur)}€` : '—'}</div>
                  <div class="w-full max-w-[38px] rounded-t-md transition-all" style="height:${pct}%;background-color:${d.count > 0 ? '#C59A4A' : '#27272A'};" title="${d.label}: ${d.count} facture(s) · ${fmtEur(d.eur)}"></div>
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
