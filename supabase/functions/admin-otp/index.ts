// Supabase Edge Function: admin-otp
// Authentification Admin par code OTP à 10 caractères (chiffres + lettres) envoyé par Email (Brevo) + Telegram.
// Secrets lus depuis Deno.env :
//   BREVO_API_KEY, BREVO_SENDER (ou BREVO_SENDER_EMAIL + BREVO_SENDER_NAME)
//   ADMIN_OTP_EMAIL (optionnel, sinon utilise BREVO_SENDER_EMAIL ou email fourni)
//   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { escEmail, premiumEmail } from '../_shared/premiumEmail.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface OtpRequest {
  action: 'request' | 'verify' | 'verify_session' | 'logout';
  email?: string;
  code?: string;
  token?: string;
  adminUrl?: string;
}

function resolveAdminLoginUrl(raw: string | undefined, code: string): string {
  const fallback = 'https://send.chreolempire.com/admin.html';
  let base = fallback;
  try {
    const parsed = new URL(raw?.trim() || fallback);
    const host = parsed.hostname;
    const local = host === 'localhost' || host === '127.0.0.1';
    const allowed = parsed.protocol === 'https:' && host === 'send.chreolempire.com';
    if ((local && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) || allowed) {
      base = `${parsed.origin}/admin.html`;
    }
  } catch {
    base = fallback;
  }
  return `${base}?otp=${encodeURIComponent(code)}`;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateAlphanumericOtp(length = 10): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const all = letters + digits;
  const chars: string[] = [];
  const rand = new Uint32Array(length * 2);
  crypto.getRandomValues(rand);

  // Garantir au moins 4 lettres et 4 chiffres pour un vrai mélange
  for (let i = 0; i < 4; i++) chars.push(letters[rand[i] % letters.length]);
  for (let i = 4; i < 8; i++) chars.push(digits[rand[i] % digits.length]);
  for (let i = 8; i < length; i++) chars.push(all[rand[i] % all.length]);

  // Mélange de Fisher-Yates
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rand[length + i] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

async function resolveAdminLogoUrl(
  supabase: ReturnType<typeof createClient>,
  supabaseUrl: string,
  siteUrl: string
): Promise<string> {
  const envUrl = Deno.env.get('ADMIN_LOGO_URL')?.trim();
  if (envUrl) return envUrl;
  try {
    const { data: files } = await supabase.storage.from('receipts-assets').list('', { limit: 50 });
    const names = new Set((files ?? []).map((f: { name: string }) => f.name));
    for (const candidate of ['logo.png', 'logo.jpg', 'logo.jpeg', 'logo.webp']) {
      if (names.has(candidate)) {
        return `${supabaseUrl}/storage/v1/object/public/receipts-assets/${encodeURIComponent(candidate)}`;
      }
    }
  } catch {
    // Fallback vers l'asset du site
  }
  return `${siteUrl}/assets/logo-chreol.png`;
}

function generateSessionToken(): string {
  const buf = new Uint8Array(32);
  crypto.getRandomValues(buf);
  return Array.from(buf)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function resolveBrevoSender(): { name: string; email: string } {
  const rawSender = Deno.env.get('BREVO_SENDER');
  if (rawSender) {
    const match = rawSender.match(/^(.*)<(.+)>$/);
    if (match) return { name: match[1].trim(), email: match[2].trim() };
    return { name: 'CHREOL EMPIRE ADMIN', email: rawSender.trim() };
  }
  const email = Deno.env.get('BREVO_SENDER_EMAIL') ?? 'no-reply@chreolempire.com';
  const name = Deno.env.get('BREVO_SENDER_NAME') ?? 'CHREOL EMPIRE ADMIN';
  return { name: name.trim(), email: email.trim() };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Configuration Supabase manquante.' }, 500);
    }

    const body = (await req.json()) as OtpRequest;
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    if (body.action === 'verify_session') {
      const token = body.token?.trim();
      if (!token) return jsonResponse({ valid: false });
      const tokenHash = await sha256Hex(token);
      const { data } = await supabase
        .from('admin_sessions')
        .select('id, expires_at')
        .eq('token_hash', tokenHash)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();
      return jsonResponse({ valid: Boolean(data) });
    }

    if (body.action === 'logout') {
      const token = body.token?.trim();
      if (token) {
        const tokenHash = await sha256Hex(token);
        await supabase.from('admin_sessions').delete().eq('token_hash', tokenHash);
      }
      return jsonResponse({ ok: true });
    }

    if (body.action === 'request') {
      const code = generateAlphanumericOtp(10);
      const codeHash = await sha256Hex(code);
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      const { error: insertErr } = await supabase.from('admin_otps').insert({
        code_hash: codeHash,
        expires_at: expiresAt,
      });
      if (insertErr) {
        return jsonResponse({ error: `Erreur DB OTP : ${insertErr.message}` }, 500);
      }

      const errors: string[] = [];
      let emailSent = false;
      let telegramSent = false;

      // 1. Envoi Email via Brevo
      const brevoKey = Deno.env.get('BREVO_API_KEY');
      const sender = resolveBrevoSender();
      const targetEmail =
        body.email?.trim() ||
        Deno.env.get('ADMIN_OTP_EMAIL')?.trim() ||
        Deno.env.get('BREVO_SENDER_EMAIL')?.trim();

      if (brevoKey && targetEmail) {
        const siteUrl = 'https://send.chreolempire.com';
        const adminLoginUrl = resolveAdminLoginUrl(body.adminUrl, code);
        const supportEmail = Deno.env.get('SUPPORT_EMAIL')?.trim() || sender.email;
        const logoUrl = await resolveAdminLogoUrl(supabase, supabaseUrl, siteUrl);

        const textContent = `CHREOL EMPIRE TRANSFERT · Accès Admin

Bonjour,

Vous avez demandé l'accès à l'espace administrateur de CHREOL EMPIRE TRANSFERT.

Voici votre code de connexion à usage unique :

${code}

Ouvrez ce lien pour coller le code directement dans l'admin :
${adminLoginUrl}

Ce code est valable 10 minutes et ne peut être utilisé qu'une seule fois.

Pour votre sécurité, ne partagez jamais ce code avec une autre personne. Si vous n'êtes pas à l'origine de cette demande, ignorez simplement ce message : aucune action n'est requise.

Cordialement,
L'équipe CHREOL EMPIRE TRANSFERT

---
Cet email est envoyé automatiquement. Merci de ne pas y répondre.
Support : ${supportEmail}`;

        const htmlContent = premiumEmail({
          title: 'Code de connexion admin',
          preheader: 'Votre code de connexion administrateur est valable 10 minutes.',
          kicker: 'Accès administrateur',
          heading: 'Votre code de connexion',
          introHtml: 'Bonjour, vous avez demandé l’accès à l’espace administrateur de <strong>CHREOL EMPIRE TRANSFERT</strong>. Utilisez le code ci-dessous, une seule fois.',
          logoUrl,
          audience: 'admin',
          bodyHtml: `
            <div style="margin:20px 0;text-align:center;">
              <div style="display:inline-block;background-color:#FFFFFF;border:1px dashed #C59A4A;border-radius:10px;padding:16px 24px;font-size:24px;font-family:Consolas,monospace;font-weight:800;letter-spacing:4px;color:#171310;">
                ${code}
              </div>
            </div>
            <p style="margin:0 0 10px 0;font-size:13px;line-height:1.6;color:#3F342C;">Le bouton ouvre l’admin avec le code déjà collé. Le code est valable <strong>10 minutes</strong>.</p>
            <p style="margin:0;font-size:13px;line-height:1.6;color:#3F342C;">Ne partagez jamais ce code. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message. Support : ${escEmail(supportEmail)}</p>
          `,
          cta: { href: adminLoginUrl, label: 'Ouvrir l’admin et coller le code' },
        });

        const brevoRes = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'api-key': brevoKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            sender,
            to: [{ email: targetEmail }],
            subject: `Code de connexion Admin CHREOL EMPIRE : ${code}`,
            textContent,
            htmlContent,
          }),
        });
        if (brevoRes.ok) {
          emailSent = true;
        } else {
          errors.push(`Email (${brevoRes.status})`);
        }
      } else {
        errors.push('Email non configuré (BREVO_API_KEY ou email destinataire manquant).');
      }

      // 2. Envoi Telegram
      const tgToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
      const tgChatId = Deno.env.get('TELEGRAM_CHAT_ID');
      if (tgToken && tgChatId) {
        const adminLoginUrl = resolveAdminLoginUrl(body.adminUrl, code);
        const keyboard: Array<Array<Record<string, unknown>>> = [
          [{ text: "Copier l'OTP", copy_text: { text: code } }],
        ];
        if (adminLoginUrl.startsWith('https://')) {
          keyboard.push([{ text: "Ouvrir l'admin et coller le code", url: adminLoginUrl }]);
        }
        const sendTelegram = (markup: unknown) =>
          fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: tgChatId,
              text: `🔐 CHREOL EMPIRE ADMIN\nCode de connexion :\n<code>${code}</code>\nAppuyez sur <b>Copier l'OTP</b>, puis collez-le dans l'admin.\nValable 10 minutes.`,
              parse_mode: 'HTML',
              reply_markup: markup,
            }),
          });
        let tgRes = await sendTelegram({ inline_keyboard: keyboard });
        if (!tgRes.ok) {
          tgRes = await sendTelegram({
            inline_keyboard: adminLoginUrl.startsWith('https://')
              ? [[{ text: "Ouvrir l'admin et coller le code", url: adminLoginUrl }]]
              : [],
          });
        }
        if (tgRes.ok) {
          telegramSent = true;
        } else {
          errors.push(`Telegram (${tgRes.status})`);
        }
      } else {
        errors.push('Telegram non configuré.');
      }

      if (!emailSent && !telegramSent) {
        return jsonResponse({ error: errors.join(' · ') }, 500);
      }

      return jsonResponse({
        sent: true,
        emailSent,
        telegramSent,
        expiresInMinutes: 10,
        errors,
      });
    }

    if (body.action === 'verify') {
      const code = body.code?.trim().toUpperCase();
      if (!code || !/^[A-Z0-9]{10}$/.test(code)) {
        return jsonResponse({ valid: false, error: 'Code à 10 caractères (chiffres et lettres) invalide.' }, 400);
      }

      const codeHash = await sha256Hex(code);
      const nowIso = new Date().toISOString();

      const { data: otpRow } = await supabase
        .from('admin_otps')
        .select('id, attempts')
        .eq('code_hash', codeHash)
        .is('used_at', null)
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!otpRow) {
        return jsonResponse({ valid: false, error: 'Code incorrect ou expiré.' }, 401);
      }

      if (otpRow.attempts >= 5) {
        return jsonResponse({ valid: false, error: 'Trop de tentatives. Demandez un nouveau code.' }, 429);
      }

      await supabase
        .from('admin_otps')
        .update({ used_at: nowIso, attempts: otpRow.attempts + 1 })
        .eq('id', otpRow.id);

      const sessionToken = generateSessionToken();
      const tokenHash = await sha256Hex(sessionToken);
      const sessionExpiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();

      await supabase.from('admin_sessions').insert({
        token_hash: tokenHash,
        expires_at: sessionExpiresAt,
      });

      return jsonResponse({
        valid: true,
        sessionToken,
        expiresAt: sessionExpiresAt,
      });
    }

    return jsonResponse({ error: 'Action non reconnue.' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Erreur interne Edge Function' },
      500
    );
  }
});
