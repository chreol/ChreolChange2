import './styles/main.css';
import './styles/public-palette.css';
import { BaumePage } from '@/pages/BaumePage';
import { FloatingWhatsApp } from '@/components/FloatingWhatsApp';
import { applyPremiumBackground } from '@/utils/background';
import { initWhatsAppContact } from '@/components/ContactDialog';
import { bootPwa } from '@/utils/pwa';
import logoImg from '@/../assets/Logo_Chreol_Empire_revue-removebg-preview.png';

const fav = Object.assign(document.createElement('link'), {
  rel: 'icon',
  type: 'image/png',
  href: logoImg,
});
document.head.appendChild(fav);

document.addEventListener('DOMContentLoaded', () => {
  bootPwa();
  applyPremiumBackground(logoImg);
  initWhatsAppContact();
  const app = document.querySelector<HTMLElement>('#app');
  if (app) new BaumePage(app);

  const whatsappFloat = new FloatingWhatsApp({
    phone: '306973598677',
    defaultText: '🧴 Bonjour, je souhaite commander un baume à 5 € : Baume François ou Baume Leon.',
  });
  whatsappFloat.mount();
});
