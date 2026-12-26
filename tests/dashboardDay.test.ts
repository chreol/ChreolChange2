import { describe, expect, it } from 'vitest';
import {
  buildDayQueue,
  computeDayCash,
  computeVolumeByCountry,
  computeVolumeByOperator,
  findPaidOrdersWithoutReceipt,
  findSentReceiptsWithoutOrder,
  formatWaitingAge,
  isTransferOverdue,
  parsePaymentMethodFromText,
} from '../src/services/dashboardDay';
import type { ClientMessage, ClientOrder } from '../src/services/clientOrders';
import type { BaumeOrder } from '../src/services/baumeOrders';
import type { SupabaseReceiptRow } from '../src/types/receipt';

const now = new Date('2026-12-26T12:10:00.000Z');

function order(partial: Partial<ClientOrder>): ClientOrder {
  return {
    id: 'o1',
    order_number: 'CMD-20261226-0001',
    client_id: null,
    client_name: 'Awa',
    client_phone: '690000000',
    client_email: null,
    direction: 'EUR_TO_CFA',
    service_type: 'MM_ENVOI',
    country: 'Cameroun',
    operator_name: 'MTN Mobile Money',
    beneficiary_name: 'Paul',
    beneficiary_contact: '670000000',
    amount_sent: 100,
    currency_sent: 'EUR',
    commission_eur: 3,
    net_receive: 65000,
    currency_receive: 'FCFA',
    status: 'EN_ATTENTE',
    notes: 'Paiement: iris',
    payment_proof_path: null,
    linked_receipt_number: null,
    created_at: '2026-12-26T12:00:00.000Z',
    updated_at: '2026-12-26T12:00:00.000Z',
    ...partial,
  };
}

describe('dashboard day tools', () => {
  it('formats waiting age and flags the announced 5 minute delay', () => {
    expect(formatWaitingAge('2026-12-26T12:04:00.000Z', now)).toBe('6 min');
    expect(isTransferOverdue('2026-12-26T12:04:00.000Z', 'EN_ATTENTE', now)).toBe(true);
    expect(isTransferOverdue('2026-12-26T12:08:00.000Z', 'EN_ATTENTE', now)).toBe(false);
    expect(isTransferOverdue('2026-12-26T11:00:00.000Z', 'ENVOYE', now)).toBe(false);
  });

  it('builds a day queue of pending orders, proofs and unread messages', () => {
    const queue = buildDayQueue({
      now,
      orders: [
        order({ payment_proof_path: 'proofs/a.png' }),
        order({ id: 'o2', order_number: 'CMD-20261226-0002', status: 'ENVOYE' }),
      ],
      baumeOrders: [],
      messages: [
        {
          id: 'm1',
          client_id: 'c1',
          member_number: 50001,
          sender_name: 'Awa',
          sender_phone: '690000000',
          sender_email: null,
          subject: 'Preuve',
          message: 'Voici le paiement',
          sender_role: 'client',
          message_type: 'TEXT',
          proof_path: null,
          proof_expires_at: null,
          is_read_by_admin: false,
          is_read_by_client: true,
          status: 'NOUVEAU',
          created_at: '2026-12-26T12:05:00.000Z',
        } satisfies ClientMessage,
      ],
    });
    expect(queue.map((item) => item.kind)).toEqual(['order', 'proof', 'message']);
  });

  it('parses offered payment methods and totals the day cash', () => {
    expect(parsePaymentMethodFromText('Paiement : Espèces à Athènes')).toBe('ESPECES');
    expect(parsePaymentMethodFromText('Paiement: zen')).toBe('ZEN');
    const cash = computeDayCash({
      now: new Date('2026-12-26T18:00:00'),
      orders: [order({ created_at: '2026-12-26T10:00:00', notes: 'Paiement: paypal' })],
      baumeOrders: [
        {
          id: 'b1',
          order_number: 'BAU-1',
          client_name: 'Luc',
          client_phone: '690',
          client_email: null,
          product_id: 'francois',
          product_name: 'Baume',
          quantity: 1,
          unit_price_eur: 5,
          delivery_fee_eur: 0,
          total_eur: 5,
          fulfillment: 'RETRAIT',
          delivery_address: null,
          pickup_place: 'Athènes',
          payment_method: 'IRIS',
          payment_details: null,
          payment_proof_path: null,
          status: 'EN_ATTENTE',
          notes: null,
          created_at: '2026-12-26T11:00:00',
          updated_at: '2026-12-26T11:00:00',
        } as BaumeOrder,
      ],
    });
    expect(cash.rows.find((row) => row.method === 'PAYPAL')?.amountEur).toBe(103);
    expect(cash.rows.find((row) => row.method === 'IRIS_VIREMENT')?.amountEur).toBe(5);
    expect(cash.rows.find((row) => row.method === 'IRIS_VIREMENT')?.label).toBe('IRIS / Virement bancaire');
    expect(cash.mobileMoneyToSendCount).toBe(1);
  });

  it('groups volume by country and operator', () => {
    const byCountry = computeVolumeByCountry([order({})], []);
    const byOperator = computeVolumeByOperator([order({ operator_name: 'Orange' })], []);
    expect(byCountry[0]?.label).toBe('Cameroun');
    expect(byOperator[0]?.label).toBe('Orange Money');
  });

  it('lists paid orders without receipt and sent receipts without order', () => {
    const paid = findPaidOrdersWithoutReceipt(
      [order({ status: 'PAYE', linked_receipt_number: null })],
      [],
      []
    );
    expect(paid).toHaveLength(1);

    const receipts: SupabaseReceiptRow[] = [
      {
        id: 'r1',
        receipt_number: 'REC-1',
        status: 'ENVOYE',
        service_executant: 'CHREOL',
        canal: 'mobile_money',
        amount_eur: 100,
        commission: 3,
        net_amount: 97,
        net_amount_fcfa: 65000,
        recipient_data: {
          form: { transactionNumber: '' } as SupabaseReceiptRow['recipient_data']['form'],
          breakdown: {} as SupabaseReceiptRow['recipient_data']['breakdown'],
          recipientDisplayName: 'Paul',
        },
        sender_name: 'Awa',
        sender_phone: '690',
        operator_name: 'OP',
        control_code: 'ABC',
        pdf_url: null,
        png_url: null,
        email_sent_at: null,
        telegram_sent_at: null,
        last_error: null,
        created_at: '2026-12-26T12:00:00.000Z',
      },
    ];
    expect(findSentReceiptsWithoutOrder([], [], receipts)).toHaveLength(1);
    expect(
      findSentReceiptsWithoutOrder(
        [order({ status: 'ENVOYE', linked_receipt_number: 'REC-1' })],
        [],
        receipts
      )
    ).toHaveLength(0);
  });
});
