import { describe, expect, it } from 'vitest';
import {
  buildAccountingAdjustmentGraph,
  computeAccountingSummary,
} from '../src/services/receiptAnalytics';
import type { SupabaseReceiptRow } from '../src/types/receipt';

function row(partial: Partial<SupabaseReceiptRow>): SupabaseReceiptRow {
  return {
    id: partial.id ?? '1',
    receipt_number: partial.receipt_number ?? 'CET-20261226-0001',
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
    created_at: '2026-12-26T10:00:00.000Z',
    service_type: partial.service_type ?? 'MM_ENVOI',
    ...partial,
  } as SupabaseReceiptRow;
}

describe('accounting adjustment graph', () => {
  it('shows bonus, losses and errors, and changes the net when a bonus is added', () => {
    const base = [
      row({ id: 'tx', commission: 10 }),
      row({
        id: 'loss',
        receipt_number: 'PER-20261226-1001',
        is_accounting_only: true,
        adjustment_type: 'LOSS',
        adjustment_amount_eur: 4,
        amount_eur: 0,
        commission: 0,
      }),
      row({
        id: 'error',
        receipt_number: 'ERR-20261226-1002',
        is_accounting_only: true,
        adjustment_type: 'ERROR',
        adjustment_amount_eur: 2,
        amount_eur: 0,
        commission: 0,
      }),
    ];

    const withoutBonus = buildAccountingAdjustmentGraph(computeAccountingSummary(base));
    expect(withoutBonus.slices.map((slice) => slice.label)).toEqual(['Bonus', 'Pertes', 'Erreurs']);
    expect(withoutBonus.slices.find((slice) => slice.key === 'LOSS')?.value).toBe(4);
    expect(withoutBonus.slices.find((slice) => slice.key === 'ERROR')?.value).toBe(2);
    expect(withoutBonus.slices.find((slice) => slice.key === 'BONUS')?.value).toBe(0);
    expect(withoutBonus.netEur).toBe(-6);

    const withBonus = buildAccountingAdjustmentGraph(
      computeAccountingSummary([
        ...base,
        row({
          id: 'bonus',
          receipt_number: 'BON-20261226-1003',
          is_accounting_only: true,
          adjustment_type: 'BONUS',
          adjustment_amount_eur: 5,
          amount_eur: 0,
          commission: 0,
        }),
      ])
    );
    expect(withBonus.slices.find((slice) => slice.key === 'BONUS')?.value).toBe(5);
    expect(withBonus.slices.find((slice) => slice.key === 'LOSS')?.value).toBe(4);
    expect(withBonus.slices.find((slice) => slice.key === 'ERROR')?.value).toBe(2);
    expect(withBonus.netEur).toBe(-1);
  });
});
