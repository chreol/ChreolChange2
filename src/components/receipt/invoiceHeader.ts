/**
 * En-tête commun des factures / reçus CHREOL EMPIRE TRANSFERT.
 * Styles inline uniquement : l'export PNG/PDF (html-to-image) n'applique ni Tailwind ni variables CSS.
 *
 * Coordonnées déjà publiées sur le site :
 * - site : send.chreolempire.com (pied des reçus, emails, SEO)
 * - téléphone : +30 697 359 8677 (WhatsAppService, footer Layout, mentions légales)
 * Aucun e-mail support public n'existe dans le code : la ligne e-mail est omise.
 */

export const CHREOL_INVOICE_BRAND = 'CHREOL EMPIRE TRANSFERT';
export const CHREOL_INVOICE_WEBSITE = 'send.chreolempire.com';
export const CHREOL_INVOICE_PHONE = '+30 697 359 8677';
export const CHREOL_INVOICE_REF_LABEL = 'Réf. transaction :';

export const CHREOL_INVOICE_BANNER_BG = '#E8A033';
export const CHREOL_INVOICE_PILL_BG = '#FFF4DC';
export const CHREOL_INVOICE_INK = '#171310';

export interface InvoiceHeaderStrip {
  left: string;
  right: string;
}

export interface InvoiceHeaderOptions {
  logoSrc: string;
  documentTitle: string;
  reference: string;
  brandName?: string;
  /** Marge négative pour coller le bandeau aux bords du document (padding parent). */
  bleedTop?: number;
  bleedX?: number;
  bleedBottom?: number;
  /** Bandeau compact collé en bas de la bande jaune. */
  certifiedStrip?: InvoiceHeaderStrip | boolean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderWaveTexture(): string {
  const waves = [
    { amp: 7, freq: 0.028, y: 15, phase: 0.2, opacity: 0.28 },
    { amp: 9, freq: 0.024, y: 28, phase: 1.4, opacity: 0.22 },
    { amp: 8, freq: 0.031, y: 43, phase: 2.3, opacity: 0.26 },
    { amp: 7, freq: 0.026, y: 56, phase: 0.8, opacity: 0.20 },
    { amp: 6, freq: 0.034, y: 8, phase: 2.8, opacity: 0.18 },
  ];
  const dots: string[] = [];
  for (const wave of waves) {
    for (let x = -8; x <= 452; x += 5) {
      const y = wave.y + Math.sin(x * wave.freq + wave.phase) * wave.amp;
      dots.push(
        `<circle cx="${x}" cy="${y.toFixed(1)}" r="0.75" fill="#171310" fill-opacity="${wave.opacity}"/>`
      );
    }
  }
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 72" preserveAspectRatio="none" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;">
      ${dots.join('')}
    </svg>
  `;
}

function resolveCertifiedStrip(
  certifiedStrip: InvoiceHeaderOptions['certifiedStrip']
): InvoiceHeaderStrip | null {
  if (!certifiedStrip) return null;
  if (certifiedStrip === true) {
    return { left: 'CHREOL EMPIRE · DOCUMENT CERTIFIÉ', right: 'PREUVE HORODATÉE' };
  }
  return certifiedStrip;
}

export function renderInvoiceHeader(options: InvoiceHeaderOptions): string {
  const brandName = (options.brandName ?? CHREOL_INVOICE_BRAND).trim() || CHREOL_INVOICE_BRAND;
  const documentTitle = options.documentTitle.trim() || 'Reçu officiel';
  const reference = options.reference.trim() || '—';
  const refFontSize = reference.length > 22 ? '9.5px' : '10.5px';
  const bleedTop = options.bleedTop ?? 0;
  const bleedX = options.bleedX ?? 0;
  const bleedBottom = options.bleedBottom ?? 4;
  const strip = resolveCertifiedStrip(options.certifiedStrip);

  return `
    <div style="margin:-${bleedTop}px -${bleedX}px ${bleedBottom}px -${bleedX}px;">
      <div style="position:relative;height:64px;background-color:${CHREOL_INVOICE_BANNER_BG};overflow:hidden;">
        ${renderWaveTexture()}
        <div style="position:relative;z-index:1;height:64px;padding:6px 12px;box-sizing:border-box;display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div style="display:flex;align-items:center;gap:7px;min-width:0;flex:1;">
            <div style="width:40px;height:40px;border-radius:8px;background-color:#171310;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;box-shadow:0 1px 0 rgba(23,19,16,0.18);">
              <img
                src="${options.logoSrc}"
                alt="Logo ${escapeHtml(brandName)}"
                style="width:34px;height:34px;object-fit:contain;display:block;"
              />
            </div>
            <div style="min-width:0;">
              <div style="font-size:9.5px;font-weight:900;letter-spacing:0.04em;color:${CHREOL_INVOICE_INK};line-height:1.2;">
                ${escapeHtml(brandName)}
              </div>
            </div>
          </div>
          <div style="text-align:right;color:${CHREOL_INVOICE_INK};font-size:10px;line-height:1.3;font-weight:700;flex-shrink:0;">
            <div>${escapeHtml(CHREOL_INVOICE_WEBSITE)}</div>
            <div>${escapeHtml(CHREOL_INVOICE_PHONE)}</div>
          </div>
        </div>
      </div>
      <div style="background-color:${CHREOL_INVOICE_BANNER_BG};padding:0 10px ${strip ? '4px' : '6px'} 10px;">
        <div style="background-color:${CHREOL_INVOICE_PILL_BG};border-radius:8px;padding:4px 10px;display:flex;justify-content:space-between;align-items:center;gap:8px;box-sizing:border-box;">
          <div style="font-size:13px;font-weight:800;color:${CHREOL_INVOICE_INK};letter-spacing:-0.01em;line-height:1.15;min-width:0;">
            ${escapeHtml(documentTitle)}
          </div>
          <div style="font-size:${refFontSize};font-weight:700;color:${CHREOL_INVOICE_INK};text-align:right;line-height:1.25;word-break:break-word;max-width:58%;">
            ${escapeHtml(CHREOL_INVOICE_REF_LABEL)} ${escapeHtml(reference)}
          </div>
        </div>
        ${
          strip
            ? `<div style="margin-top:3px;padding:1px 6px;min-height:14px;background-color:#171310;color:#E8D8B8;border-radius:3px;display:flex;justify-content:space-between;align-items:center;font-size:7.5px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;line-height:1.1;box-sizing:border-box;">
          <span>${escapeHtml(strip.left)}</span>
          <span style="color:#C59A4A;">${escapeHtml(strip.right)}</span>
        </div>`
            : ''
        }
      </div>
    </div>
  `;
}
