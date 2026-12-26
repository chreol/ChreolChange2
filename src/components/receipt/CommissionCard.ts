import type { CommissionBreakdown, ReceiptChannel } from '@/types/receipt';
import { CHANNEL_LABELS } from '@/services/receiptCommission';

function fmtEur(value: number): string {
  return (
    value.toLocaleString('fr-FR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + ' €'
  );
}

function fmtFcfa(value: number): string {
  return value.toLocaleString('fr-FR') + ' FCFA';
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderCommissionCard(
  breakdown: CommissionBreakdown,
  channel: ReceiptChannel,
  actualCostEur?: number | null,
  sortie = false
): string {
  const diff = breakdown.appliedCommission - breakdown.calculatedCommission;
  const diffSign = diff >= 0 ? '+' : '';
  const channelLabel = CHANNEL_LABELS[channel];

  return `
    <details class="group rounded-xl border border-[#C4A46A]/40 bg-[#1A1713] text-[#F3EEE4] shadow-lg">
      <summary class="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer select-none list-none">
        <span class="text-xs font-bold tracking-widest uppercase text-[#C4A46A]">
          Détail du calcul
        </span>
        <span class="flex items-center gap-2 text-[11px] font-semibold text-[#B5AD9F]">
          <span>${fmtEur(breakdown.netAmountEur)}${breakdown.netAmountFcfa !== null ? ` · ${fmtFcfa(breakdown.netAmountFcfa)}` : ''}</span>
          <svg class="w-4 h-4 text-[#C4A46A] transition-transform duration-200 group-open:rotate-180" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
        </span>
      </summary>
      <div class="px-4 pb-4">
      <div class="flex items-center justify-between border-b border-[#C4A46A]/30 pb-2.5 mb-3">
        <span class="text-[11px] font-medium text-[#B5AD9F]">
          ${escapeHtml(channelLabel)}
        </span>
      </div>

      <dl class="space-y-2 text-sm">
        <div class="flex justify-between">
          <dt class="text-[#B5AD9F]">${sortie ? 'Montant de la sortie' : 'Montant encaissé'}</dt>
          <dd class="font-semibold text-[#F3EEE4] tabular-nums">${fmtEur(breakdown.amountEur)}</dd>
        </div>

        <div class="flex justify-between">
          <dt class="text-[#B5AD9F]">Tranches de 100 €</dt>
          <dd class="font-semibold text-[#F3EEE4] tabular-nums">${breakdown.tranches}</dd>
        </div>

        <div class="flex justify-between">
          <dt class="text-[#B5AD9F]">Tarif ${escapeHtml(channelLabel)}</dt>
          <dd class="font-semibold text-[#F3EEE4] tabular-nums">${fmtEur(breakdown.baseFeePerTranche)} / tr.</dd>
        </div>

        <div class="flex justify-between">
          <dt class="text-[#B5AD9F]">Commission standard</dt>
          <dd class="font-semibold text-[#F3EEE4] tabular-nums">
            ${breakdown.tranches} × ${breakdown.baseFeePerTranche} € = ${fmtEur(breakdown.calculatedCommission)}
          </dd>
        </div>

        ${
          breakdown.commissionManual
            ? `
          <div class="rounded-lg border border-[#D0894A]/40 bg-[#D0894A]/10 px-2.5 py-2 text-xs text-[#D0894A]">
            <div class="font-semibold">
              Commission personnalisée appliquée : ${diffSign}${fmtEur(diff)}
              (Total : ${fmtEur(breakdown.appliedCommission)})
            </div>
            <div class="mt-0.5 text-[#D0894A]/80">
              Motif : ${escapeHtml(breakdown.commissionReason || 'Non renseigné')}
            </div>
          </div>
        `
            : ''
        }

        <div class="border-t border-dashed border-[#C4A46A]/35 pt-2.5 mt-2.5 flex justify-between items-baseline">
          <dt class="font-semibold text-[#F3EEE4]">Net à envoyer</dt>
          <dd class="text-base font-bold text-[#C4A46A] tabular-nums">${fmtEur(breakdown.netAmountEur)}</dd>
        </div>

        ${
          breakdown.netAmountFcfa !== null
            ? `
          <div class="flex justify-between text-xs text-[#B5AD9F]">
            <dt>Taux appliqué</dt>
            <dd class="tabular-nums">1 € = ${breakdown.exchangeRate.toLocaleString('fr-FR')} FCFA</dd>
          </div>
          <div class="flex justify-between items-baseline pt-1">
            <dt class="font-semibold text-[#8EAA88]">Montant en FCFA</dt>
            <dd class="text-lg font-extrabold text-[#8EAA88] tabular-nums">${fmtFcfa(breakdown.netAmountFcfa)}</dd>
          </div>
          ${
            channel === 'mobile_money' &&
            typeof actualCostEur === 'number' &&
            Number.isFinite(actualCostEur) &&
            actualCostEur >= 0
              ? (() => {
                  const margin = Number((breakdown.netAmountEur - actualCostEur).toFixed(2));
                  const totalGain = Number((breakdown.appliedCommission + margin).toFixed(2));
                  return `
                    <div class="mt-2 rounded-lg border border-[#D0894A]/35 bg-[#100E0B] p-2.5 text-xs space-y-1">
                      <div class="flex justify-between text-[#B5AD9F]">
                        <span>Coût réel déboursé (interne)</span>
                        <strong class="text-[#F3EEE4] tabular-nums">${fmtEur(actualCostEur)}</strong>
                      </div>
                      <div class="flex justify-between">
                        <span class="text-[#B5AD9F]">Marge de change</span>
                        <strong class="${margin >= 0 ? 'text-[#8EAA88]' : 'text-red-400'} tabular-nums">${margin >= 0 ? '+' : ''}${fmtEur(margin)}</strong>
                      </div>
                      <div class="flex justify-between border-t border-[#4A4338] pt-1">
                        <span class="font-bold text-[#D0894A]">Gain total réel</span>
                        <strong class="text-[#D0894A] tabular-nums">${fmtEur(totalGain)}</strong>
                      </div>
                    </div>
                  `;
                })()
              : ''
          }
        `
            : ''
        }
      </dl>
      </div>
    </details>
  `;
}
