// Supabase Edge Function: send-receipt-notifications
// Secrets requis (supabase secrets set ...):
//   BREVO_API_KEY
//   BREVO_SENDER          (ex: "Chreol Empire Transfert <no-reply@chreolempire.com>")
//   TELEGRAM_BOT_TOKEN
//   TELEGRAM_CHAT_ID

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface RequestPayload {
  receiptId: string;
  channels?: Array<'email' | 'telegram'>;
  recipientEmail?: string;
}

interface ReceiptRow {
  id: string;
  receipt_number: string;
  status: string;
  service_executant: string;
  canal: string;
  amount_eur: number;
  commission: number;
  net_amount: number;
  net_amount_fcfa: number | null;
  recipient_data: Record<string, unknown>;
  sender_name: string | null;
  sender_phone: string;
  operator_name: string;
  control_code: string;
  pdf_url: string | null;
  png_url: string | null;
  email_sent_at: string | null;
  telegram_sent_at: string | null;
  created_at: string;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function getRecipientName(row: ReceiptRow): string {
  const data = row.recipient_data ?? {};
  const form = (data.form as Record<string, unknown> | undefined) ?? data;
  if (row.canal === 'mobile_money') return String(form.mmRecipientName ?? 'Bénéficiaire');
  if (row.canal === 'virement') return String(form.virRecipientName ?? 'Bénéficiaire');
  return String(form.ppRecipientName || form.ppIdentifierValue || 'Bénéficiaire');
}

function formatSummary(row: ReceiptRow): string {
  const recipient = getRecipientName(row);
  const netDisplay =
    row.canal === 'mobile_money' && row.net_amount_fcfa !== null
      ? `${Number(row.net_amount_fcfa).toLocaleString('fr-FR')} FCFA`
      : `${Number(row.net_amount).toFixed(2)} €`;

  return [
    `REÇU ${row.receipt_number}`,
    `Service : ${row.service_executant}`,
    `État : ${row.status}`,
    `Canal : ${row.canal}`,
    `Bénéficiaire : ${recipient}`,
    `Montant encaissé : ${Number(row.amount_eur).toFixed(2)} €`,
    `Commission : ${Number(row.commission).toFixed(2)} €`,
    `Net à envoyer : ${netDisplay}`,
    `Expéditeur : ${row.sender_name || '—'} (${row.sender_phone})`,
    `Opérateur : ${row.operator_name}`,
    `Code contrôle : ${row.control_code}`,
  ].join('\n');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Configuration Supabase Edge Function manquante.' }, 500);
    }

    const payload = (await req.json()) as RequestPayload;
    if (!payload.receiptId) {
      return jsonResponse({ error: 'receiptId requis.' }, 400);
    }

    const channels = payload.channels ?? ['email', 'telegram'];
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const { data: receipt, error: fetchError } = await supabase
      .from('receipts')
      .select('*')
      .eq('id', payload.receiptId)
      .single<ReceiptRow>();

    if (fetchError || !receipt) {
      return jsonResponse({ error: fetchError?.message ?? 'Reçu introuvable.' }, 404);
    }

    // Génération d'URL signée (1 heure) pour le PDF privé dans `receipts-files`
    let signedPdfUrl: string | null = null;
    if (receipt.pdf_url) {
      const { data: signedData } = await supabase.storage
        .from('receipts-files')
        .createSignedUrl(receipt.pdf_url, 3600);
      signedPdfUrl = signedData?.signedUrl ?? null;
    }

    const summary = formatSummary(receipt);
    const errors: string[] = [];
    let emailSent = false;
    let telegramSent = false;
    const updates: Record<string, unknown> = {};

    // 1. Envoi Email via Brevo
    if (channels.includes('email')) {
      const brevoKey = Deno.env.get('BREVO_API_KEY');
      const brevoSenderRaw = Deno.env.get('BREVO_SENDER');
      const brevoSenderEmail = Deno.env.get('BREVO_SENDER_EMAIL') ?? 'no-reply@chreolempire.com';
      const brevoSenderName = Deno.env.get('BREVO_SENDER_NAME') ?? 'CHREOL EMPIRE TRANSFERT';
      const targetEmail =
        payload.recipientEmail?.trim() ||
        Deno.env.get('ADMIN_OTP_EMAIL')?.trim() ||
        Deno.env.get('BREVO_SENDER_EMAIL')?.trim();

      if (!brevoKey) {
        errors.push('Email : Secret BREVO_API_KEY manquant.');
      } else if (!targetEmail) {
        errors.push('Email : Adresse destinataire non renseignée.');
      } else {
        const senderMatch = brevoSenderRaw?.match(/^(.*)<(.+)>$/);
        const sender = brevoSenderRaw
          ? senderMatch
            ? { name: senderMatch[1].trim(), email: senderMatch[2].trim() }
            : { name: brevoSenderName.trim(), email: brevoSenderRaw.trim() }
          : { name: brevoSenderName.trim(), email: brevoSenderEmail.trim() };

        const brevoBody: Record<string, unknown> = {
          sender,
          to: [{ email: targetEmail }],
          subject: `Reçu ${receipt.receipt_number} — ${receipt.service_executant}`,
          htmlContent: `<pre style="font-family:sans-serif;font-size:14px;line-height:1.5;">${summary}</pre>`,
        };

        if (signedPdfUrl) {
          brevoBody.attachment = [
            {
              url: signedPdfUrl,
              name: `${receipt.receipt_number}.pdf`,
            },
          ];
        }

        const brevoRes = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'api-key': brevoKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(brevoBody),
        });

        if (!brevoRes.ok) {
          const errText = await brevoRes.text();
          errors.push(`Email Brevo (${brevoRes.status}) : ${errText}`);
        } else {
          emailSent = true;
          updates.email_sent_at = new Date().toISOString();
        }
      }
    }

    // 2. Envoi Notification Telegram (sendDocument avec URL Storage signée)
    if (channels.includes('telegram')) {
      const tgToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
      const tgChatId = Deno.env.get('TELEGRAM_CHAT_ID');

      if (!tgToken || !tgChatId) {
        errors.push('Telegram : Secrets TELEGRAM_BOT_TOKEN ou TELEGRAM_CHAT_ID manquants.');
      } else {
        const endpoint = signedPdfUrl ? 'sendDocument' : 'sendMessage';
        const tgBody = signedPdfUrl
          ? {
              chat_id: tgChatId,
              document: signedPdfUrl,
              caption: summary.slice(0, 1024),
            }
          : {
              chat_id: tgChatId,
              text: summary,
            };

        const tgRes = await fetch(`https://api.telegram.org/bot${tgToken}/${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(tgBody),
        });

        if (!tgRes.ok) {
          const errText = await tgRes.text();
          errors.push(`Telegram (${tgRes.status}) : ${errText}`);
        } else {
          telegramSent = true;
          updates.telegram_sent_at = new Date().toISOString();
        }
      }
    }

    updates.last_error = errors.length > 0 ? errors.join(' | ') : null;

    const { data: updatedReceipt } = await supabase
      .from('receipts')
      .update(updates)
      .eq('id', receipt.id)
      .select('*')
      .single();

    return jsonResponse({
      emailSent,
      telegramSent,
      errors,
      receipt: updatedReceipt ?? receipt,
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Erreur interne Edge Function' },
      500
    );
  }
});
