import type { CommissionBreakdown, ReceiptChannel } from '@/types/receipt';

import { getSendRate } from '@/services/dailyRates';

export const DEFAULT_EXCHANGE_RATE_FCFA = 650;

export function currentExchangeRateFcfa(): number {
  return getSendRate() || DEFAULT_EXCHANGE_RATE_FCFA;
}

export const CHANNEL_BASE_FEE_EUR: Record<ReceiptChannel, number> = {
  mobile_money: 3,
  virement: 5,
  paypal: 6,
};

export const CHANNEL_LABELS: Record<ReceiptChannel, string> = {
  mobile_money: 'Mobile Money',
  virement: 'Virement Bancaire',
  paypal: 'PayPal',
};

export interface CommissionInput {
  amountEur: number;
  channel: ReceiptChannel;
  commissionManual: boolean;
  manualCommissionEur: number;
  commissionReason: string;
  exchangeRate: number;
  /** Si true, calcule les tranches sur (100 + frais), ex: 103 € -> 3 €, 515 € -> 15 €, 1030 € -> 30 €. */
  feesIncludedMode?: boolean;
  /** Hook optionnel pour plafonnement réglementaire futur (désactivé par défaut). */
  regulatoryCapEur?: number | null;
}

/**
 * Calcule la commission par tranche de 100 € entamée (ou 100 + frais si frais inclus) et les montants nets.
 */
export function calculateCommission(input: CommissionInput): CommissionBreakdown {
  const safeAmount = Number.isFinite(input.amountEur) && input.amountEur > 0 ? input.amountEur : 0;
  const baseFeePerTranche = CHANNEL_BASE_FEE_EUR[input.channel];
  const trancheStep = input.feesIncludedMode ? 100 + baseFeePerTranche : 100;
  const tranches = safeAmount > 0 ? Math.ceil(safeAmount / trancheStep) : 0;
  let calculatedCommission = tranches * baseFeePerTranche;

  if (
    typeof input.regulatoryCapEur === 'number' &&
    Number.isFinite(input.regulatoryCapEur) &&
    input.regulatoryCapEur >= 0
  ) {
    calculatedCommission = Math.min(calculatedCommission, input.regulatoryCapEur);
  }

  const safeManual =
    Number.isFinite(input.manualCommissionEur) && input.manualCommissionEur >= 0
      ? input.manualCommissionEur
      : 0;

  const appliedCommission = input.commissionManual ? safeManual : calculatedCommission;
  const netAmountEur = Math.max(0, Number((safeAmount - appliedCommission).toFixed(2)));
  const safeRate =
    Number.isFinite(input.exchangeRate) && input.exchangeRate > 0
      ? input.exchangeRate
      : DEFAULT_EXCHANGE_RATE_FCFA;

  const netAmountFcfa =
    input.channel === 'mobile_money' ? Math.round(netAmountEur * safeRate) : null;

  return {
    amountEur: safeAmount,
    tranches,
    baseFeePerTranche,
    calculatedCommission,
    appliedCommission,
    commissionManual: input.commissionManual,
    commissionReason: input.commissionReason.trim(),
    netAmountEur,
    exchangeRate: safeRate,
    netAmountFcfa,
  };
}
