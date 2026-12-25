import { getDateKey } from '@/services/receiptStorage';

export const BAUME_PRODUCT_NAME = 'Baume Francois et Leon';
export const BAUME_UNIT_PRICE_EUR = 5;

export function normalizeBaumeQuantity(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(99, Math.round(value)));
}

export function baumeSaleTotalEur(quantity: number): number {
  return Number((normalizeBaumeQuantity(quantity) * BAUME_UNIT_PRICE_EUR).toFixed(2));
}

export function nextBaumeNumberFromSaved(receiptNumbers: string[], date: Date = new Date()): string {
  const dateKey = getDateKey(date);
  let maxSaved = 0;
  const pattern = new RegExp(`^BAU-${dateKey}-(\\d+)$`);
  for (const receiptNumber of receiptNumbers) {
    const match = receiptNumber.match(pattern);
    if (!match) continue;
    const seq = Number.parseInt(match[1], 10);
    if (Number.isFinite(seq)) maxSaved = Math.max(maxSaved, seq);
  }
  return `BAU-${dateKey}-${String(Math.max(1, maxSaved + 1)).padStart(4, '0')}`;
}
