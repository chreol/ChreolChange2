// Supabase Edge Function: send-receipt-notifications
// Secrets requis (supabase secrets set ...):
//   BREVO_API_KEY
//   BREVO_SENDER (ou BREVO_SENDER_EMAIL + BREVO_SENDER_NAME)
//   TELEGRAM_BOT_TOKEN
//   TELEGRAM_CHAT_ID

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { buildReceiptEmailHtml } from './template.ts';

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
  tranches?: number;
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

interface EmailAssets {
  logoUrl: string | null;
  cachetUrl: string | null;
  signatureUrl: string | null;
}

const STATUS_STYLES: Record<string, { bg: string; border: string; text: string; label: string }> = {
  ENCAISSE: {
    bg: '#FEF3C7',
    border: '#C59A4A',
    text: '#92400E',
    label: "ENCAISSÉ — EN ATTENTE D'ENVOI",
  },
  EN_COURS: {
    bg: '#DBEAFE',
    border: '#3B82F6',
    text: '#1E40AF',
    label: 'EN COURS DE TRAITEMENT',
  },
  ENVOYE: {
    bg: '#D1FAE5',
    border: '#10B981',
    text: '#065F46',
    label: 'ENVOYÉ AU BÉNÉFICIAIRE',
  },
  ANNULE: {
    bg: '#FEE2E2',
    border: '#EF4444',
    text: '#991B1B',
    label: 'ANNULÉ — REMBOURSÉ',
  },
};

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

function fmtEur(val: number): string {
  return `${Number(val || 0).toFixed(2).replace('.', ',')} €`;
}

function fmtDateFr(iso: string): string {
  try {
    const d = new Date(iso);
    const date = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return `${date} à ${time}`;
  } catch {
    return iso;
  }
}

function getCanalLabel(canal: string): string {
  if (canal === 'mobile_money') return 'Mobile Money';
  if (canal === 'virement') return 'Virement Bancaire';
  if (canal === 'paypal') return 'PayPal';
  return canal;
}

function maskIban(iban: string): string {
  const clean = iban.replace(/\s+/g, '').toUpperCase();
  if (clean.length <= 8) return clean || '—';
  return `${clean.slice(0, 4)} **** **** ${clean.slice(-4)}`;
}

function getBeneficiaryDetails(row: ReceiptRow): {
  name: string;
  detailLabel: string;
  detailValue: string;
} {
  const data = row.recipient_data ?? {};
  const form = (data.form as Record<string, unknown> | undefined) ?? data;

  if (row.canal === 'mobile_money') {
    const country = String(form.mmCountry ?? '');
    const op = String(form.mmOperator ?? '');
    const phone = String(form.mmRecipientPhone ?? '—');
    return {
      name: String(form.mmRecipientName ?? data.recipientDisplayName ?? '—'),
      detailLabel: 'Mobile Money',
      detailValue: `${phone}${op ? ` (${op})` : ''}${country ? ` · ${country}` : ''}`,
    };
  }
  if (row.canal === 'virement') {
    const iban = maskIban(String(form.virIban ?? ''));
    const bic = String(form.virBic ?? '').toUpperCase();
    return {
      name: String(form.virRecipientName ?? data.recipientDisplayName ?? '—'),
      detailLabel: 'IBAN / BIC',
      detailValue: `${iban}${bic ? ` · ${bic}` : ''}`,
    };
  }
  return {
    name: String(form.ppRecipientName || data.recipientDisplayName || '—'),
    detailLabel: 'Compte PayPal',
    detailValue: String(form.ppIdentifierValue ?? '—'),
  };
}

function renderEmailRow(label: string, value: string, bold = false): string {
  return `
    <tr>
      <td style="padding:4px 0;font-size:13px;color:#6B5E4F;vertical-align:top;">${esc(label)}</td>
      <td align="right" style="padding:4px 0;font-size:13px;color:#171310;font-weight:${bold ? '700' : '600'};vertical-align:top;">${value}</td>
    </tr>
  `;
}

