// Builder HTML Email transactionnel CHREOL EMPIRE TRANSFERT
// Largeur fixe 600px, tables + CSS inline uniquement (compatible Gmail / Outlook / Apple Mail)

import { detailTable, premiumEmail, statusBanner } from '../_shared/premiumEmail.ts';

export interface EmailTemplateReceipt {
  receipt_number: string;
  status: string;
  service_executant: string;
  canal: string;
  amount_eur: number;
  tranches?: number;
  commission: number;
  net_amount: number;
  net_amount_fcfa: number | null;
  recipient_data: Record<string, unknown>;
  sender_name: string | null;
  sender_phone: string;
  operator_name: string;
  control_code: string;
  created_at: string;
}

export interface EmailTemplateAssets {
  logoUrl: string | null;
  cachetUrl: string | null;
  signatureUrl: string | null;
}

interface StatusStyle {
  bg: string;
  border: string;
  text: string;
  label: string;
}

const STATUS_STYLES: Record<string, StatusStyle> = {
  ENCAISSE: {
    bg: '#FEF3C7',
    border: '#C59A4A',
    text: '#92400E',
    label: "ENCAISSÉ — EN ATTENTE D'ENVOI",
  },
  EN_COURS: {
    bg: '#DBEAFE',
    border: '#3B82F6',
    text: '#1E40AF',
    label: 'EN COURS DE TRAITEMENT',
  },
  ENVOYE: {
    bg: '#D1FAE5',
    border: '#10B981',
    text: '#065F46',
    label: 'ENVOYÉ AU BÉNÉFICIAIRE',
  },
  ANNULE: {
    bg: '#FEE2E2',
    border: '#EF4444',
    text: '#991B1B',
    label: 'ANNULÉ — REMBOURSÉ',
  },
};

