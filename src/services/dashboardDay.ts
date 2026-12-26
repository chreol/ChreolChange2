import type { AcceptedPaymentMethod } from '@/components/PaymentMethods';
import { paymentMethodLabel } from '@/components/PaymentMethods';
import { CASH_BOXES, normalizeCashBoxId, parseCashBoxFromText, type CashBoxId } from '@/services/cashCount';
import type { BaumeOrder } from '@/services/baumeOrders';
import type { ClientMessage, ClientOrder, ClientOrderStatus } from '@/services/clientOrders';
import { resolveLinkedReceiptNumber, receiptTransactionRef } from '@/services/orderInvoice';
import { COUNTRY_OPTIONS } from '@/services/receiptCountries';
import type { MobileMoneyOperator, SupabaseReceiptRow } from '@/types/receipt';

export const ANNOUNCED_DELAY_MS = 5 * 60 * 1000;

export const OPEN_ORDER_STATUSES: ClientOrderStatus[] = ['EN_ATTENTE', 'ENCAISSE', 'EN_COURS'];
export const PAID_ORDER_STATUSES: ClientOrderStatus[] = ['ENCAISSE', 'EN_COURS', 'ENVOYE', 'PAYE'];

export const APP_COUNTRIES = [
  ...COUNTRY_OPTIONS.map((c) => c.name),
  'Guinée-Bissau',
  'Guinée Équatoriale',
  'Congo-Kinshasa',
  'Nigeria',
  'Ghana',
  'Zone CFA',
] as const;

export const APP_OPERATORS: string[] = [
  'Orange Money',
  'MTN Mobile Money',
  'Wave',
  'Moov Money',
  'Airtel Money',
  'MTN',
  'Orange',
  'Moov',
  'Airtel',
  'Free',
  'Togocom',
  'Vodacom',
  'Vodafone',
  'AirtelTigo',
  'Glo',
  'Autre',
];

export type DayQueueKind = 'order' | 'baume' | 'proof' | 'message';

export interface DayQueueItem {
  kind: DayQueueKind;
  id: string;
  title: string;
  subtitle: string;
  createdAt: string;
  waitingLabel: string;
  overdue: boolean;
}

export interface VolumeRow {
  label: string;
  count: number;
  volumeEur: number;
}

export interface ReconciliationItem {
  id: string;
  kind: 'paid-without-receipt' | 'sent-receipt-without-order';
  title: string;
  subtitle: string;
}

export interface DayCashRow {
  method: CashBoxId | 'UNKNOWN';
  label: string;
  count: number;
  amountEur: number;
}

export interface DayCashSummary {
  rows: DayCashRow[];
  totalEur: number;
  mobileMoneyToSendCount: number;
  mobileMoneyToSendFcfa: number;
  mobileMoneyToSendEur: number;
}

export function localDayKey(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  void now;
  return `${yyyy}-${mm}-${dd}`;
}

export function todayLocalKey(now = new Date()): string {
  return localDayKey(now.toISOString(), now);
}

export function waitingAgeMs(createdAt: string, now = new Date()): number {
  const start = new Date(createdAt).getTime();
  if (!Number.isFinite(start)) return 0;
  return Math.max(0, now.getTime() - start);
}

