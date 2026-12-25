import { describe, expect, it } from 'vitest';
import {
  buildBaumeOrderPatch,
  buildClientOrderPatch,
  buildReceiptAdminPatch,
  formatBulkMutationMessage,
  recalculateClientOrderTotals,
  runBulkMutations,
} from '../src/services/adminRecordMutations';
import type { ClientOrder } from '../src/services/clientOrders';
import type { SupabaseReceiptRow } from '../src/types/receipt';

const baseOrder: ClientOrder = {
  id: '1',
  order_number: 'CMD-20261225-0001',
  client_id: null,
  client_name: 'Ada',
  client_phone: '+33600000000',
  client_email: 'ada@example.com',
  direction: 'EUR_TO_CFA',
  service_type: 'MM_ENVOI',
  country: 'Cameroun',
  operator_name: 'Orange',
  beneficiary_name: 'Ben',
  beneficiary_contact: '+237600000000',
  amount_sent: 100,
  currency_sent: 'EUR',
  commission_eur: 3,
  net_receive: 65000,
  currency_receive: 'FCFA',
  status: 'EN_ATTENTE',
  notes: null,
  payment_proof_path: null,
  linked_receipt_number: null,
  created_at: '2026-12-25T00:00:00.000Z',
  updated_at: '2026-12-25T00:00:00.000Z',
};

describe('admin record mutations', () => {
  it('recalculates commission and FCFA net when a transfer amount changes', () => {
    const totals = recalculateClientOrderTotals(baseOrder, 200);
    expect(totals.amount_sent).toBe(200);
    expect(totals.commission_eur).toBe(6);
    expect(totals.net_receive).toBe(130000);
  });

  it('builds a client order patch with trimmed identity fields', () => {
    const patch = buildClientOrderPatch(baseOrder, {
      client_name: '  Ada  ',
      client_phone: ' +33600000000 ',
      client_email: 'Ada@Example.com',
      country: 'Cameroun',
      operator_name: 'MTN',
      beneficiary_name: 'Ben',
      beneficiary_contact: '+237600000000',
      amount_sent: 100,
      notes: ' note ',
      status: 'EN_COURS',
    });
    expect(patch.client_name).toBe('Ada');
    expect(patch.client_email).toBe('ada@example.com');
    expect(patch.status).toBe('EN_COURS');
    expect(patch.notes).toBe('note');
  });

  it('recalculates baume totals from quantity and delivery', () => {
    const patch = buildBaumeOrderPatch({
      client_name: 'Lea',
      client_phone: '+33612345678',
      client_email: 'lea@example.com',
      product_id: 'leon',
      quantity: 3,
      fulfillment: 'LIVRAISON',
      delivery_address: 'Tenedou 4 Platia Amerikis Athenes',
      payment_method: 'IRIS',
      notes: null,
      status: 'PAYE',
    });
    expect(patch.product_name).toBe('Baume Leon');
    expect(patch.delivery_fee_eur).toBe(2);
    expect(patch.total_eur).toBe(17);
    expect(patch.status).toBe('PAYE');
  });

  it('recalculates receipt commission when the amount changes', () => {
    const row = {
      id: 'r1',
      receipt_number: 'CET-20261225-0001',
      status: 'ENCAISSE',
      service_executant: 'Chreol',
      service_type: 'MM_ENVOI',
      canal: 'mobile_money',
      amount_eur: 100,
      commission: 3,
      net_amount: 97,
      net_amount_fcfa: 63050,
      recipient_data: {
        form: {
          senderName: 'Ada',
          senderPhone: '+33600000000',
          amountEur: 100,
          status: 'ENCAISSE',
          operatorName: 'OP1',
          channel: 'mobile_money',
          commissionManual: false,
          manualCommissionEur: 0,
          commissionReason: '',
          mmCountry: 'Cameroun',
          mmRecipientName: 'Ben',
          mmRecipientPhone: '+237600000000',
          mmOperator: 'Orange Money',
          exchangeRate: 650,
        },
        breakdown: {
          amountEur: 100,
          tranches: 1,
          baseFeePerTranche: 3,
          calculatedCommission: 3,
          appliedCommission: 3,
          commissionManual: false,
          commissionReason: '',
          netAmountEur: 97,
          exchangeRate: 650,
          netAmountFcfa: 63050,
        },
        recipientDisplayName: 'Ben',
      },
      sender_name: 'Ada',
      sender_phone: '+33600000000',
      operator_name: 'OP1',
      control_code: 'ABC',
      pdf_url: null,
      png_url: null,
      email_sent_at: null,
      telegram_sent_at: null,
      last_error: null,
      created_at: '2026-12-25T00:00:00.000Z',
    } as SupabaseReceiptRow;

    const patch = buildReceiptAdminPatch(row, {
      status: 'ENVOYE',
      senderName: 'Ada',
      senderPhone: '+33600000000',
      amountEur: 200,
      operatorName: 'OP1',
      operatorNote: '',
      recipientName: 'Ben',
      recipientContact: '+237600000000',
    });
    expect(patch.status).toBe('ENVOYE');
    expect(patch.amount_eur).toBe(200);
    expect(patch.commission).toBe(6);
    expect(patch.net_amount).toBe(194);
  });

  it('applies a bulk mutation and reports partial failures', async () => {
    const result = await runBulkMutations(['a', 'b', 'c'], async (id) => {
      if (id === 'b') throw new Error('échec b');
    });
    expect(result.ok).toBe(2);
    expect(result.failed).toEqual([{ id: 'b', error: 'échec b' }]);
    expect(formatBulkMutationMessage('Suppression', result)).toContain('2 réussis');
    expect(formatBulkMutationMessage('Suppression', result)).toContain('1 échec');
  });
});
