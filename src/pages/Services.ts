// src/pages/Services.ts
import { Layout } from '@/components/Layout';
import mtnImg from '@/../assets/Mtn_Money.webp';
import orangeImg from '@/../assets/oange_Money.webp';
import paypalImg from '@/../assets/paypal.webp';
import irisImg from '@/../assets/iris_payment.webp';
import alphaImg from '@/../assets/alpha_bank.webp';
import piraeuImg from '@/../assets/pireaus_bank.webp';
import zenImg from '@/../assets/Zen_bank.webp';

export class ServicesPage {
  private container: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
    this.render();
    Layout.bindMobileMenu();
    Layout.bindGlobalSearch();
    Layout.bindLegal();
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

        <!-- Nos 3 Canaux de Transfert -->
        <section class="space-y-5">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
              <span class="text-xs font-extrabold uppercase tracking-widest text-amber-400">Canaux officiels</span>
              <h2 class="text-2xl sm:text-3xl font-extrabold text-white mt-1">Transferts &amp; Paiements Internationaux</h2>
            </div>
            <a href="commande.html" class="text-xs font-bold text-amber-300 hover:underline">Accéder aux formulaires →</a>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div class="${glassCard} p-6 flex flex-col justify-between space-y-5 hover:border-amber-400/60 transition-all">
              <div class="space-y-3">
                <div class="flex items-center justify-between">
                  <span class="text-3xl">📱</span>
                  <span class="px-2.5 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[11px] font-extrabold">3 € / 100 €</span>
                </div>
                <h3 class="text-xl font-extrabold text-white">Envoi Mobile Money</h3>
                <p class="text-xs text-blue-100/75 leading-relaxed">
                  Taux garanti <strong>1 € = 650 FCFA</strong>. Réception dès 5 minutes sur Orange Money, MTN, Wave, Moov ou Airtel.
                </p>
                <div class="flex items-center gap-2 pt-1">
                  <img src="${orangeImg}" alt="Orange Money" class="w-8 h-8 rounded-lg object-contain bg-white p-1" />
                  <img src="${mtnImg}" alt="MTN Money" class="w-8 h-8 rounded-lg object-contain bg-white p-1" />
                </div>
              </div>
              <a href="commande.html" class="w-full py-2.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-xs text-center hover:bg-amber-300 transition-colors">
                Envoyer via Mobile Money →
              </a>
            </div>

            <div class="${glassCard} p-6 flex flex-col justify-between space-y-5 hover:border-amber-400/60 transition-all">
              <div class="space-y-3">
                <div class="flex items-center justify-between">
                  <span class="text-3xl">💳</span>
                  <span class="px-2.5 py-1 rounded-full bg-blue-400/15 border border-blue-400/40 text-blue-300 text-[11px] font-extrabold">6 € / 100 €</span>
                </div>
                <h3 class="text-xl font-extrabold text-white">Envoi PayPal</h3>
                <p class="text-xs text-blue-100/75 leading-relaxed">
                  Transfert direct par email, téléphone, PayPal.me ou lien direct. Confirmation rapide avec reçu vérifiable.
                </p>
                <div class="flex items-center gap-2 pt-1">
                  <img src="${paypalImg}" alt="PayPal" class="h-8 rounded-lg object-contain bg-white px-2 py-1" />
                </div>
              </div>
              <a href="commande.html" class="w-full py-2.5 rounded-xl bg-white text-slate-950 font-extrabold text-xs text-center hover:bg-blue-50 transition-colors">
                Envoyer via PayPal →
              </a>
            </div>

            <div class="${glassCard} p-6 flex flex-col justify-between space-y-5 hover:border-amber-400/60 transition-all">
              <div class="space-y-3">
                <div class="flex items-center justify-between">
                  <span class="text-3xl">🏦</span>
                  <span class="px-2.5 py-1 rounded-full bg-emerald-400/15 border border-emerald-400/40 text-emerald-300 text-[11px] font-extrabold">5 € / 100 €</span>
                </div>
                <h3 class="text-xl font-extrabold text-white">Envoi Virement Bancaire</h3>
                <p class="text-xs text-blue-100/75 leading-relaxed">
                  Virement SEPA / SWIFT vers IBAN &amp; BIC avec traçabilité complète et justificatif bancaire officiel.
                </p>
                <div class="flex flex-wrap items-center gap-2 pt-1">
                  <img src="${zenImg}" alt="ZEN" class="h-7 rounded-md object-contain bg-white px-1.5 py-0.5" />
                  <img src="${irisImg}" alt="IRIS" class="h-7 rounded-md object-contain bg-white px-1.5 py-0.5" />
                  <img src="${alphaImg}" alt="Alpha Bank" class="h-7 rounded-md object-contain bg-white px-1.5 py-0.5" />
                  <img src="${piraeuImg}" alt="Piraeus" class="h-7 rounded-md object-contain bg-white px-1.5 py-0.5" />
                </div>
              </div>
              <a href="commande.html" class="w-full py-2.5 rounded-xl bg-emerald-400 text-slate-950 font-extrabold text-xs text-center hover:bg-emerald-300 transition-colors">
                Envoyer par Virement →
              </a>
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
                <h3 class="text-lg font-extrabold text-white">Baume Francois et Leon</h3>
                <p class="text-xs text-blue-100/75 mt-1 leading-relaxed">
                  Baume à 5 € sans commission. Chaque vente s’ajoute aux commissions.
                </p>
              </div>
              <div class="flex items-center justify-between pt-2 border-t border-white/10">
                <span class="text-sm font-extrabold text-amber-300">5 €</span>
                <a href="baume.html" class="px-3.5 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold">
                  Voir le baume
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
            <span class="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs font-bold">
              1 € = 650 FCFA (Envoi) · 660 FCFA (Retrait)
            </span>
          </div>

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
                  [50, 3, 53, 32500],
                  [100, 3, 103, 65000],
                  [200, 6, 206, 130000],
                  [300, 9, 309, 195000],
                  [500, 15, 515, 325000],
                  [1000, 30, 1030, 650000],
                ]
                  .map(
                    ([s, c, t, f]) => `
                  <tr class="hover:bg-white/5 transition-colors">
                    <td class="py-3 px-4 font-bold text-white">${s} €</td>
                    <td class="py-3 px-4 text-center text-amber-300 font-semibold">${c} €</td>
                    <td class="py-3 px-4 text-center font-bold">${t} €</td>
                    <td class="py-3 px-4 text-right font-extrabold text-emerald-400">${f.toLocaleString('fr-FR')} FCFA</td>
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
