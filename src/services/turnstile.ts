import { getSupabaseClient } from '@/services/supabaseClient';

export const TURNSTILE_SITE_KEY =
  (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() || '';

interface TurnstileApi {
  render: (
    container: HTMLElement | string,
    options: {
      sitekey: string;
      theme?: 'light' | 'dark' | 'auto';
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    }
  ) => string;
  reset: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-turnstile-script="true"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Turnstile script load failed')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.dataset.turnstileScript = 'true';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Impossible de charger la vérification anti-robot.'));
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export interface HumanCheckPayload {
  turnstileToken?: string;
  challengeToken?: string;
  challengeAnswer?: string;
  honeypot?: string;
}

export interface MountedTurnstile {
  getToken: () => string;
  getPayload: () => HumanCheckPayload;
  isValid: () => boolean;
  reset: () => void;
}

async function mountBuiltInHumanCheck(container: HTMLElement): Promise<MountedTurnstile> {
  let challengeToken = '';
  let questionText = 'Chargement…';

  const loadChallenge = async () => {
    const client = getSupabaseClient();
    if (!client) {
      questionText = 'Indisponible';
      return;
    }
    const { data, error } = await client.functions.invoke('client-order-notify', {
      body: { action: 'get_human_challenge' },
    });
    if (!error && data?.token && data?.question) {
      challengeToken = String(data.token);
      questionText = String(data.question);
    }
  };

  await loadChallenge();

  const renderUi = () => {
    container.innerHTML = `
      <div class="rounded-xl border border-amber-400/35 bg-[#050d1f] p-3 space-y-2">
        <label class="flex items-center justify-between gap-2 text-xs text-blue-100 select-none">
          <span class="inline-flex items-center gap-2 font-semibold">
            <input type="checkbox" id="builtin-human-check" class="rounded border-amber-400/50 bg-[#081229] text-amber-400" />
            <span>Je ne suis pas un robot</span>
          </span>
          <span id="builtin-challenge-q" class="font-mono text-amber-300 font-bold">${questionText}</span>
        </label>
        <div id="builtin-answer-wrap" class="hidden flex items-center gap-2">
          <input id="builtin-challenge-ans" type="number" inputmode="numeric" placeholder="Réponse *"
            class="w-full rounded-lg border border-amber-400/35 bg-[#081229] px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none" />
          <button type="button" id="builtin-challenge-refresh" title="Nouveau calcul"
            class="px-2.5 py-1.5 rounded-lg border border-white/15 text-xs text-zinc-300 hover:bg-white/10 cursor-pointer">↻</button>
        </div>
        <input id="builtin-hp-field" type="text" tabindex="-1" autocomplete="off" aria-hidden="true"
          style="position:absolute;left:-9999px;opacity:0;height:0;width:0;" />
      </div>
    `;

    const cb = container.querySelector<HTMLInputElement>('#builtin-human-check');
    const wrap = container.querySelector<HTMLElement>('#builtin-answer-wrap');
    const refreshBtn = container.querySelector<HTMLButtonElement>('#builtin-challenge-refresh');

    cb?.addEventListener('change', () => {
      if (cb.checked) wrap?.classList.remove('hidden');
      else wrap?.classList.add('hidden');
    });

    refreshBtn?.addEventListener('click', async () => {
      await loadChallenge();
      const qEl = container.querySelector<HTMLElement>('#builtin-challenge-q');
      if (qEl) qEl.textContent = questionText;
    });
  };

  renderUi();

  return {
    getToken: () => challengeToken,
    getPayload: () => ({
      challengeToken,
      challengeAnswer: container.querySelector<HTMLInputElement>('#builtin-challenge-ans')?.value?.trim() ?? '',
      honeypot: container.querySelector<HTMLInputElement>('#builtin-hp-field')?.value ?? '',
    }),
    isValid: () => {
      const checked = container.querySelector<HTMLInputElement>('#builtin-human-check')?.checked ?? false;
      const ans = container.querySelector<HTMLInputElement>('#builtin-challenge-ans')?.value?.trim() ?? '';
      return Boolean(checked && challengeToken && ans !== '');
    },
    reset: () => {
      void loadChallenge().then(renderUi);
    },
  };
}

/**
 * Monte le widget anti-robot dans le conteneur ciblé :
 * - Cloudflare Turnstile si `VITE_TURNSTILE_SITE_KEY` est configurée,
 * - Sinon, widget autonome « Je ne suis pas un robot » (défi HMAC serveur + honeypot).
 */
export async function mountTurnstile(container: HTMLElement | null): Promise<MountedTurnstile | null> {
  if (!container) return null;
  if (!TURNSTILE_SITE_KEY) {
    return mountBuiltInHumanCheck(container);
  }

  await loadTurnstileScript();
  if (!window.turnstile) return mountBuiltInHumanCheck(container);

  container.innerHTML = '';
  let currentToken = '';

  const widgetId = window.turnstile.render(container, {
    sitekey: TURNSTILE_SITE_KEY,
    theme: 'dark',
    callback: (token: string) => {
      currentToken = token;
    },
    'expired-callback': () => {
      currentToken = '';
    },
    'error-callback': () => {
      currentToken = '';
    },
  });

  return {
    getToken: () => currentToken,
    getPayload: () => ({ turnstileToken: currentToken }),
    isValid: () => Boolean(currentToken),
    reset: () => {
      currentToken = '';
      window.turnstile?.reset(widgetId);
    },
  };
}
