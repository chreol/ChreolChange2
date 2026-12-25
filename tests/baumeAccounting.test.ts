import { describe, expect, it } from 'vitest';
import {
  BAUME_DELIVERY_FEE_EUR,
  BAUME_DELIVERY_RADIUS_KM,
  BAUME_PICKUP_MAPS_URL,
  BAUME_PICKUP_PLACE,
  BAUME_PRODUCTS,
  baumeDeliveryAddressIssue,
  baumeOrderTotalEur,
  baumeProductName,
  baumeSaleTotalEur,
  normalizeBaumeQuantity,
} from '../src/services/baumeSale';
import { detectNetwork } from '../src/services/phone';
import { generateBaumeOrderNumber, isBaumeOrderNumber } from '../src/services/baumeOrders';
import {
  isPublicOrderNumber,
  resolveLinkedReceiptNumber,
} from '../src/services/orderInvoice';
import { validateProofFile } from '../src/services/clientOrders';
import {
  ACCEPTED_PAYMENT_METHODS,
  paymentMethodDetailsText,
  renderPaymentMethodDetailsHtml,
} from '../src/components/PaymentMethods';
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
    operator_name: 'CHREOL-OP1',
    control_code: 'ABC',
    created_at: '2026-12-25T10:00:00.000Z',
    service_type: partial.service_type ?? 'MM_ENVOI',
    ...partial,
  } as SupabaseReceiptRow;
}

