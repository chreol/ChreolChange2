import type { ReceiptInlineAssets } from '@/services/receiptAssets';
import {
  captureReceiptDataUrls,
  copyReceiptImageToClipboard,
  exportReceiptAsImage,
  exportReceiptAsPdf,
  shareReceiptOnWhatsApp,
} from '@/services/receiptExport';
import { sanitizeFilenameSegment } from '@/services/receiptValidation';
import { loadDispatchSettings } from '@/services/supabaseClient';
import { deleteReceiptFromSupabase, saveReceiptToSupabase } from '@/services/receiptSupabase';
import { createDefaultFormData, generateLocalControlCode, getDateKey } from '@/services/receiptStorage';
import { calculateCommission } from '@/services/receiptCommission';
import {
  findRecentDuplicate,
  promptDuplicateJustification,
} from '@/services/receiptDuplicateCheck';
import { renderInvoiceHeader } from '@/components/receipt/invoiceHeader';
import { promptCashSource } from '@/services/cashSourcePrompt';

export interface B2BInvoiceData {
  docTitle: string;
  generatedLabel: string;
  displayDate: string;

  senderName: string;
  senderIban: string;
  senderBic: string;
  senderSortCode: string;
  senderAddress: string;

  recipientName: string;
  recipientIban: string;
  recipientBic: string;
  recipientSortCode: string;
  recipientAddress: string;

  sectionTitle: string;
  transferTitle: string;
  currency: string;
  customCurrency: string;
  amount: string;
  collectedFcfa: number;
  sellRateFcfa: number;
  commissionEur: number;
  transactionDate: string;
  accountingDate: string;
  transactionId: string;

  footerNote: string;
  promoHeadline: string;
  promoBody: string;
  showCachetAndSignature: boolean;
}

const B2B_DRAFT_KEY = 'chreol_b2b_invoice_draft_v1';

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toUpperCase();
  }
  return `${Date.now().toString(16).toUpperCase()}-${Math.random().toString(16).slice(2, 10).toUpperCase()}`;
}

export function createDefaultB2BData(): B2BInvoiceData {
  const now = new Date();
  const dateStr = now.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return {
    docTitle: 'Confirmation de paiement',
    generatedLabel: `Généré le ${dateStr}, ${timeStr}`,
    displayDate: dateStr,

    senderName: 'CHREOL EMPIRE SARL',
    senderIban: '',
    senderBic: '',
    senderSortCode: '',
    senderAddress: 'Douala, Cameroun · Athènes, Grèce',

    recipientName: '',
    recipientIban: '',
    recipientBic: '',
    recipientSortCode: '',
    recipientAddress: '',

    sectionTitle: 'Transfert sortant :',
    transferTitle: '',
    currency: 'EUR',
    customCurrency: '',
    amount: '199.00',
    collectedFcfa: 140000,
    sellRateFcfa: 700,
    commissionEur: 5,
    transactionDate: `${dateStr}, ${timeStr}`,
    accountingDate: `${dateStr}, ${timeStr}`,
    transactionId: generateUuid(),

    footerNote: 'Document généré électroniquement par CHREOL EMPIRE TRANSFERT.',
    promoHeadline: 'CHREOL EMPIRE TRANSFERT — chreolempire.com',
    promoBody:
      'CHREOL EMPIRE SARL · RCCM CM-NSI-02-2026-B12-0898 · NIU M092618984598Y · Sis a: Ekie Dernier poteau Yaounde- Cameroun',
    showCachetAndSignature: false,
  };
}

export function loadB2BDraft(): B2BInvoiceData {
  const defaults = createDefaultB2BData();
  try {
    const raw = localStorage.getItem(B2B_DRAFT_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...(JSON.parse(raw) as Partial<B2BInvoiceData>) };
  } catch {
    return defaults;
  }
}

