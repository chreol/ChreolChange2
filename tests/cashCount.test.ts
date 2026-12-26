import { afterEach, describe, expect, it } from 'vitest';
import {
  adjustCashBalance,
  applyCashDeductionForReceipt,
  cashBoxForWithdrawal,
  cashDirectionForReceipt,
  deleteCashMovement,
  getCashDaySnapshot,
  parseCashBoxFromText,
  resetCashCountForTests,
  resolveCashBoxForReceipt,
  reverseCashDeduction,
  setCashMovementReview,
  updateCashMovement,
} from '../src/services/cashCount';
import { computeDayCash, parsePaymentMethodFromText } from '../src/services/dashboardDay';
import type { ClientOrder } from '../src/services/clientOrders';
import type { SupabaseReceiptRow } from '../src/types/receipt';

afterEach(() => {
  resetCashCountForTests();
});

function receipt(partial: Partial<SupabaseReceiptRow> & { receipt_number: string }): SupabaseReceiptRow {
  return {
    id: partial.id ?? partial.receipt_number,
    status: 'ENVOYE',
    service_executant: 'Chreol Empire Transfert',
    canal: 'mobile_money',
    amount_eur: 100,
    commission: 3,
    net_amount: 97,
    net_amount_fcfa: 65000,
    recipient_data: {
      form: {
        senderName: 'Awa',
        senderPhone: '690000000',
        executingService: 'Chreol Empire Transfert',
        amountEur: 100,
        status: 'ENVOYE',
        operatorName: 'OP',
        channel: 'mobile_money',
        commissionManual: false,
        manualCommissionEur: 3,
        commissionReason: '',
        mmCountry: 'Cameroun',
        mmRecipientName: 'Paul',
        mmRecipientPhone: '670000000',
        mmOperator: 'MTN Mobile Money',
        exchangeRate: 650,
        virRecipientName: '',
        virIban: '',
        virBic: '',
        virBankName: '',
        ppRecipientName: '',
        ppIdentifierType: 'email',
        ppIdentifierValue: '',
        ...(partial.recipient_data?.form ?? {}),
      },
      breakdown: {} as SupabaseReceiptRow['recipient_data']['breakdown'],
      recipientDisplayName: 'Paul',
    },
    sender_name: 'Awa',
    sender_phone: '690000000',
    operator_name: 'OP',
    control_code: 'ABC',
    pdf_url: null,
    png_url: null,
    email_sent_at: null,
    telegram_sent_at: null,
    last_error: null,
    created_at: new Date().toISOString(),
    ...partial,
  };
}

