// Supabase Edge Function: client-order-notify
// Gère :
//  1) google_auth : vérifie le token Google et crée/retrouve le profil client sans email de confirmation
//  2) notify_signup : envoie Email + Telegram lors d'une nouvelle inscription (#50001+)
//  3) notify_order : envoie Email (client + admin) + Telegram lors d'une commande ou mise à jour de statut
//  4) notify_message : envoie Email + Telegram lors d'un message interne / support client
//  5) send_summary : envoie le récapitulatif des commandes du client par email
//  6) notify_baume_order : commande baume, Email client/admin + Telegram

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  buildOrderContext,
  escapeHtml as esc,
  formatAmountByCurrency,
  formatService,
  formatStatus,
} from './taxonomy.ts';
import { buildOrderEmailHtml, buildOrderTelegramPayload } from './templates.ts';
import { detailTable, premiumEmail } from '../_shared/premiumEmail.ts';
import { ensureLoyaltyCard } from '../_shared/loyaltyCard.ts';
import { buildLoyaltyWelcomeEmail } from '../_shared/loyaltyEmail.ts';
import { loyaltyQrDataUrl } from '../_shared/loyaltyQr.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const EXPECTED_GOOGLE_CLIENT_IDS = [
  Deno.env.get('GOOGLE_CLIENT_ID') ??
    '685830532324-8o3i1op8l7ivbqqf4h1hms6ou8am0081.apps.googleusercontent.com',
  '393370971048-sm2eibeko6mm38s15kjrellk36t5vrg0.apps.googleusercontent.com',
];

interface RequestBody {
  action: 'google_auth' | 'get_human_challenge' | 'register_local' | 'notify_signup' | 'notify_order' | 'notify_message' | 'send_summary' | 'notify_baume_order';
  adminToken?: string;
  turnstileToken?: string;
  challengeToken?: string;
  challengeAnswer?: string;
  honeypot?: string;
  fullName?: string;
  email?: string;
  passwordHash?: string;
  wantsEmailUpdates?: boolean;
  idToken?: string;
  phone?: string;
  orderId?: string;
  clientId?: string;
  messageId?: string;
  eventType?: 'created' | 'status_updated' | 'proof_submitted';
  senderRole?: 'client' | 'admin';
  messageType?: 'TEXT' | 'PROOF_REQUEST' | 'PROOF_SUBMITTED';
  senderName?: string;
  senderPhone?: string;
  senderEmail?: string;
  memberNumber?: number;
  subject?: string;
  message?: string;
}

interface OrderRow {
  id: string;
  order_number: string;
  client_id: string | null;
  client_name: string;
  client_phone: string;
  client_email: string | null;
  direction: string;
  service_type: string;
  country: string | null;
  operator_name: string | null;
  beneficiary_name: string | null;
  beneficiary_contact: string | null;
  amount_sent: number;
  currency_sent: string;
  commission_eur: number;
  net_receive: number;
  currency_receive: string;
  status: string;
  notes: string | null;
  created_at: string;
}

interface BaumeOrderRow {
  id: string;
  order_number: string;
  client_name: string;
  client_phone: string;
  client_email: string | null;
  product_name: string;
  quantity: number;
  unit_price_eur: number;
  delivery_fee_eur: number;
  total_eur: number;
  fulfillment: string;
  delivery_address: string | null;
  pickup_place: string | null;
  payment_method: string | null;
  payment_details: string | null;
  payment_proof_path: string | null;
  status: string;
  created_at: string;
}

interface ProfileRow {
  id: string;
  member_number: number;
  email: string | null;
  full_name: string;
  phone: string;
  auth_provider: string;
  wants_email_updates: boolean;
  is_blocked: boolean;
  is_active?: boolean;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function resolveBrevoSender(): { name: string; email: string } {
  const rawSender = Deno.env.get('BREVO_SENDER');
  if (rawSender) {
    const match = rawSender.match(/^(.*)<(.+)>$/);
    if (match) return { name: match[1].trim(), email: match[2].trim() };
    return { name: 'CHREOL EMPIRE TRANSFERT', email: rawSender.trim() };
  }
  return {
    name: (Deno.env.get('BREVO_SENDER_NAME') ?? 'CHREOL EMPIRE TRANSFERT').trim(),
    email: (Deno.env.get('BREVO_SENDER_EMAIL') ?? 'no-reply@chreolempire.com').trim(),
  };
}

function resolveAdminEmail(): string {
  return (Deno.env.get('ADMIN_OTP_EMAIL') || resolveBrevoSender().email).trim();
}

async function sendBrevoEmail(
  to: Array<{ email: string; name?: string }>,
  subject: string,
  htmlContent: string
): Promise<boolean> {
  const brevoKey = Deno.env.get('BREVO_API_KEY');
  if (!brevoKey || to.length === 0) return false;
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': brevoKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: resolveBrevoSender(),
      to,
      subject,
      htmlContent,
    }),
  });
  return res.ok;
}