function esc(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtEur(val: number): string {
  return `${Number(val || 0).toFixed(2).replace('.', ',')} €`;
}

function fmtDateFr(iso: string): string {
  try {
    const d = new Date(iso);
    const date = d.toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const time = d.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${date} à ${time}`;
  } catch {
    return iso;
  }
}

function getCanalLabel(canal: string): string {
  if (canal === 'mobile_money') return 'Mobile Money';
  if (canal === 'virement') return 'Virement Bancaire';
  if (canal === 'paypal') return 'PayPal';
  return canal;
}

function maskIban(iban: string): string {
  const clean = iban.replace(/\s+/g, '').toUpperCase();
  if (clean.length <= 8) return clean || '—';
  return `${clean.slice(0, 4)} **** **** ${clean.slice(-4)}`;
}

function getBeneficiaryDetails(receipt: EmailTemplateReceipt): {
  name: string;
  detailLabel: string;
  detailValue: string;
} {
  const data = receipt.recipient_data ?? {};
  const form = (data.form as Record<string, unknown> | undefined) ?? data;

  if (receipt.canal === 'mobile_money') {
    const country = String(form.mmCountry ?? '');
    const op = String(form.mmOperator ?? '');
    const phone = String(form.mmRecipientPhone ?? '—');
    return {
      name: String(form.mmRecipientName ?? data.recipientDisplayName ?? '—'),
      detailLabel: 'Mobile Money',
      detailValue: `${phone}${op ? ` (${op})` : ''}${country ? ` · ${country}` : ''}`,
    };
  }

  if (receipt.canal === 'virement') {
    const iban = maskIban(String(form.virIban ?? ''));
    const bic = String(form.virBic ?? '').toUpperCase();
    return {
      name: String(form.virRecipientName ?? data.recipientDisplayName ?? '—'),
      detailLabel: 'IBAN / BIC',
      detailValue: `${iban}${bic ? ` · ${bic}` : ''}`,
    };
  }

  return {
    name: String(form.ppRecipientName || data.recipientDisplayName || '—'),
    detailLabel: 'Compte PayPal',
    detailValue: String(form.ppIdentifierValue ?? '—'),
  };
}

function renderRow(label: string, value: string, bold = false): string {
  return `
    <tr>
      <td style="padding:4px 0;font-size:13px;color:#6B5E4F;vertical-align:top;">${esc(label)}</td>
      <td align="right" style="padding:4px 0;font-size:13px;color:#171310;font-weight:${bold ? '700' : '600'};vertical-align:top;">${value}</td>
    </tr>
  `;
}

export function buildReceiptEmailHtml(
  receipt: EmailTemplateReceipt,
  assets: EmailTemplateAssets,
  signedPdfUrl: string | null
): string {
  const st = STATUS_STYLES[receipt.status] ?? STATUS_STYLES.ENCAISSE;
  const canalLabel = getCanalLabel(receipt.canal);
  const beneficiary = getBeneficiaryDetails(receipt);
  const data = receipt.recipient_data ?? {};
  const form = (data.form as Record<string, unknown> | undefined) ?? {};
  const breakdown = (data.breakdown as Record<string, unknown> | undefined) ?? {};

  const tranches = Number(receipt.tranches ?? breakdown.tranches ?? Math.ceil(Number(receipt.amount_eur) / 100));
  const netDisplay =
    receipt.canal === 'mobile_money' && receipt.net_amount_fcfa !== null
      ? `${Number(receipt.net_amount_fcfa).toLocaleString('fr-FR')} FCFA`
      : fmtEur(receipt.net_amount);

  const txNumber = String(form.transactionNumber ?? '').trim();
  const issuingBank = String(form.issuingBank ?? '').trim();

  const signatureBlock = assets.signatureUrl
    ? `<img src="${esc(assets.signatureUrl)}" alt="Signature opérateur" height="38" style="display:block;height:38px;width:auto;object-fit:contain;" />`
    : `<div style="font-size:11px;font-style:italic;color:#171310;font-weight:700;border-bottom:1px solid #C59A4A;padding-bottom:3px;display:inline-block;">${esc(receipt.operator_name)}</div>`;

  const cachetBlock = assets.cachetUrl
    ? `<img src="${esc(assets.cachetUrl)}" alt="Cachet officiel CHREOL EMPIRE" width="66" height="66" style="display:block;width:66px;height:66px;object-fit:contain;margin-left:auto;" />`
    : `<div style="display:inline-block;padding:6px 10px;border:1.5px solid #92400E;border-radius:6px;font-size:9px;font-weight:800;color:#92400E;letter-spacing:0.06em;text-transform:uppercase;">CHREOL EMPIRE · CERTIFIÉ</div>`;

  return premiumEmail({
    title: `Reçu ${receipt.receipt_number}`,
    preheader: `Reçu ${receipt.receipt_number} : ${st.label}.`,
    kicker: 'Reçu officiel',
    heading: `Reçu ${receipt.receipt_number}`,
    introHtml: `Ce reçu confirme l’opération du <strong>${esc(fmtDateFr(receipt.created_at))}</strong>. Le code de contrôle permet de vérifier le document.`,
    logoUrl: assets.logoUrl,
    bodyHtml: `
      ${statusBanner(st.label, st.bg, st.border, st.text)}
      ${detailTable([
        { label: 'Service exécutant', value: esc(receipt.service_executant), emphasize: true },
        { label: 'Type d’opération', value: esc(canalLabel) },
        ...(issuingBank ? [{ label: 'Banque émettrice', value: esc(issuingBank) }] : []),
        ...(txNumber ? [{ label: 'N° de transaction', value: esc(txNumber), emphasize: true }] : []),
        { label: 'Opérateur', value: esc(receipt.operator_name) },
        { label: 'Expéditeur', value: esc(receipt.sender_name || '—') },
        { label: 'WhatsApp client', value: esc(receipt.sender_phone) },
        { label: 'Bénéficiaire', value: esc(beneficiary.name), emphasize: true },
        { label: beneficiary.detailLabel, value: esc(beneficiary.detailValue) },
        { label: 'Montant encaissé', value: fmtEur(receipt.amount_eur), emphasize: true },
        { label: 'Tranches de 100 €', value: `${tranches} tranche(s)` },
        { label: 'Commission', value: fmtEur(receipt.commission) },
        { label: 'Net à envoyer', value: esc(netDisplay), emphasize: true },
        { label: 'Code de contrôle', value: esc(receipt.control_code), emphasize: true },
      ])}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;">
        <tr>
          <td style="vertical-align:bottom;">
            <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:#6B5E4F;margin-bottom:4px;">Signature opérateur</div>
            ${signatureBlock}
          </td>
          <td align="right" style="vertical-align:bottom;">${cachetBlock}</td>
        </tr>
      </table>
      <p style="margin:14px 0 0 0;font-size:12px;line-height:1.55;color:#6B5E4F;">Ce document atteste de l’encaissement des fonds et du montant net à envoyer. Il ne constitue pas une facture fiscale.</p>
    `,
    cta: signedPdfUrl ? { href: signedPdfUrl, label: 'Télécharger le reçu PDF' } : undefined,
    audience: 'client',
  });
}
