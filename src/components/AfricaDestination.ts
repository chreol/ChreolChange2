// src/components/AfricaDestination.ts
import { AfricaPage } from '@/pages/Africa';
import { flagImg } from '@/utils/flags';

const AFRICA_ZONES: {
  title: string;
  countries: { code: string; flag: string; name: string; currency: string; operators: string }[];
}[] = [
  {
    title: "Afrique de l'Ouest · FCFA (XOF)",
    countries: [
      { code: 'CI', flag: '🇨🇮', name: "Côte d'Ivoire", currency: 'FCFA', operators: 'MTN · Orange · Wave · Moov' },
      { code: 'SN', flag: '🇸🇳', name: 'Sénégal', currency: 'FCFA', operators: 'Orange · Wave · Free' },
      { code: 'ML', flag: '🇲🇱', name: 'Mali', currency: 'FCFA', operators: 'Orange · Moov · Wave' },
      { code: 'BF', flag: '🇧🇫', name: 'Burkina Faso', currency: 'FCFA', operators: 'Orange · Moov · Wave' },
      { code: 'BJ', flag: '🇧🇯', name: 'Bénin', currency: 'FCFA', operators: 'MTN · Moov' },
      { code: 'NE', flag: '🇳🇪', name: 'Niger', currency: 'FCFA', operators: 'Orange · Moov' },
      { code: 'GW', flag: '🇬🇼', name: 'Guinée-Bissau', currency: 'FCFA', operators: 'Orange · MTN' },
      { code: 'TG', flag: '🇹🇬', name: 'Togo', currency: 'FCFA', operators: 'Moov · Togocom' },
    ],
  },
  {
    title: 'Afrique Centrale · FCFA (XAF)',
    countries: [
      { code: 'GQ', flag: '🇬🇶', name: 'Guinée Équatoriale', currency: 'FCFA', operators: 'Orange · Moov' },
      { code: 'CG', flag: '🇨🇬', name: 'Congo-Brazzaville', currency: 'FCFA', operators: 'MTN · Airtel' },
      { code: 'GA', flag: '🇬🇦', name: 'Gabon', currency: 'FCFA', operators: 'Airtel · Moov' },
    ],
  },
  {
    title: 'Autres devises',
    countries: [
      { code: 'CD', flag: '🇨🇩', name: 'Congo-Kinshasa', currency: 'CDF', operators: 'Airtel · Orange · Vodacom' },
      { code: 'NG', flag: '🇳🇬', name: 'Nigeria', currency: 'NGN', operators: 'MTN · Airtel · Glo' },
      { code: 'GH', flag: '🇬🇭', name: 'Ghana', currency: 'GHS', operators: 'MTN · Vodafone · AirtelTigo' },
    ],
  },
];

