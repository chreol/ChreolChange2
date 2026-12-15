// Builder HTML Email transactionnel CHREOL EMPIRE TRANSFERT
// Largeur fixe 600px, tables + CSS inline uniquement (compatible Gmail / Outlook / Apple Mail)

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

  const logoBlock = assets.logoUrl
    ? `<img src="${esc(assets.logoUrl)}" alt="CHREOL EMPIRE" width="48" height="48" style="display:block;width:48px;height:48px;object-fit:contain;border-radius:8px;background-color:#171310;border:1px solid #C59A4A;padding:3px;" />`
    : `<div style="width:48px;height:48px;line-height:48px;text-align:center;border-radius:8px;background-color:#171310;border:1px solid #C59A4A;color:#C59A4A;font-weight:900;font-size:16px;">CE</div>`;

  const signatureBlock = assets.signatureUrl
    ? `<img src="${esc(assets.signatureUrl)}" alt="Signature opérateur" height="38" style="display:block;height:38px;width:auto;object-fit:contain;" />`
    : `<div style="font-size:11px;font-style:italic;color:#171310;font-weight:700;border-bottom:1px solid #C59A4A;padding-bottom:3px;display:inline-block;">${esc(receipt.operator_name)}</div>`;

  const cachetBlock = assets.cachetUrl
    ? `<img src="${esc(assets.cachetUrl)}" alt="Cachet officiel CHREOL EMPIRE" width="66" height="66" style="display:block;width:66px;height:66px;object-fit:contain;margin-left:auto;" />`
    : `<div style="display:inline-block;padding:6px 10px;border:1.5px solid #92400E;border-radius:6px;font-size:9px;font-weight:800;color:#92400E;letter-spacing:0.06em;text-transform:uppercase;">CHREOL EMPIRE · CERTIFIÉ</div>`;

  const ctaBlock = signedPdfUrl
    ? `
      <tr>
        <td align="center" style="padding:18px 0 8px 0;">
          <a href="${esc(signedPdfUrl)}" target="_blank" style="display:inline-block;padding:12px 24px;background-color:#C59A4A;color:#171310;text-decoration:none;font-size:14px;font-weight:800;border-radius:8px;letter-spacing:0.02em;">
            Télécharger le reçu (PDF)
          </a>
        </td>
      </tr>
    `
    : '';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Reçu ${esc(receipt.receipt_number)} — CHREOL EMPIRE TRANSFERT</title>
</head>
<body style="margin:0;padding:0;background-color:#171310;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#171310;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#FAF6EE;border:2px solid #C59A4A;border-radius:12px;overflow:hidden;">
          <!-- En-tête -->
          <tr>
            <td style="padding:20px 24px 14px 24px;background-color:#FAF6EE;border-bottom:1px dashed #C59A4A;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td width="56" style="vertical-align:middle;">
                    ${logoBlock}
                  </td>
                  <td style="padding-left:12px;vertical-align:middle;">
                    <div style="font-size:16px;font-weight:900;letter-spacing:0.06em;color:#92400E;">CHREOL EMPIRE TRANSFERT</div>
                    <div style="font-size:12px;font-style:italic;color:#6B5E4F;margin-top:2px;">L'euro part d'ici. Le CFA arrive là-bas.</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Bandeau Statut -->
          <tr>
            <td style="padding:14px 24px 0 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${st.bg};border:1.5px solid ${st.border};border-radius:8px;">
                <tr>
                  <td align="center" style="padding:9px 12px;font-size:12px;font-weight:800;letter-spacing:0.05em;color:${st.text};text-transform:uppercase;">
                    ${esc(st.label)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Numéro de reçu & Date -->
          <tr>
            <td style="padding:16px 24px 10px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.08em;color:#6B5E4F;font-weight:700;">Reçu officiel N°</div>
                    <div style="font-size:16px;font-weight:800;color:#171310;margin-top:2px;">${esc(receipt.receipt_number)}</div>
                  </td>
                  <td align="right">
                    <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.08em;color:#6B5E4F;font-weight:700;">Date d'émission</div>
                    <div style="font-size:12px;font-weight:600;color:#171310;margin-top:2px;">${esc(fmtDateFr(receipt.created_at))}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Traçabilité -->
          <tr>
            <td style="padding:6px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F3EBDC;border:1px solid #D9C398;border-radius:8px;">
                <tr>
                  <td style="padding:12px 14px;">
                    <div style="font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#92400E;margin-bottom:6px;">Traçabilité &amp; Expéditeur</div>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      ${renderRow('Service exécutant', esc(receipt.service_executant), true)}
                      ${renderRow('Type d’opération', esc(canalLabel), true)}
                      ${issuingBank ? renderRow('Banque émettrice', esc(issuingBank)) : ''}
                      ${txNumber ? renderRow('N° Transaction', esc(txNumber), true) : ''}
                      ${renderRow('Opérateur', esc(receipt.operator_name))}
                      ${renderRow('Expéditeur', esc(receipt.sender_name || '—'))}
                      ${renderRow('WhatsApp client', esc(receipt.sender_phone))}
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Bénéficiaire & Montants -->
          <tr>
            <td style="padding:8px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#FFFFFF;border:1px solid #D9C398;border-radius:8px;">
                <tr>
                  <td style="padding:12px 14px;">
                    <div style="font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#92400E;margin-bottom:6px;">Bénéficiaire &amp; Montants</div>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      ${renderRow('Bénéficiaire', esc(beneficiary.name), true)}
                      ${renderRow(beneficiary.detailLabel, esc(beneficiary.detailValue))}
                      <tr><td colspan="2" style="padding:6px 0;"><div style="border-top:1px dashed #C59A4A;"></div></td></tr>
                      ${renderRow('Montant encaissé', fmtEur(receipt.amount_eur), true)}
                      ${renderRow('Tranches de 100 €', `${tranches} tranche(s)`)}
                      ${renderRow('Commission', fmtEur(receipt.commission))}
                      <tr><td colspan="2" style="padding:8px 0 4px 0;"><div style="border-top:1.5px solid #C59A4A;"></div></td></tr>
                      <tr>
                        <td style="padding:4px 0;font-size:13px;font-weight:800;text-transform:uppercase;color:#171310;">Montant Net à envoyer</td>
                        <td align="right" style="padding:4px 0;font-size:20px;font-weight:900;color:#171310;">${esc(netDisplay)}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Bouton CTA PDF -->
          ${ctaBlock}

          <!-- Pied de page : Signature & Cachet -->
          <tr>
            <td style="padding:14px 24px 10px 24px;border-top:1px dashed #C59A4A;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:bottom;">
                    <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:#6B5E4F;margin-bottom:4px;">Signature opérateur</div>
                    ${signatureBlock}
                  </td>
                  <td align="right" style="vertical-align:bottom;">
                    ${cachetBlock}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Mentions légales -->
          <tr>
            <td align="center" style="padding:10px 24px 20px 24px;background-color:#E8D8B8;font-size:10.5px;line-height:1.45;color:#6B5E4F;">
              <strong style="color:#171310;">CHREOL EMPIRE SARL</strong> — Douala / Yaoundé, Cameroun ·
              <a href="https://send.chreolempire.com" style="color:#92400E;text-decoration:none;font-weight:700;">send.chreolempire.com</a><br />
              Code de contrôle : <strong style="color:#171310;">${esc(receipt.control_code)}</strong><br />
              Ce document atteste de l'encaissement des fonds et du montant net à envoyer. Il ne constitue pas une facture fiscale.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
