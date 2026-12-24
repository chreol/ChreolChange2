/** Habillage commun des emails CHREOL EMPIRE. Tables et CSS inline, compatible Gmail, Outlook et Apple Mail. */

export const EMAIL_BRAND = {
  siteUrl: 'https://send.chreolempire.com',
  clientUrl: 'https://send.chreolempire.com/client',
  orderUrl: 'https://send.chreolempire.com/commande',
  logoUrl: 'https://send.chreolempire.com/assets/logo-chreol.png',
  waAthens: 'https://wa.me/306973598677',
  waYaounde: 'https://wa.me/237697657734',
  phoneAthens: '+30 697 359 8677',
  phoneYaounde: '+237 697 657 734',
} as const;

export function escEmail(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface PremiumEmailInput {
  title: string;
  preheader: string;
  kicker: string;
  heading: string;
  introHtml: string;
  bodyHtml?: string;
  cta?: { href: string; label: string };
  secondaryLinks?: Array<{ href: string; label: string }>;
  audience?: 'client' | 'admin';
  logoUrl?: string | null;
}

function visitLinks(audience: 'client' | 'admin'): string {
  if (audience === 'admin') {
    return `
      <a href="${EMAIL_BRAND.siteUrl}/admin" style="color:#92400E;font-weight:700;text-decoration:none;">Espace admin</a>
      &nbsp;·&nbsp;
      <a href="${EMAIL_BRAND.siteUrl}" style="color:#92400E;font-weight:700;text-decoration:none;">Site</a>
    `;
  }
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

export function premiumEmail(input: PremiumEmailInput): string {
  const audience = input.audience ?? 'client';
  const logoUrl = input.logoUrl || EMAIL_BRAND.logoUrl;
  const cta = input.cta
    ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 8px 0;">
        <tr>
          <td align="center">
            <a href="${escEmail(input.cta.href)}" style="display:inline-block;padding:13px 26px;background-color:#C59A4A;color:#171310;text-decoration:none;font-size:14px;font-weight:800;border-radius:8px;letter-spacing:0.02em;">
              ${escEmail(input.cta.label)}
            </a>
          </td>
        </tr>
      </table>`
    : '';
  const secondary = (input.secondaryLinks ?? [])
    .map(
      (link) =>
        `<a href="${escEmail(link.href)}" style="color:#92400E;font-weight:700;text-decoration:underline;">${escEmail(link.label)}</a>`
    )
    .join(' &nbsp;·&nbsp; ');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escEmail(input.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#171310;font-family:Arial,Helvetica,sans-serif;color:#171310;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escEmail(input.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#171310;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#FAF6EE;border:1px solid #C59A4A;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="background-color:#171310;padding:18px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td width="64" style="vertical-align:middle;">
                    <img src="${escEmail(logoUrl)}" alt="CHREOL EMPIRE" width="56" height="56" style="display:block;width:56px;height:56px;object-fit:contain;border:0;" />
                  </td>
                  <td style="padding-left:12px;vertical-align:middle;">
                    <div style="font-size:15px;font-weight:800;letter-spacing:0.08em;color:#F4E4C4;">CHREOL EMPIRE TRANSFERT</div>
                    <div style="font-size:11px;color:#C59A4A;margin-top:3px;letter-spacing:0.04em;">${escEmail(input.kicker)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="height:4px;background-color:#C59A4A;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:26px 24px 8px 24px;">
              <div style="font-size:20px;line-height:1.35;font-weight:800;color:#171310;">${escEmail(input.heading)}</div>
              <div style="margin-top:12px;font-size:14px;line-height:1.65;color:#3F342C;">${input.introHtml}</div>
              ${input.bodyHtml ?? ''}
              ${cta}
              ${secondary ? `<div style="margin-top:8px;text-align:center;font-size:12px;line-height:1.6;">${secondary}</div>` : ''}
            </td>
          </tr>
          <tr>
            <td style="padding:8px 24px 18px 24px;">
              <div style="border-top:1px solid #E4D3B4;padding-top:14px;font-size:12px;line-height:1.7;color:#6B5E4F;">
                <strong style="color:#171310;">Vos accès</strong><br />
                ${visitLinks(audience)}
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

export function detailTable(rows: Array<{ label: string; value: string; emphasize?: boolean }>): string {
  const body = rows
    .map(
      (row) => `
        <tr>
          <td style="padding:7px 0;font-size:13px;color:#6B5E4F;vertical-align:top;width:42%;">${escEmail(row.label)}</td>
          <td align="right" style="padding:7px 0;font-size:13px;color:#171310;font-weight:${row.emphasize ? '800' : '600'};vertical-align:top;">${row.value}</td>
        </tr>`
    )
    .join('');
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background-color:#FFFFFF;border:1px solid #E4D3B4;border-radius:10px;">
      <tr>
        <td style="padding:8px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${body}</table>
        </td>
      </tr>
    </table>`;
}

export function statusBanner(label: string, bg: string, border: string, color: string): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background-color:${escEmail(bg)};border:1px solid ${escEmail(border)};border-radius:8px;">
      <tr>
        <td align="center" style="padding:10px 12px;font-size:12px;font-weight:800;letter-spacing:0.05em;color:${escEmail(color)};text-transform:uppercase;">
          ${escEmail(label)}
        </td>
      </tr>
    </table>`;
}
