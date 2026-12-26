import type {
  AccountingAdjustmentType,
  CommissionBreakdown,
  DispatchSettings,
  ReceiptFormData,
  ReceiptServiceType,
  ReceiptStats,
  ReceiptStatus,
  SupabaseReceiptRow,
} from '@/types/receipt';
import { getSupabaseClient } from '@/services/supabaseClient';
import { getDateKey } from '@/services/receiptStorage';
import { getTodayIsoDate } from '@/services/receiptStats';
import {
  buildReceiptAdminPatch,
  type ReceiptAdminEditInput,
} from '@/services/adminRecordMutations';
import {
  reverseCashDeduction,
  syncCashDeductionFromReceipt,
} from '@/services/cashCount';

const BUCKET_NAME = 'receipts-files';

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+);/);
  const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export interface SaveSupabaseReceiptInput {
  receiptNumber: string;
  issuedAt: Date;
  controlCode: string;
  serviceType?: ReceiptServiceType;
  duplicateNote?: string | null;
  form: ReceiptFormData;
  breakdown: CommissionBreakdown;
  recipientDisplayName: string;
  pngDataUrl: string;
  pdfDataUrl: string;
}

/**
 * 1. Upload PNG + PDF dans le bucket privé `receipts-files`
 * 2. Insère ou met à jour la ligne dans `public.receipts`
 */
export async function saveReceiptToSupabase(
  input: SaveSupabaseReceiptInput,
  settings: DispatchSettings
): Promise<SupabaseReceiptRow> {
  const client = getSupabaseClient(settings);
  if (!client) {
    throw new Error('Supabase non configuré (URL ou clé anon manquante dans Paramètres).');
  }

  const dateKey = getDateKey(input.issuedAt);
  const pngPath = `${dateKey}/${input.receiptNumber}.png`;
  const pdfPath = `${dateKey}/${input.receiptNumber}.pdf`;

  const pngBlob = dataUrlToBlob(input.pngDataUrl);
  const pdfBlob = dataUrlToBlob(input.pdfDataUrl);

  const [pngUpload, pdfUpload] = await Promise.all([
    client.storage.from(BUCKET_NAME).upload(pngPath, pngBlob, {
      contentType: 'image/png',
      upsert: true,
    }),
    client.storage.from(BUCKET_NAME).upload(pdfPath, pdfBlob, {
      contentType: 'application/pdf',
      upsert: true,
    }),
  ]);

  let uploadedPngPath: string | null = pngPath;
  let uploadedPdfPath: string | null = pdfPath;

  if (pngUpload.error || pdfUpload.error) {
    // Si le bucket Storage n'est pas encore accessible, on conserve l'enregistrement DB sans bloquer
    uploadedPngPath = pngUpload.error ? null : pngPath;
    uploadedPdfPath = pdfUpload.error ? null : pdfPath;
    console.warn(
      'Storage upload warning:',
      pngUpload.error?.message ?? pdfUpload.error?.message
    );
  }

  const inferredServiceType: ReceiptServiceType =
    input.serviceType ??
    (input.receiptNumber.startsWith('SOR-')
      ? 'SORTIES'
      : input.receiptNumber.startsWith('BAU-')
        ? 'BAUME'
      : input.receiptNumber.startsWith('RET-')
      ? 'MM_RETRAIT'
      : input.receiptNumber.startsWith('B2B-')
        ? 'B2B'
        : input.form.channel === 'paypal'
          ? 'PAYPAL'
          : input.form.channel === 'virement'
            ? 'VIREMENT'
            : 'MM_ENVOI');

  const actualCostEur =
    input.form.channel === 'mobile_money' &&
    inferredServiceType === 'MM_ENVOI' &&
    typeof input.form.actualCostEur === 'number' &&
    Number.isFinite(input.form.actualCostEur) &&
    input.form.actualCostEur >= 0
      ? Number(input.form.actualCostEur.toFixed(2))
      : null;

  const computedMarginEur =
    actualCostEur !== null
      ? Number((input.breakdown.netAmountEur - actualCostEur).toFixed(2))
      : 0;

  const adjustmentType: AccountingAdjustmentType =
    input.form.adjustmentType && input.form.adjustmentType !== 'NONE'
      ? input.form.adjustmentType
      : computedMarginEur !== 0
        ? 'MARGIN'
        : 'NONE';

  const rowPayload = {
    receipt_number: input.receiptNumber,
    status: input.form.status,
    service_executant: input.form.executingService.trim() || 'Chreol Empire Transfert',
    service_type: inferredServiceType,
    duplicate_note: input.duplicateNote?.trim() || null,
    canal: input.form.channel,
    amount_eur: input.breakdown.amountEur,
    tranches: input.breakdown.tranches,
    commission: input.breakdown.appliedCommission,
    net_amount: input.breakdown.netAmountEur,
    net_amount_fcfa: input.breakdown.netAmountFcfa,
    actual_cost_eur: actualCostEur,
    margin_eur: computedMarginEur,
    adjustment_type: adjustmentType,
    adjustment_amount_eur: Number((input.form.adjustmentAmountEur ?? 0).toFixed(2)),
    adjustment_reason: input.form.adjustmentReason?.trim() || null,
    linked_receipt_number: input.form.linkedReceiptNumber?.trim() || null,
    is_accounting_only: false,
    recipient_data: {
      form: input.form,
      breakdown: input.breakdown,
      recipientDisplayName: input.recipientDisplayName,
    },
    sender_name: input.form.senderName.trim() || null,
    sender_phone: input.form.senderPhone.trim(),
    operator_name: input.form.operatorName.trim(),
    control_code: input.controlCode,
    png_url: uploadedPngPath,
    pdf_url: uploadedPdfPath,
  };

  const { data, error } = await client
    .from('receipts')
    .upsert(rowPayload, { onConflict: 'receipt_number' })
    .select('*')
    .single<SupabaseReceiptRow>();

  if (error || !data) {
    throw new Error(`Insertion Supabase échouée : ${error?.message ?? 'Erreur inconnue'}`);
  }

  await syncCashDeductionFromReceipt(data, settings).catch(() => undefined);

  return data;
}

