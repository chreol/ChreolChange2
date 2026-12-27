export const INSTALL_BANNER_MS = 60_000;

export function isHomeInstallPage(pathname: string): boolean {
  const path = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  return path === '/' || path.endsWith('/index.html') || path.endsWith('/index') || !path.split('/').pop()?.includes('.');
}

export function shouldShowInstallBanner(input: { pathname: string; installed: boolean }): boolean {
  return !input.installed && isHomeInstallPage(input.pathname);
}

export const PWAService = {
  isInstallable: false,
  deferredPrompt: null as BeforeInstallPromptEvent | null,

  init(): void {
    window.addEventListener('beforeinstallprompt', (e: Event) => {
      e.preventDefault();
      this.deferredPrompt = e as BeforeInstallPromptEvent;
      this.isInstallable = true;
      window.dispatchEvent(new CustomEvent('pwa:installable'));
    });

    if (window.matchMedia('(display-mode: standalone)').matches) {
      window.dispatchEvent(new CustomEvent('pwa:installed'));
    }
  },

  async promptInstall(): Promise<boolean> {
    if (!this.deferredPrompt) return false;

    await this.deferredPrompt.prompt();
    const { outcome } = await this.deferredPrompt.userChoice;

    if (outcome === 'accepted') {
      window.dispatchEvent(new CustomEvent('pwa:installed'));
    }
    this.deferredPrompt = null;
    this.isInstallable = false;
    return outcome === 'accepted';
  },

  isInstalled(): boolean {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  },

  async registerSW(): Promise<ServiceWorkerRegistration | null> {
    if (!('serviceWorker' in navigator)) return null;
    try {
      return await navigator.serviceWorker.register('./sw.js', { scope: './' });
    } catch {
      return null;
    }
  },
};

export function bootPwa(): void {
  PWAService.init();
  void PWAService.registerSW();
}

function isIosDevice(): boolean {
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function mountHomeInstallBanner(): void {
  if (
    !shouldShowInstallBanner({
      pathname: window.location.pathname,
      installed: PWAService.isInstalled(),
    })
  ) {
    return;
  }
  if (document.getElementById('pwa-install-banner')) return;

  const ios = isIosDevice();
  const banner = document.createElement('div');
  banner.id = 'pwa-install-banner';
  banner.setAttribute('role', 'dialog');
  banner.setAttribute('aria-labelledby', 'pwa-install-title');
  banner.innerHTML = `
    <div class="pwa-install-copy">
      <p id="pwa-install-title">Installez CHREOL EMPIRE</p>
      <p>${
        ios
          ? 'Sur iPhone ou iPad : touchez Partager, puis Sur l’écran d’accueil.'
          : 'Ajoutez l’application sur cet appareil pour l’ouvrir plus vite.'
      }</p>
    </div>
    ${ios ? '' : '<button type="button" id="pwa-install-btn">Installer</button>'}
  `;
  document.body.appendChild(banner);

  const hide = () => banner.remove();
  const timer = window.setTimeout(hide, INSTALL_BANNER_MS);
  window.addEventListener('pwa:installed', () => {
    window.clearTimeout(timer);
    hide();
  });

  banner.querySelector('#pwa-install-btn')?.addEventListener('click', () => {
    void PWAService.promptInstall().then((accepted) => {
      if (accepted) {
        window.clearTimeout(timer);
        hide();
        return;
      }
      if (!PWAService.deferredPrompt) {
        const copy = banner.querySelector('.pwa-install-copy p:last-child');
        if (copy) copy.textContent = 'Ouvrez le menu du navigateur, puis choisissez Installer l’application.';
      }
    });
  });
}

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
  prompt(): Promise<void>;
}
