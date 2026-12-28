import { getStoredSessionToken } from '@/components/receipt/AdminAuthGate';
import { postChreolApi } from '@/services/chreolApi';
import { invokeAdminApi } from '@/services/adminApi';
import { isBaumeOrderNumber } from '@/services/baumeOrders';
import type { SupabaseReceiptRow } from '@/types/receipt';

const CLIENT_ORDER_NUMBER_RE = /^CMD-\d{8}-\d{4}$/i;

export function isClientTransferOrderNumber(value: string): boolean {
  return CLIENT_ORDER_NUMBER_RE.test(value.trim());
}

export function isPublicOrderNumber(value: string): boolean {
  const trimmed = value.trim();
  return isBaumeOrderNumber(trimmed) || isClientTransferOrderNumber(trimmed);
}

export function receiptTransactionRef(row: SupabaseReceiptRow): string {
  const form = row.recipient_data?.form as { transactionNumber?: string } | undefined;
  return String(form?.transactionNumber ?? '').trim();
}

export function resolveLinkedReceiptNumber(
  orderNumber: string,
  stored: string | null | undefined,
  history: SupabaseReceiptRow[]
): string | null {
  const saved = stored?.trim();
  if (saved) return saved;
  const needle = orderNumber.trim().toUpperCase();
  if (!needle) return null;
  const match = history.find((row) => receiptTransactionRef(row).toUpperCase() === needle);
  return match?.receipt_number ?? null;
}

export async function linkPublicOrderToReceipt(
  orderNumber: string,
  receiptNumber: string
): Promise<void> {
  const number = orderNumber.trim();
  const receipt = receiptNumber.trim();
  if (!number || !receipt || !isPublicOrderNumber(number)) return;

  const token = getStoredSessionToken();
  if (!token) return;

  const table = isBaumeOrderNumber(number) ? 'baume_orders' : 'client_orders';
  await postChreolApi(
    '/public/change/admin/order-invoice',
    { orderNumber: number, receiptNumber: receipt, table },
    { Authorization: `Bearer ${token}` }
  );
}

export async function unlinkReceiptFromOrders(receiptNumber: string): Promise<void> {
  const receipt = receiptNumber.trim();
  if (!receipt) return;
  await invokeAdminApi({ action: 'unlink_receipt_orders', receiptNumber: receipt });
}
