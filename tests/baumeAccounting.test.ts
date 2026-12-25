import { describe, expect, it } from 'vitest';
import { baumeSaleTotalEur, normalizeBaumeQuantity } from '../src/services/baumeSale';
import { computeAccountingSummary, computeFinancialReport } from '../src/services/receiptAnalytics';
import type { SupabaseReceiptRow } from '../src/types/receipt';

function row(partial: Partial<SupabaseReceiptRow>): SupabaseReceiptRow {
  return {
    id: partial.id ?? '1',
    receipt_number: partial.receipt_number ?? 'CET-20261225-0001',
    status: partial.status ?? 'PAYE',
    service_executant: 'Chreol',
    canal: 'mobile_money',
    amount_eur: partial.amount_eur ?? 100,
    commission: partial.commission ?? 3,
    net_amount: partial.net_amount ?? 97,
    recipient_data: { form: {}, breakdown: {}, recipientDisplayName: '' },
    sender_phone: '690000000',
    operator_name: 'CHREOL-OP1',
    control_code: 'ABC',
    created_at: '2026-12-25T10:00:00.000Z',
    service_type: partial.service_type ?? 'MM_ENVOI',
    ...partial,
  } as SupabaseReceiptRow;
}

describe('baume francois et leon', () => {
  it('prices a sale at 5 EUR without an extra commission', () => {
    expect(normalizeBaumeQuantity(0)).toBe(1);
    expect(baumeSaleTotalEur(1)).toBe(5);
    expect(baumeSaleTotalEur(3)).toBe(15);
  });

  it('adds a sale to commissions and ignores a cancelled sale', () => {
    const rows = [
      row({ id: 'a', commission: 3, amount_eur: 100 }),
      row({
        id: 'b',
        receipt_number: 'BAU-20261225-0001',
        service_type: 'BAUME',
        amount_eur: 5,
        commission: 0,
        net_amount: 5,
      }),
      row({
        id: 'c',
        receipt_number: 'BAU-20261225-0002',
        service_type: 'BAUME',
        status: 'ANNULE',
        amount_eur: 10,
        commission: 0,
        net_amount: 10,
      }),
    ];
    expect(computeAccountingSummary(rows).commissionsTotalEur).toBe(8);
    expect(computeFinancialReport(rows).totals.commissionEur).toBe(8);
  });
});
