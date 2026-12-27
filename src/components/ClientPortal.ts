import { jsPDF } from 'jspdf';
import {
  mountTurnstile,
  type MountedTurnstile,
} from '@/services/turnstile';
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
import {
  BAUME_ORDER_STATUS_LABEL,
  fetchBaumeOrderByNumber,
  uploadBaumeOrderPaymentProof,
  type BaumeOrder,
} from '@/services/baumeOrders';
import {
  isAcceptedPaymentMethod,
  paymentMethodDetailsText,
  paymentMethodLabel,
  renderPaymentMethodDetailsHtml,
  renderPaymentMethodOptions,
  type AcceptedPaymentMethod,
} from '@/components/PaymentMethods';
import { directorySetupMessage, importVCards, upsertSender } from '@/services/contactDirectory';
import { COUNTRY_OPTIONS } from '@/services/receiptCountries';
import { getSendRate, getWithdrawalRate } from '@/services/dailyRates';
import { mountFormScanOnForms } from '@/components/FormScanAssist';
import { applyNetworkToSelects, bindMobileMoneyAgreement, enhancePhoneInputs } from '@/components/PhoneField';
import { ClipboardService } from '@/services/clipboard';
import { AfricaDestination } from '@/components/AfricaDestination';
import { computeMomoSendPreview, type MomoSendAmountMode } from '@/services/calculator';
import {
  applyLoyaltyReferral,
  attachLoyaltyOrder,
  claimLoyaltyOrders,
  clearStoredReferralCode,
  decodeLoyaltyQrFromFile,
  decodeLoyaltyQrFromVideo,
  downloadLoyaltyCard,
  ensureLoyaltyCard,
  fetchLoyaltyBalance,
  lookupLoyaltyCard,
  loyaltyQrDataUrl,
  parseLoyaltyQr,
  readStoredReferralCode,
  recoverLoyaltyAccount,
  redeemLoyaltyEuros,
  referralShareLink,
  rememberReferralCode,
  shareLoyaltyReferral,
  transferLoyaltyPoints,
  type LoyaltyBalance,
  type LoyaltyPublicCard,
} from '@/services/loyalty';
import mtnImg from '@/../assets/Mtn_Money.webp';
import orangeImg from '@/../assets/oange_Money.webp';
import paypalImg from '@/../assets/paypal.webp';
import irisImg from '@/../assets/iris_payment.webp';
import alphaImg from '@/../assets/alpha_bank.webp';
import piraeuImg from '@/../assets/pireaus_bank.webp';
import zenImg from '@/../assets/Zen_bank.webp';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            locale?: string;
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
  private trackedBaumeOrder: BaumeOrder | null = null;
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
  private clientTab: 'espace' | 'fidelite' | 'retrouver' | 'creer' = 'espace';
  private loyalty: LoyaltyBalance | null = null;
  private loyaltyQr = '';
  private scannedCard: LoyaltyPublicCard | null = null;
  private regTurnstile: MountedTurnstile | null = null;
  private referralCode = '';
  private loyaltyError = '';
  private loyaltyCamera: MediaStream | null = null;

  // État indépendant des 3 cadres (Envoi / Retrait)
  private momoDir: 'ENVOI' | 'RETRAIT' = 'ENVOI';
  private momoAmount = 100;
  private momoAmountMode: MomoSendAmountMode = 'send';
  private paypalDir: 'ENVOI' | 'RETRAIT' = 'ENVOI';
  private paypalCurrency: 'EUR' | 'FCFA' = 'EUR';
  private paypalPayout: 'IRIS' | 'VIREMENT' | 'ESPECES' | 'MOMO' = 'IRIS';
  private paypalAmount = 100;
  private virementDir: 'ENVOI' | 'RETRAIT' = 'ENVOI';
  private virementCurrency: 'EUR' | 'FCFA' = 'EUR';
  private virementPayout: 'IRIS' | 'VIREMENT' | 'ESPECES' | 'MOMO' = 'IRIS';
  private virementAmount = 100;
  private orderCardOpen: Record<'MOMO' | 'PAYPAL' | 'VIREMENT', boolean> = {
    MOMO: false,
    PAYPAL: false,
    VIREMENT: false,
  };
  private orderPayMethod: Record<'MOMO' | 'PAYPAL' | 'VIREMENT', AcceptedPaymentMethod> = {
    MOMO: 'ESPECES',
    PAYPAL: 'ESPECES',
    VIREMENT: 'ESPECES',
  };
  private africaDestination: AfricaDestination | null = null;

  constructor(root: HTMLElement, private mode: 'account' | 'order' = 'account') {
    this.root = root;
    this.profile = getStoredClientProfile();
    this.ordWantsEmail = Boolean(this.profile?.wants_email_updates);
    const params = new URLSearchParams(window.location.search);
    this.trackQuery = params.get('order')?.trim() ?? '';
    const fromUrl = params.get('ref')?.trim() ?? '';
    if (fromUrl) rememberReferralCode(fromUrl);
    this.referralCode = (fromUrl || readStoredReferralCode()).toUpperCase();
    if (this.referralCode) this.authMode = 'register';
    const tab = params.get('tab');
    if (tab === 'fidelite' || tab === 'retrouver' || tab === 'creer') this.clientTab = tab;
    if (this.referralCode && !this.profile && this.clientTab === 'espace') this.clientTab = 'creer';
    this.applyHashSelection(false);
    this.root.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-order-pay] [data-copy]');
      if (!button || !this.root.contains(button)) return;
      event.preventDefault();
      void ClipboardService.copyWithFeedback(button.dataset.copy ?? '', button);
    });
  }

  private applyHashSelection(shouldScroll = true): void {
    const h = window.location.hash.replace('#', '');
    if (h === 'form-retrait-momo') {
      this.momoDir = 'RETRAIT';
      this.momoAmount = 66000;
      this.orderCardOpen.MOMO = true;
    } else if (h === 'form-envoi-momo') {
      this.momoDir = 'ENVOI';
      this.momoAmount = 100;
      this.orderCardOpen.MOMO = true;
    } else if (h === 'form-retrait-paypal') {
      this.paypalDir = 'RETRAIT';
      this.orderCardOpen.PAYPAL = true;
    } else if (h === 'form-envoi-paypal') {
      this.paypalDir = 'ENVOI';
      this.orderCardOpen.PAYPAL = true;
    } else if (h === 'form-retrait-virement') {
      this.virementDir = 'RETRAIT';
      this.orderCardOpen.VIREMENT = true;
    } else if (h === 'form-envoi-virement') {
      this.virementDir = 'ENVOI';
      this.orderCardOpen.VIREMENT = true;
    } else if (h.includes('momo')) {
      this.orderCardOpen.MOMO = true;
    } else if (h.includes('paypal')) {
      this.orderCardOpen.PAYPAL = true;
    } else if (h.includes('virement')) {
      this.orderCardOpen.VIREMENT = true;
    }
    if (h === 'africa' || h === 'africa-simulator' || h === 'africa-simulator-form') {
      this.africaDestination?.openFromHash(`#${h}`);
      return;
    }
    if (shouldScroll && h) {
      window.setTimeout(() => {
        const targetId = h.includes('momo')
          ? 'card-momo'
          : h.includes('paypal')
            ? 'card-paypal'
            : h.includes('virement')
              ? 'card-virement'
              : h;
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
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
      this.trackedBaumeOrder = this.trackedOrder ? null : await fetchBaumeOrderByNumber(this.trackQuery);
    }
    await this.refreshLoyalty();
    this.render();
    this.bindEvents();
    this.initGoogleButton();
    if (window.location.hash) {
      this.applyHashSelection(true);
    }
    window.addEventListener('hashchange', () => {
      this.applyHashSelection(true);
      this.render();
      this.bindEvents();
      this.initGoogleButton();
    });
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

  private computeCardPreview(
    channel: 'MOMO' | 'PAYPAL' | 'VIREMENT',
    dir: 'ENVOI' | 'RETRAIT',
    amount: number,
    currency: 'EUR' | 'FCFA' = 'EUR',
    payoutMode: 'IRIS' | 'VIREMENT' | 'ESPECES' | 'MOMO' = 'IRIS',
    momoSendMode: MomoSendAmountMode = 'send'
  ): {
    amountSent: number;
    currencySent: string;
    tranches: number;
    commissionEur: number;
    netReceive: number;
    currencyReceive: string;
    amountToSendEur?: number;
    totalToPayEur?: number;
  } {
    const amt = Math.max(0, Number.isFinite(amount) ? amount : 0);
    const baseFee = channel === 'VIREMENT' ? 5 : channel === 'PAYPAL' ? 6 : 3;

    if (channel === 'MOMO' && dir === 'RETRAIT') {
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

    if (channel === 'MOMO' && dir === 'ENVOI') {
      const preview = computeMomoSendPreview(amt, momoSendMode);
      return {
        amountSent: preview.totalToPayEur,
        currencySent: 'EUR',
        tranches: preview.tranches,
        commissionEur: preview.commissionEur,
        netReceive: preview.netReceiveFcfa,
        currencyReceive: 'FCFA',
        amountToSendEur: preview.amountToSendEur,
        totalToPayEur: preview.totalToPayEur,
      };
    }

    // Retrait PayPal ou Retrait Virement : client envoie € (PayPal / Virement) -> reçoit EUR (IRIS, Virement, Espèces) ou FCFA (Mobile Money)
    if (dir === 'RETRAIT') {
      const tranches = amt > 0 ? Math.ceil(amt / 100) : 0;
      const commissionEur = tranches * baseFee;
      const netEur = Math.max(0, Number((amt - commissionEur).toFixed(2)));
      const isMomoOut = payoutMode === 'MOMO';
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
    const grossEur = currency === 'FCFA' ? amt / getSendRate() : amt;
    const tranches = grossEur > 0 ? Math.ceil(grossEur / 100) : 0;
    const commissionEur = tranches * baseFee;
    const netEur = Math.max(0, Number((grossEur - commissionEur).toFixed(2)));
    const netReceive = currency === 'FCFA' ? Math.round(netEur * getSendRate()) : netEur;

    return {
      amountSent: amt,
      currencySent: currency,
      tranches,
      commissionEur,
      netReceive,
      currencyReceive: currency,
    };
  }

  private renderFormPaymentMethods(
    channel: 'MOMO' | 'PAYPAL' | 'VIREMENT',
    inputCls: string,
    labelCls: string
  ): string {
    const selected = this.orderPayMethod[channel];
    return `
      <div class="rounded-xl border border-amber-400/30 bg-[#081229] p-3 space-y-2" data-order-pay="${channel}">
        <label class="${labelCls}">Mode de paiement *</label>
        <p class="text-[11px] text-blue-100/70 -mt-1">Choisissez comment vous payez cette commande. Les coordonnées et le bouton Copier s’affichent ici.</p>
        <select name="paymentMethod" required data-order-pay-select="${channel}" class="${inputCls}">
          ${renderPaymentMethodOptions(selected)}
        </select>
        <div data-order-pay-details="${channel}" class="space-y-1.5">
          ${renderPaymentMethodDetailsHtml(selected)}
        </div>
      </div>
    `;
  }

  private openOrderChannel(card: 'MOMO' | 'PAYPAL' | 'VIREMENT', dir: 'ENVOI' | 'RETRAIT'): void {
    this.orderCardOpen.MOMO = card === 'MOMO';
    this.orderCardOpen.PAYPAL = card === 'PAYPAL';
    this.orderCardOpen.VIREMENT = card === 'VIREMENT';
    if (card === 'MOMO') {
      this.momoDir = dir;
      this.momoAmount = dir === 'RETRAIT' ? 66000 : 100;
      this.momoAmountMode = 'send';
    } else if (card === 'PAYPAL') {
      this.paypalDir = dir;
    } else {
      this.virementDir = dir;
    }
    this.render();
    this.bindEvents();
    this.initGoogleButton();
    const targetId = card === 'MOMO' ? 'card-momo' : card === 'PAYPAL' ? 'card-paypal' : 'card-virement';
    window.setTimeout(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  }

  private renderOfficialChannels(): string {
    const glassCard =
      'rounded-3xl border border-amber-400/25 bg-[#081229]/85 backdrop-blur-xl shadow-2xl overflow-hidden';
    const momoActive = this.orderCardOpen.MOMO;
    const paypalActive = this.orderCardOpen.PAYPAL;
    const virementActive = this.orderCardOpen.VIREMENT;
    return `
      <div class="space-y-5">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span class="text-xs font-extrabold uppercase tracking-widest text-amber-400">Commencez ici</span>
            <h2 class="text-2xl sm:text-3xl font-extrabold text-white mt-1">Choisissez le service</h2>
          </div>
          <p class="text-xs font-bold text-amber-300">1. Le service · 2. Envoi ou retrait · 3. Vérifiez avant d’envoyer</p>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div class="${glassCard} p-6 flex flex-col justify-between space-y-5 hover:border-amber-400/60 transition-all ${momoActive ? 'border-amber-400/70' : ''}">
            <div class="space-y-3">
              <div class="flex items-center justify-between">
                <span class="text-3xl">📱</span>
                <span class="px-2.5 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[11px] font-extrabold">3 € / 100 €</span>
              </div>
              <h3 class="text-xl font-extrabold text-white">Mobile Money</h3>
              <p class="text-xs text-blue-100/75 leading-relaxed">
                Envoi : taux garanti <strong>1 € = ${getSendRate()} FCFA</strong>. Retrait : <strong>${getWithdrawalRate()} FCFA = 1 €</strong>. Réception dès 5 minutes sur Orange Money, MTN, Wave, Moov ou Airtel.
              </p>
              <div class="flex items-center gap-2 pt-1">
                <img src="${orangeImg}" alt="Orange Money" class="w-8 h-8 rounded-lg object-contain bg-white p-1" />
                <img src="${mtnImg}" alt="MTN Money" class="w-8 h-8 rounded-lg object-contain bg-white p-1" />
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" data-open-order="MOMO:ENVOI" aria-expanded="${momoActive && this.momoDir === 'ENVOI' ? 'true' : 'false'}" class="py-2.5 rounded-xl font-extrabold text-xs text-center cursor-pointer transition-colors ${
                momoActive && this.momoDir === 'ENVOI'
                  ? 'bg-amber-300 text-slate-950 ring-2 ring-amber-200'
                  : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
              }">
                📤 Envoi
              </button>
              <button type="button" data-open-order="MOMO:RETRAIT" aria-expanded="${momoActive && this.momoDir === 'RETRAIT' ? 'true' : 'false'}" class="py-2.5 rounded-xl border font-extrabold text-xs text-center cursor-pointer transition-colors ${
                momoActive && this.momoDir === 'RETRAIT'
                  ? 'border-amber-300 bg-amber-400/25 text-amber-100'
                  : 'border-amber-400/50 text-amber-200 hover:bg-amber-400/15'
              }">
                📥 Retrait
              </button>
            </div>
          </div>

          <div class="${glassCard} p-6 flex flex-col justify-between space-y-5 hover:border-amber-400/60 transition-all ${paypalActive ? 'border-blue-400/70' : ''}">
            <div class="space-y-3">
              <div class="flex items-center justify-between">
                <span class="text-3xl">💳</span>
                <span class="px-2.5 py-1 rounded-full bg-blue-400/15 border border-blue-400/40 text-blue-300 text-[11px] font-extrabold">6 € / 100 €</span>
              </div>
              <h3 class="text-xl font-extrabold text-white">PayPal</h3>
              <p class="text-xs text-blue-100/75 leading-relaxed">
                Envoi par email, téléphone, PayPal.me ou lien direct. Retrait PayPal vers IRIS, virement, espèces ou Mobile Money.
              </p>
              <div class="flex items-center gap-2 pt-1">
                <img src="${paypalImg}" alt="PayPal" class="h-8 rounded-lg object-contain bg-white px-2 py-1" />
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" data-open-order="PAYPAL:ENVOI" aria-expanded="${paypalActive && this.paypalDir === 'ENVOI' ? 'true' : 'false'}" class="py-2.5 rounded-xl font-extrabold text-xs text-center cursor-pointer transition-colors ${
                paypalActive && this.paypalDir === 'ENVOI'
                  ? 'bg-blue-50 text-slate-950 ring-2 ring-blue-200'
                  : 'bg-[#C4A46A] text-[#100E0B] hover:brightness-105'
              }">
                📤 Envoi
              </button>
              <button type="button" data-open-order="PAYPAL:RETRAIT" aria-expanded="${paypalActive && this.paypalDir === 'RETRAIT' ? 'true' : 'false'}" class="py-2.5 rounded-xl border font-extrabold text-xs text-center cursor-pointer transition-colors ${
                paypalActive && this.paypalDir === 'RETRAIT'
                  ? 'border-blue-300 bg-blue-400/25 text-blue-100'
                  : 'border-blue-400/50 text-blue-200 hover:bg-blue-400/15'
              }">
                📥 Retrait
              </button>
            </div>
          </div>

          <div class="${glassCard} p-6 flex flex-col justify-between space-y-5 hover:border-amber-400/60 transition-all ${virementActive ? 'border-emerald-400/70' : ''}">
            <div class="space-y-3">
              <div class="flex items-center justify-between">
                <span class="text-3xl">🏦</span>
                <span class="px-2.5 py-1 rounded-full bg-emerald-400/15 border border-emerald-400/40 text-emerald-300 text-[11px] font-extrabold">5 € / 100 €</span>
              </div>
              <h3 class="text-xl font-extrabold text-white">Virement Bancaire</h3>
              <p class="text-xs text-blue-100/75 leading-relaxed">
                Envoi SEPA / SWIFT vers IBAN &amp; BIC. Retrait d’un virement reçu vers IRIS, virement, espèces ou Mobile Money.
              </p>
              <div class="flex flex-wrap items-center gap-2 pt-1">
                <img src="${zenImg}" alt="ZEN" class="h-7 rounded-md object-contain bg-white px-1.5 py-0.5" />
                <img src="${irisImg}" alt="IRIS" class="h-7 rounded-md object-contain bg-white px-1.5 py-0.5" />
                <img src="${alphaImg}" alt="Alpha Bank" class="h-7 rounded-md object-contain bg-white px-1.5 py-0.5" />
                <img src="${piraeuImg}" alt="Piraeus" class="h-7 rounded-md object-contain bg-white px-1.5 py-0.5" />
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" data-open-order="VIREMENT:ENVOI" aria-expanded="${virementActive && this.virementDir === 'ENVOI' ? 'true' : 'false'}" class="py-2.5 rounded-xl font-extrabold text-xs text-center cursor-pointer transition-colors ${
                virementActive && this.virementDir === 'ENVOI'
                  ? 'bg-emerald-300 text-slate-950 ring-2 ring-emerald-200'
                  : 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
              }">
                📤 Envoi
              </button>
              <button type="button" data-open-order="VIREMENT:RETRAIT" aria-expanded="${virementActive && this.virementDir === 'RETRAIT' ? 'true' : 'false'}" class="py-2.5 rounded-xl border font-extrabold text-xs text-center cursor-pointer transition-colors ${
                virementActive && this.virementDir === 'RETRAIT'
                  ? 'border-emerald-300 bg-emerald-400/25 text-emerald-100'
                  : 'border-emerald-400/50 text-emerald-200 hover:bg-emerald-400/15'
              }">
                📥 Retrait
              </button>
            </div>
          </div>
        </div>

        ${this.mode === 'order' ? '<div id="africa-slot" class="w-full"></div>' : ''}
      </div>
    `;
  }

  private attachAfricaDestination(): void {
    if (this.mode !== 'order') return;
    const slot = this.root.querySelector<HTMLElement>('#africa-slot');
    if (!slot) return;
    if (!this.africaDestination) this.africaDestination = new AfricaDestination();
    this.africaDestination.mount(slot);
  }

  private render(): void {
    this.africaDestination?.detach();
    this.stopLoyaltyCamera();
    const inputCls =
      'w-full rounded-xl border border-amber-400/30 bg-[#081229]/90 px-3.5 py-2.5 text-sm text-white placeholder-blue-200/40 focus:border-amber-400 focus:outline-none';
    const labelCls = 'block text-xs font-bold uppercase tracking-wider text-blue-100/80 mb-1';
    const momoPrev = this.computeCardPreview(
      'MOMO',
      this.momoDir,
      this.momoAmount,
      this.momoDir === 'RETRAIT' ? 'FCFA' : 'EUR',
      'IRIS',
      this.momoAmountMode
    );
    const paypalPrev = this.computeCardPreview('PAYPAL', this.paypalDir, this.paypalAmount, this.paypalCurrency, this.paypalPayout);
    const virementPrev = this.computeCardPreview('VIREMENT', this.virementDir, this.virementAmount, this.virementCurrency, this.virementPayout);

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
            ${this.mode === 'order' ? '🛒 COMMANDE EN LIGNE' : '👤 ESPACE CLIENT'}
          </span>
          <h1 class="text-2xl sm:text-3xl font-extrabold text-white">
            ${
              this.mode === 'order'
                ? 'Passer &amp; suivre une commande'
                : this.profile
                  ? `Bienvenue, <span class="text-amber-400">${esc(this.profile.full_name)}</span>`
                  : 'Votre espace client'
            }
          </h1>
          <p class="text-sm text-blue-100/80 mt-1">
            ${
              this.mode === 'order'
                ? 'Commencez par choisir Mobile Money, PayPal ou virement. Vous pourrez relire chaque champ avant l’envoi. Le compte client reste dans <a href="client.html" class="text-amber-300 font-bold hover:underline">l’espace client</a>.'
                : 'Connectez-vous pour suivre vos commandes. Pour envoyer de l’argent, commencez par <a href="commande.html" class="text-amber-300 font-bold hover:underline">la page commande</a>.'
            }
          </p>
        </div>

        ${this.mode === 'account' ? this.renderClientTabs() : ''}
        ${this.mode === 'account' && this.clientTab !== 'espace' ? this.renderClientExtraTab() : ''}

        <div class="${this.mode === 'account' && this.clientTab !== 'espace' ? 'hidden' : ''} grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          <section class="${this.mode === 'order' ? '' : 'hidden'} order-3 lg:order-2 lg:col-span-12 space-y-4">
            <div id="track-order-panel" class="rounded-2xl border border-amber-400/30 bg-[#081229]/85 backdrop-blur-xl p-5 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
                          ${
                            this.trackedOrder.notes
                              ? `<div class="sm:col-span-4"><span class="text-xs text-blue-200/60 block">Paiement / notes</span><strong>${esc(this.trackedOrder.notes)}</strong></div>`
                              : ''
                          }
                        </div>
                      </div>
                    `;
                  })()
                : this.trackedBaumeOrder
                  ? `
                      <div class="rounded-2xl border border-emerald-400/40 bg-[#081229]/90 p-5 shadow-xl">
                        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 mb-3">
                          <div>
                            <div class="text-xs uppercase tracking-wider text-blue-200/70">Suivi commande baume</div>
                            <div class="text-lg font-mono font-extrabold text-amber-300">${esc(this.trackedBaumeOrder.order_number)}</div>
                          </div>
                          <span class="px-3 py-1 rounded-full border text-xs font-extrabold bg-emerald-500/20 text-emerald-300 border-emerald-500/50">
                            ${esc(BAUME_ORDER_STATUS_LABEL[this.trackedBaumeOrder.status])}
                          </span>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm text-blue-100">
                          <div><span class="text-xs text-blue-200/60 block">Produit</span><strong>${esc(this.trackedBaumeOrder.product_name)} × ${this.trackedBaumeOrder.quantity}</strong></div>
                          <div><span class="text-xs text-blue-200/60 block">Réception</span><strong>${this.trackedBaumeOrder.fulfillment === 'LIVRAISON' ? 'Livraison · 5 km autour de Platia Amerikis' : 'Retrait Platia Amerikis'}</strong></div>
                          <div><span class="text-xs text-blue-200/60 block">Adresse / retrait</span><strong>${esc(this.trackedBaumeOrder.delivery_address || this.trackedBaumeOrder.pickup_place || '—')}</strong></div>
                          <div><span class="text-xs text-blue-200/60 block">Paiement</span><strong>${esc(paymentMethodLabel(this.trackedBaumeOrder.payment_method))}</strong></div>
                          <div><span class="text-xs text-blue-200/60 block">Total</span><strong class="text-emerald-400">${Number(this.trackedBaumeOrder.total_eur).toFixed(2)} €</strong></div>
                        </div>
                        <div class="mt-4 rounded-xl border border-amber-400/30 bg-[#050d1f] p-3 space-y-2">
                          <div class="text-xs font-extrabold uppercase tracking-wider text-amber-300">Preuve de paiement</div>
                          <p class="text-xs text-blue-100/80">
                            ${
                              this.trackedBaumeOrder.payment_proof_path
                                ? 'Une preuve est déjà jointe. Vous pouvez la consulter ou la remplacer.'
                                : 'Si le paiement est déjà effectué, ajoutez la capture ou le PDF (PNG, JPG, WebP ou PDF, 5 Mo max).'
                            }
                          </p>
                          <div class="flex flex-wrap items-center gap-2">
                            ${
                              this.trackedBaumeOrder.payment_proof_path
                                ? `<button type="button" data-proof-open="${esc(this.trackedBaumeOrder.payment_proof_path)}" class="px-3 py-1.5 rounded-lg border border-amber-400/50 text-amber-300 font-bold text-xs cursor-pointer">
                                     Voir la preuve
                                   </button>`
                                : ''
                            }
                            <label class="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-extrabold text-xs cursor-pointer">
                              ${this.trackedBaumeOrder.payment_proof_path ? 'Remplacer la preuve' : 'Ajouter la preuve'}
                              <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" data-baume-proof-upload="${esc(this.trackedBaumeOrder.order_number)}" class="hidden" />
                            </label>
                          </div>
                        </div>
                      </div>
                    `
                : this.trackQuery
                  ? `<div class="rounded-xl border border-red-400/40 bg-red-950/50 p-4 text-sm text-red-200">
                       Aucune commande trouvée avec le numéro <strong>${esc(this.trackQuery)}</strong>.
                     </div>`
                  : ''
            }
          </section>

          <!-- Passer une commande (2e sur desktop gauche, 2e sur mobile) -->
          <section class="${this.mode === 'order' ? '' : 'hidden'} order-2 lg:order-1 lg:col-span-12 rounded-2xl border border-amber-400/30 bg-[#081229]/90 backdrop-blur-xl p-6 shadow-2xl space-y-5">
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

            <div class="space-y-6">
              ${this.renderOfficialChannels()}

              <!-- CADRE 1 : 📱 Mobile Money (Envoi / Retrait) -->
              <div id="card-momo" class="${this.orderCardOpen.MOMO ? '' : 'hidden'} rounded-2xl border border-amber-400/40 bg-[#050d1f]/90 p-5 space-y-4 shadow-xl scroll-mt-24">
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div>
                    <h3 class="text-base font-extrabold text-white">
                      ${this.momoDir === 'ENVOI' ? '📱 Envoi MoMo' : '📲 Retrait MoMo'}
                    </h3>
                    <p class="text-[11px] text-blue-100/70">
                      ${
                        this.momoDir === 'ENVOI'
                          ? `Mobile Money · 1 € = ${getSendRate()} FCFA · Commission 3 € / tranche de 100 €`
                          : `Retrait Mobile Money · ${getWithdrawalRate()} FCFA = 1 € · Commission 3 € / tranche de 100 €`
                      }
                    </p>
                  </div>
                  <div class="flex items-center gap-1.5 bg-[#081229] p-1 rounded-xl border border-amber-400/30">
                    <button type="button" data-card-dir="MOMO:ENVOI" class="px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                      this.momoDir === 'ENVOI' ? 'bg-amber-400 text-slate-950' : 'text-blue-100/80 hover:text-white'
                    }">📤 Envoi</button>
                    <button type="button" data-card-dir="MOMO:RETRAIT" class="px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                      this.momoDir === 'RETRAIT' ? 'bg-amber-400 text-slate-950' : 'text-blue-100/80 hover:text-white'
                    }">📥 Retrait</button>
                  </div>
                </div>

                <form id="${this.momoDir === 'ENVOI' ? 'form-envoi-momo' : 'form-retrait-momo'}" data-card-form="MOMO" class="space-y-4">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="${labelCls}">Nom expéditeur (optionnel)</label>
                      <input name="senderName" type="text" value="${esc(this.profile?.full_name ?? '')}" placeholder="Ex: Marc Dupont" class="${inputCls}" />
                    </div>
                    <div>
                      <label class="${labelCls}">WhatsApp expéditeur *</label>
                      <input name="senderPhone" type="tel" required value="${esc(this.profile?.phone ?? '')}" placeholder="+33612345678" class="${inputCls}" />
                    </div>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="${labelCls}">${this.momoDir === 'ENVOI' ? 'Pays bénéficiaire *' : 'Pays du dépôt *'}</label>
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
                      <label class="${labelCls}">${this.momoDir === 'ENVOI' ? 'Téléphone bénéficiaire *' : 'Compte réception (€ / WhatsApp) *'}</label>
                      <input name="benPhone" type="${this.momoDir === 'ENVOI' ? 'tel' : 'text'}" ${this.momoDir === 'ENVOI' ? 'data-phone="1"' : ''} required placeholder="${this.momoDir === 'ENVOI' ? '690000000' : 'IBAN / PayPal / +33...'}" class="${inputCls}" />
                      ${
                        this.momoDir === 'ENVOI'
                          ? '<p id="momo-phone-detect" class="hidden text-xs mt-1 font-semibold"></p>'
                          : ''
                      }
                    </div>
                  </div>

                  ${
                    this.momoDir === 'ENVOI'
                      ? `<div class="space-y-2">
                    <p class="${labelCls}">Le montant saisi correspond à</p>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button type="button" data-momo-amount-mode="send" class="px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer border ${
                        this.momoAmountMode === 'send'
                          ? 'bg-amber-400 text-slate-950 border-amber-400'
                          : 'border-amber-400/35 text-blue-100/85 hover:text-white'
                      }">Montant à envoyer</button>
                      <button type="button" data-momo-amount-mode="feesIncluded" class="px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer border ${
                        this.momoAmountMode === 'feesIncluded'
                          ? 'bg-amber-400 text-slate-950 border-amber-400'
                          : 'border-amber-400/35 text-blue-100/85 hover:text-white'
                      }">Montant total frais compris / frais déduits</button>
                    </div>
                    <p class="text-[11px] text-blue-100/70">
                      ${
                        this.momoAmountMode === 'send'
                          ? 'Exemple : 1 000 € à envoyer → commission 30 € → total à payer 1 030 €.'
                          : `Exemple : 1 030 € frais déduits → commission 30 € → 1 000 € envoyés (${(1000 * getSendRate()).toLocaleString('fr-FR')} FCFA).`
                      }
                    </p>
                  </div>`
                      : ''
                  }

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label class="${labelCls}">${
                        this.momoDir === 'ENVOI'
                          ? this.momoAmountMode === 'send'
                            ? 'Montant à envoyer (€) *'
                            : 'Montant total frais compris (€) *'
                          : 'Montant déposé (FCFA) *'
                      }</label>
                      <input id="momo-amount-input" name="amount" type="number" min="1" step="any" required value="${this.momoAmount}" class="${inputCls} font-bold text-base" />
                    </div>
                    <div class="rounded-xl border border-amber-400/35 bg-[#081229] p-3 text-xs space-y-1">
                      ${
                        this.momoDir === 'ENVOI'
                          ? `<div class="flex justify-between text-blue-100/80">
                        <span>Montant à envoyer</span>
                        <strong class="text-white" id="momo-preview-send">${(momoPrev.amountToSendEur ?? 0).toFixed(2)} €</strong>
                      </div>`
                          : ''
                      }
                      <div class="flex justify-between text-blue-100/80">
                        <span>Commission (3 € / tr.)</span>
                        <strong class="text-amber-300" id="momo-preview-comm">${momoPrev.commissionEur.toFixed(2)} €</strong>
                      </div>
                      ${
                        this.momoDir === 'ENVOI'
                          ? `<div class="flex justify-between text-blue-100/80">
                        <span>Total à payer</span>
                        <strong class="text-white" id="momo-preview-total">${(momoPrev.totalToPayEur ?? momoPrev.amountSent).toFixed(2)} €</strong>
                      </div>`
                          : ''
                      }
                      <div class="flex justify-between text-sm font-extrabold text-white">
                        <span>Net à recevoir</span>
                        <span class="text-emerald-400" id="momo-preview-net">${momoPrev.netReceive.toLocaleString('fr-FR')} ${momoPrev.currencyReceive}</span>
                      </div>
                    </div>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="${labelCls}">Email suivi (optionnel)</label>
                      <input name="senderEmail" type="email" value="${esc(this.profile?.email ?? '')}" placeholder="vous@exemple.com" class="${inputCls}" />
                    </div>
                    <div>
                      <label class="${labelCls}">Preuve de paiement (optionnel)</label>
                      <input name="proofFile" type="file" accept="image/*,application/pdf" class="w-full text-xs text-blue-100 file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-amber-400/20 file:text-amber-300 file:font-bold cursor-pointer" />
                    </div>
                  </div>

                  ${this.renderFormPaymentMethods('MOMO', inputCls, labelCls)}

                  <input name="notes" type="text" placeholder="Remarque / précision (optionnel)" class="${inputCls}" />
                  ${this.loyaltyOrderFields(inputCls, labelCls)}

                  <button type="submit" class="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 text-slate-950 font-extrabold text-sm shadow-lg hover:brightness-105 cursor-pointer">
                    ${this.momoDir === 'ENVOI' ? '📱 Valider Envoi MoMo' : '📲 Valider Retrait MoMo'}
                  </button>
                </form>
              </div>

              <!-- CADRE 2 : 💳 PayPal (Envoi / Retrait · EUR / CFA) -->
              <div id="card-paypal" class="${this.orderCardOpen.PAYPAL ? '' : 'hidden'} rounded-2xl border border-blue-400/40 bg-[#050d1f]/90 p-5 space-y-4 shadow-xl scroll-mt-24">
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div>
                    <h3 class="text-base font-extrabold text-white">
                      ${this.paypalDir === 'ENVOI' ? '💳 Envoi PayPal' : '💳 Retrait PayPal'}
                    </h3>
                    <p class="text-[11px] text-blue-100/70">PayPal (EUR / CFA) · Commission 6 € / tranche de 100 €</p>
                  </div>
                  <div class="flex items-center gap-1.5 bg-[#081229] p-1 rounded-xl border border-blue-400/30">
                    <button type="button" data-card-dir="PAYPAL:ENVOI" class="px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                      this.paypalDir === 'ENVOI' ? 'bg-blue-400 text-slate-950' : 'text-blue-100/80 hover:text-white'
                    }">📤 Envoi</button>
                    <button type="button" data-card-dir="PAYPAL:RETRAIT" class="px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                      this.paypalDir === 'RETRAIT' ? 'bg-blue-400 text-slate-950' : 'text-blue-100/80 hover:text-white'
                    }">📥 Retrait</button>
                  </div>
                </div>

                <form id="${this.paypalDir === 'ENVOI' ? 'form-envoi-paypal' : 'form-retrait-paypal'}" data-card-form="PAYPAL" class="space-y-4">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="${labelCls}">Nom expéditeur (optionnel)</label>
                      <input name="senderName" type="text" value="${esc(this.profile?.full_name ?? '')}" placeholder="Ex: Marc Dupont" class="${inputCls}" />
                    </div>
                    <div>
                      <label class="${labelCls}">WhatsApp expéditeur *</label>
                      <input name="senderPhone" type="tel" required value="${esc(this.profile?.phone ?? '')}" placeholder="+33612345678" class="${inputCls}" />
                    </div>
                  </div>

                  ${
                    this.paypalDir === 'RETRAIT'
                      ? `
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label class="${labelCls}">Titulaire PayPal qui envoie *</label>
                            <input name="benName" type="text" required placeholder="Votre nom PayPal" class="${inputCls}" />
                          </div>
                          <div>
                            <label class="${labelCls}">Compte PayPal expéditeur *</label>
                            <input name="ppValue" type="text" required placeholder="votre-email@paypal.com" class="${inputCls}" />
                          </div>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label class="${labelCls}">En retour, vous recevez *</label>
                            <select id="paypal-payout-select" name="payoutMode" class="${inputCls}">
                              <option value="IRIS" ${this.paypalPayout === 'IRIS' ? 'selected' : ''}>🇪🇺 Euros — IRIS</option>
                              <option value="VIREMENT" ${this.paypalPayout === 'VIREMENT' ? 'selected' : ''}>🏦 Euros — Virement Bancaire</option>
                              <option value="ESPECES" ${this.paypalPayout === 'ESPECES' ? 'selected' : ''}>💵 Euros — Espèces (Athènes)</option>
                              <option value="MOMO" ${this.paypalPayout === 'MOMO' ? 'selected' : ''}>📱 FCFA — Mobile Money</option>
                            </select>
                          </div>
                          <div>
                            <label class="${labelCls}">Coordonnées de réception *</label>
                            <input name="payoutTarget" type="text" required placeholder="${
                              this.paypalPayout === 'MOMO'
                                ? '+2376... (Orange / MTN / Wave)'
                                : this.paypalPayout === 'IRIS'
                                  ? 'N° téléphone / VAT IRIS'
                                  : this.paypalPayout === 'VIREMENT'
                                    ? 'IBAN + BIC de réception'
                                    : 'Nom pour retrait espèces'
                            }" class="${inputCls}" />
                          </div>
                        </div>
                      `
                      : `
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label class="${labelCls}">Nom bénéficiaire (optionnel)</label>
                            <input name="benName" type="text" placeholder="Ex: Claire Ndi" class="${inputCls}" />
                          </div>
                          <div>
                            <label class="${labelCls}">Devise (EUR / CFA)</label>
                            <select id="paypal-currency-select" name="currency" class="${inputCls}">
                              <option value="EUR" ${this.paypalCurrency === 'EUR' ? 'selected' : ''}>🇪🇺 EUR (€)</option>
                              <option value="FCFA" ${this.paypalCurrency === 'FCFA' ? 'selected' : ''}>🇨🇲 CFA (FCFA)</option>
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
                      `
                  }

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label class="${labelCls}">Montant (${this.paypalDir === 'RETRAIT' ? 'EUR' : this.paypalCurrency}) *</label>
                      <input id="paypal-amount-input" name="amount" type="number" min="1" step="any" required value="${this.paypalAmount}" class="${inputCls} font-bold text-base" />
                    </div>
                    <div class="rounded-xl border border-blue-400/35 bg-[#081229] p-3 text-xs space-y-1">
                      <div class="flex justify-between text-blue-100/80">
                        <span>Commission (6 € / tr.)</span>
                        <strong class="text-amber-300" id="paypal-preview-comm">${paypalPrev.commissionEur.toFixed(2)} €</strong>
                      </div>
                      <div class="flex justify-between text-sm font-extrabold text-white">
                        <span>${this.paypalDir === 'ENVOI' ? 'Net envoyé PayPal' : 'Net retiré'}</span>
                        <span class="text-emerald-400" id="paypal-preview-net">${paypalPrev.netReceive.toLocaleString('fr-FR')} ${paypalPrev.currencyReceive}</span>
                      </div>
                    </div>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="${labelCls}">Email suivi (optionnel)</label>
                      <input name="senderEmail" type="email" value="${esc(this.profile?.email ?? '')}" placeholder="vous@exemple.com" class="${inputCls}" />
                    </div>
                    <div>
                      <label class="${labelCls}">Preuve de paiement (optionnel)</label>
                      <input name="proofFile" type="file" accept="image/*,application/pdf" class="w-full text-xs text-blue-100 file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-blue-400/20 file:text-blue-300 file:font-bold cursor-pointer" />
                    </div>
                  </div>

                  ${this.renderFormPaymentMethods('PAYPAL', inputCls, labelCls)}

                  <input name="notes" type="text" placeholder="Remarque / précision (optionnel)" class="${inputCls}" />
                  ${this.loyaltyOrderFields(inputCls, labelCls)}

                  <button type="submit" class="w-full py-3 px-4 rounded-xl bg-[#C4A46A] text-[#100E0B] font-extrabold text-sm shadow-lg cursor-pointer">
                    ${this.paypalDir === 'ENVOI' ? '💳 Valider Envoi PayPal' : '💳 Valider Retrait PayPal'}
                  </button>
                </form>
              </div>

              <!-- CADRE 3 : 🏦 Virement Bancaire (Envoi / Retrait · EUR / CFA) -->
              <div id="card-virement" class="${this.orderCardOpen.VIREMENT ? '' : 'hidden'} rounded-2xl border border-emerald-400/40 bg-[#050d1f]/90 p-5 space-y-4 shadow-xl scroll-mt-24">
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div>
                    <h3 class="text-base font-extrabold text-white">
                      ${this.virementDir === 'ENVOI' ? '🏦 Envoi Virement' : '🏦 Retrait Virement'}
                    </h3>
                    <p class="text-[11px] text-blue-100/70">Virement Bancaire IBAN / BIC (EUR / CFA) · Commission 5 € / tranche de 100 €</p>
                  </div>
                  <div class="flex items-center gap-1.5 bg-[#081229] p-1 rounded-xl border border-emerald-400/30">
                    <button type="button" data-card-dir="VIREMENT:ENVOI" class="px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                      this.virementDir === 'ENVOI' ? 'bg-emerald-400 text-slate-950' : 'text-blue-100/80 hover:text-white'
                    }">📤 Envoi</button>
                    <button type="button" data-card-dir="VIREMENT:RETRAIT" class="px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                      this.virementDir === 'RETRAIT' ? 'bg-emerald-400 text-slate-950' : 'text-blue-100/80 hover:text-white'
                    }">📥 Retrait</button>
                  </div>
                </div>

                <form id="${this.virementDir === 'ENVOI' ? 'form-envoi-virement' : 'form-retrait-virement'}" data-card-form="VIREMENT" class="space-y-4">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="${labelCls}">Nom expéditeur (optionnel)</label>
                      <input name="senderName" type="text" value="${esc(this.profile?.full_name ?? '')}" placeholder="Ex: Marc Dupont" class="${inputCls}" />
                    </div>
                    <div>
                      <label class="${labelCls}">WhatsApp expéditeur *</label>
                      <input name="senderPhone" type="tel" required value="${esc(this.profile?.phone ?? '')}" placeholder="+33612345678" class="${inputCls}" />
                    </div>
                  </div>

                  ${
                    this.virementDir === 'RETRAIT'
                      ? `
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label class="${labelCls}">Titulaire du virement envoyé *</label>
                            <input name="benName" type="text" required placeholder="Nom / Société émettrice" class="${inputCls}" />
                          </div>
                          <div>
                            <label class="${labelCls}">Banque émettrice (optionnel)</label>
                            <input name="virBank" type="text" placeholder="Ex: Revolut, BNP, ZEN..." class="${inputCls}" />
                          </div>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label class="${labelCls}">En retour, vous recevez *</label>
                            <select id="virement-payout-select" name="payoutMode" class="${inputCls}">
                              <option value="IRIS" ${this.virementPayout === 'IRIS' ? 'selected' : ''}>🇪🇺 Euros — IRIS</option>
                              <option value="VIREMENT" ${this.virementPayout === 'VIREMENT' ? 'selected' : ''}>🏦 Euros — Virement Bancaire</option>
                              <option value="ESPECES" ${this.virementPayout === 'ESPECES' ? 'selected' : ''}>💵 Euros — Espèces (Athènes)</option>
                              <option value="MOMO" ${this.virementPayout === 'MOMO' ? 'selected' : ''}>📱 FCFA — Mobile Money</option>
                            </select>
                          </div>
                          <div>
                            <label class="${labelCls}">Coordonnées de réception *</label>
                            <input name="payoutTarget" type="text" required placeholder="${
                              this.virementPayout === 'MOMO'
                                ? '+2376... (Orange / MTN / Wave)'
                                : this.virementPayout === 'IRIS'
                                  ? 'N° téléphone / VAT IRIS'
                                  : this.virementPayout === 'VIREMENT'
                                    ? 'IBAN + BIC de réception'
                                    : 'Nom pour retrait espèces'
                            }" class="${inputCls}" />
                          </div>
                        </div>
                      `
                      : `
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label class="${labelCls}">Nom complet bénéficiaire *</label>
                            <input name="benName" type="text" required placeholder="Ex: Société / Nom complet" class="${inputCls}" />
                          </div>
                          <div>
                            <label class="${labelCls}">Devise (EUR / CFA)</label>
                            <select id="virement-currency-select" name="currency" class="${inputCls}">
                              <option value="EUR" ${this.virementCurrency === 'EUR' ? 'selected' : ''}>🇪🇺 EUR (€)</option>
                              <option value="FCFA" ${this.virementCurrency === 'FCFA' ? 'selected' : ''}>🇨🇲 CFA (FCFA)</option>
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
                      `
                  }

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label class="${labelCls}">Montant (${this.virementDir === 'RETRAIT' ? 'EUR' : this.virementCurrency}) *</label>
                      <input id="virement-amount-input" name="amount" type="number" min="1" step="any" required value="${this.virementAmount}" class="${inputCls} font-bold text-base" />
                    </div>
                    <div class="rounded-xl border border-emerald-400/35 bg-[#081229] p-3 text-xs space-y-1">
                      <div class="flex justify-between text-blue-100/80">
                        <span>Commission (5 € / tr.)</span>
                        <strong class="text-amber-300" id="virement-preview-comm">${virementPrev.commissionEur.toFixed(2)} €</strong>
                      </div>
                      <div class="flex justify-between text-sm font-extrabold text-white">
                        <span>${this.virementDir === 'ENVOI' ? 'Net viré' : 'Net retiré'}</span>
                        <span class="text-emerald-400" id="virement-preview-net">${virementPrev.netReceive.toLocaleString('fr-FR')} ${virementPrev.currencyReceive}</span>
                      </div>
                    </div>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="${labelCls}">Email suivi (optionnel)</label>
                      <input name="senderEmail" type="email" value="${esc(this.profile?.email ?? '')}" placeholder="vous@exemple.com" class="${inputCls}" />
                    </div>
                    <div>
                      <label class="${labelCls}">Preuve de paiement (optionnel)</label>
                      <input name="proofFile" type="file" accept="image/*,application/pdf" class="w-full text-xs text-blue-100 file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-emerald-400/20 file:text-emerald-300 file:font-bold cursor-pointer" />
                    </div>
                  </div>

                  ${this.renderFormPaymentMethods('VIREMENT', inputCls, labelCls)}

                  <input name="notes" type="text" placeholder="Remarque / précision (optionnel)" class="${inputCls}" />
                  ${this.loyaltyOrderFields(inputCls, labelCls)}

                  <button type="submit" class="w-full py-3 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-sm shadow-lg cursor-pointer">
                    ${this.virementDir === 'ENVOI' ? '🏦 Valider Envoi Virement' : '🏦 Valider Retrait Virement'}
                  </button>
                </form>
              </div>
            </div>
          </section>

          <!-- Colonne Droite : Compte Client (1er sur mobile, droite sur desktop) -->
          <section class="${this.mode === 'account' ? '' : 'hidden'} order-1 lg:order-3 lg:col-span-12 space-y-6">
            ${
              !this.profile
                ? `
                  <div class="rounded-2xl border border-amber-400/30 bg-[#081229]/90 backdrop-blur-xl p-6 shadow-2xl space-y-5">
                    <div>
                      <h2 class="text-lg font-extrabold text-white">👤 Mon Compte Client</h2>
                      <p class="text-xs text-blue-100/75 mt-1">
                        Connectez-vous avec Google ou créez un compte pour garder l'historique de vos commandes.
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
                            ${this.referralFieldHtml(inputCls)}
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
                                ? 'bg-[#C4A46A] text-[#100E0B] border-[#C4A46A]'
                                : 'bg-[#050d1f] text-blue-100 border-white/15'
                            }">Se connecter</button>
                            <button type="button" data-auth-mode="register" class="py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                              this.authMode === 'register'
                                ? 'bg-[#C4A46A] text-[#100E0B] border-[#C4A46A]'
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
                                  <input id="reg-email" type="email" required placeholder="Email obligatoire pour la carte fidélité *" class="${inputCls}" />
                                  ${this.referralFieldHtml(inputCls)}
                                  <input id="reg-pw" type="password" required minlength="4" placeholder="Mot de passe / Code PIN (4+ car.) *" class="${inputCls}" />
                                  <div id="reg-turnstile-slot" class="pt-1"></div>
                                  <button type="submit" class="w-full py-2.5 rounded-xl bg-[#C4A46A] hover:brightness-105 text-[#100E0B] font-extrabold text-sm cursor-pointer">
                                    Créer mon compte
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
                      <label class="w-full py-2.5 px-3 rounded-xl border border-amber-400/50 text-amber-300 hover:bg-amber-400/10 text-xs font-extrabold cursor-pointer text-center">
                        Transférer mes contacts
                        <input id="client-vcard-input" type="file" accept=".vcf,.vcard,text/vcard,text/x-vcard" class="hidden" />
                      </label>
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
    this.attachAfricaDestination();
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
            locale: 'fr',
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
                  this.clientTab = 'espace';
                  this.render();
                  this.bindEvents();
                  return;
                }
                if (authRes.profile) {
                  this.profile = authRes.profile;
                  this.ordWantsEmail = Boolean(authRes.profile.wants_email_updates);
                  await this.refreshLoyalty();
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
            text: 'signin_with',
            shape: 'pill',
            width: 300,
            locale: 'fr',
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
    this.root.querySelectorAll<HTMLButtonElement>('[data-client-tab]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const tab = btn.dataset.clientTab;
        if (tab === 'espace' || tab === 'fidelite' || tab === 'retrouver' || tab === 'creer') {
          this.clientTab = tab;
          if (tab === 'creer') this.authMode = 'register';
          if (tab === 'fidelite') await this.refreshLoyalty();
          this.render();
          this.bindEvents();
          this.initGoogleButton();
          enhancePhoneInputs(this.root);
        }
      });
    });

    this.root.querySelector('#loyalty-recover-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = this.root.querySelector<HTMLInputElement>('#recover-email')?.value.trim() ?? '';
      try {
        await recoverLoyaltyAccount(email);
        this.showToast('Informations envoyées par email.');
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Envoi impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-claim-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await claimLoyaltyOrders({
          cardNumber: this.root.querySelector<HTMLInputElement>('#claim-card')?.value.trim() || undefined,
          phone: this.root.querySelector<HTMLInputElement>('#claim-phone')?.value.trim() ?? '',
          email: this.root.querySelector<HTMLInputElement>('#claim-email')?.value.trim() ?? '',
          orderNumber: this.root.querySelector<HTMLInputElement>('#claim-order')?.value.trim() || undefined,
        });
        this.showToast(`${res.claimed} commande(s) rattachée(s). Solde : ${res.pointsBalance} points.`);
        await this.refreshLoyalty();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Réclamation impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-transfer-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!this.loyalty || !this.profile) return;
      try {
        await transferLoyaltyPoints({
          fromCard: this.loyalty.card.cardNumber,
          to: this.root.querySelector<HTMLInputElement>('#transfer-to')?.value.trim() ?? '',
          points: Number(this.root.querySelector<HTMLInputElement>('#transfer-points')?.value ?? 0),
          clientId: this.profile.id,
          phone: this.profile.phone,
          email: this.profile.email ?? undefined,
        });
        await this.refreshLoyalty();
        this.render();
        this.bindEvents();
        this.showToast('Points transférés.');
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Transfert impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-download-jpg')?.addEventListener('click', async () => {
      if (!this.loyalty) return;
      try {
        await downloadLoyaltyCard(this.loyalty.card, 'jpg');
        this.showToast('Carte JPG téléchargée.');
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Téléchargement impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-download-pdf')?.addEventListener('click', async () => {
      if (!this.loyalty) return;
      try {
        await downloadLoyaltyCard(this.loyalty.card, 'pdf');
        this.showToast('Carte PDF téléchargée.');
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Téléchargement impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-share-ref')?.addEventListener('click', async () => {
      if (!this.loyalty) return;
      try {
        const mode = await shareLoyaltyReferral(this.loyalty.card.cardNumber);
        this.showToast(mode === 'shared' ? 'Code de parrainage partagé.' : 'Lien de parrainage copié.');
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        this.showToast(err instanceof Error ? err.message : 'Partage impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-promo-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!this.profile) return;
      const referralCode = this.root.querySelector<HTMLInputElement>('#loyalty-promo-input')?.value.trim() ?? '';
      try {
        await applyLoyaltyReferral({
          referralCode,
          clientId: this.profile.id,
          phone: this.profile.phone,
          email: this.profile.email ?? undefined,
        });
        this.referralCode = '';
        clearStoredReferralCode();
        await this.refreshLoyalty();
        this.render();
        this.bindEvents();
        this.showToast('Code promo enregistré. Les points seront versés au prochain transfert éligible.');
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Code promo refusé', 'error');
      }
    });

    this.root.querySelector('#loyalty-camera-btn')?.addEventListener('click', async () => {
      const video = this.root.querySelector<HTMLVideoElement>('#loyalty-camera');
      if (!video) return;
      try {
        this.stopLoyaltyCamera();
        this.loyaltyCamera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        video.srcObject = this.loyaltyCamera;
        video.classList.remove('hidden');
        await video.play();
        const tick = async () => {
          if (!this.loyaltyCamera || video.readyState < 2) {
            if (this.loyaltyCamera) window.setTimeout(() => void tick(), 400);
            return;
          }
          const cardNumber = await decodeLoyaltyQrFromVideo(video);
          if (cardNumber) {
            this.scannedCard = await lookupLoyaltyCard(cardNumber);
            this.stopLoyaltyCamera();
            this.render();
            this.bindEvents();
            return;
          }
          if (this.loyaltyCamera) window.setTimeout(() => void tick(), 400);
        };
        void tick();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Caméra indisponible', 'error');
      }
    });

    this.root.querySelector('#loyalty-camera-stop')?.addEventListener('click', () => {
      this.stopLoyaltyCamera();
    });

    this.root.querySelector('#loyalty-scan-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = this.root.querySelector<HTMLInputElement>('#loyalty-scan-input')?.value ?? '';
      const cardNumber = parseLoyaltyQr(raw);
      if (!cardNumber) {
        this.showToast('QR ou numéro de carte illisible.', 'error');
        return;
      }
      try {
        this.scannedCard = await lookupLoyaltyCard(cardNumber);
        this.render();
        this.bindEvents();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Carte introuvable', 'error');
      }
    });

    this.root.querySelector<HTMLInputElement>('#loyalty-scan-file')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      try {
        const cardNumber = await decodeLoyaltyQrFromFile(file);
        if (!cardNumber) throw new Error('QR illisible. Collez le contenu du QR si le scan photo n’est pas disponible.');
        this.scannedCard = await lookupLoyaltyCard(cardNumber);
        this.render();
        this.bindEvents();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Scan impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-attach-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!this.scannedCard) return;
      try {
        await attachLoyaltyOrder({
          orderNumber: this.root.querySelector<HTMLInputElement>('#attach-order')?.value.trim() ?? '',
          cardNumber: this.scannedCard.cardNumber,
          clientId: this.profile?.id,
          phone: this.profile?.phone ?? this.scannedCard.phone,
          email: this.profile?.email ?? this.scannedCard.email,
        });
        this.showToast('Carte rattachée à la commande.');
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Rattachement impossible', 'error');
      }
    });

    // Suivi commande
    this.root.querySelector('#track-order-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = this.root.querySelector<HTMLInputElement>('#track-order-input')?.value.trim() ?? '';
      this.trackQuery = q;
      this.trackedOrder = q ? await fetchOrderByNumber(q) : null;
      this.trackedBaumeOrder = q && !this.trackedOrder ? await fetchBaumeOrderByNumber(q) : null;
      this.render();
      this.bindEvents();
      this.initGoogleButton();
    });

    // Toggles Envoi / Retrait indépendants par cadre
    this.root.querySelectorAll<HTMLButtonElement>('[data-card-dir]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.cardDir;
        if (!raw) return;
        const [card, dir] = raw.split(':') as ['MOMO' | 'PAYPAL' | 'VIREMENT', 'ENVOI' | 'RETRAIT'];
        if (card === 'MOMO') {
          this.momoDir = dir;
          this.momoAmount = dir === 'RETRAIT' ? 66000 : 100;
          this.momoAmountMode = 'send';
        } else if (card === 'PAYPAL') {
          this.paypalDir = dir;
        } else if (card === 'VIREMENT') {
          this.virementDir = dir;
        }
        this.render();
        this.bindEvents();
        this.initGoogleButton();
      });
    });

    this.root.querySelector<HTMLSelectElement>('#paypal-currency-select')?.addEventListener('change', (e) => {
      this.paypalCurrency = (e.target as HTMLSelectElement).value as 'EUR' | 'FCFA';
      this.paypalAmount = this.paypalCurrency === 'FCFA' ? 65000 : 100;
      this.render();
      this.bindEvents();
      this.initGoogleButton();
    });

    this.root.querySelector<HTMLSelectElement>('#virement-currency-select')?.addEventListener('change', (e) => {
      this.virementCurrency = (e.target as HTMLSelectElement).value as 'EUR' | 'FCFA';
      this.virementAmount = this.virementCurrency === 'FCFA' ? 65000 : 100;
      this.render();
      this.bindEvents();
      this.initGoogleButton();
    });

    this.root.querySelector<HTMLSelectElement>('#paypal-payout-select')?.addEventListener('change', (e) => {
      this.paypalPayout = (e.target as HTMLSelectElement).value as 'IRIS' | 'VIREMENT' | 'ESPECES' | 'MOMO';
      this.render();
      this.bindEvents();
      this.initGoogleButton();
    });

    this.root.querySelector<HTMLSelectElement>('#virement-payout-select')?.addEventListener('change', (e) => {
      this.virementPayout = (e.target as HTMLSelectElement).value as 'IRIS' | 'VIREMENT' | 'ESPECES' | 'MOMO';
      this.render();
      this.bindEvents();
      this.initGoogleButton();
    });

    const bindAmountLive = (
      inputSel: string,
      channel: 'MOMO' | 'PAYPAL' | 'VIREMENT',
      commSel: string,
      netSel: string
    ) => {
      this.root.querySelector<HTMLInputElement>(inputSel)?.addEventListener('input', (e) => {
        const val = Number.parseFloat((e.target as HTMLInputElement).value) || 0;
        let dir: 'ENVOI' | 'RETRAIT' = 'ENVOI';
        let curr: 'EUR' | 'FCFA' = 'EUR';
        let payout: 'IRIS' | 'VIREMENT' | 'ESPECES' | 'MOMO' = 'IRIS';
        if (channel === 'MOMO') {
          this.momoAmount = val;
          dir = this.momoDir;
          curr = dir === 'RETRAIT' ? 'FCFA' : 'EUR';
        } else if (channel === 'PAYPAL') {
          this.paypalAmount = val;
          dir = this.paypalDir;
          curr = dir === 'RETRAIT' ? 'EUR' : this.paypalCurrency;
          payout = this.paypalPayout;
        } else {
          this.virementAmount = val;
          dir = this.virementDir;
          curr = dir === 'RETRAIT' ? 'EUR' : this.virementCurrency;
          payout = this.virementPayout;
        }
        const p = this.computeCardPreview(
          channel,
          dir,
          val,
          curr,
          payout,
          channel === 'MOMO' ? this.momoAmountMode : 'send'
        );
        const commEl = this.root.querySelector(commSel);
        const netEl = this.root.querySelector(netSel);
        if (commEl) commEl.textContent = `${p.commissionEur.toFixed(2)} €`;
        if (netEl) netEl.textContent = `${p.netReceive.toLocaleString('fr-FR')} ${p.currencyReceive}`;
        if (channel === 'MOMO' && dir === 'ENVOI') {
          const sendEl = this.root.querySelector('#momo-preview-send');
          const totalEl = this.root.querySelector('#momo-preview-total');
          if (sendEl) sendEl.textContent = `${(p.amountToSendEur ?? 0).toFixed(2)} €`;
          if (totalEl) totalEl.textContent = `${(p.totalToPayEur ?? p.amountSent).toFixed(2)} €`;
        }
      });
    };

    bindAmountLive('#momo-amount-input', 'MOMO', '#momo-preview-comm', '#momo-preview-net');
    bindAmountLive('#paypal-amount-input', 'PAYPAL', '#paypal-preview-comm', '#paypal-preview-net');
    bindAmountLive('#virement-amount-input', 'VIREMENT', '#virement-preview-comm', '#virement-preview-net');

    const submitChannelOrder = async (
      form: HTMLFormElement,
      channel: 'MOMO' | 'PAYPAL' | 'VIREMENT'
    ) => {
      const fd = new FormData(form);
      const senderPhone = String(fd.get('senderPhone') ?? '').trim();
      const senderName = String(fd.get('senderName') ?? '').trim() || senderPhone;
      const senderEmail = String(fd.get('senderEmail') ?? '').trim();
      const amount = Number.parseFloat(String(fd.get('amount') ?? '0')) || 0;
      const notes = String(fd.get('notes') ?? '').trim();
      const proofFile = form.querySelector<HTMLInputElement>('input[name="proofFile"]')?.files?.[0] ?? null;
      const paymentRaw = String(fd.get('paymentMethod') ?? this.orderPayMethod[channel]).trim();

      if (!senderPhone || amount <= 0) {
        this.showToast('Veuillez renseigner votre WhatsApp et un montant valide.', 'error');
        return;
      }
      if (!isAcceptedPaymentMethod(paymentRaw)) {
        this.showToast('Choisissez un mode de paiement dans le formulaire.', 'error');
        return;
      }
      this.orderPayMethod[channel] = paymentRaw;
      const paymentNote = `Paiement : ${paymentMethodDetailsText(paymentRaw)}`;

      const dir =
        channel === 'MOMO'
          ? this.momoDir
          : channel === 'PAYPAL'
            ? this.paypalDir
            : this.virementDir;
      const curr: 'EUR' | 'FCFA' =
        channel === 'MOMO'
          ? dir === 'RETRAIT'
            ? 'FCFA'
            : 'EUR'
          : dir === 'RETRAIT'
            ? 'EUR'
            : channel === 'PAYPAL'
              ? this.paypalCurrency
              : this.virementCurrency;

      const payout = channel === 'PAYPAL' ? this.paypalPayout : this.virementPayout;
      const p = this.computeCardPreview(
        channel,
        dir,
        amount,
        curr,
        payout,
        channel === 'MOMO' ? this.momoAmountMode : 'send'
      );
      let serviceType: ClientOrderService = 'MM_ENVOI';
      let country = 'International';
      let operatorName = '';
      let beneficiaryName = '';
      let beneficiaryContact = '';
      let extraNotes = notes;

      if (channel === 'MOMO') {
        serviceType = dir === 'RETRAIT' ? 'MM_RETRAIT' : 'MM_ENVOI';
        country = String(fd.get('mmCountry') ?? 'Cameroun');
        operatorName = String(fd.get('mmOperator') ?? 'Orange Money');
        beneficiaryName = String(fd.get('benName') ?? '').trim();
        beneficiaryContact = String(fd.get('benPhone') ?? '').trim();
        if (dir === 'ENVOI') {
          const modeNote =
            this.momoAmountMode === 'feesIncluded'
              ? `Montant saisi frais déduits : ${amount} € · à envoyer ${(p.amountToSendEur ?? 0).toFixed(2)} € · total ${(p.totalToPayEur ?? p.amountSent).toFixed(2)} €`
              : `Montant à envoyer : ${amount} € · total à payer ${(p.totalToPayEur ?? p.amountSent).toFixed(2)} €`;
          extraNotes = [modeNote, extraNotes].filter(Boolean).join(' | ');
        }
      } else if (channel === 'PAYPAL') {
        serviceType = 'PAYPAL';
        if (dir === 'RETRAIT') {
          const ppFrom = String(fd.get('ppValue') ?? '').trim();
          const payoutTarget = String(fd.get('payoutTarget') ?? '').trim();
          operatorName = `[RETRAIT PAYPAL → ${this.paypalPayout}]`;
          beneficiaryName = String(fd.get('benName') ?? '').trim() || senderName;
          beneficiaryContact = payoutTarget;
          extraNotes = [`[RETRAIT PAYPAL] De: ${ppFrom}`, `Restitution ${this.paypalPayout}: ${payoutTarget}`, notes]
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
        if (dir === 'RETRAIT') {
          const bank = String(fd.get('virBank') ?? '').trim();
          const payoutTarget = String(fd.get('payoutTarget') ?? '').trim();
          operatorName = `[RETRAIT VIREMENT → ${this.virementPayout}]`;
          beneficiaryName = String(fd.get('benName') ?? '').trim() || senderName;
          beneficiaryContact = payoutTarget;
          extraNotes = [
            `[RETRAIT VIREMENT]`,
            bank ? `Banque émettrice: ${bank}` : '',
            `Restitution ${this.virementPayout}: ${payoutTarget}`,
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

      extraNotes = [paymentNote, extraNotes].filter(Boolean).join(' | ');

      try {
        const order = await createClientOrder({
          clientId: this.profile?.id ?? null,
          clientName: senderName,
          clientPhone: senderPhone,
          clientEmail: senderEmail || undefined,
          direction: dir === 'RETRAIT' ? 'CFA_TO_EUR' : 'EUR_TO_CFA',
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
        this.lastCreatedOrder = order;
        this.trackedOrder = order;
        this.trackQuery = order.order_number;
        await this.applyLoyaltyToOrder(form, order.id, order.order_number);
        if (this.profile) {
          this.orders = await fetchClientOrdersByClientId(this.profile.id);
        }
        this.render();
        this.bindEvents();
        this.initGoogleButton();
        this.showToast(`Commande ${order.order_number} créée avec succès !`);
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur création commande', 'error');
      }
    };

    this.root.querySelectorAll<HTMLFormElement>('[data-card-form]').forEach((form) => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const ch = form.dataset.cardForm as 'MOMO' | 'PAYPAL' | 'VIREMENT' | undefined;
        if (ch) void submitChannelOrder(form, ch);
      });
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
      this.captureReferralFromForm();
      if (!this.pendingGoogleToken || !phone) return;
      try {
        const res = await authenticateWithGoogleIdToken(this.pendingGoogleToken, phone);
        if (res.profile) {
          this.profile = res.profile;
          this.pendingGoogleToken = null;
          this.pendingGooglePreview = null;
          await this.refreshLoyalty();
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
        await this.refreshLoyalty();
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

    const turnstileSlot = this.root.querySelector<HTMLElement>('#reg-turnstile-slot');
    if (turnstileSlot) {
      void mountTurnstile(turnstileSlot)
        .then((widget) => {
          this.regTurnstile = widget;
        })
        .catch(() => {
          this.regTurnstile = null;
        });
    } else {
      this.regTurnstile = null;
    }

    // Inscription locale sans email de confirmation
    this.root.querySelector('#client-register-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fullName = this.root.querySelector<HTMLInputElement>('#reg-name')?.value ?? '';
      const phone = this.root.querySelector<HTMLInputElement>('#reg-phone')?.value ?? '';
      const email = this.root.querySelector<HTMLInputElement>('#reg-email')?.value ?? '';
      const wantsEmailUpdates =
        this.root.querySelector<HTMLInputElement>('#reg-wants-email')?.checked ?? false;
      const password = this.root.querySelector<HTMLInputElement>('#reg-pw')?.value ?? '';
      if (this.regTurnstile && !this.regTurnstile.isValid()) {
        this.showToast('Veuillez valider la case « Je ne suis pas un robot ».', 'error');
        return;
      }
      const humanPayload = this.regTurnstile?.getPayload() ?? {};
      this.captureReferralFromForm();
      try {
        this.profile = await registerLocalClientAccount({
          fullName,
          phone,
          email,
          wantsEmailUpdates,
          password,
          ...humanPayload,
        });
        await this.refreshLoyalty();
        this.ordWantsEmail = wantsEmailUpdates;
        this.orders = [];
        this.render();
        this.bindEvents();
        this.showToast(
          this.loyaltyError || `Compte #${this.profile.member_number ?? 50001} créé. Vous pouvez suivre vos commandes.`,
          this.loyaltyError ? 'error' : 'success'
        );
      } catch (err) {
        this.regTurnstile?.reset();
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

    this.root.querySelectorAll<HTMLInputElement>('[data-baume-proof-upload]').forEach((input) => {
      input.addEventListener('change', async () => {
        const orderNumber = input.dataset.baumeProofUpload;
        const file = input.files?.[0];
        if (!orderNumber || !file) return;
        try {
          this.showToast('Envoi de la preuve en cours...', 'info');
          const updated = await uploadBaumeOrderPaymentProof(orderNumber, file);
          if (this.trackedBaumeOrder?.order_number === updated.order_number) {
            this.trackedBaumeOrder = updated;
          }
          this.render();
          this.bindEvents();
          this.initGoogleButton();
          this.showToast(`Preuve ajoutée sur ${orderNumber} !`);
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Erreur upload preuve', 'error');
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
          order.notes ? `Notes : ${order.notes}` : '',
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

    this.root.querySelector<HTMLInputElement>('#client-vcard-input')?.addEventListener('change', (event) => {
      const input = event.currentTarget as HTMLInputElement;
      const file = input.files?.[0];
      if (!file || !this.profile) return;
      void (async () => {
        try {
          const sender = await upsertSender({
            fullName: this.profile?.full_name ?? '',
            phone: this.profile?.phone ?? '',
            email: this.profile?.email,
            source: 'client',
            clientId: this.profile?.id,
          });
          const count = await importVCards({
            text: await file.text(),
            target: 'beneficiaries',
            senderId: sender.id,
            clientId: this.profile?.id,
          });
          this.showToast(`${count} contact(s) transféré(s).`);
          input.value = '';
        } catch (err) {
          this.showToast(directorySetupMessage(err), 'error');
        }
      })();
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

    this.root.querySelectorAll<HTMLButtonElement>('[data-momo-amount-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.momoAmountMode;
        if (mode !== 'send' && mode !== 'feesIncluded') return;
        if (mode === this.momoAmountMode) return;
        const current = computeMomoSendPreview(this.momoAmount, this.momoAmountMode);
        this.momoAmountMode = mode;
        this.momoAmount = mode === 'feesIncluded' ? current.totalToPayEur : current.amountToSendEur;
        this.render();
        this.bindEvents();
        this.initGoogleButton();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-open-order]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.openOrder;
        if (!raw) return;
        const [card, dir] = raw.split(':') as ['MOMO' | 'PAYPAL' | 'VIREMENT', 'ENVOI' | 'RETRAIT'];
        if (card !== 'MOMO' && card !== 'PAYPAL' && card !== 'VIREMENT') return;
        if (dir !== 'ENVOI' && dir !== 'RETRAIT') return;
        this.openOrderChannel(card, dir);
      });
    });

    this.root.querySelectorAll<HTMLSelectElement>('[data-order-pay-select]').forEach((select) => {
      select.addEventListener('change', () => {
        const channel = select.dataset.orderPaySelect;
        if (channel !== 'MOMO' && channel !== 'PAYPAL' && channel !== 'VIREMENT') return;
        const value = select.value;
        if (!isAcceptedPaymentMethod(value)) return;
        this.orderPayMethod[channel] = value;
        const details = this.root.querySelector(`[data-order-pay-details="${channel}"]`);
        if (details) details.innerHTML = renderPaymentMethodDetailsHtml(value);
      });
    });

    enhancePhoneInputs(this.root);
    mountFormScanOnForms(this.root);
    if (this.momoDir === 'ENVOI') {
      const form = this.root.querySelector<HTMLFormElement>('#form-envoi-momo');
      if (form) {
        bindMobileMoneyAgreement(form, 'input[name="benPhone"]', 'select[name="mmCountry"]', 'select[name="mmOperator"]');
        const phone = form.querySelector<HTMLInputElement>('input[name="benPhone"]');
        const country = form.querySelector<HTMLSelectElement>('select[name="mmCountry"]');
        const operator = form.querySelector<HTMLSelectElement>('select[name="mmOperator"]');
        const hint = form.querySelector<HTMLElement>('#momo-phone-detect');
        const syncHint = () => {
          if (phone) applyNetworkToSelects(phone.value, country, operator, hint, 'mm');
        };
        phone?.addEventListener('input', syncHint);
        if (phone?.value) syncHint();
      }
    }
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

  private loyaltyOrderFields(inputCls: string, labelCls: string): string {
    const card = this.loyalty?.card.cardNumber ?? '';
    return `
      <div class="rounded-xl border border-amber-400/30 bg-[#050d1f] p-3 space-y-2">
        <div class="text-xs font-extrabold uppercase tracking-wider text-amber-300">Carte fidélité</div>
        <div>
          <label class="${labelCls}">Numéro de carte (optionnel)</label>
          <input name="loyaltyCard" type="text" value="${esc(card)}" placeholder="CHL-50001" class="${inputCls} loyalty-card-input" />
        </div>
        <div>
          <label class="${labelCls}">Frais offerts (€ entiers, 100 points = 1 €)</label>
          <input name="loyaltyRedeem" type="number" min="0" step="1" value="0" class="${inputCls} loyalty-redeem-input" />
        </div>
      </div>
    `;
  }

  private renderClientTabs(): string {
    const tabs: Array<{ id: 'espace' | 'fidelite' | 'retrouver' | 'creer'; label: string }> = this.profile
      ? [
          { id: 'espace', label: 'Espace client' },
          { id: 'fidelite', label: 'Fidélité' },
          { id: 'retrouver', label: 'Réclamer des points' },
        ]
      : [
          { id: 'espace', label: 'Espace client' },
          { id: 'creer', label: 'Créer un compte' },
          { id: 'fidelite', label: 'Fidélité' },
          { id: 'retrouver', label: 'Retrouver mon compte' },
        ];
    return `
      <div class="flex flex-wrap gap-2">
        ${tabs
          .map(
            (tab) => `
              <button type="button" data-client-tab="${tab.id}" class="px-3.5 py-2 rounded-xl text-xs font-extrabold border cursor-pointer ${
                this.clientTab === tab.id
                  ? 'bg-amber-400 text-slate-950 border-amber-400'
                  : 'bg-[#081229] text-blue-100 border-amber-400/30'
              }">${tab.label}</button>
            `
          )
          .join('')}
      </div>
    `;
  }

  private renderClientExtraTab(): string {
    if (this.clientTab === 'creer') {
      return `
        <div class="rounded-2xl border border-amber-400/30 bg-[#081229]/90 p-6 space-y-4">
          <h2 class="text-lg font-extrabold text-white">Créer un compte</h2>
          <p class="text-xs text-blue-100/75">Le téléphone est demandé aussi avec Google. L’email sert à retrouver la carte de fidélité.</p>
          ${
            this.pendingGoogleToken && this.pendingGooglePreview
              ? `<form id="google-phone-form" class="rounded-xl border border-amber-400/50 bg-[#050d1f] p-4 space-y-3">
                  <div class="text-sm font-bold text-amber-300">Bienvenue ${esc(this.pendingGooglePreview.name)} !</div>
                  <p class="text-xs text-blue-100/80">Dernière étape : indiquez votre numéro de téléphone WhatsApp pour finaliser votre compte.</p>
                  <input id="google-phone-input" type="tel" required placeholder="+33612345678" class="w-full rounded-xl border border-amber-400/30 bg-[#081229]/90 px-3.5 py-2.5 text-sm text-white" />
                  ${this.referralFieldHtml('w-full rounded-xl border border-amber-400/30 bg-[#081229]/90 px-3.5 py-2.5 text-sm text-white')}
                  <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-sm cursor-pointer">Terminer mon inscription</button>
                </form>`
              : `<div id="google-signin-btn" class="flex justify-center min-h-[42px]"></div>
          <div id="google-error-box" class="hidden rounded-xl border border-red-400/50 bg-red-950/60 p-2.5 text-xs text-red-200"></div>`
          }
          <form id="client-register-form" class="space-y-3 ${this.pendingGoogleToken ? 'hidden' : ''}">
            <input id="reg-name" type="text" required placeholder="Nom complet *" class="w-full rounded-xl border border-amber-400/30 bg-[#081229]/90 px-3.5 py-2.5 text-sm text-white" />
            <input id="reg-phone" type="tel" required placeholder="Téléphone WhatsApp *" class="w-full rounded-xl border border-amber-400/30 bg-[#081229]/90 px-3.5 py-2.5 text-sm text-white" />
            <input id="reg-email" type="email" required placeholder="Email *" class="w-full rounded-xl border border-amber-400/30 bg-[#081229]/90 px-3.5 py-2.5 text-sm text-white" />
            ${this.referralFieldHtml('w-full rounded-xl border border-amber-400/30 bg-[#081229]/90 px-3.5 py-2.5 text-sm text-white')}
            <input id="reg-pw" type="password" required minlength="4" placeholder="Mot de passe / PIN *" class="w-full rounded-xl border border-amber-400/30 bg-[#081229]/90 px-3.5 py-2.5 text-sm text-white" />
            <input id="reg-wants-email" type="checkbox" class="hidden" checked />
            <button type="submit" class="w-full py-2.5 rounded-xl bg-[#C4A46A] text-[#100E0B] font-extrabold text-sm cursor-pointer">Créer mon compte</button>
          </form>
        </div>
      `;
    }

    if (this.clientTab === 'retrouver') {
      return `
        <div class="rounded-2xl border border-amber-400/30 bg-[#081229]/90 p-6 space-y-4">
          <h2 class="text-lg font-extrabold text-white">${this.profile ? 'Réclamer des points' : 'Retrouver mon compte'}</h2>
          <form id="loyalty-recover-form" class="space-y-3">
            <input id="recover-email" type="email" required placeholder="Email du compte ou de la carte" class="w-full rounded-xl border border-amber-400/30 bg-[#050d1f] px-3.5 py-2.5 text-sm text-white" />
            <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-sm cursor-pointer">Renvoyer mes informations par email</button>
          </form>
          <form id="loyalty-claim-form" class="space-y-3 border-t border-white/10 pt-4">
            <p class="text-xs text-blue-100/75">Commandes payées de moins de 30 jours. Autant de rattachements que nécessaire.</p>
            <input id="claim-card" type="text" placeholder="Numéro de carte CHL-..." class="w-full rounded-xl border border-amber-400/30 bg-[#050d1f] px-3.5 py-2.5 text-sm text-white" />
            <input id="claim-phone" type="tel" required placeholder="Téléphone" class="w-full rounded-xl border border-amber-400/30 bg-[#050d1f] px-3.5 py-2.5 text-sm text-white" />
            <input id="claim-email" type="email" required placeholder="Email" class="w-full rounded-xl border border-amber-400/30 bg-[#050d1f] px-3.5 py-2.5 text-sm text-white" />
            <input id="claim-order" type="text" placeholder="N° de commande (optionnel)" class="w-full rounded-xl border border-amber-400/30 bg-[#050d1f] px-3.5 py-2.5 text-sm text-white" />
            <button type="submit" class="w-full py-2.5 rounded-xl bg-emerald-400 text-slate-950 font-extrabold text-sm cursor-pointer">Retrouver les transactions et attribuer les points</button>
          </form>
        </div>
      `;
    }

    const card = this.loyalty?.card;
    return `
      <div class="rounded-2xl border border-amber-400/30 bg-[#081229]/90 p-6 space-y-4">
        <h2 class="text-lg font-extrabold text-white">Fidélité</h2>
        <p class="text-xs text-blue-100/75">1 point par euro envoyé, commission exclue. 100 points = 1 € de frais offerts. Parrainage : 25 points dès 50 € payés.</p>
        ${
          card
            ? `
              <div class="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-4 items-start">
                ${this.loyaltyQr ? `<img src="${this.loyaltyQr}" alt="QR carte ${esc(card.cardNumber)}" class="w-[220px] h-[220px] rounded-xl bg-[#FAF6EE] p-2" />` : ''}
                <div class="space-y-1 text-sm text-blue-50">
                  <div class="text-xl font-mono font-extrabold text-amber-300">${esc(card.cardNumber)}</div>
                  <div>${esc(card.firstName)} ${esc(card.lastName)}</div>
                  <div>${esc(card.phone)} · ${esc(card.email)}</div>
                  <div>Inscription : ${new Date(card.registeredAt).toLocaleDateString('fr-FR')}</div>
                  ${
                    this.loyalty?.cardBlocked || this.loyalty?.cardActive === false
                      ? `<div class="text-xs text-red-300">${this.loyalty?.cardBlocked ? 'Cette carte est bloquée.' : 'Cette carte est désactivée.'} Les points, transferts et rattachements sont suspendus jusqu’à intervention de l’admin.</div>`
                      : ''
                  }
                  <div class="text-2xl font-extrabold text-white pt-2">${this.loyalty?.pointsBalance ?? 0} points</div>
                  <div class="text-emerald-300">${(this.loyalty?.euroValue ?? 0).toFixed(2)} € de frais offerts</div>
                  <div class="text-xs text-blue-200/70 break-all">Lien de parrainage : ${esc(referralShareLink(card.cardNumber))}</div>
                  ${
                    this.loyalty?.referredBy
                      ? `<div class="text-xs text-emerald-300">Code promo enregistré : ${esc(this.loyalty.referredBy)}. Les 25 points du parrain seront versés au prochain transfert payé d’au moins 50 €.</div>`
                      : ''
                  }
                  <div class="flex flex-wrap gap-2 pt-3">
                    <button type="button" id="loyalty-download-jpg" class="px-3 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer">Télécharger JPG</button>
                    <button type="button" id="loyalty-download-pdf" class="px-3 py-2 rounded-xl bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">Télécharger PDF</button>
                    <button type="button" id="loyalty-share-ref" class="px-3 py-2 rounded-xl border border-amber-400/50 text-amber-300 text-xs font-extrabold cursor-pointer">Partager le code</button>
                  </div>
                </div>
              </div>
              ${
                this.loyalty?.canApplyReferral && !this.loyalty.cardBlocked && this.loyalty.cardActive !== false
                  ? `<form id="loyalty-promo-form" class="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
                      <input id="loyalty-promo-input" type="text" required placeholder="Avez-vous un code promo de carte de fidélité ?" value="${esc(this.referralCode)}" class="rounded-xl border border-amber-400/30 bg-[#050d1f] px-3 py-2 text-sm text-white" />
                      <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-400 text-slate-950 font-extrabold text-xs cursor-pointer">Enregistrer le code</button>
                    </form>
                    <p class="text-xs text-blue-100/70">Le code n’est accepté qu’une fois. Les points du parrain sont versés au prochain transfert payé d’au moins 50 €.</p>`
                  : ''
              }
              ${
                this.loyalty?.cardBlocked || this.loyalty?.cardActive === false
                  ? ''
                  : `<form id="loyalty-transfer-form" class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input id="transfer-to" type="text" required placeholder="Carte, téléphone ou email" class="rounded-xl border border-amber-400/30 bg-[#050d1f] px-3 py-2 text-sm text-white" />
                <input id="transfer-points" type="number" min="100" step="100" required placeholder="Points (palier de 100)" class="rounded-xl border border-amber-400/30 bg-[#050d1f] px-3 py-2 text-sm text-white" />
                <button type="submit" class="rounded-xl bg-amber-400 text-slate-950 font-extrabold text-sm cursor-pointer">Transférer</button>
              </form>
              <div class="text-xs text-blue-100/70">3 transferts de points maximum par mois.</div>`
              }
              <div class="space-y-1">
                ${(this.loyalty?.ledger ?? [])
                  .map(
                    (row) =>
                      `<div class="flex justify-between text-xs text-blue-100 border-b border-white/5 py-1"><span>${esc(row.note || row.kind)}</span><strong>${row.points > 0 ? '+' : ''}${row.points}</strong></div>`
                  )
                  .join('')}
              </div>
            `
            : `<p class="text-sm text-blue-100">Connectez-vous ou créez un compte pour afficher votre carte, votre QR et votre solde.</p>`
        }
        ${this.loyaltyError ? `<div class="text-xs text-red-300">${esc(this.loyaltyError)}</div>` : ''}
        <form id="loyalty-scan-form" class="space-y-2 border-t border-white/10 pt-4">
          <label class="text-xs font-bold text-amber-300">Lire une carte depuis le panneau</label>
          <input id="loyalty-scan-input" type="text" placeholder="CHL-50001 ou contenu du QR" class="w-full rounded-xl border border-amber-400/30 bg-[#050d1f] px-3.5 py-2.5 text-sm text-white" />
          <input id="loyalty-scan-file" type="file" accept="image/*" class="w-full text-xs text-blue-100" />
          <div class="flex flex-wrap gap-2">
            <button type="submit" class="px-4 py-2 rounded-xl bg-[#C4A46A] text-[#100E0B] font-extrabold text-xs cursor-pointer">Lire la carte</button>
            <button type="button" id="loyalty-camera-btn" class="px-4 py-2 rounded-xl border border-amber-400/40 text-amber-300 font-extrabold text-xs cursor-pointer">Ouvrir la caméra</button>
            <button type="button" id="loyalty-camera-stop" class="px-4 py-2 rounded-xl border border-red-400/40 text-red-300 font-extrabold text-xs cursor-pointer">Arrêter</button>
          </div>
          <video id="loyalty-camera" class="hidden w-full max-w-sm rounded-xl border border-amber-400/30 bg-black" playsinline muted></video>
        </form>
        ${
          this.scannedCard
            ? `<div class="rounded-xl border border-emerald-400/30 p-3 text-sm text-blue-50">
                <div class="font-mono font-extrabold text-amber-300">${esc(this.scannedCard.cardNumber)}</div>
                <div>${esc(this.scannedCard.firstName)} ${esc(this.scannedCard.lastName)}</div>
                <div>${esc(this.scannedCard.phone)} · ${esc(this.scannedCard.email)}</div>
                <div>Inscription : ${new Date(this.scannedCard.registeredAt).toLocaleDateString('fr-FR')}</div>
                <form id="loyalty-attach-form" class="mt-2 flex gap-2">
                  <input id="attach-order" type="text" required placeholder="N° commande" class="flex-1 rounded-xl border border-amber-400/30 bg-[#050d1f] px-3 py-2 text-sm text-white" />
                  <button type="submit" class="px-3 py-2 rounded-xl bg-emerald-400 text-slate-950 font-extrabold text-xs cursor-pointer">Rattacher</button>
                </form>
              </div>`
            : ''
        }
      </div>
    `;
  }

  private async refreshLoyalty(): Promise<void> {
    if (!this.profile?.email) {
      this.loyalty = null;
      this.loyaltyQr = '';
      return;
    }
    this.loyaltyError = '';
    try {
      await this.syncLoyaltyCard();
      const referralWarning = this.loyaltyError;
      this.loyalty = await fetchLoyaltyBalance({ clientId: this.profile.id, phone: this.profile.phone, email: this.profile.email });
      this.loyaltyQr = await loyaltyQrDataUrl(this.loyalty.card);
      this.loyaltyError = referralWarning;
    } catch (err) {
      this.loyalty = null;
      this.loyaltyQr = '';
      this.loyaltyError = err instanceof Error ? err.message : 'Carte fidélité indisponible.';
    }
  }

  private async syncLoyaltyCard(): Promise<void> {
    if (!this.profile?.email || !this.profile.phone) return;
    const payload = {
      clientId: this.profile.id,
      fullName: this.profile.full_name,
      phone: this.profile.phone,
      email: this.profile.email,
    };
    try {
      await ensureLoyaltyCard({
        ...payload,
        referralCode: this.referralCode || undefined,
      });
      if (this.referralCode) {
        this.referralCode = '';
        clearStoredReferralCode();
      }
    } catch (err) {
      this.loyaltyError = err instanceof Error ? err.message : 'Code promo refusé.';
      await ensureLoyaltyCard(payload);
    }
  }

  private referralFieldHtml(inputCls: string): string {
    return `
      <label class="block text-xs font-bold text-amber-200">Avez-vous un code promo de carte de fidélité ?</label>
      <input type="text" class="loyalty-referral-input ${inputCls}" value="${esc(this.referralCode)}" placeholder="CHL-50001 (optionnel)" />
    `;
  }

  private captureReferralFromForm(): void {
    const fields = Array.from(this.root.querySelectorAll<HTMLInputElement>('.loyalty-referral-input'));
    const filled = fields.map((el) => el.value.trim()).find(Boolean) ?? '';
    if (filled) {
      this.referralCode = filled.toUpperCase();
      rememberReferralCode(this.referralCode);
    }
  }

  private stopLoyaltyCamera(): void {
    this.loyaltyCamera?.getTracks().forEach((track) => track.stop());
    this.loyaltyCamera = null;
    const video = this.root.querySelector<HTMLVideoElement>('#loyalty-camera');
    if (video) {
      video.srcObject = null;
      video.classList.add('hidden');
    }
  }

  private async applyLoyaltyToOrder(form: HTMLFormElement, orderId: string, orderNumber: string): Promise<void> {
    const cardNumber = form.querySelector<HTMLInputElement>('[name="loyaltyCard"]')?.value.trim() ?? '';
    const euros = Math.floor(Number(form.querySelector<HTMLInputElement>('[name="loyaltyRedeem"]')?.value ?? 0));
    if (!cardNumber) return;
    try {
      await attachLoyaltyOrder({
        orderNumber,
        cardNumber,
        clientId: this.profile?.id,
        phone: this.profile?.phone,
        email: this.profile?.email ?? undefined,
      });
      if (euros > 0) {
        await redeemLoyaltyEuros({
          orderId,
          euros,
          cardNumber,
          clientId: this.profile?.id,
          phone: this.profile?.phone,
          email: this.profile?.email ?? undefined,
        });
      }
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : 'Carte fidélité non rattachée', 'error');
    }
  }
}