export function saveB2BDraft(data: B2BInvoiceData): void {
  try {
    localStorage.setItem(B2B_DRAFT_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderPartyBlock(
  roleLabel: string,
  name: string,
  iban: string,
  bic: string,
  sortCode: string,
  address: string
): string {
  return `
    <div>
      <div style="font-size:9px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#6B7280;margin-bottom:3px;">
        ${escapeHtml(roleLabel)}
      </div>
      <div style="font-size:13px;font-weight:800;color:#111827;margin-bottom:3px;">
        ${escapeHtml(name || '—')}
      </div>
      <div style="font-size:11px;line-height:1.45;color:#1F2937;">
        <div><strong>IBAN / N° Compte :</strong> ${escapeHtml(iban || '—')}</div>
        <div><strong>BIC / SWIFT :</strong> ${escapeHtml(bic || '—')}</div>
        ${sortCode.trim() ? `<div><strong>SORT CODE / RÉF :</strong> ${escapeHtml(sortCode)}</div>` : ''}
        <div><strong>Adresse :</strong> ${escapeHtml(address || '—')}</div>
      </div>
    </div>
  `;
}

/**
 * Rend le document B2B inspiré du modèle ZEN.COM (560px natifs, fond blanc #FFFFFF, 100% hex inline CSS).
 */
export function renderB2BPreview(data: B2BInvoiceData, assets: ReceiptInlineAssets): string {
  const activeCurrency =
    data.currency === 'AUTRE' ? data.customCurrency.trim() || 'DEV' : data.currency;
  const amountFormatted = `${activeCurrency} ${data.amount || '0.00'}`;

  return `
    <div
      id="b2b-export-node"
      style="
        width: 560px;
        background-color: #FFFFFF;
        color: #111827;
        border: 1px solid #E5E7EB;
        border-radius: 8px;
        padding: 32px 34px 26px 34px;
        font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        box-sizing: border-box;
        overflow: hidden;
      "
    >
      ${renderInvoiceHeader({
        logoSrc: assets.b2bLogoDataUrl,
        documentTitle: data.docTitle || 'Confirmation de paiement',
        reference: data.transactionId || '—',
        brandName: 'CHREOL EMPIRE TRANSFERT',
        bleedTop: 32,
        bleedX: 34,
        bleedBottom: 10,
      })}

      <div style="font-size:10.5px;color:#4B5563;margin-top:2px;">
        ${escapeHtml(data.generatedLabel)}${data.senderName.trim() ? ` · ${escapeHtml(data.senderName.trim())}` : ''}
      </div>

      <!-- Date -->
      <div style="margin-top:18px;font-size:13px;font-weight:700;color:#111827;">
        Date : ${escapeHtml(data.displayDate)}
      </div>

      <!-- Expéditeur -->
      <div style="margin-top:16px;">
        ${renderPartyBlock(
          'EXPÉDITEUR (SENDER)',
          data.senderName,
          data.senderIban,
          data.senderBic,
          data.senderSortCode,
          data.senderAddress
        )}
      </div>

      <!-- Connecteur vertical -->
      <div style="margin:10px 0 10px 4px;display:flex;flex-direction:column;align-items:flex-start;">
        <div style="width:1px;height:18px;background-color:#111827;margin-left:2px;"></div>
        <div style="width:5px;height:5px;border-radius:9999px;background-color:#111827;"></div>
      </div>

      <!-- Bénéficiaire -->
      <div>
        ${renderPartyBlock(
          'BÉNÉFICIAIRE (RECIPIENT)',
          data.recipientName,
          data.recipientIban,
          data.recipientBic,
          data.recipientSortCode,
          data.recipientAddress
        )}
      </div>

      <!-- Section Transfert sortant -->
      <div style="margin-top:24px;font-size:17px;font-weight:700;color:#111827;">
        ${escapeHtml(data.sectionTitle || 'Transfert sortant :')}
      </div>

      <div style="margin-top:10px;border:1px solid #F3F4F6;border-radius:8px;overflow:hidden;">
        <!-- Ligne Title + Amount -->
        <div style="background-color:#F3F4F6;padding:14px 16px;display:flex;justify-content:space-between;align-items:flex-start;gap:16px;">
          <div style="flex:1;">
            <div style="font-size:8.5px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#6B7280;margin-bottom:4px;">
              TITRE / OBJET
            </div>
            <div style="font-size:13px;font-weight:700;color:#111827;line-height:1.35;">
              ${escapeHtml(data.transferTitle || 'Règlement commercial B2B')}
            </div>
          </div>
          <div style="text-align:right;flex-shrink:0;">
            <div style="font-size:8.5px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#6B7280;margin-bottom:4px;">
              MONTANT DE RÈGLEMENT
            </div>
            <div style="font-size:15px;font-weight:800;color:#111827;font-variant-numeric:tabular-nums;white-space:nowrap;">
              ${escapeHtml(amountFormatted)}
            </div>
          </div>
        </div>

        <!-- Transaction Date -->
        <div style="background-color:#FAFAFA;padding:11px 16px;border-top:1px solid #F3F4F6;">
          <div style="font-size:8.5px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#6B7280;margin-bottom:2px;">
            DATE DE TRANSACTION
          </div>
          <div style="font-size:12px;font-weight:700;color:#111827;">
            ${escapeHtml(data.transactionDate)}
          </div>
        </div>

        <!-- Accounting Date -->
        <div style="background-color:#FFFFFF;padding:11px 16px;border-top:1px solid #F3F4F6;">
          <div style="font-size:8.5px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#6B7280;margin-bottom:2px;">
            DATE COMPTABLE
          </div>
          <div style="font-size:12px;font-weight:700;color:#111827;">
            ${escapeHtml(data.accountingDate)}
          </div>
        </div>

        <!-- Transaction ID -->
        <div style="background-color:#FAFAFA;padding:11px 16px;border-top:1px solid #F3F4F6;">
          <div style="font-size:8.5px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#6B7280;margin-bottom:2px;">
            ID DE TRANSACTION
          </div>
          <div style="font-size:12px;font-weight:700;color:#111827;font-family:monospace;word-break:break-all;">
            ${escapeHtml(data.transactionId || '—')}
          </div>
        </div>
      </div>

      ${
        data.showCachetAndSignature
          ? `<div style="margin-top:18px;display:flex;justify-content:space-between;align-items:flex-end;">
               <img src="${assets.signatureDataUrl}" alt="Signature" style="height:36px;width:auto;object-fit:contain;" />
               <img src="${assets.cachetDataUrl}" alt="Cachet" style="height:60px;width:60px;object-fit:contain;" />
             </div>`
          : ''
      }

      <!-- Note -->
      <div style="margin-top:24px;font-size:10px;font-weight:700;color:#111827;">
        ${escapeHtml(data.footerNote)}
      </div>

      <!-- Bloc promotionnel CHREOL EMPIRE (signature pied de page) -->
      <div style="margin-top:18px;padding-top:14px;border-top:1px solid #E5E7EB;">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:5px;">
          <img src="${assets.b2bLogoDataUrl}" alt="Chreol Empire" style="height:22px;width:22px;object-fit:cover;border-radius:9999px;" />
          <span style="font-size:10.5px;font-weight:900;color:#171310;letter-spacing:0.03em;">
            ${escapeHtml(data.promoHeadline)}
          </span>
        </div>
        <div style="font-size:9px;line-height:1.45;color:#4B5563;">
          ${escapeHtml(data.promoBody)}
        </div>
      </div>
    </div>
  `;
}

export class B2BInvoiceController {
  private container: HTMLElement;
  private data: B2BInvoiceData;
  private assets: ReceiptInlineAssets;
  private onToast: (msg: string, variant?: 'success' | 'error' | 'info') => void;

  constructor(
    container: HTMLElement,
    assets: ReceiptInlineAssets,
    onToast: (msg: string, variant?: 'success' | 'error' | 'info') => void
  ) {
    this.container = container;
    this.assets = assets;
    this.onToast = onToast;
    this.data = loadB2BDraft();
  }

  public setAssets(assets: ReceiptInlineAssets): void {
    this.assets = assets;
    this.updatePreview();
  }

  public render(): void {
    const inputCls =
      'w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] placeholder-[#B5AD9F] focus:border-[#C4A46A] focus:outline-none';
    const labelCls = 'block text-xs font-semibold uppercase tracking-wider text-[#B5AD9F] mb-1';

    this.container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <!-- Formulaire B2B entièrement personnalisable -->
        <section class="lg:col-span-5 space-y-4 bg-[#1A1713] border border-[#C4A46A]/30 rounded-2xl p-5 shadow-xl">
          <div class="flex items-center justify-between border-b border-[#C4A46A]/20 pb-3">
            <div>
              <h2 class="text-base font-extrabold text-[#C4A46A]">🏢 Facturier B2B Indépendant</h2>
              <p class="text-xs text-[#B5AD9F]">Modèle corporate personnalisable (EUR, FCFA, USD, autre)</p>
            </div>
            <button type="button" id="b2b-btn-reset" class="px-2.5 py-1 rounded border border-[#4A4338] text-xs text-[#F3EEE4] hover:bg-[#F3EEE4]/10 cursor-pointer">
              ↺ Réinitialiser
            </button>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="b2b-doc-title" class="${labelCls}">Titre du document</label>
              <input id="b2b-doc-title" type="text" value="${escapeHtml(this.data.docTitle)}" class="${inputCls}" />
            </div>
            <div>
              <label for="b2b-display-date" class="${labelCls}">Date affichée</label>
              <input id="b2b-display-date" type="text" value="${escapeHtml(this.data.displayDate)}" class="${inputCls}" />
            </div>
          </div>

          <!-- Devise & Montant -->
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 border-t border-[#C4A46A]/20 pt-3">
            <div>
              <label for="b2b-currency" class="${labelCls}">Devise</label>
              <select id="b2b-currency" class="${inputCls}">
                <option value="EUR" ${this.data.currency === 'EUR' ? 'selected' : ''}>EUR (€)</option>
                <option value="FCFA" ${this.data.currency === 'FCFA' ? 'selected' : ''}>FCFA</option>
                <option value="XAF" ${this.data.currency === 'XAF' ? 'selected' : ''}>XAF</option>
                <option value="XOF" ${this.data.currency === 'XOF' ? 'selected' : ''}>XOF</option>
                <option value="USD" ${this.data.currency === 'USD' ? 'selected' : ''}>USD ($)</option>
                <option value="GBP" ${this.data.currency === 'GBP' ? 'selected' : ''}>GBP (£)</option>
                <option value="AUTRE" ${this.data.currency === 'AUTRE' ? 'selected' : ''}>Autre...</option>
              </select>
            </div>
            <div class="${this.data.currency === 'AUTRE' ? '' : 'hidden'}" id="b2b-custom-currency-box">
              <label for="b2b-custom-currency" class="${labelCls}">Code devise</label>
              <input id="b2b-custom-currency" type="text" value="${escapeHtml(this.data.customCurrency)}" placeholder="CAD, CHF..." class="${inputCls}" />
            </div>
            <div class="${this.data.currency === 'AUTRE' ? 'col-span-2 sm:col-span-1' : 'col-span-1 sm:col-span-2'}">
              <label for="b2b-amount" class="${labelCls}">Montant affiché sur la facture</label>
              <input id="b2b-amount" type="text" value="${escapeHtml(this.data.amount)}" placeholder="199.00" class="${inputCls} font-bold" />
            </div>
          </div>

          <!-- Encaissement CFA & Prix de vente EUR + Commission B2B (pour la gestion) -->
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-[#100E0B] p-3 rounded-xl border border-[#C4A46A]/25">
            <div>
              <label for="b2b-collected-fcfa" class="${labelCls}">Encaissé (FCFA)</label>
              <input id="b2b-collected-fcfa" type="number" min="0" step="100" value="${this.data.collectedFcfa}" class="${inputCls}" />
            </div>
            <div>
              <label for="b2b-sell-rate" class="${labelCls}">Prix vente 1€ (FCFA)</label>
              <input id="b2b-sell-rate" type="number" min="1" step="5" value="${this.data.sellRateFcfa}" class="${inputCls}" />
            </div>
            <div>
              <label for="b2b-commission-eur" class="${labelCls}">Commission B2B (€)</label>
              <input id="b2b-commission-eur" type="number" min="0" step="0.5" value="${this.data.commissionEur}" class="${inputCls}" />
            </div>
            <div id="b2b-calc-hint" class="sm:col-span-3 text-[11px] text-[#B5AD9F]"></div>
          </div>

          <!-- Expéditeur -->
          <div class="border-t border-[#C4A46A]/20 pt-3 space-y-2.5">
            <div class="text-xs font-bold uppercase tracking-widest text-[#C4A46A]">Expéditeur (Sender)</div>
            <input id="b2b-sender-name" type="text" value="${escapeHtml(this.data.senderName)}" placeholder="Nom / Raison sociale" class="${inputCls}" />
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input id="b2b-sender-iban" type="text" value="${escapeHtml(this.data.senderIban)}" placeholder="IBAN / N° Compte" class="${inputCls}" />
              <input id="b2b-sender-bic" type="text" value="${escapeHtml(this.data.senderBic)}" placeholder="BIC / SWIFT" class="${inputCls}" />
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input id="b2b-sender-sort" type="text" value="${escapeHtml(this.data.senderSortCode)}" placeholder="Sort Code (optionnel)" class="${inputCls}" />
              <input id="b2b-sender-addr" type="text" value="${escapeHtml(this.data.senderAddress)}" placeholder="Adresse" class="${inputCls}" />
            </div>
          </div>

          <!-- Bénéficiaire -->
          <div class="border-t border-[#C4A46A]/20 pt-3 space-y-2.5">
            <div class="text-xs font-bold uppercase tracking-widest text-[#C4A46A]">Bénéficiaire (Recipient)</div>
            <input id="b2b-rec-name" type="text" value="${escapeHtml(this.data.recipientName)}" placeholder="Nom / Entreprise bénéficiaire" class="${inputCls}" />
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input id="b2b-rec-iban" type="text" value="${escapeHtml(this.data.recipientIban)}" placeholder="IBAN / N° Compte" class="${inputCls}" />
              <input id="b2b-rec-bic" type="text" value="${escapeHtml(this.data.recipientBic)}" placeholder="BIC / SWIFT" class="${inputCls}" />
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input id="b2b-rec-sort" type="text" value="${escapeHtml(this.data.recipientSortCode)}" placeholder="Sort Code (optionnel)" class="${inputCls}" />
              <input id="b2b-rec-addr" type="text" value="${escapeHtml(this.data.recipientAddress)}" placeholder="Adresse" class="${inputCls}" />
            </div>
          </div>

          <!-- Détails transfert -->
          <div class="border-t border-[#C4A46A]/20 pt-3 space-y-2.5">
            <div class="text-xs font-bold uppercase tracking-widest text-[#C4A46A]">Détails du transfert</div>
            <input id="b2b-transfer-title" type="text" value="${escapeHtml(this.data.transferTitle)}" placeholder="Objet / Libellé du virement" class="${inputCls}" />
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input id="b2b-tx-date" type="text" value="${escapeHtml(this.data.transactionDate)}" placeholder="Date transaction" class="${inputCls}" />
              <input id="b2b-acc-date" type="text" value="${escapeHtml(this.data.accountingDate)}" placeholder="Date comptable" class="${inputCls}" />
            </div>
            <div class="flex gap-2">
              <input id="b2b-tx-id" type="text" value="${escapeHtml(this.data.transactionId)}" placeholder="ID de transaction" class="${inputCls} font-mono text-xs" />
              <button type="button" id="b2b-gen-uuid" class="px-3 py-2 rounded-lg border border-[#C4A46A]/50 text-xs font-bold text-[#C4A46A] hover:bg-[#C4A46A]/15 shrink-0 cursor-pointer">
                🎲 UUID
              </button>
            </div>
          </div>

          <!-- Publicité Chreol Empire & Options -->
          <div class="border-t border-[#C4A46A]/20 pt-3 space-y-2.5">
            <div class="text-xs font-bold uppercase tracking-widest text-[#C4A46A]">Mise en avant CHREOL EMPIRE</div>
            <input id="b2b-promo-head" type="text" value="${escapeHtml(this.data.promoHeadline)}" class="${inputCls}" />
            <textarea id="b2b-promo-body" rows="2" class="${inputCls}">${escapeHtml(this.data.promoBody)}</textarea>
            <label class="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#F3EEE4]">
              <input id="b2b-show-stamp" type="checkbox" ${this.data.showCachetAndSignature ? 'checked' : ''} class="rounded border-[#C4A46A]/50 bg-[#100E0B] text-[#C4A46A]" />
              Afficher le cachet et la signature sur la facture B2B
            </label>
          </div>
        </section>

        <!-- Colonne Droite : Sauvegarde + Exports + Aperçu B2B responsive -->
        <section class="lg:col-span-7 space-y-4">
          <div class="bg-[#1A1713] border border-[#C4A46A]/30 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button type="button" id="b2b-btn-save" class="sm:col-span-2 py-3 px-4 rounded-xl bg-gradient-to-r from-[#C4A46A] to-[#D4B67A] hover:brightness-110 text-[#100E0B] font-extrabold text-sm shadow-lg cursor-pointer">
              💾 Sauvegarder la facture B2B (Supabase)
            </button>
            <button type="button" id="b2b-btn-save-json" class="py-2.5 px-4 rounded-xl border border-[#C4A46A]/50 hover:bg-[#C4A46A]/15 text-[#F3EEE4] font-bold text-sm cursor-pointer">
              📥 Sauvegarder en JSON
            </button>
            <label class="py-2.5 px-4 rounded-xl border border-[#4A4338] hover:bg-[#F3EEE4]/10 text-[#F3EEE4] font-bold text-sm cursor-pointer text-center">
              📂 Ouvrir un JSON
              <input type="file" id="b2b-input-load-json" accept="application/json" class="hidden" />
            </label>
            <button type="button" id="b2b-export-wa" class="sm:col-span-2 py-3 px-4 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-[#0b2916] font-extrabold text-sm cursor-pointer">
              📲 Partager la facture B2B sur WhatsApp
            </button>
            <div class="sm:col-span-2 grid grid-cols-3 gap-2">
              <button type="button" id="b2b-export-png" class="py-2.5 px-3 rounded-xl bg-[#C4A46A] hover:bg-[#D4B67A] text-[#100E0B] font-bold text-xs sm:text-sm cursor-pointer">
                🖼️ PNG (HD)
              </button>
              <button type="button" id="b2b-export-jpg" class="py-2.5 px-3 rounded-xl bg-[#C4A46A]/85 hover:bg-[#D4B67A] text-[#100E0B] font-bold text-xs sm:text-sm cursor-pointer">
                🖼️ JPG
              </button>
              <button type="button" id="b2b-export-webp" class="py-2.5 px-3 rounded-xl bg-[#C4A46A]/70 hover:bg-[#D4B67A] text-[#100E0B] font-bold text-xs sm:text-sm cursor-pointer">
                🖼️ WebP
              </button>
            </div>
            <button type="button" id="b2b-export-pdf" class="py-2.5 px-4 rounded-xl border border-[#C4A46A]/60 hover:bg-[#C4A46A]/15 text-[#F3EEE4] font-bold text-sm cursor-pointer">
              📄 Télécharger PDF
            </button>
            <button type="button" id="b2b-copy-img" class="py-2.5 px-4 rounded-xl border border-[#4A4338] hover:bg-[#F3EEE4]/10 text-[#F3EEE4] font-semibold text-sm cursor-pointer">
              📋 Copier l’image
            </button>
          </div>

          <div id="b2b-responsive-viewport" class="w-full flex justify-center overflow-hidden pb-4">
            <div id="b2b-scale-wrapper" style="transform-origin: top center;">
              <div id="b2b-preview-slot"></div>
            </div>
          </div>
        </section>
      </div>
    `;

    this.bindEvents();
    this.updatePreview();
    window.addEventListener('resize', () => this.applyScale());
    const vp = this.container.querySelector<HTMLElement>('#b2b-responsive-viewport');
    if (vp && typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => this.applyScale()).observe(vp);
    }
  }

  private bindEvents(): void {
    const bind = (id: string, cb: (val: string, checked?: boolean) => void) => {
      const el = this.container.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(id);
      if (!el) return;
      const evt = el.tagName === 'SELECT' || (el as HTMLInputElement).type === 'checkbox' ? 'change' : 'input';
      el.addEventListener(evt, () => {
        cb(el.value, (el as HTMLInputElement).checked);
        saveB2BDraft(this.data);
        this.updatePreview();
      });
    };

    bind('#b2b-doc-title', (v) => (this.data.docTitle = v));
    bind('#b2b-display-date', (v) => (this.data.displayDate = v));
    bind('#b2b-currency', (v) => {
      this.data.currency = v;
      this.container
        .querySelector('#b2b-custom-currency-box')
        ?.classList.toggle('hidden', v !== 'AUTRE');
    });
    bind('#b2b-custom-currency', (v) => (this.data.customCurrency = v));
    bind('#b2b-amount', (v) => (this.data.amount = v));
    bind('#b2b-collected-fcfa', (v) => (this.data.collectedFcfa = Number.parseFloat(v) || 0));
    bind('#b2b-sell-rate', (v) => (this.data.sellRateFcfa = Number.parseFloat(v) || 700));
    bind('#b2b-commission-eur', (v) => (this.data.commissionEur = Number.parseFloat(v) || 0));

    bind('#b2b-sender-name', (v) => (this.data.senderName = v));
    bind('#b2b-sender-iban', (v) => (this.data.senderIban = v));
    bind('#b2b-sender-bic', (v) => (this.data.senderBic = v));
    bind('#b2b-sender-sort', (v) => (this.data.senderSortCode = v));
    bind('#b2b-sender-addr', (v) => (this.data.senderAddress = v));

    bind('#b2b-rec-name', (v) => (this.data.recipientName = v));
    bind('#b2b-rec-iban', (v) => (this.data.recipientIban = v));
    bind('#b2b-rec-bic', (v) => (this.data.recipientBic = v));
    bind('#b2b-rec-sort', (v) => (this.data.recipientSortCode = v));
    bind('#b2b-rec-addr', (v) => (this.data.recipientAddress = v));

    bind('#b2b-transfer-title', (v) => (this.data.transferTitle = v));
    bind('#b2b-tx-date', (v) => (this.data.transactionDate = v));
    bind('#b2b-acc-date', (v) => (this.data.accountingDate = v));
    bind('#b2b-tx-id', (v) => (this.data.transactionId = v));
    bind('#b2b-promo-head', (v) => (this.data.promoHeadline = v));
    bind('#b2b-promo-body', (v) => (this.data.promoBody = v));
    bind('#b2b-show-stamp', (_v, checked) => (this.data.showCachetAndSignature = Boolean(checked)));

    this.container.querySelector('#b2b-gen-uuid')?.addEventListener('click', () => {
      this.data.transactionId = generateUuid();
      const input = this.container.querySelector<HTMLInputElement>('#b2b-tx-id');
      if (input) input.value = this.data.transactionId;
      saveB2BDraft(this.data);
      this.updatePreview();
    });

    this.container.querySelector('#b2b-btn-reset')?.addEventListener('click', () => {
      this.data = createDefaultB2BData();
      saveB2BDraft(this.data);
      this.render();
      this.onToast('Facturier B2B réinitialisé.', 'info');
    });

    const getNode = () => this.container.querySelector<HTMLElement>('#b2b-export-node');
    const getPrefix = () => `B2B-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;
    const getSeg = () => sanitizeFilenameSegment(this.data.recipientName || 'B2B');

    this.container.querySelector('#b2b-btn-save-json')?.addEventListener('click', () => {
      const payload = {
        kind: 'chreol_b2b_v1',
        savedAt: new Date().toISOString(),
        data: this.data,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${getPrefix()}_${getSeg()}.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      this.onToast('Facture B2B sauvegardée en JSON !');
    });

    this.container.querySelector<HTMLInputElement>('#b2b-input-load-json')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as { data?: Partial<B2BInvoiceData> } & Partial<B2BInvoiceData>;
        const incoming = parsed.data ?? parsed;
        this.data = { ...createDefaultB2BData(), ...incoming };
        saveB2BDraft(this.data);
        this.render();
        this.onToast('Facture B2B chargée — prête pour PDF ou PNG !');
      } catch {
        this.onToast('Fichier JSON B2B invalide.', 'error');
      }
    });

    const saveB2BRecord = async (notifyToast = true): Promise<void> => {
      const node = getNode();
      if (!node) return;
      try {
        const settings = loadDispatchSettings();
        const now = new Date();
        const b2bNumber = `B2B-${getDateKey(now)}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;

        let duplicateNote: string | null = null;
        if (notifyToast) {
          const dup = await findRecentDuplicate(
            {
              currentReceiptNumber: b2bNumber,
              recipientName: this.data.recipientName.trim(),
              recipientPhoneOrId: this.data.recipientIban.trim(),
              senderPhone: '',
            },
            settings
          );
          if (dup) {
            const resolution = await promptDuplicateJustification(dup);
            if (!resolution) {
              this.onToast('Sauvegarde B2B annulée.', 'info');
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

        const rate = this.data.sellRateFcfa > 0 ? this.data.sellRateFcfa : 700;
        const parsedAmount =
          Number.parseFloat(this.data.amount.replace(/\s+/g, '').replace(',', '.')) || 0;
        const grossEur =
          this.data.collectedFcfa > 0
            ? Number((this.data.collectedFcfa / rate).toFixed(2))
            : Math.max(1, parsedAmount);
        const commEur = Math.max(0, this.data.commissionEur || 0);
        const netEur = Math.max(0, Number((grossEur - commEur).toFixed(2)));
        const cashSource = await promptCashSource({
          mode: 'in',
          defaultAmount: Math.max(0.01, grossEur),
          defaultBox: 'IRIS_VIREMENT',
          rateFcfa: rate,
          title: 'Source des fonds B2B',
        });
        if (!cashSource) {
          this.onToast('Sauvegarde B2B annulée : indiquez la source des fonds.', 'info');
          return;
        }
        const { pngDataUrl, pdfDataUrl } = await captureReceiptDataUrls(node);

        const form = {
          ...createDefaultFormData(),
          channel: 'virement' as const,
          status: 'ENVOYE' as const,
          executingService: 'B2B · CHREOL EMPIRE',
          transactionNumber: this.data.transactionId,
          senderName: this.data.senderName,
          senderPhone: '+237000000000',
          amountEur: Math.max(0.01, grossEur),
          virRecipientName: this.data.recipientName || 'Client B2B',
          virIban: this.data.recipientIban,
          virBic: this.data.recipientBic,
          operatorNote: `${this.data.transferTitle} (${this.data.currency === 'AUTRE' ? this.data.customCurrency : this.data.currency} ${this.data.amount}) · Encaissé: ${this.data.collectedFcfa.toLocaleString('fr-FR')} FCFA à ${rate} FCFA/€`,
        };
        const breakdown = calculateCommission({
          amountEur: form.amountEur,
          channel: 'virement',
          commissionManual: true,
          manualCommissionEur: commEur,
          commissionReason: `Facture B2B (taux vente ${rate} FCFA/€)`,
          exchangeRate: rate,
        });
        breakdown.netAmountEur = netEur;
        await saveReceiptToSupabase(
          {
            receiptNumber: b2bNumber,
            issuedAt: now,
            controlCode: generateLocalControlCode(b2bNumber, form.amountEur, getDateKey(now)),
            serviceType: 'B2B',
            duplicateNote,
            form: { ...form, cashBox: cashSource.cashBox, cashReceivedEur: cashSource.amountEur },
            breakdown,
            recipientDisplayName: this.data.recipientName || 'Client B2B',
            pngDataUrl,
            pdfDataUrl,
          },
          settings
        );
        if (notifyToast) {
          this.onToast(`Facture B2B ${b2bNumber} sauvegardée dans Supabase !`);
        }
      } catch (err) {
        if (notifyToast) {
          this.onToast(err instanceof Error ? err.message : 'Erreur sauvegarde B2B', 'error');
        }
      }
    };

    this.container.querySelector('#b2b-btn-save')?.addEventListener('click', () => {
      void saveB2BRecord(true);
    });

    this.container.querySelector('#b2b-export-png')?.addEventListener('click', async () => {
      const node = getNode();
      if (!node) return;
      await exportReceiptAsImage(node, getPrefix(), getSeg(), 'png');
      await saveB2BRecord(false);
      this.onToast('Facture B2B PNG téléchargée & sauvegardée !');
    });

    this.container.querySelector('#b2b-export-jpg')?.addEventListener('click', async () => {
      const node = getNode();
      if (!node) return;
      await exportReceiptAsImage(node, getPrefix(), getSeg(), 'jpeg');
      await saveB2BRecord(false);
      this.onToast('Facture B2B JPG téléchargée & sauvegardée !');
    });

    this.container.querySelector('#b2b-export-webp')?.addEventListener('click', async () => {
      const node = getNode();
      if (!node) return;
      await exportReceiptAsImage(node, getPrefix(), getSeg(), 'webp');
      await saveB2BRecord(false);
      this.onToast('Facture B2B WebP téléchargée & sauvegardée !');
    });

    this.container.querySelector('#b2b-export-pdf')?.addEventListener('click', async () => {
      const node = getNode();
      if (!node) return;
      await exportReceiptAsPdf(node, getPrefix(), getSeg());
      await saveB2BRecord(false);
      this.onToast('Facture B2B PDF téléchargée & sauvegardée !');
    });

    this.container.querySelector('#b2b-copy-img')?.addEventListener('click', async () => {
      const node = getNode();
      if (!node) return;
      await copyReceiptImageToClipboard(node);
      await saveB2BRecord(false);
      this.onToast('Facture B2B copiée & sauvegardée !');
    });

    this.container.querySelector('#b2b-export-wa')?.addEventListener('click', async () => {
      const node = getNode();
      if (!node) return;
      await shareReceiptOnWhatsApp(node, {
        receiptNumber: getPrefix(),
        recipientFilenameSegment: getSeg(),
        senderPhone: '',
        controlCode: this.data.transactionId.slice(0, 12),
      });
      await saveB2BRecord(false);
      this.onToast('Facture B2B prête pour WhatsApp & sauvegardée !');
    });
  }

  private applyScale(): void {
    const viewport = this.container.querySelector<HTMLElement>('#b2b-responsive-viewport');
    const wrapper = this.container.querySelector<HTMLElement>('#b2b-scale-wrapper');
    const node = this.container.querySelector<HTMLElement>('#b2b-export-node');
    if (!viewport || !wrapper || !node) return;

    const availableWidth = viewport.clientWidth;
    if (availableWidth <= 0) return;
    const nativeWidth = 560;
    const scale = availableWidth < nativeWidth ? availableWidth / nativeWidth : 1;

    wrapper.style.width = `${nativeWidth}px`;
    wrapper.style.transform = scale < 1 ? `scale(${scale.toFixed(4)})` : '';
    const nativeHeight = node.offsetHeight || 760;
    viewport.style.height = scale < 1 ? `${Math.ceil(nativeHeight * scale) + 16}px` : '';
  }

  private updatePreview(): void {
    const hint = this.container.querySelector('#b2b-calc-hint');
    if (hint) {
      const rate = this.data.sellRateFcfa > 0 ? this.data.sellRateFcfa : 700;
      const brutEur = this.data.collectedFcfa > 0 ? this.data.collectedFcfa / rate : 0;
      const netEur = Math.max(0, brutEur - (this.data.commissionEur || 0));
      hint.innerHTML = `Équivalent encaissé : <strong class="text-[#F3EEE4]">${brutEur.toFixed(2)} €</strong> · Commission : <strong class="text-[#C4A46A]">${(this.data.commissionEur || 0).toFixed(2)} €</strong> · Net viré : <strong class="text-[#8EAA88]">${netEur.toFixed(2)} €</strong>`;
    }

    const slot = this.container.querySelector('#b2b-preview-slot');
    if (!slot) return;
    slot.innerHTML = renderB2BPreview(this.data, this.assets);
    this.applyScale();
  }
}