describe('baume francois et leon', () => {
  it('prices a sale at 5 EUR without an extra commission', () => {
    expect(normalizeBaumeQuantity(0)).toBe(1);
    expect(baumeSaleTotalEur(1)).toBe(5);
    expect(baumeSaleTotalEur(3)).toBe(15);
  });

  it('adds 2 EUR for delivery and keeps pickup at the product total', () => {
    expect(BAUME_DELIVERY_FEE_EUR).toBe(2);
    expect(baumeOrderTotalEur(1, 'RETRAIT')).toBe(5);
    expect(baumeOrderTotalEur(1, 'LIVRAISON')).toBe(7);
    expect(baumeOrderTotalEur(3, 'LIVRAISON')).toBe(17);
  });

  it('limits delivery to a 5 km radius around Platia Amerikis', () => {
    expect(BAUME_DELIVERY_RADIUS_KM).toBe(5);
    expect(baumeDeliveryAddressIssue('Tenedou 4, 11252 Athènes')).toBeNull();
    expect(baumeDeliveryAddressIssue('Kypseli, Athènes')).toBeNull();
    expect(baumeDeliveryAddressIssue('Rue courte')).toMatch(/Athènes|5 km/);
    expect(baumeDeliveryAddressIssue('Leoforos Vouliagmenis 20, Glyfada')).toMatch(/5 km/);
    expect(baumeDeliveryAddressIssue('Akti Miaouli 10, 18538 Piraeus')).toMatch(/5 km|code postal/);
  });

  it('lists the accepted project payment methods with account details', () => {
    expect(ACCEPTED_PAYMENT_METHODS.map((method) => method.id)).toEqual([
      'ESPECES',
      'IRIS',
      'VIREMENT',
      'PAYPAL',
      'ZEN',
    ]);
    expect(paymentMethodDetailsText('PAYPAL')).toContain('larambambo@gmail.com');
    expect(paymentMethodDetailsText('IRIS')).toContain('694 407 4660');
    expect(paymentMethodDetailsText('VIREMENT')).toContain('GR22 0140 1040 1040 0231 0027 911');
    expect(paymentMethodDetailsText('ZEN')).toContain('LT08 3130 0101 2199 6568');
    expect(ACCEPTED_PAYMENT_METHODS.every((method) => method.fields.length > 0)).toBe(true);
    expect(renderPaymentMethodDetailsHtml('IRIS')).toContain('data-copy="6944074660"');
    expect(renderPaymentMethodDetailsHtml('PAYPAL')).toContain('Copier');
  });

  it('accepts a payment proof image or PDF under 5 MB', () => {
    const png = new File([new Uint8Array(32)], 'preuve.png', { type: 'image/png' });
    const pdf = new File([new Uint8Array(32)], 'preuve.pdf', { type: 'application/pdf' });
    expect(() => validateProofFile(png)).not.toThrow();
    expect(() => validateProofFile(pdf)).not.toThrow();
  });

  it('rejects an oversized or unsupported payment proof', () => {
    const tooBig = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'preuve.png', { type: 'image/png' });
    const gif = new File([new Uint8Array(32)], 'preuve.gif', { type: 'image/gif' });
    expect(() => validateProofFile(tooBig)).toThrow(/5 Mo/);
    expect(() => validateProofFile(gif)).toThrow(/PNG, JPG, WebP ou PDF/);
  });

  it('creates a trackable baume order number', () => {
    const number = generateBaumeOrderNumber(new Date('2026-12-25T10:00:00'));
    expect(isBaumeOrderNumber(number)).toBe(true);
    expect(number.startsWith('CMD-BAU-20261225-')).toBe(true);
  });

  it('offers a choice between Baume François and Baume Leon', () => {
    expect(BAUME_PRODUCTS.map((product) => product.name)).toEqual(['Baume François', 'Baume Leon']);
    expect(baumeProductName('francois')).toBe('Baume François');
    expect(baumeProductName('leon')).toBe('Baume Leon');
  });

  it('opens the pickup restaurant in Google Maps', () => {
    expect(BAUME_PICKUP_PLACE).toContain('Restaurant Pakistanais');
    expect(BAUME_PICKUP_PLACE).toContain('Tenedou 4');
    expect(BAUME_PICKUP_MAPS_URL).toContain('google.com/maps');
    expect(decodeURIComponent(BAUME_PICKUP_MAPS_URL)).toContain('Platia Amerikis');
  });

  it('detects Cameroon MTN and Orange numbers with country and operator', () => {
    const mtn = detectNetwork('670123456');
    const orange = detectNetwork('+237655123456');
    expect(mtn?.country).toBe('Cameroun');
    expect(mtn?.mmName).toBe('MTN Mobile Money');
    expect(orange?.country).toBe('Cameroun');
    expect(orange?.mmName).toBe('Orange Money');
  });

  it('adds a sale to commissions and ignores a cancelled sale', () => {
    const rows = [
      row({ id: 'a', commission: 3, amount_eur: 100 }),
      row({
        id: 'b',
        receipt_number: 'BAU-20261225-0001',
        service_type: 'BAUME',
        amount_eur: 5,
        commission: 0,
        net_amount: 5,
      }),
      row({
        id: 'c',
        receipt_number: 'BAU-20261225-0002',
        service_type: 'BAUME',
        status: 'ANNULE',
        amount_eur: 10,
        commission: 0,
        net_amount: 10,
      }),
    ];
    expect(computeAccountingSummary(rows).commissionsTotalEur).toBe(8);
    expect(computeFinancialReport(rows).totals.commissionEur).toBe(8);
  });

  it('resolves the invoice linked to a public order number', () => {
    expect(isPublicOrderNumber('CMD-20261219-5288')).toBe(true);
    expect(isPublicOrderNumber('CMD-BAU-20261225-8687')).toBe(true);
    const history = [
      row({
        receipt_number: 'BAU-20261225-0003',
        service_type: 'BAUME',
        recipient_data: {
          form: { transactionNumber: 'CMD-BAU-20261225-8687' },
          breakdown: {},
          recipientDisplayName: 'Baume François × 1',
        },
      }),
    ];
    expect(resolveLinkedReceiptNumber('CMD-BAU-20261225-8687', null, history)).toBe(
      'BAU-20261225-0003'
    );
    expect(resolveLinkedReceiptNumber('CMD-20261219-5288', 'CET-20261225-0009', history)).toBe(
      'CET-20261225-0009'
    );
  });
});
