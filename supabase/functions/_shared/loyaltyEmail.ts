import { EMAIL_BRAND, escEmail } from './premiumEmail.ts';
import { loyaltyCardStatusLabel, type LoyaltyCardRow } from './loyaltyCard.ts';

const POINTS_PER_EURO = 100;

export function loyaltyQrPayload(card: Pick<LoyaltyCardRow, 'card_number' | 'created_at' | 'first_name' | 'last_name' | 'phone' | 'email'>): string {
  return JSON.stringify({
    carte: card.card_number,
    inscription: card.created_at,
    prenom: card.first_name,
    nom: card.last_name,
    telephone: card.phone,
    email: card.email,
  });
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return date.toLocaleDateString('fr-FR', { timeZone: 'Africa/Douala' });
  } catch {
    return date.toISOString().slice(0, 10).split('-').reverse().join('/');
  }
}

function euroValue(points: number): string {
  return `${(points / POINTS_PER_EURO).toFixed(2)} €`;
}

function visitFooter(): string {
  return `
    <a href="${EMAIL_BRAND.clientUrl}" style="color:#92400E;font-weight:700;text-decoration:none;">Espace client</a>
    &nbsp;·&nbsp;
    <a href="${EMAIL_BRAND.orderUrl}" style="color:#92400E;font-weight:700;text-decoration:none;">Passer une commande</a>
    &nbsp;·&nbsp;
    <a href="${EMAIL_BRAND.clientUrl}" style="color:#92400E;font-weight:700;text-decoration:none;">Fidélité</a>
    &nbsp;·&nbsp;
    <a href="${EMAIL_BRAND.siteUrl}" style="color:#92400E;font-weight:700;text-decoration:none;">Site</a>
  `;
}

function contactFooter(): string {
  return `
    <strong style="color:#F4E4C4;">CHREOL EMPIRE SARL</strong> · 7j/7, 8h à 22h<br />
    Athènes : Restaurant Pakistanais, Tenedou 4, Platia Amerikis, 11252 —
    <a href="${EMAIL_BRAND.waAthens}" style="color:#C59A4A;text-decoration:none;font-weight:700;">${EMAIL_BRAND.phoneAthens}</a><br />
    Yaoundé : Ekier, dernier poteau —
    <a href="${EMAIL_BRAND.waYaounde}" style="color:#C59A4A;text-decoration:none;font-weight:700;">${EMAIL_BRAND.phoneYaounde}</a><br />
    Douala : Vallée 3 Boutiques, Deido. Rendez-vous obligatoire avant de vous déplacer.<br />
    Merci de privilégier les messages écrits. Cet email est envoyé automatiquement.
  `;
}

