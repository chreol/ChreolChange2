// src/components/Layout.ts
import logoImg from '@/../assets/Logo_Chreol_Empire_revue-removebg-preview.png';
import { getSendRate, getWithdrawalRate } from '@/services/dailyRates';
import { flagImg } from '@/utils/flags';

export type ActivePage = 'home' | 'africa' | 'services' | 'b2b' | 'client' | 'commande' | 'baume';

const WA_PATH = `M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004c-1.775 0-3.548-.534-5.058-1.597l-.22-.155-2.33.61.62-2.27-.148-.236c-.99-1.577-1.514-3.397-1.514-5.268 0-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z`;

const waSvg = (cls: string) =>
  `<svg class="${cls}" fill="currentColor" viewBox="0 0 24 24"><path d="${WA_PATH}"/></svg>`;

export class Layout {
  static getHeader(active: ActivePage = 'home'): string {
    const link = (href: string, label: string, page: ActivePage) =>
      `<a href="${href}" class="font-semibold text-sm whitespace-nowrap rounded-full px-3.5 py-1.5 transition-all ${
        active === page
          ? 'text-amber-300 bg-amber-400/15 border border-amber-400/40 shadow-[0_0_18px_-4px_rgba(251,191,36,0.55)]'
          : 'text-blue-100/80 border border-transparent hover:text-white hover:bg-white/10'
      }">${label}</a>`;

    const mlink = (href: string, label: string, page: ActivePage) =>
      `<a href="${href}" class="px-3.5 py-2 rounded-full text-sm transition-all ${
        active === page
          ? 'text-amber-300 font-bold bg-amber-400/15 border border-amber-400/40'
          : 'text-blue-100/85 hover:bg-white/10 hover:text-white border border-transparent'
      }">${label}</a>`;

    const commandeActive = active === 'commande';
    const commandeLinkClass = commandeActive
      ? 'bg-amber-400/20 border-amber-400/70'
      : 'border-amber-400/45 hover:bg-amber-400/15';

    return `
      <header class="bg-[#100E0B]/95 backdrop-blur-xl shadow-[0_12px_44px_-12px_rgba(0,0,0,0.75)] sticky top-0 z-30 border-b border-[#4A4338]">
        <div class="max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-10 py-3">
          <div class="flex items-center gap-2 xl:gap-3 min-w-0">

            <a href="index.html" class="flex items-center gap-2.5 group shrink-0">
              <img src="${logoImg}" alt="CHREOL EMPIRE"
                   class="w-10 h-10 object-contain rounded-full bg-white/5 ring-1 ring-amber-400/50 p-0.5 shadow-[0_0_16px_-2px_rgba(251,191,36,0.6)]"
                   onerror="this.outerHTML='<span class=\'text-2xl\'>🔄</span>'"/>
              <span class="text-lg xl:text-xl 2xl:text-2xl font-bold text-[#F3EEE4] group-hover:text-[#C4A46A] transition-colors tracking-tight whitespace-nowrap">
                CHREOL <span class="text-[#C4A46A] group-hover:text-[#F3EEE4] transition-colors">EMPIRE</span>
              </span>
            </a>

            <nav class="hidden lg:flex items-center gap-1 xl:gap-2 shrink-0">
              ${link('index.html', 'Accueil', 'home')}
              ${link('services.html', 'Services', 'services')}
              ${link('baumes.html', 'Baumes', 'baume')}
            </nav>

            <!-- Barre de recherche globale -->
            <div class="hidden 2xl:block relative w-44 2xl:w-56 min-w-0">
              <input
                id="global-site-search"
                type="search"
                placeholder="🔍 Rechercher pays, tarif, CMD-..."
                autocomplete="off"
                class="w-full rounded-full border border-[#4A4338] bg-[#1A1713] px-3.5 py-1.5 text-xs text-[#F3EEE4] placeholder-[#B5AD9F] focus:border-[#C4A46A] focus:bg-[#100E0B] focus:outline-none"
              />
              <div id="global-search-results" class="hidden absolute left-0 right-0 mt-1.5 rounded-xl border border-[#4A4338] bg-[#1A1713]/98 backdrop-blur-xl shadow-2xl overflow-hidden z-50"></div>
            </div>

            <div class="flex items-center gap-2 ml-auto shrink-0">
              <div class="nav-dropdown relative hidden lg:block" id="nav-commande">
                <div class="inline-flex items-center rounded-lg border text-amber-300 transition-all ${commandeLinkClass}">
                  <a href="commande.html" class="inline-flex items-center gap-1.5 text-xs font-extrabold whitespace-nowrap pl-3 pr-1 py-2">
                    🛒 Commander
                  </a>
                  <button type="button" id="nav-commande-toggle" class="nav-dropdown-caret pr-2 pl-0.5 py-2 text-amber-300"
                          aria-expanded="false" aria-haspopup="true" aria-controls="nav-commande-menu" aria-label="Sous-menu Commander">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7"/>
                    </svg>
                  </button>
                </div>
                <div id="nav-commande-menu" class="nav-dropdown-menu hidden absolute right-0 top-full pt-1.5 z-50 min-w-[12.5rem]" role="menu">
                  <div class="nav-dropdown-panel rounded-xl overflow-hidden py-1">
                    <a href="commande.html#africa" role="menuitem" class="block px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-400/10">🌍 Transfert Africa</a>
                  </div>
                </div>
              </div>
              <a href="client.html" class="hidden lg:inline-flex items-center gap-1.5 text-xs font-extrabold whitespace-nowrap rounded-lg px-3 py-2 border border-amber-400/45 text-amber-300 hover:bg-amber-400/15 transition-all">
                👤 Espace Client
              </a>
              <a href="${active === 'home' ? '#converter-container' : 'index.html#converter'}"
                 class="sim-cta hidden xl:inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap text-[#100E0B] px-3.5 py-2 rounded-lg shadow transition-all active:scale-95"
                 style="background:#C4A46A">
                💱 Simuler un transfert
              </a>
              <button type="button" data-wa-contact data-wa-context="Contact général depuis le header"
                      class="hidden xl:flex items-center gap-1.5 whitespace-nowrap border border-[#C4A46A] bg-transparent text-[#F3EEE4] hover:bg-[#C4A46A]/10 text-xs font-bold py-2 px-3.5 rounded-full transition-all">
                ${waSvg('w-4 h-4')} Contactez-nous
              </button>
              <button type="button" data-wa-contact data-wa-context="Contact général depuis le header" class="xl:hidden text-[#8EAA88] p-1.5" aria-label="Nous contacter sur WhatsApp">
                ${waSvg('w-6 h-6')}
              </button>
              <button id="mobile-menu-btn" class="lg:hidden p-1.5 text-gray-300 hover:text-white">
                <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/>
                </svg>
              </button>
            </div>
          </div>

          <div id="mobile-menu" class="hidden lg:hidden mt-3 pb-3 border-t border-white/10">
            <nav class="flex flex-col space-y-1 pt-3">
              ${mlink('index.html', 'Accueil', 'home')}
              ${mlink('services.html', '🛎 Services', 'services')}
              ${mlink('baumes.html', '🧴 Baumes 5 €', 'baume')}
              <div class="nav-commande-mobile">
                <div class="flex items-center gap-1">
                  ${mlink('commande.html', '🛒 Commander', 'commande')}
                  <button type="button" id="mobile-commande-toggle" class="px-2 py-2 rounded-full text-amber-300 hover:bg-amber-400/15"
                          aria-expanded="false" aria-controls="mobile-commande-submenu" aria-label="Sous-menu Commander">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7"/>
                    </svg>
                  </button>
                </div>
                <div id="mobile-commande-submenu" class="hidden pl-4 pt-1">
                  <a href="commande.html#africa" class="block px-3.5 py-2 rounded-full text-sm text-amber-300 hover:bg-amber-400/10">🌍 Transfert Africa</a>
                </div>
              </div>
              ${mlink('client.html', '👤 Espace Client', 'client')}
              ${mlink('africa.html', '🌍 Afrique (14 pays)', 'africa')}
              <div class="px-2 py-1.5">
                <input
                  id="global-site-search-mobile"
                  type="search"
                  placeholder="🔍 Rechercher pays, tarif, CMD-..."
                  class="w-full rounded-full border border-[#4A4338] bg-[#1A1713] px-3.5 py-2 text-xs text-[#F3EEE4] placeholder-[#B5AD9F] focus:border-[#C4A46A] focus:outline-none"
                />
              </div>
              <a href="index.html#converter" class="px-3 py-2 rounded transition-colors text-amber-400 font-bold hover:bg-white/10">💱 Simuler un transfert</a>
              <button type="button" data-wa-contact data-wa-context="Assistance WhatsApp (menu mobile)"
                      class="px-3.5 py-2 rounded-full text-sm text-[#F3EEE4] font-bold hover:bg-[#C4A46A]/10 border border-[#C4A46A] text-left transition-all">
                📞 WhatsApp — Écrire au staff
              </button>
            </nav>
          </div>
        </div>
        <div class="h-[2px] bg-gradient-to-r from-transparent via-amber-400/80 to-transparent"></div>
        <a href="${active === 'home' ? '#converter-container' : 'index.html#converter'}" class="sim-cta sim-jump-bar">
          💱 Simuler un transfert
        </a>
      </header>`;
  }

