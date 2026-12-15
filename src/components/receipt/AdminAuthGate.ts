import { getSupabaseClient, loadDispatchSettings } from '@/services/supabaseClient';
import logoImg from '@/../assets/Logo_Chreol_Empire_revue-removebg-preview.png';

const SESSION_KEY = 'chreol_admin_session_token_v1';

export function getStoredSessionToken(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function setStoredSessionToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(SESSION_KEY, token);
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function logoutAdminSession(): Promise<void> {
  const token = getStoredSessionToken();
  setStoredSessionToken(null);
  const client = getSupabaseClient();
  if (client && token) {
    await client.functions
      .invoke('admin-otp', { body: { action: 'logout', token } })
      .catch(() => undefined);
  }
}

export class AdminAuthGate {
  private root: HTMLElement;
  private onAuthenticated: () => void;
  private codeSent = false;
  private statusMessage = '';
  private statusError = false;
  private emailInput = '';

  constructor(root: HTMLElement, onAuthenticated: () => void) {
    this.root = root;
    this.onAuthenticated = onAuthenticated;
    this.emailInput = loadDispatchSettings().emailRecipient;
  }

  public async checkAndMount(): Promise<void> {
    const client = getSupabaseClient();
    const token = getStoredSessionToken();

    if (client && token) {
      this.renderLoading();
      try {
        const { data, error } = await client.functions.invoke('admin-otp', {
          body: { action: 'verify_session', token },
        });
        if (!error && (data as { valid?: boolean } | null)?.valid) {
          this.onAuthenticated();
          return;
        }
      } catch {
        // Session check failed -> fallback to OTP screen
      }
      setStoredSessionToken(null);
    }

    this.renderLoginScreen();
  }

  private renderLoading(): void {
    this.root.innerHTML = `
      <div class="min-h-screen bg-[#171310] text-[#E8D8B8] flex items-center justify-center p-4">
        <div class="text-sm font-semibold text-[#C59A4A] animate-pulse">
          Vérification de la session admin en cours...
        </div>
      </div>
    `;
  }

  private renderLoginScreen(): void {
    const isSupaReady = Boolean(getSupabaseClient());

    this.root.innerHTML = `
      <div class="min-h-screen bg-[#171310] text-[#E8D8B8] flex items-center justify-center p-4">
        <div class="w-full max-w-md rounded-2xl border border-[#C59A4A]/40 bg-[#1F1A16] p-6 shadow-2xl space-y-5">
          <div class="flex items-center gap-3 border-b border-[#C59A4A]/25 pb-4">
            <img src="${logoImg}" alt="Chreol Empire" class="w-11 h-11 object-contain rounded-xl bg-[#120E0C] border border-[#C59A4A]/40 p-1" />
            <div>
              <h1 class="text-base font-extrabold tracking-wide text-[#C59A4A]">
                CHREOL EMPIRE · ACCÈS ADMIN
              </h1>
              <p class="text-xs text-[#E8D8B8]/70">
                Connexion sécurisée par code OTP (Email + Telegram)
              </p>
            </div>
          </div>

          ${
            !isSupaReady
              ? `<div class="rounded-xl border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
                   Supabase n'est pas configuré dans <code>.env.local</code> (<code>VITE_SUPABASE_URL</code> / <code>VITE_SUPABASE_ANON_KEY</code>).
                 </div>`
              : ''
          }

          <div class="space-y-3">
            <div>
              <label for="otp-email" class="block text-xs font-semibold uppercase tracking-wider text-[#E8D8B8]/80 mb-1">
                Email de réception (optionnel si configuré)
              </label>
              <input
                id="otp-email"
                type="email"
                value="${this.emailInput.replace(/"/g, '&quot;')}"
                placeholder="admin@chreolempire.com"
                class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#120E0C] px-3 py-2 text-sm text-white placeholder-[#E8D8B8]/40 focus:border-[#C59A4A] focus:outline-none"
              />
            </div>

            <button
              type="button"
              id="btn-request-otp"
              class="w-full py-2.5 px-4 rounded-xl bg-[#C59A4A] hover:bg-[#d8ad5d] text-[#171310] font-extrabold text-sm transition-all cursor-pointer"
            >
              ${this.codeSent ? '🔄 Renvoyer un code par Email & Telegram' : '🔐 Recevoir le code par Email & Telegram'}
            </button>
          </div>

          <div class="${this.codeSent ? '' : 'opacity-60'} border-t border-[#C59A4A]/20 pt-4 space-y-3">
            <div>
              <label for="otp-code" class="block text-xs font-semibold uppercase tracking-wider text-[#E8D8B8]/80 mb-1">
                Code de vérification à 6 chiffres
              </label>
              <input
                id="otp-code"
                type="text"
                inputmode="numeric"
                maxlength="6"
                placeholder="123456"
                class="w-full rounded-lg border border-[#C59A4A]/45 bg-[#120E0C] px-3 py-2.5 text-center text-xl font-mono font-extrabold tracking-[0.35em] text-white placeholder-[#E8D8B8]/25 focus:border-[#C59A4A] focus:outline-none"
              />
            </div>

            <button
              type="button"
              id="btn-verify-otp"
              class="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#052e16] font-extrabold text-sm transition-all cursor-pointer"
            >
              ✅ Valider &amp; Accéder à l'admin
            </button>
          </div>

          ${
            this.statusMessage
              ? `<div class="rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                  this.statusError
                    ? 'border-red-500/40 bg-red-950/50 text-red-200'
                    : 'border-emerald-500/40 bg-emerald-950/50 text-emerald-200'
                }">${this.statusMessage}</div>`
              : ''
          }
        </div>
      </div>
    `;

    this.bindEvents();
  }

  private bindEvents(): void {
    const emailEl = this.root.querySelector<HTMLInputElement>('#otp-email');
    emailEl?.addEventListener('input', () => {
      this.emailInput = emailEl.value;
    });

    this.root.querySelector('#btn-request-otp')?.addEventListener('click', async () => {
      const client = getSupabaseClient();
      if (!client) {
        this.statusMessage = 'Supabase non configuré.';
        this.statusError = true;
        this.renderLoginScreen();
        return;
      }

      this.statusMessage = 'Envoi du code OTP en cours...';
      this.statusError = false;
      this.renderLoginScreen();

      try {
        const { data, error } = await client.functions.invoke('admin-otp', {
          body: { action: 'request', email: this.emailInput.trim() || undefined },
        });
        if (error) throw new Error(error.message);
        const res = data as { emailSent?: boolean; telegramSent?: boolean; error?: string };
        if (res.error) throw new Error(res.error);

        this.codeSent = true;
        const channels: string[] = [];
        if (res.emailSent) channels.push('Email');
        if (res.telegramSent) channels.push('Telegram');
        this.statusMessage = `Code envoyé via : ${channels.join(' & ') || 'canal configuré'} (valable 10 min).`;
        this.statusError = false;
      } catch (err) {
        this.statusMessage = err instanceof Error ? err.message : 'Erreur envoi OTP.';
        this.statusError = true;
      }
      this.renderLoginScreen();
    });

    const verifyCode = async () => {
      const client = getSupabaseClient();
      const codeEl = this.root.querySelector<HTMLInputElement>('#otp-code');
      const code = codeEl?.value.trim() ?? '';
      if (!client) return;
      if (!/^\d{6}$/.test(code)) {
        this.statusMessage = 'Entrez un code à 6 chiffres.';
        this.statusError = true;
        this.renderLoginScreen();
        return;
      }

      try {
        const { data, error } = await client.functions.invoke('admin-otp', {
          body: { action: 'verify', code },
        });
        if (error) throw new Error(error.message);
        const res = data as { valid?: boolean; sessionToken?: string; error?: string };
        if (!res.valid || !res.sessionToken) {
          throw new Error(res.error ?? 'Code incorrect ou expiré.');
        }
        setStoredSessionToken(res.sessionToken);
        this.onAuthenticated();
      } catch (err) {
        this.statusMessage = err instanceof Error ? err.message : 'Vérification échouée.';
        this.statusError = true;
        this.renderLoginScreen();
      }
    };

    this.root.querySelector('#btn-verify-otp')?.addEventListener('click', () => void verifyCode());
    this.root.querySelector<HTMLInputElement>('#otp-code')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') void verifyCode();
    });
  }
}
