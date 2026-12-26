import { Layout } from '@/components/Layout';
import { enhancePhoneInputs } from '@/components/PhoneField';
import {
  ACCEPTED_PAYMENT_METHODS,
  isAcceptedPaymentMethod,
  paymentMethodInfo,
  paymentMethodLabel,
  type AcceptedPaymentMethod,
} from '@/components/PaymentMethods';
import logoImg from '@/../assets/Logo_Chreol_Empire_revue-removebg-preview.png';
import {
  BAUME_DELIVERY_FEE_EUR,
  BAUME_DELIVERY_RADIUS_KM,
  BAUME_DELIVERY_ZONE_TEXT,
  BAUME_PICKUP_MAPS_URL,
  BAUME_PICKUP_PLACE,
  BAUME_PRODUCTS,
  BAUME_UNIT_PRICE_EUR,
  baumeDeliveryAddressIssue,
  baumeDeliveryFeeEur,
  baumeOrderTotalEur,
  baumeProductName,
  baumeSaleTotalEur,
  isBaumeProductId,
  normalizeBaumeQuantity,
  type BaumeFulfillment,
  type BaumeProductId,
} from '@/services/baumeSale';
import {
  BAUME_ORDER_STATUS_LABEL,
  createBaumeOrder,
  fetchBaumeOrderByNumber,
  generateBaumeOrderNumber,
  getOrderProofSignedUrl,
  uploadBaumeOrderPaymentProof,
  type BaumeOrder,
} from '@/services/baumeOrders';
import { validateProofFile } from '@/services/clientOrders';
import { WhatsAppService } from '@/services/whatsapp';

const BAUME_PHOTOS: Record<BaumeProductId, string> = {
  francois: logoImg,
  leon: logoImg,
};

