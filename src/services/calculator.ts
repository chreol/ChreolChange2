// src/services/calculator.ts
import type { Direction, Transaction } from '@/types';
import {
  DEFAULT_SEND_RATE_FCFA,
  DEFAULT_WITHDRAWAL_RATE_FCFA,
  getSendRate,
  getWithdrawalRate,
} from '@/services/dailyRates';

function sendRate(): number {
  return getSendRate() || DEFAULT_SEND_RATE_FCFA;
}

function withdrawalRate(): number {
  return getWithdrawalRate() || DEFAULT_WITHDRAWAL_RATE_FCFA;
}

const COMMISSION_BASE = 3; // 3 EUR par tranche
const BRACKET_SIZE = 100;  // Tranche de 100 EUR

/**
 * Calcule la commission selon la règle :
 * 3€ pour 1-100€ | 6€ pour 101-200€ | 9€ pour 201-300€ ...
 */
export function getCommission(amountInEUR: number): number {
  if (amountInEUR <= 0) return 0;
  const brackets = Math.ceil(amountInEUR / BRACKET_SIZE);
  return brackets * COMMISSION_BASE;
}

/** Envoi MoMo : le montant saisi est soit le net à envoyer, soit le total frais compris. */
export type MomoSendAmountMode = 'send' | 'feesIncluded';

export interface MomoSendPreview {
  amountToSendEur: number;
  totalToPayEur: number;
  commissionEur: number;
  netReceiveFcfa: number;
  tranches: number;
}

/**
 * Envoi Mobile Money.
 * — `send` : le client saisit le montant à envoyer ; commission 3 € / 100 € ajoutée.
 * — `feesIncluded` : le client saisit le total frais compris (103 € → 3 €, 1030 € → 30 €).
 */
export function computeMomoSendPreview(
  amount: number,
  mode: MomoSendAmountMode
): MomoSendPreview {
  const amt = Math.max(0, Number.isFinite(amount) ? amount : 0);

  if (mode === 'feesIncluded') {
    const trancheStep = BRACKET_SIZE + COMMISSION_BASE;
    const tranches = amt > 0 ? Math.ceil(amt / trancheStep) : 0;
    const commissionEur = tranches * COMMISSION_BASE;
    const amountToSendEur = Math.max(0, Number((amt - commissionEur).toFixed(2)));
    return {
      amountToSendEur,
      totalToPayEur: amt,
      commissionEur,
      netReceiveFcfa: Math.round(amountToSendEur * sendRate()),
      tranches,
    };
  }

  const tranches = amt > 0 ? Math.ceil(amt / BRACKET_SIZE) : 0;
  const commissionEur = tranches * COMMISSION_BASE;
  return {
    amountToSendEur: amt,
    totalToPayEur: Number((amt + commissionEur).toFixed(2)),
    commissionEur,
    netReceiveFcfa: Math.round(amt * sendRate()),
    tranches,
  };
}

export class Calculator {
  static calculate({
    amount,
    direction,
  }: {
    amount: number;
    direction: Direction;
  }): Omit<Transaction, 'id' | 'timestamp'> {
    if (amount <= 0) throw new Error('Montant invalide');

    const isEURToCFA = direction === 'EUR_TO_CFA';

    if (isEURToCFA) {
      // 💶 EUR → CFA
      const amountSent = amount; // EUR
      const commission = getCommission(amountSent);
      const totalToPay = amountSent + commission;
      const amountReceived = Math.round(amountSent * sendRate()); // FCFA

      return {
        direction,
        amountSent,
        currencySent: 'EUR',
        amountReceived,
        currencyReceived: 'CFA',
        commission,
        totalToPay,
      };
    } else {
      // 🌍 CFA → EUR
      const amountSent = amount; // CFA
      const grossEUR = amountSent / withdrawalRate();
      const commission = getCommission(grossEUR);
      const netEUR = grossEUR - commission;
      const amountReceived = Math.max(0, Math.floor(netEUR)); // ✅ Arrondi inférieur strict, minimum 0

      return {
        direction,
        amountSent,
        currencySent: 'CFA',
        amountReceived,
        currencyReceived: 'EUR',
        commission,
        totalToPay: amountSent, // Le client dépose exactement ce montant CFA
      };
    }
  }

  /** Affiche le détail de la commission */
  static getCommissionLabel(amount: number, direction: Direction): string {
    const amountInEUR = direction === 'EUR_TO_CFA' ? amount : amount / withdrawalRate();
    const commission = getCommission(amountInEUR);
    const brackets = Math.ceil(amountInEUR / BRACKET_SIZE);
    return `${commission} EUR (Tranche ${brackets} × ${COMMISSION_BASE} EUR)`;
  }

  static getRates() {
    return {
      EUR_TO_CFA: sendRate(),
      CFA_TO_EUR: withdrawalRate(),
      lastUpdated: new Date(),
    };
  }
}