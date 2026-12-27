import './styles/main.css';
import './styles/public-palette.css';
import { Layout } from '@/components/Layout';
import { SEOHead } from '@/components/SEOHead';
import { FloatingWhatsApp } from '@/components/FloatingWhatsApp';
import { applyPremiumBackground } from '@/utils/background';
import { initWhatsAppContact } from '@/components/ContactDialog';
import { ClientPortal } from '@/components/ClientPortal';
import { bootDailyRates } from '@/services/dailyRates';
import { bootPwa } from '@/utils/pwa';
import logoImg from '@/../assets/Logo_Chreol_Empire_revue-removebg-preview.png';

const fav = Object.assign(document.createElement('link'), {
  rel: 'icon',
  type: 'image/png',
  href: logoImg,
});
document.head.appendChild(fav);

document.addEventListener('DOMContentLoaded', async () => {
  bootPwa();
  await bootDailyRates();
  SEOHead.inject({
    title: 'Passer une commande — CHREOL EMPIRE',
    description: 'Passez et suivez une commande de transfert EUR/FCFA. Mobile Money, PayPal ou virement. Taux affiché avant paiement.',
  });
  applyPremiumBackground(logoImg);
  initWhatsAppContact();

  const app = document.querySelector<HTMLElement>('#app');
  if (!app) return;

  app.innerHTML = `
    ${Layout.getMarquee()}
    ${Layout.getHeader('commande')}
    <main id="client-portal-root" class="min-h-screen py-8 px-4 sm:px-6 lg:px-10"></main>
    ${Layout.getFooter()}
  `;

  Layout.bindMobileMenu();
  const whatsappFloat = new FloatingWhatsApp({
    phone: '306973598677',
    defaultText: '🛒 Bonjour CHREOL EMPIRE, j’ai une question concernant ma commande.',
  });
  whatsappFloat.mount();

  const root = document.querySelector<HTMLElement>('#client-portal-root');
  if (root) {
    const portal = new ClientPortal(root, 'order');
    void portal.mount().then(() => {
      const hash = window.location.hash;
      if (!hash) return;
      document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
});
