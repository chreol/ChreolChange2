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
import { getStoredSessionToken } from '@/components/receipt/AdminAuthGate';
import {
  adminChangeDb,
  getChreolApi,
  getChreolSignedUrl,
  postChreolApi,
  uploadChreolStorageFile,
} from '@/services/chreolApi';
import { invokeAdminApi } from '@/services/adminApi';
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
  const dateKey = getDateKey(input.issuedAt);
  const pngPath = `receipts/${dateKey}/${input.receiptNumber}.png`;
  const pdfPath = `receipts/${dateKey}/${input.receiptNumber}.pdf`;

  const pngBlob = dataUrlToBlob(input.pngDataUrl);
  const pdfBlob = dataUrlToBlob(input.pdfDataUrl);
  const pngFile = new File([pngBlob], `${input.receiptNumber}.png`, { type: 'image/png' });
  const pdfFile = new File([pdfBlob], `${input.receiptNumber}.pdf`, { type: 'application/pdf' });

  let uploadedPngPath: string | null = pngPath;
  let uploadedPdfPath: string | null = pdfPath;

  try {
    await Promise.all([
      uploadChreolStorageFile(pngPath, pngFile),
      uploadChreolStorageFile(pdfPath, pdfFile),
    ]);
  } catch (err) {
    uploadedPngPath = null;
    uploadedPdfPath = null;
    console.warn('Storage upload warning:', err instanceof Error ? err.message : err);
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

  const data = await invokeAdminApi<SupabaseReceiptRow>(
    { action: 'upsert_receipt', payload: rowPayload },
    settings
  );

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
  if (channels.length === 0) {
    return { emailSent: false, telegramSent: false, errors: [] };
  }

  const token = getStoredSessionToken();
  if (!token) {
    throw new Error('Session administrateur expirée.');
  }

  return postChreolApi<{
    emailSent: boolean;
    telegramSent: boolean;
    errors: string[];
    receipt?: SupabaseReceiptRow;
  }>(
    '/public/change/admin/receipts/notify',
    {
      receiptId,
      channels,
      recipientEmail: settings.emailRecipient.trim() || undefined,
    },
    { Authorization: `Bearer ${token}` }
  );
}

export async function fetchReceiptsFromSupabase(
  _settings: DispatchSettings
): Promise<SupabaseReceiptRow[]> {
  const token = getStoredSessionToken();
  if (!token) return [];
  return adminChangeDb<SupabaseReceiptRow>(token, {
    table: 'receipts',
    op: 'select',
    query: 'select=*&order=created_at.desc&limit=5000',
  });
}

export async function getReceiptByIdFromSupabase(
  id: string,
  _settings: DispatchSettings
): Promise<SupabaseReceiptRow | null> {
  const token = getStoredSessionToken();
  if (!token) return null;
  const rows = await adminChangeDb<SupabaseReceiptRow>(token, {
    table: 'receipts',
    op: 'select',
    query: `select=*&id=eq.${encodeURIComponent(id)}&limit=1`,
  }).catch(() => []);
  return rows[0] ?? null;
}

export async function deleteReceiptFromSupabase(
  row: SupabaseReceiptRow,
  settings: DispatchSettings
): Promise<void> {
  const paths = [row.png_url, row.pdf_url].filter((p): p is string => Boolean(p));
  await invokeAdminApi(
    { action: 'delete_receipt', id: row.id, storagePaths: paths },
    settings
  );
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
  const patch = buildReceiptAdminPatch(row, input);
  const data = await invokeAdminApi<SupabaseReceiptRow>(
    { action: 'update_receipt', id: row.id, patch },
    settings
  );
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

  const data = await invokeAdminApi<SupabaseReceiptRow>(
    {
      action: 'insert_accounting_entry',
      payload: {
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
      },
    },
    settings
  );
  return data;
}

export async function createSignedStorageUrl(
  path: string,
  _settings: DispatchSettings
): Promise<string | null> {
  if (!path) return null;
  try {
    const url = await getChreolSignedUrl(path, 300);
    return url || null;
  } catch {
    return null;
  }
}

/**
 * Calcule les compteurs croissants via chreolempireAPI (/public/change/stats).
 */
export async function fetchStatsFromSupabase(
  _settings: DispatchSettings
): Promise<ReceiptStats> {
  const todayIso = getTodayIsoDate();
  try {
    const res = await getChreolApi<{
      total?: number;
      sent?: number;
      emailSent?: number;
      telegramSent?: number;
      todayCount?: number;
    }>('/public/change/stats');
    const todayCount = Number(res?.todayCount) || 0;
    return {
      totalFactures: Number(res?.total) || 0,
      totalEnvoyees: Number(res?.sent) || 0,
      totalEmailEnvoyes: Number(res?.emailSent) || 0,
      totalTelegramEnvoyes: Number(res?.telegramSent) || 0,
      todayCount,
      parJour: { [todayIso]: todayCount },
    };
  } catch {
    return {
      totalFactures: 0,
      totalEnvoyees: 0,
      totalEmailEnvoyes: 0,
      totalTelegramEnvoyes: 0,
      todayCount: 0,
      parJour: {},
    };
  }
}
