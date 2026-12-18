import { jsPDF } from 'jspdf';
import {
  GOOGLE_CLIENT_ID,
  authenticateWithGoogleIdToken,
  createClientOrder,
  fetchClientOrdersByClientId,
  fetchMessagesForClient,
  fetchOrderByNumber,
  getOrderProofSignedUrl,
  getStoredClientProfile,
  loginLocalClientAccount,
  registerLocalClientAccount,
  sendClientInternalMessage,
  sendClientOrdersSummaryEmail,
  setStoredClientProfile,
  updateClientAccountDetails,
  uploadChatPaymentProof,
  uploadOrderPaymentProof,
  type ClientMessage,
  type ClientOrder,
  type ClientOrderService,
  type ClientOrderStatus,
  type ClientProfile,
} from '@/services/clientOrders';
import { getCommission } from '@/services/calculator';
import { COUNTRY_OPTIONS } from '@/services/receiptCountries';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (res: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

const ORDER_STATUS_BADGE: Record<ClientOrderStatus, { label: string; cls: string }> = {
  EN_ATTENTE: { label: 'En attente', cls: 'bg-zinc-500/20 text-zinc-200 border-zinc-400/40' },
  ENCAISSE: { label: 'Encaissé', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/50' },
  EN_COURS: { label: 'En cours', cls: 'bg-blue-500/20 text-blue-300 border-blue-500/50' },
  ENVOYE: { label: 'Envoyé', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50' },
  PAYE: { label: 'Payé', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50' },
  ANNULE: { label: 'Annulé', cls: 'bg-red-500/20 text-red-300 border-red-500/50' },
};

function esc(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class ClientPortal {
  private root: HTMLElement;
  private profile: ClientProfile | null;
  private orders: ClientOrder[] = [];
  private messages: ClientMessage[] = [];
  private exportPeriod: 'month' | 'quarter' | 'all' = 'month';
  private trackedOrder: ClientOrder | null = null;
  private trackQuery = '';
  private authMode: 'login' | 'register' = 'login';
  private pendingGoogleToken: string | null = null;
  private pendingGooglePreview: { email: string; name: string; picture: string } | null = null;
  private lastCreatedOrder: ClientOrder | null = null;
  private toastTimer: number | null = null;
  private googleError = '';
  private showProfileEdit = false;
  private showSupportMsg = false;
  private regWantsEmail = false;
  private ordWantsEmail = false;

  // État formulaire de commande
  private orderDirection: 'ENVOI' | 'RETRAIT' = 'ENVOI';
  private orderChannel: 'MOMO' | 'PAYPAL' | 'VIREMENT' | 'SERVICES' = 'MOMO';
  private selectedServiceItem = 'Flyers / Design graphique (10 €+)';
  private sendCurrency: 'EUR' | 'FCFA' | 'USD' = 'EUR';
  private receiveCurrency: 'EUR' | 'FCFA' | 'USD' = 'FCFA';
  private serviceType: ClientOrderService = 'MM_ENVOI';
  private amountInput = 100;

  constructor(root: HTMLElement) {
    this.root = root;
    this.profile = getStoredClientProfile();
    this.ordWantsEmail = Boolean(this.profile?.wants_email_updates);
    const params = new URLSearchParams(window.location.search);
    this.trackQuery = params.get('order')?.trim() ?? '';
  }

  public async mount(): Promise<void> {
    if (this.profile) {
      const [orders, messages] = await Promise.all([
        fetchClientOrdersByClientId(this.profile.id),
        fetchMessagesForClient(this.profile.id),
      ]);
      this.orders = orders;
      this.messages = messages;
    }
    if (this.trackQuery) {
      this.trackedOrder = await fetchOrderByNumber(this.trackQuery);
    }
    this.render();
    this.bindEvents();
    this.initGoogleButton();
  }

  private showToast(msg: string, variant: 'success' | 'error' | 'info' = 'success'): void {
    const el = this.root.querySelector<HTMLElement>('#client-toast');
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

  private computeOrderPreview(): {
    direction: 'EUR_TO_CFA' | 'CFA_TO_EUR';
    amountSent: number;
    currencySent: string;
    commissionEur: number;
    netReceive: number;
    currencyReceive: string;
  } {
    const amt = Math.max(0, Number.isFinite(this.amountInput) ? this.amountInput : 0);

    if (this.orderChannel === 'SERVICES') {
      return {
        direction: 'EUR_TO_CFA',
        amountSent: amt,
        currencySent: this.sendCurrency,
        commissionEur: 0,
        netReceive: amt,
        currencyReceive: this.sendCurrency,
      };
    }

    const cfaRate = this.orderDirection === 'RETRAIT' ? 660 : 650;
    const usdToEur = 0.92; // 1 USD ≈ 0.92 EUR

    // Équivalent brut en EUR pour calculer les tranches de 100 € (logique dashboard)
    const grossEur =
      this.sendCurrency === 'FCFA'
        ? amt / cfaRate
        : this.sendCurrency === 'USD'
          ? amt * usdToEur
          : amt;

    const baseFee =
      this.orderChannel === 'VIREMENT' ? 5 : this.orderChannel === 'PAYPAL' ? 6 : 3;
    const tranches = grossEur > 0 ? Math.ceil(grossEur / 100) : 0;
    const comm = tranches * baseFee;
    const netEur = Math.max(0, Number((grossEur - comm).toFixed(2)));

    let netReceive = netEur;
    if (this.receiveCurrency === 'FCFA') {
      netReceive = Math.round(netEur * 650);
    } else if (this.receiveCurrency === 'USD') {
      netReceive = Number((netEur / usdToEur).toFixed(2));
    }

    return {
      direction: this.orderDirection === 'RETRAIT' ? 'CFA_TO_EUR' : 'EUR_TO_CFA',
      amountSent: amt,
      currencySent: this.sendCurrency,
      commissionEur: comm,
      netReceive,
      currencyReceive: this.receiveCurrency,
    };
  }

  private render(): void {
    const inputCls =
      'w-full rounded-xl border border-amber-400/30 bg-[#081229]/90 px-3.5 py-2.5 text-sm text-white placeholder-blue-200/40 focus:border-amber-400 focus:outline-none';
    const labelCls = 'block text-xs font-bold uppercase tracking-wider text-blue-100/80 mb-1';
    const preview = this.computeOrderPreview();

    const totalOrders = this.orders.length;
    const inProgressOrders = this.orders.filter((o) =>
      ['EN_ATTENTE', 'ENCAISSE', 'EN_COURS'].includes(o.status)
    ).length;
    const doneOrders = this.orders.filter((o) => ['ENVOYE', 'PAYE'].includes(o.status)).length;

    this.root.innerHTML = `
      <div class="max-w-7xl mx-auto space-y-7">
        <!-- En-tête Espace Client -->
        <div class="rounded-2xl border border-amber-400/30 bg-[#081229]/85 backdrop-blur-xl p-6 shadow-2xl">
          <span class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-bold mb-2">
            🚀 ESPACE CLIENT &amp; COMMANDES EN LIGNE
          </span>
          <h1 class="text-2xl sm:text-3xl font-extrabold text-white">
            ${
              this.profile
                ? `Bienvenue, <span class="text-amber-400">${esc(this.profile.full_name)}</span>`
                : 'Commander &amp; Suivre votre transfert'
            }
          </h1>
          <p class="text-sm text-blue-100/80 mt-1">
            Créez votre commande en 1 minute, recevez votre suivi par email et gardez tout votre historique.
          </p>
        </div>

        <!-- Ordre mobile : 1. Mon compte client | 2. Passer commande | 3. Suivre la commande -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          <!-- Suivre la commande (1er sur desktop, 3e sur mobile) -->
          <section class="order-3 lg:order-1 lg:col-span-12 space-y-4">
            <div class="rounded-2xl border border-amber-400/30 bg-[#081229]/85 backdrop-blur-xl p-5 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 class="text-base font-extrabold text-white">🔍 Suivre une commande</h2>
                <p class="text-xs text-blue-100/75">Entrez votre numéro de commande pour voir son avancement en direct.</p>
              </div>
              <form id="track-order-form" class="flex flex-wrap sm:flex-nowrap gap-2 w-full sm:w-auto">
                <input
                  id="track-order-input"
                  type="text"
                  value="${esc(this.trackQuery)}"
                  placeholder="Suivre n° CMD-2026..."
                  class="flex-1 sm:w-64 rounded-xl border border-amber-400/40 bg-[#050d1f] px-3.5 py-2.5 text-sm text-white placeholder-blue-200/40 focus:border-amber-400 focus:outline-none"
                />
                <button type="submit" class="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm cursor-pointer">
                  🔍 Suivre
                </button>
              </form>
            </div>

            ${
              this.trackedOrder
                ? (() => {
                    const st = ORDER_STATUS_BADGE[this.trackedOrder.status];
                    return `
                      <div class="rounded-2xl border border-emerald-400/40 bg-[#081229]/90 p-5 shadow-xl">
                        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 mb-3">
                          <div>
                            <div class="text-xs uppercase tracking-wider text-blue-200/70">Suivi de commande en direct</div>
                            <div class="text-lg font-mono font-extrabold text-amber-300">${esc(this.trackedOrder.order_number)}</div>
                          </div>
                          <span class="px-3 py-1 rounded-full border text-xs font-extrabold ${st.cls}">
                            ${st.label}
                          </span>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm text-blue-100">
                          <div><span class="text-xs text-blue-200/60 block">Service</span><strong>${esc(this.trackedOrder.service_type)}</strong></div>
                          <div><span class="text-xs text-blue-200/60 block">Bénéficiaire</span><strong>${esc(this.trackedOrder.beneficiary_name || '—')}</strong></div>
                          <div><span class="text-xs text-blue-200/60 block">Envoyé / Déposé</span><strong>${Number(this.trackedOrder.amount_sent).toLocaleString('fr-FR')} ${esc(this.trackedOrder.currency_sent)}</strong></div>
                          <div><span class="text-xs text-blue-200/60 block">Net à recevoir</span><strong class="text-emerald-400">${Number(this.trackedOrder.net_receive).toLocaleString('fr-FR')} ${esc(this.trackedOrder.currency_receive)}</strong></div>
                        </div>
                      </div>
                    `;
                  })()
                : this.trackQuery
                  ? `<div class="rounded-xl border border-red-400/40 bg-red-950/50 p-4 text-sm text-red-200">
                       Aucune commande trouvée avec le numéro <strong>${esc(this.trackQuery)}</strong>.
                     </div>`
                  : ''
            }
          </section>

          <!-- Passer une commande (2e sur desktop gauche, 2e sur mobile) -->
          <section class="order-2 lg:order-2 lg:col-span-7 rounded-2xl border border-amber-400/30 bg-[#081229]/90 backdrop-blur-xl p-6 shadow-2xl space-y-5">
            <div class="border-b border-white/10 pb-3">
              <h2 class="text-lg font-extrabold text-white">🛒 Passer une commande</h2>
              <p class="text-xs text-blue-100/75">Renseignez votre email (optionnel) pour recevoir immédiatement le suivi automatique.</p>
            </div>

            ${
              this.lastCreatedOrder
                ? `
                  <div class="rounded-xl border border-emerald-400/50 bg-emerald-950/50 p-4 space-y-2.5">
                    <div class="text-sm font-extrabold text-emerald-300">
                      ✅ Commande enregistrée : ${esc(this.lastCreatedOrder.order_number)}
                    </div>
                    <p class="text-xs text-emerald-100/85">
                      ${
                        this.lastCreatedOrder.client_email
                          ? `Un email de confirmation et suivi a été envoyé à <strong>${esc(this.lastCreatedOrder.client_email)}</strong>.`
                          : 'Vous pouvez suivre votre commande à tout moment avec ce numéro.'
                      }
                    </p>
                    <div class="flex flex-wrap gap-2 pt-1">
                      <button type="button" data-wa-order="${esc(this.lastCreatedOrder.order_number)}" class="px-3 py-1.5 rounded-lg bg-[#25D366] text-slate-950 font-extrabold text-xs cursor-pointer">
                        💬 Envoyer sur WhatsApp
                      </button>
                      ${
                        this.lastCreatedOrder.payment_proof_path
                          ? `<button type="button" data-proof-open="${esc(this.lastCreatedOrder.payment_proof_path)}" class="px-3 py-1.5 rounded-lg border border-amber-400/50 text-amber-300 font-bold text-xs cursor-pointer">
                               📄 Voir ma preuve
                             </button>`
                          : ''
                      }
                    </div>
                  </div>
                `
                : ''
            }

            <form id="client-order-form" class="space-y-4">
              <!-- Opération : Envoi ou Retrait -->
              <div class="grid grid-cols-2 gap-2">
                <button type="button" data-order-dir="ENVOI" class="py-2.5 px-3 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                  this.orderDirection === 'ENVOI'
                    ? 'bg-amber-400 text-slate-950 border-amber-400 shadow'
                    : 'bg-[#050d1f] text-blue-100 border-white/15 hover:border-amber-400/50'
                }">📤 ENVOI</button>
                <button type="button" data-order-dir="RETRAIT" class="py-2.5 px-3 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                  this.orderDirection === 'RETRAIT'
                    ? 'bg-amber-400 text-slate-950 border-amber-400 shadow'
                    : 'bg-[#050d1f] text-blue-100 border-white/15 hover:border-amber-400/50'
                }">📥 RETRAIT</button>
              </div>

              <!-- Canal / Formulaire -->
              <div>
                <label class="${labelCls}">Produit / Service à commander</label>
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  ${(
                    [
                      ['MOMO', `📱 ${this.orderDirection === 'ENVOI' ? 'Envoi' : 'Retrait'} MoMo`],
                      ['PAYPAL', `💳 ${this.orderDirection === 'ENVOI' ? 'Envoi' : 'Retrait'} PayPal`],
                      ['VIREMENT', `🏦 ${this.orderDirection === 'ENVOI' ? 'Envoi' : 'Retrait'} Virement`],
                      ['SERVICES', '🛎 Services'],
                    ] as Array<['MOMO' | 'PAYPAL' | 'VIREMENT' | 'SERVICES', string]>
                  )
                    .map(
                      ([ch, label]) => `
                    <button type="button" data-order-channel="${ch}" class="py-2.5 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      this.orderChannel === ch
                        ? 'bg-white text-slate-950 border-white shadow'
                        : 'bg-[#050d1f] text-blue-100 border-white/15 hover:border-amber-400/50'
                    }">${label}</button>
                  `
                    )
                    .join('')}
                </div>
              </div>

              ${
                this.orderChannel === 'SERVICES'
                  ? `
                    <div>
                      <label for="ord-service-item" class="${labelCls}">Service CHREOL EMPIRE *</label>
                      <select id="ord-service-item" class="${inputCls}">
                        ${[
                          'Flyers / Design graphique (10 €+)',
                          'Rédaction CV bilingue FR / ENG (10 €+)',
                          'Réservation Vol / Hôtel (Sur devis)',
                          'Autre service digital CHREOL EMPIRE',
                        ]
                          .map(
                            (svc) =>
                              `<option value="${esc(svc)}" ${this.selectedServiceItem === svc ? 'selected' : ''}>${esc(svc)}</option>`
                          )
                          .join('')}
                      </select>
                    </div>
                  `
                  : ''
              }

              <!-- Devises (EUR / CFA / USD pour MoMo ; EUR / CFA pour PayPal & Virement) -->
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="ord-send-currency" class="${labelCls}">Devise envoyée / déposée</label>
                  <select id="ord-send-currency" class="${inputCls}">
                    <option value="EUR" ${this.sendCurrency === 'EUR' ? 'selected' : ''}>🇪🇺 EUR (€)</option>
                    <option value="FCFA" ${this.sendCurrency === 'FCFA' ? 'selected' : ''}>🇨🇲 CFA (FCFA)</option>
                    ${this.orderChannel === 'MOMO' ? `<option value="USD" ${this.sendCurrency === 'USD' ? 'selected' : ''}>🇺🇸 USD ($)</option>` : ''}
                  </select>
                </div>
                <div>
                  <label for="ord-receive-currency" class="${labelCls}">Devise reçue</label>
                  <select id="ord-receive-currency" class="${inputCls}">
                    <option value="FCFA" ${this.receiveCurrency === 'FCFA' ? 'selected' : ''}>🇨🇲 CFA (FCFA)</option>
                    <option value="EUR" ${this.receiveCurrency === 'EUR' ? 'selected' : ''}>🇪🇺 EUR (€)</option>
                    ${this.orderChannel === 'MOMO' ? `<option value="USD" ${this.receiveCurrency === 'USD' ? 'selected' : ''}>🇺🇸 USD ($)</option>` : ''}
                  </select>
                </div>
              </div>

              <!-- Coordonnées client -->
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="ord-name" class="${labelCls}">Votre nom complet *</label>
                  <input id="ord-name" type="text" required value="${esc(this.profile?.full_name ?? '')}" placeholder="Ex: Jean Mballa" class="${inputCls}" />
                </div>
                <div>
                  <label for="ord-phone" class="${labelCls}">Votre téléphone WhatsApp *</label>
                  <input id="ord-phone" type="tel" required value="${esc(this.profile?.phone ?? '')}" placeholder="+33612345678" class="${inputCls}" />
                </div>
              </div>

              <div class="space-y-2">
                <label class="inline-flex items-center gap-2 text-xs text-blue-100 cursor-pointer select-none">
                  <input id="ord-wants-email" type="checkbox" ${this.ordWantsEmail ? 'checked' : ''} class="rounded border-amber-400/50 bg-[#050d1f] text-amber-400" />
                  <span>Recevoir les confirmations &amp; suivis par email (email obligatoire si coché)</span>
                </label>
                <div>
                  <label for="ord-email" class="${labelCls}">Adresse email ${this.ordWantsEmail ? '*' : '(optionnel)'}</label>
                  <input id="ord-email" type="email" ${this.ordWantsEmail ? 'required' : ''} value="${esc(this.profile?.email ?? '')}" placeholder="vous@exemple.com" class="${inputCls}" />
                </div>
              </div>

              ${
                this.orderChannel === 'SERVICES'
                  ? ''
                  : `
                    <!-- Bénéficiaire & Montant -->
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label for="ord-country" class="${labelCls}">Pays</label>
                        <select id="ord-country" class="${inputCls}">
                          ${COUNTRY_OPTIONS.map((c) => `<option value="${c.name}">${c.flag} ${c.name}</option>`).join('')}
                        </select>
                      </div>
                      <div>
                        <label for="ord-operator" class="${labelCls}">Opérateur / Banque</label>
                        <input id="ord-operator" type="text" placeholder="Ex: Orange Money, MTN, Wave, IBAN..." class="${inputCls}" />
                      </div>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label for="ord-ben-name" class="${labelCls}">Nom du bénéficiaire *</label>
                        <input id="ord-ben-name" type="text" required placeholder="Nom complet du bénéficiaire" class="${inputCls}" />
                      </div>
                      <div>
                        <label for="ord-ben-contact" class="${labelCls}">N° Mobile / IBAN / Email PayPal *</label>
                        <input id="ord-ben-contact" type="text" required placeholder="+237... ou IBAN ou email" class="${inputCls}" />
                      </div>
                    </div>
                  `
              }

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label for="ord-amount" class="${labelCls}">
                    ${this.orderDirection === 'RETRAIT' ? `Montant déposé (${this.sendCurrency}) *` : `Montant envoyé (${this.sendCurrency}) *`}
                  </label>
                  <input id="ord-amount" type="number" min="1" step="any" required value="${this.amountInput}" class="${inputCls} font-bold text-base" />
                </div>
                <div class="rounded-xl border border-amber-400/35 bg-[#050d1f] p-3 text-xs space-y-1">
                  <div class="flex justify-between text-blue-100/80">
                    <span>Commission estimée</span>
                    <strong class="text-amber-300" id="ord-preview-comm">${preview.commissionEur.toFixed(2)} €</strong>
                  </div>
                  <div class="flex justify-between text-sm font-extrabold text-white">
                    <span>Net à recevoir</span>
                    <span class="text-emerald-400" id="ord-preview-net">${preview.netReceive.toLocaleString('fr-FR')} ${preview.currencyReceive}</span>
                  </div>
                </div>
              </div>

              <div>
                <label for="ord-notes" class="${labelCls}">Instructions / Remarque (optionnel)</label>
                <input id="ord-notes" type="text" placeholder="Précision utile pour notre équipe..." class="${inputCls}" />
              </div>

              <div>
                <label for="ord-proof" class="${labelCls}">Preuve de paiement (capture d'écran ou PDF, optionnel)</label>
                <input id="ord-proof" type="file" accept="image/*,application/pdf" class="w-full text-xs text-blue-100 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-amber-400/20 file:text-amber-300 file:font-bold hover:file:bg-amber-400/30 cursor-pointer" />
              </div>

              <button type="submit" class="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 text-slate-950 font-extrabold text-sm shadow-lg hover:brightness-105 transition-all cursor-pointer">
                ✅ Valider ma commande &amp; recevoir mon n° de suivi
              </button>
            </form>
          </section>

          <!-- Colonne Droite : Compte Client (1er sur mobile, droite sur desktop) -->
          <section class="order-1 lg:order-3 lg:col-span-5 space-y-6">
            ${
              !this.profile
                ? `
                  <div class="rounded-2xl border border-amber-400/30 bg-[#081229]/90 backdrop-blur-xl p-6 shadow-2xl space-y-5">
                    <div>
                      <h2 class="text-lg font-extrabold text-white">👤 Mon Compte Client</h2>
                      <p class="text-xs text-blue-100/75 mt-1">
                        Connectez-vous avec Google ou créez un compte instantanément (sans email de confirmation) pour garder l'historique de vos commandes.
                      </p>
                    </div>

                    ${
                      this.pendingGoogleToken && this.pendingGooglePreview
                        ? `
                          <form id="google-phone-form" class="rounded-xl border border-amber-400/50 bg-[#050d1f] p-4 space-y-3">
                            <div class="text-sm font-bold text-amber-300">
                              Bienvenue ${esc(this.pendingGooglePreview.name)} !
                            </div>
                            <p class="text-xs text-blue-100/80">
                              Dernière étape : indiquez votre numéro de téléphone WhatsApp pour finaliser votre compte.
                            </p>
                            <input id="google-phone-input" type="tel" required placeholder="+33612345678" class="${inputCls}" />
                            <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-sm cursor-pointer">
                              Terminer mon inscription
                            </button>
                          </form>
                        `
                        : `
                          <!-- Bouton Google Sign-In -->
                          <div class="space-y-2">
                            <div id="google-signin-btn" class="flex justify-center min-h-[42px]"></div>
                            <div id="google-error-box" class="${this.googleError ? '' : 'hidden'} rounded-xl border border-red-400/50 bg-red-950/60 p-2.5 text-xs text-red-200">
                              ${esc(this.googleError)}
                            </div>
                            <div class="relative flex py-2 items-center">
                              <div class="flex-grow border-t border-white/15"></div>
                              <span class="flex-shrink mx-3 text-[11px] uppercase text-blue-200/60">ou par téléphone / email</span>
                              <div class="flex-grow border-t border-white/15"></div>
                            </div>
                          </div>

                          <!-- Toggle Connexion / Créer un compte -->
                          <div class="grid grid-cols-2 gap-2">
                            <button type="button" data-auth-mode="login" class="py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                              this.authMode === 'login'
                                ? 'bg-white text-slate-950 border-white'
                                : 'bg-[#050d1f] text-blue-100 border-white/15'
                            }">Se connecter</button>
                            <button type="button" data-auth-mode="register" class="py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                              this.authMode === 'register'
                                ? 'bg-white text-slate-950 border-white'
                                : 'bg-[#050d1f] text-blue-100 border-white/15'
                            }">Créer un compte</button>
                          </div>

                          ${
                            this.authMode === 'login'
                              ? `
                                <form id="client-login-form" class="space-y-3">
                                  <input id="login-id" type="text" required placeholder="Téléphone ou Email" class="${inputCls}" />
                                  <input id="login-pw" type="password" required placeholder="Mot de passe / PIN" class="${inputCls}" />
                                  <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm cursor-pointer">
                                    Accéder à mon tableau de bord
                                  </button>
                                </form>
                              `
                              : `
                                <form id="client-register-form" class="space-y-3">
                                  <input id="reg-name" type="text" required placeholder="Nom complet *" class="${inputCls}" />
                                  <input id="reg-phone" type="tel" required placeholder="Téléphone WhatsApp (+33... / +237...) *" class="${inputCls}" />
                                  <label class="inline-flex items-center gap-2 text-xs text-blue-100 cursor-pointer select-none">
                                    <input id="reg-wants-email" type="checkbox" ${this.regWantsEmail ? 'checked' : ''} class="rounded border-amber-400/50 bg-[#050d1f] text-amber-400" />
                                    <span>Recevoir mes commandes par email (email obligatoire si coché)</span>
                                  </label>
                                  <input id="reg-email" type="email" ${this.regWantsEmail ? 'required' : ''} placeholder="${this.regWantsEmail ? 'Email obligatoire *' : 'Email (optionnel)'}" class="${inputCls}" />
                                  <input id="reg-pw" type="password" required minlength="4" placeholder="Mot de passe / Code PIN (4+ car.) *" class="${inputCls}" />
                                  <button type="submit" class="w-full py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-sm cursor-pointer">
                                    ✨ Créer mon compte sans confirmation
                                  </button>
                                </form>
                              `
                          }
                        `
                    }
                  </div>
                `
                : `
                  <!-- Tableau de bord client connecté -->
                  <div class="rounded-2xl border border-amber-400/30 bg-[#081229]/90 backdrop-blur-xl p-6 shadow-2xl space-y-5">
                    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                      <div class="flex items-center gap-3">
                        ${
                          this.profile.avatar_url
                            ? `<img src="${esc(this.profile.avatar_url)}" alt="" class="w-11 h-11 rounded-full border border-amber-400/50 object-cover" />`
                            : `<div class="w-11 h-11 rounded-full bg-amber-400/20 border border-amber-400/50 flex items-center justify-center font-extrabold text-amber-300">${esc(this.profile.full_name.slice(0, 2).toUpperCase())}</div>`
                        }
                        <div>
                          <div class="flex items-center gap-2 flex-wrap">
                            <span class="text-sm font-extrabold text-white">${esc(this.profile.full_name)}</span>
                            <span class="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 font-mono text-[11px] font-extrabold">#${esc(this.profile.member_number ?? 50001)}</span>
                          </div>
                          <div class="text-xs text-blue-200/75">${esc(this.profile.phone)} ${this.profile.email ? `· ${esc(this.profile.email)}` : ''}</div>
                        </div>
                      </div>
                      <div class="flex items-center gap-2">
                        <button type="button" id="client-toggle-profile-btn" class="px-2.5 py-1.5 rounded-lg border border-amber-400/40 text-xs font-bold text-amber-300 hover:bg-amber-400/15 cursor-pointer">
                          ⚙️ Profil
                        </button>
                        <button type="button" id="client-logout-btn" class="px-3 py-1.5 rounded-lg border border-red-400/40 text-xs font-bold text-red-300 hover:bg-red-500/15 cursor-pointer">
                          Déconnexion
                        </button>
                      </div>
                    </div>

                    ${
                      this.showProfileEdit
                        ? `
                          <form id="client-profile-form" class="rounded-xl border border-amber-400/40 bg-[#050d1f] p-4 space-y-3">
                            <div class="text-xs font-extrabold uppercase tracking-wider text-amber-300">Modifier mes coordonnées</div>
                            <div>
                              <label class="${labelCls}">Téléphone WhatsApp *</label>
                              <input id="prof-phone" type="tel" required value="${esc(this.profile.phone)}" class="${inputCls}" />
                            </div>
                            <label class="inline-flex items-center gap-2 text-xs text-blue-100 cursor-pointer select-none">
                              <input id="prof-wants-email" type="checkbox" ${this.profile.wants_email_updates ? 'checked' : ''} class="rounded border-amber-400/50 bg-[#081229] text-amber-400" />
                              <span>Recevoir les emails de suivi (email obligatoire si coché)</span>
                            </label>
                            <div>
                              <label class="${labelCls}">Adresse email</label>
                              <input id="prof-email" type="email" value="${esc(this.profile.email ?? '')}" placeholder="vous@exemple.com" class="${inputCls}" />
                            </div>
                            <div>
                              <label class="${labelCls}">Nouveau mot de passe (laisser vide si inchangé)</label>
                              <input id="prof-pw" type="password" minlength="4" placeholder="4+ caractères" class="${inputCls}" />
                            </div>
                            <button type="submit" class="w-full py-2 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-xs cursor-pointer">
                              💾 Enregistrer mes modifications
                            </button>
                          </form>
                        `
                        : ''
                    }

                    <!-- KPI Client -->
                    <div class="grid grid-cols-3 gap-2.5 text-center">
                      <div class="rounded-xl bg-[#050d1f] border border-white/10 p-3">
                        <div class="text-xl font-extrabold text-white">${totalOrders}</div>
                        <div class="text-[11px] text-blue-200/70">Commandes</div>
                      </div>
                      <div class="rounded-xl bg-[#050d1f] border border-white/10 p-3">
                        <div class="text-xl font-extrabold text-amber-300">${inProgressOrders}</div>
                        <div class="text-[11px] text-blue-200/70">En cours</div>
                      </div>
                      <div class="rounded-xl bg-[#050d1f] border border-white/10 p-3">
                        <div class="text-xl font-extrabold text-emerald-400">${doneOrders}</div>
                        <div class="text-[11px] text-blue-200/70">Finalisées</div>
                      </div>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      ${
                        this.profile.email
                          ? `<button type="button" id="client-send-summary-btn" class="w-full py-2.5 px-3 rounded-xl border border-amber-400/50 text-amber-300 hover:bg-amber-400/10 text-xs font-extrabold cursor-pointer">
                               📧 Récapitulatif Email
                             </button>`
                          : ''
                      }
                      <button type="button" id="client-toggle-msg-btn" class="w-full py-2.5 px-3 rounded-xl border border-blue-400/50 text-blue-300 hover:bg-blue-400/10 text-xs font-extrabold cursor-pointer">
                        ✉️ Messagerie ${this.messages.some((m) => m.sender_role === 'admin' && m.message_type === 'PROOF_REQUEST') ? '🔴' : ''}
                      </button>
                      <a
                        href="https://wa.me/306973598677?text=${encodeURIComponent(
                          `Bonjour Support CHREOL EMPIRE, je suis le client #${this.profile.member_number ?? 50001} (${this.profile.full_name} - ${this.profile.phone}). J'ai besoin d'assistance.`
                        )}"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="w-full py-2.5 px-3 rounded-xl bg-[#25D366]/20 border border-[#25D366]/50 text-[#25D366] hover:bg-[#25D366]/30 text-xs font-extrabold text-center ${this.profile.email ? '' : 'sm:col-span-2'}"
                      >
                        💬 WhatsApp Support
                      </a>
                    </div>

                    ${
                      this.showSupportMsg || this.messages.some((m) => m.message_type === 'PROOF_REQUEST')
                        ? (() => {
                            const hasProofRequest = this.messages.some((m) => m.message_type === 'PROOF_REQUEST');
                            return `
                              <div class="rounded-xl border border-blue-400/40 bg-[#050d1f] p-4 space-y-3">
                                <div class="flex items-center justify-between gap-2">
                                  <span class="text-xs font-extrabold uppercase tracking-wider text-blue-300">💬 Messagerie &amp; Support</span>
                                  <span class="text-[10px] text-blue-200/60">Preuves auto-supprimées après 7 jours</span>
                                </div>
                                ${
                                  this.messages.length > 0
                                    ? `<div class="space-y-2 max-h-48 overflow-y-auto pr-1">
                                         ${this.messages
                                           .map((m) => {
                                             const isAdmin = m.sender_role === 'admin';
                                             return `
                                               <div class="rounded-lg p-2.5 text-xs ${
                                                 m.message_type === 'PROOF_REQUEST'
                                                   ? 'bg-amber-500/20 border border-amber-400/50 text-amber-100'
                                                   : isAdmin
                                                     ? 'bg-blue-500/15 border border-blue-400/40 text-blue-100'
                                                     : 'bg-white/5 border border-white/10 text-white'
                                               }">
                                                 <div class="flex justify-between text-[10px] opacity-70 mb-0.5">
                                                   <strong>${isAdmin ? '🛡️ Support CHREOL' : 'Vous'}</strong>
                                                   <span>${new Date(m.created_at).toLocaleString('fr-FR')}</span>
                                                 </div>
                                                 <div class="whitespace-pre-wrap">${esc(m.message)}</div>
                                               </div>
                                             `;
                                           })
                                           .join('')}
                                       </div>`
                                    : ''
                                }
                                ${
                                  hasProofRequest
                                    ? `<label class="block w-full py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold text-center cursor-pointer">
                                         📤 Envoyer ma preuve de paiement demandée (PNG/JPG/PDF)
                                         <input id="chat-proof-upload-input" type="file" accept="image/*,application/pdf" class="hidden" />
                                       </label>`
                                    : ''
                                }
                                <form id="client-internal-msg-form" class="space-y-2.5">
                                  <input id="msg-subject" type="text" required placeholder="Objet (ex: Suivi commande, question...)" class="${inputCls}" />
                                  <textarea id="msg-body" rows="2" required placeholder="Écrivez votre message au support..." class="${inputCls}"></textarea>
                                  <button type="submit" class="w-full py-2 rounded-xl bg-blue-400 text-slate-950 font-extrabold text-xs cursor-pointer">
                                    📩 Envoyer le message (Email + Telegram)
                                  </button>
                                </form>
                              </div>
                            `;
                          })()
                        : ''
                    }

                    <!-- Téléchargement historique mensuel / trimestriel -->
                    <div class="rounded-xl border border-amber-400/25 bg-[#050d1f] p-3 flex flex-wrap items-center justify-between gap-2">
                      <div class="flex items-center gap-2">
                        <span class="text-[11px] font-bold text-blue-100">📥 Historique :</span>
                        <select id="client-export-period" class="rounded-lg border border-amber-400/35 bg-[#081229] px-2 py-1 text-xs text-white">
                          <option value="month" ${this.exportPeriod === 'month' ? 'selected' : ''}>Ce mois (Mensuel)</option>
                          <option value="quarter" ${this.exportPeriod === 'quarter' ? 'selected' : ''}>Ce trimestre (Trimestriel)</option>
                          <option value="all" ${this.exportPeriod === 'all' ? 'selected' : ''}>Tout</option>
                        </select>
                      </div>
                      <div class="flex items-center gap-1.5">
                        <button type="button" id="btn-client-export-csv" class="px-2.5 py-1 rounded-lg border border-emerald-400/40 text-emerald-300 text-xs font-bold hover:bg-emerald-400/10 cursor-pointer">
                          📊 CSV
                        </button>
                        <button type="button" id="btn-client-export-pdf" class="px-2.5 py-1 rounded-lg border border-amber-400/40 text-amber-300 text-xs font-bold hover:bg-amber-400/10 cursor-pointer">
                          📄 PDF
                        </button>
                      </div>
                    </div>

                    <!-- Liste des commandes du client -->
                    <div class="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                      ${
                        this.orders.length === 0
                          ? `<div class="py-6 text-center text-xs text-blue-200/60 border border-dashed border-white/15 rounded-xl">
                               Aucune commande encore enregistrée sur votre compte.
                             </div>`
                          : this.orders
                              .map((o) => {
                                const st = ORDER_STATUS_BADGE[o.status];
                                return `
                                  <div class="rounded-xl border border-white/10 bg-[#050d1f] p-3 space-y-2">
                                    <div class="flex items-center justify-between gap-2">
                                      <span class="font-mono text-xs font-extrabold text-amber-300">${esc(o.order_number)}</span>
                                      <span class="px-2 py-0.5 rounded-full border text-[10px] font-bold ${st.cls}">${st.label}</span>
                                    </div>
                                    <div class="text-xs text-white font-semibold">
                                      ${esc(o.beneficiary_name || '—')} · ${Number(o.amount_sent).toLocaleString('fr-FR')} ${esc(o.currency_sent)} → <span class="text-emerald-400">${Number(o.net_receive).toLocaleString('fr-FR')} ${esc(o.currency_receive)}</span>
                                    </div>
                                    <div class="text-[11px] text-blue-200/60">
                                      ${new Date(o.created_at).toLocaleString('fr-FR')}
                                    </div>
                                    <div class="flex flex-wrap items-center gap-1.5 pt-1">
                                      ${
                                        o.payment_proof_path
                                          ? `<button type="button" data-proof-open="${esc(o.payment_proof_path)}" class="px-2.5 py-1 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[11px] font-bold cursor-pointer">
                                               📄 Voir / Télécharger preuve
                                             </button>`
                                          : ''
                                      }
                                      <label class="px-2.5 py-1 rounded-lg bg-white/5 border border-white/15 text-blue-100 text-[11px] font-bold cursor-pointer hover:border-amber-400/40">
                                        📤 ${o.payment_proof_path ? 'Remplacer preuve' : 'Joindre preuve'}
                                        <input type="file" accept="image/*,application/pdf" data-proof-upload="${esc(o.order_number)}" class="hidden" />
                                      </label>
                                      <button type="button" data-wa-order="${esc(o.order_number)}" class="px-2.5 py-1 rounded-lg bg-[#25D366]/20 border border-[#25D366]/50 text-[#25D366] text-[11px] font-bold cursor-pointer">
                                        💬 WhatsApp
                                      </button>
                                    </div>
                                  </div>
                                `;
                              })
                              .join('')
                      }
                    </div>
                  </div>
                `
            }
          </section>
        </div>
      </div>
      <div id="client-toast" class="hidden"></div>
    `;
  }

  private setGoogleError(msg: string): void {
    this.googleError = msg;
    const box = this.root.querySelector<HTMLElement>('#google-error-box');
    if (box) {
      box.textContent = msg;
      box.classList.toggle('hidden', !msg);
    }
  }

  private initGoogleButton(): void {
    if (this.profile || this.pendingGoogleToken) return;
    const target = this.root.querySelector<HTMLElement>('#google-signin-btn');
    if (!target) return;

    if (!GOOGLE_CLIENT_ID) {
      this.setGoogleError('Connexion Google indisponible : VITE_GOOGLE_CLIENT_ID manquant.');
      return;
    }

    let attempts = 0;
    const tryRender = () => {
      if (window.google?.accounts?.id) {
        try {
          window.google.accounts.id.initialize({
            client_id: GOOGLE_CLIENT_ID,
            callback: async (res) => {
              if (!res.credential) {
                this.setGoogleError('Jeton Google non reçu. Réessayez.');
                return;
              }
              try {
                this.setGoogleError('');
                const authRes = await authenticateWithGoogleIdToken(res.credential);
                if (authRes.needsPhone && authRes.googlePreview) {
                  this.pendingGoogleToken = res.credential;
                  this.pendingGooglePreview = authRes.googlePreview;
                  this.render();
                  this.bindEvents();
                  return;
                }
                if (authRes.profile) {
                  this.profile = authRes.profile;
                  this.ordWantsEmail = Boolean(authRes.profile.wants_email_updates);
                  this.orders = await fetchClientOrdersByClientId(authRes.profile.id);
                  this.render();
                  this.bindEvents();
                  this.showToast('Connecté avec Google !');
                }
              } catch (err) {
                const msg = err instanceof Error ? err.message : 'Erreur connexion Google';
                this.setGoogleError(msg);
                this.showToast(msg, 'error');
              }
            },
          });
          window.google.accounts.id.renderButton(target, {
            theme: 'filled_black',
            size: 'large',
            text: 'continue_with',
            shape: 'pill',
            width: 300,
          });
        } catch (err) {
          this.setGoogleError(
            err instanceof Error
              ? `Erreur initialisation Google : ${err.message}`
              : 'Impossible d’initialiser Google Sign-In.'
          );
        }
      } else if (attempts < 15) {
        attempts += 1;
        window.setTimeout(tryRender, 400);
      } else {
        this.setGoogleError(
          'Script Google Sign-In bloqué ou inaccessible. Vérifiez votre connexion ou utilisez téléphone/mot de passe.'
        );
      }
    };
    tryRender();
  }

  private bindEvents(): void {
    // Suivi commande
    this.root.querySelector('#track-order-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = this.root.querySelector<HTMLInputElement>('#track-order-input')?.value.trim() ?? '';
      this.trackQuery = q;
      this.trackedOrder = q ? await fetchOrderByNumber(q) : null;
      this.render();
      this.bindEvents();
      this.initGoogleButton();
    });

    const syncServiceTypeAndDefaults = () => {
      if (this.orderChannel === 'SERVICES') {
        this.serviceType = 'MM_ENVOI';
        if (this.sendCurrency === 'USD') this.sendCurrency = 'EUR';
        this.receiveCurrency = this.sendCurrency;
        this.amountInput = this.sendCurrency === 'FCFA' ? 6500 : 10;
        return;
      }
      if (this.orderChannel === 'MOMO') {
        this.serviceType = this.orderDirection === 'RETRAIT' ? 'MM_RETRAIT' : 'MM_ENVOI';
      } else {
        this.serviceType = this.orderChannel;
        if (this.sendCurrency === 'USD') this.sendCurrency = 'EUR';
        if (this.receiveCurrency === 'USD') this.receiveCurrency = 'FCFA';
      }
      this.amountInput = this.sendCurrency === 'FCFA' ? 66000 : 100;
    };

    // Choix Envoi / Retrait
    this.root.querySelectorAll<HTMLButtonElement>('[data-order-dir]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dir = btn.dataset.orderDir as 'ENVOI' | 'RETRAIT' | undefined;
        if (!dir) return;
        this.orderDirection = dir;
        if (dir === 'RETRAIT') {
          this.sendCurrency = 'FCFA';
          this.receiveCurrency = 'EUR';
        } else {
          this.sendCurrency = 'EUR';
          this.receiveCurrency = 'FCFA';
        }
        syncServiceTypeAndDefaults();
        this.render();
        this.bindEvents();
        this.initGoogleButton();
      });
    });

    // Choix canal (MoMo / PayPal / Virement / Services)
    this.root.querySelectorAll<HTMLButtonElement>('[data-order-channel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ch = btn.dataset.orderChannel as 'MOMO' | 'PAYPAL' | 'VIREMENT' | 'SERVICES' | undefined;
        if (!ch) return;
        this.orderChannel = ch;
        syncServiceTypeAndDefaults();
        this.render();
        this.bindEvents();
        this.initGoogleButton();
      });
    });

    this.root.querySelector<HTMLSelectElement>('#ord-service-item')?.addEventListener('change', (e) => {
      this.selectedServiceItem = (e.target as HTMLSelectElement).value;
    });

    // Devises envoi & réception
    this.root.querySelector<HTMLSelectElement>('#ord-send-currency')?.addEventListener('change', (e) => {
      this.sendCurrency = (e.target as HTMLSelectElement).value as 'EUR' | 'FCFA' | 'USD';
      this.amountInput = this.sendCurrency === 'FCFA' ? 66000 : 100;
      this.render();
      this.bindEvents();
      this.initGoogleButton();
    });

    this.root.querySelector<HTMLSelectElement>('#ord-receive-currency')?.addEventListener('change', (e) => {
      this.receiveCurrency = (e.target as HTMLSelectElement).value as 'EUR' | 'FCFA' | 'USD';
      this.render();
      this.bindEvents();
      this.initGoogleButton();
    });

    // Calcul live montant commande
    this.root.querySelector<HTMLInputElement>('#ord-amount')?.addEventListener('input', (e) => {
      this.amountInput = Number.parseFloat((e.target as HTMLInputElement).value) || 0;
      const p = this.computeOrderPreview();
      const commEl = this.root.querySelector('#ord-preview-comm');
      const netEl = this.root.querySelector('#ord-preview-net');
      if (commEl) commEl.textContent = `${p.commissionEur.toFixed(2)} €`;
      if (netEl) netEl.textContent = `${p.netReceive.toLocaleString('fr-FR')} ${p.currencyReceive}`;
    });

    // Checkbox email suivi sur commande
    this.root.querySelector<HTMLInputElement>('#ord-wants-email')?.addEventListener('change', (e) => {
      this.ordWantsEmail = (e.target as HTMLInputElement).checked;
      const emailEl = this.root.querySelector<HTMLInputElement>('#ord-email');
      if (emailEl) {
        emailEl.required = this.ordWantsEmail;
      }
    });

    // Soumission commande
    this.root.querySelector('#client-order-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = this.root.querySelector<HTMLInputElement>('#ord-name')?.value.trim() ?? '';
      const phone = this.root.querySelector<HTMLInputElement>('#ord-phone')?.value.trim() ?? '';
      const email = this.root.querySelector<HTMLInputElement>('#ord-email')?.value.trim() ?? '';
      const country = this.root.querySelector<HTMLSelectElement>('#ord-country')?.value ?? '';
      const operatorName =
        this.orderChannel === 'SERVICES'
          ? `SERVICE: ${this.selectedServiceItem}`
          : this.root.querySelector<HTMLInputElement>('#ord-operator')?.value.trim() ?? '';
      const benName =
        this.orderChannel === 'SERVICES'
          ? this.selectedServiceItem
          : this.root.querySelector<HTMLInputElement>('#ord-ben-name')?.value.trim() ?? '';
      const benContact =
        this.orderChannel === 'SERVICES'
          ? phone
          : this.root.querySelector<HTMLInputElement>('#ord-ben-contact')?.value.trim() ?? '';
      const notesRaw = this.root.querySelector<HTMLInputElement>('#ord-notes')?.value.trim() ?? '';
      const opTag =
        this.orderChannel === 'SERVICES'
          ? `[SERVICE: ${this.selectedServiceItem}]`
          : this.orderChannel !== 'MOMO'
            ? `[${this.orderDirection} ${this.orderChannel}]`
            : '';
      const notes = [opTag, notesRaw].filter(Boolean).join(' ');
      const proofFile = this.root.querySelector<HTMLInputElement>('#ord-proof')?.files?.[0] ?? null;
      const p = this.computeOrderPreview();

      if (!name || !phone || p.amountSent <= 0) {
        this.showToast('Veuillez remplir votre nom, téléphone et montant.', 'error');
        return;
      }
      if (this.ordWantsEmail && !email) {
        this.showToast('Adresse email obligatoire si vous souhaitez recevoir le suivi par email.', 'error');
        return;
      }

      try {
        const order = await createClientOrder({
          clientId: this.profile?.id ?? null,
          clientName: name,
          clientPhone: phone,
          clientEmail: email || undefined,
          direction: p.direction,
          serviceType: this.serviceType,
          country,
          operatorName,
          beneficiaryName: benName,
          beneficiaryContact: benContact,
          amountSent: p.amountSent,
          currencySent: p.currencySent,
          commissionEur: p.commissionEur,
          netReceive: p.netReceive,
          currencyReceive: p.currencyReceive,
          notes,
          proofFile,
        });
        this.lastCreatedOrder = order;
        this.trackedOrder = order;
        this.trackQuery = order.order_number;
        if (this.profile) {
          this.orders = await fetchClientOrdersByClientId(this.profile.id);
        }
        this.render();
        this.bindEvents();
        this.showToast(`Commande ${order.order_number} créée avec succès !`);
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur création commande', 'error');
      }
    });

    // Mode auth
    this.root.querySelectorAll<HTMLButtonElement>('[data-auth-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.authMode = (btn.dataset.authMode as 'login' | 'register') ?? 'login';
        this.render();
        this.bindEvents();
        this.initGoogleButton();
      });
    });

    // Complétion téléphone Google
    this.root.querySelector('#google-phone-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const phone = this.root.querySelector<HTMLInputElement>('#google-phone-input')?.value.trim() ?? '';
      if (!this.pendingGoogleToken || !phone) return;
      try {
        const res = await authenticateWithGoogleIdToken(this.pendingGoogleToken, phone);
        if (res.profile) {
          this.profile = res.profile;
          this.pendingGoogleToken = null;
          this.pendingGooglePreview = null;
          this.orders = await fetchClientOrdersByClientId(res.profile.id);
          this.render();
          this.bindEvents();
          this.showToast('Compte Google finalisé !');
        }
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur finalisation', 'error');
      }
    });

    // Connexion locale
    this.root.querySelector('#client-login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const identifier = this.root.querySelector<HTMLInputElement>('#login-id')?.value ?? '';
      const password = this.root.querySelector<HTMLInputElement>('#login-pw')?.value ?? '';
      try {
        this.profile = await loginLocalClientAccount({ identifier, password });
        this.orders = await fetchClientOrdersByClientId(this.profile.id);
        this.render();
        this.bindEvents();
        this.showToast('Connexion réussie !');
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur connexion', 'error');
      }
    });

    // Checkbox email obligatoire sur inscription
    this.root.querySelector<HTMLInputElement>('#reg-wants-email')?.addEventListener('change', (e) => {
      this.regWantsEmail = (e.target as HTMLInputElement).checked;
      const emailEl = this.root.querySelector<HTMLInputElement>('#reg-email');
      if (emailEl) {
        emailEl.required = this.regWantsEmail;
        emailEl.placeholder = this.regWantsEmail ? 'Email obligatoire *' : 'Email (optionnel)';
      }
    });

    // Inscription locale sans email de confirmation
    this.root.querySelector('#client-register-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fullName = this.root.querySelector<HTMLInputElement>('#reg-name')?.value ?? '';
      const phone = this.root.querySelector<HTMLInputElement>('#reg-phone')?.value ?? '';
      const email = this.root.querySelector<HTMLInputElement>('#reg-email')?.value ?? '';
      const wantsEmailUpdates =
        this.root.querySelector<HTMLInputElement>('#reg-wants-email')?.checked ?? false;
      const password = this.root.querySelector<HTMLInputElement>('#reg-pw')?.value ?? '';
      try {
        this.profile = await registerLocalClientAccount({
          fullName,
          phone,
          email,
          wantsEmailUpdates,
          password,
        });
        this.ordWantsEmail = wantsEmailUpdates;
        this.orders = [];
        this.render();
        this.bindEvents();
        this.showToast(`Compte #${this.profile.member_number ?? 50001} créé sans email de confirmation !`);
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur inscription', 'error');
      }
    });

    // Toggle édition profil
    this.root.querySelector('#client-toggle-profile-btn')?.addEventListener('click', () => {
      this.showProfileEdit = !this.showProfileEdit;
      this.render();
      this.bindEvents();
    });

    // Toggle message interne support
    this.root.querySelector('#client-toggle-msg-btn')?.addEventListener('click', () => {
      this.showSupportMsg = !this.showSupportMsg;
      this.render();
      this.bindEvents();
    });

    // Envoi message interne (Email + Telegram)
    this.root.querySelector('#client-internal-msg-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!this.profile) return;
      const subject = this.root.querySelector<HTMLInputElement>('#msg-subject')?.value.trim() ?? '';
      const message = this.root.querySelector<HTMLTextAreaElement>('#msg-body')?.value.trim() ?? '';
      if (!subject || !message) return;
      try {
        await sendClientInternalMessage({
          clientId: this.profile.id,
          memberNumber: this.profile.member_number,
          senderName: this.profile.full_name,
          senderPhone: this.profile.phone,
          senderEmail: this.profile.email ?? undefined,
          subject,
          message,
        });
        this.messages = await fetchMessagesForClient(this.profile.id);
        this.render();
        this.bindEvents();
        this.showToast('Message interne envoyé (notifications Email & Telegram déclenchées) !');
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur envoi message', 'error');
      }
    });

    // Envoi de preuve de paiement via la messagerie (suite à demande admin)
    this.root.querySelector<HTMLInputElement>('#chat-proof-upload-input')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file || !this.profile) return;
      try {
        this.showToast('Envoi de votre preuve de paiement...', 'info');
        await uploadChatPaymentProof({
          clientId: this.profile.id,
          memberNumber: this.profile.member_number,
          senderName: this.profile.full_name,
          senderPhone: this.profile.phone,
          senderEmail: this.profile.email,
          file,
        });
        this.messages = await fetchMessagesForClient(this.profile.id);
        this.render();
        this.bindEvents();
        this.showToast('Preuve envoyée au support (conservée 7 jours) !');
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur envoi preuve', 'error');
      }
    });

    // Export historique mensuel / trimestriel
    this.root.querySelector<HTMLSelectElement>('#client-export-period')?.addEventListener('change', (e) => {
      this.exportPeriod = (e.target as HTMLSelectElement).value as 'month' | 'quarter' | 'all';
    });

    this.root.querySelector('#btn-client-export-csv')?.addEventListener('click', () => {
      this.exportClientHistoryCsv();
    });

    this.root.querySelector('#btn-client-export-pdf')?.addEventListener('click', () => {
      this.exportClientHistoryPdf();
    });

    // Sauvegarde profil client
    this.root.querySelector('#client-profile-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!this.profile) return;
      const phone = this.root.querySelector<HTMLInputElement>('#prof-phone')?.value.trim() ?? '';
      const email = this.root.querySelector<HTMLInputElement>('#prof-email')?.value.trim() ?? '';
      const wantsEmailUpdates =
        this.root.querySelector<HTMLInputElement>('#prof-wants-email')?.checked ?? false;
      const newPassword = this.root.querySelector<HTMLInputElement>('#prof-pw')?.value ?? '';

      if (wantsEmailUpdates && !email) {
        this.showToast('Veuillez saisir une adresse email pour recevoir les suivis.', 'error');
        return;
      }

      try {
        const updated = await updateClientAccountDetails(this.profile.id, {
          phone,
          email: email || null,
          wantsEmailUpdates,
          newPassword: newPassword || undefined,
        });
        this.profile = updated;
        setStoredClientProfile(updated);
        this.ordWantsEmail = Boolean(updated.wants_email_updates);
        this.showProfileEdit = false;
        this.render();
        this.bindEvents();
        this.showToast('Profil mis à jour !');
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur mise à jour profil', 'error');
      }
    });

    // Ouvrir / télécharger preuve de paiement
    this.root.querySelectorAll<HTMLButtonElement>('[data-proof-open]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const path = btn.dataset.proofOpen;
        if (!path) return;
        try {
          const url = await getOrderProofSignedUrl(path);
          if (!url) {
            this.showToast('Impossible de générer le lien de la preuve.', 'error');
            return;
          }
          window.open(url, '_blank', 'noopener,noreferrer');
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Erreur ouverture preuve', 'error');
        }
      });
    });

    // Upload preuve sur une commande existante
    this.root.querySelectorAll<HTMLInputElement>('[data-proof-upload]').forEach((input) => {
      input.addEventListener('change', async () => {
        const orderNumber = input.dataset.proofUpload;
        const file = input.files?.[0];
        if (!orderNumber || !file) return;
        try {
          this.showToast('Envoi de la preuve en cours...', 'info');
          await uploadOrderPaymentProof(orderNumber, file);
          if (this.profile) {
            this.orders = await fetchClientOrdersByClientId(this.profile.id);
          }
          this.render();
          this.bindEvents();
          this.showToast(`Preuve ajoutée sur ${orderNumber} !`);
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Erreur upload preuve', 'error');
        }
      });
    });

    // Transférer la commande + preuve sur WhatsApp
    this.root.querySelectorAll<HTMLButtonElement>('[data-wa-order]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const orderNumber = btn.dataset.waOrder;
        const order =
          this.orders.find((o) => o.order_number === orderNumber) ??
          (this.lastCreatedOrder?.order_number === orderNumber ? this.lastCreatedOrder : null);
        if (!order) return;
        let proofNote = '';
        if (order.payment_proof_path) {
          const signed = await getOrderProofSignedUrl(order.payment_proof_path);
          if (signed) proofNote = `\nPreuve de paiement : ${signed}`;
        }
        const msg = [
          `Bonjour CHREOL EMPIRE TRANSFERT,`,
          `Commande n° ${order.order_number}`,
          `Service : ${order.service_type}`,
          `Bénéficiaire : ${order.beneficiary_name || '—'} (${order.beneficiary_contact || '—'})`,
          `Montant : ${Number(order.amount_sent).toLocaleString('fr-FR')} ${order.currency_sent} → ${Number(order.net_receive).toLocaleString('fr-FR')} ${order.currency_receive}`,
          proofNote,
        ]
          .filter(Boolean)
          .join('\n');
        window.open(`https://wa.me/306973598677?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
      });
    });

    // Déconnexion
    this.root.querySelector('#client-logout-btn')?.addEventListener('click', () => {
      setStoredClientProfile(null);
      this.profile = null;
      this.orders = [];
      this.render();
      this.bindEvents();
      this.initGoogleButton();
    });

    // Récapitulatif email
    this.root.querySelector('#client-send-summary-btn')?.addEventListener('click', async () => {
      if (!this.profile) return;
      try {
        const count = await sendClientOrdersSummaryEmail(this.profile.id);
        this.showToast(`Récapitulatif de ${count} commande(s) envoyé à ${this.profile.email} !`);
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur envoi email', 'error');
      }
    });
  }

  private filterOrdersByPeriod(): ClientOrder[] {
    if (this.exportPeriod === 'all') return this.orders;
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const start =
      this.exportPeriod === 'month'
        ? new Date(year, month, 1)
        : new Date(year, Math.floor(month / 3) * 3, 1);

    return this.orders.filter((o) => new Date(o.created_at) >= start);
  }

  private exportClientHistoryCsv(): void {
    const rows = this.filterOrdersByPeriod();
    if (rows.length === 0) {
      this.showToast('Aucune transaction sur cette période.', 'error');
      return;
    }
    const header = [
      'Numero',
      'Date',
      'Service',
      'Beneficiaire',
      'Contact',
      'Montant envoye',
      'Devise envoi',
      'Commission EUR',
      'Net recu',
      'Devise reception',
      'Statut',
    ];
    const csvRows = [
      header.join(';'),
      ...rows.map((o) =>
        [
          o.order_number,
          new Date(o.created_at).toLocaleString('fr-FR'),
          o.service_type,
          (o.beneficiary_name ?? '').replace(/;/g, ','),
          (o.beneficiary_contact ?? '').replace(/;/g, ','),
          o.amount_sent,
          o.currency_sent,
          o.commission_eur,
          o.net_receive,
          o.currency_receive,
          o.status,
        ].join(';')
      ),
    ];
    const blob = new Blob(['\ufeff' + csvRows.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CHREOL_Historique_${this.exportPeriod}_${this.profile?.member_number ?? 'client'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    this.showToast(`Historique CSV (${rows.length} ligne(s)) téléchargé !`);
  }

  private exportClientHistoryPdf(): void {
    const rows = this.filterOrdersByPeriod();
    if (rows.length === 0) {
      this.showToast('Aucune transaction sur cette période.', 'error');
      return;
    }
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const periodLabel =
      this.exportPeriod === 'month'
        ? 'Relevé Mensuel'
        : this.exportPeriod === 'quarter'
          ? 'Relevé Trimestriel'
          : 'Relevé Complet';

    doc.setFontSize(15);
    doc.setTextColor(146, 64, 14);
    doc.text('CHREOL EMPIRE TRANSFERT', 14, 16);
    doc.setFontSize(11);
    doc.setTextColor(23, 19, 16);
    doc.text(
      `${periodLabel} — Client #${this.profile?.member_number ?? ''} (${this.profile?.full_name ?? ''})`,
      14,
      24
    );
    doc.setFontSize(9);
    doc.setTextColor(107, 94, 79);
    doc.text(`Généré le ${new Date().toLocaleString('fr-FR')} · ${rows.length} transaction(s)`, 14, 30);

    let y = 40;
    doc.setFontSize(8.5);
    doc.setTextColor(23, 19, 16);
    for (const o of rows) {
      if (y > 275) {
        doc.addPage();
        y = 18;
      }
      const line = `${o.order_number} | ${new Date(o.created_at).toLocaleDateString('fr-FR')} | ${o.service_type} | ${o.beneficiary_name || '-'} | ${o.amount_sent} ${o.currency_sent} -> ${o.net_receive} ${o.currency_receive} | ${o.status}`;
      doc.text(line.slice(0, 115), 14, y);
      y += 6.5;
    }

    doc.save(`CHREOL_Historique_${this.exportPeriod}_${this.profile?.member_number ?? 'client'}.pdf`);
    this.showToast(`Historique PDF (${rows.length} ligne(s)) téléchargé !`);
  }
}