export class AfricaDestination {
  readonly root: HTMLElement;
  private africaSim: AfricaPage | null = null;
  private initialized = false;
  private selectedCode = '';

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'africa';
    this.root.className =
      'w-full rounded-3xl border border-amber-400/25 bg-[#081229]/85 backdrop-blur-xl shadow-2xl overflow-hidden scroll-mt-24';
  }

  mount(slot: HTMLElement): void {
    if (this.root.parentElement !== slot) slot.appendChild(this.root);
    if (this.initialized) return;
    this.render();
    this.bind();
    this.mountSimulator();
    this.initialized = true;
    this.openFromHash(window.location.hash);
  }

  detach(): void {
    this.root.remove();
  }

  openFromHash(hash: string): void {
    if (hash !== '#africa' && hash !== '#africa-simulator' && hash !== '#africa-simulator-form') return;
    if (hash === '#africa') this.setPanelOpen(true);
    if (hash === '#africa-simulator' || hash === '#africa-simulator-form') {
      this.revealSimulator();
      this.setPanelOpen(false);
    }
    const target =
      hash === '#africa-simulator'
        ? this.root.querySelector<HTMLElement>('#africa-simulator') ?? this.root
        : hash === '#africa-simulator-form'
          ? this.root.querySelector<HTMLElement>('#africa-simulator-form') ?? this.root
          : this.root;
    window.setTimeout(() => {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  }

  private mountSimulator(): void {
    const host = this.root.querySelector<HTMLElement>('#africa-simulator');
    if (!host) return;
    this.africaSim = new AfricaPage(host, { embed: true });
  }

  private setPanelOpen(open: boolean): void {
    const panel = this.root.querySelector<HTMLElement>('#africa-panel');
    const btn = this.root.querySelector<HTMLButtonElement>('#africa-toggle');
    if (!panel || !btn) return;
    panel.classList.toggle('hidden', !open);
    btn.textContent = open ? 'Masquer les pays' : 'Afficher les pays';
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  private revealSimulator(): void {
    const host = this.root.querySelector<HTMLElement>('#africa-simulator');
    host?.classList.remove('hidden');
  }

  private highlightCountry(code: string): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-africa-country]').forEach((el) => {
      const active = el.dataset.africaCountry === code;
      el.classList.toggle('border-amber-400/70', active);
      el.classList.toggle('bg-amber-400/15', active);
      el.classList.toggle('border-white/10', !active);
      el.classList.toggle('bg-[#050d1f]', !active);
    });
  }

  private bind(): void {
    const btn = this.root.querySelector<HTMLButtonElement>('#africa-toggle');
    btn?.addEventListener('click', () => {
      const panel = this.root.querySelector<HTMLElement>('#africa-panel');
      this.setPanelOpen(Boolean(panel?.classList.contains('hidden')));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-africa-country]').forEach((countryBtn) => {
      countryBtn.addEventListener('click', () => {
        const code = countryBtn.dataset.africaCountry;
        if (!code) return;
        this.selectedCode = code;
        this.highlightCountry(code);
        this.revealSimulator();
        this.africaSim?.selectCountry(code);
        this.setPanelOpen(false);
        this.root.querySelector('#africa-simulator-form')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });
  }

  private render(): void {
    this.root.innerHTML = `
      <div class="p-5 sm:p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0">
            <span class="text-[10px] font-extrabold uppercase tracking-widest text-amber-400">Destination</span>
            <h3 class="text-xl font-extrabold text-white leading-tight mt-0.5">🌍 Afrique</h3>
            <p class="text-xs text-blue-100/75 mt-1">14 pays · choisissez une destination pour démarrer le transfert guidé.</p>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" data-wa-contact data-wa-context="Question sur une destination africaine"
                    class="px-3 py-2 rounded-xl bg-[#25D366]/20 border border-[#25D366]/50 text-[#25D366] hover:bg-[#25D366]/30 font-extrabold text-xs cursor-pointer">
              💬 Infos
            </button>
            <button type="button" id="africa-toggle" aria-expanded="false" aria-controls="africa-panel"
                    class="px-3.5 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer hover:bg-amber-300 transition-all">
              Afficher les pays
            </button>
          </div>
        </div>

        <div id="africa-panel" class="hidden space-y-3">
          ${AFRICA_ZONES.map(
            (zone) => `
            <div class="space-y-1.5">
              <h4 class="text-[10px] font-extrabold uppercase tracking-widest text-amber-300/90">${zone.title}</h4>
              <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2">
                ${zone.countries
                  .map(
                    (c) => `
                  <button type="button" data-africa-country="${c.code}" title="${c.name} · ${c.currency} · ${c.operators}"
                     class="rounded-xl border border-white/10 bg-[#050d1f] px-2.5 py-2 text-left hover:border-amber-400/50 hover:bg-amber-400/10 transition-all cursor-pointer">
                    <span class="flex items-center gap-1.5 min-w-0">
                      ${flagImg(c.code, c.name)}
                      <span class="text-xs font-extrabold text-white leading-tight truncate">${c.name}</span>
                    </span>
                  </button>
                `
                  )
                  .join('')}
              </div>
            </div>
          `
          ).join('')}
        </div>
      </div>

      <div id="africa-simulator" class="hidden scroll-mt-24 border-t border-amber-400/20"></div>
    `;
    if (this.selectedCode) this.highlightCountry(this.selectedCode);
  }
}
