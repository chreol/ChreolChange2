import { escapeHtml, type OrderContext } from './taxonomy.ts';

export interface TelegramMessagePayload {
  text: string;
  parse_mode: 'HTML';
  reply_markup: {
    inline_keyboard: Array<Array<{ text: string; url: string }>>;
  };
}

function getVocabularyByCategory(ctx: OrderContext): {
  amountLabel: string;
  commissionLabel: string;
  beneficiaryLineHtml: string;
  beneficiaryLineTg: string;
} {
  const benName = escapeHtml(ctx.beneficiaire_nom);
  const benContact = escapeHtml(ctx.beneficiaire_tel);

  if (ctx.service_categorie === 'RETRAIT') {
    return {
      amountLabel: 'Montant demandé',
      commissionLabel: 'Frais / Commission',
      beneficiaryLineHtml: ctx.beneficiaire_tel
        ? `<div><strong>Bénéficiaire :</strong> ${benName} · ${benContact}</div>`
        : `<div><strong>Bénéficiaire :</strong> ${benName}</div>`,
      beneficiaryLineTg: ctx.beneficiaire_tel
        ? `🏦 <b>Bénéficiaire :</b> ${benName} · ${benContact}`
        : `🏦 <b>Bénéficiaire :</b> ${benName}`,
    };
  }

  if (ctx.service_categorie === 'PAYPAL') {
    const account = benContact || benName;
    return {
      amountLabel: 'Montant envoyé',
      commissionLabel: 'Commission',
      beneficiaryLineHtml: `<div><strong>Compte / Email bénéficiaire :</strong> ${account}</div>`,
      beneficiaryLineTg: `📧 <b>Bénéficiaire :</b> ${account}`,
    };
  }

  if (ctx.service_categorie === 'VIREMENT_B2B') {
    const ibanLineHtml = ctx.beneficiaire_tel
      ? `<div><strong>IBAN / Compte :</strong> ${benContact}</div>`
      : '';
    const ibanLineTg = ctx.beneficiaire_tel
      ? `\n🔢 <b>IBAN / Compte :</b> <code>${benContact}</code>`
      : '';
    return {
      amountLabel: 'Montant envoyé',
      commissionLabel: 'Commission',
      beneficiaryLineHtml: `<div><strong>Bénéficiaire :</strong> ${benName}</div>${ibanLineHtml}`,
      beneficiaryLineTg: `🏢 <b>Bénéficiaire :</b> ${benName}${ibanLineTg}`,
    };
  }

  return {
    amountLabel: 'Montant envoyé / déposé',
    commissionLabel: 'Commission',
    beneficiaryLineHtml: ctx.beneficiaire_tel
      ? `<div><strong>Bénéficiaire :</strong> ${benName} · ${benContact}</div>`
      : `<div><strong>Bénéficiaire :</strong> ${benName}</div>`,
    beneficiaryLineTg: ctx.beneficiaire_tel
      ? `🏦 <b>Bénéficiaire :</b> ${benName} · ${benContact}`
      : `🏦 <b>Bénéficiaire :</b> ${benName}`,
  };
}

/**
 * Génère l'email HTML complet aligné sur le prototype CHREOL EMPIRE TRANSFERT.
 */
