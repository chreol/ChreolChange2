// src/utils/background.ts
/** Fond « Empire » commun aux 3 pages : bleu nuit profond + logo en filigrane centré. */
export function applyPremiumBackground(logoSrc: string): void {
  document.body.classList.add('public-chrome');
  if (document.querySelector('style[data-premium-bg]')) return;
  const style = document.createElement('style');
  style.dataset.premiumBg = '';
  style.textContent = `
    html { background-color: #100E0B; }
    body {
      background-image: url("${logoSrc}");
      background-size: 35%;
      background-repeat: no-repeat;
      background-position: center center;
      background-attachment: fixed;
      background-color: #100E0B;
    }
    body::before {
      content: '';
      position: fixed;
      inset: 0;
      background: rgba(16, 14, 11, 0.9);
      z-index: -1;
      pointer-events: none;
    }
  `;
  document.head.appendChild(style);
  mountPageScrollbar();
}

/** Barre dorée fixe, peinte au-dessus de la navbar. */
function mountPageScrollbar(): void {
  if (document.getElementById('page-scrollbar')) return;

  const bar = document.createElement('div');
  bar.id = 'page-scrollbar';
  bar.setAttribute('aria-hidden', 'true');
  const thumb = document.createElement('div');
  thumb.id = 'page-scrollbar-thumb';
  bar.appendChild(thumb);
  document.body.appendChild(bar);

  const update = () => {
    const doc = document.documentElement;
    const scrollH = doc.scrollHeight - window.innerHeight;
    const locked = document.body.style.overflow === 'hidden';
    if (locked || scrollH <= 1) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    const track = bar.clientHeight || window.innerHeight;
    const thumbH = Math.max(40, track * (window.innerHeight / doc.scrollHeight));
    const maxTop = Math.max(1, track - thumbH);
    const top = (window.scrollY / scrollH) * maxTop;
    thumb.style.height = `${thumbH}px`;
    thumb.style.transform = `translateY(${top}px)`;
  };

  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);

  let dragging = false;
  let startY = 0;
  let startScroll = 0;

  thumb.addEventListener('pointerdown', (e) => {
    dragging = true;
    startY = e.clientY;
    startScroll = window.scrollY;
    thumb.setPointerCapture(e.pointerId);
    e.preventDefault();
    e.stopPropagation();
  });
  thumb.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const doc = document.documentElement;
    const scrollH = doc.scrollHeight - window.innerHeight;
    const track = bar.clientHeight || window.innerHeight;
    const maxTop = Math.max(1, track - thumb.offsetHeight);
    window.scrollTo({ top: startScroll + ((e.clientY - startY) / maxTop) * scrollH });
  });
  const stopDrag = () => { dragging = false; };
  thumb.addEventListener('pointerup', stopDrag);
  thumb.addEventListener('pointercancel', stopDrag);

  bar.addEventListener('pointerdown', (e) => {
    if (e.target === thumb) return;
    const rect = bar.getBoundingClientRect();
    const ratio = (e.clientY - rect.top) / rect.height;
    const scrollH = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo({ top: ratio * scrollH, behavior: 'smooth' });
  });

  const app = document.querySelector('#app');
  if (app) new ResizeObserver(update).observe(app);
  new MutationObserver(update).observe(document.body, { attributes: true, attributeFilter: ['style'] });
  window.addEventListener('load', update);
  update();
}