  static getMarquee(): string {
    const countries: { code: string; name: string }[] = [
      { code: 'ci', name: "Côte d'Ivoire" },
      { code: 'sn', name: 'Sénégal' },
      { code: 'ml', name: 'Mali' },
      { code: 'bf', name: 'Burkina Faso' },
      { code: 'bj', name: 'Bénin' },
      { code: 'ne', name: 'Niger' },
      { code: 'gq', name: 'Guinée Éq.' },
      { code: 'gw', name: 'Guinée-Bissau' },
      { code: 'tg', name: 'Togo' },
      { code: 'ga', name: 'Gabon' },
      { code: 'cg', name: 'Congo-Brazza' },
      { code: 'cd', name: 'Kinshasa' },
      { code: 'ng', name: 'Nigeria' },
      { code: 'gh', name: 'Ghana' },
    ];
    const countryItems = countries
      .map(
        (c) =>
          `<span class="marquee-country font-semibold text-blue-100">${flagImg(c.code, c.name, 'banner', 'eager')}<span>${c.name}</span></span><span class="text-white/25">•</span>`,
      )
      .join('');
    const content = () => `
      <div class="flex items-center gap-8 mx-8">
        <span class="flex items-center gap-2 font-bold"><span class="text-[#C4A46A]">💶</span> EUR→CFA: <span class="text-[#C4A46A]"><span data-rate="send">${getSendRate()}</span> F</span></span>
        <span class="flex items-center gap-2 font-bold"><span class="text-[#C4A46A]">🌍</span> CFA→EUR: <span class="text-[#C4A46A]"><span data-rate="withdrawal">${getWithdrawalRate()}</span> F</span></span>
        <span class="flex items-center gap-2"><span class="text-[#8EAA88]">✓</span> Réception dès 5 min</span>
        <span class="flex items-center gap-2"><span class="text-blue-400">📱</span> 7j/7 · 8h–22h</span>
        <span class="text-white/25 font-bold">•</span>
        <span class="font-bold text-amber-300 tracking-wide">PAYS COUVERTS :</span>
        <span class="marquee-country font-semibold text-blue-100">${flagImg('cm', 'Cameroun', 'banner', 'eager')}<span>Cameroun</span></span><span class="text-white/25">•</span>
        ${countryItems}
        <span class="marquee-country font-bold text-amber-300">${flagImg('gr', 'Grèce', 'banner', 'eager')}<span>Grèce — Athènes</span></span>
      </div>`;
    return `
      <div class="site-marquee bg-[#1A1713] text-[#F3EEE4] py-3 overflow-hidden border-y border-[#4A4338]">
        <div class="site-marquee-track flex whitespace-nowrap">
          ${content()}${content()}
        </div>
      </div>`;
  }

