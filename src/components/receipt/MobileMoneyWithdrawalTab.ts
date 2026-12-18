import type {
  MobileMoneyOperator,
  ReceiptStatus,
} from '@/types/receipt';
import type { ReceiptInlineAssets } from '@/services/receiptAssets';
import { COUNTRY_OPTIONS, getCountryDisplay } from '@/services/receiptCountries';
import {
  captureReceiptDataUrls,
  copyReceiptImageToClipboard,
  exportReceiptAsImage,
  exportReceiptAsPdf,
  shareReceiptOnWhatsApp,
} from '@/services/receiptExport';
import {
  createDefaultFormData,
  generateLocalControlCode,
  getDateKey,
} from '@/services/receiptStorage';
import { calculateCommission } from '@/services/receiptCommission';
import { getCommission } from '@/services/calculator';
import { sanitizeFilenameSegment } from '@/services/receiptValidation';
import { loadDispatchSettings } from '@/services/supabaseClient';
import { saveReceiptToSupabase } from '@/services/receiptSupabase';
import {
  findRecentDuplicate,
  promptDuplicateJustification,
} from '@/services/receiptDuplicateCheck';
import { STATUS_META, renderReceiptStatusBadge } from '@/components/receipt/StatusBadge';

export type WithdrawalPayoutCurrency = 'FCFA' | 'EUR';

export interface WithdrawalFormData {
  status: ReceiptStatus;
  executingService: string;
  operatorName: string;
  country: string;
  customCountry: string;
  mmOperator: MobileMoneyOperator;
  clientName: string;
  mmPhone: string;
  whatsappPhone: string;
  transactionRef: string;
  amountWithdrawnFcfa: number;
  commissionManual: boolean;
  manualCommissionEur: number;
  commissionReason: string;
  payoutCurrency: WithdrawalPayoutCurrency;
  exchangeRate: number;
  note: string;
}

const WITHDRAWAL_DRAFT_KEY = 'chreol_mm_withdrawal_draft_v1';
const WITHDRAWAL_COUNTER_PREFIX = 'chreol_mm_withdrawal_counter_';

const MM_OPERATORS: MobileMoneyOperator[] = [
  'Orange Money',
  'MTN Mobile Money',
  'Wave',
  'Moov Money',
  'Airtel Money',
  'Autre',
];

const STATUS_LIST: ReceiptStatus[] = ['PAYE', 'EN_COURS', 'ENCAISSE', 'ANNULE'];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getWithdrawalNumber(date: Date, seq: number): string {
  return `RET-${getDateKey(date)}-${String(Math.max(1, seq)).padStart(4, '0')}`;
}

function peekWithdrawalCounter(date: Date = new Date()): number {
  const key = `${WITHDRAWAL_COUNTER_PREFIX}${getDateKey(date)}`;
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? Number.parseInt(raw, 10) : 1;
    return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
  } catch {
    return 1;
  }
}

