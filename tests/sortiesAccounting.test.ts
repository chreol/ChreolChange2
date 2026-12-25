import { describe, expect, it } from 'vitest';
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
    operator_name: 'Orange',
    control_code: 'ABC',
    created_at: '2026-12-25T10:00:00.000Z',
    service_type: partial.service_type ?? 'MM_ENVOI',
    ...partial,
  } as SupabaseReceiptRow;
}

describe('sorties accounting', () => {
  it('deducts sortie amounts from commissions and allows a negative total', () => {
    const rows = [
      row({ id: 'a', commission: 3, amount_eur: 100 }),
      row({
        id: 'b',
        receipt_number: 'SOR-20261225-0001',
        service_type: 'SORTIES',
        amount_eur: 10,
        commission: 0,
        net_amount: 10,
      }),
    ];
    expect(computeAccountingSummary(rows).commissionsTotalEur).toBe(-7);
    expect(computeFinancialReport(rows).totals.commissionEur).toBe(-7);
    expect(computeFinancialReport(rows).totals.grossEur).toBe(100);
  });

  it('ignores a cancelled sortie', () => {
    const rows = [
      row({ id: 'a', commission: 6, amount_eur: 200 }),
      row({
        id: 'b',
        receipt_number: 'SOR-20261225-0002',
        service_type: 'SORTIES',
        status: 'ANNULE',
        amount_eur: 20,
        commission: 0,
        net_amount: 20,
      }),
    ];
    expect(computeAccountingSummary(rows).commissionsTotalEur).toBe(6);
  });
});