  static getFooter(): string {
    return `
      <footer class="bg-[#100E0B] text-[#B5AD9F] py-14 border-t border-[#4A4338]">
        <div class="max-w-7xl mx-auto px-4">
          <div class="grid md:grid-cols-2 lg:grid-cols-4 gap-8 mb-10">

            <!-- À propos -->
            <div>
              <div class="flex items-center gap-3 mb-3">
                <img src="${logoImg}" alt="CHREOL EMPIRE"
                     class="w-12 h-12 object-contain rounded-full bg-gray-800 p-1"
                     onerror="this.style.display='none'"/>
                <h3 class="text-white font-bold text-lg">CHREOL EMPIRE</h3>
              </div>
              <p class="text-sm text-gray-400 leading-relaxed mb-4">
                Service de change EUR/FCFA rapide, sécurisé et fiable.<br/>
                Transferts Grèce ↔ Afrique — 7j/7, de 8h à 22h.
              </p>
              <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                <a href="index.html" class="hover:text-white transition-colors">🏠 Accueil</a>
                <span class="text-gray-700">·</span>
                <a href="africa.html" class="hover:text-white transition-colors">🌍 Africa</a>
                <span class="text-gray-700">·</span>
                <a href="services.html" class="hover:text-white transition-colors">🛎 Services</a>
                <span class="text-gray-700">·</span>
                <a href="baumes.html" class="hover:text-white transition-colors">🧴 Baumes</a>
              </div>
            </div>

            <!-- Horaires -->
            <div>
              <h3 class="text-white font-bold text-lg mb-4">⏰ Disponibilité</h3>
              <ul class="space-y-2 text-sm text-gray-400">
                <li class="flex items-center gap-2">
                  <svg class="w-4 h-4 text-blue-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/>
                  </svg>
                  7j/7 — 8h à 22h
                </li>
                <li class="text-xs text-gray-500 mt-2">Réception dès 5 min<br/>après confirmation de paiement</li>
                <li class="mt-3">
                  <span class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Taux du moment</span>
                </li>
                <li class="bg-[#1A1713] border border-[#4A4338] rounded-lg px-3 py-2 text-xs space-y-1 mt-1">
                  <div class="flex justify-between"><span class="text-gray-400">EUR → FCFA</span><span class="text-amber-400 font-bold"><span data-rate="send">${getSendRate()}</span> FCFA/€</span></div>
                  <div class="flex justify-between"><span class="text-gray-400">FCFA → EUR</span><span class="text-[#8EAA88] font-bold"><span data-rate="withdrawal">${getWithdrawalRate()}</span> FCFA/€</span></div>
                </li>
              </ul>
            </div>

            <!-- Agence Grèce -->
            <div>
              <h3 class="text-white font-bold text-lg mb-4">🇬🇷 CHREOL EMPIRE ATHÈNES</h3>
              <div class="text-sm text-gray-400 space-y-2">
                <p class="text-gray-300 font-medium">Point de change — Athènes</p>
                <p class="text-xs text-gray-500">Dépôt et retrait au point de change CHREOL EMPIRE.</p>
                <p class="flex items-start gap-2">
                  <span class="text-lg flex-shrink-0">📍</span>
                  <span>Repère : Restaurant Pakistanais – Tenedou 4,<br/>Platia Amerikis, 11252,<br/>Athènes, GRÈCE</span>
                </p>
                <button type="button" data-wa-contact data-wa-context="Agence d'Athènes — point de change"
                        class="flex items-center gap-2 hover:text-[#F3EEE4] transition-colors font-semibold text-[#8EAA88]">
                  ${waSvg('w-4 h-4 text-[#8EAA88] flex-shrink-0')}
                  <span>+30 697 359 8677</span>
                </button>
                <p class="flex items-start gap-2 text-xs text-gray-500">
                  <span>💬</span>
                  <span>Merci de privilégier les messages écrits.</span>
                </p>
              </div>
            </div>

            <!-- Agence Cameroun : Yaoundé (principal) + Douala (annexe) -->
            <div>
              <h3 class="text-white font-bold text-lg mb-4">🇨🇲 CHREOL EMPIRE CAMEROUN</h3>
              <div class="text-sm text-gray-400 space-y-3">
                <div>
                  <p class="text-gray-200 font-semibold">📍 Yaoundé — Bureau principal</p>
                  <p class="mt-1 ml-6">Ekier, dernier poteau<br/>Yaoundé, Cameroun</p>
                  <button type="button" data-wa-contact data-wa-context="Yaoundé — bureau principal (Ekier dernier poteau)"
                          class="flex items-center gap-2 hover:text-[#F3EEE4] transition-colors mt-2 ml-6 font-semibold text-[#8EAA88]">
                    ${waSvg('w-4 h-4 text-[#8EAA88] flex-shrink-0')}
                    <span>+237 697 657 734</span>
                  </button>
                </div>
                <div class="border-t border-[#4A4338] pt-3">
                  <p class="text-gray-400 font-semibold">🏢 Annexe — Douala</p>
                  <p class="mt-1 ml-6">Vallée 3 Boutiques – Deido,<br/>Douala, Cameroun</p>
                  <button type="button" data-wa-contact data-wa-context="Douala — annexe (Vallée 3 Boutiques, Deido)"
                          class="flex items-center gap-2 hover:text-[#F3EEE4] transition-colors mt-2 ml-6 font-semibold text-[#8EAA88]">
                    ${waSvg('w-4 h-4 text-[#8EAA88] flex-shrink-0')}
                    <span>+237 697 657 734</span>
                  </button>
                  <p class="flex items-start gap-2 text-xs text-gray-500 mt-2 ml-6">
                    <span>⚠️</span>
                    <span>Annexe : merci de prendre RDV avant de vous déplacer.</span>
                  </p>
                </div>
              </div>
            </div>

          </div>

          <div class="border-t border-[#4A4338] pt-8 flex flex-col md:flex-row justify-between items-center gap-4">
            <p class="text-sm text-gray-500">© 2026 CHREOL EMPIRE — Tous droits réservés</p>
            <div class="flex gap-6 text-sm">
              <button type="button" data-legal="mentions" class="text-gray-400 hover:text-amber-300 transition-colors">Mentions légales</button>
              <button type="button" data-legal="privacy" class="text-gray-400 hover:text-amber-300 transition-colors">Confidentialité</button>
            </div>
          </div>
        </div>
      </footer>`;
  }