function advanceWithdrawalCounter(date: Date = new Date()): number {
  const key = `${WITHDRAWAL_COUNTER_PREFIX}${getDateKey(date)}`;
  const next = peekWithdrawalCounter(date) + 1;
  try {
    localStorage.setItem(key, String(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function createDefaultWithdrawalData(): WithdrawalFormData {
  return {
    status: 'PAYE',
    executingService: 'Chreol Empire · Retrait Mobile Money',
    operatorName: 'CHREOL-OP1',
    country: 'Cameroun',
    customCountry: '',
    mmOperator: 'MTN Mobile Money',
    clientName: '',
    mmPhone: '',
    whatsappPhone: '',
    transactionRef: '',
    amountWithdrawnFcfa: 66000,
    commissionManual: false,
    manualCommissionEur: 3,
    commissionReason: '',
    payoutCurrency: 'EUR',
    exchangeRate: 660,
    note: '',
  };
}

function loadWithdrawalDraft(): WithdrawalFormData {
  const defaults = createDefaultWithdrawalData();
  try {
    const raw = localStorage.getItem(WITHDRAWAL_DRAFT_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...(JSON.parse(raw) as Partial<WithdrawalFormData>) };
  } catch {
    return defaults;
  }
}

function saveWithdrawalDraft(data: WithdrawalFormData): void {
  try {
    localStorage.setItem(WITHDRAWAL_DRAFT_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Reprend exactement la logique de calcul Retrait (CFA -> EUR) de la page d'accueil (src/services/calculator.ts) :
 * - Taux par défaut : 660 FCFA = 1 EUR
 * - Équivalent brut EUR = montantCFA / taux
 * - Commission = 3 EUR par tranche de 100 EUR entamée (getCommission)
 * - Net EUR = Math.max(0, Math.floor(brutEUR - commissionEUR))
 */
function computeWithdrawalTotals(data: WithdrawalFormData): {
  grossFcfa: number;
  grossEur: number;
  tranches: number;
  commissionEur: number;
  commissionFcfa: number;
  netEur: number;
  netFcfa: number;
  rate: number;
} {
  const grossFcfa =
    Number.isFinite(data.amountWithdrawnFcfa) && data.amountWithdrawnFcfa > 0
      ? Math.round(data.amountWithdrawnFcfa)
      : 0;
  const rate =
    Number.isFinite(data.exchangeRate) && data.exchangeRate > 0 ? data.exchangeRate : 660;
  const grossEur = grossFcfa / rate;
  const tranches = grossEur > 0 ? Math.ceil(grossEur / 100) : 0;
  const standardCommissionEur = getCommission(grossEur);
  const commissionEur = data.commissionManual
    ? Math.max(0, Number.isFinite(data.manualCommissionEur) ? data.manualCommissionEur : 0)
    : standardCommissionEur;
  const commissionFcfa = Math.round(commissionEur * rate);
  const netEur = Math.max(0, Math.floor(grossEur - commissionEur));
  const netFcfa = Math.max(0, grossFcfa - commissionFcfa);

  return {
    grossFcfa,
    grossEur,
    tranches,
    commissionEur,
    commissionFcfa,
    netEur,
    netFcfa,
    rate,
  };
}

function renderBarcodeSvg(seed: string): string {
  const bars: string[] = [];
  let x = 0;
  for (let i = 0; i < seed.length; i += 1) {
    const code = seed.charCodeAt(i);
    const w = (code % 3) + 1;
    const gap = ((code >> 2) % 2) + 1;
    bars.push(`<rect x="${x}" y="0" width="${w}" height="24" fill="#171310" />`);
    x += w + gap;
  }
  const totalWidth = Math.max(80, x);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="110" height="24" viewBox="0 0 ${totalWidth} 24" preserveAspectRatio="none" style="display:block;flex-shrink:0;">${bars.join('')}</svg>`;
}

function renderRow(label: string, value: string, bold = false): string {
  return `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:5px;font-size:12px;line-height:1.35;">
      <span style="color:#6B5E4F;flex-shrink:0;">${escapeHtml(label)}</span>
      <span style="color:#171310;text-align:right;font-weight:${bold ? '700' : '600'};word-break:break-word;">${value}</span>
    </div>
  `;
}

export function renderWithdrawalPreview(
  data: WithdrawalFormData,
  receiptNumber: string,
  controlCode: string,
  issuedAt: Date,
  assets: ReceiptInlineAssets
): string {
  const totals = computeWithdrawalTotals(data);
  const statusMeta = STATUS_META[data.status];
  const countryLabel = getCountryDisplay(data.country, data.customCountry);
  const opLogo = assets.operatorLogos[data.mmOperator] ?? assets.logoDataUrl;

  const formattedDate = issuedAt.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const formattedTime = issuedAt.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const netPrimary =
    data.payoutCurrency === 'EUR'
      ? `${totals.netEur.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
      : `${totals.netFcfa.toLocaleString('fr-FR')} FCFA`;

  const noteTrimmed = data.note.trim();

  return `
    <div
      id="withdrawal-export-node"
      style="
        width: 440px;
        background-color: #FAF6EE;
        color: #171310;
        border: 2px solid #C59A4A;
        border-radius: 12px;
        padding: 18px 22px 18px 22px;
        font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        box-sizing: border-box;
      "
    >
      <!-- Bandeau supérieur -->
      <div style="margin-bottom:10px;padding:4px 8px;background-color:#171310;color:#E8D8B8;border-radius:6px;display:flex;justify-content:space-between;align-items:center;font-size:9px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">
        <span>CHREOL EMPIRE · RETRAIT MOBILE MONEY</span>
        <span style="color:#C59A4A;">REÇU DE CAISSE</span>
      </div>

      <!-- En-tête -->
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
        <div style="display:flex;align-items:center;gap:10px;">
          <img
            src="${assets.logoDataUrl}"
            alt="Logo Chreol Empire"
            style="width:44px;height:44px;object-fit:contain;border-radius:8px;border:1px solid #D9C398;background-color:#171310;padding:3px;flex-shrink:0;"
          />
          <div>
            <div style="font-size:13px;font-weight:900;letter-spacing:0.08em;color:#92400E;line-height:1.15;">
              CHREOL EMPIRE TRANSFERT
            </div>
            <div style="font-size:10.5px;font-style:italic;color:#6B5E4F;margin-top:2px;">
              Justificatif de retrait Mobile Money
            </div>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px;">
          ${renderReceiptStatusBadge(data.status)}
        </div>
      </div>

      <!-- Numéro & Date -->
      <div style="margin-top:12px;padding-top:10px;border-top:1.5px dashed #C59A4A;display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div>
          <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.08em;color:#6B5E4F;font-weight:700;">
            Reçu Retrait N°
          </div>
          <div style="font-size:14px;font-weight:800;color:#171310;letter-spacing:0.03em;">
            ${escapeHtml(receiptNumber)}
          </div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.08em;color:#6B5E4F;font-weight:700;">
            Date d'opération
          </div>
          <div style="font-size:11px;font-weight:600;color:#171310;">
            ${escapeHtml(`${formattedDate} à ${formattedTime} (WAT)`)}
          </div>
        </div>
      </div>

      <!-- Bloc Opération Mobile Money -->
      <div style="margin-top:12px;padding:10px 12px;background-color:#F3EBDC;border:1px solid #D9C398;border-radius:8px;">
        <div style="font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#92400E;margin-bottom:7px;">
          Détails du retrait
        </div>
        ${renderRow('Service exécutant', escapeHtml(data.executingService.trim() || 'Chreol Empire · Retrait Mobile Money'), true)}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:5px;font-size:12px;line-height:1.35;">
          <span style="color:#6B5E4F;flex-shrink:0;">Opérateur Mobile</span>
          <span style="display:inline-flex;align-items:center;gap:6px;color:#171310;font-weight:700;">
            <img src="${opLogo}" alt="${escapeHtml(data.mmOperator)}" style="width:18px;height:18px;object-fit:contain;border-radius:4px;border:1px solid #D9C398;background-color:#FFFFFF;padding:1px;flex-shrink:0;" />
            <span>${escapeHtml(data.mmOperator)}</span>
          </span>
        </div>
        ${renderRow('Pays', escapeHtml(countryLabel))}
        ${data.transactionRef.trim() ? renderRow('Réf. Transaction', escapeHtml(data.transactionRef.trim()), true) : ''}
        ${renderRow('Agent / Opérateur', escapeHtml(data.operatorName.trim() || '—'))}
      </div>

      <!-- Bloc Client & Montants -->
      <div style="margin-top:10px;padding:10px 12px;background-color:#FFFFFF;border:1px solid #D9C398;border-radius:8px;">
        <div style="font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#92400E;margin-bottom:7px;">
          Titulaire &amp; Montant du retrait
        </div>
        ${renderRow('Client / Titulaire', escapeHtml(data.clientName.trim() || '—'), true)}
        ${renderRow('N° Mobile Money', escapeHtml(data.mmPhone.trim() || '—'), true)}
        ${data.whatsappPhone.trim() ? renderRow('WhatsApp client', escapeHtml(data.whatsappPhone.trim())) : ''}

        <div style="margin:8px 0;border-top:1px dashed #C59A4A;"></div>

        ${renderRow('Montant déposé / retiré', `${totals.grossFcfa.toLocaleString('fr-FR')} FCFA`, true)}
        ${renderRow('Équivalent brut', `${totals.grossEur.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`)}
        ${renderRow(
          'Commission (3 € / 100 €)',
          data.commissionManual
            ? `${totals.commissionEur.toFixed(2).replace('.', ',')} € (personnalisée)`
            : `${totals.tranches} × 3 € = ${totals.commissionEur.toFixed(2).replace('.', ',')} €`
        )}
        ${
          data.commissionManual && data.commissionReason.trim()
            ? `<div style="font-size:10.5px;color:#92400E;background-color:#FEF3C7;padding:4px 7px;border-radius:5px;margin-bottom:6px;">
                 Motif surcharge : ${escapeHtml(data.commissionReason.trim())}
               </div>`
            : ''
        }

        <div style="margin-top:8px;padding-top:8px;border-top:1.5px solid #C59A4A;display:flex;justify-content:space-between;align-items:baseline;">
          <span style="font-size:12px;font-weight:800;text-transform:uppercase;color:#171310;">
            Montant Net Remis
          </span>
          <span style="font-size:20px;font-weight:900;color:#171310;letter-spacing:-0.01em;">
            ${escapeHtml(netPrimary)}
          </span>
        </div>
      </div>

      ${
        noteTrimmed
          ? `<div style="margin-top:8px;padding:7px 10px;background-color:#FFFBEB;border:1px solid #C59A4A;border-radius:7px;font-size:11px;color:#171310;">
               <strong style="color:#92400E;">Note :</strong> ${escapeHtml(noteTrimmed)}
             </div>`
          : ''
      }

      <!-- Code de contrôle + Code-barres SVG -->
      <div style="margin-top:10px;padding:8px 12px;background-color:#F3EBDC;border:1px dashed #C59A4A;border-radius:8px;display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <div>
          <div style="font-size:10px;font-weight:800;letter-spacing:0.07em;text-transform:uppercase;color:#6B5E4F;">
            🔒 Code de contrôle
          </div>
          <div style="font-size:12.5px;font-weight:800;color:#171310;letter-spacing:0.06em;margin-top:1px;">
            ${escapeHtml(controlCode)}
          </div>
          <div style="font-size:9.5px;color:#6B5E4F;margin-top:1px;">
            send.chreolempire.com
          </div>
        </div>
        <div>
          ${renderBarcodeSvg(`${receiptNumber}${controlCode}`)}
        </div>
      </div>

      <!-- Signature & Cachet -->
      <div style="margin-top:12px;padding-top:10px;border-top:1.5px dashed #C59A4A;display:flex;justify-content:space-between;align-items:flex-end;gap:12px;">
        <div style="text-align:left;">
          <div style="font-size:9.5px;text-transform:uppercase;letter-spacing:0.07em;color:#6B5E4F;margin-bottom:2px;">
            Signature opérateur
          </div>
          <img
            src="${assets.signatureDataUrl}"
            alt="Signature Chreol Empire"
            style="height:38px;width:auto;object-fit:contain;"
          />
        </div>

        <div style="text-align:right;">
          <img
            src="${assets.cachetDataUrl}"
            alt="Cachet officiel Chreol Empire"
            style="height:66px;width:66px;object-fit:contain;margin-left:auto;"
          />
        </div>
      </div>

      <!-- Pied de page statut + mentions -->
      <div style="margin-top:8px;padding:6px 9px;border-radius:6px;background-color:${statusMeta.bgColor};border:1px solid ${statusMeta.borderColor};color:${statusMeta.textColor};font-size:11px;font-weight:700;text-align:center;">
        ${escapeHtml(statusMeta.footerMessage)}
      </div>

      <div style="margin-top:8px;font-size:9.5px;line-height:1.4;color:#6B5E4F;text-align:center;">
        <strong>CHREOL EMPIRE SARL</strong> — Douala / Yaoundé, Cameroun · send.chreolempire.com<br/>
        Ce document atteste du retrait Mobile Money effectué. Il ne constitue pas une facture fiscale.
      </div>
    </div>
  `;
}

export class MobileMoneyWithdrawalController {
  private container: HTMLElement;
  private data: WithdrawalFormData;
  private assets: ReceiptInlineAssets;
  private issuedAt: Date;
  private receiptNumber: string;
  private onToast: (msg: string, variant?: 'success' | 'error' | 'info') => void;

  constructor(
    container: HTMLElement,
    assets: ReceiptInlineAssets,
    onToast: (msg: string, variant?: 'success' | 'error' | 'info') => void
  ) {
    this.container = container;
    this.assets = assets;
    this.onToast = onToast;
    this.data = loadWithdrawalDraft();
    this.issuedAt = new Date();
    this.receiptNumber = getWithdrawalNumber(this.issuedAt, peekWithdrawalCounter(this.issuedAt));
  }

  public setAssets(assets: ReceiptInlineAssets): void {
    this.assets = assets;
    this.updatePreview();
  }

  public render(): void {
    const inputCls =
      'w-full rounded-lg border border-[#C59A4A]/35 bg-[#120E0C] px-3 py-2 text-sm text-white placeholder-[#E8D8B8]/40 focus:border-[#C59A4A] focus:outline-none';
    const labelCls = 'block text-xs font-semibold uppercase tracking-wider text-[#E8D8B8]/80 mb-1';

    this.container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <!-- Formulaire Retrait Mobile Money -->
        <section class="lg:col-span-6 space-y-4 bg-[#1F1A16] border border-[#C59A4A]/30 rounded-2xl p-5 shadow-xl">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[#C59A4A]/20 pb-3">
            <div>
              <h2 class="text-base font-extrabold text-[#C59A4A]">📲 Facturier · Retrait Mobile Money</h2>
              <p class="text-xs text-[#E8D8B8]/70">Reçu de caisse pour retrait MTN, Orange, Wave, Moov, Airtel</p>
            </div>
            <div class="flex items-center gap-2">
              <span id="wd-header-num" class="px-2.5 py-1 rounded bg-[#120E0C] border border-[#C59A4A]/40 text-xs font-mono font-bold text-[#C59A4A]">
                ${escapeHtml(this.receiptNumber)}
              </span>
              <button type="button" id="wd-btn-new" class="px-3 py-1 rounded-lg bg-[#C59A4A] text-[#171310] text-xs font-extrabold hover:bg-[#d8ad5d] cursor-pointer">
                + Nouveau
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="wd-status" class="${labelCls}">État du retrait</label>
              <select id="wd-status" class="${inputCls}">
                ${STATUS_LIST.map((st) => {
                  const meta = STATUS_META[st];
                  return `<option value="${st}" ${this.data.status === st ? 'selected' : ''}>${meta.shortLabel} — ${meta.badgeLabel}</option>`;
                }).join('')}
              </select>
            </div>
            <div>
              <label for="wd-operator" class="${labelCls}">Agent / Opérateur</label>
              <input id="wd-operator" type="text" value="${escapeHtml(this.data.operatorName)}" class="${inputCls}" />
            </div>
          </div>

          <div>
            <label for="wd-service" class="${labelCls}">Service exécutant</label>
            <input id="wd-service" type="text" value="${escapeHtml(this.data.executingService)}" class="${inputCls}" />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#C59A4A]/20 pt-3">
            <div>
              <label for="wd-mm-operator" class="${labelCls}">Opérateur Mobile Money *</label>
              <div class="flex items-center gap-2">
                <img id="wd-op-logo" src="${this.assets.operatorLogos[this.data.mmOperator] ?? this.assets.logoDataUrl}" alt="${escapeHtml(this.data.mmOperator)}" class="w-9 h-9 rounded-lg object-contain bg-white border border-[#C59A4A]/50 p-1 shrink-0" />
                <select id="wd-mm-operator" class="${inputCls}">
                  ${MM_OPERATORS.map((op) => `<option value="${op}" ${this.data.mmOperator === op ? 'selected' : ''}>${op}</option>`).join('')}
                </select>
              </div>
            </div>
            <div>
              <label for="wd-country" class="${labelCls}">Pays *</label>
              <select id="wd-country" class="${inputCls}">
                ${COUNTRY_OPTIONS.map((c) => `<option value="${c.name}" ${this.data.country === c.name ? 'selected' : ''}>${c.flag} ${c.name}</option>`).join('')}
              </select>
              <div id="wd-custom-country-box" class="${this.data.country === 'Autre' ? '' : 'hidden'} mt-2">
                <input id="wd-custom-country" type="text" value="${escapeHtml(this.data.customCountry)}" placeholder="Saisir le pays..." class="${inputCls}" />
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#C59A4A]/20 pt-3">
            <div>
              <label for="wd-client-name" class="${labelCls}">Nom complet du client *</label>
              <input id="wd-client-name" type="text" value="${escapeHtml(this.data.clientName)}" placeholder="Ex: Jean Mballa" class="${inputCls}" />
            </div>
            <div>
              <label for="wd-mm-phone" class="${labelCls}">N° Mobile Money débité *</label>
              <input id="wd-mm-phone" type="tel" value="${escapeHtml(this.data.mmPhone)}" placeholder="+237690000000" class="${inputCls}" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="wd-wa-phone" class="${labelCls}">WhatsApp client (si différent)</label>
              <input id="wd-wa-phone" type="tel" value="${escapeHtml(this.data.whatsappPhone)}" placeholder="+2376..." class="${inputCls}" />
            </div>
            <div>
              <label for="wd-tx-ref" class="${labelCls}">Référence / ID Transaction</label>
              <input id="wd-tx-ref" type="text" value="${escapeHtml(this.data.transactionRef)}" placeholder="Ex: MP261218.0012.A99" class="${inputCls} font-mono" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#C59A4A]/20 pt-3">
            <div>
              <label for="wd-amount-fcfa" class="${labelCls}">Montant retiré (FCFA) *</label>
              <input id="wd-amount-fcfa" type="number" min="100" step="100" value="${this.data.amountWithdrawnFcfa}" class="${inputCls} font-bold text-base" />
            </div>
            <div>
              <label for="wd-rate" class="${labelCls}">Taux retrait (X FCFA = 1 €)</label>
              <input id="wd-rate" type="number" min="1" step="1" value="${this.data.exchangeRate}" class="${inputCls}" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="wd-payout-currency" class="${labelCls}">Devise remise au client</label>
              <select id="wd-payout-currency" class="${inputCls}">
                <option value="EUR" ${this.data.payoutCurrency === 'EUR' ? 'selected' : ''}>EUR (€) — Taux accueil 660 FCFA</option>
                <option value="FCFA" ${this.data.payoutCurrency === 'FCFA' ? 'selected' : ''}>FCFA (Cash / Local)</option>
              </select>
            </div>
            <div class="flex items-end pb-1.5">
              <label class="inline-flex items-center gap-2 cursor-pointer select-none">
                <input id="wd-comm-manual" type="checkbox" ${this.data.commissionManual ? 'checked' : ''} class="rounded border-[#C59A4A]/50 bg-[#120E0C] text-[#C59A4A]" />
                <span class="text-xs font-semibold text-[#E8D8B8]">Commission personnalisée</span>
              </label>
            </div>
          </div>

          <div id="wd-comm-manual-box" class="${this.data.commissionManual ? '' : 'hidden'} grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#120E0C] p-3 rounded-xl border border-amber-500/35">
            <div>
              <label for="wd-comm-eur" class="${labelCls}">Commission (€)</label>
              <input id="wd-comm-eur" type="number" min="0" step="0.5" value="${this.data.manualCommissionEur}" class="${inputCls}" />
            </div>
            <div>
              <label for="wd-comm-reason" class="${labelCls}">Motif</label>
              <input id="wd-comm-reason" type="text" value="${escapeHtml(this.data.commissionReason)}" placeholder="Ex: Tarif préférentiel" class="${inputCls}" />
            </div>
          </div>

          <div>
            <label for="wd-note" class="${labelCls}">Note / Particularité (optionnel)</label>
            <input id="wd-note" type="text" value="${escapeHtml(this.data.note)}" placeholder="Ex: Espèces remises en main propre à Douala" class="${inputCls}" />
          </div>
        </section>

        <!-- Colonne Droite : Récapitulatif + Sauvegarde + Export + Aperçu -->
        <section class="lg:col-span-6 space-y-4">
          <div id="wd-summary-slot"></div>

          <div class="bg-[#1F1A16] border border-[#C59A4A]/30 rounded-2xl p-4 space-y-2.5">
            <button type="button" id="wd-btn-save" class="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#C59A4A] to-[#e0b869] hover:brightness-110 text-[#171310] font-extrabold text-sm shadow-lg cursor-pointer">
              💾 Sauvegarder le retrait (Supabase)
            </button>

            <div class="grid grid-cols-2 gap-2.5">
              <button type="button" id="wd-btn-save-json" class="py-2.5 px-3 rounded-xl border border-[#C59A4A]/50 hover:bg-[#C59A4A]/15 text-[#E8D8B8] font-bold text-xs sm:text-sm cursor-pointer">
                📥 Sauvegarder en JSON
              </button>
              <label class="py-2.5 px-3 rounded-xl border border-white/20 hover:bg-white/10 text-[#E8D8B8] font-bold text-xs sm:text-sm cursor-pointer text-center">
                📂 Ouvrir un JSON
                <input type="file" id="wd-input-load-json" accept="application/json" class="hidden" />
              </label>
            </div>

            <button type="button" id="wd-export-wa" class="w-full py-3 px-4 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-[#0b2916] font-extrabold text-sm cursor-pointer">
              📲 Partager sur WhatsApp
            </button>

            <div class="grid grid-cols-3 gap-2">
              <button type="button" id="wd-export-png" class="py-2.5 px-3 rounded-xl bg-[#C59A4A] hover:bg-[#d8ad5d] text-[#171310] font-bold text-xs sm:text-sm cursor-pointer">
                🖼️ PNG (HD)
              </button>
              <button type="button" id="wd-export-jpg" class="py-2.5 px-3 rounded-xl bg-[#C59A4A]/85 hover:bg-[#d8ad5d] text-[#171310] font-bold text-xs sm:text-sm cursor-pointer">
                🖼️ JPG
              </button>
              <button type="button" id="wd-export-webp" class="py-2.5 px-3 rounded-xl bg-[#C59A4A]/70 hover:bg-[#d8ad5d] text-[#171310] font-bold text-xs sm:text-sm cursor-pointer">
                🖼️ WebP
              </button>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <button type="button" id="wd-export-pdf" class="py-2.5 px-3 rounded-xl border border-[#C59A4A]/60 hover:bg-[#C59A4A]/15 text-[#E8D8B8] font-bold text-sm cursor-pointer">
                📄 Télécharger PDF
              </button>
              <button type="button" id="wd-copy-img" class="py-2.5 px-3 rounded-xl border border-white/15 hover:bg-white/10 text-[#E8D8B8] font-semibold text-sm cursor-pointer">
                📋 Copier l’image
              </button>
            </div>
          </div>

          <!-- Aperçu responsive -->
          <div class="flex flex-col items-center w-full">
            <div class="text-xs font-semibold uppercase tracking-widest text-[#E8D8B8]/70 mb-2">
              Aperçu reçu Retrait Mobile Money
            </div>
            <div id="wd-responsive-viewport" class="w-full flex justify-center overflow-hidden pb-4">
              <div id="wd-scale-wrapper" style="transform-origin: top center;">
                <div id="wd-preview-slot"></div>
              </div>
            </div>
          </div>
        </section>
      </div>
    `;

    this.bindEvents();
    this.updatePreview();
    window.addEventListener('resize', () => this.applyScale());
    const vp = this.container.querySelector<HTMLElement>('#wd-responsive-viewport');
    if (vp && typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => this.applyScale()).observe(vp);
    }
  }

  private getControlCode(): string {
    return generateLocalControlCode(
      this.receiptNumber,
      this.data.amountWithdrawnFcfa,
      getDateKey(this.issuedAt)
    );
  }

  private bindEvents(): void {
    const bind = (id: string, cb: (val: string) => void) => {
      const el = this.container.querySelector<HTMLInputElement | HTMLSelectElement>(id);
      if (!el) return;
      const evt = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evt, () => {
        cb(el.value);
        saveWithdrawalDraft(this.data);
        this.updatePreview();
      });
    };

    bind('#wd-status', (v) => (this.data.status = v as ReceiptStatus));
    bind('#wd-operator', (v) => (this.data.operatorName = v));
    bind('#wd-service', (v) => (this.data.executingService = v));
    bind('#wd-mm-operator', (v) => {
      this.data.mmOperator = v as MobileMoneyOperator;
      const img = this.container.querySelector<HTMLImageElement>('#wd-op-logo');
      if (img) img.src = this.assets.operatorLogos[this.data.mmOperator] ?? this.assets.logoDataUrl;
    });
    bind('#wd-country', (v) => {
      this.data.country = v;
      this.container
        .querySelector('#wd-custom-country-box')
        ?.classList.toggle('hidden', v !== 'Autre');
    });
    bind('#wd-custom-country', (v) => (this.data.customCountry = v));
    bind('#wd-client-name', (v) => (this.data.clientName = v));
    bind('#wd-mm-phone', (v) => (this.data.mmPhone = v));
    bind('#wd-wa-phone', (v) => (this.data.whatsappPhone = v));
    bind('#wd-tx-ref', (v) => (this.data.transactionRef = v));
    bind('#wd-amount-fcfa', (v) => (this.data.amountWithdrawnFcfa = Number.parseFloat(v) || 0));
    bind('#wd-rate', (v) => (this.data.exchangeRate = Number.parseFloat(v) || 660));
    bind('#wd-payout-currency', (v) => (this.data.payoutCurrency = v as WithdrawalPayoutCurrency));
    bind('#wd-comm-eur', (v) => (this.data.manualCommissionEur = Number.parseFloat(v) || 0));
    bind('#wd-comm-reason', (v) => (this.data.commissionReason = v));

    const manualCb = this.container.querySelector<HTMLInputElement>('#wd-comm-manual');
    manualCb?.addEventListener('change', () => {
      this.data.commissionManual = manualCb.checked;
      this.container
        .querySelector('#wd-comm-manual-box')
        ?.classList.toggle('hidden', !this.data.commissionManual);
      saveWithdrawalDraft(this.data);
      this.updatePreview();
    });

    bind('#wd-note', (v) => (this.data.note = v));

    this.container.querySelector('#wd-btn-new')?.addEventListener('click', () => {
      const keepOp = this.data.operatorName;
      const keepSvc = this.data.executingService;
      this.issuedAt = new Date();
      const nextSeq = advanceWithdrawalCounter(this.issuedAt);
      this.receiptNumber = getWithdrawalNumber(this.issuedAt, nextSeq);
      this.data = createDefaultWithdrawalData();
      this.data.operatorName = keepOp;
      this.data.executingService = keepSvc;
      saveWithdrawalDraft(this.data);
      this.render();
      this.onToast(`Nouveau reçu retrait prêt : ${this.receiptNumber}`, 'info');
    });

    const getNode = () => this.container.querySelector<HTMLElement>('#withdrawal-export-node');
    const getSeg = () => sanitizeFilenameSegment(this.data.clientName || 'Retrait_MM');

    const saveToSupabase = async (notify: boolean): Promise<void> => {
      const node = getNode();
      if (!node) return;
      try {
        const settings = loadDispatchSettings();
        let duplicateNote: string | null = null;

        if (notify) {
          const dup = await findRecentDuplicate(
            {
              currentReceiptNumber: this.receiptNumber,
              recipientName: this.data.clientName.trim(),
              recipientPhoneOrId: this.data.mmPhone.trim(),
              senderPhone: (this.data.whatsappPhone || this.data.mmPhone).trim(),
            },
            settings
          );
          if (dup) {
            const reason = await promptDuplicateJustification(dup);
            if (!reason) {
              this.onToast('Enregistrement annulé (doublon non confirmé).', 'info');
              return;
            }
            duplicateNote = reason;
          }
        }

        const totals = computeWithdrawalTotals(this.data);
        const { pngDataUrl, pdfDataUrl } = await captureReceiptDataUrls(node);
        const amountEur = Math.max(0.01, Number(totals.grossEur.toFixed(2)));
        const form = {
          ...createDefaultFormData(),
          channel: 'mobile_money' as const,
          status: this.data.status,
          executingService: this.data.executingService.trim() || 'Chreol Empire · Retrait Mobile Money',
          operatorName: this.data.operatorName.trim() || 'CHREOL-OP1',
          senderName: this.data.clientName.trim(),
          senderPhone: (this.data.whatsappPhone || this.data.mmPhone || '+237000000000').trim(),
          transactionNumber: this.data.transactionRef.trim(),
          mmCountry: this.data.country,
          mmCustomCountry: this.data.customCountry,
          mmOperator: this.data.mmOperator,
          mmRecipientName: this.data.clientName.trim() || 'Client Retrait MM',
          mmRecipientPhone: this.data.mmPhone.trim() || '+237000000000',
          amountEur: Math.max(0.01, Number(totals.grossEur.toFixed(2))),
          exchangeRate: totals.rate,
          operatorNote: `Retrait MM : ${totals.grossFcfa.toLocaleString('fr-FR')} FCFA · Commission : ${totals.commissionEur.toFixed(2)} € (${totals.tranches} tr.) · Net remis : ${
            this.data.payoutCurrency === 'EUR'
              ? `${totals.netEur} €`
              : `${totals.netFcfa.toLocaleString('fr-FR')} FCFA`
          }`,
        };

        const breakdown = calculateCommission({
          amountEur: Math.max(0.01, Number(totals.grossEur.toFixed(2))),
          channel: 'mobile_money',
          commissionManual: this.data.commissionManual,
          manualCommissionEur: totals.commissionEur,
          commissionReason: this.data.commissionReason || 'Retrait Mobile Money (3 € / 100 €)',
          exchangeRate: totals.rate,
        });
        breakdown.netAmountEur = totals.netEur;
        // Pour un retrait payé en EUR, on stocke netAmountFcfa = null afin que l'historique affiche le montant payé en €
        breakdown.netAmountFcfa = this.data.payoutCurrency === 'EUR' ? null : totals.netFcfa;

        await saveReceiptToSupabase(
          {
            receiptNumber: this.receiptNumber,
            issuedAt: this.issuedAt,
            controlCode: this.getControlCode(),
            serviceType: 'MM_RETRAIT',
            duplicateNote,
            form,
            breakdown,
            recipientDisplayName: this.data.clientName.trim() || 'Client Retrait MM',
            pngDataUrl,
            pdfDataUrl,
          },
          settings
        );

        if (notify) {
          this.onToast(`Retrait ${this.receiptNumber} sauvegardé dans Supabase !`);
        }
      } catch (err) {
        if (notify) {
          this.onToast(err instanceof Error ? err.message : 'Erreur sauvegarde retrait', 'error');
        }
      }
    };

    this.container.querySelector('#wd-btn-save')?.addEventListener('click', () => {
      if (!this.data.clientName.trim() || !this.data.mmPhone.trim() || this.data.amountWithdrawnFcfa <= 0) {
        this.onToast('Renseignez le nom, le numéro Mobile Money et le montant retiré.', 'error');
        return;
      }
      void saveToSupabase(true);
    });

    this.container.querySelector('#wd-btn-save-json')?.addEventListener('click', () => {
      const payload = {
        kind: 'chreol_withdrawal_mm_v1',
        receiptNumber: this.receiptNumber,
        issuedAtIso: this.issuedAt.toISOString(),
        data: this.data,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.receiptNumber}_${getSeg()}.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      this.onToast(`Retrait sauvegardé en JSON : ${this.receiptNumber}_${getSeg()}.json`);
    });

    this.container.querySelector<HTMLInputElement>('#wd-input-load-json')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as {
          receiptNumber?: string;
          issuedAtIso?: string;
          data?: Partial<WithdrawalFormData>;
        };
        if (!parsed.data) throw new Error('Format JSON retrait invalide.');
        this.data = { ...createDefaultWithdrawalData(), ...parsed.data };
        if (parsed.receiptNumber) this.receiptNumber = parsed.receiptNumber;
        if (parsed.issuedAtIso) this.issuedAt = new Date(parsed.issuedAtIso);
        saveWithdrawalDraft(this.data);
        this.render();
        this.onToast(`Retrait ${this.receiptNumber} chargé — prêt pour export !`);
      } catch (err) {
        this.onToast(err instanceof Error ? err.message : 'Fichier JSON invalide.', 'error');
      }
    });

    const handleImageExport = async (fmt: 'png' | 'jpeg' | 'webp') => {
      const node = getNode();
      if (!node) return;
      try {
        const { ext } = await exportReceiptAsImage(node, this.receiptNumber, getSeg(), fmt);
        await saveToSupabase(false);
        this.onToast(`Retrait ${ext.toUpperCase()} téléchargé & sauvegardé !`);
      } catch (err) {
        this.onToast(err instanceof Error ? err.message : 'Erreur export image', 'error');
      }
    };

    this.container.querySelector('#wd-export-png')?.addEventListener('click', () => void handleImageExport('png'));
    this.container.querySelector('#wd-export-jpg')?.addEventListener('click', () => void handleImageExport('jpeg'));
    this.container.querySelector('#wd-export-webp')?.addEventListener('click', () => void handleImageExport('webp'));

    this.container.querySelector('#wd-export-pdf')?.addEventListener('click', async () => {
      const node = getNode();
      if (!node) return;
      try {
        await exportReceiptAsPdf(node, this.receiptNumber, getSeg());
        await saveToSupabase(false);
        this.onToast('Reçu retrait PDF téléchargé & sauvegardé !');
      } catch (err) {
        this.onToast(err instanceof Error ? err.message : 'Erreur export PDF', 'error');
      }
    });

    this.container.querySelector('#wd-copy-img')?.addEventListener('click', async () => {
      const node = getNode();
      if (!node) return;
      try {
        await copyReceiptImageToClipboard(node);
        await saveToSupabase(false);
        this.onToast('Image copiée & sauvegardée !');
      } catch (err) {
        this.onToast(err instanceof Error ? err.message : 'Erreur copie image', 'error');
      }
    });

    this.container.querySelector('#wd-export-wa')?.addEventListener('click', async () => {
      const node = getNode();
      if (!node) return;
      try {
        await shareReceiptOnWhatsApp(node, {
          receiptNumber: this.receiptNumber,
          recipientFilenameSegment: getSeg(),
          senderPhone: this.data.whatsappPhone || this.data.mmPhone,
          controlCode: this.getControlCode(),
        });
        await saveToSupabase(false);
        this.onToast('Reçu retrait prêt pour WhatsApp & sauvegardé !');
      } catch (err) {
        this.onToast(err instanceof Error ? err.message : 'Erreur partage WhatsApp', 'error');
      }
    });
  }

  private applyScale(): void {
    const viewport = this.container.querySelector<HTMLElement>('#wd-responsive-viewport');
    const wrapper = this.container.querySelector<HTMLElement>('#wd-scale-wrapper');
    const node = this.container.querySelector<HTMLElement>('#withdrawal-export-node');
    if (!viewport || !wrapper || !node) return;

    const availableWidth = viewport.clientWidth;
    if (availableWidth <= 0) return;
    const nativeWidth = 440;
    const scale = availableWidth < nativeWidth ? availableWidth / nativeWidth : 1;

    wrapper.style.width = `${nativeWidth}px`;
    wrapper.style.transform = scale < 1 ? `scale(${scale.toFixed(4)})` : '';
    const nativeHeight = node.offsetHeight || 680;
    viewport.style.height = scale < 1 ? `${Math.ceil(nativeHeight * scale) + 16}px` : '';
  }

  private updatePreview(): void {
    const totals = computeWithdrawalTotals(this.data);
    const summarySlot = this.container.querySelector('#wd-summary-slot');
    if (summarySlot) {
      summarySlot.innerHTML = `
        <div class="rounded-xl border border-[#C59A4A]/40 bg-[#1F1A16] p-4 text-[#E8D8B8] shadow-lg">
          <div class="flex items-center justify-between border-b border-[#C59A4A]/30 pb-2 mb-2.5">
            <span class="text-xs font-bold tracking-widest uppercase text-[#C59A4A]">Récapitulatif Retrait</span>
            <span class="text-xs text-[#E8D8B8]/70">${escapeHtml(this.data.mmOperator)}</span>
          </div>
          <dl class="space-y-1.5 text-sm">
            <div class="flex justify-between">
              <dt class="text-[#E8D8B8]/75">Montant retiré (FCFA)</dt>
              <dd class="font-semibold text-white tabular-nums">${totals.grossFcfa.toLocaleString('fr-FR')} FCFA</dd>
            </div>
            <div class="flex justify-between">
              <dt class="text-[#E8D8B8]/75">Équivalent brut (${totals.rate} FCFA = 1 €)</dt>
              <dd class="font-semibold text-white tabular-nums">${totals.grossEur.toFixed(2)} €</dd>
            </div>
            <div class="flex justify-between">
              <dt class="text-[#E8D8B8]/75">Commission (3 € / tranche de 100 €)</dt>
              <dd class="font-semibold text-amber-300 tabular-nums">${totals.tranches} × 3 € = ${totals.commissionEur.toFixed(2)} €</dd>
            </div>
            <div class="border-t border-dashed border-[#C59A4A]/35 pt-2 flex justify-between items-baseline">
              <dt class="font-semibold text-[#E8D8B8]">Net remis (arrondi inf.)</dt>
              <dd class="text-lg font-extrabold text-emerald-400 tabular-nums">
                ${
                  this.data.payoutCurrency === 'EUR'
                    ? `${totals.netEur.toLocaleString('fr-FR')} €`
                    : `${totals.netFcfa.toLocaleString('fr-FR')} FCFA`
                }
              </dd>
            </div>
          </dl>
        </div>
      `;
    }

    const slot = this.container.querySelector('#wd-preview-slot');
    if (slot) {
      slot.innerHTML = renderWithdrawalPreview(
        this.data,
        this.receiptNumber,
        this.getControlCode(),
        this.issuedAt,
        this.assets
      );
      this.applyScale();
    }
  }
}
