import { Layout } from '@/components/Layout';
import { BAUME_PRODUCT_NAME, BAUME_UNIT_PRICE_EUR, baumeSaleTotalEur, normalizeBaumeQuantity } from '@/services/baumeSale';
import { WhatsAppService } from '@/services/whatsapp';

export class BaumePage {
  private container: HTMLElement;
  private quantity = 1;

  constructor(container: HTMLElement) {
    this.container = container;
    this.render();
    Layout.bindMobileMenu();
    Layout.bindGlobalSearch();
    Layout.bindLegal();
    this.bindForm();
  }

  private render(): void {
    const total = baumeSaleTotalEur(this.quantity);
    this.container.innerHTML = `
      ${Layout.getMarquee()}
      ${Layout.getHeader('baume')}

      <main class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-14 space-y-8">
        <section class="rounded-3xl border border-amber-400/35 bg-gradient-to-br from-[#081229]/95 via-[#0d1c3d]/90 to-[#171310]/95 p-8 sm:p-12 shadow-2xl">
          <span class="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-extrabold tracking-widest uppercase">
            Produit CHREOL EMPIRE
          </span>
          <h1 class="text-3xl sm:text-5xl font-extrabold text-white tracking-tight mt-4">${BAUME_PRODUCT_NAME}</h1>
          <p class="text-blue-100/85 text-sm sm:text-base mt-3 max-w-2xl leading-relaxed">
            Baume à <strong class="text-amber-300">${BAUME_UNIT_PRICE_EUR} €</strong> l’unité, sans commission.
            Chaque vente enregistrée s’ajoute au total des commissions.
          </p>
          <div class="mt-6 flex flex-wrap gap-3">
            <span class="px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs font-bold">5 € · sans commission</span>
            <span class="px-3 py-1.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-bold">Vente ajoutée aux commissions</span>
          </div>
        </section>

        <section class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div class="rounded-3xl border border-amber-400/25 bg-[#081229]/85 p-6 sm:p-8 space-y-4">
            <h2 class="text-xl font-extrabold text-white">Commander</h2>
            <label class="block text-xs font-bold uppercase tracking-wider text-amber-300">Nom</label>
            <input id="baume-name" type="text" class="w-full rounded-xl border border-amber-400/30 bg-[#050d1f] px-3 py-2.5 text-sm text-white" placeholder="Votre nom" />
            <label class="block text-xs font-bold uppercase tracking-wider text-amber-300">WhatsApp</label>
            <input id="baume-phone" type="tel" class="w-full rounded-xl border border-amber-400/30 bg-[#050d1f] px-3 py-2.5 text-sm text-white" placeholder="+33612345678" />
            <label class="block text-xs font-bold uppercase tracking-wider text-amber-300">Quantité</label>
            <input id="baume-qty" type="number" min="1" max="99" value="${this.quantity}" class="w-full rounded-xl border border-amber-400/30 bg-[#050d1f] px-3 py-2.5 text-sm text-white" />
            <p id="baume-error" class="text-xs text-red-400 hidden"></p>
            <button type="button" id="baume-order" class="w-full py-3 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 text-slate-950 font-extrabold text-sm cursor-pointer">
              Commander sur WhatsApp
            </button>
          </div>

          <div class="rounded-3xl border border-amber-400/25 bg-[#081229]/85 p-6 sm:p-8 space-y-4">
            <h2 class="text-xl font-extrabold text-white">Récapitulatif</h2>
            <dl class="space-y-3 text-sm text-blue-100">
              <div class="flex justify-between gap-3"><dt>Produit</dt><dd class="font-bold text-white">${BAUME_PRODUCT_NAME}</dd></div>
              <div class="flex justify-between gap-3"><dt>Prix unitaire</dt><dd class="font-bold text-amber-300">${BAUME_UNIT_PRICE_EUR.toFixed(2)} €</dd></div>
              <div class="flex justify-between gap-3"><dt>Commission</dt><dd class="font-bold text-emerald-300">0,00 €</dd></div>
              <div class="flex justify-between gap-3 border-t border-white/10 pt-3"><dt>Quantité</dt><dd id="baume-qty-label" class="font-bold text-white">${this.quantity}</dd></div>
              <div class="flex justify-between gap-3"><dt>Total à payer</dt><dd id="baume-total" class="text-lg font-extrabold text-white">${total.toFixed(2)} €</dd></div>
            </dl>
            <p class="text-xs text-blue-100/70 leading-relaxed">
              Le client paie uniquement le prix du baume. Aucune commission n’est ajoutée au paiement.
              Une fois la vente enregistrée, le montant s’ajoute aux commissions.
            </p>
          </div>
        </section>
      </main>

      ${Layout.getFooter()}
    `;
  }

  private bindForm(): void {
    const qty = this.container.querySelector<HTMLInputElement>('#baume-qty');
    qty?.addEventListener('input', () => {
      this.quantity = normalizeBaumeQuantity(Number(qty.value));
      qty.value = String(this.quantity);
      const total = baumeSaleTotalEur(this.quantity);
      const qtyLabel = this.container.querySelector('#baume-qty-label');
      const totalEl = this.container.querySelector('#baume-total');
      if (qtyLabel) qtyLabel.textContent = String(this.quantity);
      if (totalEl) totalEl.textContent = `${total.toFixed(2)} €`;
    });

    this.container.querySelector('#baume-order')?.addEventListener('click', () => {
      const name = this.container.querySelector<HTMLInputElement>('#baume-name')?.value.trim() ?? '';
      const phone = this.container.querySelector<HTMLInputElement>('#baume-phone')?.value.trim() ?? '';
      const error = this.container.querySelector<HTMLElement>('#baume-error');
      if (!name || phone.replace(/\D/g, '').length < 8) {
        if (error) {
          error.textContent = 'Indiquez votre nom et un numéro WhatsApp valide.';
          error.classList.remove('hidden');
        }
        return;
      }
      error?.classList.add('hidden');
      const total = baumeSaleTotalEur(this.quantity);
      const text =
        `Bonjour CHREOL EMPIRE,\n` +
        `Je souhaite commander : ${BAUME_PRODUCT_NAME}\n` +
        `Quantité : ${this.quantity}\n` +
        `Prix : ${BAUME_UNIT_PRICE_EUR} € / unité, sans commission\n` +
        `Total : ${total.toFixed(2)} €\n` +
        `Nom : ${name}\n` +
        `WhatsApp : ${phone}`;
      WhatsAppService.open({
        phone: WhatsAppService.PHONE,
        text: encodeURIComponent(text),
      });
    });
  }
}