async function sendTelegramMessage(
  text: string,
  options?: {
    parse_mode?: 'HTML';
    reply_markup?: { inline_keyboard: Array<Array<{ text: string; url: string }>> };
  }
): Promise<boolean> {
  const tgToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const tgChatId = Deno.env.get('TELEGRAM_CHAT_ID');
  if (!tgToken || !tgChatId) return false;
  const payload: Record<string, unknown> = { chat_id: tgChatId, text };
  if (options?.parse_mode) payload.parse_mode = options.parse_mode;
  if (options?.reply_markup) payload.reply_markup = options.reply_markup;
  const res = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.ok;
}

async function dispatchSignupNotifications(
  supabase: ReturnType<typeof createClient>,
  profile: ProfileRow
): Promise<{
  emailSent: boolean;
  telegramSent: boolean;
}> {
  const memberTag = `#${profile.member_number ?? 50001}`;
  const tgText = [
    `🆕 NOUVEL INSCRIT ${memberTag}`,
    `Nom : ${profile.full_name}`,
    `Téléphone : ${profile.phone}`,
    profile.email ? `Email : ${profile.email}` : 'Email : —',
    `Méthode : ${profile.auth_provider === 'google' ? 'Google Sign-In' : 'Inscription locale'}`,
  ].join('\n');

  const adminEmail = resolveAdminEmail();
  const adminHtml = premiumEmail({
    title: `Nouvel inscrit ${memberTag}`,
    preheader: `${profile.full_name} vient de créer un compte ${memberTag}.`,
    kicker: 'Notification interne',
    heading: `Nouvel inscrit ${memberTag}`,
    introHtml: 'Un nouveau compte client vient d’être activé. Les informations ci-dessous permettent de le retrouver.',
    bodyHtml: detailTable([
      { label: 'Nom', value: esc(profile.full_name), emphasize: true },
      { label: 'Téléphone', value: esc(profile.phone) },
      { label: 'Email', value: esc(profile.email || 'Non renseigné') },
      { label: 'Méthode', value: esc(profile.auth_provider) },
    ]),
    cta: { href: 'https://send.chreolempire.com/admin', label: 'Ouvrir l’administration' },
    audience: 'admin',
  });

  const [telegramSent, adminSent] = await Promise.all([
    sendTelegramMessage(tgText),
    sendBrevoEmail(
      [{ email: adminEmail, name: 'Admin CHREOL EMPIRE' }],
      `Nouvel inscrit ${memberTag} — ${profile.full_name}`,
      adminHtml
    ),
  ]);

  let loyaltyCard = null;
  if (profile.email?.trim() && profile.phone?.trim()) {
    try {
      const ensured = await ensureLoyaltyCard(supabase, {
        clientId: profile.id,
        fullName: profile.full_name,
        phone: profile.phone,
        email: profile.email,
      });
      loyaltyCard = ensured.card;
    } catch {
      loyaltyCard = null;
    }
  }

  let clientSent = false;
  if (profile.email?.trim() && profile.wants_email_updates) {
    const clientHtml = loyaltyCard
      ? buildLoyaltyWelcomeEmail({
          card: loyaltyCard,
          qrSrc: await loyaltyQrDataUrl(loyaltyCard),
          memberNumber: profile.member_number,
        })
      : premiumEmail({
          title: `Bienvenue ${memberTag}`,
          preheader: `Votre compte ${memberTag} est actif. Vous pouvez commander et suivre vos transferts.`,
          kicker: 'Compte client',
          heading: 'Bienvenue chez CHREOL EMPIRE',
          introHtml: `Bonjour <strong>${esc(profile.full_name)}</strong>, votre compte client <strong>${esc(memberTag)}</strong> est actif.`,
          bodyHtml: `
        ${detailTable([
          { label: 'Numéro de compte', value: esc(memberTag), emphasize: true },
          { label: 'Téléphone', value: esc(profile.phone) },
          { label: 'Email de suivi', value: esc(profile.email || 'Non renseigné') },
        ])}
        <p style="margin:14px 0 0 0;font-size:13px;line-height:1.65;color:#3F342C;">Depuis votre espace client, vous suivez vos commandes, consultez votre carte de fidélité et échangez avec le support. Une nouvelle opération se prépare depuis la page commande.</p>
      `,
          cta: { href: 'https://send.chreolempire.com/client', label: 'Ouvrir mon espace client' },
          secondaryLinks: [{ href: 'https://send.chreolempire.com/commande', label: 'Passer une commande' }],
        });
    clientSent = await sendBrevoEmail(
      [{ email: profile.email.trim(), name: profile.full_name }],
      loyaltyCard
        ? `Bienvenue, votre carte fidélité ${loyaltyCard.card_number}`
        : `Bienvenue ${memberTag} — CHREOL EMPIRE TRANSFERT`,
      clientHtml
    );
  }

  return { emailSent: adminSent || clientSent, telegramSent };
}

