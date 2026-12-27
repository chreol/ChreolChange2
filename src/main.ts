// src/main.ts
import '@/components/PageIntro';
import './styles/main.css';
import './styles/public-palette.css';
import { Converter } from '@/components/Converter';
import { FloatingWhatsApp } from '@/components/FloatingWhatsApp';
import { SEOHead } from '@/components/SEOHead';
import { Layout } from '@/components/Layout';
import { HeroGlobe, type FlowDir, type GlobePlace } from '@/components/HeroGlobe';
import { applyPremiumBackground } from '@/utils/background';
import { bootDailyRates, getSendRate, getWithdrawalRate } from '@/services/dailyRates';
import { initWhatsAppContact } from '@/components/ContactDialog';
import { playPageIntro } from '@/components/PageIntro';
import { bootPwa, mountHomeInstallBanner } from '@/utils/pwa';
import mtnImg from '@/../assets/Mtn_Money.webp';
import orangeImg from '@/../assets/oange_Money.webp';
import irisImg from '@/../assets/iris_payment.webp';
import paypalImg from '@/../assets/paypal.webp';
import earthImg from '@/../assets/earth-night.jpg';
import logoImg from '@/../assets/Logo_Chreol_Empire_revue-removebg-preview.png';

// Favicon dynamique via Vite
const _fav = Object.assign(document.createElement('link'), { rel: 'icon', type: 'image/png', href: logoImg });
document.head.appendChild(_fav);