export function buildOrderEmailHtml(ctx: OrderContext): string {
  const st = ctx.statut_style;
  const vocab = getVocabularyByCategory(ctx);

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Suivi commande ${escapeHtml(ctx.numero)}</title>
</head>
<body style="margin:0; padding:24px 12px; background-color:#0F0F0F; font-family:Arial, Helvetica, sans-serif;">

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
    <tr>
      <td align="center">

        <!-- Carte principale -->
        <table role="presentation" width="100%" style="max-width:520px; background-color:#FDF8EE; border:1px solid #D8C3A5; border-radius:12px; overflow:hidden;" cellspacing="0" cellpadding="0" border="0">

          <!-- En-tête -->
          <tr>
            <td style="padding:22px 24px 14px; border-bottom:1px dashed #C9A86A;">
              <div style="font-size:19px; font-weight:bold; color:#7A3E10; letter-spacing:0.4px;">
                CHREOL EMPIRE TRANSFERT
              </div>
              <div style="margin-top:4px; font-size:12px; font-style:italic; color:#666666;">
                Suivi de votre commande en temps réel
              </div>
            </td>
          </tr>

          <!-- Corps -->
          <tr>
            <td style="padding:20px 24px 26px;">

              <!-- Badge statut -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="center" style="background-color:${escapeHtml(st.bg)}; border:1px solid ${escapeHtml(st.border)}; border-radius:7px; padding:11px 12px; font-size:13px; font-weight:bold; color:${escapeHtml(st.text)}; letter-spacing:0.6px;">
                    ${escapeHtml(ctx.statut_lib)}
                  </td>
                </tr>
              </table>

              <!-- Numéro de commande -->
              <div style="margin-top:18px; font-size:11px; font-weight:bold; color:#555555; text-transform:uppercase; letter-spacing:0.5px;">
                COMMANDE N°
              </div>
              <div style="margin-top:4px; margin-bottom:16px; font-size:19px; font-weight:bold; color:#111111;">
                ${escapeHtml(ctx.numero)}
              </div>

              <!-- Bloc détails -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#FFFFFF; border:1px solid #E5D5B5; border-radius:8px;">
                <tr>
                  <td style="padding:16px 18px; font-size:13px; color:#222222; line-height:1.9;">
                    <div><strong>Client :</strong> ${escapeHtml(ctx.client_nom)} (${escapeHtml(ctx.client_tel)})</div>
                    <div><strong>Service :</strong> ${escapeHtml(ctx.service_lib)}</div>
                    ${vocab.beneficiaryLineHtml}
                    <div><strong>${escapeHtml(vocab.amountLabel)} :</strong> ${escapeHtml(ctx.montant_envoye_lib)}</div>
                    <div><strong>${escapeHtml(vocab.commissionLabel)} :</strong> ${escapeHtml(ctx.commission_lib)}</div>
                    <div><strong>Net à recevoir :</strong>
                      <span style="color:#0A6E4D; font-weight:bold;">${escapeHtml(ctx.net_recevoir_lib)}</span>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- CTA -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:24px;">
                <tr>
                  <td align="center">
                    <a href="${escapeHtml(ctx.tracking_url)}"
                       style="display:inline-block; background-color:#B5832B; color:#111111; font-size:14px; font-weight:bold; text-decoration:none; padding:13px 28px; border-radius:8px;">
                      Suivre ma commande en direct
                    </a>
                  </td>
                </tr>
              </table>

            </td>
          </tr>

          <!-- Pied de page -->
          <tr>
            <td align="center" style="background-color:#E9DCC2; padding:12px 16px; font-size:11px; color:#555555;">
              CHREOL EMPIRE SARL —
              <a href="https://send.chreolempire.com" style="color:#1A5FB4; text-decoration:underline;">
                send.chreolempire.com
              </a>
              · Douala / Yaoundé / Athènes
            </td>
          </tr>

        </table>
        <!-- /Carte principale -->

      </td>
    </tr>
  </table>

</body>
</html>`;
}

/**
 * Génère le message Telegram HTML (`parse_mode="HTML"`) + bouton inline de suivi.
 */
export function buildOrderTelegramPayload(
  ctx: OrderContext,
  isStatusUpdate = false,
): TelegramMessagePayload {
  const vocab = getVocabularyByCategory(ctx);
  const title = isStatusUpdate
    ? '🔄 <b>STATUT COMMANDE MIS À JOUR</b>'
    : '🛒 <b>NOUVELLE COMMANDE CLIENT</b>';

  const text = [
    title,
    '',
    `<b>N° :</b> <code>${escapeHtml(ctx.numero)}</code>`,
    `<b>Statut :</b> ⏳ ${escapeHtml(ctx.statut_lib)}`,
    '',
    '<blockquote>',
    `👤 <b>Client :</b> ${escapeHtml(ctx.client_nom)} (${escapeHtml(ctx.client_tel)})`,
    `${ctx.service_icone} <b>Service :</b> ${escapeHtml(ctx.service_lib)}`,
    vocab.beneficiaryLineTg,
    `💶 <b>${escapeHtml(vocab.amountLabel)} :</b> ${escapeHtml(ctx.montant_envoye_lib)}`,
    `🧾 <b>${escapeHtml(vocab.commissionLabel)} :</b> ${escapeHtml(ctx.commission_lib)}`,
    `✅ <b>Net à recevoir :</b> <b>${escapeHtml(ctx.net_recevoir_lib)}</b>`,
    '</blockquote>',
    '',
    `🔗 <a href="${escapeHtml(ctx.tracking_url)}">Suivre la commande en direct</a>`,
  ].join('\n');

  return {
    text,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: '📦 Suivre ma commande en direct',
            url: ctx.tracking_url,
          },
        ],
      ],
    },
  };
}
