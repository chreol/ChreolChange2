import './styles/main.css';
import './styles/public-palette.css';
import { Layout } from '@/components/Layout';
import { SEOHead } from '@/components/SEOHead';
import { FloatingWhatsApp } from '@/components/FloatingWhatsApp';
import { initWhatsAppContact } from '@/components/ContactDialog';
import { applyPremiumBackground } from '@/utils/background';
import { B2BPortal } from '@/components/B2BPortal';
import { bootDailyRates } from '@/services/dailyRates';
import { bootPwa } from '@/utils/pwa';
import logoImg from '@/../assets/Logo_Chreol_Empire_revue-removebg-preview.png';

const _fav = Object.assign(document.createElement('link'), {
  rel: 'icon',
  type: 'image/png',
  href: logoImg,
});
document.head.appendChild(_fav);

document.addEventListener('DOMContentLoaded', async () => {
  bootPwa();
  await bootDailyRates();
  SEOHead.inject();
  applyPremiumBackground(logoImg);
  initWhatsAppContact();

  const app = document.querySelector<HTMLElement>('#app');
  if (!app) return;

  app.innerHTML = `
    ${Layout.getMarquee()}
    ${Layout.getHeader('b2b')}
    <main class="max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-12">
      <div id="b2b-portal-root"></div>
    </main>
    ${Layout.getFooter()}
  `;

  Layout.bindMobileMenu();
  Layout.bindGlobalSearch();
  Layout.bindLegal();

  new FloatingWhatsApp({
    phone: '306973598677',
    defaultText:
      'Bonjour CHREOL EMPIRE B2B, je souhaite effectuer un virement corporate / règlement fournisseur.',
  });

  const root = document.querySelector<HTMLElement>('#b2b-portal-root');
  if (root) {
    new B2BPortal(root).mount();
  }
});
