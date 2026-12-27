import '@/components/PageIntro';
import './styles/main.css';
import './styles/admin-palette.css';
import { ReceiptAdminPage } from '@/components/receipt/ReceiptAdminPage';
import { AdminAuthGate } from '@/components/receipt/AdminAuthGate';
import { playPageIntro } from '@/components/PageIntro';
import logoImg from '@/../assets/Logo_Chreol_Empire_revue-removebg-preview.png';

const fav = Object.assign(document.createElement('link'), {
  rel: 'icon',
  type: 'image/png',
  href: logoImg,
});
document.head.appendChild(fav);

document.addEventListener('DOMContentLoaded', () => {
  const root = document.querySelector<HTMLElement>('#admin-app');
  if (!root) return;

  const gate = new AdminAuthGate(root, () => {
    void playPageIntro({ replay: true, ready: 'admin-panel', minVisibleMs: 700 });
    const page = new ReceiptAdminPage(root);
    void page.mount();
  });
  void gate.checkAndMount();
});
