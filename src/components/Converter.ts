// src/components/Converter.ts
import { Calculator, getCommission } from '@/services/calculator';
import { getSendRate, getWithdrawalRate } from '@/services/dailyRates';
import { WhatsAppService } from '@/services/whatsapp';
import { generateUSSDCodes, copyUSSD } from '@/services/ussd';
import { detectNetwork, isCompletePhone, splitPhone } from '@/services/phone';
import { enhancePhoneInputs } from '@/components/PhoneField';
import { mountFormScan } from '@/components/FormScanAssist';
import {
  formatOrderCreatedBannerHtml,
  mapPaymentToServiceType,
  submitOrderWithNumber,
} from '@/services/orderSubmission';
import type { Direction } from '@/types';
import paypalImg   from '@/../assets/paypal.webp';
import mtnLogo     from '@/../assets/Mtn_Money.webp';
import orangeLogo  from '@/../assets/oange_Money.webp';
import envoiImg    from '@/../assets/envoi_d_argent.webp';
import irisImg     from '@/../assets/iris_payment.webp';
import alphaImg    from '@/../assets/alpha_bank.webp';
import piraeuImg   from '@/../assets/pireaus_bank.webp';
import zenImg      from '@/../assets/Zen_bank.webp';

const NET_LOGO: Record<string, string> = { MTN: mtnLogo, Orange: orangeLogo };

type PaymentMethod = 'cash' | 'iris' | 'bank' | 'paypal' | 'zen' | null;
type PayoutMethod = 'bank' | 'iris' | 'cash' | null;

const RESTAURANT = {
  title: 'Restaurant Pakistanais — Tenedou 4',
  line: 'Tenedou 4, Platia Amerikis, 11252 Athènes, Grèce',
  maps: 'https://www.google.com/maps/search/?api=1&query=Tenedou+4+Platia+Amerikis+11252+Athens',
};

const mapsLink = () =>
  `<a href="${RESTAURANT.maps}" target="_blank" rel="noopener noreferrer"
      class="inline-flex items-center gap-1.5 mt-2 text-sm font-extrabold text-blue-700 underline underline-offset-2">
     📍 Ouvrir la localisation Google Maps
   </a>`;

const WA_ICON = `<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004c-1.775 0-3.548-.534-5.058-1.597l-.22-.155-2.33.61.62-2.27-.148-.236c-.99-1.577-1.514-3.397-1.514-5.268 0-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>`;

export interface ConverterOptions {
  networks?: string[];   // Available networks (default: ['Orange', 'MTN'])
  countryName?: string;  // Country label for WhatsApp message
}

export class Converter {
  private container: HTMLElement;
  private direction: Direction = 'EUR_TO_CFA';
  private result: ReturnType<typeof Calculator.calculate> | null = null;
  private isSyncing = false;
  private selectedPayment: PaymentMethod = null;
  private selectedNetwork: string | null = null;
  private opts: ConverterOptions;
  private escBound = false;
  private destinationLabel = '';
  private payout: PayoutMethod = null;
  private ussdCodes = { mtn: '', orange: '' };

  constructor(container: HTMLElement, opts: ConverterOptions = {}) {
    this.container = container;
    this.opts = { networks: opts.networks ?? ['Orange', 'MTN'], countryName: opts.countryName };
    this.render(); // render() programme déjà bindEvents()
  }

