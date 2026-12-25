import { describe, expect, it } from 'vitest';
import { nextBaumeNumberFromSaved } from '../src/services/baumeSale';
import {
  nextReceiptNumberFromSaved,
  nextSortieNumberFromSaved,
  nextWithdrawalNumberFromSaved,
} from '../src/services/receiptStorage';

const TODAY = new Date('2026-12-26T10:00:00');

describe('invoice numbering from issued receipts', () => {
  it('continues the CET daily series from the highest issued number', () => {
    const issued = [
      'CET-20261225-0004',
      'CET-20261226-0001',
      'CET-20261226-0003',
      'BAU-20261226-0009',
      'RET-20261226-0002',
    ];
    expect(nextReceiptNumberFromSaved(issued, TODAY)).toBe('CET-20261226-0004');
  });

  it('starts CET at 0001 only when that day has no issued invoice', () => {
    expect(nextReceiptNumberFromSaved(['CET-20261225-0004'], TODAY)).toBe('CET-20261226-0001');
  });

  it('does not restart at 0001 when later numbers exist and 0001 is missing', () => {
    expect(nextReceiptNumberFromSaved(['CET-20261226-0002', 'CET-20261226-0004'], TODAY)).toBe(
      'CET-20261226-0005'
    );
  });

  it('applies the same +1 rule to SOR, RET and BAU series', () => {
    const issued = [
      'SOR-20261226-0002',
      'RET-20261226-0001',
      'BAU-20261226-0001',
      'CET-20261226-0008',
    ];
    expect(nextSortieNumberFromSaved(issued, TODAY)).toBe('SOR-20261226-0003');
    expect(nextWithdrawalNumberFromSaved(issued, TODAY)).toBe('RET-20261226-0002');
    expect(nextBaumeNumberFromSaved(issued, TODAY)).toBe('BAU-20261226-0002');
  });
});
