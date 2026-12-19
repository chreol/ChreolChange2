// Supabase Edge Function: client-order-notify
// Gère :
//  1) google_auth : vérifie le token Google et crée/retrouve le profil client sans email de confirmation
//  2) notify_signup : envoie Email + Telegram lors d'une nouvelle inscription (#50001+)
//  3) notify_order : envoie Email (client + admin) + Telegram lors d'une commande ou mise à jour de statut
//  4) notify_message : envoie Email + Telegram lors d'un message interne / support client
//  5) send_summary : envoie le récapitulatif des commandes du client par email

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const EXPECTED_GOOGLE_CLIENT_ID =
  Deno.env.get('GOOGLE_CLIENT_ID') ??
  '393370971048-sm2eibeko6mm38s15kjrellk36t5vrg0.apps.googleusercontent.com';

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

function esc(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

async function sendTelegramMessage(text: string): Promise<boolean> {
  const tgToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const tgChatId = Deno.env.get('TELEGRAM_CHAT_ID');
  if (!tgToken || !tgChatId) return false;
  const res = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: tgChatId, text }),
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

const ORDER_STATUS_META: Record<string, { label: string; bg: string; text: string; border: string }> = {
  EN_ATTENTE: { label: 'EN ATTENTE DE VALIDATION', bg: '#F3F4F6', text: '#374151', border: '#9CA3AF' },
  ENCAISSE: { label: 'ENCAISSÉ — EN ATTENTE D’ENVOI', bg: '#FEF3C7', text: '#92400E', border: '#C59A4A' },
  EN_COURS: { label: 'EN COURS DE TRAITEMENT', bg: '#DBEAFE', text: '#1E40AF', border: '#3B82F6' },
  ENVOYE: { label: 'ENVOYÉ AU BÉNÉFICIAIRE', bg: '#D1FAE5', text: '#065F46', border: '#10B981' },
  PAYE: { label: 'PAYÉ — DÉCAISSÉ AU CLIENT', bg: '#D1FAE5', text: '#065F46', border: '#10B981' },
  ANNULE: { label: 'ANNULÉ', bg: '#FEE2E2', text: '#991B1B', border: '#EF4444' },
};

function buildOrderEmailHtml(order: OrderRow): string {
  const st = ORDER_STATUS_META[order.status] ?? ORDER_STATUS_META.EN_ATTENTE;
  const trackUrl = `https://send.chreolempire.com/client?order=${encodeURIComponent(order.order_number)}`;

  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background-color:#171310;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#171310;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#FAF6EE;border:2px solid #C59A4A;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background-color:#111827;padding:18px 24px;border-bottom:3px solid #C59A4A;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="left" style="vertical-align:middle;">
                    <img src="https://send.chreolempire.com/assets/logo-chreol.png" alt="CHREOL EMPIRE" height="42" style="display:block;border:0;height:42px;width:auto;" />
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <div style="font-size:14px;font-weight:900;letter-spacing:0.06em;color:#F59E0B;">CHREOL EMPIRE TRANSFERT</div>
                    <div style="font-size:11px;font-style:italic;color:#D1D5DB;margin-top:2px;">Suivi de votre commande en temps réel</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 24px 0 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${st.bg};border:1.5px solid ${st.border};border-radius:8px;">
                <tr>
                  <td align="center" style="padding:10px 12px;font-size:12px;font-weight:800;letter-spacing:0.05em;color:${st.text};text-transform:uppercase;">
                    ${esc(st.label)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 24px;">
              <div style="font-size:11px;color:#6B5E4F;text-transform:uppercase;font-weight:700;">Commande N°</div>
              <div style="font-size:18px;font-weight:900;color:#171310;margin:2px 0 12px 0;">${esc(order.order_number)}</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#FFFFFF;border:1px solid #D9C398;border-radius:8px;">
                <tr><td style="padding:12px 14px;font-size:13px;color:#171310;">
                  <p style="margin:0 0 6px 0;"><strong>Client :</strong> ${esc(order.client_name)} (${esc(order.client_phone)})</p>
                  <p style="margin:0 0 6px 0;"><strong>Service :</strong> ${esc(order.service_type)} ${order.operator_name ? `(${esc(order.operator_name)})` : ''}</p>
                  <p style="margin:0 0 6px 0;"><strong>Bénéficiaire :</strong> ${esc(order.beneficiary_name || '—')} ${order.beneficiary_contact ? `· ${esc(order.beneficiary_contact)}` : ''}</p>
                  <p style="margin:0 0 6px 0;"><strong>Montant envoyé / déposé :</strong> ${Number(order.amount_sent).toLocaleString('fr-FR')} ${esc(order.currency_sent)}</p>
                  <p style="margin:0 0 6px 0;"><strong>Commission :</strong> ${Number(order.commission_eur).toFixed(2)} €</p>
                  <p style="margin:0;"><strong>Net à recevoir :</strong> <strong style="color:#065F46;">${Number(order.net_receive).toLocaleString('fr-FR')} ${esc(order.currency_receive)}</strong></p>
                </td></tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:6px 24px 22px 24px;">
              <a href="${esc(trackUrl)}" target="_blank" style="display:inline-block;padding:12px 24px;background-color:#C59A4A;color:#171310;text-decoration:none;font-size:14px;font-weight:800;border-radius:8px;">
                Suivre ma commande en direct
              </a>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:12px 24px;background-color:#E8D8B8;font-size:11px;color:#6B5E4F;">
              <strong>CHREOL EMPIRE SARL</strong> — send.chreolempire.com · Douala / Yaoundé / Athènes
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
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
      if (EXPECTED_GOOGLE_CLIENT_ID && gData.aud && gData.aud !== EXPECTED_GOOGLE_CLIENT_ID) {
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

      const html = buildOrderEmailHtml(order);
      const subject = `Commande ${order.order_number} — ${ORDER_STATUS_META[order.status]?.label ?? order.status}`;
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
              `Nouvelle commande ${order.order_number} — ${order.client_name}`,
              html
            )
          );
        }
      }

      const tgText = isStatusUpdate
        ? [
            `🔄 STATUT COMMANDE MIS À JOUR`,
            `N° : ${order.order_number}`,
            `Client : ${order.client_name} (${order.client_phone})`,
            `Nouveau statut : ${ORDER_STATUS_META[order.status]?.label ?? order.status}`,
          ].join('\n')
        : [
            `🛒 NOUVELLE COMMANDE CLIENT`,
            `N° : ${order.order_number}`,
            `Client : ${order.client_name} (${order.client_phone})`,
            order.client_email ? `Email : ${order.client_email}` : '',
            `Service : ${order.service_type} ${order.operator_name ? `(${order.operator_name})` : ''}`,
            `Montant : ${order.amount_sent} ${order.currency_sent} → ${order.net_receive} ${order.currency_receive}`,
            `Bénéficiaire : ${order.beneficiary_name || '—'} (${order.beneficiary_contact || '—'})`,
            `Statut : ${order.status}`,
          ]
            .filter(Boolean)
            .join('\n');

      const [emailResults, telegramSent] = await Promise.all([
        Promise.all(emailTasks),
        sendTelegramMessage(tgText),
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
        .map(
          (o) => `
          <tr>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;font-weight:700;">${esc(o.order_number)}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;">${esc(new Date(o.created_at).toLocaleDateString('fr-FR'))}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;">${esc(o.service_type)}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;">${Number(o.amount_sent)} ${esc(o.currency_sent)} → ${Number(o.net_receive)} ${esc(o.currency_receive)}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;font-weight:700;">${esc(o.status)}</td>
          </tr>`
        )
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