  static bindMobileMenu(): void {
    const btn = document.querySelector('#mobile-menu-btn');
    const menu = document.querySelector('#mobile-menu');
    if (btn && menu) {
      btn.addEventListener('click', () => menu.classList.toggle('hidden'));
    }
    Layout.bindCommandeNav();

    const form = document.querySelector('#converter-container');
    const jumps = document.querySelectorAll('.sim-cta');
    if (form && jumps.length) {
      const hide = (on: boolean) => jumps.forEach(el => el.classList.toggle('is-hidden', on));
      const observer = new IntersectionObserver(([entry]) => {
        hide(entry.isIntersecting && entry.intersectionRatio >= 0.28);
      }, { threshold: [0, 0.28, 0.5] });
      observer.observe(form);
    }
    Layout.bindLegal();
    Layout.bindGlobalSearch();
    document.body.classList.add('public-chrome');
    Layout.bindFloatingSafeArea();
  }

  static bindFloatingSafeArea(): void {
    const footer = document.querySelector('footer');
    if (footer) {
      const observer = new IntersectionObserver(([entry]) => {
        document.body.classList.toggle('near-footer', entry.isIntersecting);
      }, { threshold: 0.08 });
      observer.observe(footer);
    }
    const syncScroll = () => {
      document.body.classList.toggle('scrolled-away', window.pageYOffset > 90);
    };
    window.addEventListener('scroll', syncScroll, { passive: true });
    syncScroll();
  }