export function formatWaitingAge(createdAt: string, now = new Date()): string {
  const ms = waitingAgeMs(createdAt, now);
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "moins d'1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainMin = minutes % 60;
  if (hours < 24) return remainMin > 0 ? `${hours} h ${remainMin} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  const remainH = hours % 24;
  return remainH > 0 ? `${days} j ${remainH} h` : `${days} j`;
}

export function isOpenTransferStatus(status: string): boolean {
  return OPEN_ORDER_STATUSES.includes(status as ClientOrderStatus);
}

export function isTransferOverdue(
  createdAt: string,
  status: string,
  now = new Date()
): boolean {
  if (!isOpenTransferStatus(status)) return false;
  return waitingAgeMs(createdAt, now) > ANNOUNCED_DELAY_MS;
}

export function orderPaidEur(order: ClientOrder): number {
  const amount = Number(order.amount_sent) || 0;
  const commission = Number(order.commission_eur) || 0;
  const currency = (order.currency_sent ?? '').toUpperCase();
  if (currency === 'EUR') return Number((amount + (order.direction === 'EUR_TO_CFA' ? commission : 0)).toFixed(2));
  if (order.direction === 'CFA_TO_EUR') {
    const net = Number(order.net_receive) || 0;
    return Number((net + commission).toFixed(2));
  }
  return amount;
}

export function parsePaymentMethodFromText(raw: string | null | undefined): AcceptedPaymentMethod | null {
  const text = (raw ?? '').toLowerCase();
  if (!text.trim()) return null;
  if (/\bespeces\b|\bespèces\b|\bcash\b|pakistanais|athènes|athenes/.test(text)) return 'ESPECES';
  if (/\biris\b/.test(text)) return 'IRIS';
  if (/\bpaypal\b/.test(text)) return 'PAYPAL';
  if (/\bzen\b/.test(text)) return 'ZEN';
  if (/\bmomopay\b|\bmomo\s*pay\b/.test(text)) return null;
  if (/\bvirement\b|\bbank\b|\biban\b|alphabank|piraeus/.test(text)) return 'VIREMENT';
  return null;
}

export function paymentMethodForClientOrder(order: ClientOrder): AcceptedPaymentMethod | null {
  return parsePaymentMethodFromText(`${order.notes ?? ''} ${order.operator_name ?? ''}`);
}

export function normalizeCountryLabel(raw: string | null | undefined): string {
  const value = (raw ?? '').trim();
  if (!value) return 'Non renseigné';
  const found = APP_COUNTRIES.find((name) => name.toLowerCase() === value.toLowerCase());
  return found ?? value;
}

export function normalizeOperatorLabel(raw: string | null | undefined): string {
  const value = (raw ?? '').trim();
  if (!value) return 'Non renseigné';
  const lower = value.toLowerCase();
  if (lower.includes('mtn')) return 'MTN Mobile Money';
  if (lower.includes('orange')) return 'Orange Money';
  if (lower.includes('wave')) return 'Wave';
  if (lower.includes('moov')) return 'Moov Money';
  if (lower.includes('airteltigo') || lower.includes('airtel tigo')) return 'AirtelTigo';
  if (lower.includes('airtel')) return 'Airtel Money';
  if (lower.includes('free')) return 'Free';
  if (lower.includes('togocom') || lower.includes('t-money') || lower.includes('tmoney')) return 'Togocom';
  if (lower.includes('vodacom')) return 'Vodacom';
  if (lower.includes('vodafone')) return 'Vodafone';
  if (lower.includes('glo')) return 'Glo';
  const found = APP_OPERATORS.find((name) => name.toLowerCase() === lower);
  return found ?? value;
}

function receiptCountry(row: SupabaseReceiptRow): string {
  const form = row.recipient_data?.form;
  if (!form) return 'Non renseigné';
  if (form.mmCountry === 'Autre') return form.mmCustomCountry?.trim() || 'Autre';
  return form.mmCountry?.trim() || 'Non renseigné';
}

function receiptOperator(row: SupabaseReceiptRow): string {
  const form = row.recipient_data?.form;
  const op = (form?.mmOperator || row.operator_name || '').trim();
  return op || 'Non renseigné';
}

function receiptVolumeEur(row: SupabaseReceiptRow): number {
  return Number(row.amount_eur) || 0;
}

export function buildDayQueue(input: {
  orders: ClientOrder[];
  baumeOrders: BaumeOrder[];
  messages: ClientMessage[];
  now?: Date;
}): DayQueueItem[] {
  const now = input.now ?? new Date();
  const items: DayQueueItem[] = [];

  for (const order of input.orders) {
    if (!isOpenTransferStatus(order.status)) continue;
    items.push({
      kind: 'order',
      id: order.id,
      title: `Commande ${order.order_number}`,
      subtitle: `${order.client_name} · ${Number(order.amount_sent).toLocaleString('fr-FR')} ${order.currency_sent}`,
      createdAt: order.created_at,
      waitingLabel: formatWaitingAge(order.created_at, now),
      overdue: isTransferOverdue(order.created_at, order.status, now),
    });
  }

  for (const order of input.baumeOrders) {
    if (order.status !== 'EN_ATTENTE' && order.status !== 'EN_COURS') continue;
    items.push({
      kind: 'baume',
      id: order.id,
      title: `Baume ${order.order_number}`,
      subtitle: `${order.client_name} · ${order.product_name} · ${Number(order.total_eur).toFixed(2)} €`,
      createdAt: order.created_at,
      waitingLabel: formatWaitingAge(order.created_at, now),
      overdue: waitingAgeMs(order.created_at, now) > ANNOUNCED_DELAY_MS,
    });
  }

  for (const order of input.orders) {
    if (!order.payment_proof_path) continue;
    if (order.status === 'ENVOYE' || order.status === 'PAYE' || order.status === 'ANNULE') continue;
    items.push({
      kind: 'proof',
      id: order.id,
      title: `Preuve ${order.order_number}`,
      subtitle: `${order.client_name} · à vérifier`,
      createdAt: order.created_at,
      waitingLabel: formatWaitingAge(order.created_at, now),
      overdue: isTransferOverdue(order.created_at, order.status, now),
    });
  }

  for (const order of input.baumeOrders) {
    if (!order.payment_proof_path) continue;
    if (order.status === 'ENVOYE' || order.status === 'PAYE' || order.status === 'ANNULE') continue;
    items.push({
      kind: 'proof',
      id: `baume:${order.id}`,
      title: `Preuve ${order.order_number}`,
      subtitle: `${order.client_name} · baume à vérifier`,
      createdAt: order.created_at,
      waitingLabel: formatWaitingAge(order.created_at, now),
      overdue: waitingAgeMs(order.created_at, now) > ANNOUNCED_DELAY_MS,
    });
  }

  for (const message of input.messages) {
    if (message.sender_role !== 'client' || message.is_read_by_admin) continue;
    items.push({
      kind: 'message',
      id: message.id,
      title: `Message de ${message.sender_name}`,
      subtitle: message.subject || message.message.slice(0, 80),
      createdAt: message.created_at,
      waitingLabel: formatWaitingAge(message.created_at, now),
      overdue: false,
    });
  }

  return items.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

export function computeVolumeByCountry(
  orders: ClientOrder[],
  receipts: SupabaseReceiptRow[]
): VolumeRow[] {
  const map = new Map<string, VolumeRow>();
  const add = (label: string, eur: number) => {
    const key = normalizeCountryLabel(label);
    const row = map.get(key) ?? { label: key, count: 0, volumeEur: 0 };
    row.count += 1;
    row.volumeEur += eur;
    map.set(key, row);
  };

  for (const order of orders) {
    if (order.status === 'ANNULE') continue;
    add(order.country ?? '', orderPaidEur(order));
  }
  for (const row of receipts) {
    if (row.status === 'ANNULE' || row.is_accounting_only) continue;
    if (row.canal !== 'mobile_money' && row.service_type !== 'MM_ENVOI' && row.service_type !== 'MM_RETRAIT') {
      continue;
    }
    add(receiptCountry(row), receiptVolumeEur(row));
  }

  return Array.from(map.values()).sort((a, b) => b.volumeEur - a.volumeEur || b.count - a.count);
}

export function computeVolumeByOperator(
  orders: ClientOrder[],
  receipts: SupabaseReceiptRow[]
): VolumeRow[] {
  const map = new Map<string, VolumeRow>();
  const add = (label: string, eur: number) => {
    const key = normalizeOperatorLabel(label);
    const row = map.get(key) ?? { label: key, count: 0, volumeEur: 0 };
    row.count += 1;
    row.volumeEur += eur;
    map.set(key, row);
  };

  for (const order of orders) {
    if (order.status === 'ANNULE') continue;
    if (order.service_type !== 'MM_ENVOI' && order.service_type !== 'MM_RETRAIT' && !order.operator_name) {
      continue;
    }
    add(order.operator_name ?? '', orderPaidEur(order));
  }
  for (const row of receipts) {
    if (row.status === 'ANNULE' || row.is_accounting_only) continue;
    if (row.canal !== 'mobile_money' && row.service_type !== 'MM_ENVOI' && row.service_type !== 'MM_RETRAIT') {
      continue;
    }
    add(receiptOperator(row), receiptVolumeEur(row));
  }

  return Array.from(map.values()).sort((a, b) => b.volumeEur - a.volumeEur || b.count - a.count);
}

export function findPaidOrdersWithoutReceipt(
  orders: ClientOrder[],
  baumeOrders: BaumeOrder[],
  receipts: SupabaseReceiptRow[]
): ReconciliationItem[] {
  const items: ReconciliationItem[] = [];
  for (const order of orders) {
    if (!PAID_ORDER_STATUSES.includes(order.status)) continue;
    const linked = resolveLinkedReceiptNumber(order.order_number, order.linked_receipt_number, receipts);
    if (linked) continue;
    items.push({
      id: order.id,
      kind: 'paid-without-receipt',
      title: order.order_number,
      subtitle: `${order.client_name} · ${order.status} · ${Number(order.amount_sent).toLocaleString('fr-FR')} ${order.currency_sent}`,
    });
  }
  for (const order of baumeOrders) {
    if (order.status !== 'EN_COURS' && order.status !== 'ENVOYE' && order.status !== 'PAYE') continue;
    const linked = resolveLinkedReceiptNumber(order.order_number, order.linked_receipt_number, receipts);
    if (linked) continue;
    items.push({
      id: `baume:${order.id}`,
      kind: 'paid-without-receipt',
      title: order.order_number,
      subtitle: `${order.client_name} · ${order.status} · ${Number(order.total_eur).toFixed(2)} €`,
    });
  }
  return items;
}

export function findSentReceiptsWithoutOrder(
  orders: ClientOrder[],
  baumeOrders: BaumeOrder[],
  receipts: SupabaseReceiptRow[]
): ReconciliationItem[] {
  const linkedNumbers = new Set<string>();
  for (const order of orders) {
    const linked = resolveLinkedReceiptNumber(order.order_number, order.linked_receipt_number, receipts);
    if (linked) linkedNumbers.add(linked.toUpperCase());
  }
  for (const order of baumeOrders) {
    const linked = resolveLinkedReceiptNumber(order.order_number, order.linked_receipt_number, receipts);
    if (linked) linkedNumbers.add(linked.toUpperCase());
  }

  const orderNumbers = new Set(
    [...orders.map((o) => o.order_number), ...baumeOrders.map((o) => o.order_number)].map((n) =>
      n.trim().toUpperCase()
    )
  );

  return receipts
    .filter((row) => row.status === 'ENVOYE' && !row.is_accounting_only)
    .filter((row) => {
      const receiptNo = row.receipt_number.trim().toUpperCase();
      if (linkedNumbers.has(receiptNo)) return false;
      const ref = receiptTransactionRef(row).toUpperCase();
      if (ref && orderNumbers.has(ref)) return false;
      return true;
    })
    .map((row) => ({
      id: row.id,
      kind: 'sent-receipt-without-order' as const,
      title: row.receipt_number,
      subtitle: `${row.sender_name || 'Expéditeur —'} · ${Number(row.amount_eur).toFixed(2)} € · ${row.status}`,
    }));
}

function cashBoxForClientOrder(order: ClientOrder): CashBoxId | 'UNKNOWN' {
  if (parseCashBoxFromText(order.notes) === 'MOMOPAY') return 'MOMOPAY';
  return normalizeCashBoxId(paymentMethodForClientOrder(order)) ?? 'UNKNOWN';
}

export function computeDayCash(input: {
  orders: ClientOrder[];
  baumeOrders: BaumeOrder[];
  receipts?: SupabaseReceiptRow[];
  now?: Date;
}): DayCashSummary {
  const now = input.now ?? new Date();
  const today = todayLocalKey(now);
  const totals = new Map<CashBoxId | 'UNKNOWN', DayCashRow>();

  const ensure = (method: CashBoxId | 'UNKNOWN'): DayCashRow => {
    const existing = totals.get(method);
    if (existing) return existing;
    const row: DayCashRow = {
      method,
      label:
        method === 'UNKNOWN'
          ? 'Mode non indiqué'
          : CASH_BOXES.find((box) => box.id === method)?.label ?? paymentMethodLabel(method),
      count: 0,
      amountEur: 0,
    };
    totals.set(method, row);
    return row;
  };

  for (const box of CASH_BOXES) ensure(box.id);

  for (const order of input.orders) {
    if (order.status === 'ANNULE') continue;
    if (localDayKey(order.created_at, now) !== today) continue;
    const method = cashBoxForClientOrder(order);
    const row = ensure(method);
    row.count += 1;
    row.amountEur += orderPaidEur(order);
  }

  for (const order of input.baumeOrders) {
    if (order.status === 'ANNULE') continue;
    if (localDayKey(order.created_at, now) !== today) continue;
    const row = ensure(normalizeCashBoxId(order.payment_method) ?? 'UNKNOWN');
    row.count += 1;
    row.amountEur += Number(order.total_eur) || 0;
  }

  for (const receipt of input.receipts ?? []) {
    if (receipt.status === 'ANNULE' || receipt.is_accounting_only) continue;
    if (localDayKey(receipt.created_at, now) !== today) continue;
    const isMobileMoney =
      receipt.service_type === 'MM_ENVOI' ||
      receipt.service_type === 'MM_RETRAIT' ||
      (!receipt.service_type && receipt.canal === 'mobile_money');
    if (!isMobileMoney) continue;
    const row = ensure('MOBILE_MONEY');
    row.count += 1;
    row.amountEur += Number(receipt.amount_eur) || 0;
  }

  const rows = [
    ...CASH_BOXES.map((box) => totals.get(box.id)!),
    ...(totals.get('UNKNOWN')?.count ? [totals.get('UNKNOWN')!] : []),
  ].map((row) => ({ ...row, amountEur: Number(row.amountEur.toFixed(2)) }));

  let mobileMoneyToSendCount = 0;
  let mobileMoneyToSendFcfa = 0;
  let mobileMoneyToSendEur = 0;
  for (const order of input.orders) {
    if (order.status === 'ANNULE' || order.status === 'ENVOYE' || order.status === 'PAYE') continue;
    const isSend =
      order.service_type === 'MM_ENVOI' ||
      (order.direction === 'EUR_TO_CFA' && order.service_type !== 'VIREMENT' && order.service_type !== 'PAYPAL');
    if (!isSend) continue;
    mobileMoneyToSendCount += 1;
    const receiveCur = (order.currency_receive ?? '').toUpperCase();
    if (receiveCur === 'FCFA' || receiveCur === 'XAF' || receiveCur === 'XOF' || receiveCur === 'CFA') {
      mobileMoneyToSendFcfa += Number(order.net_receive) || 0;
    }
    mobileMoneyToSendEur +=
      order.direction === 'EUR_TO_CFA' ? Number(order.amount_sent) || 0 : Number(order.net_receive) || 0;
  }

  return {
    rows,
    totalEur: Number(
      rows
        .filter((row) => row.method !== 'MOBILE_MONEY' && row.method !== 'MOMOPAY')
        .reduce((sum, row) => sum + row.amountEur, 0)
        .toFixed(2)
    ),
    mobileMoneyToSendCount,
    mobileMoneyToSendFcfa: Math.round(mobileMoneyToSendFcfa),
    mobileMoneyToSendEur: Number(mobileMoneyToSendEur.toFixed(2)),
  };
}

export function receiptOperatorName(operator: MobileMoneyOperator | string): string {
  return normalizeOperatorLabel(operator);
}
