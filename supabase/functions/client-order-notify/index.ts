// Supabase Edge Function: client-order-notify
// Gère :
//  1) google_auth : vérifie le token Google et crée/retrouve le profil client sans email de confirmation
//  2) notify_signup : envoie Email + Telegram lors d'une nouvelle inscription (#50001+)
//  3) notify_order : envoie Email (client + admin) + Telegram lors d'une commande ou mise à jour de statut
//  4) notify_message : envoie Email + Telegram lors d'un message interne / support client
//  5) send_summary : envoie le récapitulatif des commandes du client par email

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  buildOrderContext,
  escapeHtml as esc,
  formatAmountByCurrency,
  formatService,
  formatStatus,
} from './taxonomy.ts';
import { buildOrderEmailHtml, buildOrderTelegramPayload } from './templates.ts';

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
  action: 'google_auth' | 'notify_signup' | 'notify_order' | 'notify_message' | 'send_summary';
  idToken?: string;
  phone?: string;
  orderId?: string;
  clientId?: string;
  messageId?: string;
  eventType?: 'created' | 'status_updated';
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

interface ProfileRow {
  id: string;
  member_number: number;
  email: string | null;
  full_name: string;
  phone: string;
  auth_provider: string;
  wants_email_updates: boolean;
  is_blocked: boolean;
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

async function dispatchSignupNotifications(profile: ProfileRow): Promise<{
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
  const adminHtml = `
    <div style="font-family:Arial,sans-serif;background:#FAF6EE;padding:20px;border:2px solid #C59A4A;border-radius:10px;color:#171310;">
      <h2 style="color:#92400E;margin-top:0;">Nouvel inscrit ${esc(memberTag)} — CHREOL EMPIRE</h2>
      <p><strong>Nom :</strong> ${esc(profile.full_name)}</p>
      <p><strong>Téléphone :</strong> ${esc(profile.phone)}</p>
      <p><strong>Email :</strong> ${esc(profile.email || 'Non renseigné')}</p>
      <p><strong>Méthode :</strong> ${esc(profile.auth_provider)}</p>
    </div>
  `;

  const [telegramSent, adminSent] = await Promise.all([
    sendTelegramMessage(tgText),
    sendBrevoEmail(
      [{ email: adminEmail, name: 'Admin CHREOL EMPIRE' }],
      `Nouvel inscrit ${memberTag} — ${profile.full_name}`,
      adminHtml
    ),
  ]);

  let clientSent = false;
  if (profile.email?.trim() && profile.wants_email_updates) {
    const clientHtml = `
      <div style="font-family:Arial,sans-serif;background:#FAF6EE;padding:20px;border:2px solid #C59A4A;border-radius:10px;color:#171310;">
        <h2 style="color:#92400E;margin-top:0;">Bienvenue chez CHREOL EMPIRE TRANSFERT !</h2>
        <p>Bonjour <strong>${esc(profile.full_name)}</strong>,</p>
        <p>Votre compte client <strong>${esc(memberTag)}</strong> est activé sans délai.</p>
        <p>Accédez à votre tableau de bord pour passer commande et suivre vos transferts : <a href="https://send.chreolempire.com/client">send.chreolempire.com/client</a></p>
      </div>
    `;
    clientSent = await sendBrevoEmail(
      [{ email: profile.email.trim(), name: profile.full_name }],
      `Bienvenue ${memberTag} — CHREOL EMPIRE TRANSFERT`,
      clientHtml
    );
  }

  return { emailSent: adminSent || clientSent, telegramSent };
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

      await dispatchSignupNotifications(created);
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
      const res = await dispatchSignupNotifications(profile);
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
          const clientHtml = `
            <div style="font-family:Arial,sans-serif;background:#FAF6EE;padding:20px;border:2px solid #C59A4A;border-radius:10px;color:#171310;">
              <h2 style="color:#92400E;margin-top:0;">${
                isProofReq
                  ? 'Demande de preuve de paiement — CHREOL EMPIRE'
                  : 'Nouveau message du Support — CHREOL EMPIRE'
              }</h2>
              <p>Bonjour <strong>${esc(senderName)}</strong> (${esc(memberTag)}),</p>
              <div style="background:#FFFFFF;border:1px solid #D9C398;border-radius:8px;padding:12px;white-space:pre-wrap;">${esc(message)}</div>
              <p style="margin-top:14px;">
                <a href="https://send.chreolempire.com/client" style="display:inline-block;padding:10px 18px;background:#C59A4A;color:#171310;text-decoration:none;font-weight:800;border-radius:8px;">
                  ${isProofReq ? 'Envoyer ma preuve de paiement' : 'Répondre dans mon espace client'}
                </a>
              </p>
            </div>
          `;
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
      const adminHtml = `
        <div style="font-family:Arial,sans-serif;background:#FAF6EE;padding:20px;border:2px solid #C59A4A;border-radius:10px;color:#171310;">
          <h2 style="color:#92400E;margin-top:0;">${esc(tgPrefix)} — CHREOL EMPIRE</h2>
          <p><strong>Client :</strong> ${esc(senderName)} (${esc(senderPhone)})</p>
          <p><strong>Email :</strong> ${esc(senderEmail || 'Non renseigné')}</p>
          <p><strong>Objet :</strong> ${esc(subject)}</p>
          <div style="background:#FFFFFF;border:1px solid #D9C398;border-radius:8px;padding:12px;margin-top:10px;white-space:pre-wrap;">${esc(message)}</div>
        </div>
      `;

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
        const copyHtml = `
          <div style="font-family:Arial,sans-serif;background:#FAF6EE;padding:20px;border:2px solid #C59A4A;border-radius:10px;color:#171310;">
            <h2 style="color:#92400E;margin-top:0;">Confirmation de votre message — CHREOL EMPIRE</h2>
            <p>Bonjour <strong>${esc(senderName)}</strong>, notre équipe a bien reçu votre message :</p>
            <p><strong>Objet :</strong> ${esc(subject)}</p>
            <div style="background:#FFFFFF;border:1px solid #D9C398;border-radius:8px;padding:12px;white-space:pre-wrap;">${esc(message)}</div>
          </div>
        `;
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
        `
          <div style="font-family:Arial,sans-serif;background:#FAF6EE;padding:20px;border:2px solid #C59A4A;border-radius:10px;color:#171310;">
            <h2 style="color:#92400E;margin-top:0;">CHREOL EMPIRE — Récapitulatif de vos commandes</h2>
            <p>Bonjour <strong>${esc(profile.full_name)}</strong> (${esc(profile.phone)}), voici l'historique de vos ${rows.length} commande(s) :</p>
            <table width="100%" cellpadding="0" cellspacing="0" style="background:#FFFFFF;border:1px solid #D9C398;border-collapse:collapse;font-size:12px;">
              <thead>
                <tr style="background:#E8D8B8;text-align:left;">
                  <th style="padding:8px;">N° Commande</th>
                  <th style="padding:8px;">Date</th>
                  <th style="padding:8px;">Service</th>
                  <th style="padding:8px;">Montant</th>
                  <th style="padding:8px;">Statut</th>
                </tr>
              </thead>
              <tbody>${rowsHtml || '<tr><td colspan="5" style="padding:12px;text-align:center;">Aucune commande enregistrée.</td></tr>'}</tbody>
            </table>
            <p style="font-size:11px;color:#6B5E4F;margin-top:14px;">Consultez votre espace client à tout moment sur <a href="https://send.chreolempire.com/client">send.chreolempire.com/client</a>.</p>
          </div>
        `
      );

      if (!sent) {
        return jsonResponse({ error: 'Envoi Brevo échoué (vérifiez BREVO_API_KEY).' }, 500);
      }

      return jsonResponse({ sent: true, count: rows.length });
    }

    return jsonResponse({ error: 'Action invalide.' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Erreur interne' },
      500
    );
  }
});