function membershipCard(card: LoyaltyCardRow, qrSrc: string, memberNumber?: number | null): string {
  const qrCell = qrSrc
    ? `<img src="${escEmail(qrSrc)}" width="105" height="105" alt="QR code de la carte ${escEmail(card.card_number)}" style="display:block;width:105px;height:105px;border:0;" />`
    : `<div style="width:105px;height:105px;line-height:105px;text-align:center;font-size:11px;font-weight:700;color:#171310;">${escEmail(card.card_number)}</div>`;
  const accountLine = memberNumber
    ? `<div style="font-size:11px;color:#C59A4A;margin-top:4px;">Compte #${escEmail(memberNumber)}</div>`
    : '';

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#171310;border:1px solid #C59A4A;border-radius:12px;">
      <tr>
        <td style="padding:26px 22px 18px 22px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="vertical-align:middle;">
                <div style="font-size:16px;font-weight:800;letter-spacing:0.08em;color:#F4E4C4;">CHREOL EMPIRE</div>
                <div style="font-size:10px;letter-spacing:0.12em;color:#C59A4A;margin-top:4px;">CARTE DE FIDÉLITÉ</div>
              </td>
              <td align="right" style="vertical-align:middle;font-size:22px;color:#C59A4A;">★</td>
            </tr>
          </table>
          <div style="height:1px;background-color:#6B5428;margin:18px 0;"></div>
          <div style="font-size:10px;letter-spacing:0.12em;color:#C59A4A;">TITULAIRE</div>
          <div style="font-size:20px;font-weight:800;color:#FFFFFF;margin:6px 0 16px 0;">${escEmail(card.full_name)}</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td valign="top">
                <div style="font-size:10px;letter-spacing:0.08em;color:#C59A4A;">NUMÉRO DE CARTE</div>
                <div style="font-size:18px;font-weight:800;letter-spacing:0.04em;color:#F4E4C4;margin-top:4px;">${escEmail(card.card_number)}</div>
                ${accountLine}
                <div style="font-size:10px;letter-spacing:0.08em;color:#C59A4A;margin-top:16px;">STATUT</div>
                <div style="font-size:14px;font-weight:800;color:#FFFFFF;margin-top:4px;">${escEmail(loyaltyCardStatusLabel(card))}</div>
                <div style="font-size:10px;letter-spacing:0.08em;color:#C59A4A;margin-top:16px;">SOLDE</div>
                <div style="font-size:16px;font-weight:800;color:#FFFFFF;margin-top:4px;">${escEmail(card.points_balance)} points</div>
                <div style="font-size:12px;color:#E4D3B4;margin-top:3px;">${escEmail(euroValue(card.points_balance))} de frais offerts</div>
              </td>
              <td align="right" valign="top" width="125">
                <table role="presentation" cellpadding="0" cellspacing="0" style="background-color:#FFFFFF;border-radius:8px;">
                  <tr><td style="padding:8px;">${qrCell}</td></tr>
                </table>
                <div style="font-size:10px;color:#E4D3B4;text-align:center;margin-top:8px;">SCANNEZ-MOI</div>
              </td>
            </tr>
          </table>
          <div style="height:1px;background-color:#6B5428;margin:18px 0 12px 0;"></div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="font-size:10px;letter-spacing:0.08em;color:#C59A4A;">DATE D’ADHÉSION</td>
              <td align="right" style="font-size:12px;color:#FFFFFF;">${escEmail(formatDate(card.created_at))}</td>
            </tr>
            <tr>
              <td style="font-size:10px;letter-spacing:0.08em;color:#C59A4A;padding-top:8px;">TÉLÉPHONE</td>
              <td align="right" style="font-size:12px;color:#FFFFFF;padding-top:8px;">${escEmail(card.phone)}</td>
            </tr>
            <tr>
              <td style="font-size:10px;letter-spacing:0.08em;color:#C59A4A;padding-top:8px;">EMAIL</td>
              <td align="right" style="font-size:12px;color:#FFFFFF;padding-top:8px;">${escEmail(card.email)}</td>
            </tr>
          </table>
          <div style="font-size:11px;line-height:1.6;color:#C9BBA6;margin-top:16px;">Cette carte est personnelle et rattachée à votre compte CHREOL EMPIRE.</div>
        </td>
      </tr>
    </table>`;
}

export function buildLoyaltyWelcomeEmail(input: {
  card: LoyaltyCardRow;
  qrSrc: string;
  memberNumber?: number | null;
  reminder?: boolean;
}): string {
  const card = input.card;
  const title = input.reminder ? `Rappel de votre carte ${card.card_number}` : `Bienvenue, votre carte ${card.card_number}`;
  const heading = input.reminder ? 'Rappel de votre carte de fidélité' : 'Bienvenue dans notre Empire.';
  const intro = input.reminder
    ? `Bonjour <strong>${escEmail(card.full_name)}</strong>, voici le rappel de votre carte de fidélité. Le solde affiché est celui enregistré au moment de l’envoi.`
    : `Bonjour <strong>${escEmail(card.full_name)}</strong>, votre inscription est confirmée. Votre compte client et votre carte de fidélité sont actifs.`;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escEmail(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#171310;font-family:Arial,Helvetica,sans-serif;color:#171310;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Votre carte de fidélité ${escEmail(card.card_number)} est activée. Solde : ${escEmail(card.points_balance)} points.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#171310;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#FAF6EE;border:1px solid #C59A4A;border-radius:14px;overflow:hidden;">
          <tr>
            <td align="center" style="background-color:#171310;padding:28px 24px 24px 24px;">
              <img src="${EMAIL_BRAND.logoUrl}" alt="CHREOL EMPIRE" width="56" height="56" style="display:block;width:56px;height:56px;object-fit:contain;border:0;margin:0 auto 12px auto;" />
              <div style="font-size:18px;font-weight:800;letter-spacing:0.12em;color:#F4E4C4;">CHREOL EMPIRE</div>
              <div style="font-size:10px;letter-spacing:0.18em;color:#C59A4A;margin-top:6px;">TRANSFER · FIDÉLITÉ</div>
              <div style="width:56px;height:2px;background-color:#C59A4A;margin:16px auto;"></div>
              <div style="font-size:11px;letter-spacing:0.14em;color:#C59A4A;">PROGRAMME DE FIDÉLITÉ</div>
              <div style="font-size:26px;line-height:1.3;font-weight:800;color:#FFFFFF;margin:14px 0 8px 0;">${escEmail(heading)}</div>
              <div style="font-size:13px;color:#E4D3B4;">Votre fidélité est suivie sur votre carte membre.</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 24px 8px 24px;font-size:14px;line-height:1.7;color:#3F342C;">
              <p style="margin:0 0 12px 0;">${intro}</p>
              <p style="margin:0;">Conservez le numéro de carte : il sert au suivi, au parrainage et à la récupération du compte.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 20px 8px 20px;">${membershipCard(card, input.qrSrc, input.memberNumber)}</td>
          </tr>
          <tr>
            <td style="padding:18px 24px 8px 24px;">
              <div style="font-size:18px;font-weight:800;color:#171310;text-align:center;">Votre fidélité est récompensée.</div>
              <div style="font-size:13px;line-height:1.7;color:#6B5E4F;text-align:center;margin-top:8px;">Chaque euro réellement envoyé, hors commission, ajoute 1 point. 100 points offrent 1 € de frais.</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;background-color:#FFFFFF;border:1px solid #E4D3B4;border-radius:10px;">
                <tr>
                  <td style="padding:14px 16px;font-size:13px;line-height:1.8;color:#3F342C;">
                    <strong style="color:#171310;">Vos avantages</strong><br />
                    1 point par euro envoyé<br />
                    100 points = 1 € de frais offerts<br />
                    Parrainage : +25 points après un transfert payé d’au moins 50 €<br />
                    Solde et historique consultables dans l’espace client
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:18px 24px 10px 24px;">
              <a href="${EMAIL_BRAND.clientUrl}" style="display:inline-block;padding:13px 26px;background-color:#C59A4A;color:#171310;text-decoration:none;font-size:13px;font-weight:800;border-radius:8px;letter-spacing:0.04em;">ACCÉDER À MON ESPACE FIDÉLITÉ</a>
              <div style="font-size:12px;color:#6B5E4F;margin-top:12px;">Conservez cet email pour retrouver votre confirmation d’adhésion.</div>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 24px 18px 24px;">
              <div style="border-top:1px solid #E4D3B4;padding-top:14px;font-size:12px;line-height:1.7;color:#6B5E4F;">
                <strong style="color:#171310;">Vos accès</strong><br />
                ${visitFooter()}
              </div>
            </td>
          </tr>
          <tr>
            <td style="background-color:#171310;padding:18px 24px 22px 24px;font-size:11px;line-height:1.7;color:#C9BBA6;">
              ${contactFooter()}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

const MOVEMENT_LABELS: Record<string, string> = {
  EARN: 'Points gagnés sur un transfert payé',
  REDEEM: 'Points utilisés pour des frais offerts',
  TRANSFER_OUT: 'Points envoyés',
  TRANSFER_IN: 'Points reçus',
  REFERRAL: 'Récompense de parrainage',
  REFUND: 'Points restitués après annulation',
  ADJUST: 'Ajustement du solde',
  BONUS: 'Bonus de points',
};

export function buildPointsStateEmail(input: {
  card: LoyaltyCardRow;
  kind: string;
  points: number;
  previousBalance: number;
  note: string;
}): string {
  const increased = input.points > 0;
  const variation = `${increased ? '+' : ''}${input.points}`;
  const heading = increased ? 'Votre solde de points a augmenté' : 'Votre solde de points a diminué';
  const movement = MOVEMENT_LABELS[input.kind] ?? 'Mouvement de points';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Solde fidélité ${escEmail(input.card.card_number)}</title>
</head>
<body style="margin:0;padding:0;background-color:#171310;font-family:Arial,Helvetica,sans-serif;color:#171310;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Nouveau solde : ${escEmail(input.card.points_balance)} points sur la carte ${escEmail(input.card.card_number)}.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#171310;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#FAF6EE;border:1px solid #C59A4A;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="background-color:#171310;padding:18px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td width="64" style="vertical-align:middle;">
                    <img src="${EMAIL_BRAND.logoUrl}" alt="CHREOL EMPIRE" width="56" height="56" style="display:block;width:56px;height:56px;object-fit:contain;border:0;" />
                  </td>
                  <td style="padding-left:12px;vertical-align:middle;">
                    <div style="font-size:15px;font-weight:800;letter-spacing:0.08em;color:#F4E4C4;">CHREOL EMPIRE TRANSFERT</div>
                    <div style="font-size:11px;color:#C59A4A;margin-top:3px;">Fidélité · nouvel état du solde</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr><td style="height:4px;background-color:#C59A4A;font-size:0;line-height:0;">&nbsp;</td></tr>
          <tr>
            <td style="padding:26px 24px 8px 24px;">
              <div style="font-size:20px;line-height:1.35;font-weight:800;color:#171310;">${heading}</div>
              <div style="margin-top:12px;font-size:14px;line-height:1.65;color:#3F342C;">Bonjour <strong>${escEmail(input.card.full_name)}</strong>, voici l’état de votre carte après ce mouvement.</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background-color:#FFFFFF;border:1px solid #E4D3B4;border-radius:10px;">
                <tr>
                  <td style="padding:8px 16px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="padding:7px 0;font-size:13px;color:#6B5E4F;">Carte</td>
                        <td align="right" style="padding:7px 0;font-size:13px;font-weight:800;color:#171310;">${escEmail(input.card.card_number)}</td>
                      </tr>
                      <tr>
                        <td style="padding:7px 0;font-size:13px;color:#6B5E4F;">Mouvement</td>
                        <td align="right" style="padding:7px 0;font-size:13px;font-weight:700;color:#171310;">${escEmail(movement)}</td>
                      </tr>
                      <tr>
                        <td style="padding:7px 0;font-size:13px;color:#6B5E4F;">Détail</td>
                        <td align="right" style="padding:7px 0;font-size:13px;font-weight:700;color:#171310;">${escEmail(input.note)}</td>
                      </tr>
                      <tr>
                        <td style="padding:7px 0;font-size:13px;color:#6B5E4F;">Solde précédent</td>
                        <td align="right" style="padding:7px 0;font-size:13px;font-weight:700;color:#171310;">${escEmail(input.previousBalance)} points</td>
                      </tr>
                      <tr>
                        <td style="padding:7px 0;font-size:13px;color:#6B5E4F;">Variation</td>
                        <td align="right" style="padding:7px 0;font-size:13px;font-weight:800;color:#171310;">${escEmail(variation)} points</td>
                      </tr>
                      <tr>
                        <td style="padding:7px 0;font-size:13px;color:#6B5E4F;">Nouveau solde</td>
                        <td align="right" style="padding:7px 0;font-size:15px;font-weight:800;color:#171310;">${escEmail(input.card.points_balance)} points</td>
                      </tr>
                      <tr>
                        <td style="padding:7px 0;font-size:13px;color:#6B5E4F;">Valeur</td>
                        <td align="right" style="padding:7px 0;font-size:13px;font-weight:800;color:#171310;">${escEmail(euroValue(input.card.points_balance))} de frais offerts</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 8px 0;">
                <tr>
                  <td align="center">
                    <a href="${EMAIL_BRAND.clientUrl}" style="display:inline-block;padding:13px 26px;background-color:#C59A4A;color:#171310;text-decoration:none;font-size:14px;font-weight:800;border-radius:8px;">Consulter mon solde</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 24px 18px 24px;">
              <div style="border-top:1px solid #E4D3B4;padding-top:14px;font-size:12px;line-height:1.7;color:#6B5E4F;">
                <strong style="color:#171310;">Vos accès</strong><br />
                ${visitFooter()}
              </div>
            </td>
          </tr>
          <tr>
            <td style="background-color:#EFE4D2;padding:16px 24px 20px 24px;font-size:11px;line-height:1.65;color:#6B5E4F;">
              <strong style="color:#171310;">CHREOL EMPIRE SARL</strong> · 7j/7, 8h à 22h<br />
              Athènes : Restaurant Pakistanais, Tenedou 4, Platia Amerikis, 11252 —
              <a href="${EMAIL_BRAND.waAthens}" style="color:#92400E;text-decoration:none;font-weight:700;">${EMAIL_BRAND.phoneAthens}</a><br />
              Yaoundé : Ekier, dernier poteau —
              <a href="${EMAIL_BRAND.waYaounde}" style="color:#92400E;text-decoration:none;font-weight:700;">${EMAIL_BRAND.phoneYaounde}</a><br />
              Douala : Vallée 3 Boutiques, Deido. Rendez-vous obligatoire avant de vous déplacer.<br />
              Merci de privilégier les messages écrits. Cet email est envoyé automatiquement.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