  private render(): void {
    const isEURToCFA = this.direction === 'EUR_TO_CFA';
    const nets = this.opts.networks!;

    this.container.innerHTML = `
      <!-- ══════════ Bandeau CTA — Informations à l'entrée ══════════ -->
      <div class="cta-info-banner">
        <div class="flex items-center gap-3">
          <span class="cta-info-icon">💬</span>
          <div>
            <p class="font-extrabold text-sm">Une question avant de commencer ?</p>
            <p class="text-xs text-blue-200/90 mt-0.5">Informations, tarifs et disponibilités — réponse sur WhatsApp, 7j/7 de 8h à 22h</p>
          </div>
        </div>
        <button type="button" data-wa-contact data-wa-context="Demande d'informations — avant de commencer (simulateur)" class="btn-gold flex-shrink-0">
          ${WA_ICON}
          <span>Demander des informations</span>
        </button>
      </div>

      <!-- ══════════ Grille : saisie + récapitulatif + étapes ══════════ -->
      <div class="grid lg:grid-cols-5 gap-6 items-start">

        <!-- ──── Colonne saisie ──── -->
        <div class="lg:col-span-3 lg:row-start-1 space-y-5">

          <!-- Toggle Envoi / Retrait -->
          <div class="flex justify-center">
            <div class="dir-toggle">
              <button data-dir="EUR_TO_CFA" class="dir-btn ${isEURToCFA ? 'dir-btn-active' : ''}">
                <span class="text-base font-extrabold">💶 Envoi</span>
                <span class="text-[11px] font-medium opacity-80">EUR → CFA · Vers l'Afrique</span>
              </button>
              <button data-dir="CFA_TO_EUR" class="dir-btn ${!isEURToCFA ? 'dir-btn-active' : ''}">
                <span class="text-base font-extrabold">🌍 Retrait</span>
                <span class="text-[11px] font-medium opacity-80">CFA → EUR · Vers l'Europe</span>
              </button>
            </div>
          </div>

          ${this.destinationLabel ? `
          <div class="dest-banner">
            <span>${isEURToCFA ? 'Envoi EUR → CFA' : 'Retrait CFA → EUR'}</span>
            <strong>${this.destinationLabel}</strong>
          </div>` : ''}

          <!-- ÉTAPE 1 — Montant (EUR ou CFA XAF) -->
          <div class="amount-card">
            <p class="step-label">Étape 1 — Entrez le montant en EUR ou en CFA XAF</p>

            <div class="amount-field">
              <div>
                <label for="eur-input" class="amount-label">
                  ${isEURToCFA ? 'Euros à envoyer' : 'Euros à recevoir'}
                </label>
                <input type="number" id="eur-input" min="0" step="0.01" placeholder="0,00"
                       inputmode="decimal" class="amount-input"/>
              </div>
              <span class="currency-pill pill-eur">€ EUR</span>
            </div>

            <!-- Budget total, commission incluse -->
            <div class="amount-field amount-field-total">
              <div>
                <label for="total-input" class="amount-label">
                  ${isEURToCFA
                    ? 'Budget total · commission incluse'
                    : 'Valeur totale · commission incluse'}
                </label>
                <input type="number" id="total-input" min="0" step="0.01" placeholder="Ex : 150"
                       inputmode="decimal" class="amount-input"/>
              </div>
              <span class="currency-pill pill-total">€ TOTAL</span>
            </div>

            <div class="swap-divider">
              <span class="swap-line"></span>
              <span class="swap-badge">⇅ Taux ${isEURToCFA ? `1 € = ${getSendRate()} FCFA` : `${getWithdrawalRate()} FCFA = 1 €`}</span>
              <span class="swap-line"></span>
            </div>

            <div class="amount-field">
              <div>
                <label for="cfa-input" class="amount-label">
                  ${isEURToCFA ? 'CFA XAF reçus par le bénéficiaire' : 'CFA XAF à déposer'}
                </label>
                <input type="number" id="cfa-input" min="0" step="100" placeholder="0"
                       inputmode="numeric" class="amount-input"/>
              </div>
              <span class="currency-pill pill-cfa">CFA XAF</span>
            </div>

            <p class="rate-hint">
              <span class="rate-hint-long">🔒 Taux garanti · Commission transparente <strong>3 € par tranche de 100 €</strong> ·
              Entrez votre <strong>budget total</strong> : la part transférée et la commission s'affichent séparément</span>
              <span class="rate-hint-short">🔒 3 € / 100 € · le total sépare le transfert et la commission</span>
            </p>
          </div>
        </div>

        <!-- ──── Récapitulatif premium — toujours visible ──── -->
        <div class="lg:col-span-2 lg:row-start-1 lg:row-span-2">
          <div id="result-display" class="summary-panel lg:sticky lg:top-24">
            <div class="summary-head">
              <span class="summary-badge">📊 RÉCAPITULATIF EN DIRECT</span>
              <h3 class="summary-title">${isEURToCFA ? 'Votre envoi EUR → CFA' : 'Votre retrait CFA → EUR'}</h3>
              <p class="summary-sub">Tous les éléments sous vos yeux, sans surprise.</p>
            </div>
            <div class="summary-body">
              <div class="summary-row">
                <span>Taux appliqué</span>
                <b id="res-rate">${isEURToCFA ? `1 EUR = ${getSendRate()} FCFA` : `${getWithdrawalRate()} FCFA = 1 EUR`}</b>
              </div>
              <div class="summary-row">
                <span>${isEURToCFA ? 'Montant envoyé <em class="comm-hint">sans commission</em>' : 'Vous déposez'}</span>
                <b id="res-sent">—</b>
              </div>
              ${isEURToCFA ? `
              <div class="summary-row">
                <span>Commission <em class="comm-hint">3 € / 100 €</em></span>
                <b id="res-commission">—</b>
              </div>
              <div class="summary-row row-total">
                <span>Total à payer <em class="comm-hint">avec commission</em></span>
                <b id="res-total">—</b>
              </div>
              ` : `
              <div class="summary-row">
                <span>Équivalent brut <em class="comm-hint">commission incluse</em></span>
                <b id="res-gross">—</b>
              </div>
              <div class="summary-row">
                <span>Commission <em class="comm-hint">3 € / 100 €</em></span>
                <b id="res-commission">—</b>
              </div>
              `}
              <div class="summary-hero">
                <span>${isEURToCFA ? '🎁 Le bénéficiaire reçoit' : '🎁 Vous recevez <em class="comm-hint">commission déduite</em>'}</span>
                <b id="res-received">—</b>
              </div>
              ${!isEURToCFA ? `<p class="text-[11px] text-blue-200/70 text-center italic">* Montant net arrondi à l'euro inférieur</p>` : ''}
            </div>
            <div class="summary-trust">
              <span>⚡ Reçu dès 5 min</span>
              <span>🔒 Sécurisé</span>
              <span>✅ 7j/7 · 8h–22h</span>
            </div>
          </div>
        </div>

        <!-- ──── Étapes 2 → 4 (Envoi EUR → CFA) ──── -->
        <div class="lg:col-span-3 lg:row-start-2 space-y-5">
          ${isEURToCFA ? `
          <!-- ÉTAPE 2 — Bénéficiaire -->
          <div id="benef-section" class="hidden bg-blue-50/70 rounded-2xl p-5 border border-blue-200 space-y-3 shadow-sm">
            <p class="step-label text-blue-400">
              Étape 2 — Informations du bénéficiaire
            </p>
            <div class="space-y-3">
              <div>
                <label class="block text-sm font-semibold text-gray-700 mb-1">👤 Nom et Prénom</label>
                <input id="benef-name" type="text" placeholder="Ex: Jean DUPONT"
                       class="input-field w-full bg-white focus:ring-4 focus:ring-blue-100"/>
              </div>
              <div>
                <label class="block text-sm font-semibold text-gray-700 mb-1">📱 Numéro de téléphone</label>
                <div class="relative">
                  <input id="benef-phone" type="tel" placeholder="655123456"
                         class="input-field w-full bg-white focus:ring-4 focus:ring-blue-100"/>
                </div>
                <p id="phone-error" class="text-xs text-red-500 mt-1 hidden">Le numéro n'a pas le bon nombre de chiffres pour cet indicatif</p>
                <p id="phone-detect" class="text-xs mt-1 font-semibold hidden" aria-live="polite"></p>
              </div>
              <div>
                <label class="block text-sm font-semibold text-gray-700 mb-2">📶 Réseau Mobile</label>
                <div class="flex gap-3 flex-wrap">
                  ${nets.map(net => {
              const logo = NET_LOGO[net];
              const imgOrEmoji = logo
                ? `<img src="${logo}" alt="${net}" class="w-8 h-8 object-contain flex-shrink-0" onerror="this.outerHTML='<span class=&quot;text-xl&quot;>📶</span>'"/>`
                : `<span class="text-xl">📶</span>`;
              return `
                    <button data-network="${net}"
                            class="net-btn flex items-center gap-2 px-3 py-2.5 rounded-xl border-2 border-gray-200 bg-white
                                   hover:border-amber-500 hover:bg-amber-50 transition-all font-semibold text-sm text-gray-700">
                      ${imgOrEmoji}
                      <span>${net === 'MTN' ? 'MTN MoMo' : net === 'Orange' ? 'Orange Money' : net}</span>
                    </button>`;
            }).join('')}
                </div>
              </div>
            </div>
          </div>

          <!-- ÉTAPE 3 — Mode de paiement -->
          <div id="payment-section" class="hidden">
            <div class="bg-green-50/70 rounded-2xl p-5 border border-green-200 space-y-3 shadow-sm">
              <p class="step-label text-green-500">
                Étape 3 — Mode de paiement
              </p>
              <p class="text-xs text-gray-500">Comment nous envoyez-vous l'argent depuis la Grèce/Europe ?</p>
              <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                <button data-payment="cash"
                        class="pay-btn flex flex-col items-center gap-1 p-3 rounded-xl border-2 border-gray-200 bg-white hover:border-green-500 hover:bg-green-50 transition-all text-center">
                  <span class="text-2xl">💵</span>
                  <span class="text-xs font-bold text-gray-700">Cash</span>
                  <span class="text-xs text-gray-400">Athènes</span>
                </button>
                <button data-payment="iris"
                        class="pay-btn flex flex-col items-center gap-1 p-3 rounded-xl border-2 border-gray-200 bg-white hover:border-blue-500 hover:bg-blue-50 transition-all text-center">
                  <span class="text-2xl">📲</span>
                  <span class="text-xs font-bold text-gray-700">IRIS</span>
                  <span class="text-xs text-gray-400">Grèce</span>
                </button>
                <button data-payment="bank"
                        class="pay-btn flex flex-col items-center gap-1 p-3 rounded-xl border-2 border-gray-200 bg-white hover:border-indigo-500 hover:bg-indigo-50 transition-all text-center">
                  <span class="text-2xl">🏦</span>
                  <span class="text-xs font-bold text-gray-700">Banque</span>
                  <span class="text-xs text-gray-400">IBAN</span>
                </button>
                <button data-payment="paypal"
                        class="pay-btn flex flex-col items-center gap-1 p-3 rounded-xl border-2 border-gray-200 bg-white hover:border-sky-500 hover:bg-sky-50 transition-all text-center">
                  <span class="text-2xl">🅿️</span>
                  <span class="text-xs font-bold text-gray-700">PayPal</span>
                  <span class="text-xs text-gray-400">Intl.</span>
                </button>
                <button data-payment="zen"
                        class="pay-btn flex flex-col items-center gap-1 p-3 rounded-xl border-2 border-gray-200 bg-white hover:border-purple-500 hover:bg-purple-50 transition-all text-center col-span-2 sm:col-span-1">
                  <span class="text-2xl">🌐</span>
                  <span class="text-xs font-bold text-gray-700">ZEN</span>
                  <span class="text-xs text-gray-400">SEPA</span>
                </button>
              </div>
              <div id="payment-details" class="hidden"></div>
            </div>
          </div>

          <!-- ÉTAPE 4 — Envoyez la preuve -->
          <div id="proof-section" class="hidden bg-amber-50/80 rounded-2xl p-5 border border-amber-200 shadow-sm">
            <p class="step-label text-amber-500">Étape 4 — Envoyez la preuve</p>
            <p class="text-sm text-amber-800">
              Après votre paiement, veuillez envoyer la preuve (capture d'écran ou photo) sur WhatsApp : <strong>+30 697 359 8677</strong>, ou en validant sur le bouton « Soumettre ma demande via WhatsApp ».
            </p>
            <label class="terms-check">
              <input type="checkbox" id="accept-terms" />
              <span>J'ai lu et j'accepte les conditions de traitement de la commande, j'envoie de la preuve sur WhatsApp pour le transfert.</span>
            </label>
            <p id="terms-error" class="hidden text-sm font-semibold text-red-600">Cochez la case pour confirmer que vous avez lu et compris.</p>
          </div>` : ''}

          <!-- USSD (CFA → EUR uniquement) -->
          ${!isEURToCFA ? `
          <div id="ussd-section" class="hidden space-y-4">
            <div class="bg-amber-50 rounded-2xl p-5 border border-amber-300 shadow-sm">
              <p class="step-label text-amber-700">Étape 2 — Paiement depuis le Cameroun</p>
              <p class="text-sm text-slate-700 mb-3">Choisissez comment vous envoyez l'argent : Orange Money ou MTN MoMo.</p>
              <div class="flex flex-wrap gap-3">
                <button type="button" data-cm="Orange" class="cm-net flex items-center gap-2 px-4 py-3 rounded-xl border-2 border-orange-200 bg-white text-slate-800 font-bold">
                  <img src="${orangeLogo}" alt="" class="w-8 h-8 object-contain"/> Orange Money
                </button>
                <button type="button" data-cm="MTN" class="cm-net flex items-center gap-2 px-4 py-3 rounded-xl border-2 border-yellow-200 bg-white text-slate-800 font-bold">
                  <img src="${mtnLogo}" alt="" class="w-8 h-8 object-contain"/> MTN MoMo
                </button>
              </div>
              <div id="cm-code-box" class="hidden mt-4 bg-white rounded-xl p-3 border border-slate-200">
                <div class="flex items-center justify-between gap-2 mb-2">
                  <span id="cm-code-label" class="text-sm font-bold text-slate-800"></span>
                  <button type="button" id="copy-cm" class="text-xs bg-slate-800 text-white px-3 py-1.5 rounded-lg font-semibold">📋 Copier</button>
                </div>
                <code id="cm-code" class="text-sm font-mono text-slate-900 break-all"></code>
              </div>
            </div>

            <div id="gr-receive-section" class="hidden bg-sky-50 rounded-2xl p-5 border border-sky-200 shadow-sm">
              <p class="step-label text-sky-800">Étape 3 — Recevoir l'argent en Grèce</p>
              <p class="text-sm text-slate-700">Le virement et IRIS arrivent directement sur le compte : c'est le plus rapide. Les espèces se retirent sur place, il faut donc se rendre au restaurant.</p>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3">
                <button type="button" data-payout="bank" class="payout-btn p-3 rounded-xl border-2 border-slate-200 bg-white text-slate-800 font-bold text-sm">🏦 Virement bancaire</button>
                <button type="button" data-payout="iris" class="payout-btn p-3 rounded-xl border-2 border-slate-200 bg-white text-slate-800 font-bold text-sm">📲 IRIS<span class="block text-[11px] font-semibold text-slate-500">Grèce uniquement</span></button>
                <button type="button" data-payout="cash" class="payout-btn p-3 rounded-xl border-2 border-slate-200 bg-white text-slate-800 font-bold text-sm">💵 Espèces</button>
              </div>
              <div id="payout-details" class="hidden mt-3"></div>
              <p id="payout-error" class="hidden mt-2 text-sm font-semibold text-red-600"></p>
            </div>
          </div>` : ''}
        </div>
      </div>

      <!-- Étape finale — WhatsApp -->
      <button id="whatsapp-btn"
              class="hidden w-full mt-6 flex items-center justify-center gap-3 py-4 px-6 rounded-2xl text-lg font-extrabold text-[#100E0B]
                     bg-[#C4A46A] hover:brightness-105
                     shadow-xl hover:shadow-2xl transition-all active:scale-[0.98]">
        ${WA_ICON.replace('w-5 h-5', 'w-7 h-7')}
        <span>${isEURToCFA ? 'Soumettre ma demande via WhatsApp' : 'Valider mon retrait sur WhatsApp'}</span>
      </button>
      <div id="converter-order-banner"></div>
    `;

    // Réaffiche le récapitulatif si un calcul existait avant re-render
    if (this.result) this.updateDisplay();

    setTimeout(() => this.bindEvents(), 0);
  }

  /** Ouvre le simulateur sur une destination choisie depuis le globe. */
  focusDestination(place: { name: string; city: string }, direction: Direction): void {
    this.destinationLabel = `${place.name} · ${place.city}`;
    this.direction = direction;
    this.selectedPayment = null;
    this.selectedNetwork = null;
    this.payout = null;
    this.result = null;
    this.render();
    const el = document.getElementById('converter-container');
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.classList.remove('converter-pop');
    requestAnimationFrame(() => el?.classList.add('converter-pop'));
  }

  private bindEvents(): void {
    this.container.querySelectorAll('[data-dir]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const dir = (e.currentTarget as HTMLElement).dataset.dir as Direction;
        if (dir && dir !== this.direction) {
          this.direction = dir;
          this.selectedPayment = null;
          this.selectedNetwork = null;
          this.payout = null;
          this.result = null;
          this.render();
        }
      });
    });

    const eurInput = this.container.querySelector('#eur-input') as HTMLInputElement;
    if (eurInput) {
      eurInput.addEventListener('input', (e) => {
        const val = parseFloat((e.target as HTMLInputElement).value);
        if (!isNaN(val) && val > 0) this.calculateFromEUR(val);
        else this.hideResults();
      });
    }

    const cfaInput = this.container.querySelector('#cfa-input') as HTMLInputElement;
    if (cfaInput) {
      cfaInput.addEventListener('input', (e) => {
        const val = parseFloat((e.target as HTMLInputElement).value);
        if (!isNaN(val) && val > 0) this.calculateFromCFA(val);
        else this.hideResults();
      });
    }

    const totalInput = this.container.querySelector('#total-input') as HTMLInputElement;
    if (totalInput) {
      totalInput.addEventListener('input', (e) => {
        const val = parseFloat((e.target as HTMLInputElement).value);
        if (!isNaN(val) && val > 0) this.calculateFromTotal(val);
        else this.hideResults();
      });
    }

    this.container.querySelector('#copy-cm')?.addEventListener('click', async (e) => {
      const code = this.container.querySelector('#cm-code')?.textContent;
      if (code) await this.copyWithFeedback(e.currentTarget as HTMLElement, code);
    });

    this.container.querySelectorAll('.cm-net').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const net = (e.currentTarget as HTMLElement).dataset.cm;
        if (net === 'Orange' || net === 'MTN') this.selectCmNetwork(net);
      });
    });

    this.container.querySelectorAll('.payout-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const kind = (e.currentTarget as HTMLElement).dataset.payout as PayoutMethod;
        if (kind) this.selectPayout(kind);
      });
    });

    this.container.querySelectorAll('.pay-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const method = (e.currentTarget as HTMLElement).dataset.payment as PaymentMethod;
        if (method) this.selectPayment(method);
      });
    });

    this.container.querySelectorAll('.net-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const net = (e.currentTarget as HTMLElement).dataset.network!;
        this.selectedNetwork = net;
        this.highlightNetwork(net);
      });
    });

    const phoneInput = this.container.querySelector('#benef-phone') as HTMLInputElement;
    if (phoneInput) {
      phoneInput.addEventListener('input', () => {
        const err = this.container.querySelector('#phone-error') as HTMLElement;
        const parsed = splitPhone(phoneInput.value);
        if (err) err.classList.toggle('hidden', !parsed.national || isCompletePhone(phoneInput.value));
        this.updatePhoneDetection(phoneInput.value);
      });
    }

    const waBtn = this.container.querySelector('#whatsapp-btn') as HTMLButtonElement | null;
    waBtn?.addEventListener('click', () => this.sendToWhatsApp());
    const terms = this.container.querySelector('#accept-terms') as HTMLInputElement | null;
    const syncTerms = () => {
      const on = !!terms?.checked;
      waBtn?.classList.toggle('opacity-60', !!terms && !on);
      if (on) this.container.querySelector('#terms-error')?.classList.add('hidden');
    };
    terms?.addEventListener('change', syncTerms);
    syncTerms();

    if (!this.escBound) {
      this.escBound = true;
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') this.closeLightbox();
      });
    }

    enhancePhoneInputs(this.container);
    mountFormScan(this.container, this.container.querySelector('.amount-card'));
  }

  private cashZoom = 1;

  private bindCashPreview(root: ParentNode): void {
    const btn = root.querySelector('#cash-img-btn');
    btn?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const img = btn.querySelector('img') as HTMLImageElement | null;
      if (img?.src) this.openCashLightbox(img.src);
    });
  }

  private openCashLightbox(src: string): void {
    this.closeLightbox();
    this.cashZoom = 1;
    const lb = document.createElement('div');
    lb.id = 'cash-lightbox';
    lb.className = 'cash-lightbox';
    lb.innerHTML = `
      <div class="cash-lb-bar">
        <button type="button" data-zoom="out" aria-label="Zoom arrière">−</button>
        <button type="button" data-zoom="in" aria-label="Zoom avant">+</button>
        <button type="button" data-zoom="close" class="cash-lb-close" aria-label="Fermer">Fermer ×</button>
      </div>
      <div class="cash-lb-stage"><img src="${src}" alt="Exemple de dépôt en espèces à Athènes" /></div>`;
    document.body.appendChild(lb);
    document.body.style.overflow = 'hidden';
    const img = lb.querySelector('img') as HTMLImageElement;
    const apply = () => { img.style.transform = `scale(${this.cashZoom})`; };
    apply();
    lb.addEventListener('click', (e) => {
      const zoom = (e.target as HTMLElement).closest('[data-zoom]') as HTMLElement | null;
      if (zoom?.dataset.zoom === 'in') this.cashZoom = Math.min(4, +(this.cashZoom + 0.35).toFixed(2));
      else if (zoom?.dataset.zoom === 'out') this.cashZoom = Math.max(1, +(this.cashZoom - 0.35).toFixed(2));
      else if (zoom?.dataset.zoom === 'close' || e.target === lb || (e.target as HTMLElement).classList.contains('cash-lb-stage')) {
        this.closeLightbox();
        return;
      } else return;
      apply();
    });
    lb.querySelector('.cash-lb-stage')?.addEventListener('wheel', (ev) => {
      const wheel = ev as WheelEvent;
      wheel.preventDefault();
      this.cashZoom = Math.min(4, Math.max(1, this.cashZoom + (wheel.deltaY < 0 ? 0.2 : -0.2)));
      apply();
    }, { passive: false });
  }

  private closeLightbox(): void {
    document.getElementById('cash-lightbox')?.remove();
    document.body.style.overflow = '';
  }

  /** Met en évidence un bouton réseau (sélection manuelle ou détectée) */
  private highlightNetwork(net: string): void {
    this.container.querySelectorAll('.net-btn').forEach(b => {
      const el = b as HTMLElement;
      const active = el.dataset.network === net;
      el.classList.toggle('border-amber-500', active);
      el.classList.toggle('bg-amber-50', active);
      el.classList.toggle('border-gray-200', !active);
      el.classList.toggle('ring-2', active);
      el.classList.toggle('ring-amber-400/60', active);
    });
  }

  /**
   * Détecte l'opérateur camerounais d'après le préfixe et sélectionne
   * automatiquement MTN MoMo ou Orange Money. L'utilisateur garde la
   * possibilité de cliquer sur l'autre réseau.
   */
  private updatePhoneDetection(digits: string): void {
    const hint = this.container.querySelector('#phone-detect') as HTMLElement | null;
    if (!hint) return;
    const nets = this.opts.networks ?? [];

    if (splitPhone(digits).national.length < 2) {
      hint.classList.add('hidden');
      return;
    }

    const det = detectNetwork(digits);
    if (!det) {
      hint.classList.add('hidden');
      return;
    }
    hint.classList.remove('hidden');

    if (det.operator && nets.includes(det.operator)) {
      this.selectedNetwork = det.operator;
      this.highlightNetwork(det.operator);
      hint.textContent = `✅ ${det.country} · ${det.label} détecté automatiquement (préfixe ${det.prefix})`;
      hint.className = 'text-xs mt-1 font-semibold text-emerald-600';
    } else if (det.operator) {
      this.selectedNetwork = null;
      this.highlightNetwork('');
      hint.textContent = `⚠️ ${det.country} · ${det.label} (préfixe ${det.prefix}) — choisissez le réseau manuellement`;
      hint.className = 'text-xs mt-1 font-semibold text-amber-600';
    } else {
      this.selectedNetwork = null;
      this.highlightNetwork('');
      hint.textContent = `Pays ${det.country || '+' + det.dial}. Sélectionnez le réseau manuellement.`;
      hint.className = 'text-xs mt-1 font-semibold text-amber-600';
    }
  }

  private selectPayment(method: PaymentMethod): void {
    this.selectedPayment = method;

    this.container.querySelectorAll('.pay-btn').forEach(btn => {
      const el = btn as HTMLElement;
      const active = el.dataset.payment === method;
      el.classList.toggle('ring-2', active);
      el.classList.toggle('ring-offset-1', active);
      el.classList.toggle('scale-105', active);
      const colors: Record<string, string> = { cash: 'ring-green-500', iris: 'ring-blue-500', bank: 'ring-indigo-500', paypal: 'ring-sky-500', zen: 'ring-purple-500' };
      Object.values(colors).forEach(c => el.classList.remove(c));
      if (active && method) el.classList.add(colors[method] || 'ring-blue-500');
    });

    const detailsEl = this.container.querySelector('#payment-details') as HTMLElement;
    if (!detailsEl) return;
    detailsEl.classList.remove('hidden');
    detailsEl.innerHTML = this.getPaymentHTML(method!);
    this.bindCashPreview(detailsEl);

    detailsEl.querySelectorAll('[data-copy]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const text = (e.currentTarget as HTMLElement).dataset.copy!;
        await this.copyWithFeedback(e.currentTarget as HTMLElement, text);
      });
    });
  }

  private getPaymentHTML(method: string): string {
    switch (method) {
      case 'cash':
        return `<div class="bg-white rounded-xl p-4 border border-green-200 space-y-3 mt-2">
          <div class="flex items-center gap-3"><span class="text-3xl">💵</span><div><h5 class="font-bold text-gray-800">Dépôt en Espèces — Athènes</h5></div></div>
          <div class="bg-green-50 border border-green-200 rounded-lg p-3 text-sm">
            <p class="font-semibold text-gray-800">📍 Tenedou 4 — Restaurant Pakistanais</p>
            <p class="text-gray-600 text-xs mt-0.5">${RESTAURANT.line}</p>
            ${mapsLink()}
          </div>
          <div class="bg-amber-50 border border-amber-300 rounded-lg p-3 text-sm text-amber-800">
            <p class="font-bold">📸 Obligatoire</p>
            <p class="text-xs mt-1">Prenez une <strong>photo du dépôt</strong> sur le comptoir et envoyez-la en <strong>privé sur WhatsApp</strong></p>
          </div>

          <!-- Image illustrative avec lightbox -->
          <div class="rounded-xl overflow-hidden border-2 border-dashed border-green-300 bg-green-50 p-3">
            <p class="text-xs font-semibold text-green-800 mb-2 flex items-center gap-1 flex-wrap">
              🖼️ Suivre l'exemple comme sur l'image
              <span class="text-gray-400 font-normal">(cliquer pour agrandir)</span>
            </p>
            <button type="button" id="cash-img-btn" class="cash-thumb">
              <img src="${envoiImg}" alt="Exemple de dépôt en espèces à Athènes"
                   onerror="this.closest('.rounded-xl').style.display='none'"/>
              <span>Agrandir · zoom</span>
            </button>
          </div>
        </div>`;

      case 'iris':
        return `<div class="bg-white rounded-xl p-4 border border-blue-200 space-y-3 mt-2">
          <div class="flex items-center gap-3">
            <img src="${irisImg}" alt="IRIS" class="w-12 h-12 object-contain rounded-lg border border-gray-100 shadow-sm flex-shrink-0"
                 onerror="this.outerHTML='<span class=\'text-3xl\'>📲</span>'"/>
            <h5 class="font-bold text-gray-800">IRIS — Virement Instantané Grèce</h5>
          </div>
          <div class="space-y-2">
            <div class="bg-blue-50 border border-blue-200 rounded-lg p-3 flex justify-between items-center">
              <div><p class="text-xs text-gray-500 uppercase">TSAYEM</p><p class="font-mono font-bold text-gray-800 text-lg">694 407 4660</p></div>
              <button data-copy="694 407 4660" class="text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg font-semibold">📋 Copier</button>
            </div>
            <div class="bg-blue-50 border border-blue-200 rounded-lg p-3 flex justify-between items-center">
              <div><p class="text-xs text-gray-500 uppercase">MBARGA</p><p class="font-mono font-bold text-gray-800 text-lg">694 358 1891</p></div>
              <button data-copy="694 358 1891" class="text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg font-semibold">📋 Copier</button>
            </div>
          </div>
        </div>`;

      case 'bank':
        return `<div class="bg-white rounded-xl p-4 border border-indigo-200 space-y-3 mt-2">
          <div class="flex items-center gap-3"><span class="text-3xl">🏦</span><h5 class="font-bold text-gray-800">Virement Bancaire — 2 options</h5></div>

          <div class="bg-indigo-50 border border-indigo-200 rounded-lg p-3 space-y-2">
            <div class="flex items-center gap-2 mb-1">
              <img src="${alphaImg}" alt="Alphabank" class="w-8 h-8 object-contain rounded flex-shrink-0"
                   onerror="this.style.display='none'"/>
              <p class="text-xs font-bold text-indigo-700 uppercase">A — Alphabank</p>
            </div>
            <div class="flex justify-between items-start gap-2">
              <div class="min-w-0"><p class="text-xs text-gray-500">IBAN</p><p class="font-mono text-xs font-bold text-gray-800 break-all">GR22 0140 1040 1040 0231 0027 911</p></div>
              <button data-copy="GR2201401040104002310027911" class="flex-shrink-0 text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-2 py-1.5 rounded-lg font-semibold">📋</button>
            </div>
            <p class="text-xs text-gray-700"><span class="text-gray-500">Nom :</span> Mathieu Mathilde Mbarga • <span class="text-gray-500">BIC :</span> CRBAGRAAXXX</p>
          </div>

          <div class="bg-indigo-50 border border-indigo-200 rounded-lg p-3 space-y-2">
            <div class="flex items-center gap-2 mb-1">
              <img src="${piraeuImg}" alt="Piraeus Bank" class="w-8 h-8 object-contain rounded flex-shrink-0"
                   onerror="this.style.display='none'"/>
              <p class="text-xs font-bold text-indigo-700 uppercase">B — Piraeus Bank SA</p>
            </div>
            <div class="flex justify-between items-start gap-2">
              <div class="min-w-0"><p class="text-xs text-gray-500">IBAN</p><p class="font-mono text-xs font-bold text-gray-800 break-all">GR25 0172 0980 0050 9811 4578 833</p></div>
              <button data-copy="GR2501720980005098114578833" class="flex-shrink-0 text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-2 py-1.5 rounded-lg font-semibold">📋</button>
            </div>
            <p class="text-xs text-gray-700"><span class="text-gray-500">Nom :</span> Tsayem Tchinda Blondel • <span class="text-gray-500">BIC :</span> PIRBGRAAXXX</p>
          </div>
        </div>`;

      case 'paypal':
        return `<div class="bg-white rounded-xl p-4 border border-sky-200 space-y-3 mt-2">
          <div class="flex items-center gap-3">
            <img src="${paypalImg}" alt="PayPal" class="w-12 h-12 object-contain rounded-lg border border-gray-100 shadow-sm flex-shrink-0"
                 onerror="this.outerHTML='<span class=\'text-3xl\'>🅿️</span>'"/>
            <h5 class="font-bold text-gray-800">PayPal — Paiement International</h5>
          </div>
          <div class="bg-sky-50 border border-sky-200 rounded-lg p-3 flex justify-between items-center">
            <div><p class="text-xs text-gray-500">Adresse PayPal</p><p class="font-mono font-bold text-gray-800">larambambo@gmail.com</p></div>
            <button data-copy="larambambo@gmail.com" class="text-xs bg-sky-600 hover:bg-sky-700 text-white px-3 py-1.5 rounded-lg font-semibold">📋 Copier</button>
          </div>
          <p class="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">⚠️ Envoyez comme <strong>"Famille et amis"</strong></p>
        </div>`;

      case 'zen':
        return `<div class="bg-white rounded-xl p-4 border border-purple-200 space-y-3 mt-2">
          <div class="flex items-center gap-3">
            <img src="${zenImg}" alt="ZEN Bank" class="w-12 h-12 object-contain rounded-lg border border-gray-100 shadow-sm flex-shrink-0"
                 onerror="this.outerHTML='<span class=\'text-3xl\'>🌐</span>'"/>
            <h5 class="font-bold text-gray-800">ZEN — Virement International SEPA</h5>
          </div>
          <div class="bg-purple-50 border border-purple-200 rounded-lg p-3 space-y-2">
            <div class="flex justify-between items-start gap-2">
              <div class="min-w-0"><p class="text-xs text-gray-500">IBAN</p><p class="font-mono text-xs font-bold text-gray-800 break-all">LT08 3130 0101 2199 6568</p></div>
              <button data-copy="LT083130010121996568" class="flex-shrink-0 text-xs bg-purple-600 hover:bg-purple-700 text-white px-2 py-1.5 rounded-lg font-semibold">📋</button>
            </div>
            <p class="text-xs text-gray-700"><span class="text-gray-500">BIC :</span> <strong>BZENLT22</strong> • <span class="text-gray-500">Titulaire :</span> BLONDEL TSAYEM TCHINDA</p>
            <p class="text-xs text-gray-500">Lefkosias 15, 11252 Athènes, GREECE — ZEN (Lituanie)</p>
          </div>
        </div>`;

      default: return '';
    }
  }

  private async copyWithFeedback(btn: HTMLElement, text: string): Promise<void> {
    const ok = await copyUSSD(text);
    const orig = btn.textContent;
    btn.textContent = ok ? '✅ Copié !' : '❌ Échec';
    btn.classList.add(ok ? 'bg-green-600' : 'bg-red-600');
    setTimeout(() => { btn.textContent = orig; btn.classList.remove('bg-green-600', 'bg-red-600'); }, 2000);
  }

  private calculateFromEUR(amountEUR: number): void {
    if (this.isSyncing) return;
    this.isSyncing = true;
    const cfaInput = this.container.querySelector('#cfa-input') as HTMLInputElement;
    const totalInput = this.container.querySelector('#total-input') as HTMLInputElement;
    const isEURToCFA = this.direction === 'EUR_TO_CFA';
    try {
      if (isEURToCFA) {
        const commission = getCommission(amountEUR);
        const totalToPay = amountEUR + commission;
        const amountReceived = Math.round(amountEUR * getSendRate());
        this.result = { direction: 'EUR_TO_CFA', amountSent: amountEUR, currencySent: 'EUR', amountReceived, currencyReceived: 'CFA', commission, totalToPay };
        if (cfaInput) cfaInput.value = amountReceived.toString();
        if (totalInput) totalInput.value = this.inputNum(totalToPay);
      } else {
        // Le client saisit le NET reçu → on retrouve le brut (commission incluse)
        const grossEUR = this.grossFromNet(amountEUR);
        const commission = getCommission(grossEUR);
        const amountToDeposit = Math.round(grossEUR * getWithdrawalRate());
        this.result = { direction: 'CFA_TO_EUR', amountSent: amountToDeposit, currencySent: 'CFA', amountReceived: amountEUR, currencyReceived: 'EUR', commission, totalToPay: amountToDeposit };
        if (cfaInput) cfaInput.value = amountToDeposit.toString();
        if (totalInput) totalInput.value = this.inputNum(grossEUR);
        this.generateUSSDDisplay(amountToDeposit);
      }
      this.updateDisplay();
    } catch { this.hideResults(); }
    this.isSyncing = false;
  }

  private calculateFromCFA(amountCFA: number): void {
    if (this.isSyncing) return;
    this.isSyncing = true;
    const eurInput = this.container.querySelector('#eur-input') as HTMLInputElement;
    const totalInput = this.container.querySelector('#total-input') as HTMLInputElement;
    const isEURToCFA = this.direction === 'EUR_TO_CFA';
    try {
      if (isEURToCFA) {
        const amountReceived = amountCFA;
        const amountSent = amountCFA / getSendRate();
        const commission = getCommission(amountSent);
        const totalToPay = amountSent + commission;
        this.result = { direction: 'EUR_TO_CFA', amountSent, currencySent: 'EUR', amountReceived, currencyReceived: 'CFA', commission, totalToPay };
        if (eurInput) eurInput.value = this.inputNum(amountSent);
        if (totalInput) totalInput.value = this.inputNum(totalToPay);
      } else {
        const grossEUR = amountCFA / getWithdrawalRate();
        const commission = getCommission(grossEUR);
        const amountReceived = Math.max(0, Math.floor(grossEUR - commission));
        this.result = { direction: 'CFA_TO_EUR', amountSent: amountCFA, currencySent: 'CFA', amountReceived, currencyReceived: 'EUR', commission, totalToPay: amountCFA };
        if (eurInput) eurInput.value = amountReceived.toString();
        if (totalInput) totalInput.value = this.inputNum(grossEUR);
        this.generateUSSDDisplay(amountCFA);
      }
      this.updateDisplay();
    } catch { this.hideResults(); }
    this.isSyncing = false;
  }

  /**
   * Le client saisit son BUDGET TOTAL, commission incluse.
   * — Envoi  : total = net + commission(net)  → on résout le net par tranche.
   * — Retrait: total = brut ; commission prélevée dessus → net = brut − commission(brut).
   */
  private calculateFromTotal(totalEUR: number): void {
    if (this.isSyncing) return;
    this.isSyncing = true;
    const eurInput = this.container.querySelector('#eur-input') as HTMLInputElement;
    const cfaInput = this.container.querySelector('#cfa-input') as HTMLInputElement;
    const isEURToCFA = this.direction === 'EUR_TO_CFA';
    try {
      if (isEURToCFA) {
        const amountSent = this.netFromTotal(totalEUR);
        const commission = getCommission(amountSent);
        const totalToPay = amountSent + commission;
        const amountReceived = Math.round(amountSent * getSendRate());
        this.result = { direction: 'EUR_TO_CFA', amountSent, currencySent: 'EUR', amountReceived, currencyReceived: 'CFA', commission, totalToPay };
        if (eurInput) eurInput.value = this.inputNum(amountSent);
        if (cfaInput) cfaInput.value = amountReceived.toString();
      } else {
        const grossEUR = totalEUR;
        const commission = getCommission(grossEUR);
        const amountReceived = Math.max(0, Math.floor(grossEUR - commission));
        const amountToDeposit = Math.round(grossEUR * getWithdrawalRate());
        this.result = { direction: 'CFA_TO_EUR', amountSent: amountToDeposit, currencySent: 'CFA', amountReceived, currencyReceived: 'EUR', commission, totalToPay: amountToDeposit };
        if (eurInput) eurInput.value = amountReceived.toString();
        if (cfaInput) cfaInput.value = amountToDeposit.toString();
        this.generateUSSDDisplay(amountToDeposit);
      }
      this.updateDisplay();
    } catch { this.hideResults(); }
    this.isSyncing = false;
  }

  /** Envoi : retrouve le montant net tel que net + commission(net) = budget total */
  private netFromTotal(total: number): number {
    for (let k = 1; k <= 500; k++) {
      const net = total - k * 3;
      if (net <= 0) break;
      if (getCommission(net) === k * 3) return net;
    }
    return Math.max(0, total - 3);
  }

  /** Retrait : retrouve le brut tel que brut − commission(brut) = net reçu */
  private grossFromNet(net: number): number {
    for (let k = 1; k <= 500; k++) {
      const gross = net + k * 3;
      if (getCommission(gross) === k * 3) return gross;
    }
    return net + 3;
  }

  /** Formate un nombre pour un <input> (pas de zéros superflus) */
  private inputNum(n: number): string {
    return String(parseFloat(n.toFixed(2)));
  }

  private generateUSSDDisplay(amountCFA: number): void {
    const ussdSection = this.container.querySelector('#ussd-section');
    if (!ussdSection) return;
    this.ussdCodes = generateUSSDCodes(amountCFA);
    ussdSection.classList.remove('hidden');
    if (this.selectedNetwork === 'Orange' || this.selectedNetwork === 'MTN') {
      const code = this.container.querySelector('#cm-code');
      if (code) code.textContent = this.selectedNetwork === 'MTN' ? this.ussdCodes.mtn : this.ussdCodes.orange;
      this.container.querySelector('#cm-code-box')?.classList.remove('hidden');
      this.container.querySelector('#gr-receive-section')?.classList.remove('hidden');
    }
  }

  private selectCmNetwork(net: 'Orange' | 'MTN'): void {
    this.selectedNetwork = net;
    this.container.querySelectorAll('.cm-net').forEach(btn => {
      const el = btn as HTMLElement;
      const on = el.dataset.cm === net;
      el.classList.toggle('border-amber-500', on);
      el.classList.toggle('bg-amber-50', on);
    });
    const box = this.container.querySelector('#cm-code-box') as HTMLElement | null;
    const label = this.container.querySelector('#cm-code-label');
    const code = this.container.querySelector('#cm-code');
    if (box) box.classList.remove('hidden');
    if (label) label.textContent = net === 'MTN' ? 'Code MTN MoMo' : 'Code Orange Money';
    if (code) code.textContent = net === 'MTN' ? this.ussdCodes.mtn : this.ussdCodes.orange;
    this.container.querySelector('#gr-receive-section')?.classList.remove('hidden');
    if (this.payout) this.selectPayout(this.payout);
  }

  private selectPayout(kind: PayoutMethod): void {
    if (!kind) return;
    this.payout = kind;
    this.container.querySelectorAll('.payout-btn').forEach(btn => {
      const el = btn as HTMLElement;
      const on = el.dataset.payout === kind;
      el.classList.toggle('border-sky-600', on);
      el.classList.toggle('bg-sky-100', on);
    });
    const details = this.container.querySelector('#payout-details') as HTMLElement | null;
    if (!details) return;
    details.classList.remove('hidden');
    details.innerHTML = this.payoutHTML(kind);
    this.container.querySelector('#payout-error')?.classList.add('hidden');
  }

  private payoutHTML(kind: Exclude<PayoutMethod, null>): string {
    if (kind === 'bank') {
      return `<div class="space-y-3 bg-white rounded-xl p-4 border border-slate-200">
        <p class="text-sm text-slate-700">Le montant est viré sur ce compte. Plus rapide que le retrait en espèces.</p>
        <label class="block text-sm font-semibold text-slate-800">Nom complet<input id="payout-name" type="text" class="input-field mt-1" placeholder="Nom et prénom du titulaire"/></label>
        <label class="block text-sm font-semibold text-slate-800">IBAN<input id="payout-iban" type="text" class="input-field mt-1" placeholder="GR.." autocomplete="off"/></label>
        <label class="block text-sm font-semibold text-slate-800">BIC ou code SWIFT<input id="payout-bic" type="text" class="input-field mt-1" placeholder="Ex. PIRBGRAA" autocomplete="off"/></label>
      </div>`;
    }
    if (kind === 'iris') {
      return `<div class="space-y-3 bg-white rounded-xl p-4 border border-slate-200">
        <p class="text-sm text-slate-700">IRIS est disponible uniquement en Grèce. Le montant arrive sur le compte lié à ce numéro.</p>
        <label class="block text-sm font-semibold text-slate-800">Numéro de téléphone
          <span class="mt-1 flex items-center rounded-xl border border-gray-300 bg-white focus-within:ring-2 focus-within:ring-blue-700">
            <span class="px-3 font-extrabold text-slate-900">+30</span>
            <input id="payout-phone" type="tel" inputmode="numeric" class="input-field border-0 focus:ring-0" placeholder="694 000 0000"/>
          </span>
        </label>
        <label class="block text-sm font-semibold text-slate-800">Nom complet affiché sur le compte<input id="payout-iris-name" type="text" class="input-field mt-1" placeholder="Comme sur le compte IRIS"/></label>
      </div>`;
    }
    return `<div class="bg-white rounded-xl p-4 border border-green-200 space-y-2">
      <p class="font-bold text-slate-900">Retrait en espèces — il faut se déplacer</p>
      <p class="text-sm text-slate-700">Contrairement au virement et à IRIS, l'argent n'arrive pas sur un compte. Vous le retirez au comptoir.</p>
      <p class="font-semibold text-slate-900">📍 ${RESTAURANT.title}</p>
      <p class="text-sm text-slate-700">${RESTAURANT.line}</p>
      ${mapsLink()}
    </div>`;
  }

  /** Met à jour une valeur du récapitulatif avec un flash doré si changement */
  private setVal(sel: string, text: string, flash = false): void {
    const el = this.container.querySelector(sel) as HTMLElement | null;
    if (!el || el.textContent === text) return;
    el.textContent = text;
    if (flash) {
      el.classList.remove('value-flash');
      void el.offsetWidth; // relance l'animation
      el.classList.add('value-flash');
    }
  }

  private updateDisplay(): void {
    if (!this.result) return;
    const isEURToCFA = this.direction === 'EUR_TO_CFA';
    const commLabel = Calculator.getCommissionLabel(this.result.amountSent, this.direction);

    if (isEURToCFA) {
      this.setVal('#res-sent', this.fmt(this.result.amountSent, 'EUR'));
      this.setVal('#res-commission', `− ${commLabel}`);
      this.setVal('#res-total', this.fmt(this.result.totalToPay, 'EUR'));
      this.setVal('#res-received', this.fmt(this.result.amountReceived, 'CFA'), true);
    } else {
      this.setVal('#res-sent', this.fmt(this.result.amountSent, 'CFA'));
      this.setVal('#res-gross', this.fmt(this.result.amountSent / getWithdrawalRate(), 'EUR'));
      this.setVal('#res-commission', `− ${commLabel}`);
      this.setVal('#res-received', this.fmt(this.result.amountReceived, 'EUR'), true);
    }

    const benef = this.container.querySelector('#benef-section') as HTMLElement;
    const payment = this.container.querySelector('#payment-section') as HTMLElement;
    const proof = this.container.querySelector('#proof-section') as HTMLElement;
    const whatsappBtn = this.container.querySelector('#whatsapp-btn') as HTMLElement;

    if (isEURToCFA) {
      if (benef) benef.classList.remove('hidden');
      if (payment) payment.classList.remove('hidden');
      if (proof) proof.classList.remove('hidden');
      if (this.selectedPayment) this.selectPayment(this.selectedPayment);
    }
    if (whatsappBtn) whatsappBtn.classList.remove('hidden');
  }

  private hideResults(): void {
    // Les étapes se masquent ; le récapitulatif reste visible avec des tirets
    ['#benef-section', '#payment-section', '#proof-section', '#ussd-section', '#whatsapp-btn'].forEach(sel => {
      this.container.querySelector(sel)?.classList.add('hidden');
    });
    ['#res-sent', '#res-commission', '#res-total', '#res-gross', '#res-received'].forEach(sel => {
      this.setVal(sel, '—');
    });
  }

  private fmt(amount: number, currency: string): string {
    if (currency === 'EUR') {
      return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
    }
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(amount).replace('XOF', 'FCFA');
  }

  private field(sel: string): string {
    return (this.container.querySelector(sel) as HTMLInputElement | null)?.value?.trim() || '';
  }

  /** Ligne WhatsApp du retrait, ou null si le parcours Grèce est incomplet. */
  private collectPayout(): string | null {
    const err = this.container.querySelector('#payout-error') as HTMLElement | null;
    const fail = (msg: string): null => {
      if (err) { err.textContent = msg; err.classList.remove('hidden'); }
      this.container.querySelector('#gr-receive-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return null;
    };
    if (this.selectedNetwork !== 'Orange' && this.selectedNetwork !== 'MTN') {
      return fail('Choisissez Orange Money ou MTN MoMo.');
    }
    if (!this.payout) return fail('Choisissez comment recevoir l\'argent en Grèce.');
    const code = this.selectedNetwork === 'MTN' ? this.ussdCodes.mtn : this.ussdCodes.orange;
    const head = `\n📶 Dépôt depuis le Cameroun: ${this.selectedNetwork}\n🔢 Code: ${code}`;
    if (this.payout === 'bank') {
      const name = this.field('#payout-name');
      const iban = this.field('#payout-iban').replace(/\s/g, '');
      const bic = this.field('#payout-bic').replace(/\s/g, '');
      if (!name || iban.length < 8 || bic.length < 6) return fail('Indiquez le nom complet, l\'IBAN et le BIC / SWIFT.');
      err?.classList.add('hidden');
      return `${head}\n🏦 Réception: virement bancaire\n👤 ${name}\nIBAN: ${iban}\nBIC: ${bic}`;
    }
    if (this.payout === 'iris') {
      const phone = this.field('#payout-phone').replace(/\D/g, '');
      const name = this.field('#payout-iris-name');
      if (phone.length < 8 || !name) return fail('Indiquez le numéro grec et le nom affiché sur le compte IRIS.');
      err?.classList.add('hidden');
      return `${head}\n📲 Réception: IRIS (Grèce)\n📱 +30 ${phone}\n👤 ${name}`;
    }
    err?.classList.add('hidden');
    return `${head}\n💵 Réception: espèces — je me rends au restaurant\n📍 ${RESTAURANT.title}\n${RESTAURANT.line}\n🗺 ${RESTAURANT.maps}`;
  }

  private async sendToWhatsApp(): Promise<void> {
    if (!this.result) return;
    const isEURToCFA = this.direction === 'EUR_TO_CFA';
    const commLabel = Calculator.getCommissionLabel(this.result.amountSent, this.direction);

    if (isEURToCFA) {
      const name = (this.container.querySelector('#benef-name') as HTMLInputElement)?.value?.trim();
      const phone = (this.container.querySelector('#benef-phone') as HTMLInputElement)?.value?.trim();
      if (!name || !phone || !isCompletePhone(phone)) {
        const benef = this.container.querySelector('#benef-section') as HTMLElement;
        benef?.scrollIntoView({ behavior: 'smooth' });
        const err = this.container.querySelector('#phone-error') as HTMLElement;
        if (err && phone && !isCompletePhone(phone)) err.classList.remove('hidden');
        return;
      }
      const terms = this.container.querySelector('#accept-terms') as HTMLInputElement | null;
      if (!terms?.checked) {
        this.container.querySelector('#terms-error')?.classList.remove('hidden');
        this.container.querySelector('#proof-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
    } else {
      const payoutLine = this.collectPayout();
      if (!payoutLine) return;
    }

    const name = (this.container.querySelector('#benef-name') as HTMLInputElement)?.value?.trim() || '';
    const phone = (this.container.querySelector('#benef-phone') as HTMLInputElement)?.value?.trim() || '';
    const network = this.selectedNetwork || '';
    const country = this.opts.countryName ? `📍 Pays: ${this.opts.countryName}\n` : '';

    const payLabels: Record<string, string> = { cash: 'Espèces (Pakistanais)', iris: 'IRIS', bank: 'Virement Bancaire', paypal: 'PayPal', zen: 'ZEN International' };
    const cashMaps = `\n📍 ${RESTAURANT.title}\n${RESTAURANT.line}\n🗺 ${RESTAURANT.maps}`;
    const payLine = isEURToCFA && this.selectedPayment
      ? `\n💳 Paiement: ${payLabels[this.selectedPayment]}${this.selectedPayment === 'cash' ? cashMaps : ''}`
      : '';
    const receiveLine = !isEURToCFA ? (this.collectPayout() || '') : '';
    const benefLine = isEURToCFA && name ? `\n👤 Bénéficiaire: ${name}\n📱 Téléphone: ${phone}\n📶 Réseau: ${network || 'non précisé'}` : '';

    const waBtn = this.container.querySelector('#whatsapp-btn') as HTMLButtonElement | null;
    const waLabel = waBtn?.querySelector('span');
    const prevLabel = waLabel?.textContent ?? '';
    if (waBtn) waBtn.disabled = true;
    if (waLabel) waLabel.textContent = 'Enregistrement de la commande…';

    const payoutName =
      (this.container.querySelector('#payout-bank-name') as HTMLInputElement)?.value?.trim() ||
      (this.container.querySelector('#payout-iris-name') as HTMLInputElement)?.value?.trim() ||
      'Client Retrait';
    const payoutContact =
      (this.container.querySelector('#payout-bank-iban') as HTMLInputElement)?.value?.trim() ||
      (this.container.querySelector('#payout-iris-phone') as HTMLInputElement)?.value?.trim() ||
      'Espèces Athènes';

    const orderResult = await submitOrderWithNumber({
      direction: this.direction,
      serviceType: mapPaymentToServiceType(isEURToCFA ? this.selectedPayment : this.payout, this.direction),
      clientName: isEURToCFA ? name : payoutName,
      clientPhone: isEURToCFA ? phone : payoutContact,
      country: this.opts.countryName || 'Zone CFA',
      operatorName: isEURToCFA ? (network || this.selectedPayment || undefined) : (this.payout || undefined),
      beneficiaryName: isEURToCFA ? name : payoutName,
      beneficiaryContact: isEURToCFA ? phone : payoutContact,
      amountSent: this.result.amountSent,
      currencySent: isEURToCFA ? 'EUR' : 'FCFA',
      commissionEur: isEURToCFA
        ? getCommission(this.result.amountSent)
        : getCommission(this.result.amountReceived),
      netReceive: this.result.amountReceived,
      currencyReceive: isEURToCFA ? 'FCFA' : 'EUR',
      notes: isEURToCFA ? `Paiement: ${this.selectedPayment ?? 'non précisé'}` : receiveLine,
    });

    if (waBtn) waBtn.disabled = false;
    if (waLabel) waLabel.textContent = prevLabel;

    let orderLine = '';
    const bannerEl = this.container.querySelector('#converter-order-banner');
    if (orderResult.isOk()) {
      const order = orderResult.unwrap();
      orderLine = `🧾 *N° Commande : ${order.order_number}*\n🔍 Suivi : commande.html?order=${encodeURIComponent(order.order_number)}\n\n`;
      if (bannerEl) bannerEl.innerHTML = formatOrderCreatedBannerHtml(order);
    }

    const message = `🔄 *DEMANDE DE CHANGE CHREOL EMPIRE*\n\n` +
      orderLine +
      `📊 Type: ${isEURToCFA ? 'EUR → CFA' : 'CFA → EUR'}\n` +
      country +
      `${isEURToCFA ? '💰 J\'envoie' : '📥 Je dépose'}: ${this.fmt(this.result.amountSent, isEURToCFA ? 'EUR' : 'CFA')}\n` +
      `📊 Commission: ${commLabel}\n` +
      `${isEURToCFA ? `💵 Total à payer: ${this.fmt(this.result.totalToPay, 'EUR')}\n` : ''}` +
      `🎁 *Reçu: ${this.fmt(this.result.amountReceived, isEURToCFA ? 'CFA' : 'EUR')}*` +
      benefLine +
      payLine +
      receiveLine +
      `\n\n✅ Je confirme.`;

    WhatsAppService.open({ phone: WhatsAppService.PHONE, text: encodeURIComponent(message) });
  }
}
