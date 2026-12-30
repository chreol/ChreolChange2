import type {
  AccountingAdjustmentType,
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
  nextWithdrawalNumberFromSaved,
} from '@/services/receiptStorage';
import { calculateCommission } from '@/services/receiptCommission';
import { getCommission } from '@/services/calculator';
import { getSendRate, getWithdrawalRate } from '@/services/dailyRates';
import { applyNetworkToSelects, enhancePhoneInputs, setPhoneDial } from '@/components/PhoneField';
import { sanitizeFilenameSegment } from '@/services/receiptValidation';
import { loadDispatchSettings } from '@/services/supabaseClient';
import { deleteReceiptFromSupabase, saveReceiptToSupabase } from '@/services/receiptSupabase';
import { cashBoxCurrency, cashBoxForWithdrawal } from '@/services/cashCount';
import { promptCashSource } from '@/services/cashSourcePrompt';
import { linkPublicOrderToReceipt } from '@/services/orderInvoice';
import type { ClientOrder } from '@/services/clientOrders';
import {
  findRecentDuplicate,
  promptDuplicateJustification,
} from '@/services/receiptDuplicateCheck';
import { STATUS_META, renderReceiptStatusBadge } from '@/components/receipt/StatusBadge';
import { renderInvoiceHeader } from '@/components/receipt/invoiceHeader';

export type WithdrawalPayoutCurrency = 'FCFA' | 'EUR';
export type WithdrawalSource = 'mobile_money' | 'paypal';
export type PaypalPayoutMethod = 'ESPECE' | 'IRIS' | 'VIREMENT' | 'MOBILE_MONEY';

export interface WithdrawalFormData {
  withdrawalSource: WithdrawalSource;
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
  mmInputCurrency?: 'FCFA' | 'EUR';
  amountInputEur?: number;
  feesIncludedMode?: boolean;
  amountPaypalEur: number;
  paypalSenderId: string;
  paypalPayoutMethod: PaypalPayoutMethod;
  paypalPayoutTarget: string;
  paypalPayoutBank: string;
  paypalSendRate: number;
  commissionManual: boolean;
  manualCommissionEur: number;
  commissionReason: string;
  payoutCurrency: WithdrawalPayoutCurrency;
  exchangeRate: number;
  note: string;
  /** false : masquer signature opérateur et cachet. Absent / true : affichage actuel. */
  showSignaturesAndStamp?: boolean;
  actualCostEur?: number;
  adjustmentType?: AccountingAdjustmentType;
  adjustmentAmountEur?: number;
  adjustmentReason?: string;
}

const WITHDRAWAL_DRAFT_KEY = 'chreol_mm_withdrawal_draft_v1';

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

