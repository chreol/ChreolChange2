// src/components/PageIntro.ts
import logoImg from '@/../assets/Logo_Chreol_Empire_revue-removebg-preview.png';
import '@/styles/page-intro.css';

const INTRO_ID = 'chreol-page-intro';
const MIN_VISIBLE_MS = 1600;
const HARD_TIMEOUT_MS = 4000;
const EXIT_MS = 820;
const REDUCED_EXIT_MS = 180;
const INTRO_MESSAGE = 'CHREOL EMPIRE TRANSFERT — Chargement de l’espace';

export type IntroReadyTarget = 'home' | 'admin-gate' | 'admin-panel';

let started = false;
let playing: Promise<void> | null = null;
let playGeneration = 0;

function currentPath(): string {
  return window.location.pathname.toLowerCase();
}

function isHomePath(): boolean {
  const path = currentPath();
  return path === '/' || path.endsWith('/index.html') || path.endsWith('/index');
}

function isAdminPath(): boolean {
  return currentPath().includes('admin');
}

export function shouldShowPageIntro(): boolean {
  return isHomePath() || isAdminPath();
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function overlayMarkup(): string {
  return `
    <div class="chreol-page-intro__glow" aria-hidden="true"></div>
    <div class="chreol-page-intro__stage">
      <img class="chreol-page-intro__logo" src="${logoImg}" alt="CHREOL EMPIRE" />
      <p class="chreol-page-intro__brand">CHREOL <span>EMPIRE</span></p>
      <p class="chreol-page-intro__message">${INTRO_MESSAGE}</p>
      <p class="chreol-page-intro__count" data-intro-count>0%</p>
      <div class="chreol-page-intro__bar" aria-hidden="true"><span data-intro-bar></span></div>
      <p class="chreol-page-intro__hint">Chargement</p>
    </div>`;
}

function ensureOverlay(): HTMLElement | null {
  if (!document.body) return null;
  let overlay = document.getElementById(INTRO_ID);
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = INTRO_ID;
    overlay.className = 'chreol-page-intro';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlay.setAttribute('aria-label', INTRO_MESSAGE);
    overlay.innerHTML = overlayMarkup();
    document.body.appendChild(overlay);
  } else {
    overlay.classList.remove('is-exiting');
    overlay.setAttribute('aria-label', INTRO_MESSAGE);
    const img = overlay.querySelector<HTMLImageElement>('.chreol-page-intro__logo');
    if (img) img.src = logoImg;
    const message = overlay.querySelector('.chreol-page-intro__message');
    if (message) message.textContent = INTRO_MESSAGE;
  }
  document.documentElement.classList.add('chreol-intro-lock');
  return overlay;
}

function setProgress(overlay: HTMLElement, value: number): void {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const count = overlay.querySelector('[data-intro-count]');
  const bar = overlay.querySelector<HTMLElement>('[data-intro-bar]');
  if (count) count.textContent = `${pct}%`;
  if (bar) bar.style.width = `${pct}%`;
  overlay.setAttribute('aria-valuenow', String(pct));
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function loadImage(src: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = src;
  });
}

function waitForDocument(): Promise<void> {
  if (document.readyState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    window.addEventListener('load', () => resolve(), { once: true });
  });
}

function waitForFonts(): Promise<void> {
  if (!document.fonts?.ready) return Promise.resolve();
  return document.fonts.ready.then(() => undefined).catch(() => undefined);
}

function isReady(target: IntroReadyTarget): boolean {
  if (target === 'admin-gate') {
    return Boolean(
      document.querySelector('#btn-request-otp') ||
        document.querySelector('#admin-top-tabs') ||
        document.body?.textContent?.includes('Vérification de la session admin')
    );
  }
  if (target === 'admin-panel') {
    return Boolean(document.querySelector('#admin-top-tabs'));
  }
  const app = document.querySelector('#app');
  return Boolean(app && app.childElementCount > 0);
}

function waitForApp(target: IntroReadyTarget): Promise<void> {
  if (isReady(target)) return Promise.resolve();
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const tick = () => {
      if (isReady(target) || Date.now() - startedAt > HARD_TIMEOUT_MS) {
        resolve();
        return;
      }
      window.setTimeout(tick, 40);
    };
    tick();
  });
}

function unlockAndRemove(overlay: HTMLElement): void {
  overlay.remove();
  document.documentElement.classList.remove('chreol-intro-lock');
}

async function playIntro(
  overlay: HTMLElement,
  target: IntroReadyTarget,
  minVisibleMs: number,
  generation: number
): Promise<void> {
  const reduced = prefersReducedMotion();
  const startedAt = performance.now();
  let real = 8;
  let shown = 0;
  let finished = false;

  const bump = (value: number) => {
    real = Math.max(real, Math.min(100, value));
  };

  bump(12);
  void loadImage(logoImg).then(() => bump(Math.max(real, 46)));
  void waitForFonts().then(() => bump(Math.max(real, 62)));
  void waitForApp(target).then(() => bump(Math.max(real, 84)));
  void waitForDocument().then(() => bump(100));

  void wait(HARD_TIMEOUT_MS).then(() => {
    bump(100);
  });

  await new Promise<void>((resolve) => {
    const frame = (now: number) => {
      if (finished) return;
      if (generation !== playGeneration) {
        finished = true;
        resolve();
        return;
      }
      const elapsed = now - startedAt;
      const minVisible = reduced ? 280 : minVisibleMs;
      const timeCap = Math.min(92, (elapsed / minVisible) * 92);
      const ready = real >= 100 && elapsed >= minVisible;
      const targetPct = ready || elapsed >= HARD_TIMEOUT_MS ? 100 : Math.min(real, Math.max(shown, timeCap));
      shown += (targetPct - shown) * (ready ? 0.28 : 0.12);
      if (targetPct === 100 && shown > 99.2) shown = 100;
      setProgress(overlay, shown);
      if (shown >= 100) {
        finished = true;
        resolve();
        return;
      }
      window.requestAnimationFrame(frame);
    };
    window.requestAnimationFrame(frame);
  });

  if (generation !== playGeneration) return;

  setProgress(overlay, 100);

  overlay.classList.add('is-exiting');
  await wait(reduced ? REDUCED_EXIT_MS : EXIT_MS);
  if (generation !== playGeneration) return;
  unlockAndRemove(overlay);
}

function defaultReadyTarget(): IntroReadyTarget {
  return isAdminPath() ? 'admin-gate' : 'home';
}

export function playPageIntro(options?: {
  replay?: boolean;
  ready?: IntroReadyTarget;
  minVisibleMs?: number;
}): Promise<void> {
  if (typeof window === 'undefined' || !shouldShowPageIntro()) return Promise.resolve();
  if (playing && !options?.replay) return playing;
  if (started && !options?.replay) return playing ?? Promise.resolve();

  started = true;
  const generation = ++playGeneration;
  const ready = options?.ready ?? defaultReadyTarget();
  const minVisibleMs = options?.minVisibleMs ?? MIN_VISIBLE_MS;

  const current = new Promise<void>((resolve) => {
    const start = () => {
      const overlay = ensureOverlay();
      if (!overlay) {
        resolve();
        return;
      }
      setProgress(overlay, 0);
      void playIntro(overlay, ready, minVisibleMs, generation).then(() => resolve());
    };

    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });
  }).finally(() => {
    if (playing === current) playing = null;
  });

  playing = current;
  return current;
}

export function mountPageIntro(): void {
  void playPageIntro();
}

if (shouldShowPageIntro()) {
  mountPageIntro();
}
