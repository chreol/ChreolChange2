// src/pages/Services.ts
import { Layout } from '@/components/Layout';
import { getSendRate, getWithdrawalRate } from '@/services/dailyRates';

export class ServicesPage {
  private container: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
    this.redirectAfricaHash();
    window.addEventListener('hashchange', () => this.redirectAfricaHash());
    this.render();
    Layout.bindMobileMenu();
    Layout.bindGlobalSearch();
    Layout.bindLegal();
    this.bindTarifs();
  }

  private redirectAfricaHash(): void {
    const hash = window.location.hash;
    if (hash === '#africa' || hash === '#africa-simulator' || hash === '#africa-simulator-form') {
      window.location.replace(`commande.html${hash}`);
    }
  }

  private bindTarifs(): void {
    const section = this.container.querySelector<HTMLElement>('#tarifs');
    const panel = this.container.querySelector<HTMLElement>('#tarifs-panel');
    const btn = this.container.querySelector<HTMLButtonElement>('#tarifs-toggle');
    if (!section || !panel || !btn) return;

    const setOpen = (open: boolean) => {
      panel.classList.toggle('hidden', !open);
      btn.textContent = open ? 'Masquer la grille' : 'Afficher la grille';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };

    btn.addEventListener('click', () => {
      setOpen(panel.classList.contains('hidden'));
    });

    const openFromHash = () => {
      if (window.location.hash !== '#tarifs') return;
      setOpen(true);
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
  }

  private render(): void {
    const glassCard =
      'rounded-3xl border border-amber-400/25 bg-[#081229]/85 backdrop-blur-xl shadow-2xl overflow-hidden';

    this.container.innerHTML = `
      ${Layout.getMarquee()}
      ${Layout.getHeader('services')}

      <main class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-14 space-y-12">
        <!-- Hero Premium -->
        <section class="relative rounded-3xl border border-amber-400/35 bg-gradient-to-br from-[#081229]/95 via-[#0d1c3d]/90 to-[#171310]/95 p-8 sm:p-12 text-center shadow-2xl overflow-hidden">
          <div class="relative z-10 max-w-3xl mx-auto space-y-5">
            <span class="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-extrabold tracking-widest uppercase">
              🛎 CHREOL EMPIRE · SERVICES PREMIUM
            </span>
            <h1 class="text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-tight">
              Le change, et les services<br/>
              <span class="text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500">du quotidien, sans friction.</span>
            </h1>
            <p class="text-blue-100/85 text-sm sm:text-base max-w-2xl mx-auto leading-relaxed">
              Transferts EUR ↔ FCFA (Mobile Money, PayPal, Virement Bancaire, B2B Corporate), dépôt à Athènes, design de flyers, CV bilingues et réservations — un accompagnement 7j/7.
            </p>
            <div class="flex flex-wrap justify-center gap-3 pt-2">
              <a href="commande.html" class="px-6 py-3 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 text-slate-950 font-extrabold text-sm shadow-lg hover:brightness-105 transition-all">
                🛒 Commander maintenant
              </a>
              <a href="b2b.html" class="px-6 py-3 rounded-xl border border-amber-400/45 bg-amber-400/10 text-amber-300 hover:bg-amber-400/20 font-extrabold text-sm transition-all">
                🏢 Espace B2B Corporate
              </a>
              <button type="button" data-wa-contact data-wa-context="Informations sur les services CHREOL EMPIRE"
                class="px-6 py-3 rounded-xl bg-[#25D366]/20 border border-[#25D366]/50 text-[#25D366] hover:bg-[#25D366]/30 font-extrabold text-sm transition-all cursor-pointer">
                💬 Assistance WhatsApp
              </button>
            </div>
          </div>
        </section>

        <!-- Nos Services Digitaux & Quotidien -->
        <section class="space-y-5">
          <div>
            <span class="text-xs font-extrabold uppercase tracking-widest text-amber-400">Prestations sur mesure</span>
            <h2 class="text-2xl sm:text-3xl font-extrabold text-white mt-1">Services Digitaux &amp; Assistance</h2>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            <div class="${glassCard} p-6 space-y-4">
              <div class="w-12 h-12 rounded-2xl bg-pink-500/20 border border-pink-400/40 flex items-center justify-center text-2xl">🎨</div>
              <div>
                <h3 class="text-lg font-extrabold text-white">Flyers &amp; Visuels Pro</h3>
                <p class="text-xs text-blue-100/75 mt-1 leading-relaxed">
                  Design moderne et percutant pour vos événements, commerces et réseaux sociaux.
                </p>
              </div>
              <div class="flex items-center justify-between pt-2 border-t border-white/10">
                <span class="text-sm font-extrabold text-amber-300">À partir de 10 €</span>
                <button type="button" data-wa-contact data-wa-context="Commande : Flyers (design)" class="px-3.5 py-2 rounded-xl bg-[#25D366] text-slate-950 text-xs font-extrabold cursor-pointer">
                  Commander
                </button>
              </div>
            </div>

            <div class="${glassCard} p-6 space-y-4">
              <div class="w-12 h-12 rounded-2xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-2xl">📄</div>
              <div>
                <h3 class="text-lg font-extrabold text-white">CV Professionnel (FR / ENG)</h3>
                <p class="text-xs text-blue-100/75 mt-1 leading-relaxed">
                  Rédaction, traduction et mise en page premium optimisée pour les recruteurs européens et internationaux.
                </p>
              </div>
              <div class="flex items-center justify-between pt-2 border-t border-white/10">
                <span class="text-sm font-extrabold text-amber-300">À partir de 10 €</span>
                <button type="button" data-wa-contact data-wa-context="Commande : rédaction CV professionnel (FR/ENG)" class="px-3.5 py-2 rounded-xl bg-[#25D366] text-slate-950 text-xs font-extrabold cursor-pointer">
                  Commander
                </button>
              </div>
            </div>

            <div class="${glassCard} p-6 space-y-4">
              <div class="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-2xl">🧴</div>
              <div>
                <h3 class="text-lg font-extrabold text-white">Baumes</h3>
                <p class="text-xs text-blue-100/75 mt-1 leading-relaxed">
                  Choix entre Baume François et Baume Leon, à 5 € sans commission. Chaque vente s’ajoute aux commissions.
                </p>
              </div>
              <div class="flex items-center justify-between pt-2 border-t border-white/10">
                <span class="text-sm font-extrabold text-amber-300">5 €</span>
                <a href="baumes.html" class="px-3.5 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold">
                  Voir les baumes
                </a>
              </div>
            </div>

            <div class="${glassCard} p-6 space-y-4">
              <div class="w-12 h-12 rounded-2xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-2xl">✈️</div>
              <div>
                <h3 class="text-lg font-extrabold text-white">Réservation Vol &amp; Hôtel</h3>
                <p class="text-xs text-blue-100/75 mt-1 leading-relaxed">
                  Billets aller-retour et multi-destinations aux meilleurs tarifs avec accompagnement complet.
                </p>
              </div>
              <div class="flex items-center justify-between pt-2 border-t border-white/10">
                <span class="text-sm font-extrabold text-amber-300">À partir de 20 €</span>
                <button type="button" data-wa-contact data-wa-context="Réservation de vol" class="px-3.5 py-2 rounded-xl bg-[#25D366] text-slate-950 text-xs font-extrabold cursor-pointer">
                  Réserver
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- Grille Tarifs Officiels -->
        <section id="tarifs" class="${glassCard} p-6 sm:p-8 space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span class="text-xs font-extrabold uppercase tracking-widest text-amber-400">Transparence totale</span>
              <h2 class="text-2xl font-extrabold text-white mt-1">📊 Grille Tarifaire Mobile Money</h2>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs font-bold">
                1 € = ${getSendRate()} FCFA (Envoi) · ${getWithdrawalRate()} FCFA (Retrait)
              </span>
              <button type="button" id="tarifs-toggle" aria-expanded="false" aria-controls="tarifs-panel"
                      class="px-3.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer hover:brightness-105 transition-all">
                Afficher la grille
              </button>
            </div>
          </div>

          <div id="tarifs-panel" class="hidden space-y-5">
            <div class="overflow-x-auto">
              <table class="w-full text-sm text-left border-collapse min-w-[540px]">
                <thead>
                  <tr class="border-b border-amber-400/30 text-xs uppercase text-amber-300">
                    <th class="py-3 px-4">Montant envoyé</th>
                    <th class="py-3 px-4 text-center">Commission (3 € / 100 €)</th>
                    <th class="py-3 px-4 text-center">Total à payer</th>
                    <th class="py-3 px-4 text-right">Reçu en FCFA</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-white/10 text-blue-100">
                  ${[
                    [50, 3, 53],
                    [100, 3, 103],
                    [200, 6, 206],
                    [300, 9, 309],
                    [500, 15, 515],
                    [1000, 30, 1030],
                  ]
                    .map(
                      ([s, c, t]) => `
                    <tr class="hover:bg-white/5 transition-colors">
                      <td class="py-3 px-4 font-bold text-white">${s} €</td>
                      <td class="py-3 px-4 text-center text-amber-300 font-semibold">${c} €</td>
                      <td class="py-3 px-4 text-center font-bold">${t} €</td>
                      <td class="py-3 px-4 text-right font-extrabold text-emerald-400">${(s * getSendRate()).toLocaleString('fr-FR')} FCFA</td>
                    </tr>
                  `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
            <p class="text-xs text-blue-200/70">
              ⚠️ Les frais de retrait opérateur Mobile Money restent à la charge du destinataire. Réception dès 5 minutes après validation.
            </p>
          </div>
        </section>

        <!-- FAQ Premium -->
        <section class="${glassCard} p-6 sm:p-8 space-y-4">
          <h2 class="text-2xl font-extrabold text-white">❓ Questions Fréquentes</h2>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4" data-faq-grid>
            ${[
              [
                'Quels sont les délais ?',
                'Dès 5 minutes après réception de votre preuve de paiement. Équipe joignable 7j/7 de 8h à 22h.',
              ],
              [
                'Montants acceptés ?',
                'Minimum 10 €, jusqu’à 5 000 € en standard. Au-delà, utilisez notre service B2B Corporate dédié.',
              ],
              [
                'Paiement depuis toute l’Europe ?',
                'Oui : IBAN SEPA, PayPal et ZEN fonctionnent dans toute l’Europe. Cash & IRIS disponibles en Grèce.',
              ],
            ]
              .map(
                ([q, a], i) => `
              <div class="rounded-2xl border border-white/10 bg-[#050d1f] p-4 space-y-2">
                <span class="text-xs font-mono font-extrabold text-amber-400">0${i + 1}</span>
                <h3 class="text-sm font-extrabold text-white">${q}</h3>
                <p class="text-xs text-blue-100/75 leading-relaxed">${a}</p>
              </div>
            `
              )
              .join('')}
          </div>
        </section>
      </main>

      ${Layout.getFooter()}
    `;
  }
}