function buildReceiptEmailHtmlLegacy(
  receipt: ReceiptRow,
  assets: EmailAssets,
  signedPdfUrl: string | null
): string {
  const st = STATUS_STYLES[receipt.status] ?? STATUS_STYLES.ENCAISSE;
  const canalLabel = getCanalLabel(receipt.canal);
  const beneficiary = getBeneficiaryDetails(receipt);
  const data = receipt.recipient_data ?? {};
  const form = (data.form as Record<string, unknown> | undefined) ?? {};
  const breakdown = (data.breakdown as Record<string, unknown> | undefined) ?? {};
  const tranches = Number(
    receipt.tranches ?? breakdown.tranches ?? Math.ceil(Number(receipt.amount_eur) / 100)
  );
  const netDisplay =
    receipt.canal === 'mobile_money' && receipt.net_amount_fcfa !== null
      ? `${Number(receipt.net_amount_fcfa).toLocaleString('fr-FR')} FCFA`
      : fmtEur(receipt.net_amount);
  const txNumber = String(form.transactionNumber ?? '').trim();
  const issuingBank = String(form.issuingBank ?? '').trim();

  const logoBlock = assets.logoUrl
    ? `<img src="${esc(assets.logoUrl)}" alt="CHREOL EMPIRE" width="48" height="48" style="display:block;width:48px;height:48px;object-fit:contain;border-radius:8px;background-color:#171310;border:1px solid #C59A4A;padding:3px;" />`
    : `<div style="width:48px;height:48px;line-height:48px;text-align:center;border-radius:8px;background-color:#171310;border:1px solid #C59A4A;color:#C59A4A;font-weight:900;font-size:16px;">CE</div>`;

  const signatureBlock = assets.signatureUrl
    ? `<img src="${esc(assets.signatureUrl)}" alt="Signature opérateur" height="38" style="display:block;height:38px;width:auto;object-fit:contain;" />`
    : `<div style="font-size:11px;font-style:italic;color:#171310;font-weight:700;border-bottom:1px solid #C59A4A;padding-bottom:3px;display:inline-block;">${esc(receipt.operator_name)}</div>`;

  const cachetBlock = assets.cachetUrl
    ? `<img src="${esc(assets.cachetUrl)}" alt="Cachet officiel CHREOL EMPIRE" width="66" height="66" style="display:block;width:66px;height:66px;object-fit:contain;margin-left:auto;" />`
    : `<div style="display:inline-block;padding:6px 10px;border:1.5px solid #92400E;border-radius:6px;font-size:9px;font-weight:800;color:#92400E;letter-spacing:0.06em;text-transform:uppercase;">CHREOL EMPIRE · CERTIFIÉ</div>`;

  const ctaBlock = signedPdfUrl
    ? `<tr><td align="center" style="padding:18px 0 8px 0;"><a href="${esc(signedPdfUrl)}" target="_blank" style="display:inline-block;padding:12px 24px;background-color:#C59A4A;color:#171310;text-decoration:none;font-size:14px;font-weight:800;border-radius:8px;">Télécharger le reçu (PDF)</a></td></tr>`
    : '';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Reçu ${esc(receipt.receipt_number)} — CHREOL EMPIRE TRANSFERT</title>
</head>
<body style="margin:0;padding:0;background-color:#171310;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#171310;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#FAF6EE;border:2px solid #C59A4A;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:20px 24px 14px 24px;background-color:#FAF6EE;border-bottom:1px dashed #C59A4A;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td width="56" style="vertical-align:middle;">${logoBlock}</td>
                  <td style="padding-left:12px;vertical-align:middle;">
                    <div style="font-size:16px;font-weight:900;letter-spacing:0.06em;color:#92400E;">CHREOL EMPIRE TRANSFERT</div>
                    <div style="font-size:12px;font-style:italic;color:#6B5E4F;margin-top:2px;">L'euro part d'ici. Le CFA arrive là-bas.</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 24px 0 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${st.bg};border:1.5px solid ${st.border};border-radius:8px;">
                <tr>
                  <td align="center" style="padding:9px 12px;font-size:12px;font-weight:800;letter-spacing:0.05em;color:${st.text};text-transform:uppercase;">
                    ${esc(st.label)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 24px 10px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.08em;color:#6B5E4F;font-weight:700;">Reçu officiel N°</div>
                    <div style="font-size:16px;font-weight:800;color:#171310;margin-top:2px;">${esc(receipt.receipt_number)}</div>
                  </td>
                  <td align="right">
                    <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.08em;color:#6B5E4F;font-weight:700;">Date d'émission</div>
                    <div style="font-size:12px;font-weight:600;color:#171310;margin-top:2px;">${esc(fmtDateFr(receipt.created_at))}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:6px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F3EBDC;border:1px solid #D9C398;border-radius:8px;">
                <tr>
                  <td style="padding:12px 14px;">
                    <div style="font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#92400E;margin-bottom:6px;">Traçabilité &amp; Expéditeur</div>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      ${renderEmailRow('Service exécutant', esc(receipt.service_executant), true)}
                      ${renderEmailRow('Type d’opération', esc(canalLabel), true)}
                      ${issuingBank ? renderEmailRow('Banque émettrice', esc(issuingBank)) : ''}
                      ${txNumber ? renderEmailRow('N° Transaction', esc(txNumber), true)}
                      ${renderEmailRow('Opérateur', esc(receipt.operator_name))}
                      ${renderEmailRow('Expéditeur', esc(receipt.sender_name || '—'))}
                      ${renderEmailRow('WhatsApp client', esc(receipt.sender_phone))}
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#FFFFFF;border:1px solid #D9C398;border-radius:8px;">
                <tr>
                  <td style="padding:12px 14px;">
                    <div style="font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#92400E;margin-bottom:6px;">Bénéficiaire &amp; Montants</div>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      ${renderEmailRow('Bénéficiaire', esc(beneficiary.name), true)}
                      ${renderEmailRow(beneficiary.detailLabel, esc(beneficiary.detailValue))}
                      <tr><td colspan="2" style="padding:6px 0;"><div style="border-top:1px dashed #C59A4A;"></div></td></tr>
                      ${renderEmailRow('Montant encaissé', fmtEur(receipt.amount_eur), true)}
                      ${renderEmailRow('Tranches de 100 €', `${tranches} tranche(s)`)}
                      ${renderEmailRow('Commission', fmtEur(receipt.commission))}
                      <tr><td colspan="2" style="padding:8px 0 4px 0;"><div style="border-top:1.5px solid #C59A4A;"></div></td></tr>
                      <tr>
                        <td style="padding:4px 0;font-size:13px;font-weight:800;text-transform:uppercase;color:#171310;">Montant Net à envoyer</td>
                        <td align="right" style="padding:4px 0;font-size:20px;font-weight:900;color:#171310;">${esc(netDisplay)}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          ${ctaBlock}
          <tr>
            <td style="padding:14px 24px 10px 24px;border-top:1px dashed #C59A4A;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:bottom;">
                    <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:#6B5E4F;margin-bottom:4px;">Signature opérateur</div>
                    ${signatureBlock}
                  </td>
                  <td align="right" style="vertical-align:bottom;">${cachetBlock}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:10px 24px 20px 24px;background-color:#E8D8B8;font-size:10.5px;line-height:1.45;color:#6B5E4F;">
              <strong style="color:#171310;">CHREOL EMPIRE SARL</strong> — Douala / Yaoundé, Cameroun ·
              <a href="https://send.chreolempire.com" style="color:#92400E;text-decoration:none;font-weight:700;">send.chreolempire.com</a><br />
              Code de contrôle : <strong style="color:#171310;">${esc(receipt.control_code)}</strong><br />
              Ce document atteste de l'encaissement des fonds et du montant net à envoyer. Il ne constitue pas une facture fiscale.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function formatTelegramCaption(row: ReceiptRow): string {
  const beneficiary = getBeneficiaryDetails(row);
  const netDisplay =
    row.canal === 'mobile_money' && row.net_amount_fcfa !== null
      ? `${Number(row.net_amount_fcfa).toLocaleString('fr-FR')} FCFA`
      : fmtEur(row.net_amount);

  return [
    `REÇU ${row.receipt_number}`,
    `Statut : ${STATUS_STYLES[row.status]?.label ?? row.status}`,
    `Service : ${row.service_executant}`,
    `Canal : ${getCanalLabel(row.canal)}`,
    `Bénéficiaire : ${beneficiary.name} (${beneficiary.detailValue})`,
    `Montant encaissé : ${fmtEur(row.amount_eur)}`,
    `Commission : ${fmtEur(row.commission)}`,
    `Net à envoyer : ${netDisplay}`,
    `Expéditeur : ${row.sender_name || '—'} (${row.sender_phone})`,
    `Opérateur : ${row.operator_name}`,
    `Code contrôle : ${row.control_code}`,
  ].join('\n');
}

async function resolvePublicEmailAssets(
  supabase: ReturnType<typeof createClient>,
  supabaseUrl: string
): Promise<{ assets: EmailAssets; warnings: string[] }> {
  const warnings: string[] = [];
  const assets: EmailAssets = { logoUrl: null, cachetUrl: null, signatureUrl: null };

  try {
    const { data: files, error } = await supabase.storage.from('receipts-assets').list('', {
      limit: 50,
    });
    if (error) {
      warnings.push(`Bucket receipts-assets inaccessible (${error.message})`);
      return { assets, warnings };
    }
    const names = new Set((files ?? []).map((f) => f.name));
    const pick = (prefixes: string[]): string | null => {
      for (const name of prefixes) {
        if (names.has(name)) {
          return `${supabaseUrl}/storage/v1/object/public/receipts-assets/${encodeURIComponent(name)}`;
        }
      }
      return null;
    };

    assets.logoUrl = pick(['logo.png', 'logo.jpg', 'logo.jpeg', 'logo.webp']);
    assets.cachetUrl = pick(['cachet.png', 'cachet.jpg', 'cachet.jpeg', 'cachet.webp']);
    assets.signatureUrl = pick(['signature.png', 'signature.jpg', 'signature.jpeg', 'signature.webp']);

    if (!assets.logoUrl) warnings.push('Asset email manquant: logo (fallback texte appliqué)');
    if (!assets.cachetUrl) warnings.push('Asset email manquant: cachet (fallback texte appliqué)');
    if (!assets.signatureUrl) warnings.push('Asset email manquant: signature (fallback texte appliqué)');
  } catch (err) {
    warnings.push(`Erreur résolution assets: ${err instanceof Error ? err.message : 'inconnue'}`);
  }

  return { assets, warnings };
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

    // URL signée 30 minutes (1800 s) pour Brevo + CTA + Telegram
    let signedPdfUrl: string | null = null;
    if (receipt.pdf_url) {
      const { data: signedData } = await supabase.storage
        .from('receipts-files')
        .createSignedUrl(receipt.pdf_url, 1800);
      signedPdfUrl = signedData?.signedUrl ?? null;
    }

    const { assets, warnings } = await resolvePublicEmailAssets(supabase, supabaseUrl);
    const errors: string[] = [];
    let emailSent = false;
    let telegramSent = false;
    const updates: Record<string, unknown> = {};

    // 1. Envoi Email via Brevo avec template HTML professionnel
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

        let htmlContent: string;
        try {
          htmlContent = buildReceiptEmailHtml(receipt, assets, signedPdfUrl);
        } catch (tplErr) {
          warnings.push(
            `Fallback template HTML: ${tplErr instanceof Error ? tplErr.message : 'erreur'}`
          );
          htmlContent = `<pre style="font-family:sans-serif;font-size:14px;">${esc(formatTelegramCaption(receipt))}</pre>`;
        }

        const brevoBody: Record<string, unknown> = {
          sender,
          to: [{ email: targetEmail }],
          subject: `Reçu ${receipt.receipt_number} — CHREOL EMPIRE TRANSFERT`,
          htmlContent,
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

    // 2. Envoi Notification Telegram (sendDocument)
    if (channels.includes('telegram')) {
      const tgToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
      const tgChatId = Deno.env.get('TELEGRAM_CHAT_ID');

      if (!tgToken || !tgChatId) {
        errors.push('Telegram : Secrets TELEGRAM_BOT_TOKEN ou TELEGRAM_CHAT_ID manquants.');
      } else {
        const caption = formatTelegramCaption(receipt);
        const endpoint = signedPdfUrl ? 'sendDocument' : 'sendMessage';
        const tgBody = signedPdfUrl
          ? {
              chat_id: tgChatId,
              document: signedPdfUrl,
              caption: caption.slice(0, 1024),
            }
          : {
              chat_id: tgChatId,
              text: caption,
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

    const logNotes = [...errors, ...warnings];
    updates.last_error = logNotes.length > 0 ? logNotes.join(' | ') : null;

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
      warnings,
      assets,
      receipt: updatedReceipt ?? receipt,
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Erreur interne Edge Function' },
      500
    );
  }
});
