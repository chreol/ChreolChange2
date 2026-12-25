import { escapeHtml, type OrderContext } from './taxonomy.ts';
import { detailTable, premiumEmail, statusBanner } from '../_shared/premiumEmail.ts';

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
  const beneficiaryLabel =
    ctx.service_categorie === 'PAYPAL'
      ? 'Compte bénéficiaire'
      : ctx.service_categorie === 'VIREMENT_B2B'
        ? 'Bénéficiaire'
        : 'Bénéficiaire';
  const beneficiaryValue =
    ctx.service_categorie === 'PAYPAL'
      ? escapeHtml(ctx.beneficiaire_tel || ctx.beneficiaire_nom)
      : ctx.beneficiaire_tel
        ? `${escapeHtml(ctx.beneficiaire_nom)} · ${escapeHtml(ctx.beneficiaire_tel)}`
        : escapeHtml(ctx.beneficiaire_nom);

  return premiumEmail({
    title: `Suivi commande ${ctx.numero}`,
    preheader: `Commande ${ctx.numero} : ${ctx.statut_lib}.`,
    kicker: 'Suivi de commande',
    heading: `Commande ${ctx.numero}`,
    introHtml: `Bonjour <strong>${escapeHtml(ctx.client_nom)}</strong>, voici l’état actuel de votre opération. Conservez ce numéro pour tout échange avec notre équipe.`,
    bodyHtml: `
      ${statusBanner(ctx.statut_lib, st.bg, st.border, st.text)}
      ${detailTable([
        { label: 'Client', value: `${escapeHtml(ctx.client_nom)} · ${escapeHtml(ctx.client_tel)}` },
        { label: 'Service', value: escapeHtml(ctx.service_lib) },
        { label: beneficiaryLabel, value: beneficiaryValue },
        ...(ctx.service_categorie === 'VIREMENT_B2B' && ctx.beneficiaire_tel
          ? [{ label: 'IBAN / Compte', value: escapeHtml(ctx.beneficiaire_tel) }]
          : []),
        { label: vocab.amountLabel, value: escapeHtml(ctx.montant_envoye_lib), emphasize: true },
        { label: vocab.commissionLabel, value: escapeHtml(ctx.commission_lib) },
        { label: 'Net à recevoir', value: escapeHtml(ctx.net_recevoir_lib), emphasize: true },
        ...(ctx.notes ? [{ label: 'Paiement / notes', value: escapeHtml(ctx.notes) }] : []),
      ])}
      <p style="margin:14px 0 0 0;font-size:13px;line-height:1.6;color:#6B5E4F;">Le suivi en direct affiche le statut, les montants et les prochaines étapes de cette commande.</p>
    `,
    cta: { href: ctx.tracking_url, label: 'Suivre ma commande' },
    secondaryLinks: [{ href: 'https://send.chreolempire.com/client', label: 'Ouvrir mon espace client' }],
  });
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
    ctx.notes ? `💳 <b>Paiement / notes :</b> ${escapeHtml(ctx.notes)}` : '',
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
