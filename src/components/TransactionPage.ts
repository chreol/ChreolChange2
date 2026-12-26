import {
  createClientOrder,
  getOrderProofSignedUrl,
  getStoredClientProfile,
  type ClientOrder,
  type ClientOrderService,
} from '@/services/clientOrders';
import { COUNTRY_OPTIONS } from '@/services/receiptCountries';
import { bindMobileMoneyAgreement, enhancePhoneInputs } from '@/components/PhoneField';
import { getSendRate, getWithdrawalRate } from '@/services/dailyRates';

export type TransactionChannelSlug = 'mobile-money' | 'paypal' | 'virement';
type PayoutMode = 'IRIS' | 'VIREMENT' | 'ESPECES' | 'MOMO';

interface ChannelMeta {
  channel: 'MOMO' | 'PAYPAL' | 'VIREMENT';
  feePerBracket: number;
  accentBorder: string;
  accentBtn: string;
  envoiTitle: string;
  retraitTitle: string;
  envoiBadge: string;
  retraitBadge: string;
  envoiSubtitle: string;
  retraitSubtitle: string;
}

const CHANNEL_META: Record<TransactionChannelSlug, ChannelMeta> = {
  'mobile-money': {
    channel: 'MOMO',
    feePerBracket: 3,
    accentBorder: 'border-amber-400/45',
    accentBtn: 'bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 text-slate-950',
    envoiTitle: '📱 Envoi Mobile Money',
    retraitTitle: '📲 Retrait Mobile Money',
    envoiBadge: '3 € / tranche de 100 € · 1 € = 650 FCFA',
    retraitBadge: '3 € / tranche de 100 € · 660 FCFA = 1 €',
    envoiSubtitle: 'Envoyez des euros vers Orange Money, MTN, Wave, Moov ou Airtel dès 5 minutes.',
    retraitSubtitle: 'Convertissez vos FCFA Mobile Money vers EUR (IBAN, PayPal ou retrait Europe).',
  },
  paypal: {
    channel: 'PAYPAL',
    feePerBracket: 6,
    accentBorder: 'border-blue-400/45',
    accentBtn: 'bg-white hover:bg-blue-50 text-slate-950',
    envoiTitle: '💳 Envoi PayPal',
    retraitTitle: '💳 Retrait PayPal',
    envoiBadge: '6 € / tranche de 100 € · EUR / FCFA',
    retraitBadge: '6 € / tranche de 100 € · EUR / FCFA',
    envoiSubtitle: 'Envoi rapide vers un compte PayPal par email, téléphone, PayPal.me ou lien direct.',
    retraitSubtitle:
      'Vous envoyez vos fonds PayPal en € et recevez en retour des Euros (IRIS, Virement, Espèces) ou du FCFA (Mobile Money).',
  },
  virement: {
    channel: 'VIREMENT',
    feePerBracket: 5,
    accentBorder: 'border-emerald-400/45',
    accentBtn: 'bg-emerald-400 hover:bg-emerald-300 text-slate-950',
    envoiTitle: '🏦 Envoi Virement Bancaire',
    retraitTitle: '🏦 Retrait Virement Bancaire',
    envoiBadge: '5 € / tranche de 100 € · EUR / FCFA',
    retraitBadge: '5 € / tranche de 100 € · EUR / FCFA',
    envoiSubtitle: 'Virement bancaire traçable vers IBAN & code BIC/SWIFT.',
    retraitSubtitle:
      'Vous envoyez un virement bancaire en € et recevez en retour des Euros (IRIS, Virement, Espèces) ou du FCFA (Mobile Money).',
  },
};

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class TransactionPage {
  private root: HTMLElement;
  private meta: ChannelMeta;
  private dir: 'ENVOI' | 'RETRAIT';
  private currency: 'EUR' | 'FCFA';
  private payoutMode: PayoutMode = 'IRIS';
  private amount: number;
  private lastOrder: ClientOrder | null = null;
  private toastTimer: number | null = null;

  constructor(root: HTMLElement, slug: TransactionChannelSlug) {
    this.root = root;
    this.meta = CHANNEL_META[slug] ?? CHANNEL_META['mobile-money'];
    const modeParam = new URLSearchParams(window.location.search).get('mode')?.toLowerCase();
    this.dir = modeParam === 'retrait' ? 'RETRAIT' : 'ENVOI';
    this.currency = this.meta.channel === 'MOMO' && this.dir === 'RETRAIT' ? 'FCFA' : 'EUR';
    this.amount = this.currency === 'FCFA' ? 66000 : 100;
  }

  public mount(): void {
    this.render();
    this.bindEvents();
  }

  private showToast(msg: string, variant: 'success' | 'error' | 'info' = 'success'): void {
    const el = this.root.querySelector<HTMLElement>('#tx-toast');
    if (!el) return;
    const cls =
      variant === 'error'
        ? 'bg-red-950/95 border-red-500 text-red-200'
        : variant === 'info'
          ? 'bg-slate-900/95 border-amber-400 text-amber-200'
          : 'bg-emerald-950/95 border-emerald-500 text-emerald-200';
    el.className = `fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl border shadow-2xl text-sm font-semibold ${cls}`;
    el.textContent = msg;
    el.classList.remove('hidden');
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.add('hidden'), 4500);
  }

  private computePreview(): {
    amountSent: number;
    currencySent: string;
    tranches: number;
    commissionEur: number;
    netReceive: number;
    currencyReceive: string;
  } {
    const amt = Math.max(0, Number.isFinite(this.amount) ? this.amount : 0);
    const baseFee = this.meta.feePerBracket;

    if (this.meta.channel === 'MOMO' && this.dir === 'RETRAIT') {
      const grossEur = amt / getWithdrawalRate();
      const tranches = grossEur > 0 ? Math.ceil(grossEur / 100) : 0;
      const commissionEur = tranches * baseFee;
      const netEur = Math.max(0, Math.floor(grossEur - commissionEur));
      return {
        amountSent: amt,
        currencySent: 'FCFA',
        tranches,
        commissionEur,
        netReceive: netEur,
        currencyReceive: 'EUR',
      };
    }

    if (this.meta.channel === 'MOMO' && this.dir === 'ENVOI') {
      const tranches = amt > 0 ? Math.ceil(amt / 100) : 0;
      const commissionEur = tranches * baseFee;
      const netEur = Math.max(0, Number((amt - commissionEur).toFixed(2)));
      return {
        amountSent: amt,
        currencySent: 'EUR',
        tranches,
        commissionEur,
        netReceive: Math.round(netEur * getSendRate()),
        currencyReceive: 'FCFA',
      };
    }

    // Retrait PayPal ou Retrait Virement : réception € (PayPal/Virement) -> restitution IRIS / Virement / Espèces (€) ou Mobile Money (FCFA)
    if (this.dir === 'RETRAIT') {
      const tranches = amt > 0 ? Math.ceil(amt / 100) : 0;
      const commissionEur = tranches * baseFee;
      const netEur = Math.max(0, Number((amt - commissionEur).toFixed(2)));
      const isMomoOut = this.payoutMode === 'MOMO';
      return {
        amountSent: amt,
        currencySent: 'EUR',
        tranches,
        commissionEur,
        netReceive: isMomoOut ? Math.round(netEur * getSendRate()) : netEur,
        currencyReceive: isMomoOut ? 'FCFA' : 'EUR',
      };
    }

    // Envoi PayPal ou Envoi Virement (option EUR / FCFA)
    const grossEur = this.currency === 'FCFA' ? amt / getSendRate() : amt;
    const tranches = grossEur > 0 ? Math.ceil(grossEur / 100) : 0;
    const commissionEur = tranches * baseFee;
    const netEur = Math.max(0, Number((grossEur - commissionEur).toFixed(2)));
    const netReceive = this.currency === 'FCFA' ? Math.round(netEur * getSendRate()) : netEur;

    return {
      amountSent: amt,
      currencySent: this.currency,
      tranches,
      commissionEur,
      netReceive,
      currencyReceive: this.currency,
    };
  }

  private renderChannelFields(inputCls: string, labelCls: string): string {
    if (this.meta.channel === 'MOMO') {
      return `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="${labelCls}">${this.dir === 'ENVOI' ? 'Pays bénéficiaire *' : 'Pays du dépôt *'}</label>
            <select name="mmCountry" class="${inputCls}">
              ${COUNTRY_OPTIONS.map((c) => `<option value="${c.name}">${c.flag} ${c.name}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="${labelCls}">Opérateur Mobile Money *</label>
            <select name="mmOperator" class="${inputCls}">
              <option value="Orange Money">Orange Money</option>
              <option value="MTN Mobile Money">MTN Mobile Money</option>
              <option value="Wave">Wave</option>
              <option value="Moov Money">Moov Money</option>
              <option value="Airtel Money">Airtel Money</option>
              <option value="Autre">Autre</option>
            </select>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="${labelCls}">Nom complet bénéficiaire *</label>
            <input name="benName" type="text" required placeholder="Ex: Jean Mballa" class="${inputCls}" />
          </div>
          <div>
            <label class="${labelCls}">${this.dir === 'ENVOI' ? 'Téléphone bénéficiaire *' : 'Compte réception (€ / WhatsApp) *'}</label>
            <input name="benPhone" type="text" ${this.dir === 'ENVOI' ? 'data-phone="1"' : ''} required placeholder="${this.dir === 'ENVOI' ? '690000000' : 'IBAN / PayPal / +33...'}" class="${inputCls}" />
          </div>
        </div>
      `;
    }

    const renderPayoutSelector = () => `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label class="${labelCls}">En retour, vous souhaitez recevoir *</label>
          <select id="tx-payout-select" name="payoutMode" class="${inputCls}">
            <option value="IRIS" ${this.payoutMode === 'IRIS' ? 'selected' : ''}>🇪🇺 Euros — IRIS</option>
            <option value="VIREMENT" ${this.payoutMode === 'VIREMENT' ? 'selected' : ''}>🏦 Euros — Virement Bancaire</option>
            <option value="ESPECES" ${this.payoutMode === 'ESPECES' ? 'selected' : ''}>💵 Euros — Espèces (Athènes)</option>
            <option value="MOMO" ${this.payoutMode === 'MOMO' ? 'selected' : ''}>📱 FCFA — Mobile Money</option>
          </select>
        </div>
        <div>
          <label class="${labelCls}">Coordonnées de réception *</label>
          <input name="payoutTarget" type="text" required placeholder="${
            this.payoutMode === 'MOMO'
              ? '+2376... (Orange / MTN / Wave)'
              : this.payoutMode === 'IRIS'
                ? 'N° téléphone / VAT IRIS'
                : this.payoutMode === 'VIREMENT'
                  ? 'IBAN + BIC de réception'
                  : 'Nom pour retrait espèces à Athènes'
          }" class="${inputCls}" />
        </div>
      </div>
    `;

    if (this.meta.channel === 'PAYPAL') {
      if (this.dir === 'RETRAIT') {
        return `
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="${labelCls}">Nom du titulaire PayPal *</label>
              <input name="benName" type="text" required placeholder="Votre nom PayPal" class="${inputCls}" />
            </div>
            <div>
              <label class="${labelCls}">Compte PayPal qui envoie à CHREOL *</label>
              <input name="ppValue" type="text" required placeholder="votre-email@paypal.com" class="${inputCls}" />
            </div>
          </div>
          ${renderPayoutSelector()}
        `;
      }
      return `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="${labelCls}">Nom bénéficiaire (optionnel)</label>
            <input name="benName" type="text" placeholder="Ex: Claire Ndi" class="${inputCls}" />
          </div>
          <div>
            <label class="${labelCls}">Devise (EUR / CFA)</label>
            <select id="tx-currency-select" name="currency" class="${inputCls}">
              <option value="EUR" ${this.currency === 'EUR' ? 'selected' : ''}>🇪🇺 EUR (€)</option>
              <option value="FCFA" ${this.currency === 'FCFA' ? 'selected' : ''}>🇨🇲 CFA (FCFA)</option>
            </select>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="${labelCls}">Type identifiant *</label>
            <select name="ppType" class="${inputCls}">
              <option value="email">Email</option>
              <option value="phone">Téléphone</option>
              <option value="paypal_me">PayPal.me</option>
              <option value="direct_link">Lien direct</option>
            </select>
          </div>
          <div class="sm:col-span-2">
            <label class="${labelCls}">Identifiant PayPal *</label>
            <input name="ppValue" type="text" required placeholder="claire@gmail.com ou paypal.me/claire" class="${inputCls}" />
          </div>
        </div>
      `;
    }

    if (this.dir === 'RETRAIT') {
      return `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="${labelCls}">Titulaire du virement envoyé à CHREOL *</label>
            <input name="benName" type="text" required placeholder="Nom / Société émettrice" class="${inputCls}" />
          </div>
          <div>
            <label class="${labelCls}">Banque émettrice (optionnel)</label>
            <input name="virBank" type="text" placeholder="Ex: Revolut, BNP, ZEN..." class="${inputCls}" />
          </div>
        </div>
        ${renderPayoutSelector()}
      `;
    }

    return `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label class="${labelCls}">Nom complet bénéficiaire *</label>
          <input name="benName" type="text" required placeholder="Ex: Société / Nom complet" class="${inputCls}" />
        </div>
        <div>
          <label class="${labelCls}">Devise (EUR / CFA)</label>
          <select id="tx-currency-select" name="currency" class="${inputCls}">
            <option value="EUR" ${this.currency === 'EUR' ? 'selected' : ''}>🇪🇺 EUR (€)</option>
            <option value="FCFA" ${this.currency === 'FCFA' ? 'selected' : ''}>🇨🇲 CFA (FCFA)</option>
          </select>
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label class="${labelCls}">Numéro IBAN *</label>
          <input name="virIban" type="text" required placeholder="CM2110002000300040005000678" class="${inputCls} font-mono uppercase" />
        </div>
        <div>
          <label class="${labelCls}">Code BIC / SWIFT *</label>
          <input name="virBic" type="text" required placeholder="AFRICMCX" class="${inputCls} font-mono uppercase" />
        </div>
      </div>
      <div>
        <label class="${labelCls}">Banque (optionnel)</label>
        <input name="virBank" type="text" placeholder="Ex: Afriland First Bank" class="${inputCls}" />
      </div>
    `;
  }

  private render(): void {
    const profile = getStoredClientProfile();
    const p = this.computePreview();
    const isEnvoi = this.dir === 'ENVOI';
    const title = isEnvoi ? this.meta.envoiTitle : this.meta.retraitTitle;
    const badge =
      this.meta.channel === 'MOMO'
        ? isEnvoi
          ? `3 € / tranche de 100 € · 1 € = ${getSendRate()} FCFA`
          : `3 € / tranche de 100 € · ${getWithdrawalRate()} FCFA = 1 €`
        : isEnvoi
          ? this.meta.envoiBadge
          : this.meta.retraitBadge;
    const subtitle = isEnvoi ? this.meta.envoiSubtitle : this.meta.retraitSubtitle;

    const inputCls =
      'w-full rounded-xl border border-amber-400/30 bg-[#050d1f] px-3.5 py-2.5 text-sm text-white placeholder-blue-200/40 focus:border-amber-400 focus:outline-none';
    const labelCls = 'block text-xs font-bold uppercase tracking-wider text-blue-100/80 mb-1';

    this.root.innerHTML = `
      <div class="max-w-6xl mx-auto space-y-8">
        <!-- En-tête + Sélecteur Envoi / Retrait -->
        <div class="rounded-3xl border ${this.meta.accentBorder} bg-[#081229]/90 backdrop-blur-xl p-6 sm:p-8 shadow-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div class="space-y-2">
            <span class="inline-flex items-center px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-extrabold">
              ${esc(badge)}
            </span>
            <h1 class="text-2xl sm:text-4xl font-extrabold text-white">${esc(title)}</h1>
            <p class="text-sm text-blue-100/80">${esc(subtitle)}</p>
          </div>

          <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div class="grid grid-cols-2 gap-1.5 bg-[#050d1f] p-1.5 rounded-xl border border-amber-400/35">
              <button type="button" data-tx-dir="ENVOI" class="px-4 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition-all ${
                isEnvoi ? 'bg-amber-400 text-slate-950 shadow' : 'text-blue-100/80 hover:text-white'
              }">📤 ENVOI</button>
              <button type="button" data-tx-dir="RETRAIT" class="px-4 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition-all ${
                !isEnvoi ? 'bg-amber-400 text-slate-950 shadow' : 'text-blue-100/80 hover:text-white'
              }">📥 RETRAIT</button>
            </div>
            <a href="client.html" class="px-4 py-2.5 rounded-xl border border-amber-400/45 text-amber-300 hover:bg-amber-400/10 text-xs font-extrabold text-center whitespace-nowrap">
              👤 Espace Client
            </a>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          <!-- Formulaire dédié -->
          <section class="lg:col-span-7 rounded-3xl border ${this.meta.accentBorder} bg-[#081229]/90 backdrop-blur-xl p-6 shadow-2xl space-y-5">
            ${
              this.lastOrder
                ? `
                  <div class="rounded-xl border border-emerald-400/50 bg-emerald-950/50 p-4 space-y-2.5">
                    <div class="text-sm font-extrabold text-emerald-300">
                      ✅ Commande enregistrée : ${esc(this.lastOrder.order_number)}
                    </div>
                    <p class="text-xs text-emerald-100/85">
                      Suivez votre commande en direct ou partagez-la sur WhatsApp.
                    </p>
                    <div class="flex flex-wrap gap-2">
                      <a href="commande.html?order=${encodeURIComponent(this.lastOrder.order_number)}" class="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-extrabold text-xs">
                        🔍 Suivre ma commande
                      </a>
                      <button type="button" id="tx-wa-share" class="px-3 py-1.5 rounded-lg bg-[#25D366] text-slate-950 font-extrabold text-xs cursor-pointer">
                        💬 Envoyer sur WhatsApp
                      </button>
                      ${
                        this.lastOrder.payment_proof_path
                          ? `<button type="button" id="tx-open-proof" data-path="${esc(this.lastOrder.payment_proof_path)}" class="px-3 py-1.5 rounded-lg border border-amber-400/50 text-amber-300 font-bold text-xs cursor-pointer">
                               📄 Voir preuve
                             </button>`
                          : ''
                      }
                    </div>
                  </div>
                `
                : ''
            }

            <form id="tx-page-form" class="space-y-4">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="${labelCls}">Nom expéditeur (optionnel)</label>
                  <input name="senderName" type="text" value="${esc(profile?.full_name ?? '')}" placeholder="Ex: Marc Dupont" class="${inputCls}" />
                </div>
                <div>
                  <label class="${labelCls}">WhatsApp expéditeur *</label>
                  <input name="senderPhone" type="tel" required value="${esc(profile?.phone ?? '')}" placeholder="+33612345678" class="${inputCls}" />
                </div>
              </div>

              ${this.renderChannelFields(inputCls, labelCls)}

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label class="${labelCls}">Montant (${esc(p.currencySent)}) *</label>
                  <input id="tx-amount-input" name="amount" type="number" min="1" step="any" required value="${this.amount}" class="${inputCls} font-bold text-base" />
                </div>
                <div>
                  <label class="${labelCls}">Email de suivi (optionnel)</label>
                  <input name="senderEmail" type="email" value="${esc(profile?.email ?? '')}" placeholder="vous@exemple.com" class="${inputCls}" />
                </div>
              </div>

              <div>
                <label class="${labelCls}">Preuve de paiement (PNG/JPG/PDF, conservée 7 jours)</label>
                <input name="proofFile" type="file" accept="image/*,application/pdf" class="w-full text-xs text-blue-100 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-amber-400/20 file:text-amber-300 file:font-bold cursor-pointer" />
              </div>

              <input name="notes" type="text" placeholder="Remarque / précision (optionnel)" class="${inputCls}" />

              <button type="submit" class="w-full py-3.5 px-5 rounded-xl font-extrabold text-sm shadow-lg hover:brightness-105 cursor-pointer ${this.meta.accentBtn}">
                ✅ Valider ${esc(title)}
              </button>
            </form>
          </section>

          <!-- Récapitulatif en temps réel -->
          <section class="lg:col-span-5 space-y-5">
            <div class="rounded-3xl border border-amber-400/35 bg-[#081229]/90 p-6 space-y-4 shadow-2xl">
              <div class="text-xs font-extrabold uppercase tracking-wider text-amber-300">Détail du calcul</div>
              <div class="space-y-2.5 text-sm">
                <div class="flex justify-between text-blue-100/80">
                  <span>Montant saisi</span>
                  <strong id="tx-prev-sent" class="text-white">${p.amountSent.toLocaleString('fr-FR')} ${esc(p.currencySent)}</strong>
                </div>
                <div class="flex justify-between text-blue-100/80">
                  <span>Tranches de 100 €</span>
                  <strong id="tx-prev-tranches" class="text-white">${p.tranches}</strong>
                </div>
                <div class="flex justify-between text-blue-100/80">
                  <span>Commission (${this.meta.feePerBracket} € / tr.)</span>
                  <strong id="tx-prev-comm" class="text-amber-300">${p.commissionEur.toFixed(2)} €</strong>
                </div>
                <div class="border-t border-white/15 pt-3 flex justify-between text-base font-extrabold">
                  <span class="text-white">Net à recevoir</span>
                  <span id="tx-prev-net" class="text-emerald-400">${p.netReceive.toLocaleString('fr-FR')} ${esc(p.currencyReceive)}</span>
                </div>
              </div>
            </div>

            <div class="rounded-3xl border border-white/10 bg-[#050d1f]/90 p-5 space-y-2.5 text-xs text-blue-100/80">
              <div class="font-extrabold text-amber-300 uppercase tracking-wider">Nos 3 canaux de transaction</div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <a href="mobile-money.html" class="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 font-bold text-white text-center">📱 Mobile Money</a>
                <a href="paypal.html" class="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 font-bold text-white text-center">💳 PayPal</a>
                <a href="virement.html" class="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 font-bold text-white text-center">🏦 Virement</a>
              </div>
            </div>
          </section>
        </div>
      </div>
      <div id="tx-toast" class="hidden"></div>
    `;
  }

  private bindEvents(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-tx-dir]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dir = btn.dataset.txDir as 'ENVOI' | 'RETRAIT' | undefined;
        if (!dir || dir === this.dir) return;
        this.dir = dir;
        if (this.meta.channel === 'MOMO') {
          this.currency = dir === 'RETRAIT' ? 'FCFA' : 'EUR';
          this.amount = dir === 'RETRAIT' ? 66000 : 100;
        }
        this.render();
        this.bindEvents();
      });
    });

    this.root.querySelector<HTMLSelectElement>('#tx-currency-select')?.addEventListener('change', (e) => {
      this.currency = (e.target as HTMLSelectElement).value as 'EUR' | 'FCFA';
      this.amount = this.currency === 'FCFA' ? 65000 : 100;
      this.render();
      this.bindEvents();
    });

    this.root.querySelector<HTMLSelectElement>('#tx-payout-select')?.addEventListener('change', (e) => {
      this.payoutMode = (e.target as HTMLSelectElement).value as PayoutMode;
      this.render();
      this.bindEvents();
    });

    this.root.querySelector<HTMLInputElement>('#tx-amount-input')?.addEventListener('input', (e) => {
      this.amount = Number.parseFloat((e.target as HTMLInputElement).value) || 0;
      const p = this.computePreview();
      const set = (id: string, text: string) => {
        const el = this.root.querySelector(id);
        if (el) el.textContent = text;
      };
      set('#tx-prev-sent', `${p.amountSent.toLocaleString('fr-FR')} ${p.currencySent}`);
      set('#tx-prev-tranches', String(p.tranches));
      set('#tx-prev-comm', `${p.commissionEur.toFixed(2)} €`);
      set('#tx-prev-net', `${p.netReceive.toLocaleString('fr-FR')} ${p.currencyReceive}`);
    });

    this.root.querySelector('#tx-open-proof')?.addEventListener('click', async (e) => {
      const path = (e.currentTarget as HTMLButtonElement).dataset.path;
      if (!path) return;
      const url = await getOrderProofSignedUrl(path);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    });

    this.root.querySelector('#tx-wa-share')?.addEventListener('click', () => {
      if (!this.lastOrder) return;
      const msg = [
        `Bonjour CHREOL EMPIRE TRANSFERT,`,
        `Commande n° ${this.lastOrder.order_number} (${this.dir} ${this.meta.channel})`,
        `Bénéficiaire : ${this.lastOrder.beneficiary_name || '—'} (${this.lastOrder.beneficiary_contact || '—'})`,
        `Montant : ${this.lastOrder.amount_sent} ${this.lastOrder.currency_sent} → ${this.lastOrder.net_receive} ${this.lastOrder.currency_receive}`,
      ].join('\n');
      window.open(`https://wa.me/306973598677?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
    });

    this.root.querySelector<HTMLFormElement>('#tx-page-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget as HTMLFormElement;
      const fd = new FormData(form);
      const profile = getStoredClientProfile();
      const senderPhone = String(fd.get('senderPhone') ?? '').trim();
      const senderName = String(fd.get('senderName') ?? '').trim() || senderPhone;
      const senderEmail = String(fd.get('senderEmail') ?? '').trim();
      const notes = String(fd.get('notes') ?? '').trim();
      const proofFile = form.querySelector<HTMLInputElement>('input[name="proofFile"]')?.files?.[0] ?? null;
      const p = this.computePreview();

      if (!senderPhone || p.amountSent <= 0) {
        this.showToast('Veuillez renseigner votre WhatsApp et un montant valide.', 'error');
        return;
      }

      let serviceType: ClientOrderService = 'MM_ENVOI';
      let country = 'International';
      let operatorName = '';
      let beneficiaryName = '';
      let beneficiaryContact = '';
      let extraNotes = notes;

      if (this.meta.channel === 'MOMO') {
        serviceType = this.dir === 'RETRAIT' ? 'MM_RETRAIT' : 'MM_ENVOI';
        country = String(fd.get('mmCountry') ?? 'Cameroun');
        operatorName = String(fd.get('mmOperator') ?? 'Orange Money');
        beneficiaryName = String(fd.get('benName') ?? '').trim();
        beneficiaryContact = String(fd.get('benPhone') ?? '').trim();
      } else if (this.meta.channel === 'PAYPAL') {
        serviceType = 'PAYPAL';
        if (this.dir === 'RETRAIT') {
          const ppFrom = String(fd.get('ppValue') ?? '').trim();
          const payoutTarget = String(fd.get('payoutTarget') ?? '').trim();
          operatorName = `[RETRAIT PAYPAL → ${this.payoutMode}]`;
          beneficiaryName = String(fd.get('benName') ?? '').trim() || senderName;
          beneficiaryContact = payoutTarget;
          extraNotes = [`[RETRAIT PAYPAL] De: ${ppFrom}`, `Restitution ${this.payoutMode}: ${payoutTarget}`, notes]
            .filter(Boolean)
            .join(' | ');
        } else {
          const ppType = String(fd.get('ppType') ?? 'email');
          operatorName = `[ENVOI] PayPal (${ppType})`;
          beneficiaryName = String(fd.get('benName') ?? '').trim() || 'Bénéficiaire PayPal';
          beneficiaryContact = String(fd.get('ppValue') ?? '').trim();
          extraNotes = [`[ENVOI PAYPAL]`, notes].filter(Boolean).join(' ');
        }
      } else {
        serviceType = 'VIREMENT';
        if (this.dir === 'RETRAIT') {
          const bank = String(fd.get('virBank') ?? '').trim();
          const payoutTarget = String(fd.get('payoutTarget') ?? '').trim();
          operatorName = `[RETRAIT VIREMENT → ${this.payoutMode}]`;
          beneficiaryName = String(fd.get('benName') ?? '').trim() || senderName;
          beneficiaryContact = payoutTarget;
          extraNotes = [
            `[RETRAIT VIREMENT]`,
            bank ? `Banque émettrice: ${bank}` : '',
            `Restitution ${this.payoutMode}: ${payoutTarget}`,
            notes,
          ]
            .filter(Boolean)
            .join(' | ');
        } else {
          const bic = String(fd.get('virBic') ?? '').trim().toUpperCase();
          const bank = String(fd.get('virBank') ?? '').trim();
          operatorName = `[ENVOI] ${bank ? `${bank} (BIC: ${bic})` : `BIC: ${bic}`}`;
          beneficiaryName = String(fd.get('benName') ?? '').trim();
          beneficiaryContact = String(fd.get('virIban') ?? '').trim().toUpperCase();
          extraNotes = [`[ENVOI VIREMENT]`, `BIC: ${bic}`, bank ? `Banque: ${bank}` : '', notes]
            .filter(Boolean)
            .join(' | ');
        }
      }

      try {
        const order = await createClientOrder({
          clientId: profile?.id ?? null,
          clientName: senderName,
          clientPhone: senderPhone,
          clientEmail: senderEmail || undefined,
          direction: this.dir === 'RETRAIT' ? 'CFA_TO_EUR' : 'EUR_TO_CFA',
          serviceType,
          country,
          operatorName,
          beneficiaryName,
          beneficiaryContact,
          amountSent: p.amountSent,
          currencySent: p.currencySent,
          commissionEur: p.commissionEur,
          netReceive: p.netReceive,
          currencyReceive: p.currencyReceive,
          notes: extraNotes,
          proofFile,
        });
        this.lastOrder = order;
        this.render();
        this.bindEvents();
        this.showToast(`Commande ${order.order_number} créée avec succès !`);
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur création commande', 'error');
      }
    });

    enhancePhoneInputs(this.root);
    if (this.meta.channel === 'MOMO' && this.dir === 'ENVOI') {
      const form = this.root.querySelector<HTMLFormElement>('#tx-page-form');
      if (form) bindMobileMoneyAgreement(form, 'input[name="benPhone"]', 'select[name="mmCountry"]', 'select[name="mmOperator"]');
    }
  }
}
