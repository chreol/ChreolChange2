import {
  createClientOrder,
  getStoredClientProfile,
  type ClientOrder,
} from '@/services/clientOrders';
import logoB2bImg from '@/../assets/logo-chreol-b2b.png';
import { enhancePhoneInputs } from '@/components/PhoneField';

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class B2BPortal {
  private root: HTMLElement;
  private collectCurrency: 'FCFA' | 'EUR' | 'USD' = 'FCFA';
  private collectAmount = 700000;
  private sellRateFcfa = 700; // Logique dashboard B2B : 700 FCFA = 1 EUR (ajustable)
  private lastOrder: ClientOrder | null = null;
  private toastTimer: number | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  public mount(): void {
    this.render();
    this.bindEvents();
  }

  private showToast(msg: string, variant: 'success' | 'error' | 'info' = 'success'): void {
    const el = this.root.querySelector<HTMLElement>('#b2b-toast');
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

  private computeB2BPreview(): {
    grossEur: number;
    tranches: number;
    commissionEur: number;
    netWireEur: number;
  } {
    const amt = Math.max(0, Number.isFinite(this.collectAmount) ? this.collectAmount : 0);
    const rate = Math.max(1, Number.isFinite(this.sellRateFcfa) ? this.sellRateFcfa : 700);

    const grossEur =
      this.collectCurrency === 'FCFA'
        ? amt / rate
        : this.collectCurrency === 'USD'
          ? amt * 0.92
          : amt;

    // Règle dashboard Virement / B2B : 5 € par tranche de 100 €
    const tranches = grossEur > 0 ? Math.ceil(grossEur / 100) : 0;
    const commissionEur = tranches * 5;
    const netWireEur = Math.max(0, Number((grossEur - commissionEur).toFixed(2)));

    return { grossEur, tranches, commissionEur, netWireEur };
  }

  private render(): void {
    const profile = getStoredClientProfile();
    const p = this.computeB2BPreview();
    const inputCls =
      'w-full rounded-xl border border-amber-400/30 bg-[#081229]/90 px-3.5 py-2.5 text-sm text-white placeholder-blue-200/40 focus:border-amber-400 focus:outline-none';
    const labelCls = 'block text-xs font-bold uppercase tracking-wider text-blue-100/80 mb-1';

    this.root.innerHTML = `
      <div class="max-w-7xl mx-auto space-y-8">
        <!-- En-tête B2B Corporate -->
        <div class="rounded-2xl border border-amber-400/35 bg-[#081229]/90 backdrop-blur-xl p-6 shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div class="flex items-center gap-4">
            <img src="${logoB2bImg}" alt="CHREOL EMPIRE B2B" class="w-16 h-16 rounded-2xl object-contain bg-[#FAF6EE] p-1.5 border-2 border-[#C59A4A] shrink-0" />
            <div>
              <span class="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-extrabold mb-1.5">
                🏢 CHREOL EMPIRE B2B · RÈGLEMENTS CORPORATE
              </span>
              <h1 class="text-2xl sm:text-3xl font-extrabold text-white">Virements B2B &amp; Paiements Fournisseurs</h1>
              <p class="text-xs sm:text-sm text-blue-100/80 mt-1">
                Encaissement en FCFA / EUR / USD · Taux de vente EUR ajustable (base 700 FCFA) · Virement IBAN/SWIFT traçable.
              </p>
            </div>
          </div>
          <a href="commande.html" class="px-4 py-2.5 rounded-xl border border-amber-400/50 text-amber-300 hover:bg-amber-400/10 text-xs font-extrabold text-center whitespace-nowrap">
            🔍 Suivre mes commandes
          </a>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          <!-- Formulaire B2B -->
          <section class="lg:col-span-7 rounded-2xl border border-amber-400/30 bg-[#081229]/90 backdrop-blur-xl p-6 shadow-2xl space-y-5">
            <div class="border-b border-white/10 pb-3">
              <h2 class="text-lg font-extrabold text-white">📋 Demande de virement B2B</h2>
              <p class="text-xs text-blue-100/75">Respecte la tarification officielle B2B du dashboard CHREOL EMPIRE.</p>
            </div>

            ${
              this.lastOrder
                ? `
                  <div class="rounded-xl border border-emerald-400/50 bg-emerald-950/50 p-4 space-y-2">
                    <div class="text-sm font-extrabold text-emerald-300">
                      ✅ Ordre B2B enregistré : ${esc(this.lastOrder.order_number)}
                    </div>
                    <p class="text-xs text-emerald-100/85">
                      Notre desk B2B a été notifié par Email &amp; Telegram. Suivez votre virement sur l'espace client.
                    </p>
                  </div>
                `
                : ''
            }

            <form id="b2b-portal-form" class="space-y-4">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="${labelCls}">Société / Donneur d'ordre *</label>
                  <input id="b2b-sender-name" type="text" required value="${esc(profile?.full_name ?? '')}" placeholder="Ex: ETS MBALLA SARL" class="${inputCls}" />
                </div>
                <div>
                  <label class="${labelCls}">Téléphone WhatsApp *</label>
                  <input id="b2b-sender-phone" type="tel" required value="${esc(profile?.phone ?? '')}" placeholder="+2376..." class="${inputCls}" />
                </div>
              </div>

              <div>
                <label class="${labelCls}">Email professionnel (pour confirmation &amp; suivi)</label>
                <input id="b2b-sender-email" type="email" value="${esc(profile?.email ?? '')}" placeholder="finance@entreprise.com" class="${inputCls}" />
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label class="${labelCls}">Devise encaissée</label>
                  <select id="b2b-currency" class="${inputCls}">
                    <option value="FCFA" ${this.collectCurrency === 'FCFA' ? 'selected' : ''}>🇨🇲 FCFA</option>
                    <option value="EUR" ${this.collectCurrency === 'EUR' ? 'selected' : ''}>🇪🇺 EUR (€)</option>
                    <option value="USD" ${this.collectCurrency === 'USD' ? 'selected' : ''}>🇺🇸 USD ($)</option>
                  </select>
                </div>
                <div>
                  <label class="${labelCls}">Montant encaissé (${this.collectCurrency}) *</label>
                  <input id="b2b-amount" type="number" min="1" step="any" required value="${this.collectAmount}" class="${inputCls} font-bold" />
                </div>
                <div>
                  <label class="${labelCls}">Taux vente EUR (FCFA)</label>
                  <input id="b2b-rate" type="number" min="500" step="1" value="${this.sellRateFcfa}" class="${inputCls}" ${this.collectCurrency === 'FCFA' ? '' : 'disabled'} />
                </div>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="${labelCls}">Bénéficiaire / Fournisseur *</label>
                  <input id="b2b-ben-name" type="text" required placeholder="Ex: BECON INTERNATIONAL GMBH" class="${inputCls}" />
                </div>
                <div>
                  <label class="${labelCls}">IBAN / Compte bancaire *</label>
                  <input id="b2b-iban" type="text" required placeholder="DE46 6039 ..." class="${inputCls}" />
                </div>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="${labelCls}">BIC / SWIFT *</label>
                  <input id="b2b-bic" type="text" required placeholder="GENODES1VBH" class="${inputCls}" />
                </div>
                <div>
                  <label class="${labelCls}">Motif / Référence facture *</label>
                  <input id="b2b-motif" type="text" required placeholder="Facture #INV-2026-01" class="${inputCls}" />
                </div>
              </div>

              <div>
                <label class="${labelCls}">Preuve de paiement / Bordereau (optionnel, 7j max)</label>
                <input id="b2b-proof" type="file" accept="image/*,application/pdf" class="w-full text-xs text-blue-100 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-amber-400/20 file:text-amber-300 file:font-bold cursor-pointer" />
              </div>

              <button type="submit" class="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 text-slate-950 font-extrabold text-sm shadow-lg hover:brightness-105 transition-all cursor-pointer">
                🏢 Valider ma commande B2B
              </button>
            </form>
          </section>

          <!-- Colonne Droite : Calcul B2B & Mentions officielles CHREOL EMPIRE -->
          <section class="lg:col-span-5 space-y-5">
            <div class="rounded-2xl border border-amber-400/35 bg-[#081229]/90 p-6 space-y-4">
              <div class="text-xs font-extrabold uppercase tracking-wider text-amber-300">Détail du calcul B2B</div>
              <div class="space-y-2 text-sm">
                <div class="flex justify-between text-blue-100/80">
                  <span>Montant encaissé</span>
                  <strong id="b2b-prev-collect" class="text-white">${this.collectAmount.toLocaleString('fr-FR')} ${this.collectCurrency}</strong>
                </div>
                <div class="flex justify-between text-blue-100/80">
                  <span>Équivalent brut EUR</span>
                  <strong id="b2b-prev-gross" class="text-white">${p.grossEur.toFixed(2)} €</strong>
                </div>
                <div class="flex justify-between text-blue-100/80">
                  <span>Commission B2B (5 € / tranche)</span>
                  <strong id="b2b-prev-comm" class="text-amber-300">${p.commissionEur.toFixed(2)} €</strong>
                </div>
                <div class="border-t border-white/15 pt-2 flex justify-between text-base font-extrabold">
                  <span class="text-white">Net viré au fournisseur</span>
                  <span id="b2b-prev-net" class="text-emerald-400">${p.netWireEur.toLocaleString('fr-FR')} €</span>
                </div>
              </div>
              <button type="button" id="b2b-wa-btn" class="w-full py-2.5 px-4 rounded-xl bg-[#25D366] text-slate-950 font-extrabold text-xs cursor-pointer">
                💬 Finaliser directement sur WhatsApp B2B
              </button>
            </div>

            <div class="rounded-2xl border border-[#C59A4A]/40 bg-[#FAF6EE] text-[#171310] p-5 space-y-2 shadow-xl">
              <div class="text-xs font-extrabold uppercase tracking-wider text-[#92400E]">Mentions Officielles</div>
              <div class="text-sm font-extrabold">CHREOL EMPIRE TRANSFERT — chreolempire.com</div>
              <p class="text-xs text-[#6B5E4F] leading-relaxed">
                CHREOL EMPIRE SARL · RCCM CM-NSI-02-2026-B12-0898 · NIU M092618984598Y · Sis à : Ekie Dernier poteau Yaoundé - Cameroun
              </p>
            </div>
          </section>
        </div>
      </div>
      <div id="b2b-toast" class="hidden"></div>
    `;
  }

  private updatePreviewDom(): void {
    const p = this.computeB2BPreview();
    const set = (id: string, text: string) => {
      const el = this.root.querySelector(id);
      if (el) el.textContent = text;
    };
    set('#b2b-prev-collect', `${this.collectAmount.toLocaleString('fr-FR')} ${this.collectCurrency}`);
    set('#b2b-prev-gross', `${p.grossEur.toFixed(2)} €`);
    set('#b2b-prev-comm', `${p.commissionEur.toFixed(2)} €`);
    set('#b2b-prev-net', `${p.netWireEur.toLocaleString('fr-FR')} €`);
  }

  private bindEvents(): void {
    this.root.querySelector<HTMLSelectElement>('#b2b-currency')?.addEventListener('change', (e) => {
      this.collectCurrency = (e.target as HTMLSelectElement).value as 'FCFA' | 'EUR' | 'USD';
      this.collectAmount = this.collectCurrency === 'FCFA' ? 700000 : 1000;
      this.render();
      this.bindEvents();
    });

    this.root.querySelector<HTMLInputElement>('#b2b-amount')?.addEventListener('input', (e) => {
      this.collectAmount = Number.parseFloat((e.target as HTMLInputElement).value) || 0;
      this.updatePreviewDom();
    });

    this.root.querySelector<HTMLInputElement>('#b2b-rate')?.addEventListener('input', (e) => {
      this.sellRateFcfa = Number.parseFloat((e.target as HTMLInputElement).value) || 700;
      this.updatePreviewDom();
    });

    this.root.querySelector('#b2b-portal-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const senderName = this.root.querySelector<HTMLInputElement>('#b2b-sender-name')?.value.trim() ?? '';
      const senderPhone = this.root.querySelector<HTMLInputElement>('#b2b-sender-phone')?.value.trim() ?? '';
      const senderEmail = this.root.querySelector<HTMLInputElement>('#b2b-sender-email')?.value.trim() ?? '';
      const benName = this.root.querySelector<HTMLInputElement>('#b2b-ben-name')?.value.trim() ?? '';
      const iban = this.root.querySelector<HTMLInputElement>('#b2b-iban')?.value.trim() ?? '';
      const bic = this.root.querySelector<HTMLInputElement>('#b2b-bic')?.value.trim() ?? '';
      const motif = this.root.querySelector<HTMLInputElement>('#b2b-motif')?.value.trim() ?? '';
      const proofFile = this.root.querySelector<HTMLInputElement>('#b2b-proof')?.files?.[0] ?? null;

      const p = this.computeB2BPreview();
      if (!senderName || !senderPhone || p.netWireEur <= 0) {
        this.showToast('Vérifiez les coordonnées et le montant B2B.', 'error');
        return;
      }

      try {
        const profile = getStoredClientProfile();
        const order = await createClientOrder({
          clientId: profile?.id ?? null,
          clientName: senderName,
          clientPhone: senderPhone,
          clientEmail: senderEmail || undefined,
          direction: 'CFA_TO_EUR',
          serviceType: 'VIREMENT',
          country: 'International B2B',
          operatorName: `B2B CORPORATE (BIC: ${bic})`,
          beneficiaryName: benName,
          beneficiaryContact: iban,
          amountSent: this.collectAmount,
          currencySent: this.collectCurrency,
          commissionEur: p.commissionEur,
          netReceive: p.netWireEur,
          currencyReceive: 'EUR',
          notes: `[B2B] Taux=${this.sellRateFcfa} | Motif: ${motif}`,
          proofFile,
        });
        this.lastOrder = order;
        this.render();
        this.bindEvents();
        this.showToast(`Commande B2B ${order.order_number} enregistrée !`);
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur commande B2B', 'error');
      }
    });

    this.root.querySelector('#b2b-wa-btn')?.addEventListener('click', async () => {
      const p = this.computeB2BPreview();
      const senderName = this.root.querySelector<HTMLInputElement>('#b2b-sender-name')?.value.trim() ?? '';
      const senderPhone = this.root.querySelector<HTMLInputElement>('#b2b-sender-phone')?.value.trim() ?? '';
      const senderEmail = this.root.querySelector<HTMLInputElement>('#b2b-sender-email')?.value.trim() ?? '';
      const ben = this.root.querySelector<HTMLInputElement>('#b2b-ben-name')?.value.trim() || 'Fournisseur';
      const iban = this.root.querySelector<HTMLInputElement>('#b2b-iban')?.value.trim() || '—';
      const bic = this.root.querySelector<HTMLInputElement>('#b2b-bic')?.value.trim() ?? '';
      const motif = this.root.querySelector<HTMLInputElement>('#b2b-motif')?.value.trim() ?? '';

      let orderNumber = this.lastOrder?.order_number ?? '';
      if (!orderNumber && senderName && senderPhone && p.netWireEur > 0) {
        try {
          const profile = getStoredClientProfile();
          const order = await createClientOrder({
            clientId: profile?.id ?? null,
            clientName: senderName,
            clientPhone: senderPhone,
            clientEmail: senderEmail || undefined,
            direction: 'CFA_TO_EUR',
            serviceType: 'VIREMENT',
            country: 'International B2B',
            operatorName: `B2B CORPORATE (BIC: ${bic})`,
            beneficiaryName: ben,
            beneficiaryContact: iban,
            amountSent: this.collectAmount,
            currencySent: this.collectCurrency,
            commissionEur: p.commissionEur,
            netReceive: p.netWireEur,
            currencyReceive: 'EUR',
            notes: `[B2B] Taux=${this.sellRateFcfa} | Motif: ${motif}`,
          });
          this.lastOrder = order;
          orderNumber = order.order_number;
          this.showToast(`Commande B2B ${order.order_number} enregistrée !`);
        } catch {
          // Ne bloque pas l'ouverture WhatsApp si la base est indisponible
        }
      }

      const msg = [
        `Bonjour Desk B2B CHREOL EMPIRE,`,
        orderNumber ? `N° Commande : ${orderNumber}` : '',
        `Montant encaissé : ${this.collectAmount.toLocaleString('fr-FR')} ${this.collectCurrency}`,
        `Taux appliqué : ${this.sellRateFcfa} FCFA/€`,
        `Net à virer : ${p.netWireEur} EUR`,
        `Bénéficiaire : ${ben} (IBAN: ${iban})`,
      ]
        .filter(Boolean)
        .join('\n');
      window.open(`https://wa.me/306973598677?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
    });

    enhancePhoneInputs(this.root);
  }
}