document.addEventListener('DOMContentLoaded', async () => {
  bootPwa();
  void playPageIntro().then(() => mountHomeInstallBanner());
  await bootDailyRates();
  SEOHead.inject();

  // Fond Empire commun (filigrane logo, bleu nuit) — partagé par les 3 pages
  applyPremiumBackground(logoImg);
  initWhatsAppContact();

  const app = document.querySelector('#app') as HTMLElement;
  if (!app) return;

  app.innerHTML = `
    ${Layout.getMarquee()}
    ${Layout.getHeader('home')}

    <main>
      <!-- Hero Empire : proposition de valeur + simulateur glass, globe en fond -->
      <section class="hero-empire" id="converter">
        <div class="hero-intro relative max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-10 pt-6 md:pt-8 pb-2">
          <span class="hero-pill"><span class="dot-live"></span> CHANGE EUR ↔ CFA · GRÈCE ET AFRIQUE</span>
          <h1 class="text-3xl md:text-4xl xl:text-5xl font-extrabold leading-[1.05] mt-4 tracking-tight">
            L'euro part d'ici.<br/>
            <span class="text-[#C4A46A]">Le CFA arrive là-bas.</span>
          </h1>
          <p class="text-blue-100/90 text-base md:text-lg mt-3 max-w-3xl leading-relaxed">
            Le taux est écrit avant que vous payiez : <strong class="text-amber-300">1 € = <span data-rate="send">${getSendRate()}</span> FCFA</strong>.
            Votre proche reçoit sur Mobile Money, dès 5 minutes après confirmation.
          </p>
          <div class="flex flex-wrap gap-2 mt-4">
            <span class="trust-badge">💶 1 € = <span data-rate="send">${getSendRate()}</span> FCFA</span>
            <span class="trust-badge">🌍 Retrait : <span data-rate="withdrawal">${getWithdrawalRate()}</span> FCFA = 1 €</span>
            <span class="trust-badge">📍 Athènes · Yaoundé · Douala</span>
          </div>
          <div class="start-here mt-5">
            <p class="start-here-kicker">Commencez ici</p>
            <p class="start-here-title">Que voulez-vous faire ?</p>
            <div class="start-here-grid">
              <a href="#converter-container">Envoyer au Cameroun</a>
              <a href="africa.html">Envoyer dans un autre pays</a>
              <a href="commande.html">Choisir Mobile Money, PayPal ou virement</a>
              <a href="commande.html#track-order-panel">Suivre une commande</a>
            </div>
          </div>
        </div>

        <div class="hero-grid relative max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-10 pb-10 md:pb-14 grid lg:grid-cols-5 gap-10 lg:gap-12 items-start">

          <!-- ── Gauche : Terre interactive + points de confiance ── -->
          <div class="lg:col-span-2">
            <div class="globe-stage">
              <div class="globe-banner">
                <p class="globe-banner-title">CHREOL EMPIRE — Réseau global bidirectionnel</p>
                <p class="globe-banner-sub">EUR ↔ CFA · Transferts dans les deux sens</p>
                <div class="globe-legend">
                  <span><i class="legend-gold"></i> Envoi : Europe → Afrique</span>
                  <span><i class="legend-cyan"></i> Retrait &amp; Change : Afrique → Europe</span>
                </div>
              </div>
              <div class="globe-view" id="hero-globe"></div>
              <div class="globe-controls">
                <button type="button" data-globe="in" aria-label="Zoom avant">+</button>
                <button type="button" data-globe="out" aria-label="Zoom arrière">−</button>
                <button type="button" data-globe="left" aria-label="Tourner vers la gauche">↺</button>
                <button type="button" data-globe="right" aria-label="Tourner vers la droite">↻</button>
                <button type="button" data-globe="orbit" aria-label="Orbite automatique" aria-pressed="true">◉</button>
                <button type="button" data-globe="reset" aria-label="Revenir sur la Grèce et l'Afrique">⌖</button>
              </div>
              <p class="globe-hint">Glissez pour faire pivoter le globe 3D · Flux bidirectionnel en temps réel · 14+ pays interconnectés</p>
            </div>
            <ul class="mt-7 space-y-3 max-w-md">
              <li class="hero-check"><span class="hero-check-icon">✓</span> Taux affiché, pas de frais cachés</li>
              <li class="hero-check"><span class="hero-check-icon">✓</span> 3 € de commission par tranche de 100 €</li>
              <li class="hero-check"><span class="hero-check-icon">✓</span> Dépôt à Athènes, IRIS, virement, PayPal ou ZEN</li>
              <li class="hero-check"><span class="hero-check-icon">⚡</span> Équipe joignable 7j/7, de 8h à 22h</li>
            </ul>

            <div class="mt-9">
              <div class="flex flex-wrap gap-2">
                <span class="trust-badge">🌍 15 pays</span>
                <span class="trust-badge">🛡️ Preuve de paiement exigée</span>
                <span class="trust-badge">🔒 Échange suivi sur WhatsApp</span>
                <button type="button" data-wa-contact data-wa-context="Demande d'informations — hero" class="trust-badge hover:bg-white/15 transition-colors cursor-pointer">ℹ️ Demander des informations</button>
              </div>
            </div>
          </div>

          <!-- ── Droite : formulaire complet « SIMULATEUR · SANS ENGAGEMENT » ── -->
          <div class="lg:col-span-3">
            <div class="flex items-center justify-between mb-4 flex-wrap gap-3">
              <span class="section-badge badge-gold">📊 SIMULATEUR · SANS ENGAGEMENT</span>
              <span class="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                <span class="dot-live w-2 h-2 rounded-full bg-emerald-400 inline-block"></span> Taux affiché en direct
              </span>
            </div>
            <div class="glass-sim p-4 md:p-6">
              <div id="converter-container"></div>
            </div>
            <p class="text-center text-[11px] text-blue-200/60 mt-3">Taux affiché avant paiement · Réception dès 5 minutes · Envoi comme retrait, tout est calculé en direct</p>
          </div>

        </div>
      </section>

      <!-- ── Images expliquées · storytelling ── -->
      <section class="py-16 md:py-24 bg-[#100E0B]">
        <div class="max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-10">
          <div class="section-head">
            <span class="section-badge badge-navy">POURQUOI CHREOL EMPIRE</span>
            <h2 class="section-title">L'envoi, <em>comme il se passe vraiment</em></h2>
            <p class="section-sub">Mobile Money, taux, dépôt à Athènes : chaque carte est une étape réelle. Le taux affiché ne change plus ensuite.</p>
          </div>

          <div class="grid md:grid-cols-2 xl:grid-cols-3 gap-6 items-stretch">
            ${[
              {
                src: mtnImg, badge: '⚡ LE PLUS RAPIDE', badgeCls: 'bg-amber-400 text-slate-900',
                title: 'MTN MoMo : le CFA tombe dès 5 minutes',
                text: 'Votre proche reçoit ses FCFA directement sur son compte MTN MoMo au Cameroun — sans se déplacer, sans file d\'attente.',
                cta: 'Envoyer via MTN MoMo →', href: '#converter', gold: true,
              },
              {
                src: orangeImg, badge: '🌍 8+ PAYS', badgeCls: 'bg-orange-500 text-white',
                title: 'Orange Money, partout en Afrique de l\'Ouest',
                text: 'Côte d\'Ivoire, Sénégal, Mali, Burkina Faso, Bénin, Niger, Guinée-Bissau… Un seul envoi, reçu en quelques minutes.',
                cta: 'Voir les pays couverts →', href: 'africa.html', gold: false,
              },
              {
                src: earthImg, badge: '💱 TARIFS CLAIRS', badgeCls: 'bg-blue-700 text-white',
                title: `14 pays, un taux simple : 1 € = ${getSendRate()} FCFA`,
                text: 'Aucun frais caché : 3 € par tranche de 100 €, affichés en direct dans le simulateur — avant même de payer.',
                cta: 'Vérifier dans le simulateur →', href: '#converter', gold: false,
              },
              {
                src: irisImg, badge: '💵 SANS CARTE BANCAIRE ?', badgeCls: 'bg-emerald-600 text-white',
                title: 'Votre carte bancaire fait défaut ?',
                text: 'Déposez en espèces à Athènes (Tenedou 4), ou par IRIS, virement IBAN, PayPal et ZEN. Nous convertissons pour vous.',
                cta: 'Voir comment déposer →', href: '#deposit-methods', gold: false,
              },
              {
                src: paypalImg, badge: '✅ 5 ÉTAPES', badgeCls: 'bg-slate-900 text-amber-300',
                title: 'Besoin de liquidités pour vos proches ?',
                text: 'Montant → bénéficiaire → paiement → preuve sur WhatsApp → réception. Tout se fait depuis cette page, en quelques minutes.',
                cta: 'Commencer maintenant →', href: '#converter', gold: true,
              },
            ].map(s => `
            <article class="group bg-[#1A1713] rounded-[1.75rem] border border-[#4A4338] shadow-lg hover:shadow-2xl hover:-translate-y-1 transition-all duration-300 overflow-hidden flex flex-col">
              <div class="relative overflow-hidden flex-shrink-0 bg-[#1A1713]">
                <img src="${s.src}" alt="${s.title}"
                     class="w-full h-52 object-contain p-4 transition-transform duration-500 group-hover:scale-[1.05]"
                     onerror="this.closest('div').style.display='none'"/>
                <span class="absolute top-3 left-3 text-[10px] font-extrabold tracking-wide px-3 py-1.5 rounded-full shadow ${s.badgeCls}">${s.badge}</span>
              </div>
              <div class="p-6 flex flex-col flex-1">
                <h3 class="text-lg font-extrabold text-[#F3EEE4] tracking-tight">${s.title}</h3>
                <p class="text-sm text-[#B5AD9F] leading-relaxed mt-2 flex-1">${s.text}</p>
                <a href="${s.href}" class="inline-flex items-center gap-1.5 mt-4 font-extrabold text-sm transition-all text-[#C4A46A] hover:text-[#F3EEE4]">
                  ${s.cta}
                  <span class="transition-transform group-hover:translate-x-1">→</span>
                </a>
              </div>
            </article>`).join('')}

            <!-- Carte CTA finale -->
            <article class="summary-panel flex flex-col">
              <div class="p-6 md:p-7 flex flex-col flex-1">
                <span class="summary-badge self-start">🚀 PRÊT EN 1 MINUTE</span>
                <h3 class="text-xl font-extrabold tracking-tight mt-1">Votre proche n'attend que votre envoi</h3>
                <ul class="mt-4 space-y-2.5 text-sm text-blue-100/90 flex-1">
                  <li>✓ Taux affiché : 1 € = ${getSendRate()} FCFA</li>
                  <li>✓ Commission écrite : 3 € / 100 €</li>
                  <li>✓ Réception dès 5 minutes, 7j/7</li>
                  <li>✓ MTN, Orange, Wave, Moov et plus</li>
                </ul>
                <a href="#converter" class="btn-gold w-full mt-6 text-base">💱 Simuler mon transfert</a>
                <button type="button" data-wa-contact data-wa-context="Demande d'informations — carte CTA storytelling"
                   class="inline-flex items-center justify-center gap-2 w-full mt-3 bg-transparent hover:bg-[#C4A46A]/10 border border-[#C4A46A] text-[#F3EEE4] font-semibold py-3 px-6 rounded-xl transition-all active:scale-95 cursor-pointer">
                  ℹ️ Demander des informations
                </button>
              </div>
            </article>
          </div>
        </div>
      </section>


      <div class="guide-line">
      <!-- Comment ça marche — accordion -->
      <details class="guide-col bg-[#100E0B] border-r border-[#4A4338]" id="how-it-works">
        <summary class="cursor-pointer flex justify-between items-center list-none gap-2">
          <h2 class="acc-title">📋 Comment ça marche</h2>
          <span class="acc-arrow">▼</span>
        </summary>
        <div class="pb-10 bg-[#100E0B]">
          <div class="max-w-4xl mx-auto px-4 pt-4">
            <div class="grid grid-cols-1 gap-3">
              ${[
                ['🔢', '1. Montant', 'Entrez le montant EUR ou CFA dans le convertisseur'],
                ['👤', '2. Bénéficiaire', 'Renseignez nom, prénom, numéro et réseau (Orange/MTN)'],
                ['💳', '3. Paiement', 'Choisissez votre mode : Cash, IRIS, Banque, PayPal ou ZEN'],
                ['📸', '4. Preuve', 'Envoyez la capture de votre paiement sur WhatsApp'],
                ['✅', '5. Validation', 'On confirme sur WhatsApp — réception dès 5 minutes'],
              ].map(([icon, title, desc]) => `
                <div class="bg-[#1A1713] rounded-2xl p-4 shadow text-center border-t-4 border-[#C4A46A] text-[#F3EEE4]">
                  <div class="text-3xl mb-2">${icon}</div>
                  <h3 class="font-bold text-sm mb-1">${title}</h3>
                  <p class="text-gray-500 text-xs">${desc}</p>
                </div>`).join('')}
            </div>
          </div>
        </div>
      </details>

      <!-- Méthodes de dépôt — accordion -->
      <details class="guide-col bg-[#100E0B]" id="deposit-methods">
        <summary class="cursor-pointer flex justify-between items-center list-none gap-2">
          <h2 class="acc-title">📥 Comment déposer l'argent ?</h2>
          <span class="acc-arrow">▼</span>
        </summary>
        <div class="pb-10 bg-[#100E0B]">
          <div class="max-w-6xl mx-auto px-4 pt-4">
            <div class="grid grid-cols-1 gap-4 mb-6">

              <!-- Espèces -->
              <div class="bg-[#1A1713] rounded-2xl shadow-xl overflow-hidden border-2 border-[#4A4338]">
                <div class="bg-[#1A1713] border-b border-[#4A4338] p-4 text-center">
                  <div class="text-5xl mb-2">💵</div>
                  <h3 class="text-xl font-bold text-[#F3EEE4]">En Espèces</h3>
                  <span class="inline-block bg-[#C4A46A]/15 text-[#C4A46A] text-xs px-3 py-1 rounded-full mt-2">Athènes</span>
                </div>
                <div class="p-5">
                  <div class="bg-[#100E0B] border border-[#4A4338] rounded-lg p-3 mb-3">
                    <p class="font-semibold text-[#F3EEE4] text-sm">📍 Tenedou 4 — Restaurant Pakistanais</p>
                    <p class="text-[#B5AD9F] text-xs mt-1">Platia Amerikis, Athènes</p>
                  </div>
                  <ul class="text-sm space-y-1.5 text-[#B5AD9F]">
                    <li class="flex gap-2"><span class="text-[#8EAA88]">✓</span> Sans frais de transaction</li>
                    <li class="flex gap-2"><span class="text-[#8EAA88]">✓</span> Sur rendez-vous</li>
                    <li class="flex gap-2"><span class="text-[#D0894A]">⚠</span> Filmez votre dépôt sur le comptoir</li>
                  </ul>
                </div>
              </div>

              <!-- Orange Money -->
              <div class="bg-[#1A1713] rounded-2xl shadow-xl overflow-hidden border-2 border-[#4A4338]">
                <div class="bg-[#1A1713] border-b border-[#4A4338] p-4 flex items-center gap-3">
                  <img src="${orangeImg}" alt="Orange Money"
                       class="w-14 h-14 object-contain rounded-xl bg-[#F3EEE4] p-1 shadow flex-shrink-0"
                       onerror="this.outerHTML='<div class=\'text-5xl flex-shrink-0\'>🟠</div>'"/>
                  <div>
                    <h3 class="text-xl font-bold text-[#F3EEE4]">Orange Money</h3>
                    <span class="inline-block bg-[#C4A46A]/15 text-[#C4A46A] text-xs px-2 py-0.5 rounded-full mt-1">Populaire</span>
                  </div>
                </div>
                <div class="p-5">
                  <div class="bg-[#100E0B] border border-[#4A4338] rounded-lg p-3 mb-3">
                    <code class="text-sm font-mono text-[#F3EEE4] break-all">#150*14*518554*692251299*MONTANT#</code>
                  </div>
                  <ul class="text-sm space-y-1.5 text-[#B5AD9F]">
                    <li class="flex gap-2"><span class="text-[#8EAA88]">✓</span> Traitement instantané</li>
                    <li class="flex gap-2"><span class="text-[#8EAA88]">✓</span> Traitement de 8h à 22h, 7j/7</li>
                    <li class="flex gap-2"><span class="text-[#8EAA88]">✓</span> Frais Orange à votre charge</li>
                  </ul>
                </div>
              </div>

              <!-- MTN -->
              <div class="bg-[#1A1713] rounded-2xl shadow-xl overflow-hidden border-2 border-[#4A4338]">
                <div class="bg-[#1A1713] border-b border-[#4A4338] p-4 flex items-center gap-3">
                  <img src="${mtnImg}" alt="MTN MoMo"
                       class="w-14 h-14 object-contain rounded-xl bg-[#F3EEE4] p-1 shadow flex-shrink-0"
                       onerror="this.outerHTML='<div class=\'text-5xl flex-shrink-0\'>🟡</div>'"/>
                  <div>
                    <h3 class="text-xl font-bold text-[#F3EEE4]">MTN MoMo</h3>
                    <span class="inline-block bg-[#C4A46A]/15 text-[#C4A46A] text-xs px-2 py-0.5 rounded-full mt-1">Recommandé ⚡</span>
                  </div>
                </div>
                <div class="p-5">
                  <div class="bg-[#100E0B] border border-[#4A4338] rounded-lg p-3 mb-3">
                    <code class="text-sm font-mono text-[#F3EEE4] break-all">*126*14*672416141*MONTANT#</code>
                  </div>
                  <ul class="text-sm space-y-1.5 text-[#B5AD9F]">
                    <li class="flex gap-2"><span class="text-[#8EAA88]">✓</span> Traitement instantané</li>
                    <li class="flex gap-2"><span class="text-[#8EAA88]">✓</span> Traitement de 8h à 22h, 7j/7</li>
                    <li class="flex gap-2"><span class="text-[#8EAA88]">✓</span> Frais MTN à votre charge</li>
                  </ul>
                </div>
              </div>
            </div>

            <div class="bg-[#1A1713] rounded-2xl shadow-lg p-5 border border-[#4A4338]">
              <h3 class="text-lg font-bold mb-4 text-center">🏦 Autres méthodes</h3>
              <div class="grid md:grid-cols-3 gap-4">
                <div class="flex items-center gap-3 p-3 bg-[#100E0B] border border-[#4A4338] rounded-lg">
                  <div class="bg-[#1A1713] p-2 rounded text-xl">📲</div>
                  <div><p class="font-semibold text-[#F3EEE4] text-sm">IRIS / Virement Bancaire</p><p class="text-xs text-[#B5AD9F]">Disponible via le convertisseur</p></div>
                </div>
                <div class="flex items-center gap-3 p-3 bg-[#100E0B] border border-[#4A4338] rounded-lg">
                  <div class="bg-[#1A1713] p-2 rounded text-xl">🅿️</div>
                  <div><p class="font-semibold text-[#F3EEE4] text-sm">PayPal</p><p class="text-xs text-[#B5AD9F]">larambambo@gmail.com</p></div>
                </div>
                <div class="flex items-center gap-3 p-3 bg-[#100E0B] border border-[#4A4338] rounded-lg">
                  <div class="bg-[#1A1713] p-2 rounded text-xl">🌐</div>
                  <div><p class="font-semibold text-[#F3EEE4] text-sm">ZEN International</p><p class="text-xs text-[#B5AD9F]">IBAN LT08 — SEPA Europe</p></div>
                </div>
              </div>
            </div>

            <div class="mt-6 bg-[#1A1713] border-l-4 border-[#D0894A] p-5 rounded-r-lg">
              <h4 class="font-bold text-[#D0894A] mb-2">⚠️ Conseils de sécurité</h4>
              <ul class="text-sm text-[#B5AD9F] space-y-1">
                <li>• Dépôt espèces : <strong>filmez toujours votre dépôt</strong></li>
                <li>• Mobile Money : <strong>conservez le reçu</strong> jusqu'à confirmation</li>
                <li>• Envoyez la preuve sur WhatsApp : <strong>+30 697 359 8677</strong></li>
              </ul>
            </div>
          </div>
        </div>
      </details>
      </div>

    </main>

      <!-- Section Autres Pays — CTA Africa -->
      <section class="py-14 hero-empire text-white">
        <div class="max-w-4xl mx-auto px-4 text-center">
          <div class="text-5xl mb-4">🌍</div>
          <h2 class="text-2xl md:text-3xl font-bold mb-3">Vous envoyez dans un autre pays africain ?</h2>
          <p class="text-blue-100/90 text-sm md:text-base mb-3 max-w-xl mx-auto">
            Notre service couvre <strong>14 pays africains</strong> — Côte d'Ivoire, Sénégal, Mali, Burkina Faso,
            Bénin, Niger, Togo, Guinée-Bissau, Gabon, Congo-Kinshasa, Nigeria, Ghana et plus.
          </p>
          <p class="text-blue-200/70 text-xs mb-8">
            MTN · Orange · Wave · Moov · Airtel · Vodacom · Glo · AirtelTigo · Togocom disponibles
          </p>
          <div class="flex flex-col sm:flex-row gap-4 justify-center">
            <a href="africa.html"
               class="inline-flex items-center justify-center gap-2 btn-gold text-base px-8 py-3">
              🌍 Voir tous les pays Africa →
            </a>
              <button type="button" data-wa-contact data-wa-context="Envoi vers un autre pays africain"
                      class="inline-flex items-center justify-center gap-2 bg-transparent hover:bg-[#C4A46A]/10
                             text-[#F3EEE4] font-semibold py-3 px-8 rounded-xl transition-all text-sm border border-[#C4A46A] cursor-pointer">
              <svg class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004c-1.775 0-3.548-.534-5.058-1.597l-.22-.155-2.33.61.62-2.27-.148-.236c-.99-1.577-1.514-3.397-1.514-5.268 0-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
              Nous contacter
              </button>
          </div>
        </div>
      </section>

    <section class="faq-line-wrap" id="faq">
      <div class="max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-10">
        <h2 class="acc-title mb-5">❓ Questions fréquentes</h2>
        <div class="faq-line">
          ${[
            [
              ['01', 'Quels sont les frais ?', '3 € par tranche de 100 €. Exemples : 50 € → 3 €, 150 € → 6 €, 500 € → 15 €.'],
              ['02', 'Quel est le délai ?', 'Dès 5 minutes après vérification de la preuve de paiement. L\'équipe répond 7j/7, de 8h à 22h.'],
            ],
            [
              ['03', 'Quels montants ?', 'Minimum 10 €, maximum 5 000 € par transaction. Au-delà, écrivez-nous sur WhatsApp.'],
              ['04', 'Vers quels pays ?', 'Cameroun sur cette page, et 14 autres pays via Africa : Mobile Money selon l\'opérateur local.'],
            ],
            [
              ['05', 'Comment payer ?', 'Cinq modes : espèces à Athènes, IRIS, virement IBAN, PayPal, ZEN International.'],
              ['06', 'Mauvais numéro ?', 'Vérifiez le numéro avant d\'envoyer. Une fois le transfert parti, il ne peut pas être remboursé.'],
            ],
          ].map(col => `
            <div class="faq-col">
              ${col.map(([n, q, a]) => `
                <article>
                  <h3><span>${n}</span> ${q}</h3>
                  <p>${a}</p>
                </article>`).join('')}
            </div>`).join('')}
        </div>
      </div>
    </section>

    ${Layout.getFooter()}

    <style>
      details[open] > summary .acc-arrow { transform: rotate(180deg); }
      details > summary .acc-arrow { transition: transform 0.3s; }
      details > summary { outline: none; }
      details > summary::-webkit-details-marker { display: none; }
    </style>
  `;

  // FAQ structurée (JSON-LD) une fois le DOM rendu
  import('@/services/seo').then(m => m.SEOService.addFAQStructuredData());

  const converterEl = document.querySelector('#converter-container');
  const converter = converterEl ? new Converter(converterEl as HTMLElement) : null;

  Layout.bindMobileMenu();
  initEmpireHero(converter);

  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', (e) => {
      e.preventDefault();
      const target = document.querySelector((anchor as HTMLAnchorElement).hash);
      target?.scrollIntoView({ behavior: 'smooth' });
      document.querySelector('#mobile-menu')?.classList.add('hidden');
    });
  });

  new FloatingWhatsApp({
    phone: '306973598677',
    defaultText: '🔄 Bonjour, je souhaite effectuer un change EUR/CFA. Pouvez-vous m\'aider ?',
  }).mount();
});

/** Terre nocturne : un pays choisi ouvre le formulaire d'envoi ou de retrait. */
function initEmpireHero(converter: Converter | null): void {
  const host = document.querySelector('#hero-globe') as HTMLElement | null;
  if (!host) return;
  new HeroGlobe(host, (place: GlobePlace, flow: FlowDir) => {
    const send = flow === 'send';
    const europe = new Set(['GR', 'FR', 'BE', 'CH', 'FI', 'LT']);
    if (send && place.code !== 'CM' && !europe.has(place.code)) {
      window.location.href = `africa.html?pays=${place.code}`;
      return;
    }
    converter?.focusDestination({ name: place.name, city: place.city }, send ? 'EUR_TO_CFA' : 'CFA_TO_EUR');
  });
}