describe('cash ledger, invoices and withdrawals', () => {
  it('treats IRIS and bank transfer as the same euro cash box', () => {
    expect(parseCashBoxFromText('Paiement : MOMOPAY')).toBe('MOMOPAY');
    expect(parseCashBoxFromText('Paiement : IRIS')).toBe('IRIS_VIREMENT');
    expect(parseCashBoxFromText('Virement bancaire')).toBe('IRIS_VIREMENT');
    expect(parsePaymentMethodFromText('Paiement : Espèces à Athènes')).toBe('ESPECES');
    expect(cashBoxForWithdrawal({ paypal: true, paypalPayoutMethod: 'IRIS' })).toBe('IRIS_VIREMENT');
    expect(cashBoxForWithdrawal({ paypal: true, paypalPayoutMethod: 'VIREMENT' })).toBe('IRIS_VIREMENT');
    const cash = computeDayCash({
      now: new Date(),
      orders: [
        {
          id: 'o1',
          order_number: 'CMD-1',
          client_id: null,
          client_name: 'Awa',
          client_phone: '690',
          client_email: null,
          direction: 'EUR_TO_CFA',
          service_type: 'MM_ENVOI',
          country: 'Cameroun',
          operator_name: 'MTN Mobile Money',
          beneficiary_name: 'Paul',
          beneficiary_contact: '670',
          amount_sent: 100,
          currency_sent: 'EUR',
          commission_eur: 3,
          net_receive: 65000,
          currency_receive: 'FCFA',
          status: 'EN_ATTENTE',
          notes: 'Paiement : MOMOPAY',
          payment_proof_path: null,
          linked_receipt_number: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        } as ClientOrder,
      ],
      baumeOrders: [],
    });
    expect(cash.rows.find((row) => row.method === 'MOMOPAY')?.amountEur).toBe(103);
    expect(cash.rows.some((row) => row.method === 'MOBILE_MONEY')).toBe(true);
    expect(cash.rows.some((row) => row.method === 'IRIS_VIREMENT')).toBe(true);
  });

  it('resolves the cash box from the invoice payment method or service', () => {
    expect(
      resolveCashBoxForReceipt({
        form: { cashBox: 'IRIS', channel: 'mobile_money' },
        canal: 'mobile_money',
        serviceType: 'MM_ENVOI',
      })
    ).toBe('IRIS_VIREMENT');
    expect(
      resolveCashBoxForReceipt({
        form: { operatorNote: 'Paiement : MOMOPAY', channel: 'mobile_money' },
        canal: 'mobile_money',
        serviceType: 'MM_ENVOI',
      })
    ).toBe('MOMOPAY');
    expect(
      resolveCashBoxForReceipt({
        canal: 'paypal',
        serviceType: 'PAYPAL',
        receiptNumber: 'REC-1',
      })
    ).toBe('PAYPAL');
    expect(
      resolveCashBoxForReceipt({
        canal: 'mobile_money',
        serviceType: 'BAUME',
        receiptNumber: 'BAU-1',
      })
    ).toBeNull();
  });

  it('keeps MOMOPAY and Mobile Money balances in FCFA', async () => {
    await adjustCashBalance({ cashBox: 'MOMOPAY', direction: 'in', amountEur: 65000 });
    await applyCashDeductionForReceipt(
      receipt({
        receipt_number: 'REC-CASH-FCFA',
        amount_eur: 20,
        net_amount_fcfa: 13000,
        recipient_data: {
          form: { cashBox: 'MOBILE_MONEY', cashReceivedEur: 13000 } as SupabaseReceiptRow['recipient_data']['form'],
          breakdown: {} as SupabaseReceiptRow['recipient_data']['breakdown'],
          recipientDisplayName: 'Paul',
        },
      })
    );
    const snap = getCashDaySnapshot();
    expect(snap.boxes.find((box) => box.id === 'MOMOPAY')?.currency).toBe('FCFA');
    expect(snap.boxes.find((box) => box.id === 'MOBILE_MONEY')?.currency).toBe('FCFA');
    expect(snap.boxes.find((box) => box.id === 'MOMOPAY')?.balanceEur).toBe(65000);
    expect(snap.boxes.find((box) => box.id === 'MOBILE_MONEY')?.balanceEur).toBe(13000);
    expect(snap.boxes.find((box) => box.id === 'ESPECES')?.currency).toBe('EUR');
  });

  it('credits an FCFA cash box from the invoice euro amount when no received amount is set', async () => {
    await applyCashDeductionForReceipt(
      receipt({
        receipt_number: 'REC-CASH-FCFA-FALLBACK',
        amount_eur: 20,
        net_amount_fcfa: 13000,
        recipient_data: {
          form: { cashBox: 'MOMOPAY', exchangeRate: 650 } as SupabaseReceiptRow['recipient_data']['form'],
          breakdown: {} as SupabaseReceiptRow['recipient_data']['breakdown'],
          recipientDisplayName: 'Paul',
        },
      })
    );
    expect(getCashDaySnapshot().boxes.find((box) => box.id === 'MOMOPAY')?.balanceEur).toBe(13000);
  });

  it('deducts a Mobile Money withdrawal in FCFA', async () => {
    await adjustCashBalance({ cashBox: 'MOBILE_MONEY', direction: 'in', amountEur: 20000 });
    await applyCashDeductionForReceipt(
      receipt({
        receipt_number: 'RET-CASH-FCFA',
        service_type: 'MM_RETRAIT',
        amount_eur: 20,
        net_amount_fcfa: 13000,
        recipient_data: {
          form: { cashBox: 'MOBILE_MONEY', cashReceivedEur: 13000, exchangeRate: 650 } as SupabaseReceiptRow['recipient_data']['form'],
          breakdown: {} as SupabaseReceiptRow['recipient_data']['breakdown'],
          recipientDisplayName: 'Paul',
        },
      })
    );
    expect(getCashDaySnapshot().boxes.find((box) => box.id === 'MOBILE_MONEY')?.balanceEur).toBe(7000);
  });

  it('adds and reduces a cash balance', async () => {
    await adjustCashBalance({ cashBox: 'ESPECES', direction: 'in', amountEur: 500 });
    await adjustCashBalance({ cashBox: 'ESPECES', direction: 'out', amountEur: 80 });
    const snap = getCashDaySnapshot();
    expect(snap.boxes.find((box) => box.id === 'ESPECES')?.balanceEur).toBe(420);
    expect(snap.movements[0]?.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
  });

  it('credits the received amount when an invoice is saved, only once', async () => {
    await adjustCashBalance({ cashBox: 'ESPECES', direction: 'in', amountEur: 500 });
    const first = await applyCashDeductionForReceipt(
      receipt({
        receipt_number: 'REC-CASH-1',
        amount_eur: 50,
        recipient_data: {
          form: { cashBox: 'ESPECES', cashReceivedEur: 50 } as SupabaseReceiptRow['recipient_data']['form'],
          breakdown: {} as SupabaseReceiptRow['recipient_data']['breakdown'],
          recipientDisplayName: 'Paul',
        },
      })
    );
    expect(first.applied).toBe(true);
    expect(first.cashBox).toBe('ESPECES');

    const again = await applyCashDeductionForReceipt(
      receipt({
        receipt_number: 'REC-CASH-1',
        amount_eur: 50,
        recipient_data: {
          form: { cashBox: 'ESPECES', cashReceivedEur: 50 } as SupabaseReceiptRow['recipient_data']['form'],
          breakdown: {} as SupabaseReceiptRow['recipient_data']['breakdown'],
          recipientDisplayName: 'Paul',
        },
      })
    );
    expect(again.alreadyApplied).toBe(true);
    expect(getCashDaySnapshot().boxes.find((box) => box.id === 'ESPECES')?.balanceEur).toBe(550);
  });

  it('deducts a withdrawal and restores the balance when the receipt is deleted', async () => {
    expect(cashDirectionForReceipt({ receiptNumber: 'RET-1', serviceType: 'MM_RETRAIT' })).toBe('out');
    await adjustCashBalance({ cashBox: 'IRIS_VIREMENT', direction: 'in', amountEur: 200 });
    await applyCashDeductionForReceipt(
      receipt({
        receipt_number: 'RET-CASH-2',
        service_type: 'MM_RETRAIT',
        amount_eur: 40,
        recipient_data: {
          form: { cashBox: 'IRIS', cashReceivedEur: 40 } as SupabaseReceiptRow['recipient_data']['form'],
          breakdown: {} as SupabaseReceiptRow['recipient_data']['breakdown'],
          recipientDisplayName: 'Paul',
        },
      })
    );
    await applyCashDeductionForReceipt(
      receipt({
        receipt_number: 'RET-CASH-2',
        service_type: 'MM_RETRAIT',
        amount_eur: 70,
        recipient_data: {
          form: { cashBox: 'VIREMENT', cashReceivedEur: 70 } as SupabaseReceiptRow['recipient_data']['form'],
          breakdown: {} as SupabaseReceiptRow['recipient_data']['breakdown'],
          recipientDisplayName: 'Paul',
        },
      })
    );
    expect(getCashDaySnapshot().boxes.find((box) => box.id === 'IRIS_VIREMENT')?.balanceEur).toBe(130);

    await reverseCashDeduction('RET-CASH-2');
    expect(getCashDaySnapshot().boxes.find((box) => box.id === 'IRIS_VIREMENT')?.balanceEur).toBe(200);
  });

  it('asks for the source of funds when the cash box cannot be resolved', async () => {
    const result = await applyCashDeductionForReceipt(
      receipt({
        receipt_number: 'BAU-CASH-1',
        service_type: 'BAUME',
        canal: 'mobile_money',
        amount_eur: 5,
      })
    );
    expect(result.applied).toBe(false);
    expect(result.cashBox).toBeNull();
  });

  it('updates, reviews and deletes a mistaken cash movement', async () => {
    await adjustCashBalance({ cashBox: 'ESPECES', direction: 'in', amountEur: 80, note: 'saisie erronée' });
    const created = getCashDaySnapshot().movements[0];
    expect(created?.reviewStatus).toBe('pending');

    await updateCashMovement(created!.id, {
      amountEur: 50,
      note: 'montant corrigé\ndépôt Ossogo, reste à vérifier',
    });
    expect(getCashDaySnapshot().boxes.find((box) => box.id === 'ESPECES')?.balanceEur).toBe(50);
    expect(getCashDaySnapshot().movements[0]?.amountEur).toBe(50);
    expect(getCashDaySnapshot().movements[0]?.note).toBe('montant corrigé\ndépôt Ossogo, reste à vérifier');

    await setCashMovementReview([created!.id], 'exact');
    expect(getCashDaySnapshot().movements[0]?.reviewStatus).toBe('exact');
    await setCashMovementReview([created!.id], 'review');
    expect(getCashDaySnapshot().movements[0]?.reviewStatus).toBe('review');

    await deleteCashMovement(created!.id);
    expect(getCashDaySnapshot().boxes.find((box) => box.id === 'ESPECES')?.balanceEur).toBe(0);
    expect(getCashDaySnapshot().movements).toHaveLength(0);
  });
});