  static bindCommandeNav(): void {
    const desktopWrap = document.querySelector<HTMLElement>('#nav-commande');
    const desktopToggle = document.querySelector<HTMLButtonElement>('#nav-commande-toggle');
    const desktopMenu = document.querySelector<HTMLElement>('#nav-commande-menu');
    const setDesktopOpen = (open: boolean) => {
      if (!desktopMenu || !desktopToggle) return;
      desktopMenu.classList.toggle('hidden', !open);
      desktopToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      desktopWrap?.classList.toggle('is-open', open);
    };
    if (desktopWrap && desktopToggle && desktopMenu) {
      desktopToggle.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setDesktopOpen(desktopMenu.classList.contains('hidden'));
      });
      desktopWrap.addEventListener('mouseenter', () => setDesktopOpen(true));
      desktopWrap.addEventListener('mouseleave', () => setDesktopOpen(false));
      document.addEventListener('click', (e) => {
        if (!desktopWrap.contains(e.target as Node)) setDesktopOpen(false);
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') setDesktopOpen(false);
      });
    }

    const mobileToggle = document.querySelector<HTMLButtonElement>('#mobile-commande-toggle');
    const mobileSub = document.querySelector<HTMLElement>('#mobile-commande-submenu');
    if (mobileToggle && mobileSub) {
      mobileToggle.addEventListener('click', () => {
        const open = mobileSub.classList.contains('hidden');
        mobileSub.classList.toggle('hidden', !open);
        mobileToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }
  }

  static bindGlobalSearch(): void {
    const items = [
      { title: '🛒 Passer une commande', keywords: 'commande commander suivi', url: 'commande.html' },
      { title: '👤 Espace Client', keywords: 'client compte google fidelite', url: 'client.html' },
      { title: `💱 Simulateur Envoi EUR → FCFA (1 € = ${getSendRate()} FCFA)`, keywords: 'simuler envoi euro fcfa mobile money orange mtn wave', url: 'index.html#converter' },
      { title: `🌍 Retrait Mobile Money (${getWithdrawalRate()} FCFA = 1 €)`, keywords: 'retrait cfa euro momo orange mtn', url: 'index.html#converter' },
      { title: '📱 Envoi Mobile Money', keywords: 'envoi momo mobile money orange mtn wave', url: 'mobile-money.html?mode=envoi' },
      { title: '📲 Retrait Mobile Money', keywords: 'retrait momo mobile money', url: 'mobile-money.html?mode=retrait' },
      { title: '💳 Envoi PayPal', keywords: 'envoi paypal', url: 'paypal.html?mode=envoi' },
      { title: '💳 Retrait PayPal', keywords: 'retrait paypal', url: 'paypal.html?mode=retrait' },
      { title: '🏦 Envoi Virement Bancaire', keywords: 'envoi virement iban sepa', url: 'virement.html?mode=envoi' },
      { title: '🏦 Retrait Virement Bancaire', keywords: 'retrait virement', url: 'virement.html?mode=retrait' },
      { title: '🇨🇲 Cameroun · Douala · Yaoundé', keywords: 'cameroun douala yaounde mtn orange', url: 'africa.html' },
      { title: '🌍 Tous les pays couverts (15+ pays Afrique)', keywords: 'senegal cote ivoire mali burkina benin togo niger gabon congo', url: 'africa.html' },
      { title: '💰 Tarifs & Commissions (3 € / 100 €)', keywords: 'tarif commission frais virement paypal', url: 'services.html#tarifs' },
      { title: '🛎 Services digitaux', keywords: 'services flyers cv billet avion transactions', url: 'services.html' },
      { title: '🧴 Baumes · François ou Leon · 5 €', keywords: 'baume baumes francois leon 5 euro produit', url: 'baumes.html' },
    ];

    const input = document.querySelector<HTMLInputElement>('#global-site-search');
    const box = document.querySelector<HTMLElement>('#global-search-results');
    if (input && box) {
      input.addEventListener('input', () => {
        const q = input.value.trim().toLowerCase();
        if (!q) {
          box.classList.add('hidden');
          box.innerHTML = '';
          return;
        }
        const isOrderQuery = q.startsWith('cmd-') || q.startsWith('cet-') || q.startsWith('ret-') || q.startsWith('bau-');
        const matches = items.filter(
          (i) => i.title.toLowerCase().includes(q) || i.keywords.includes(q)
        );

        const rowsHtml: string[] = [];
        if (isOrderQuery) {
          rowsHtml.push(
            `<a href="commande.html?order=${encodeURIComponent(input.value.trim().toUpperCase())}" class="block px-3.5 py-2.5 text-xs font-bold text-amber-300 hover:bg-white/10 border-b border-white/10">🔍 Suivre la commande "${input.value.trim().toUpperCase()}" →</a>`
          );
        }
        for (const m of matches.slice(0, 5)) {
          rowsHtml.push(
            `<a href="${m.url}" class="block px-3.5 py-2 text-xs text-blue-100 hover:bg-white/10 border-b border-white/5">${m.title}</a>`
          );
        }
        if (rowsHtml.length === 0) {
          rowsHtml.push(
            `<a href="commande.html?order=${encodeURIComponent(input.value.trim())}" class="block px-3.5 py-2.5 text-xs text-blue-200 hover:bg-white/10">Rechercher la commande "${input.value.trim()}" →</a>`
          );
        }
        box.innerHTML = rowsHtml.join('');
        box.classList.remove('hidden');
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && input.value.trim()) {
          const first = box.querySelector<HTMLAnchorElement>('a');
          if (first) window.location.href = first.href;
        }
      });

      document.addEventListener('click', (e) => {
        if (!box.contains(e.target as Node) && e.target !== input) {
          box.classList.add('hidden');
        }
      });
    }

    const mobInput = document.querySelector<HTMLInputElement>('#global-site-search-mobile');
    mobInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const q = mobInput.value.trim();
        if (!q) return;
        if (q.toUpperCase().startsWith('CMD-')) {
          window.location.href = `commande.html?order=${encodeURIComponent(q.toUpperCase())}`;
        } else {
          window.location.href = 'client.html';
        }
      }
    });
  }

  static bindLegal(): void {
    if (document.getElementById('legal-dialog')) return;
    const root = document.createElement('div');
    root.id = 'legal-dialog';
    root.className = 'legal-dialog';
    root.hidden = true;
    root.innerHTML = `
      <div class="legal-card" role="dialog" aria-modal="true" aria-labelledby="legal-title">
        <button type="button" class="legal-close" data-legal-close aria-label="Fermer">Fermer ×</button>
        <p class="legal-kicker">CHREOL EMPIRE</p>
        <h2 id="legal-title"></h2>
        <div id="legal-body"></div>
      </div>`;
    document.body.appendChild(root);
    const title = root.querySelector('#legal-title') as HTMLElement;
    const body = root.querySelector('#legal-body') as HTMLElement;
    const open = (kind: string) => {
      const page = kind === 'privacy' ? privacy() : mentions();
      title.textContent = page.title;
      body.innerHTML = page.html;
      root.hidden = false;
      document.body.style.overflow = 'hidden';
    };
    const close = () => {
      root.hidden = true;
      document.body.style.overflow = '';
    };
    document.querySelectorAll('[data-legal]').forEach(btn => {
      btn.addEventListener('click', () => open((btn as HTMLElement).dataset.legal || 'mentions'));
    });
    root.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === root || t.closest('[data-legal-close]')) close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !root.hidden) close();
    });
  }
}