/**
 * Appelle l'Edge Function `send-receipt-notifications` (Brevo + Telegram).
 */
export async function invokeReceiptNotifications(
  receiptId: string,
  channels: Array<'email' | 'telegram'>,
  settings: DispatchSettings
): Promise<{
  emailSent: boolean;
  telegramSent: boolean;
  errors: string[];
  receipt?: SupabaseReceiptRow;
}> {
  const client = getSupabaseClient(settings);
  if (!client) {
    throw new Error('Supabase non configuré.');
  }

  if (channels.length === 0) {
    return { emailSent: false, telegramSent: false, errors: [] };
  }

  const { data, error } = await client.functions.invoke('send-receipt-notifications', {
    body: {
      receiptId,
      channels,
      recipientEmail: settings.emailRecipient.trim() || undefined,
    },
  });

  if (error) {
    throw new Error(`Edge Function erreur : ${error.message}`);
  }

  return data as {
    emailSent: boolean;
    telegramSent: boolean;
    errors: string[];
    receipt?: SupabaseReceiptRow;
  };
}

export async function fetchReceiptsFromSupabase(
  settings: DispatchSettings
): Promise<SupabaseReceiptRow[]> {
  const client = getSupabaseClient(settings);
  if (!client) return [];

  const { data, error } = await client
    .from('receipts')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(5000);

  if (error) {
    throw new Error(`Lecture historique Supabase : ${error.message}`);
  }
  return (data as SupabaseReceiptRow[]) ?? [];
}

export async function getReceiptByIdFromSupabase(
  id: string,
  settings: DispatchSettings
): Promise<SupabaseReceiptRow | null> {
  const client = getSupabaseClient(settings);
  if (!client) return null;

  const { data, error } = await client
    .from('receipts')
    .select('*')
    .eq('id', id)
    .single<SupabaseReceiptRow>();

  if (error) return null;
  return data;
}

export async function deleteReceiptFromSupabase(
  row: SupabaseReceiptRow,
  settings: DispatchSettings
): Promise<void> {
  const client = getSupabaseClient(settings);
  if (!client) return;

  const paths = [row.png_url, row.pdf_url].filter((p): p is string => Boolean(p));
  if (paths.length > 0) {
    await client.storage.from(BUCKET_NAME).remove(paths);
  }

  const { error } = await client.from('receipts').delete().eq('id', row.id);
  if (error) {
    throw new Error(`Suppression Supabase : ${error.message}`);
  }
  await reverseCashDeduction(row.receipt_number, settings).catch(() => undefined);
}

export async function updateReceiptStatusInSupabase(
  row: SupabaseReceiptRow,
  status: ReceiptStatus,
  settings: DispatchSettings
): Promise<SupabaseReceiptRow> {
  return updateReceiptRecordInSupabase(
    row,
    {
      status,
      senderName: row.sender_name || row.recipient_data?.form?.senderName || '',
      senderPhone: row.sender_phone || row.recipient_data?.form?.senderPhone || '',
      amountEur: Number(row.amount_eur) || 0,
      operatorName: row.operator_name,
      operatorNote: row.recipient_data?.form?.operatorNote ?? '',
      recipientName: row.recipient_data?.recipientDisplayName ?? '',
      recipientContact:
        row.canal === 'paypal'
          ? row.recipient_data?.form?.ppIdentifierValue ?? ''
          : row.canal === 'virement'
            ? row.recipient_data?.form?.virIban ?? ''
            : row.recipient_data?.form?.mmRecipientPhone ?? '',
    },
    settings
  );
}

