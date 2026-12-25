import { describe, expect, it } from 'vitest';
import { computeMomoSendPreview } from '../src/services/calculator';

describe('computeMomoSendPreview', () => {
  it('adds 3 € per 100 € tranche when the amount is the sum to send', () => {
    expect(computeMomoSendPreview(1000, 'send')).toEqual({
      amountToSendEur: 1000,
      totalToPayEur: 1030,
      commissionEur: 30,
      netReceiveFcfa: 650000,
      tranches: 10,
    });
  });

  it('treats 1030 € as fees deducted: 30 € commission and 1000 € sent', () => {
    expect(computeMomoSendPreview(1030, 'feesIncluded')).toEqual({
      amountToSendEur: 1000,
      totalToPayEur: 1030,
      commissionEur: 30,
      netReceiveFcfa: 650000,
      tranches: 10,
    });
  });

  it('matches the published included-fee examples', () => {
    expect(computeMomoSendPreview(103, 'feesIncluded')).toMatchObject({
      amountToSendEur: 100,
      commissionEur: 3,
      netReceiveFcfa: 65000,
    });
    expect(computeMomoSendPreview(515, 'feesIncluded')).toMatchObject({
      amountToSendEur: 500,
      commissionEur: 15,
      netReceiveFcfa: 325000,
    });
  });
});
