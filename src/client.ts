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
  const params = new URLSearchParams(window.location.search);
  if (params.get('order') || window.location.hash.startsWith('#form-')) {
    window.location.replace(`commande.html${window.location.search}${window.location.hash}`);
    return;
  }

  SEOHead.inject({
    title: 'Espace client — CHREOL EMPIRE',
    description: 'Connectez-vous à votre espace client CHREOL EMPIRE pour suivre vos commandes, votre fidélité et votre historique.',
  });
  applyPremiumBackground(logoImg);
  initWhatsAppContact();

  const app = document.querySelector<HTMLElement>('#app');
  if (!app) return;

  app.innerHTML = `
    ${Layout.getMarquee()}
    ${Layout.getHeader('client')}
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
    const portal = new ClientPortal(root);
    void portal.mount();
  }
});