function mentions(): { title: string; html: string } {
  return {
    title: 'Mentions légales',
    html: `
      <p>CHREOL EMPIRE propose un service de change EUR / FCFA entre l'Europe et l'Afrique, ainsi que des services annexes (flyers, CV, réservation de vol) sur demande.</p>
      <ul>
        <li>Point de change d'Athènes : Tenedou 4, Platia Amerikis, 11252 Athènes, Grèce. Repère : Restaurant Pakistanais. WhatsApp +30 697 359 8677.</li>
        <li>Bureau de Yaoundé : Ekier, dernier poteau. WhatsApp +237 697 657 734.</li>
        <li>Annexe de Douala : Vallée 3 Boutiques, Deido. Rendez-vous obligatoire avant de s'y rendre.</li>
        <li>Horaires : 7j/7, de 8h à 22h. Réception dès 5 minutes après confirmation de la preuve.</li>
        <li>Taux affichés : 1 € = ${getSendRate()} FCFA à l'envoi, ${getWithdrawalRate()} FCFA = 1 € au retrait. Commission : 3 € par tranche de 100 €.</li>
        <li>Le transfert part seulement après la preuve de paiement. Un numéro de bénéficiaire erroné ne peut pas être remboursé une fois l'argent parti.</li>
        <li>Envois depuis la Grèce, la France, la Belgique, la Suisse, la Finlande et la Lituanie vers les pays africains desservis.</li>
      </ul>`,
  };
}

function privacy(): { title: string; html: string } {
  return {
    title: 'Confidentialité',
    html: `
      <p>Le site permet de créer un compte client pour suivre les commandes et la carte de fidélité.</p>
      <ul>
        <li>Le compte client enregistre le nom, le téléphone, l’email s’il est fourni, et un mot de passe ou un accès Google.</li>
        <li>Le nom, le téléphone, l'IBAN ou le numéro IRIS saisis servent à exécuter le transfert demandé et à retrouver l’historique du compte.</li>
        <li>La demande peut être suivie dans l’espace client et, si besoin, poursuivie par WhatsApp au numéro de CHREOL EMPIRE.</li>
        <li>Ces informations ne sont pas vendues ni cédées à un tiers commercial.</li>
        <li>La preuve de paiement (capture ou photo) est demandée pour vérifier le dépôt avant d'envoyer l'argent.</li>
      </ul>`,
  };
}