async function isValidAdminToken(
  supabase: ReturnType<typeof createClient>,
  token: string | undefined
): Promise<boolean> {
  const raw = (token ?? '').trim();
  if (!raw) return false;
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hash = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const { data } = await supabase
    .from('admin_sessions')
    .select('id')
    .eq('token_hash', hash)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();
  return Boolean(data);
}

async function signChallengePayload(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function createHumanChallenge(secret: string): Promise<{ question: string; token: string }> {
  const rand = new Uint32Array(2);
  crypto.getRandomValues(rand);
  const a = 2 + (rand[0] % 8);
  const b = 1 + (rand[1] % 8);
  const expected = a + b;
  const exp = Date.now() + 5 * 60 * 1000;
  const nonce = crypto.randomUUID().slice(0, 8);
  const raw = `${expected}:${exp}:${nonce}`;
  const sig = await signChallengePayload(raw, secret);
  return {
    question: `${a} + ${b} = ?`,
    token: `${exp}.${nonce}.${sig}`,
  };
}

async function verifyHumanChallenge(
  token: string | undefined,
  answer: string | undefined,
  secret: string
): Promise<boolean> {
  const cleanToken = (token ?? '').trim();
  const cleanAns = Number.parseInt((answer ?? '').trim(), 10);
  if (!cleanToken || !Number.isFinite(cleanAns)) return false;
  const parts = cleanToken.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const exp = Number.parseInt(expStr, 10);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expectedSig = await signChallengePayload(`${cleanAns}:${exp}:${nonce}`, secret);
  return expectedSig === sig;
}

async function verifyTurnstileToken(token: string | undefined, remoteIp: string): Promise<boolean> {
  const secret = Deno.env.get('TURNSTILE_SECRET_KEY')?.trim();
  if (!secret) return true; // Non configuré -> mode permissif en attendant les clés
  const clean = (token ?? '').trim();
  if (!clean) return false;

  const form = new URLSearchParams();
  form.set('secret', secret);
  form.set('response', clean);
  if (remoteIp && remoteIp !== 'unknown') form.set('remoteip', remoteIp);

  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { success?: boolean };
  return Boolean(data.success);
}

function extractClientIp(req: Request): string {
  const cf = req.headers.get('cf-connecting-ip')?.trim();
  if (cf) return cf;
  const xff = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (xff) return xff;
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

async function checkAndLogSecurity(
  supabase: ReturnType<typeof createClient>,
  req: Request,
  body: RequestBody
): Promise<{ blocked: boolean; reason?: string }> {
  const ip = extractClientIp(req);
  if (ip === 'unknown') return { blocked: false };

  try {
    const { data: ban } = await supabase
      .from('blocked_ips')
      .select('ip, reason, banned_until')
      .eq('ip', ip)
      .maybeSingle();

    if (ban && (!ban.banned_until || new Date(ban.banned_until).getTime() > Date.now())) {
      return { blocked: true, reason: ban.reason };
    }

    const email = (body.senderEmail ?? '').trim().toLowerCase();
    const rawPayload = JSON.stringify(body).toLowerCase();
    const isFakeDomain = email.endsWith('@example.com') || email.endsWith('@test.com');
    const isXssOrScanner =
      rawPayload.includes('<img ') ||
      rawPayload.includes('onerror=') ||
      rawPayload.includes('<script') ||
      rawPayload.includes('artex');
    const isSuspicious = isFakeDomain || isXssOrScanner;

    await supabase.from('security_audit_logs').insert({
      ip,
      action: body.action ?? 'unknown',
      email: email || null,
      phone: (body.senderPhone ?? body.phone ?? '').trim() || null,
      user_agent: req.headers.get('user-agent')?.slice(0, 200) || null,
      is_suspicious: isSuspicious,
    });

    if (isSuspicious) {
      await supabase.from('blocked_ips').upsert({
        ip,
        reason: isFakeDomain
          ? `Auto-ban: email factice (${email})`
          : `Auto-ban: payload suspect / XSS (${body.action ?? 'unknown'})`,
        auto_banned: true,
        banned_until: null,
      });
      return { blocked: true, reason: 'Activité suspecte détectée' };
    }

    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const { count } = await supabase
      .from('security_audit_logs')
      .select('id', { count: 'exact', head: true })
      .eq('ip', ip)
      .gte('created_at', fiveMinAgo);

    if ((count ?? 0) > 15) {
      await supabase.from('blocked_ips').upsert({
        ip,
        reason: `Auto-ban: rafale (${count} req / 5 min)`,
        auto_banned: true,
        banned_until: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      });
      return { blocked: true, reason: 'Trop de requêtes' };
    }
  } catch {
    // Ne bloque pas si la migration 012 n'est pas encore appliquée
  }

  return { blocked: false };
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

    const body = (await req.json()) as RequestBody;
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const sec = await checkAndLogSecurity(supabase, req, body);
    if (sec.blocked) {
      return jsonResponse({ error: 'Accès refusé (IP bloquée).' }, 403);
    }

    const requiresAdminAuth =
      (body.action === 'notify_order' && body.eventType === 'status_updated') ||
      (body.action === 'notify_baume_order' && body.eventType === 'status_updated') ||
      (body.action === 'notify_message' && body.senderRole === 'admin');

    if (requiresAdminAuth) {
      const okAdmin = await isValidAdminToken(supabase, body.adminToken);
      if (!okAdmin) {
        return jsonResponse({ error: 'Session administrateur requise.' }, 401);
      }
    }

    // 0a. Défi anti-robot autonome (sans dépendance Cloudflare)
    if (body.action === 'get_human_challenge') {
      const challenge = await createHumanChallenge(serviceRoleKey);
      return jsonResponse(challenge);
    }

    // 0b. Inscription locale protégée par anti-robot (Turnstile OU défi HMAC + honeypot)
    if (body.action === 'register_local') {
      const ip = extractClientIp(req);

      if ((body.honeypot ?? '').trim() !== '') {
        if (ip !== 'unknown') {
          await supabase.from('blocked_ips').upsert({
            ip,
            reason: 'Auto-ban: honeypot rempli par un bot',
            auto_banned: true,
            banned_until: null,
          });
        }
        return jsonResponse({ error: 'Vérification anti-robot échouée.' }, 403);
      }

      const turnstileSecret = Deno.env.get('TURNSTILE_SECRET_KEY')?.trim();
      if (turnstileSecret) {
        const humanOk = await verifyTurnstileToken(body.turnstileToken, ip);
        if (!humanOk) {
          return jsonResponse({ error: 'Vérification anti-robot échouée. Cochez la case puis réessayez.' }, 403);
        }
      } else {
        const challengeOk = await verifyHumanChallenge(
          body.challengeToken,
          body.challengeAnswer,
          serviceRoleKey
        );
        if (!challengeOk) {
          return jsonResponse(
            { error: 'Vérification « Je ne suis pas un robot » invalide ou expirée.' },
            403
          );
        }
      }

      const fullName = (body.fullName ?? '').trim();
      const phone = (body.phone ?? '').trim();
      const email = (body.email ?? '').trim().toLowerCase();
      const passwordHash = (body.passwordHash ?? '').trim();
      const wantsEmailUpdates = Boolean(body.wantsEmailUpdates);

      if (!fullName || !phone || !email || !passwordHash) {
        return jsonResponse({ error: 'Tous les champs obligatoires doivent être remplis.' }, 400);
      }
      if (/@(example|test)\./i.test(email) || /(<script|<img|onerror=|javascript:)/i.test(fullName)) {
        return jsonResponse({ error: 'Données d’inscription refusées.' }, 403);
      }

      const profileInsert = {
        full_name: fullName,
        phone,
        email,
        wants_email_updates: wantsEmailUpdates,
        auth_provider: 'local' as const,
        password_hash: passwordHash,
        phone_digits: phone.replace(/\D/g, ''),
      };

      const { data: created, error: createErr } = await supabase
        .from('client_profiles')
        .insert(profileInsert)
        .select('id, member_number, email, full_name, phone, avatar_url, auth_provider, wants_email_updates, is_blocked, created_at')
        .single<ProfileRow>();

      if (createErr || !created) {
        const msg = createErr?.message ?? 'Création profil échouée.';
        return jsonResponse(
          { error: msg.includes('duplicate') ? 'Un compte existe déjà avec cet email.' : msg },
          400
        );
      }

      const dispatch = await dispatchSignupNotifications(supabase, created);
      return jsonResponse({ profile: created, ...dispatch });
    }

    // 1. Authentification Google (sans email de confirmation)
    if (body.action === 'google_auth') {
      if (!body.idToken) {
        return jsonResponse({ error: 'idToken Google requis.' }, 400);
      }

      const tokenRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(body.idToken)}`
      );
      if (!tokenRes.ok) {
        return jsonResponse({ error: 'Jeton Google invalide ou expiré.' }, 401);
      }
      const gData = (await tokenRes.json()) as {
        sub?: string;
        email?: string;
        email_verified?: string | boolean;
        name?: string;
        picture?: string;
        aud?: string;
      };
      if (!gData.sub || !gData.email) {
        return jsonResponse({ error: 'Profil Google incomplet.' }, 400);
      }
      if (gData.email_verified === false || gData.email_verified === 'false') {
        return jsonResponse({ error: 'Email Google non vérifié.' }, 401);
      }
      if (gData.aud && !EXPECTED_GOOGLE_CLIENT_IDS.includes(gData.aud)) {
        return jsonResponse({ error: 'Client ID Google non autorisé.' }, 401);
      }

      const { data: existing } = await supabase
        .from('client_profiles')
        .select('*')
        .or(`google_sub.eq.${gData.sub},email.eq.${gData.email}`)
        .maybeSingle();

      if (existing) {
        if (existing.is_blocked) {
          return jsonResponse({ error: 'Votre compte a été suspendu. Contactez le support.' }, 403);
        }
        if (existing.is_active === false) {
          return jsonResponse({ error: 'Votre compte a été désactivé. Contactez le support.' }, 403);
        }
        const patch: Record<string, unknown> = {
          google_sub: gData.sub,
          avatar_url: gData.picture ?? existing.avatar_url,
          auth_provider: 'google',
          updated_at: new Date().toISOString(),
        };
        if (body.phone?.trim()) {
          patch.phone = body.phone.trim();
        }
        const { data: updated } = await supabase
          .from('client_profiles')
          .update(patch)
          .eq('id', existing.id)
          .select('*')
          .single();

        return jsonResponse({
          profile: updated ?? existing,
          needsPhone: !(updated?.phone || existing.phone),
        });
      }

      if (!body.phone?.trim()) {
        return jsonResponse({
          needsPhone: true,
          googlePreview: {
            email: gData.email,
            name: gData.name ?? gData.email.split('@')[0],
            picture: gData.picture ?? '',
          },
        });
      }

      const { data: created, error: createErr } = await supabase
        .from('client_profiles')
        .insert({
          email: gData.email,
          full_name: gData.name ?? gData.email.split('@')[0],
          phone: body.phone.trim(),
          avatar_url: gData.picture ?? null,
          auth_provider: 'google',
          google_sub: gData.sub,
          wants_email_updates: true,
        })
        .select('*')
        .single<ProfileRow>();

      if (createErr || !created) {
        return jsonResponse({ error: createErr?.message ?? 'Création profil échouée.' }, 500);
      }

      await dispatchSignupNotifications(supabase, created);
      return jsonResponse({ profile: created, needsPhone: false });
    }

    // 2. Notification d'inscription (Email + Telegram)
    if (body.action === 'notify_signup') {
      if (!body.clientId) return jsonResponse({ error: 'clientId requis.' }, 400);
      const { data: profile, error: profErr } = await supabase
        .from('client_profiles')
        .select('*')
        .eq('id', body.clientId)
        .single<ProfileRow>();

      if (profErr || !profile) {
        return jsonResponse({ error: 'Profil introuvable.' }, 404);
      }
      const res = await dispatchSignupNotifications(supabase, profile);
      return jsonResponse(res);
    }

    // 3. Notification de commande (Email client + admin + Telegram)
    if (body.action === 'notify_order') {
      if (!body.orderId) return jsonResponse({ error: 'orderId requis.' }, 400);

      const { data: order, error: fetchErr } = await supabase
        .from('client_orders')
        .select('*')
        .eq('id', body.orderId)
        .single<OrderRow>();

      if (fetchErr || !order) {
        return jsonResponse({ error: 'Commande introuvable.' }, 404);
      }

      const ctx = buildOrderContext(order);
      const html = buildOrderEmailHtml(ctx);
      const subject = `Commande ${ctx.numero} — ${ctx.statut_lib}`;
      const isStatusUpdate = body.eventType === 'status_updated';

      const emailTasks: Promise<boolean>[] = [];
      if (order.client_email?.trim()) {
        emailTasks.push(
          sendBrevoEmail([{ email: order.client_email.trim(), name: order.client_name }], subject, html)
        );
      }
      if (!isStatusUpdate) {
        const adminEmail = resolveAdminEmail();
        if (adminEmail && adminEmail !== order.client_email?.trim()) {
          emailTasks.push(
            sendBrevoEmail(
              [{ email: adminEmail, name: 'Admin CHREOL EMPIRE' }],
              `Nouvelle commande ${ctx.numero} — ${order.client_name}`,
              html
            )
          );
        }
      }

      const tgPayload = buildOrderTelegramPayload(ctx, isStatusUpdate);

      const [emailResults, telegramSent] = await Promise.all([
        Promise.all(emailTasks),
        sendTelegramMessage(tgPayload.text, {
          parse_mode: tgPayload.parse_mode,
          reply_markup: tgPayload.reply_markup,
        }),
      ]);

      return jsonResponse({
        emailSent: emailResults.some(Boolean),
        telegramSent,
      });
    }

    // 4. Notification de message interne / Support (Email + Telegram)
    if (body.action === 'notify_message') {
      const senderRole = body.senderRole ?? 'client';
      const messageType = body.messageType ?? 'TEXT';
      const senderName = (body.senderName ?? '').trim() || 'Client';
      const senderPhone = (body.senderPhone ?? '').trim() || '—';
      const senderEmail = (body.senderEmail ?? '').trim();
      const subject = (body.subject ?? '').trim() || 'Messagerie CHREOL EMPIRE';
      const message = (body.message ?? '').trim();
      const memberTag = body.memberNumber ? `#${body.memberNumber}` : 'Visiteur';

      if (!message) {
        return jsonResponse({ error: 'Message vide.' }, 400);
      }

      // Réponse de l'admin ou demande de preuve -> notifier le client par email si renseigné
      if (senderRole === 'admin') {
        let clientSent = false;
        if (senderEmail) {
          const isProofReq = messageType === 'PROOF_REQUEST';
          const clientHtml = premiumEmail({
            title: isProofReq ? 'Preuve de paiement demandée' : 'Réponse du support',
            preheader: isProofReq
              ? 'Une preuve de paiement est attendue pour poursuivre votre dossier.'
              : 'Le support CHREOL EMPIRE vous a répondu.',
            kicker: isProofReq ? 'Action requise' : 'Messagerie',
            heading: isProofReq ? 'Preuve de paiement demandée' : 'Réponse du support',
            introHtml: `Bonjour <strong>${esc(senderName)}</strong> (${esc(memberTag)}), ${
              isProofReq
                ? 'notre équipe a besoin de votre preuve de paiement pour poursuivre le traitement.'
                : 'voici la réponse de notre équipe.'
            }`,
            bodyHtml: `<div style="margin-top:16px;background:#FFFFFF;border:1px solid #E4D3B4;border-radius:10px;padding:14px 16px;font-size:14px;line-height:1.6;white-space:pre-wrap;">${esc(message)}</div>`,
            cta: {
              href: 'https://send.chreolempire.com/client',
              label: isProofReq ? 'Envoyer ma preuve de paiement' : 'Répondre dans mon espace client',
            },
          });
          clientSent = await sendBrevoEmail(
            [{ email: senderEmail, name: senderName }],
            isProofReq
              ? `Action requise : Preuve de paiement (${memberTag}) — CHREOL EMPIRE`
              : `Réponse Support (${memberTag}) — CHREOL EMPIRE`,
            clientHtml
          );
        }
        return jsonResponse({ emailSent: clientSent, telegramSent: false });
      }

      const tgPrefix =
        messageType === 'PROOF_SUBMITTED'
          ? `📄 PREUVE DE PAIEMENT REÇUE (${memberTag})`
          : `💬 MESSAGE INTERNE (${memberTag})`;

      const tgText = [
        tgPrefix,
        `De : ${senderName} (${senderPhone})`,
        senderEmail ? `Email : ${senderEmail}` : '',
        `Objet : ${subject}`,
        `Message : ${message}`,
      ]
        .filter(Boolean)
        .join('\n');

      const adminEmail = resolveAdminEmail();
      const adminHtml = premiumEmail({
        title: tgPrefix,
        preheader: `${senderName} a écrit au support.`,
        kicker: 'Messagerie interne',
        heading: tgPrefix,
        introHtml: 'Un message client attend une lecture dans l’administration.',
        bodyHtml: `
          ${detailTable([
            { label: 'Client', value: `${esc(senderName)} · ${esc(senderPhone)}`, emphasize: true },
            { label: 'Email', value: esc(senderEmail || 'Non renseigné') },
            { label: 'Objet', value: esc(subject) },
          ])}
          <div style="margin-top:14px;background:#FFFFFF;border:1px solid #E4D3B4;border-radius:10px;padding:14px 16px;font-size:14px;line-height:1.6;white-space:pre-wrap;">${esc(message)}</div>
        `,
        cta: { href: 'https://send.chreolempire.com/admin', label: 'Ouvrir la messagerie admin' },
        audience: 'admin',
      });

      const [telegramSent, adminSent] = await Promise.all([
        sendTelegramMessage(tgText),
        sendBrevoEmail(
          [{ email: adminEmail, name: 'Support CHREOL EMPIRE' }],
          `[Support ${memberTag}] ${subject}`,
          adminHtml
        ),
      ]);

      let clientSent = false;
      if (senderEmail) {
        const copyHtml = premiumEmail({
          title: `Message reçu : ${subject}`,
          preheader: 'Votre message a bien été transmis à l’équipe CHREOL EMPIRE.',
          kicker: 'Accusé de réception',
          heading: 'Votre message est bien arrivé',
          introHtml: `Bonjour <strong>${esc(senderName)}</strong>, notre équipe a reçu votre message. Vous recevrez la réponse dans votre espace client.`,
          bodyHtml: `
            ${detailTable([{ label: 'Objet', value: esc(subject), emphasize: true }])}
            <div style="margin-top:14px;background:#FFFFFF;border:1px solid #E4D3B4;border-radius:10px;padding:14px 16px;font-size:14px;line-height:1.6;white-space:pre-wrap;">${esc(message)}</div>
          `,
          cta: { href: 'https://send.chreolempire.com/client', label: 'Suivre la conversation' },
        });
        clientSent = await sendBrevoEmail(
          [{ email: senderEmail, name: senderName }],
          `Message reçu : ${subject} — CHREOL EMPIRE`,
          copyHtml
        );
      }

      return jsonResponse({ emailSent: adminSent || clientSent, telegramSent });
    }

    // 5. Envoi du récapitulatif complet des commandes au client connecté
    if (body.action === 'send_summary') {
      if (!body.clientId) return jsonResponse({ error: 'clientId requis.' }, 400);

      const { data: profile } = await supabase
        .from('client_profiles')
        .select('*')
        .eq('id', body.clientId)
        .single();

      if (!profile?.email) {
        return jsonResponse({ error: 'Aucune adresse email associée à ce compte.' }, 400);
      }

      const { data: orders } = await supabase
        .from('client_orders')
        .select('*')
        .eq('client_id', body.clientId)
        .order('created_at', { ascending: false })
        .limit(50);

      const rows = (orders as OrderRow[]) ?? [];
      const rowsHtml = rows
        .map((o) => {
          const svc = formatService(o.service_type, o.operator_name);
          const st = formatStatus(o.status);
          const sentFmt = formatAmountByCurrency(Number(o.amount_sent), o.currency_sent);
          const netFmt = formatAmountByCurrency(Number(o.net_receive), o.currency_receive);
          return `
          <tr>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;font-weight:700;">${esc(o.order_number)}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;">${esc(new Date(o.created_at).toLocaleDateString('fr-FR'))}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;">${esc(svc.label)}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;">${esc(sentFmt)} → ${esc(netFmt)}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;font-weight:700;">${esc(st.label)}</td>
          </tr>`;
        })
        .join('');

      const sent = await sendBrevoEmail(
        [{ email: profile.email, name: profile.full_name }],
        `Récapitulatif de vos ${rows.length} commande(s) — CHREOL EMPIRE TRANSFERT`,
        premiumEmail({
          title: 'Récapitulatif de vos commandes',
          preheader: `Historique de vos ${rows.length} commande(s) CHREOL EMPIRE.`,
          kicker: 'Historique client',
          heading: 'Récapitulatif de vos commandes',
          introHtml: `Bonjour <strong>${esc(profile.full_name)}</strong>, voici l’historique de vos ${rows.length} commande(s). Chaque ligne indique le service, le montant et le statut.`,
          bodyHtml: `
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background:#FFFFFF;border:1px solid #E4D3B4;border-collapse:collapse;font-size:12px;">
              <thead>
                <tr style="background:#EFE4D2;text-align:left;">
                  <th style="padding:8px;">N° Commande</th>
                  <th style="padding:8px;">Date</th>
                  <th style="padding:8px;">Service</th>
                  <th style="padding:8px;">Montant</th>
                  <th style="padding:8px;">Statut</th>
                </tr>
              </thead>
              <tbody>${rowsHtml || '<tr><td colspan="5" style="padding:12px;text-align:center;">Aucune commande enregistrée.</td></tr>'}</tbody>
            </table>
          `,
          cta: { href: 'https://send.chreolempire.com/client', label: 'Ouvrir mon espace client' },
        })
      );

      if (!sent) {
        return jsonResponse({ error: 'Envoi Brevo échoué (vérifiez BREVO_API_KEY).' }, 500);
      }

      return jsonResponse({ sent: true, count: rows.length });
    }

    if (body.action === 'notify_baume_order') {
      if (!body.orderId) return jsonResponse({ error: 'orderId requis.' }, 400);

      const { data: order, error: fetchErr } = await supabase
        .from('baume_orders')
        .select('*')
        .eq('id', body.orderId)
        .single<BaumeOrderRow>();

      if (fetchErr || !order) {
        return jsonResponse({ error: 'Commande baume introuvable.' }, 404);
      }

      const isStatusUpdate = body.eventType === 'status_updated';
      const isProofSubmitted = body.eventType === 'proof_submitted';
      const statusLabel: Record<string, string> = {
        EN_ATTENTE: 'En attente',
        EN_COURS: 'En cours',
        ENVOYE: 'Envoyée / prête',
        PAYE: 'Payée',
        ANNULE: 'Annulée',
      };
      const fulfillmentLabel =
        order.fulfillment === 'LIVRAISON'
          ? `Livraison · ${Number(order.delivery_fee_eur).toFixed(2)} € · uniquement dans un rayon de 5 km autour de Platia Amerikis`
          : 'Retrait sur place';
      const place =
        order.fulfillment === 'LIVRAISON'
          ? order.delivery_address || 'Adresse non renseignée'
          : order.pickup_place || 'Platia Amerikis, Athènes';
      const trackUrl = `https://send.chreolempire.com/baumes.html?order=${encodeURIComponent(order.order_number)}`;
      const subject = isProofSubmitted
        ? `Preuve de paiement baume ${order.order_number} — ${order.client_name}`
        : isStatusUpdate
          ? `Suivi baume ${order.order_number} — ${statusLabel[order.status] ?? order.status}`
          : `Commande baume ${order.order_number} — ${order.client_name}`;

      const details = detailTable([
        { label: 'N° commande', value: esc(order.order_number), emphasize: true },
        { label: 'Produit', value: `${esc(order.product_name)} × ${esc(order.quantity)}` },
        { label: 'Client', value: `${esc(order.client_name)} · ${esc(order.client_phone)}` },
        { label: 'Email', value: esc(order.client_email || 'Non renseigné') },
        { label: 'Réception', value: esc(fulfillmentLabel) },
        { label: order.fulfillment === 'LIVRAISON' ? 'Adresse' : 'Retrait', value: esc(place) },
        { label: 'Paiement', value: esc(order.payment_details || order.payment_method || 'Non renseigné') },
        { label: 'Preuve', value: order.payment_proof_path ? 'Jointe' : 'Non jointe' },
        { label: 'Total', value: `${Number(order.total_eur).toFixed(2)} €`, emphasize: true },
        { label: 'Statut', value: esc(statusLabel[order.status] ?? order.status) },
      ]);

      const clientHtml = premiumEmail({
        title: subject,
        preheader: `Votre commande ${order.order_number} est enregistrée.`,
        kicker: 'Commande baume',
        heading: isProofSubmitted
          ? 'Preuve de paiement reçue'
          : isStatusUpdate
            ? 'Mise à jour de votre commande'
            : 'Commande baume enregistrée',
        introHtml: `Bonjour <strong>${esc(order.client_name)}</strong>, ${
          isProofSubmitted
            ? 'votre preuve de paiement a bien été enregistrée.'
            : isStatusUpdate
              ? 'le statut de votre commande baume a été mis à jour.'
              : 'votre commande baume est enregistrée. Conservez le numéro pour le suivi.'
        }`,
        bodyHtml: details,
        cta: { href: trackUrl, label: 'Suivre ma commande' },
      });

      const adminHtml = premiumEmail({
        title: subject,
        preheader: `${order.client_name} · ${order.product_name}`,
        kicker: 'Notification interne',
        heading: isProofSubmitted
          ? 'Preuve de paiement baume'
          : isStatusUpdate
            ? 'Statut commande baume'
            : 'Nouvelle commande baume',
        introHtml: isProofSubmitted
          ? 'Un client a joint une preuve de paiement sur une commande baume.'
          : 'Une commande baume attend un traitement dans l’administration.',
        bodyHtml: details,
        cta: { href: 'https://send.chreolempire.com/admin', label: 'Ouvrir l’administration' },
        audience: 'admin',
      });

      const emailTasks: Promise<boolean>[] = [];
      if (order.client_email?.trim() && !isProofSubmitted) {
        emailTasks.push(
          sendBrevoEmail([{ email: order.client_email.trim(), name: order.client_name }], subject, clientHtml)
        );
      }
      if (!isStatusUpdate) {
        const adminEmail = resolveAdminEmail();
        if (adminEmail && adminEmail !== order.client_email?.trim()) {
          emailTasks.push(
            sendBrevoEmail([{ email: adminEmail, name: 'Admin CHREOL EMPIRE' }], subject, adminHtml)
          );
        }
      }

      const tgText = [
        isProofSubmitted
          ? `🧴 PREUVE BAUME ${order.order_number}`
          : isStatusUpdate
            ? `🧴 SUIVI BAUME ${order.order_number}`
            : `🧴 NOUVELLE COMMANDE BAUME ${order.order_number}`,
        `Client : ${order.client_name} (${order.client_phone})`,
        order.client_email ? `Email : ${order.client_email}` : 'Email : —',
        `Produit : ${order.product_name} × ${order.quantity}`,
        `Réception : ${fulfillmentLabel}`,
        `${order.fulfillment === 'LIVRAISON' ? 'Adresse' : 'Retrait'} : ${place}`,
        `Paiement : ${order.payment_details || order.payment_method || '—'}`,
        `Preuve : ${order.payment_proof_path ? 'jointe' : 'non jointe'}`,
        `Total : ${Number(order.total_eur).toFixed(2)} €`,
        `Statut : ${statusLabel[order.status] ?? order.status}`,
      ].join('\n');

      const [emailResults, telegramSent] = await Promise.all([
        Promise.all(emailTasks),
        sendTelegramMessage(tgText),
      ]);

      return jsonResponse({
        emailSent: emailResults.some(Boolean),
        telegramSent,
      });
    }

    return jsonResponse({ error: 'Action invalide.' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Erreur interne' },
      500
    );
  }
});
