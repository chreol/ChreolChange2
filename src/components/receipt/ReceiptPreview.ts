import type { CommissionBreakdown, ReceiptFormData } from '@/types/receipt';
import { CHANNEL_LABELS } from '@/services/receiptCommission';
import type { ReceiptInlineAssets } from '@/services/receiptAssets';
import { maskIban, maskPayPalIdentifier } from '@/services/receiptValidation';
import {
  STATUS_META,
  getChannelSvgIcon,
  renderReceiptStatusBadge,
} from '@/components/receipt/StatusBadge';

export interface ReceiptPreviewProps {
  form: ReceiptFormData;
  breakdown: CommissionBreakdown;
  receiptNumber: string;
  controlCode: string;
  issuedAt: Date;
  assets: ReceiptInlineAssets;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtEur(value: number): string {
  return (
    value.toLocaleString('fr-FR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + ' €'
  );
}

function fmtDateFr(date: Date): string {
  const formatted = date.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const time = date.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${formatted} à ${time} (WAT)`;
}

function renderRow(label: string, value: string, bold = false): string {
  return `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:5px;font-size:12px;line-height:1.35;">
      <span style="color:#6B5E4F;flex-shrink:0;">${escapeHtml(label)}</span>
      <span style="color:#171310;text-align:right;font-weight:${bold ? '700' : '600'};word-break:break-word;">${value}</span>
    </div>
  `;
}

function renderBeneficiaryRows(form: ReceiptFormData): string {
  if (form.channel === 'mobile_money') {
    return `
      ${renderRow('Pays', escapeHtml(form.mmCountry || '—'))}
      ${renderRow('Bénéficiaire', escapeHtml(form.mmRecipientName || '—'), true)}
      ${renderRow('Téléphone', escapeHtml(form.mmRecipientPhone || '—'))}
      ${renderRow('Opérateur Mobile', escapeHtml(form.mmOperator || '—'))}
    `;
  }
  if (form.channel === 'virement') {
    return `
      ${renderRow('Bénéficiaire', escapeHtml(form.virRecipientName || '—'), true)}
      ${renderRow('IBAN', escapeHtml(form.virIban ? maskIban(form.virIban) : '—'))}
      ${renderRow('Code BIC / SWIFT', escapeHtml((form.virBic || '—').toUpperCase()))}
      ${form.virBankName.trim() ? renderRow('Banque', escapeHtml(form.virBankName.trim())) : ''}
    `;
  }
  return `
    ${form.ppRecipientName.trim() ? renderRow('Bénéficiaire', escapeHtml(form.ppRecipientName.trim()), true) : ''}
    ${renderRow('Compte PayPal', escapeHtml(maskPayPalIdentifier(form.ppIdentifierValue, form.ppIdentifierType)), true)}
  `;
}

/**
 * Rend le reçu officiel en largeur fixe 440px (fond Ivoire #FAF6EE, accents Or vieilli #C59A4A).
 * Tous les assets (logo, cachet, signature) sont inlinés en base64.
 */
export function renderReceiptPreview(props: ReceiptPreviewProps): string {
  const { form, breakdown, receiptNumber, controlCode, issuedAt, assets } = props;
  const statusMeta = STATUS_META[form.status];
  const channelLabel = CHANNEL_LABELS[form.channel];

  const netPrimaryDisplay =
    form.channel === 'mobile_money' && breakdown.netAmountFcfa !== null
      ? `${breakdown.netAmountFcfa.toLocaleString('fr-FR')} FCFA`
      : fmtEur(breakdown.netAmountEur);

  const commissionDisplay = breakdown.commissionManual
    ? `${fmtEur(breakdown.appliedCommission)} (personnalisée)`
    : `${breakdown.tranches} × ${breakdown.baseFeePerTranche} € = ${fmtEur(breakdown.appliedCommission)}`;

  return `
    <div
      id="receipt-export-node"
      style="
        width: 440px;
        background-color: #FAF6EE;
        color: #171310;
        border: 2px solid #C59A4A;
        border-radius: 12px;
        padding: 22px 22px 18px 22px;
        font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        box-sizing: border-box;
      "
    >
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
              L'euro part d'ici. Le CFA arrive là-bas.
            </div>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px;">
          ${renderReceiptStatusBadge(form.status)}
        </div>
      </div>

      <!-- Numéro & Date -->
      <div style="margin-top:12px;padding-top:10px;border-top:1.5px dashed #C59A4A;display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div>
          <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.08em;color:#6B5E4F;font-weight:700;">
            Reçu officiel N°
          </div>
          <div style="font-size:14px;font-weight:800;color:#171310;letter-spacing:0.03em;">
            ${escapeHtml(receiptNumber)}
          </div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.08em;color:#6B5E4F;font-weight:700;">
            Date d'émission
          </div>
          <div style="font-size:11px;font-weight:600;color:#171310;">
            ${escapeHtml(fmtDateFr(issuedAt))}
          </div>
        </div>
      </div>

      <!-- Bloc Traçabilité & Canal -->
      <div style="margin-top:12px;padding:10px 12px;background-color:#F3EBDC;border:1px solid #D9C398;border-radius:8px;">
        <div style="font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#92400E;margin-bottom:7px;">
          Traçabilité &amp; Canal
        </div>
        ${renderRow('Service exécutant', escapeHtml(form.executingService.trim() || 'Chreol Empire Transfert'), true)}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:5px;font-size:12px;">
          <span style="color:#6B5E4F;">Type d’opération</span>
          <span style="display:inline-flex;align-items:center;gap:5px;color:#171310;font-weight:700;">
            ${getChannelSvgIcon(form.channel)}
            <span>${escapeHtml(channelLabel)}</span>
          </span>
        </div>
        ${renderRow('Opérateur', escapeHtml(form.operatorName.trim() || '—'))}
        ${form.senderName.trim() ? renderRow('Expéditeur', escapeHtml(form.senderName.trim())) : ''}
        ${renderRow('WhatsApp client', escapeHtml(form.senderPhone.trim() || '—'))}
      </div>

      <!-- Bloc Bénéficiaire & Détail de la transaction -->
      <div style="margin-top:10px;padding:10px 12px;background-color:#FFFFFF;border:1px solid #D9C398;border-radius:8px;">
        <div style="font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#92400E;margin-bottom:7px;">
          Bénéficiaire &amp; Transaction
        </div>
        ${renderBeneficiaryRows(form)}

        <div style="margin:8px 0;border-top:1px dashed #C59A4A;"></div>

        ${renderRow('Montant total encaissé', fmtEur(breakdown.amountEur), true)}
        ${renderRow('Commission appliquée', escapeHtml(commissionDisplay))}
        ${
          breakdown.commissionManual && breakdown.commissionReason.trim()
            ? `<div style="font-size:10.5px;color:#92400E;background-color:#FEF3C7;padding:4px 7px;border-radius:5px;margin-bottom:6px;">
                 Motif surcharge : ${escapeHtml(breakdown.commissionReason.trim())}
               </div>`
            : ''
        }

        <div style="margin-top:8px;padding-top:8px;border-top:1.5px solid #C59A4A;display:flex;justify-content:space-between;align-items:baseline;">
          <span style="font-size:12px;font-weight:800;text-transform:uppercase;color:#171310;">
            ${form.channel === 'virement' ? 'Montant Net Viré' : 'Montant Net à Envoyer'}
          </span>
          <span style="font-size:20px;font-weight:900;color:#171310;letter-spacing:-0.01em;">
            ${escapeHtml(netPrimaryDisplay)}
          </span>
        </div>
      </div>

      <!-- Bloc Code de contrôle local -->
      <div style="margin-top:10px;padding:8px 12px;background:#F3EBDC;border:1px dashed #C59A4A;border-radius:8px;display:flex;justify-content:space-between;align-items:center;">
        <div>
          <div style="font-size:10px;font-weight:800;letter-spacing:0.07em;text-transform:uppercase;color:#6B5E4F;">
            🔒 Code de contrôle local
          </div>
          <div style="font-size:12.5px;font-weight:800;color:#171310;letter-spacing:0.06em;margin-top:1px;">
            ${escapeHtml(controlCode)}
          </div>
        </div>
        <div style="font-size:10px;color:#6B5E4F;text-align:right;max-width:170px;line-height:1.3;">
          send.chreolempire.com
        </div>
      </div>

      <!-- Pied de page : Signature & Cachet -->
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

      <!-- Message d'état + Mentions légales -->
      <div style="margin-top:8px;padding:6px 9px;border-radius:6px;background:${statusMeta.bgColor};border:1px solid ${statusMeta.borderColor};color:${statusMeta.textColor};font-size:11px;font-weight:700;text-align:center;">
        ${escapeHtml(statusMeta.footerMessage)}
      </div>

      <div style="margin-top:8px;font-size:9.5px;line-height:1.4;color:#6B5E4F;text-align:center;">
        <strong>CHREOL EMPIRE SARL</strong> — Douala, Cameroun · send.chreolempire.com<br/>
        Ce document atteste de l'encaissement des fonds et du montant net à envoyer. Il ne constitue pas une facture fiscale.
      </div>
    </div>
  `;
}
