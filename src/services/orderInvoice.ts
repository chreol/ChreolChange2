import { getSupabaseClient } from '@/services/supabaseClient';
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

  const client = getSupabaseClient();
  if (!client) return;

  const table = isBaumeOrderNumber(number) ? 'baume_orders' : 'client_orders';
  const { error } = await client
    .from(table)
    .update({
      linked_receipt_number: receipt,
      updated_at: new Date().toISOString(),
    })
    .ilike('order_number', number);

  if (error && !/linked_receipt_number|schema cache|column/i.test(error.message)) {
    throw new Error(`Liaison facture ${receipt} impossible : ${error.message}`);
  }
}

export async function unlinkReceiptFromOrders(receiptNumber: string): Promise<void> {
  const receipt = receiptNumber.trim();
  if (!receipt) return;
  const client = getSupabaseClient();
  if (!client) return;

  const patch = {
    linked_receipt_number: null,
    updated_at: new Date().toISOString(),
  };

  const clientOrders = await client
    .from('client_orders')
    .update(patch)
    .eq('linked_receipt_number', receipt);
  if (
    clientOrders.error &&
    !/linked_receipt_number|schema cache|column/i.test(clientOrders.error.message)
  ) {
    throw new Error(`Déliaison des commandes impossible : ${clientOrders.error.message}`);
  }

  const baumeOrders = await client
    .from('baume_orders')
    .update(patch)
    .eq('linked_receipt_number', receipt);
  if (
    baumeOrders.error &&
    !/linked_receipt_number|schema cache|column|does not exist|relation/i.test(baumeOrders.error.message)
  ) {
    throw new Error(`Déliaison des commandes baume impossible : ${baumeOrders.error.message}`);
  }
}