function esc(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class BaumePage {
  private container: HTMLElement;
  private quantity = 1;
  private productId: BaumeProductId | null = null;
  private fulfillment: BaumeFulfillment = 'RETRAIT';
  private paymentMethod: AcceptedPaymentMethod = 'ESPECES';
  private orderNumber = generateBaumeOrderNumber();
  private lastOrder: BaumeOrder | null = null;
  private trackedOrder: BaumeOrder | null = null;
  private trackQuery = '';
  private submitting = false;
  private pendingProof: File | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    const params = new URLSearchParams(window.location.search);
    this.trackQuery = params.get('order')?.trim() ?? '';
    this.render();
    Layout.bindMobileMenu();
    Layout.bindGlobalSearch();
    Layout.bindLegal();
    this.bindForm();
    void this.loadTrackedOrder();
  }

  private selectedName(): string {
    return this.productId ? baumeProductName(this.productId) : 'Choisissez un baume';
  }

  private currentTotal(): number {
    return baumeOrderTotalEur(this.quantity, this.fulfillment);
  }

  private render(): void {
    const productsTotal = baumeSaleTotalEur(this.quantity);
    const deliveryFee = baumeDeliveryFeeEur(this.fulfillment);
    const total = this.currentTotal();
    this.container.innerHTML = `
      ${Layout.getMarquee()}
      ${Layout.getHeader('baume')}

      <main class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-14">
        <section id="baume-shop" class="rounded-3xl border border-amber-400/35 bg-gradient-to-br from-[#081229] via-[#0d1c3d] to-[#171310] p-6 sm:p-10 shadow-2xl space-y-6">
          <div>
            <span class="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-extrabold tracking-widest uppercase">
              Produits CHREOL EMPIRE
            </span>
            <h1 class="text-3xl sm:text-5xl font-extrabold text-white tracking-tight mt-4">Baumes</h1>
            <p class="text-blue-100/85 text-sm sm:text-base mt-3 max-w-2xl leading-relaxed">
              Choisissez entre <strong class="text-amber-300">Baume François</strong> et <strong class="text-amber-300">Baume Leon</strong>.
              Chaque baume coûte <strong class="text-amber-300">${BAUME_UNIT_PRICE_EUR} €</strong> l’unité, sans commission.
              Retrait sur place à Platia Amerikis, ou livraison pour <strong class="text-amber-300">${BAUME_DELIVERY_FEE_EUR} €</strong>
              <strong class="text-amber-300">uniquement dans un rayon de ${BAUME_DELIVERY_RADIUS_KM} km</strong> autour de Platia Amerikis.
            </p>
            <div class="mt-6 flex flex-wrap gap-3">
              <span class="px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs font-bold">5 € · sans commission</span>
              <span class="px-3 py-1.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-bold">Livraison 2 € · ${BAUME_DELIVERY_RADIUS_KM} km</span>
              <span class="px-3 py-1.5 rounded-full bg-sky-500/15 border border-sky-400/40 text-sky-200 text-xs font-bold">Retrait Platia Amerikis</span>
            </div>
          </div>

          <form id="baume-track-form" class="rounded-2xl border border-amber-400/25 bg-[#050d1f] p-4 sm:p-5 flex flex-col sm:flex-row gap-3 sm:items-end">
            <div class="flex-1">
              <label for="baume-track-input" class="block text-xs font-bold uppercase tracking-wider text-amber-300 mb-1">Suivre une commande</label>
              <input id="baume-track-input" type="text" value="${esc(this.trackQuery)}" placeholder="CMD-BAU-20261225-1234" class="w-full rounded-xl border border-amber-400/30 bg-[#081229] px-3 py-2.5 text-sm text-white" />
            </div>
            <button type="submit" class="px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-sm cursor-pointer">Suivre</button>
          </form>
          <div id="baume-track-result">${this.renderTrackResult()}</div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4" id="baume-choice">
            ${BAUME_PRODUCTS.map(
              (product) => `
              <button type="button" data-baume-product="${product.id}"
                      class="baume-choice-card text-left rounded-3xl border border-amber-400/25 bg-[#050d1f] p-4 sm:p-5 cursor-pointer hover:border-amber-400/60 transition-all">
                <div class="baume-photo-slot relative h-36 sm:h-44 rounded-2xl overflow-hidden border border-amber-400/20 bg-[#081229] flex items-center justify-center"
                     data-baume-photo="${product.id}">
                  <img src="${BAUME_PHOTOS[product.id]}" alt="${product.name}" class="w-20 h-20 sm:w-24 sm:h-24 object-contain" />
                </div>
                <h2 class="text-xl font-extrabold text-white mt-4">${product.name}</h2>
                <p class="text-sm text-blue-100/75 mt-1">${BAUME_UNIT_PRICE_EUR} € · sans commission</p>
              </button>
            `
            ).join('')}
          </div>

          <div id="baume-order-panel" class="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
            <div class="rounded-3xl border border-amber-400/25 bg-[#050d1f] p-6 sm:p-8 space-y-4">
              <h2 class="text-xl font-extrabold text-white">Commander</h2>
              <p id="baume-selected" class="text-sm text-amber-300 font-bold">Choisissez un baume</p>
              <label class="block text-xs font-bold uppercase tracking-wider text-amber-300">N° de commande</label>
              <input id="baume-order-number" type="text" readonly value="${esc(this.orderNumber)}" class="w-full rounded-xl border border-amber-400/30 bg-[#081229] px-3 py-2.5 text-sm font-mono text-amber-200" />
              <label class="block text-xs font-bold uppercase tracking-wider text-amber-300">Nom</label>
              <input id="baume-name" type="text" class="w-full rounded-xl border border-amber-400/30 bg-[#081229] px-3 py-2.5 text-sm text-white" placeholder="Votre nom" />
              <label class="block text-xs font-bold uppercase tracking-wider text-amber-300">WhatsApp</label>
              <input id="baume-phone" type="tel" class="w-full rounded-xl border border-amber-400/30 bg-[#081229] px-3 py-2.5 text-sm text-white" placeholder="+306973598677" />
              <label class="block text-xs font-bold uppercase tracking-wider text-amber-300">Quantité</label>
              <input id="baume-qty" type="number" min="1" max="99" value="${this.quantity}" class="w-full rounded-xl border border-amber-400/30 bg-[#081229] px-3 py-2.5 text-sm text-white" />

              <div class="space-y-2">
                <label for="baume-fulfillment" class="block text-xs font-bold uppercase tracking-wider text-amber-300">Réception</label>
                <select id="baume-fulfillment" class="w-full rounded-xl border border-amber-400/30 bg-[#081229] px-3 py-2.5 text-sm text-white">
                  <option value="RETRAIT" ${this.fulfillment === 'RETRAIT' ? 'selected' : ''}>Retrait sur place</option>
                  <option value="LIVRAISON" ${this.fulfillment === 'LIVRAISON' ? 'selected' : ''}>Livraison · ${BAUME_DELIVERY_FEE_EUR} €</option>
                </select>
              </div>

              <div id="baume-pickup-place" class="${this.fulfillment === 'RETRAIT' ? 'space-y-2' : 'hidden space-y-2'}">
                <p class="text-sm text-blue-100">${esc(BAUME_PICKUP_PLACE)}</p>
                <div class="flex flex-wrap gap-2">
                  <a href="${BAUME_PICKUP_MAPS_URL}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center rounded-lg border border-amber-400/40 px-2 py-1 text-[11px] font-extrabold text-amber-300">
                    Ouvrir dans Google Maps
                  </a>
                  <button type="button" data-copy="${esc(BAUME_PICKUP_PLACE)}" class="inline-flex items-center rounded-lg border border-amber-400/40 px-2 py-1 text-[11px] font-extrabold text-amber-300 cursor-pointer">Copier l’adresse</button>
                </div>
              </div>

              <div id="baume-delivery-fields" class="${this.fulfillment === 'LIVRAISON' ? 'space-y-3' : 'hidden space-y-3'}">
                <p class="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-100 leading-relaxed">
                  ${esc(BAUME_DELIVERY_ZONE_TEXT)} Toute adresse hors de ce périmètre sera refusée.
                </p>
                <label class="block text-xs font-bold uppercase tracking-wider text-amber-300">Adresse de livraison</label>
                <textarea id="baume-address" rows="3" class="w-full rounded-xl border border-amber-400/30 bg-[#081229] px-3 py-2.5 text-sm text-white" placeholder="Rue, numéro, code postal, Athènes"></textarea>
                <label class="flex items-start gap-2 rounded-xl border border-amber-400/25 bg-[#081229] px-3 py-2.5 cursor-pointer">
                  <input id="baume-zone-confirm" type="checkbox" class="mt-1" />
                  <span class="text-sm text-blue-100">Je confirme que l’adresse de livraison se trouve dans un rayon de ${BAUME_DELIVERY_RADIUS_KM} km autour de Platia Amerikis.</span>
                </label>
                <label class="block text-xs font-bold uppercase tracking-wider text-amber-300">Email de suivi</label>
                <input id="baume-email" type="email" class="w-full rounded-xl border border-amber-400/30 bg-[#081229] px-3 py-2.5 text-sm text-white" placeholder="vous@email.com" />
              </div>

              <div id="baume-pickup-email" class="${this.fulfillment === 'RETRAIT' ? '' : 'hidden'}">
                <label class="block text-xs font-bold uppercase tracking-wider text-amber-300">Email de suivi (optionnel)</label>
                <input id="baume-email-pickup" type="email" class="w-full rounded-xl border border-amber-400/30 bg-[#081229] px-3 py-2.5 text-sm text-white mt-1" placeholder="vous@email.com" />
              </div>

              <div class="space-y-2">
                <label for="baume-payment" class="block text-xs font-bold uppercase tracking-wider text-amber-300">Mode de paiement</label>
                <select id="baume-payment" class="w-full rounded-xl border border-amber-400/30 bg-[#081229] px-3 py-2.5 text-sm text-white">
                  ${ACCEPTED_PAYMENT_METHODS.map(
                    (method) =>
                      `<option value="${method.id}" ${this.paymentMethod === method.id ? 'selected' : ''}>${esc(method.label)} — ${esc(method.summary)}</option>`
                  ).join('')}
                </select>
              </div>
              <div id="baume-payment-details" class="rounded-xl border border-amber-400/25 bg-[#081229] p-3 space-y-1.5 text-xs text-blue-100">
                ${this.renderPaymentDetails()}
              </div>

              <div id="baume-proof-form" class="rounded-xl border border-amber-400/30 bg-[#081229] p-3 space-y-2">
                <div class="text-xs font-extrabold uppercase tracking-wider text-amber-300">Preuve de paiement</div>
                <p class="text-xs text-blue-100/80">Ajoutez la capture ou le PDF du paiement (PNG, JPG, WebP ou PDF, 5 Mo max). Vous pourrez aussi l’envoyer après l’enregistrement.</p>
                <input id="baume-proof-file" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" class="w-full text-xs text-blue-100 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-amber-400/20 file:text-amber-300 file:font-bold cursor-pointer" />
                <p id="baume-proof-file-name" class="text-xs text-amber-200 hidden"></p>
              </div>

              <p id="baume-error" class="text-xs text-red-400 hidden"></p>
              <div id="baume-success" class="${this.lastOrder ? '' : 'hidden'} rounded-xl border border-emerald-400/40 bg-emerald-950/40 p-3 text-sm text-emerald-100">
                ${this.lastOrder ? this.renderSuccess(this.lastOrder) : ''}
              </div>
              <button type="button" id="baume-order" class="w-full py-3 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 text-slate-950 font-extrabold text-sm cursor-pointer">
                Enregistrer la commande
              </button>
            </div>

            <div class="rounded-3xl border border-amber-400/25 bg-[#050d1f] p-6 sm:p-8 space-y-4">
              <h2 class="text-xl font-extrabold text-white">Récapitulatif</h2>
              <dl class="space-y-3 text-sm text-blue-100">
                <div class="flex justify-between gap-3"><dt>N° commande</dt><dd id="baume-number-label" class="font-mono font-bold text-amber-300">${esc(this.orderNumber)}</dd></div>
                <div class="flex justify-between gap-3"><dt>Produit</dt><dd id="baume-product-label" class="font-bold text-white">Choisissez un baume</dd></div>
                <div class="flex justify-between gap-3"><dt>Prix unitaire</dt><dd class="font-bold text-amber-300">${BAUME_UNIT_PRICE_EUR.toFixed(2)} €</dd></div>
                <div class="flex justify-between gap-3"><dt>Commission</dt><dd class="font-bold text-emerald-300">0,00 €</dd></div>
                <div class="flex justify-between gap-3 border-t border-white/10 pt-3"><dt>Quantité</dt><dd id="baume-qty-label" class="font-bold text-white">${this.quantity}</dd></div>
                <div class="flex justify-between gap-3"><dt>Sous-total baumes</dt><dd id="baume-subtotal" class="font-bold text-white">${productsTotal.toFixed(2)} €</dd></div>
                <div class="flex justify-between gap-3"><dt>Réception</dt><dd id="baume-fulfillment-label" class="font-bold text-white">${this.fulfillment === 'LIVRAISON' ? `Livraison · ${BAUME_DELIVERY_RADIUS_KM} km` : 'Retrait sur place'}</dd></div>
                <div id="baume-zone-row" class="justify-between gap-3 ${this.fulfillment === 'LIVRAISON' ? 'flex' : 'hidden'}">
                  <dt>Zone de livraison</dt>
                  <dd class="font-bold text-amber-300 text-right">${BAUME_DELIVERY_RADIUS_KM} km autour de Platia Amerikis</dd>
                </div>
                <div class="flex justify-between gap-3"><dt>Frais de livraison</dt><dd id="baume-delivery-fee" class="font-bold text-amber-300">${deliveryFee.toFixed(2)} €</dd></div>
                <div class="flex justify-between gap-3"><dt>Paiement</dt><dd id="baume-payment-label" class="font-bold text-white">${esc(paymentMethodLabel(this.paymentMethod))}</dd></div>
                <div class="flex justify-between gap-3"><dt>Total à payer</dt><dd id="baume-total" class="text-lg font-extrabold text-white">${total.toFixed(2)} €</dd></div>
              </dl>
              <p class="text-xs text-blue-100/70 leading-relaxed">
                La commande est enregistrée avec son numéro, puis notifiée par email et Telegram.
                Conservez le numéro pour suivre l’avancement.
              </p>
            </div>
          </div>
        </section>
      </main>

      ${Layout.getFooter()}
    `;
    enhancePhoneInputs(this.container);
    this.syncChoice();
  }

  private renderTrackResult(): string {
    if (this.trackedOrder) {
      const order = this.trackedOrder;
      return `
        <div class="rounded-2xl border border-emerald-400/40 bg-[#081229]/90 p-4 text-sm text-blue-100 space-y-1">
          <div class="font-mono font-extrabold text-amber-300">${esc(order.order_number)}</div>
          <div>${esc(order.product_name)} × ${order.quantity} · ${Number(order.total_eur).toFixed(2)} €</div>
          <div>${order.fulfillment === 'LIVRAISON' ? `Livraison (${BAUME_DELIVERY_RADIUS_KM} km autour de Platia Amerikis) : ${esc(order.delivery_address)}` : `Retrait : ${esc(order.pickup_place || BAUME_PICKUP_PLACE)}`}</div>
          <div>Paiement : ${esc(paymentMethodLabel(order.payment_method))}</div>
          <div>Statut : <strong class="text-white">${esc(BAUME_ORDER_STATUS_LABEL[order.status])}</strong></div>
          ${this.renderProofBlock(order)}
        </div>
      `;
    }
    if (this.trackQuery) {
      return `<div class="rounded-xl border border-red-400/40 bg-red-950/50 p-4 text-sm text-red-200">Aucune commande baume trouvée avec le numéro <strong>${esc(this.trackQuery)}</strong>.</div>`;
    }
    return '';
  }

  private renderCopyRow(label: string, value: string, copyValue = value): string {
    return `
      <div class="flex items-start justify-between gap-2 rounded-lg border border-white/10 bg-[#050d1f] px-2.5 py-2">
        <div class="min-w-0">
          <div class="text-[10px] font-bold uppercase tracking-wider text-amber-300/80">${esc(label)}</div>
          <div class="font-mono text-xs text-white break-all">${esc(value)}</div>
        </div>
        <button type="button" data-copy="${esc(copyValue)}" class="shrink-0 rounded-lg border border-amber-400/40 px-2 py-1 text-[11px] font-extrabold text-amber-300 cursor-pointer">Copier</button>
      </div>
    `;
  }

  private renderPaymentDetails(): string {
    const method = paymentMethodInfo(this.paymentMethod);
    return `
      <div class="font-bold text-amber-300">${esc(method.label)}</div>
      ${method.fields.map((field) => this.renderCopyRow(field.label, field.value, field.copyValue ?? field.value)).join('')}
      ${method.notes.map((note) => `<div class="text-blue-100/80">${esc(note)}</div>`).join('')}
      ${this.renderCopyRow('N° de commande', this.orderNumber)}
      <div class="text-blue-100/70">Indiquez le n° ${esc(this.orderNumber)} dans le libellé du paiement.</div>
    `;
  }

  private renderSuccess(order: BaumeOrder): string {
    return `
      Commande <strong>${esc(order.order_number)}</strong> enregistrée.
      Payez avec <strong>${esc(paymentMethodLabel(order.payment_method))}</strong> en indiquant ce numéro.
      ${order.client_email ? ` Un email de suivi a été préparé pour ${esc(order.client_email)}.` : ' Conservez ce numéro pour le suivi.'}
      <button type="button" id="baume-wa-after" class="mt-2 block text-xs font-extrabold text-[#25D366] cursor-pointer">Envoyer aussi sur WhatsApp</button>
      ${this.renderProofBlock(order)}
    `;
  }

  private renderProofBlock(order: BaumeOrder): string {
    const hasProof = Boolean(order.payment_proof_path);
    return `
      <div class="mt-3 rounded-xl border border-amber-400/30 bg-[#050d1f] p-3 space-y-2">
        <div class="text-xs font-extrabold uppercase tracking-wider text-amber-300">Preuve de paiement</div>
        <p class="text-xs text-blue-100/80">
          ${
            hasProof
              ? 'Une preuve est déjà jointe. Vous pouvez la consulter ou la remplacer.'
              : 'Si le paiement est déjà effectué, ajoutez la capture ou le PDF (PNG, JPG, WebP ou PDF, 5 Mo max).'
          }
        </p>
        <div class="flex flex-wrap items-center gap-2">
          ${
            hasProof
              ? `<button type="button" data-baume-proof-open="${esc(order.payment_proof_path)}" class="px-3 py-1.5 rounded-lg border border-amber-400/50 text-amber-300 font-bold text-xs cursor-pointer">Voir la preuve</button>`
              : ''
          }
          <label class="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-extrabold text-xs cursor-pointer">
            ${hasProof ? 'Remplacer la preuve' : 'Ajouter la preuve'}
            <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" data-baume-proof-upload="${esc(order.order_number)}" class="hidden" />
          </label>
        </div>
        <p data-baume-proof-status class="text-xs hidden"></p>
      </div>
    `;
  }

  private syncChoice(): void {
    const name = this.selectedName();
    const selected = this.container.querySelector('#baume-selected');
    const productLabel = this.container.querySelector('#baume-product-label');
    if (selected) selected.textContent = name;
    if (productLabel) productLabel.textContent = name;
    this.container.querySelectorAll<HTMLButtonElement>('[data-baume-product]').forEach((card) => {
      const active = card.dataset.baumeProduct === this.productId;
      card.classList.toggle('border-amber-400', active);
      card.classList.toggle('bg-amber-400/10', active);
      card.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  private syncTotals(): void {
    const productsTotal = baumeSaleTotalEur(this.quantity);
    const deliveryFee = baumeDeliveryFeeEur(this.fulfillment);
    const total = this.currentTotal();
    const qtyLabel = this.container.querySelector('#baume-qty-label');
    const subtotal = this.container.querySelector('#baume-subtotal');
    const fee = this.container.querySelector('#baume-delivery-fee');
    const fulfillmentLabel = this.container.querySelector('#baume-fulfillment-label');
    const totalEl = this.container.querySelector('#baume-total');
    if (qtyLabel) qtyLabel.textContent = String(this.quantity);
    if (subtotal) subtotal.textContent = `${productsTotal.toFixed(2)} €`;
    if (fee) fee.textContent = `${deliveryFee.toFixed(2)} €`;
    if (fulfillmentLabel) {
      fulfillmentLabel.textContent =
        this.fulfillment === 'LIVRAISON' ? `Livraison · ${BAUME_DELIVERY_RADIUS_KM} km` : 'Retrait sur place';
    }
    const zoneRow = this.container.querySelector('#baume-zone-row');
    zoneRow?.classList.toggle('hidden', this.fulfillment !== 'LIVRAISON');
    zoneRow?.classList.toggle('flex', this.fulfillment === 'LIVRAISON');
    const paymentLabel = this.container.querySelector('#baume-payment-label');
    if (paymentLabel) paymentLabel.textContent = paymentMethodLabel(this.paymentMethod);
    const paymentDetails = this.container.querySelector('#baume-payment-details');
    if (paymentDetails) paymentDetails.innerHTML = this.renderPaymentDetails();
    if (totalEl) totalEl.textContent = `${total.toFixed(2)} €`;
    this.container.querySelector('#baume-delivery-fields')?.classList.toggle('hidden', this.fulfillment !== 'LIVRAISON');
    this.container.querySelector('#baume-pickup-email')?.classList.toggle('hidden', this.fulfillment !== 'RETRAIT');
    this.container.querySelector('#baume-pickup-place')?.classList.toggle('hidden', this.fulfillment !== 'RETRAIT');
  }

  private async loadTrackedOrder(): Promise<void> {
    if (!this.trackQuery) return;
    this.trackedOrder = await fetchBaumeOrderByNumber(this.trackQuery);
    const slot = this.container.querySelector('#baume-track-result');
    if (slot) slot.innerHTML = this.renderTrackResult();
    this.bindProofUi();
  }

  private bindForm(): void {
    this.container.querySelectorAll<HTMLButtonElement>('[data-baume-product]').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.dataset.baumeProduct ?? '';
        if (!isBaumeProductId(id)) return;
        this.productId = id;
        this.syncChoice();
        this.container.querySelector('#baume-order-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });

    const qty = this.container.querySelector<HTMLInputElement>('#baume-qty');
    qty?.addEventListener('input', () => {
      this.quantity = normalizeBaumeQuantity(Number(qty.value));
      qty.value = String(this.quantity);
      this.syncTotals();
    });

    this.container.querySelector<HTMLSelectElement>('#baume-fulfillment')?.addEventListener('change', (event) => {
      const value = (event.currentTarget as HTMLSelectElement).value;
      this.fulfillment = value === 'LIVRAISON' ? 'LIVRAISON' : 'RETRAIT';
      this.syncTotals();
    });

    this.container.querySelector<HTMLInputElement>('#baume-proof-file')?.addEventListener('change', (event) => {
      const input = event.currentTarget as HTMLInputElement;
      const file = input.files?.[0] ?? null;
      const nameEl = this.container.querySelector<HTMLElement>('#baume-proof-file-name');
      if (!file) {
        this.pendingProof = null;
        if (nameEl) {
          nameEl.textContent = '';
          nameEl.classList.add('hidden');
        }
        return;
      }
      try {
        validateProofFile(file);
        this.pendingProof = file;
        if (nameEl) {
          nameEl.textContent = `Fichier sélectionné : ${file.name}`;
          nameEl.classList.remove('hidden');
        }
      } catch (err) {
        this.pendingProof = null;
        input.value = '';
        if (nameEl) {
          nameEl.textContent = '';
          nameEl.classList.add('hidden');
        }
        this.showError(err instanceof Error ? err.message : 'Preuve de paiement invalide.');
      }
    });

    this.container.querySelector<HTMLSelectElement>('#baume-payment')?.addEventListener('change', (event) => {
      const value = (event.currentTarget as HTMLSelectElement).value;
      if (!isAcceptedPaymentMethod(value)) return;
      this.paymentMethod = value;
      this.syncTotals();
    });

    this.container.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-copy]');
      if (!button || !this.container.contains(button)) return;
      event.preventDefault();
      event.stopPropagation();
      void this.copyDetail(button);
    });

    this.container.querySelector('#baume-track-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const q = this.container.querySelector<HTMLInputElement>('#baume-track-input')?.value.trim() ?? '';
      this.trackQuery = q;
      this.trackedOrder = q ? await fetchBaumeOrderByNumber(q) : null;
      const slot = this.container.querySelector('#baume-track-result');
      if (slot) slot.innerHTML = this.renderTrackResult();
      this.bindProofUi();
    });

    this.container.querySelector('#baume-order')?.addEventListener('click', () => {
      void this.submitOrder();
    });

    this.bindProofUi();
  }

  private bindProofUi(): void {
    this.container.querySelectorAll<HTMLButtonElement>('[data-baume-proof-open]').forEach((button) => {
      if (button.dataset.bound === '1') return;
      button.dataset.bound = '1';
      button.addEventListener('click', () => {
        void this.openProof(button.dataset.baumeProofOpen ?? '');
      });
    });

    this.container.querySelectorAll<HTMLInputElement>('[data-baume-proof-upload]').forEach((input) => {
      if (input.dataset.bound === '1') return;
      input.dataset.bound = '1';
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        const orderNumber = input.dataset.baumeProofUpload ?? '';
        if (!file || !orderNumber) return;
        void this.submitProof(orderNumber, file, input);
      });
    });
  }

  private proofStatusEl(from: HTMLElement): HTMLElement | null {
    return from.closest('div')?.parentElement?.querySelector<HTMLElement>('[data-baume-proof-status]')
      ?? this.container.querySelector<HTMLElement>('[data-baume-proof-status]');
  }

  private setProofStatus(from: HTMLElement, message: string, isError: boolean): void {
    const status = this.proofStatusEl(from);
    if (!status) return;
    status.textContent = message;
    status.classList.remove('hidden', 'text-red-300', 'text-emerald-300');
    status.classList.add(isError ? 'text-red-300' : 'text-emerald-300');
  }

  private async openProof(path: string): Promise<void> {
    if (!path) return;
    const url = await getOrderProofSignedUrl(path);
    if (!url) {
      this.showError('Impossible d’ouvrir la preuve de paiement.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  private async submitProof(orderNumber: string, file: File, input: HTMLInputElement): Promise<void> {
    this.setProofStatus(input, 'Envoi de la preuve…', false);
    try {
      const updated = await uploadBaumeOrderPaymentProof(orderNumber, file);
      if (this.lastOrder?.order_number === updated.order_number) {
        this.lastOrder = updated;
        const success = this.container.querySelector<HTMLElement>('#baume-success');
        if (success) {
          success.innerHTML = this.renderSuccess(updated);
          success.classList.remove('hidden');
        }
      }
      if (this.trackedOrder?.order_number === updated.order_number) {
        this.trackedOrder = updated;
        const slot = this.container.querySelector('#baume-track-result');
        if (slot) slot.innerHTML = this.renderTrackResult();
      }
      this.bindProofUi();
      const success = this.container.querySelector<HTMLElement>('#baume-success');
      success?.querySelector('#baume-wa-after')?.addEventListener('click', () => {
        const name = this.container.querySelector<HTMLInputElement>('#baume-name')?.value.trim() ?? updated.client_name;
        const phone = this.container.querySelector<HTMLInputElement>('#baume-phone')?.value.trim() ?? updated.client_phone;
        const address = this.container.querySelector<HTMLTextAreaElement>('#baume-address')?.value.trim() ?? updated.delivery_address ?? '';
        const email = updated.client_email ?? '';
        this.openWhatsApp(updated, name, phone, address, email);
      });
    } catch (err) {
      this.setProofStatus(input, err instanceof Error ? err.message : 'Envoi de la preuve impossible.', true);
    }
  }

  private showError(message: string): void {
    const error = this.container.querySelector<HTMLElement>('#baume-error');
    if (!error) return;
    error.textContent = message;
    error.classList.remove('hidden');
  }

  private async submitOrder(): Promise<void> {
    if (this.submitting) return;
    const name = this.container.querySelector<HTMLInputElement>('#baume-name')?.value.trim() ?? '';
    const phone = this.container.querySelector<HTMLInputElement>('#baume-phone')?.value.trim() ?? '';
    const address = this.container.querySelector<HTMLTextAreaElement>('#baume-address')?.value.trim() ?? '';
    const deliveryEmail = this.container.querySelector<HTMLInputElement>('#baume-email')?.value.trim() ?? '';
    const pickupEmail = this.container.querySelector<HTMLInputElement>('#baume-email-pickup')?.value.trim() ?? '';
    const email = this.fulfillment === 'LIVRAISON' ? deliveryEmail : pickupEmail;
    const error = this.container.querySelector<HTMLElement>('#baume-error');
    error?.classList.add('hidden');

    if (!this.productId) {
      this.showError('Choisissez Baume François ou Baume Leon.');
      return;
    }
    if (!name || phone.replace(/\D/g, '').length < 8) {
      this.showError('Indiquez votre nom et un numéro WhatsApp valide.');
      return;
    }
    if (this.fulfillment === 'LIVRAISON') {
      const zoneIssue = baumeDeliveryAddressIssue(address);
      if (zoneIssue) {
        this.showError(zoneIssue);
        return;
      }
      const zoneConfirmed = this.container.querySelector<HTMLInputElement>('#baume-zone-confirm')?.checked ?? false;
      if (!zoneConfirmed) {
        this.showError(`Confirmez que l’adresse est dans un rayon de ${BAUME_DELIVERY_RADIUS_KM} km autour de Platia Amerikis.`);
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        this.showError('Indiquez un email valide pour le suivi de la livraison.');
        return;
      }
    }

    const button = this.container.querySelector<HTMLButtonElement>('#baume-order');
    this.submitting = true;
    if (button) {
      button.disabled = true;
      button.textContent = 'Enregistrement…';
    }

    try {
      const order = await createBaumeOrder({
        orderNumber: this.orderNumber,
        clientName: name,
        clientPhone: phone,
        clientEmail: email || undefined,
        productId: this.productId,
        quantity: this.quantity,
        fulfillment: this.fulfillment,
        deliveryAddress: address || undefined,
        paymentMethod: this.paymentMethod,
      });
      this.lastOrder = order;
      this.orderNumber = generateBaumeOrderNumber();
      if (this.pendingProof) {
        try {
          const withProof = await uploadBaumeOrderPaymentProof(order.order_number, this.pendingProof);
          this.lastOrder = withProof;
        } catch (proofErr) {
          this.showError(proofErr instanceof Error ? proofErr.message : 'Commande enregistrée, mais la preuve n’a pas pu être envoyée.');
        }
        this.pendingProof = null;
        const proofInput = this.container.querySelector<HTMLInputElement>('#baume-proof-file');
        if (proofInput) proofInput.value = '';
        this.container.querySelector('#baume-proof-file-name')?.classList.add('hidden');
      }
      const saved = this.lastOrder ?? order;
      const success = this.container.querySelector<HTMLElement>('#baume-success');
      if (success) {
        success.innerHTML = this.renderSuccess(saved);
        success.classList.remove('hidden');
        success.querySelector('#baume-wa-after')?.addEventListener('click', () => this.openWhatsApp(saved, name, phone, address, email));
        this.bindProofUi();
      }
      const numberInput = this.container.querySelector<HTMLInputElement>('#baume-order-number');
      const numberLabel = this.container.querySelector('#baume-number-label');
      if (numberInput) numberInput.value = this.orderNumber;
      if (numberLabel) numberLabel.textContent = this.orderNumber;
      const paymentDetails = this.container.querySelector('#baume-payment-details');
      if (paymentDetails) paymentDetails.innerHTML = this.renderPaymentDetails();
    } catch (err) {
      this.showError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      this.submitting = false;
      if (button) {
        button.disabled = false;
        button.textContent = 'Enregistrer la commande';
      }
    }
  }

  private copyWithFallback(text: string): boolean {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const success = document.execCommand('copy');
    document.body.removeChild(textarea);
    return success;
  }

  private async copyDetail(button: HTMLButtonElement): Promise<void> {
    const text = button.dataset.copy ?? '';
    if (!text) return;
    const original = button.textContent;
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = this.copyWithFallback(text);
    }
    button.textContent = copied ? 'Copié' : 'Échec';
    window.setTimeout(() => {
      button.textContent = original;
    }, 1600);
  }

  private openWhatsApp(order: BaumeOrder, name: string, phone: string, address: string, email: string): void {
    const text =
      `Bonjour CHREOL EMPIRE,\n` +
      `N° commande : ${order.order_number}\n` +
      `Produit : ${order.product_name}\n` +
      `Quantité : ${order.quantity}\n` +
      `Réception : ${order.fulfillment === 'LIVRAISON' ? `Livraison ${BAUME_DELIVERY_FEE_EUR} € · ${BAUME_DELIVERY_ZONE_TEXT}` : `Retrait ${BAUME_PICKUP_PLACE}`}\n` +
      (order.fulfillment === 'LIVRAISON' ? `Adresse : ${address}\nEmail : ${email}\n` : '') +
      `Paiement : ${paymentMethodLabel(order.payment_method)}\n` +
      `Total : ${Number(order.total_eur).toFixed(2)} €\n` +
      `Nom : ${name}\n` +
      `WhatsApp : ${phone}`;
    WhatsAppService.open({
      phone: WhatsAppService.PHONE,
      text: encodeURIComponent(text),
    });
  }
}