export function createDefaultWithdrawalData(): WithdrawalFormData {
  return {
    withdrawalSource: 'mobile_money',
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
    mmInputCurrency: 'FCFA',
    amountInputEur: 100,
    feesIncludedMode: false,
    amountPaypalEur: 100,
    paypalSenderId: '',
    paypalPayoutMethod: 'ESPECE',
    paypalPayoutTarget: '',
    paypalPayoutBank: '',
    paypalSendRate: getSendRate(),
    commissionManual: false,
    manualCommissionEur: 3,
    commissionReason: '',
    payoutCurrency: 'EUR',
    exchangeRate: getWithdrawalRate(),
    note: '',
    showSignaturesAndStamp: true,
    adjustmentType: 'NONE',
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
interface ComputedWithdrawalTotals {
  source: WithdrawalSource;
  grossFcfa: number;
  grossEur: number;
  tranches: number;
  commissionEur: number;
  commissionFcfa: number;
  basePayableEur: number;
  payoutSendTranches: number;
  payoutSendCommEur: number;
  totalCommissionEur: number;
  netEur: number;
  netFcfa: number;
  rate: number;
}

const PAYPAL_PAYOUT_LABELS: Record<PaypalPayoutMethod, string> = {
  ESPECE: 'Espèces (Cash)',
  IRIS: 'Iris (Paiement instantané)',
  VIREMENT: 'Virement Bancaire',
  MOBILE_MONEY: 'Mobile Money (CFA)',
};

function computeWithdrawalTotals(data: WithdrawalFormData): ComputedWithdrawalTotals {
  if (data.withdrawalSource === 'paypal') {
    const grossEur =
      Number.isFinite(data.amountPaypalEur) && data.amountPaypalEur > 0 ? data.amountPaypalEur : 0;
    const step = data.feesIncludedMode ? 106 : 100;
    const tranches = grossEur > 0 ? Math.ceil(grossEur / step) : 0;
    const standardPaypalComm = tranches * 6;
    const commissionEur = data.commissionManual
      ? Math.max(0, Number.isFinite(data.manualCommissionEur) ? data.manualCommissionEur : 0)
      : standardPaypalComm;

    // Montant à payer après commission retrait PayPal (6 €/100 €)
    const basePayableEur = Math.max(0, Number((grossEur - commissionEur).toFixed(2)));
    const sendRate =
      Number.isFinite(data.paypalSendRate) && data.paypalSendRate > 0 ? data.paypalSendRate : getSendRate();

    let payoutSendTranches = 0;
    let payoutSendCommEur = 0;
    let netEur = basePayableEur;
    let netFcfa = Math.round(basePayableEur * sendRate);

    if (data.paypalPayoutMethod === 'VIREMENT') {
      const sendCalc = calculateCommission({
        amountEur: basePayableEur,
        channel: 'virement',
        commissionManual: false,
        manualCommissionEur: 0,
        commissionReason: '',
        exchangeRate: sendRate,
      });
      payoutSendTranches = sendCalc.tranches;
      payoutSendCommEur = sendCalc.appliedCommission;
      netEur = sendCalc.netAmountEur;
      netFcfa = Math.round(netEur * sendRate);
    } else if (data.paypalPayoutMethod === 'MOBILE_MONEY') {
      const sendCalc = calculateCommission({
        amountEur: basePayableEur,
        channel: 'mobile_money',
        commissionManual: false,
        manualCommissionEur: 0,
        commissionReason: '',
        exchangeRate: sendRate,
      });
      payoutSendTranches = sendCalc.tranches;
      payoutSendCommEur = sendCalc.appliedCommission;
      netEur = sendCalc.netAmountEur;
      netFcfa = sendCalc.netAmountFcfa ?? Math.round(netEur * sendRate);
    }

    const totalCommissionEur = Number((commissionEur + payoutSendCommEur).toFixed(2));
    return {
      source: 'paypal',
      grossFcfa: Math.round(grossEur * sendRate),
      grossEur,
      tranches,
      commissionEur,
      commissionFcfa: Math.round(totalCommissionEur * sendRate),
      basePayableEur,
      payoutSendTranches,
      payoutSendCommEur,
      totalCommissionEur,
      netEur,
      netFcfa,
      rate: sendRate,
    };
  }

  const rate =
    Number.isFinite(data.exchangeRate) && data.exchangeRate > 0 ? data.exchangeRate : getWithdrawalRate();
  const grossFcfa =
    data.mmInputCurrency === 'EUR'
      ? Math.round((Number.isFinite(data.amountInputEur) && (data.amountInputEur ?? 0) > 0 ? data.amountInputEur! : 0) * rate)
      : Number.isFinite(data.amountWithdrawnFcfa) && data.amountWithdrawnFcfa > 0
        ? Math.round(data.amountWithdrawnFcfa)
        : 0;
  const grossEur = data.mmInputCurrency === 'EUR'
    ? (Number.isFinite(data.amountInputEur) && (data.amountInputEur ?? 0) > 0 ? data.amountInputEur! : 0)
    : grossFcfa / rate;
  const step = data.feesIncludedMode ? 103 : 100;
  const tranches = grossEur > 0 ? Math.ceil(grossEur / step) : 0;
  const standardCommissionEur = data.feesIncludedMode ? tranches * 3 : getCommission(grossEur);
  const commissionEur = data.commissionManual
    ? Math.max(0, Number.isFinite(data.manualCommissionEur) ? data.manualCommissionEur : 0)
    : standardCommissionEur;
  const commissionFcfa = Math.round(commissionEur * rate);
  const netEur = Math.max(0, Math.floor(grossEur - commissionEur));
  const netFcfa = Math.max(0, grossFcfa - commissionFcfa);

  return {
    source: 'mobile_money',
    grossFcfa,
    grossEur,
    tranches,
    commissionEur,
    commissionFcfa,
    basePayableEur: netEur,
    payoutSendTranches: 0,
    payoutSendCommEur: 0,
    totalCommissionEur: commissionEur,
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
    bars.push(`<rect x="${x}" y="0" width="${w}" height="20" fill="#171310" />`);
    x += w + gap;
  }
  const totalWidth = Math.max(80, x);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="104" height="20" viewBox="0 0 ${totalWidth} 20" preserveAspectRatio="none" style="display:block;flex-shrink:0;">${bars.join('')}</svg>`;
}

function renderRow(label: string, value: string, bold = false): string {
  return `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:2px;font-size:11.5px;line-height:1.22;">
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

  const isPaypal = data.withdrawalSource === 'paypal';
  const netPrimary = isPaypal
    ? data.paypalPayoutMethod === 'MOBILE_MONEY'
      ? `${totals.netFcfa.toLocaleString('fr-FR')} FCFA`
      : `${totals.netEur.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
    : data.payoutCurrency === 'EUR'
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
        padding: 10px 18px 8px 18px;
        font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        box-sizing: border-box;
        overflow: hidden;
      "
    >
      ${renderInvoiceHeader({
        logoSrc: assets.logoDataUrl,
        documentTitle: 'Reçu de caisse',
        reference: receiptNumber,
        brandName: 'CHREOL EMPIRE TRANSFERT',
        bleedTop: 10,
        bleedX: 18,
        bleedBottom: 3,
        certifiedStrip: {
          left: isPaypal ? 'CHREOL EMPIRE · RETRAIT PAYPAL' : 'CHREOL EMPIRE · RETRAIT MOBILE MONEY',
          right: 'REÇU DE CAISSE',
        },
      })}

      <div style="margin-bottom:2px;">
        ${renderReceiptStatusBadge(data.status)}
      </div>
      <div style="font-size:10px;font-style:italic;color:#6B5E4F;margin-bottom:0;line-height:1.25;">
        ${isPaypal ? 'Justificatif de retrait PayPal' : 'Justificatif de retrait Mobile Money'}
      </div>

      <!-- Numéro & Date -->
      <div style="margin-top:4px;padding-top:4px;border-top:1.5px dashed #C59A4A;display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div>
          <div style="font-size:9.5px;text-transform:uppercase;letter-spacing:0.08em;color:#6B5E4F;font-weight:700;">
            Reçu Retrait N°
          </div>
          <div style="font-size:13px;font-weight:800;color:#171310;letter-spacing:0.03em;line-height:1.2;">
            ${escapeHtml(receiptNumber)}
          </div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:9.5px;text-transform:uppercase;letter-spacing:0.08em;color:#6B5E4F;font-weight:700;">
            Date d'opération
          </div>
          <div style="font-size:10.5px;font-weight:600;color:#171310;line-height:1.2;">
            ${escapeHtml(`${formattedDate} à ${formattedTime} (WAT)`)}
          </div>
        </div>
      </div>

      <!-- Bloc Opération Retrait -->
      <div style="margin-top:4px;padding:5px 8px;background-color:#F3EBDC;border:1px solid #D9C398;border-radius:7px;">
        <div style="font-size:9.5px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#92400E;margin-bottom:2px;">
          Détails du retrait
        </div>
        ${renderRow('Service exécutant', escapeHtml(data.executingService.trim() || (isPaypal ? 'Chreol Empire · Retrait PayPal' : 'Chreol Empire · Retrait Mobile Money')), true)}
        ${
          isPaypal
            ? `
          ${renderRow('Source', 'PayPal (reçu)', true)}
          ${renderRow('Mode de remise', escapeHtml(PAYPAL_PAYOUT_LABELS[data.paypalPayoutMethod]), true)}
          ${
            data.paypalPayoutMethod === 'MOBILE_MONEY'
              ? `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:2px;font-size:11.5px;line-height:1.22;">
              <span style="color:#6B5E4F;flex-shrink:0;">Opérateur Mobile</span>
              <span style="display:inline-flex;align-items:center;gap:5px;color:#171310;font-weight:700;">
                <img src="${opLogo}" alt="${escapeHtml(data.mmOperator)}" style="width:16px;height:16px;object-fit:contain;border-radius:3px;border:1px solid #D9C398;background-color:#FFFFFF;padding:1px;flex-shrink:0;" />
                <span>${escapeHtml(data.mmOperator)}</span>
              </span>
            </div>
            ${renderRow('Pays', escapeHtml(countryLabel))}
          `
              : ''
          }
        `
            : `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:2px;font-size:11.5px;line-height:1.22;">
            <span style="color:#6B5E4F;flex-shrink:0;">Opérateur Mobile</span>
            <span style="display:inline-flex;align-items:center;gap:5px;color:#171310;font-weight:700;">
              <img src="${opLogo}" alt="${escapeHtml(data.mmOperator)}" style="width:16px;height:16px;object-fit:contain;border-radius:3px;border:1px solid #D9C398;background-color:#FFFFFF;padding:1px;flex-shrink:0;" />
              <span>${escapeHtml(data.mmOperator)}</span>
            </span>
          </div>
          ${renderRow('Pays', escapeHtml(countryLabel))}
        `
        }
        ${data.transactionRef.trim() ? renderRow('Réf. Transaction', escapeHtml(data.transactionRef.trim()), true) : ''}
        ${renderRow('Agent / Opérateur', escapeHtml(data.operatorName.trim() || '—'))}
      </div>

      <!-- Bloc Client & Montants -->
      <div style="margin-top:4px;padding:5px 8px;background-color:#FFFFFF;border:1px solid #D9C398;border-radius:7px;">
        <div style="font-size:9.5px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#92400E;margin-bottom:2px;">
          Titulaire &amp; Montant du retrait
        </div>
        ${renderRow('Client / Titulaire', escapeHtml(data.clientName.trim() || '—'), true)}
        ${
          isPaypal
            ? `
          ${renderRow('Compte PayPal client', escapeHtml(data.paypalSenderId.trim() || '—'), true)}
          ${
            data.paypalPayoutMethod === 'MOBILE_MONEY'
              ? renderRow('N° Mobile Money', escapeHtml(data.mmPhone.trim() || '—'), true)
              : data.paypalPayoutTarget.trim()
                ? renderRow(
                    data.paypalPayoutMethod === 'VIREMENT' ? 'IBAN / BIC' : 'Compte Iris',
                    escapeHtml(data.paypalPayoutTarget.trim()),
                    true
                  )
                : ''
          }
          ${data.paypalPayoutMethod === 'VIREMENT' && data.paypalPayoutBank.trim() ? renderRow('Banque', escapeHtml(data.paypalPayoutBank.trim())) : ''}
        `
            : renderRow('N° Mobile Money', escapeHtml(data.mmPhone.trim() || '—'), true)
        }
        ${data.whatsappPhone.trim() ? renderRow('WhatsApp client', escapeHtml(data.whatsappPhone.trim())) : ''}

        <div style="margin:3px 0;border-top:1px dashed #C59A4A;"></div>

        ${
          isPaypal
            ? `
          ${renderRow('Montant PayPal reçu', `${totals.grossEur.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`, true)}
          ${renderRow(
            'Commission Retrait PayPal (6 € / 100 €)',
            data.commissionManual
              ? `${totals.commissionEur.toFixed(2).replace('.', ',')} € (personnalisée)`
              : `${totals.tranches} × 6 € = ${totals.commissionEur.toFixed(2).replace('.', ',')} €`
          )}
          ${
            totals.payoutSendCommEur > 0
              ? `
            ${renderRow('Montant à payer (base)', `${totals.basePayableEur.toFixed(2).replace('.', ',')} €`)}
            ${renderRow(
              data.paypalPayoutMethod === 'VIREMENT'
                ? 'Frais envoi Virement (5 € / 100 €)'
                : 'Frais envoi Mobile Money (3 € / 100 €)',
              `${totals.payoutSendTranches} tr. = ${totals.payoutSendCommEur.toFixed(2).replace('.', ',')} €`
            )}
          `
              : ''
          }
        `
            : `
          ${renderRow('Montant déposé / retiré', `${totals.grossFcfa.toLocaleString('fr-FR')} FCFA`, true)}
          ${renderRow('Équivalent brut', `${totals.grossEur.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`)}
          ${renderRow(
            'Commission (3 € / 100 €)',
            data.commissionManual
              ? `${totals.commissionEur.toFixed(2).replace('.', ',')} € (personnalisée)`
              : `${totals.tranches} × 3 € = ${totals.commissionEur.toFixed(2).replace('.', ',')} €`
          )}
        `
        }
        ${
          data.commissionManual && data.commissionReason.trim()
            ? `<div style="font-size:10px;color:#92400E;background-color:#FEF3C7;padding:3px 6px;border-radius:4px;margin-bottom:3px;">
                 Motif surcharge : ${escapeHtml(data.commissionReason.trim())}
               </div>`
            : ''
        }

        <div style="margin-top:3px;padding-top:3px;border-top:1.5px solid #C59A4A;display:flex;justify-content:space-between;align-items:baseline;">
          <span style="font-size:11.5px;font-weight:800;text-transform:uppercase;color:#171310;">
            Montant Net Remis
          </span>
          <span style="font-size:18px;font-weight:900;color:#171310;letter-spacing:-0.01em;line-height:1.1;">
            ${escapeHtml(netPrimary)}
          </span>
        </div>
      </div>

      ${
        noteTrimmed
          ? `<div style="margin-top:4px;padding:4px 7px;background-color:#FFFBEB;border:1px solid #C59A4A;border-radius:6px;font-size:10.5px;color:#171310;">
               <strong style="color:#92400E;">Note :</strong> ${escapeHtml(noteTrimmed)}
             </div>`
          : ''
      }

      <!-- Code de contrôle + Code-barres SVG -->
      <div style="margin-top:4px;padding:4px 8px;background-color:#F3EBDC;border:1px dashed #C59A4A;border-radius:7px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div>
          <div style="font-size:9.5px;font-weight:800;letter-spacing:0.07em;text-transform:uppercase;color:#6B5E4F;">
            🔒 Code de contrôle
          </div>
          <div style="font-size:12px;font-weight:800;color:#171310;letter-spacing:0.06em;margin-top:1px;">
            ${escapeHtml(controlCode)}
          </div>
          <div style="font-size:9px;color:#6B5E4F;margin-top:1px;">
            send.chreolempire.com
          </div>
        </div>
        <div>
          ${renderBarcodeSvg(`${receiptNumber}${controlCode}`)}
        </div>
      </div>

      ${
        data.showSignaturesAndStamp !== false
          ? `<!-- Signature & Cachet -->
      <div style="margin-top:4px;padding-top:4px;border-top:1.5px dashed #C59A4A;display:flex;justify-content:space-between;align-items:flex-end;gap:10px;">
        <div style="text-align:left;">
          <div style="font-size:9px;text-transform:uppercase;letter-spacing:0.07em;color:#6B5E4F;margin-bottom:1px;">
            Signature opérateur
          </div>
          <img
            src="${assets.signatureDataUrl}"
            alt="Signature Chreol Empire"
            style="height:28px;width:auto;object-fit:contain;"
          />
        </div>

        <div style="text-align:right;">
          <img
            src="${assets.cachetDataUrl}"
            alt="Cachet officiel Chreol Empire"
            style="height:46px;width:46px;object-fit:contain;margin-left:auto;"
          />
        </div>
      </div>`
          : ''
      }

      <!-- Pied de page statut + mentions -->
      <div style="margin-top:4px;padding:3px 7px;border-radius:5px;background-color:${statusMeta.bgColor};border:1px solid ${statusMeta.borderColor};color:${statusMeta.textColor};font-size:10.5px;font-weight:700;text-align:center;line-height:1.25;">
        ${escapeHtml(statusMeta.footerMessage)}
      </div>

      <div style="margin-top:3px;font-size:9px;line-height:1.28;color:#6B5E4F;text-align:center;">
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
  private savedReceiptNumbers: string[];
  private onToast: (msg: string, variant?: 'success' | 'error' | 'info') => void;
  private onRefresh?: () => Promise<void>;

  constructor(
    container: HTMLElement,
    assets: ReceiptInlineAssets,
    onToast: (msg: string, variant?: 'success' | 'error' | 'info') => void,
    onRefresh?: () => Promise<void>,
    savedReceiptNumbers: string[] = []
  ) {
    this.container = container;
    this.assets = assets;
    this.onToast = onToast;
    this.onRefresh = onRefresh;
    this.savedReceiptNumbers = savedReceiptNumbers;
    this.data = loadWithdrawalDraft();
    this.issuedAt = new Date();
    this.receiptNumber = nextWithdrawalNumberFromSaved(savedReceiptNumbers, this.issuedAt);
  }

  public setAssets(assets: ReceiptInlineAssets): void {
    this.assets = assets;
    this.updatePreview();
  }

  public loadFromClientOrder(order: ClientOrder): void {
    const operator = MM_OPERATORS.includes(order.operator_name as MobileMoneyOperator)
      ? (order.operator_name as MobileMoneyOperator)
      : this.data.mmOperator;
    const currency = (order.currency_sent || '').toUpperCase();
    const amount = Number(order.amount_sent) || 0;
    const rate = this.data.exchangeRate > 0 ? this.data.exchangeRate : getWithdrawalRate();
    this.data = {
      ...createDefaultWithdrawalData(),
      operatorName: this.data.operatorName,
      executingService: this.data.executingService,
      withdrawalSource: 'mobile_money',
      clientName: order.client_name,
      whatsappPhone: order.client_phone,
      mmPhone: order.beneficiary_contact || order.client_phone,
      transactionRef: order.order_number,
      country: order.country || 'Cameroun',
      mmOperator: operator,
      note: order.notes ?? '',
      commissionManual: Number(order.commission_eur) > 0,
      manualCommissionEur: Number(order.commission_eur) || 0,
      commissionReason: Number(order.commission_eur) > 0 ? `Commande ${order.order_number}` : '',
      mmInputCurrency: currency === 'EUR' ? 'EUR' : 'FCFA',
      amountInputEur: currency === 'EUR' ? amount : Number((amount / rate).toFixed(2)),
      amountWithdrawnFcfa: currency === 'EUR' ? Math.round(amount * rate) : amount,
    };
    saveWithdrawalDraft(this.data);
    this.render();
  }

  public render(): void {
    const inputCls =
      'w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] placeholder-[#B5AD9F] focus:border-[#C4A46A] focus:outline-none';
    const labelCls = 'block text-xs font-semibold uppercase tracking-wider text-[#B5AD9F] mb-1';

    const isPaypal = this.data.withdrawalSource === 'paypal';
    const isPaypalMm = isPaypal && this.data.paypalPayoutMethod === 'MOBILE_MONEY';
    const isPaypalBank = isPaypal && this.data.paypalPayoutMethod === 'VIREMENT';
    const isPaypalIris = isPaypal && this.data.paypalPayoutMethod === 'IRIS';

    this.container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <!-- Formulaire Retrait Mobile Money & PayPal -->
        <section class="lg:col-span-6 space-y-4 bg-[#1A1713] border border-[#C4A46A]/30 rounded-2xl p-5 shadow-xl">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[#C4A46A]/20 pb-3">
            <div>
              <h2 class="text-base font-extrabold text-[#C4A46A]">
                ${isPaypal ? '💳 Facturier · Retrait PayPal' : '📲 Facturier · Retrait Mobile Money'}
              </h2>
              <p class="text-xs text-[#B5AD9F]">
                ${isPaypal ? 'Réception PayPal & remise en Espèces, Iris, Virement ou Mobile Money' : 'Reçu de caisse pour retrait MTN, Orange, Wave, Moov, Airtel'}
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <span id="wd-header-num" class="px-2.5 py-1 rounded bg-[#100E0B] border border-[#C4A46A]/40 text-xs font-mono font-bold text-[#C4A46A]">
                ${escapeHtml(this.receiptNumber)}
              </span>
              <button type="button" id="wd-btn-refresh" class="px-2.5 py-1 rounded-lg border border-[#C4A46A]/50 text-[#F3EEE4] text-xs font-bold hover:bg-[#C4A46A]/15 cursor-pointer" title="Actualiser les données et compteurs">
                ↻ Actualiser
              </button>
              <button type="button" id="wd-btn-new" class="px-3 py-1 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold hover:bg-[#D4B67A] cursor-pointer">
                + Nouveau
              </button>
            </div>
          </div>

          <!-- Sélecteur Source du Retrait -->
          <div>
            <span class="${labelCls}">1. Type de retrait</span>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" data-wd-source="mobile_money" class="py-2 px-3 rounded-xl border text-xs font-extrabold cursor-pointer transition-all ${
                !isPaypal
                  ? 'bg-[#C4A46A] text-[#100E0B] border-[#C4A46A]'
                  : 'bg-[#100E0B] text-[#F3EEE4] border-[#C4A46A]/30 hover:border-[#C4A46A]/70'
              }">
                📲 Retrait Mobile Money
              </button>
              <button type="button" data-wd-source="paypal" class="py-2 px-3 rounded-xl border text-xs font-extrabold cursor-pointer transition-all ${
                isPaypal
                  ? 'bg-[#C4A46A] text-[#100E0B] border-[#C4A46A]'
                  : 'bg-[#100E0B] text-[#F3EEE4] border-[#C4A46A]/30 hover:border-[#C4A46A]/70'
              }">
                💳 Retrait PayPal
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

          <div class="${!isPaypal || isPaypalMm ? '' : 'hidden'} grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#C4A46A]/20 pt-3">
            <div>
              <label for="wd-mm-operator" class="${labelCls}">Opérateur Mobile Money *</label>
              <div class="flex items-center gap-2">
                <img id="wd-op-logo" src="${this.assets.operatorLogos[this.data.mmOperator] ?? this.assets.logoDataUrl}" alt="${escapeHtml(this.data.mmOperator)}" class="w-9 h-9 rounded-lg object-contain bg-white border border-[#C4A46A]/50 p-1 shrink-0" />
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

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#C4A46A]/20 pt-3">
            <div>
              <label for="wd-client-name" class="${labelCls}">Nom complet du client *</label>
              <input id="wd-client-name" type="text" value="${escapeHtml(this.data.clientName)}" placeholder="Ex: Jean Mballa" class="${inputCls}" />
            </div>
            <div class="${!isPaypal || isPaypalMm ? '' : 'hidden'}">
              <label for="wd-mm-phone" class="${labelCls}">${isPaypal ? 'N° Mobile Money bénéficiaire *' : 'N° Mobile Money débité *'}</label>
              <input id="wd-mm-phone" type="tel" value="${escapeHtml(this.data.mmPhone)}" placeholder="+237690000000" class="${inputCls}" />
              <p id="wd-phone-detect" class="text-xs mt-1 font-semibold hidden" aria-live="polite"></p>
            </div>
            ${
              isPaypal
                ? `
              <div>
                <label for="wd-pp-sender" class="${labelCls}">Compte PayPal du client *</label>
                <input id="wd-pp-sender" type="text" value="${escapeHtml(this.data.paypalSenderId)}" placeholder="Ex: client@gmail.com / @pseudo" class="${inputCls}" />
              </div>
            `
                : ''
            }
          </div>

          ${
            isPaypal
              ? `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#C4A46A]/20 pt-3">
              <div>
                <label for="wd-pp-amount-eur" class="${labelCls}">Montant PayPal reçu (€) *</label>
                <input id="wd-pp-amount-eur" type="number" min="1" step="0.5" value="${this.data.amountPaypalEur}" class="${inputCls} font-bold text-base" />
              </div>
              <div>
                <label for="wd-pp-payout-method" class="${labelCls}">Mode de paiement remis *</label>
                <select id="wd-pp-payout-method" class="${inputCls}">
                  <option value="ESPECE" ${this.data.paypalPayoutMethod === 'ESPECE' ? 'selected' : ''}>💵 Espèces (Cash)</option>
                  <option value="IRIS" ${this.data.paypalPayoutMethod === 'IRIS' ? 'selected' : ''}>⚡ Iris</option>
                  <option value="VIREMENT" ${this.data.paypalPayoutMethod === 'VIREMENT' ? 'selected' : ''}>🏦 Virement Bancaire (frais envoi 5 €/100 €)</option>
                  <option value="MOBILE_MONEY" ${this.data.paypalPayoutMethod === 'MOBILE_MONEY' ? 'selected' : ''}>📱 Mobile Money (frais envoi 3 €/100 €)</option>
                </select>
              </div>
            </div>

            ${
              isPaypalBank
                ? `
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="wd-pp-target" class="${labelCls}">IBAN / BIC du bénéficiaire</label>
                  <input id="wd-pp-target" type="text" value="${escapeHtml(this.data.paypalPayoutTarget)}" placeholder="Ex: FR76... / BZENLT22" class="${inputCls} font-mono" />
                </div>
                <div>
                  <label for="wd-pp-bank" class="${labelCls}">Banque bénéficiaire</label>
                  <input id="wd-pp-bank" type="text" value="${escapeHtml(this.data.paypalPayoutBank)}" placeholder="Ex: Revolut, BNP, Société Générale..." class="${inputCls}" />
                </div>
              </div>
            `
                : isPaypalIris
                  ? `
              <div>
                <label for="wd-pp-target" class="${labelCls}">Identifiant / Téléphone Iris</label>
                <input id="wd-pp-target" type="text" value="${escapeHtml(this.data.paypalPayoutTarget)}" placeholder="Ex: +3069..." class="${inputCls}" />
              </div>
            `
                  : isPaypalMm
                    ? `
              <div>
                <label for="wd-pp-send-rate" class="${labelCls}">Taux d'envoi Mobile Money (1 € = X FCFA)</label>
                <input id="wd-pp-send-rate" type="number" min="1" step="1" value="${this.data.paypalSendRate}" class="${inputCls}" />
              </div>
            `
                    : ''
            }
          `
              : ''
          }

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

          <div class="${isPaypal ? 'hidden' : ''} grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-[#C4A46A]/20 pt-3">
            <div>
              <label for="wd-mm-input-currency" class="${labelCls}">Devise reçue</label>
              <select id="wd-mm-input-currency" class="${inputCls}">
                <option value="FCFA" ${(this.data.mmInputCurrency ?? 'FCFA') === 'FCFA' ? 'selected' : ''}>FCFA</option>
                <option value="EUR" ${this.data.mmInputCurrency === 'EUR' ? 'selected' : ''}>EUR (€)</option>
              </select>
            </div>
            <div>
              <label for="wd-amount-fcfa" class="${labelCls}">
                Montant reçu (${this.data.mmInputCurrency === 'EUR' ? '€' : 'FCFA'}) *
              </label>
              <input id="wd-amount-fcfa" type="number" min="1" step="${this.data.mmInputCurrency === 'EUR' ? '0.01' : '100'}" value="${this.data.mmInputCurrency === 'EUR' ? (this.data.amountInputEur ?? 100) : this.data.amountWithdrawnFcfa}" class="${inputCls} font-bold text-base" />
            </div>
            <div>
              <label for="wd-rate" class="${labelCls}">Taux retrait (X FCFA = 1 €)</label>
              <input id="wd-rate" type="number" min="1" step="1" value="${this.data.exchangeRate}" class="${inputCls}" />
            </div>
          </div>

          <div class="pt-1">
            <label class="inline-flex items-center gap-2 cursor-pointer select-none">
              <input id="wd-fees-included" type="checkbox" ${this.data.feesIncludedMode ? 'checked' : ''} class="rounded border-[#C4A46A]/50 bg-[#100E0B] text-[#C4A46A]" />
              <span class="text-xs font-semibold text-[#D0894A]">
                Frais inclus dans le total reçu (${isPaypal ? '106 € → 6 €' : '103 € → 3 € · 515 € → 15 € · 1030 € → 30 €'})
              </span>
            </label>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="${isPaypal ? 'hidden' : ''}">
              <label for="wd-payout-currency" class="${labelCls}">Devise remise au client</label>
              <select id="wd-payout-currency" class="${inputCls}">
                <option value="EUR" ${this.data.payoutCurrency === 'EUR' ? 'selected' : ''}>EUR (€) — Taux accueil ${getWithdrawalRate()} FCFA</option>
                <option value="FCFA" ${this.data.payoutCurrency === 'FCFA' ? 'selected' : ''}>FCFA (Cash / Local)</option>
              </select>
            </div>
            <div class="flex items-end pb-1.5">
              <label class="inline-flex items-center gap-2 cursor-pointer select-none">
                <input id="wd-comm-manual" type="checkbox" ${this.data.commissionManual ? 'checked' : ''} class="rounded border-[#C4A46A]/50 bg-[#100E0B] text-[#C4A46A]" />
                <span class="text-xs font-semibold text-[#F3EEE4]">Commission personnalisée</span>
              </label>
            </div>
          </div>

          <div id="wd-comm-manual-box" class="${this.data.commissionManual ? '' : 'hidden'} grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#100E0B] p-3 rounded-xl border border-[#D0894A]/35">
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

          <label class="inline-flex items-center gap-2 cursor-pointer select-none">
            <input id="wd-show-signatures" type="checkbox" ${this.data.showSignaturesAndStamp !== false ? 'checked' : ''} class="rounded border-[#C4A46A]/50 bg-[#100E0B] text-[#C4A46A]" />
            <span class="text-xs font-semibold text-[#F3EEE4]">Afficher les signatures et le cachet</span>
          </label>

          <!-- Comptabilité interne directe (jamais imprimée sur le reçu) -->
          <div class="border-t border-[#C4A46A]/20 pt-3 space-y-2.5 bg-[#100E0B]/70 p-3 rounded-xl border border-[#C4A46A]/25">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase tracking-widest text-[#C4A46A]">
                📊 Comptabilité interne (Marge / Perte / Bonus / Erreur)
              </span>
              <span class="text-[10px] text-[#B5AD9F]">Jamais affiché sur le reçu</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label for="wd-actual-cost" class="${labelCls}">Coût réel déboursé (€)</label>
                <input id="wd-actual-cost" type="number" min="0" step="0.01" value="${this.data.actualCostEur !== null && this.data.actualCostEur !== undefined ? this.data.actualCostEur : ''}" placeholder="Optionnel (marge interne)" class="${inputCls}" />
              </div>
              <div>
                <label for="wd-adj-type" class="${labelCls}">Ajustement comptable</label>
                <select id="wd-adj-type" class="${inputCls}">
                  <option value="NONE" ${(this.data.adjustmentType ?? 'NONE') === 'NONE' ? 'selected' : ''}>Aucun</option>
                  <option value="MARGIN" ${this.data.adjustmentType === 'MARGIN' ? 'selected' : ''}>💹 Marge (+)</option>
                  <option value="BONUS" ${this.data.adjustmentType === 'BONUS' ? 'selected' : ''}>🎁 Bonus (+)</option>
                  <option value="LOSS" ${this.data.adjustmentType === 'LOSS' ? 'selected' : ''}>📉 Perte (-)</option>
                  <option value="ERROR" ${this.data.adjustmentType === 'ERROR' ? 'selected' : ''}>🚨 Erreur (-)</option>
                </select>
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label for="wd-adj-amount" class="${labelCls}">Montant ajustement (€)</label>
                <input id="wd-adj-amount" type="number" min="0" step="0.01" value="${this.data.adjustmentAmountEur ?? ''}" placeholder="Ex: 10" class="${inputCls}" />
              </div>
              <div>
                <label for="wd-adj-reason" class="${labelCls}">Motif comptable</label>
                <input id="wd-adj-reason" type="text" value="${escapeHtml(this.data.adjustmentReason ?? '')}" placeholder="Ex: Perte / Bonus / Erreur" class="${inputCls}" />
              </div>
            </div>
          </div>
        </section>

        <!-- Colonne Droite : Récapitulatif + Sauvegarde + Export + Aperçu -->
        <section class="lg:col-span-6 space-y-4">
          <div id="wd-summary-slot"></div>

          <div class="bg-[#1A1713] border border-[#C4A46A]/30 rounded-2xl p-4 space-y-2.5">
            <button type="button" id="wd-btn-save" class="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#C4A46A] to-[#D4B67A] hover:brightness-110 text-[#100E0B] font-extrabold text-sm shadow-lg cursor-pointer">
              💾 Sauvegarder le retrait (Supabase)
            </button>

            <div class="grid grid-cols-2 gap-2.5">
              <button type="button" id="wd-btn-save-json" class="py-2.5 px-3 rounded-xl border border-[#C4A46A]/50 hover:bg-[#C4A46A]/15 text-[#F3EEE4] font-bold text-xs sm:text-sm cursor-pointer">
                📥 Sauvegarder en JSON
              </button>
              <label class="py-2.5 px-3 rounded-xl border border-[#4A4338] hover:bg-[#F3EEE4]/10 text-[#F3EEE4] font-bold text-xs sm:text-sm cursor-pointer text-center">
                📂 Ouvrir un JSON
                <input type="file" id="wd-input-load-json" accept="application/json" class="hidden" />
              </label>
            </div>

            <button type="button" id="wd-export-wa" class="w-full py-3 px-4 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-[#0b2916] font-extrabold text-sm cursor-pointer">
              📲 Partager sur WhatsApp
            </button>

            <div class="grid grid-cols-3 gap-2">
              <button type="button" id="wd-export-png" class="py-2.5 px-3 rounded-xl bg-[#C4A46A] hover:bg-[#D4B67A] text-[#100E0B] font-bold text-xs sm:text-sm cursor-pointer">
                🖼️ PNG (HD)
              </button>
              <button type="button" id="wd-export-jpg" class="py-2.5 px-3 rounded-xl bg-[#C4A46A]/85 hover:bg-[#D4B67A] text-[#100E0B] font-bold text-xs sm:text-sm cursor-pointer">
                🖼️ JPG
              </button>
              <button type="button" id="wd-export-webp" class="py-2.5 px-3 rounded-xl bg-[#C4A46A]/70 hover:bg-[#D4B67A] text-[#100E0B] font-bold text-xs sm:text-sm cursor-pointer">
                🖼️ WebP
              </button>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <button type="button" id="wd-export-pdf" class="py-2.5 px-3 rounded-xl border border-[#C4A46A]/60 hover:bg-[#C4A46A]/15 text-[#F3EEE4] font-bold text-sm cursor-pointer">
                📄 Télécharger PDF
              </button>
              <button type="button" id="wd-copy-img" class="py-2.5 px-3 rounded-xl border border-[#4A4338] hover:bg-[#F3EEE4]/10 text-[#F3EEE4] font-semibold text-sm cursor-pointer">
                📋 Copier l’image
              </button>
            </div>
          </div>

          <!-- Aperçu responsive -->
          <div class="flex flex-col items-center w-full">
            <div class="text-xs font-semibold uppercase tracking-widest text-[#B5AD9F] mb-2">
              Aperçu reçu Retrait Mobile Money
            </div>
            <label class="inline-flex items-center gap-2 mb-2 cursor-pointer select-none">
              <input id="wd-show-signatures-preview" type="checkbox" ${this.data.showSignaturesAndStamp !== false ? 'checked' : ''} class="rounded border-[#C4A46A]/50 bg-[#100E0B] text-[#C4A46A]" />
              <span class="text-xs font-semibold text-[#F3EEE4]">Afficher les signatures et le cachet</span>
            </label>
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
    const baseAmt =
      this.data.withdrawalSource === 'paypal'
        ? this.data.amountPaypalEur
        : this.data.amountWithdrawnFcfa;
    return generateLocalControlCode(
      this.receiptNumber,
      baseAmt,
      getDateKey(this.issuedAt)
    );
  }

  /** Retrait Mobile Money : le numéro fixe le pays et l'opérateur. */
  private syncMobileMoneyFromPhone(rawPhone: string): void {
    const country = this.container.querySelector<HTMLSelectElement>('#wd-country');
    const operator = this.container.querySelector<HTMLSelectElement>('#wd-mm-operator');
    const hint = this.container.querySelector<HTMLElement>('#wd-phone-detect');
    applyNetworkToSelects(rawPhone, country, operator, hint, 'mm');
    if (country?.value) {
      this.data.country = country.value;
      this.container.querySelector('#wd-custom-country-box')?.classList.toggle('hidden', country.value !== 'Autre');
    }
    if (operator?.value) {
      this.data.mmOperator = operator.value as MobileMoneyOperator;
      const img = this.container.querySelector<HTMLImageElement>('#wd-op-logo');
      if (img) img.src = this.assets.operatorLogos[this.data.mmOperator] ?? this.assets.logoDataUrl;
    }
  }

  private bindEvents(): void {
    this.container.querySelector('#wd-btn-refresh')?.addEventListener('click', async () => {
      if (this.onRefresh) {
        await this.onRefresh();
      } else {
        this.render();
        this.onToast('Vue retrait actualisée.', 'info');
      }
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-wd-source]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = btn.dataset.wdSource as WithdrawalSource | undefined;
        if (!src || src === this.data.withdrawalSource) return;
        this.data.withdrawalSource = src;
        if (
          src === 'paypal' &&
          this.data.executingService === 'Chreol Empire · Retrait Mobile Money'
        ) {
          this.data.executingService = 'Chreol Empire · Retrait PayPal';
        } else if (
          src === 'mobile_money' &&
          this.data.executingService === 'Chreol Empire · Retrait PayPal'
        ) {
          this.data.executingService = 'Chreol Empire · Retrait Mobile Money';
        }
        saveWithdrawalDraft(this.data);
        this.render();
      });
    });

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
      setPhoneDial(this.container.querySelector('#wd-mm-phone'), v);
      this.syncMobileMoneyFromPhone(this.data.mmPhone);
    });
    bind('#wd-custom-country', (v) => {
      this.data.customCountry = v;
      this.syncMobileMoneyFromPhone(this.data.mmPhone);
    });
    bind('#wd-client-name', (v) => (this.data.clientName = v));
    bind('#wd-mm-phone', (v) => {
      this.data.mmPhone = v;
      this.syncMobileMoneyFromPhone(v);
    });
    bind('#wd-wa-phone', (v) => (this.data.whatsappPhone = v));
    bind('#wd-tx-ref', (v) => (this.data.transactionRef = v));
    bind('#wd-mm-input-currency', (v) => {
      const cur = v === 'EUR' ? 'EUR' : 'FCFA';
      this.data.mmInputCurrency = cur;
      const rate = this.data.exchangeRate > 0 ? this.data.exchangeRate : getWithdrawalRate();
      const amtEl = this.container.querySelector<HTMLInputElement>('#wd-amount-fcfa');
      const lbl = this.container.querySelector<HTMLLabelElement>('label[for="wd-amount-fcfa"]');
      if (lbl) lbl.textContent = `Montant reçu (${cur === 'EUR' ? '€' : 'FCFA'}) *`;
      if (cur === 'EUR') {
        const eur = Number((this.data.amountWithdrawnFcfa / rate).toFixed(2));
        this.data.amountInputEur = eur;
        if (amtEl) {
          amtEl.step = '0.01';
          amtEl.value = String(eur);
        }
      } else {
        const fcfa = Math.round((this.data.amountInputEur ?? 100) * rate);
        this.data.amountWithdrawnFcfa = fcfa;
        if (amtEl) {
          amtEl.step = '100';
          amtEl.value = String(fcfa);
        }
      }
    });
    bind('#wd-amount-fcfa', (v) => {
      const raw = Number.parseFloat(v) || 0;
      if (this.data.mmInputCurrency === 'EUR') {
        this.data.amountInputEur = raw;
        const rate = this.data.exchangeRate > 0 ? this.data.exchangeRate : getWithdrawalRate();
        this.data.amountWithdrawnFcfa = Math.round(raw * rate);
      } else {
        this.data.amountWithdrawnFcfa = raw;
      }
    });
    const feesCb = this.container.querySelector<HTMLInputElement>('#wd-fees-included');
    feesCb?.addEventListener('change', () => {
      this.data.feesIncludedMode = feesCb.checked;
      saveWithdrawalDraft(this.data);
      this.updatePreview();
    });
    bind('#wd-actual-cost', (v) => {
      const n = Number.parseFloat(v);
      this.data.actualCostEur = Number.isFinite(n) && n >= 0 ? n : undefined;
    });
    bind('#wd-adj-type', (v) => {
      this.data.adjustmentType = v as AccountingAdjustmentType;
    });
    bind('#wd-adj-amount', (v) => {
      const n = Number.parseFloat(v);
      this.data.adjustmentAmountEur = Number.isFinite(n) && n >= 0 ? n : undefined;
    });
    bind('#wd-adj-reason', (v) => {
      this.data.adjustmentReason = v;
    });
    bind('#wd-rate', (v) => (this.data.exchangeRate = Number.parseFloat(v) || getWithdrawalRate()));
    bind('#wd-payout-currency', (v) => (this.data.payoutCurrency = v as WithdrawalPayoutCurrency));
    bind('#wd-pp-sender', (v) => (this.data.paypalSenderId = v));
    bind('#wd-pp-amount-eur', (v) => (this.data.amountPaypalEur = Number.parseFloat(v) || 0));
    bind('#wd-pp-target', (v) => (this.data.paypalPayoutTarget = v));
    bind('#wd-pp-bank', (v) => (this.data.paypalPayoutBank = v));
    bind('#wd-pp-send-rate', (v) => (this.data.paypalSendRate = Number.parseFloat(v) || getSendRate()));

    const ppMethodSel = this.container.querySelector<HTMLSelectElement>('#wd-pp-payout-method');
    ppMethodSel?.addEventListener('change', () => {
      this.data.paypalPayoutMethod = ppMethodSel.value as PaypalPayoutMethod;
      saveWithdrawalDraft(this.data);
      this.render();
    });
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

    const applyWithdrawalSignaturesToggle = (checked: boolean) => {
      this.data.showSignaturesAndStamp = checked;
      const formCb = this.container.querySelector<HTMLInputElement>('#wd-show-signatures');
      const previewCb = this.container.querySelector<HTMLInputElement>('#wd-show-signatures-preview');
      if (formCb) formCb.checked = checked;
      if (previewCb) previewCb.checked = checked;
      saveWithdrawalDraft(this.data);
      this.updatePreview();
    };
    this.container.querySelector<HTMLInputElement>('#wd-show-signatures')?.addEventListener('change', (event) => {
      applyWithdrawalSignaturesToggle((event.target as HTMLInputElement).checked);
    });
    this.container
      .querySelector<HTMLInputElement>('#wd-show-signatures-preview')
      ?.addEventListener('change', (event) => {
        applyWithdrawalSignaturesToggle((event.target as HTMLInputElement).checked);
      });

    this.container.querySelector('#wd-btn-new')?.addEventListener('click', () => {
      const keepOp = this.data.operatorName;
      const keepSvc = this.data.executingService;
      this.issuedAt = new Date();
      this.receiptNumber = nextWithdrawalNumberFromSaved(this.savedReceiptNumbers, this.issuedAt);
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
            const resolution = await promptDuplicateJustification(dup);
            if (!resolution) {
              this.onToast('Enregistrement annulé.', 'info');
              return;
            }
            if (resolution.action === 'proceed') {
              duplicateNote = resolution.note;
            } else if (resolution.action === 'delete') {
              await deleteReceiptFromSupabase(dup.existing, settings);
              duplicateNote = `Doublon ${dup.existing.receipt_number} supprimé — ${resolution.note}`;
            } else {
              this.onToast(
                `Doublon ${dup.existing.receipt_number} (${resolution.note}) : ouvrez l'historique pour modifier la facture existante.`,
                'info'
              );
              return;
            }
          }
        }

        const totals = computeWithdrawalTotals(this.data);
        const isPaypal = this.data.withdrawalSource === 'paypal';
        const defaultCashBox = cashBoxForWithdrawal({
          paypal: isPaypal,
          paypalPayoutMethod: this.data.paypalPayoutMethod,
          payoutCurrency: this.data.payoutCurrency,
        });
        const payoutFcfa = cashBoxCurrency(defaultCashBox) === 'FCFA';
        const cashSource = await promptCashSource({
          mode: 'out',
          defaultAmount: payoutFcfa
            ? Math.max(1, totals.netFcfa || totals.grossFcfa)
            : Math.max(0.01, Number((totals.netEur || totals.grossEur).toFixed(2))),
          defaultAmountNative: payoutFcfa,
          defaultBox: defaultCashBox,
          rateFcfa: totals.rate,
          title: 'Source des fonds du retrait',
        });
        if (!cashSource) {
          this.onToast('Enregistrement annulé : indiquez la source des fonds.', 'info');
          return;
        }
        const { pngDataUrl, pdfDataUrl } = await captureReceiptDataUrls(node);
        const amountEur = Math.max(0.01, Number(totals.grossEur.toFixed(2)));
        const form = {
          ...createDefaultFormData(isPaypal ? 'paypal' : 'mobile_money'),
          channel: isPaypal ? ('paypal' as const) : ('mobile_money' as const),
          status: this.data.status,
          executingService:
            this.data.executingService.trim() ||
            (isPaypal ? 'Chreol Empire · Retrait PayPal' : 'Chreol Empire · Retrait Mobile Money'),
          operatorName: this.data.operatorName.trim() || 'CHREOL-OP1',
          senderName: this.data.clientName.trim(),
          senderPhone: (
            this.data.whatsappPhone ||
            this.data.mmPhone ||
            this.data.paypalSenderId ||
            '+237000000000'
          ).trim(),
          transactionNumber: this.data.transactionRef.trim(),
          mmCountry: this.data.country,
          mmCustomCountry: this.data.customCountry,
          mmOperator: this.data.mmOperator,
          mmRecipientName: this.data.clientName.trim() || (isPaypal ? 'Client Retrait PayPal' : 'Client Retrait MM'),
          mmRecipientPhone: this.data.mmPhone.trim() || '+237000000000',
          paypalRecipientName: this.data.clientName.trim(),
          paypalIdentifier: this.data.paypalSenderId.trim(),
          amountEur,
          cashBox: cashSource.cashBox,
          cashReceivedEur: cashSource.amountEur,
          actualCostEur: this.data.actualCostEur,
          adjustmentType: this.data.adjustmentType ?? 'NONE',
          adjustmentAmountEur: this.data.adjustmentAmountEur,
          adjustmentReason: this.data.adjustmentReason?.trim() || undefined,
          exchangeRate: totals.rate,
          showSignaturesAndStamp: this.data.showSignaturesAndStamp !== false,
          operatorNote: isPaypal
            ? `Retrait PayPal (${PAYPAL_PAYOUT_LABELS[this.data.paypalPayoutMethod]}) : ${totals.grossEur.toFixed(2)} € · Comm. totale : ${totals.totalCommissionEur.toFixed(2)} € · Net remis : ${
                this.data.paypalPayoutMethod === 'MOBILE_MONEY'
                  ? `${totals.netFcfa.toLocaleString('fr-FR')} FCFA`
                  : `${totals.netEur.toFixed(2)} €`
              }`
            : `Retrait MM : ${totals.grossFcfa.toLocaleString('fr-FR')} FCFA · Commission : ${totals.commissionEur.toFixed(2)} € (${totals.tranches} tr.) · Net remis : ${
                this.data.payoutCurrency === 'EUR'
                  ? `${totals.netEur} €`
                  : `${totals.netFcfa.toLocaleString('fr-FR')} FCFA`
              }`,
        };

        const breakdown = calculateCommission({
          amountEur,
          channel: isPaypal ? 'paypal' : 'mobile_money',
          commissionManual: this.data.commissionManual || (isPaypal && totals.payoutSendCommEur > 0),
          manualCommissionEur: totals.totalCommissionEur,
          commissionReason:
            this.data.commissionReason ||
            (isPaypal
              ? `Retrait PayPal (${PAYPAL_PAYOUT_LABELS[this.data.paypalPayoutMethod]})`
              : 'Retrait Mobile Money (3 € / 100 €)'),
          exchangeRate: totals.rate,
        });
        breakdown.netAmountEur = totals.netEur;
        breakdown.netAmountFcfa = isPaypal
          ? this.data.paypalPayoutMethod === 'MOBILE_MONEY'
            ? totals.netFcfa
            : null
          : this.data.payoutCurrency === 'EUR'
            ? null
            : totals.netFcfa;

        await saveReceiptToSupabase(
          {
            receiptNumber: this.receiptNumber,
            issuedAt: this.issuedAt,
            controlCode: this.getControlCode(),
            serviceType: isPaypal ? 'PAYPAL' : 'MM_RETRAIT',
            duplicateNote,
            form,
            breakdown,
            recipientDisplayName:
              this.data.clientName.trim() || (isPaypal ? 'Client Retrait PayPal' : 'Client Retrait MM'),
            pngDataUrl,
            pdfDataUrl,
          },
          settings
        );

        if (this.data.transactionRef.trim()) {
          await linkPublicOrderToReceipt(this.data.transactionRef, this.receiptNumber).catch(
            () => undefined
          );
        }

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
      if (this.data.withdrawalSource === 'paypal') {
        if (!this.data.clientName.trim() || !this.data.paypalSenderId.trim() || this.data.amountPaypalEur <= 0) {
          this.onToast('Renseignez le nom, le compte PayPal client et le montant reçu.', 'error');
          return;
        }
        if (this.data.paypalPayoutMethod === 'MOBILE_MONEY' && !this.data.mmPhone.trim()) {
          this.onToast('Renseignez le numéro Mobile Money bénéficiaire.', 'error');
          return;
        }
      } else if (!this.data.clientName.trim() || !this.data.mmPhone.trim() || this.data.amountWithdrawnFcfa <= 0) {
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

    enhancePhoneInputs(this.container);
    if (this.data.mmPhone) this.syncMobileMoneyFromPhone(this.data.mmPhone);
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
    const isPaypal = this.data.withdrawalSource === 'paypal';
    const summarySlot = this.container.querySelector('#wd-summary-slot');
    if (summarySlot) {
      summarySlot.innerHTML = isPaypal
        ? `
        <div class="rounded-xl border border-[#C4A46A]/40 bg-[#1A1713] p-4 text-[#F3EEE4] shadow-lg">
          <div class="flex items-center justify-between border-b border-[#C4A46A]/30 pb-2 mb-2.5">
            <span class="text-xs font-bold tracking-widest uppercase text-[#C4A46A]">Récapitulatif Retrait PayPal</span>
            <span class="text-xs text-[#B5AD9F]">${escapeHtml(PAYPAL_PAYOUT_LABELS[this.data.paypalPayoutMethod])}</span>
          </div>
          <dl class="space-y-1.5 text-sm">
            <div class="flex justify-between">
              <dt class="text-[#B5AD9F]">Montant PayPal reçu</dt>
              <dd class="font-semibold text-[#F3EEE4] tabular-nums">${totals.grossEur.toFixed(2)} €</dd>
            </div>
            <div class="flex justify-between">
              <dt class="text-[#B5AD9F]">Commission Retrait PayPal (6 € / 100 €)</dt>
              <dd class="font-semibold text-[#D0894A] tabular-nums">${totals.tranches} × 6 € = ${totals.commissionEur.toFixed(2)} €</dd>
            </div>
            <div class="flex justify-between">
              <dt class="text-[#B5AD9F]">Montant à payer (base)</dt>
              <dd class="font-semibold text-[#F3EEE4] tabular-nums">${totals.basePayableEur.toFixed(2)} €</dd>
            </div>
            ${
              totals.payoutSendCommEur > 0
                ? `
              <div class="flex justify-between">
                <dt class="text-[#B5AD9F]">${
                  this.data.paypalPayoutMethod === 'VIREMENT'
                    ? 'Frais envoi Virement (5 € / 100 € sur base)'
                    : 'Frais envoi Mobile Money (3 € / 100 € sur base)'
                }</dt>
                <dd class="font-semibold text-[#D0894A] tabular-nums">${totals.payoutSendTranches} tr. = ${totals.payoutSendCommEur.toFixed(2)} €</dd>
              </div>
              <div class="flex justify-between text-xs text-[#B5AD9F]">
                <dt>Total commissions</dt>
                <dd class="font-bold text-[#D0894A] tabular-nums">${totals.totalCommissionEur.toFixed(2)} €</dd>
              </div>
            `
                : ''
            }
            <div class="border-t border-dashed border-[#C4A46A]/35 pt-2 flex justify-between items-baseline">
              <dt class="font-semibold text-[#F3EEE4]">Net remis au client</dt>
              <dd class="text-lg font-extrabold text-[#8EAA88] tabular-nums">
                ${
                  this.data.paypalPayoutMethod === 'MOBILE_MONEY'
                    ? `${totals.netFcfa.toLocaleString('fr-FR')} FCFA (${totals.netEur.toFixed(2)} €)`
                    : `${totals.netEur.toFixed(2)} €`
                }
              </dd>
            </div>
          </dl>
        </div>
      `
        : `
        <div class="rounded-xl border border-[#C4A46A]/40 bg-[#1A1713] p-4 text-[#F3EEE4] shadow-lg">
          <div class="flex items-center justify-between border-b border-[#C4A46A]/30 pb-2 mb-2.5">
            <span class="text-xs font-bold tracking-widest uppercase text-[#C4A46A]">Récapitulatif Retrait</span>
            <span class="text-xs text-[#B5AD9F]">${escapeHtml(this.data.mmOperator)}</span>
          </div>
          <dl class="space-y-1.5 text-sm">
            <div class="flex justify-between">
              <dt class="text-[#B5AD9F]">Montant retiré (FCFA)</dt>
              <dd class="font-semibold text-[#F3EEE4] tabular-nums">${totals.grossFcfa.toLocaleString('fr-FR')} FCFA</dd>
            </div>
            <div class="flex justify-between">
              <dt class="text-[#B5AD9F]">Équivalent brut (${totals.rate} FCFA = 1 €)</dt>
              <dd class="font-semibold text-[#F3EEE4] tabular-nums">${totals.grossEur.toFixed(2)} €</dd>
            </div>
            <div class="flex justify-between">
              <dt class="text-[#B5AD9F]">Commission (3 € / tranche de 100 €)</dt>
              <dd class="font-semibold text-[#D0894A] tabular-nums">${totals.tranches} × 3 € = ${totals.commissionEur.toFixed(2)} €</dd>
            </div>
            <div class="border-t border-dashed border-[#C4A46A]/35 pt-2 flex justify-between items-baseline">
              <dt class="font-semibold text-[#F3EEE4]">Net remis (arrondi inf.)</dt>
              <dd class="text-lg font-extrabold text-[#8EAA88] tabular-nums">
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
