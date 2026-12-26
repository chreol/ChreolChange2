import { afterEach, describe, expect, it } from 'vitest';
import { Calculator, computeMomoSendPreview } from '../src/services/calculator';
import {
  DEFAULT_SEND_RATE_FCFA,
  getSendRate,
  normalizeDailyRates,
  resetDailyRatesForTests,
} from '../src/services/dailyRates';

afterEach(() => {
  resetDailyRatesForTests();
});

describe('daily rates', () => {
  it('keeps 650 / 660 as fallbacks', () => {
    expect(getSendRate()).toBe(DEFAULT_SEND_RATE_FCFA);
    expect(normalizeDailyRates({ sendRateFcfa: -1, withdrawalRateFcfa: 0 })).toEqual({
      sendRateFcfa: 650,
      withdrawalRateFcfa: 660,
      updatedAt: null,
      source: 'default',
    });
  });

  it('uses the default send rate in the calculator until a new rate is loaded', () => {
    expect(computeMomoSendPreview(100, 'send').netReceiveFcfa).toBe(65000);
    expect(Calculator.calculate({ amount: 100, direction: 'EUR_TO_CFA' }).amountReceived).toBe(65000);
  });
});