export async function updateReceiptRecordInSupabase(
  row: SupabaseReceiptRow,
  input: ReceiptAdminEditInput,
  settings: DispatchSettings
): Promise<SupabaseReceiptRow> {
  const client = getSupabaseClient(settings);
  if (!client) {
    throw new Error('Supabase non configuré.');
  }

  const patch = buildReceiptAdminPatch(row, input);
  const { data, error } = await client
    .from('receipts')
    .update(patch)
    .eq('id', row.id)
    .select('*')
    .single<SupabaseReceiptRow>();

  if (error || !data) {
    throw new Error(`Mise à jour de la facture impossible : ${error?.message ?? 'Erreur'}`);
  }
  await syncCashDeductionFromReceipt(data, settings).catch(() => undefined);
  return data;
}

export async function createAccountingEntryInSupabase(
  input: {
    linkedRow: SupabaseReceiptRow;
    adjustmentType: 'BONUS' | 'MARGIN' | 'LOSS' | 'ERROR';
    adjustmentAmountEur: number;
    adjustmentReason: string;
    operatorName: string;
  },
  settings: DispatchSettings
): Promise<SupabaseReceiptRow> {
  const client = getSupabaseClient(settings);
  if (!client) {
    throw new Error('Supabase non configuré.');
  }
  const now = new Date();
  const dateKey = getDateKey(now);
  const prefix =
    input.adjustmentType === 'ERROR'
      ? 'ERR'
      : input.adjustmentType === 'LOSS'
        ? 'PER'
        : input.adjustmentType === 'BONUS'
          ? 'BON'
          : 'MRG';
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  const receiptNumber = `${prefix}-${dateKey}-${rand}`;
  const amt = Math.max(0, Number(input.adjustmentAmountEur.toFixed(2)));

  const { data, error } = await client
    .from('receipts')
    .insert({
      receipt_number: receiptNumber,
      status: input.linkedRow.status,
      service_executant: input.linkedRow.service_executant,
      service_type: input.linkedRow.service_type ?? 'MM_ENVOI',
      canal: input.linkedRow.canal,
      amount_eur: 0,
      tranches: 0,
      commission: 0,
      net_amount: 0,
      net_amount_fcfa: null,
      actual_cost_eur: null,
      margin_eur: 0,
      adjustment_type: input.adjustmentType,
      adjustment_amount_eur: amt,
      adjustment_reason: input.adjustmentReason.trim(),
      linked_receipt_number: input.linkedRow.receipt_number,
      is_accounting_only: true,
      recipient_data: input.linkedRow.recipient_data,
      sender_name: input.linkedRow.sender_name,
      sender_phone: input.linkedRow.sender_phone,
      operator_name: input.operatorName.trim() || input.linkedRow.operator_name,
      control_code: `ADJ-${rand}`,
    })
    .select('*')
    .single<SupabaseReceiptRow>();

  if (error || !data) {
    throw new Error(`Enregistrement écriture comptable échoué : ${error?.message ?? 'Erreur'}`);
  }
  return data;
}

export async function createSignedStorageUrl(
  path: string,
  settings: DispatchSettings
): Promise<string | null> {
  const client = getSupabaseClient(settings);
  if (!client || !path) return null;

  const { data, error } = await client.storage.from(BUCKET_NAME).createSignedUrl(path, 300);
  if (error || !data) return null;
  return data.signedUrl;
}

/**
 * Calcule les compteurs croissants via requêtes COUNT sur `receipts`.
 */
export async function fetchStatsFromSupabase(
  settings: DispatchSettings
): Promise<ReceiptStats> {
  const client = getSupabaseClient(settings);
  const todayIso = getTodayIsoDate();
  const startOfDay = `${todayIso}T00:00:00.000Z`;

  if (!client) {
    return {
      totalFactures: 0,
      totalEnvoyees: 0,
      totalEmailEnvoyes: 0,
      totalTelegramEnvoyes: 0,
      todayCount: 0,
      parJour: {},
    };
  }

  const [totalRes, sentRes, emailRes, tgRes, todayRes] = await Promise.all([
    client.from('receipts').select('id', { count: 'exact', head: true }),
    client.from('receipts').select('id', { count: 'exact', head: true }).in('status', ['ENVOYE', 'PAYE']),
    client
      .from('receipts')
      .select('id', { count: 'exact', head: true })
      .not('email_sent_at', 'is', null),
    client
      .from('receipts')
      .select('id', { count: 'exact', head: true })
      .not('telegram_sent_at', 'is', null),
    client
      .from('receipts')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', startOfDay),
  ]);

  const todayCount = todayRes.count ?? 0;

  return {
    totalFactures: totalRes.count ?? 0,
    totalEnvoyees: sentRes.count ?? 0,
    totalEmailEnvoyes: emailRes.count ?? 0,
    totalTelegramEnvoyes: tgRes.count ?? 0,
    todayCount,
    parJour: { [todayIso]: todayCount },
  };
}
