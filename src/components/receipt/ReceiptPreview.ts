import type { CommissionBreakdown, ReceiptFormData } from '@/types/receipt';
import { CHANNEL_LABELS } from '@/services/receiptCommission';
import type { ReceiptInlineAssets } from '@/services/receiptAssets';
import { maskIban, maskPayPalIdentifier } from '@/services/receiptValidation';
import { getCountryDisplay } from '@/services/receiptCountries';
import {
  STATUS_META,
  getChannelSvgIcon,
  renderReceiptStatusBadge,
} from '@/components/receipt/StatusBadge';
import { renderInvoiceHeader } from '@/components/receipt/invoiceHeader';

export interface ReceiptPreviewProps {
  form: ReceiptFormData;
  breakdown: CommissionBreakdown;
  receiptNumber: string;
  controlCode: string;
  issuedAt: Date;
  assets: ReceiptInlineAssets;
  sortie?: boolean;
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
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:2px;font-size:11.5px;line-height:1.22;">
      <span style="color:#6B5E4F;flex-shrink:0;">${escapeHtml(label)}</span>
      <span style="color:#171310;text-align:right;font-weight:${bold ? '700' : '600'};word-break:break-word;">${value}</span>
    </div>
  `;
}

function renderLogoImg(src: string, alt: string): string {
  return `<img src="${src}" alt="${escapeHtml(alt)}" style="width:16px;height:16px;object-fit:contain;border-radius:3px;border:1px solid #D9C398;background-color:#FFFFFF;padding:1px;flex-shrink:0;" />`;
}

function shouldShowSignaturesAndStamp(form: ReceiptFormData): boolean {
  return form.showSignaturesAndStamp !== false;
}

/**
 * Génère un code-barres SVG déterministe à partir du numéro de reçu et du code de contrôle.
 */
function renderControlBarcodeSvg(seed: string): string {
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

function renderBeneficiaryRows(form: ReceiptFormData, assets: ReceiptInlineAssets): string {
  if (form.channel === 'mobile_money') {
    const opLogo = assets.operatorLogos[form.mmOperator] ?? assets.logoDataUrl;
    const countryLabel = getCountryDisplay(form.mmCountry, form.mmCustomCountry);
    return `
      ${renderRow('Pays', escapeHtml(countryLabel))}
      ${renderRow('Bénéficiaire', escapeHtml(form.mmRecipientName || '—'), true)}
      ${renderRow('Téléphone', escapeHtml(form.mmRecipientPhone || '—'))}
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:2px;font-size:11.5px;line-height:1.22;">
        <span style="color:#6B5E4F;flex-shrink:0;">Opérateur Mobile</span>
        <span style="display:inline-flex;align-items:center;gap:5px;color:#171310;font-weight:700;">
          ${renderLogoImg(opLogo, form.mmOperator)}
          <span>${escapeHtml(form.mmOperator || '—')}</span>
        </span>
      </div>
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
 * Aucune classe Tailwind ni variable CSS / oklch() pour garantir un export PNG/PDF 100% fidèle.
 */
export function renderReceiptPreview(props: ReceiptPreviewProps): string {
  const { form, breakdown, receiptNumber, controlCode, issuedAt, assets } = props;
  const statusMeta = form.statusChosen === false
    ? {
        code: form.status,
        shortLabel: 'À choisir',
        badgeLabel: 'ÉTAT À CHOISIR',
        footerMessage: 'Choisissez l’état du reçu avant validation.',
        bgColor: '#FEE2E2',
        textColor: '#991B1B',
        borderColor: '#EF4444',
      }
    : STATUS_META[form.status];
  const channelLabel = CHANNEL_LABELS[form.channel];
  const channelLogo = assets.channelLogos[form.channel];

  const netPrimaryDisplay =
    form.channel === 'mobile_money' && breakdown.netAmountFcfa !== null
      ? `${breakdown.netAmountFcfa.toLocaleString('fr-FR')} FCFA`
      : fmtEur(breakdown.netAmountEur);

  const sortie = Boolean(props.sortie);
  const commissionDisplay = sortie
    ? `${fmtEur(0)} · prélevé sur les commissions`
    : breakdown.commissionManual
      ? `${fmtEur(breakdown.appliedCommission)} (personnalisée)`
      : `${breakdown.tranches} × ${breakdown.baseFeePerTranche} € = ${fmtEur(breakdown.appliedCommission)}`;

  const noteText = (form.operatorNote ?? '').trim();
  const customHeaderTitle = (form.receiptHeaderTitle ?? '').trim();
  const brandName =
    sortie && (!customHeaderTitle || customHeaderTitle === 'CHREOL EMPIRE TRANSFERT')
      ? 'SORTIES'
      : customHeaderTitle || 'CHREOL EMPIRE TRANSFERT';
  const documentTitle = sortie
    ? 'Bon de sortie'
    : receiptNumber.trim().toUpperCase().startsWith('BAU-')
      ? 'Facture'
      : 'Reçu officiel';

  return `
    <div
      id="receipt-export-node"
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
        documentTitle,
        reference: receiptNumber,
        brandName,
        bleedTop: 10,
        bleedX: 18,
        bleedBottom: 3,
        certifiedStrip: true,
      })}

      <div style="margin-bottom:2px;">
        ${renderReceiptStatusBadge(form.status)}
      </div>
      <div style="font-size:10px;font-style:italic;color:#6B5E4F;margin-bottom:0;line-height:1.25;">
        ${sortie ? 'Bon de sortie prélevé sur les commissions.' : "L'euro part d'ici. Le CFA arrive là-bas."}
      </div>

      <!-- Numéro & Date -->
      <div style="margin-top:4px;padding-top:4px;border-top:1.5px dashed #C59A4A;display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div>
          <div style="font-size:9.5px;text-transform:uppercase;letter-spacing:0.08em;color:#6B5E4F;font-weight:700;">
            Reçu officiel N°
          </div>
          <div style="font-size:13px;font-weight:800;color:#171310;letter-spacing:0.03em;line-height:1.2;">
            ${escapeHtml(receiptNumber)}
          </div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:9.5px;text-transform:uppercase;letter-spacing:0.08em;color:#6B5E4F;font-weight:700;">
            Date d'émission
          </div>
          <div style="font-size:10.5px;font-weight:600;color:#171310;line-height:1.2;">
            ${escapeHtml(fmtDateFr(issuedAt))}
          </div>
        </div>
      </div>

      <!-- Bloc Traçabilité & Canal -->
      <div style="margin-top:4px;padding:5px 8px;background-color:#F3EBDC;border:1px solid #D9C398;border-radius:7px;">
        <div style="font-size:9.5px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#92400E;margin-bottom:2px;">
          Traçabilité &amp; Canal
        </div>
        ${renderRow('Service exécutant', escapeHtml(form.executingService.trim() || 'Chreol Empire Transfert'), true)}
        ${(form.issuingBank ?? '').trim() ? renderRow('Banque émettrice', escapeHtml((form.issuingBank ?? '').trim())) : ''}
        ${(form.transactionNumber ?? '').trim() ? renderRow('N° Transaction', escapeHtml((form.transactionNumber ?? '').trim()), true) : ''}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:2px;font-size:11.5px;line-height:1.22;">
          <span style="color:#6B5E4F;">Type d’opération</span>
          <span style="display:inline-flex;align-items:center;gap:5px;color:#171310;font-weight:700;">
            ${renderLogoImg(channelLogo, channelLabel)}
            ${getChannelSvgIcon(form.channel)}
            <span>${escapeHtml(sortie ? 'SORTIES' : channelLabel)}</span>
          </span>
        </div>
        ${renderRow('Opérateur', escapeHtml(form.operatorName.trim() || '—'))}
        ${form.senderName.trim() ? renderRow('Expéditeur', escapeHtml(form.senderName.trim())) : ''}
        ${renderRow('WhatsApp client', escapeHtml(form.senderPhone.trim() || '—'))}
      </div>

      <!-- Bloc Bénéficiaire & Détail de la transaction -->
      <div style="margin-top:4px;padding:5px 8px;background-color:#FFFFFF;border:1px solid #D9C398;border-radius:7px;">
        <div style="font-size:9.5px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#92400E;margin-bottom:2px;">
          Bénéficiaire &amp; Transaction
        </div>
        ${renderBeneficiaryRows(form, assets)}

        <div style="margin:3px 0;border-top:1px dashed #C59A4A;"></div>

        ${renderRow(sortie ? 'Montant de la sortie' : 'Montant total encaissé', fmtEur(breakdown.amountEur), true)}
        ${sortie ? '' : renderRow('Tranches appliquées', `${breakdown.tranches} tranche(s) de 100 €`)}
        ${renderRow('Commission appliquée', escapeHtml(commissionDisplay))}
        ${
          breakdown.commissionManual && breakdown.commissionReason.trim()
            ? `<div style="font-size:10px;color:#92400E;background-color:#FEF3C7;padding:3px 6px;border-radius:4px;margin-bottom:3px;">
                 Motif surcharge : ${escapeHtml(breakdown.commissionReason.trim())}
               </div>`
            : ''
        }

        <div style="margin-top:3px;padding-top:3px;border-top:1.5px solid #C59A4A;display:flex;justify-content:space-between;align-items:baseline;">
          <span style="font-size:11.5px;font-weight:800;text-transform:uppercase;color:#171310;">
            ${sortie ? 'Montant sorti' : form.channel === 'virement' ? 'Montant Net Viré' : 'Montant Net à Envoyer'}
          </span>
          <span style="font-size:18px;font-weight:900;color:#171310;letter-spacing:-0.01em;line-height:1.1;">
            ${escapeHtml(netPrimaryDisplay)}
          </span>
        </div>
      </div>

      ${
        noteText
          ? `<div style="margin-top:4px;padding:4px 7px;background-color:#FFFBEB;border:1px solid #C59A4A;border-radius:6px;font-size:10.5px;color:#171310;">
               <strong style="color:#92400E;">Note :</strong> ${escapeHtml(noteText)}
             </div>`
          : ''
      }

      <!-- Bloc Code de contrôle + Code-barres SVG -->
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
          ${renderControlBarcodeSvg(`${receiptNumber}${controlCode}`)}
        </div>
      </div>

      ${
        shouldShowSignaturesAndStamp(form)
          ? `<!-- Pied de page : Signature & Cachet -->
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

      <!-- Message d'état + Mentions légales -->
      <div style="margin-top:4px;padding:3px 7px;border-radius:5px;background-color:${statusMeta.bgColor};border:1px solid ${statusMeta.borderColor};color:${statusMeta.textColor};font-size:10.5px;font-weight:700;text-align:center;line-height:1.25;">
        ${escapeHtml(statusMeta.footerMessage)}
      </div>

      <div style="margin-top:3px;font-size:9px;line-height:1.28;color:#6B5E4F;text-align:center;">
        ${
          (form.customFooterText ?? '').trim()
            ? escapeHtml((form.customFooterText ?? '').trim()).replace(/\n/g, '<br/>')
            : `<strong>CHREOL EMPIRE SARL</strong> — Douala, Cameroun · send.chreolempire.com<br/>
        Ce document atteste de l'encaissement des fonds et du montant net à envoyer. Il ne constitue pas une facture fiscale.`
        }
      </div>
    </div>
  `;
}
