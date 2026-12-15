// Supabase Edge Function: admin-otp
// Authentification Admin par code OTP à 6 chiffres envoyé par Email (Brevo) + Telegram.
// Secrets lus depuis Deno.env :
//   BREVO_API_KEY, BREVO_SENDER (ou BREVO_SENDER_EMAIL + BREVO_SENDER_NAME)
//   ADMIN_OTP_EMAIL (optionnel, sinon utilise BREVO_SENDER_EMAIL ou email fourni)
//   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface OtpRequest {
  action: 'request' | 'verify' | 'verify_session' | 'logout';
  email?: string;
  code?: string;
  token?: string;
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

function generateSixDigitCode(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(100000 + (buf[0] % 900000));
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
      const code = generateSixDigitCode();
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
            htmlContent: `
              <div style="font-family:sans-serif;padding:20px;background:#FAF6EE;color:#171310;border:2px solid #C59A4A;border-radius:10px;">
                <h2 style="color:#92400E;margin-top:0;">CHREOL EMPIRE · Accès Admin</h2>
                <p>Voici votre code de connexion à usage unique (valable 10 minutes) :</p>
                <div style="font-size:32px;font-weight:900;letter-spacing:6px;color:#171310;margin:16px 0;">${code}</div>
                <p style="font-size:12px;color:#6B5E4F;">Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.</p>
              </div>
            `,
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
        const tgRes = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: tgChatId,
            text: `🔐 CHREOL EMPIRE ADMIN\nCode de connexion : ${code}\n(Valable 10 minutes)`,
          }),
        });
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
      const code = body.code?.trim();
      if (!code || !/^\d{6}$/.test(code)) {
        return jsonResponse({ valid: false, error: 'Code à 6 chiffres invalide.' }, 400);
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
