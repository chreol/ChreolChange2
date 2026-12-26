import { Calculator, getCommission } from '@/services/calculator';
import { getSendRate } from '@/services/dailyRates';
import {
  BAUME_PICKUP_PLACE,
  baumeDeliveryFeeEur,
  baumeOrderTotalEur,
  baumeProductName,
  isBaumeProductId,
  normalizeBaumeQuantity,
  type BaumeFulfillment,
  type BaumeProductId,
} from '@/services/baumeSale';
import { calculateCommission, DEFAULT_EXCHANGE_RATE_FCFA } from '@/services/receiptCommission';
import { resolveReceiptServiceType } from '@/services/receiptAnalytics';
import type { ClientOrder } from '@/services/clientOrders';
import type { BaumeOrder } from '@/services/baumeOrders';
import type {
  ReceiptChannel,
  ReceiptFormData,
  ReceiptStatus,
  SupabaseReceiptRow,
} from '@/types/receipt';
import {
  isAcceptedPaymentMethod,
  paymentMethodDetailsText,
  type AcceptedPaymentMethod,
} from '@/components/PaymentMethods';

export interface ClientOrderEditInput {
  client_name: string;
  client_phone: string;
  client_email: string | null;
  country: string | null;
  operator_name: string | null;
  beneficiary_name: string | null;
  beneficiary_contact: string | null;
  amount_sent: number;
  notes: string | null;
  status: ClientOrder['status'];
}

export interface BaumeOrderEditInput {
  client_name: string;
  client_phone: string;
  client_email: string | null;
  product_id: BaumeProductId;
  quantity: number;
  fulfillment: BaumeFulfillment;
  delivery_address: string | null;
  payment_method: AcceptedPaymentMethod;
  notes: string | null;
  status: BaumeOrder['status'];
}

export interface ReceiptAdminEditInput {
  status: ReceiptStatus;
  senderName: string;
  senderPhone: string;
  amountEur: number;
  operatorName: string;
  operatorNote: string;
  recipientName: string;
  recipientContact: string;
}

export function recalculateClientOrderTotals(
  order: Pick<
    ClientOrder,
    | 'direction'
    | 'amount_sent'
    | 'commission_eur'
    | 'net_receive'
    | 'currency_receive'
    | 'actual_cost_eur'
  >,
  nextAmountSent: number
): {
  amount_sent: number;
  commission_eur: number;
  net_receive: number;
  margin_eur: number | null;
} {
  const amount = Number(nextAmountSent);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Le montant doit être supérieur à 0.');
  }

  const previousAmount = Number(order.amount_sent) || 0;
  const previousNet = Number(order.net_receive) || 0;
  let commission = Number(order.commission_eur) || 0;
  let netReceive = previousNet;

  if (order.direction === 'CFA_TO_EUR') {
    const calc = Calculator.calculate({ amount, direction: 'CFA_TO_EUR' });
    commission = getCommission(calc.amountReceived);
    netReceive = calc.amountReceived;
  } else {
    commission = getCommission(amount);
    const receiveCur = (order.currency_receive ?? '').toUpperCase();
    if (previousAmount > 0 && previousNet > 0) {
      const ratio = previousNet / previousAmount;
      netReceive =
        receiveCur === 'EUR'
          ? Number((amount * ratio).toFixed(2))
          : Math.round(amount * ratio);
    } else if (receiveCur === 'FCFA' || receiveCur === 'XAF' || receiveCur === 'XOF' || receiveCur === 'CFA') {
      netReceive = Math.round(amount * getSendRate());
    } else {
      netReceive = amount;
    }
  }

  const actualCost =
    typeof order.actual_cost_eur === 'number' && Number.isFinite(order.actual_cost_eur)
      ? Number(order.actual_cost_eur)
      : null;
  let margin: number | null = null;
  if (actualCost !== null) {
    const receiveCur = (order.currency_receive ?? '').toUpperCase();
    const netTheoreticalEur =
      (receiveCur === 'FCFA' || receiveCur === 'XAF' || receiveCur === 'XOF' || receiveCur === 'CFA') &&
      netReceive > 0
        ? Number((netReceive / getSendRate()).toFixed(2))
        : amount;
    margin = Number((netTheoreticalEur - actualCost).toFixed(2));
  }

  return {
    amount_sent: Number(amount.toFixed(2)),
    commission_eur: Number(commission.toFixed(2)),
    net_receive: netReceive,
    margin_eur: margin,
  };
}

export function buildClientOrderPatch(
  order: ClientOrder,
  input: ClientOrderEditInput
): Record<string, unknown> {
  const name = input.client_name.trim();
  const phone = input.client_phone.trim();
  if (!name || !phone) {
    throw new Error('Nom et téléphone du client obligatoires.');
  }

  const totals = recalculateClientOrderTotals(order, input.amount_sent);
  const email = input.client_email?.trim().toLowerCase() || null;

  return {
    client_name: name,
    client_phone: phone,
    client_email: email,
    country: input.country?.trim() || null,
    operator_name: input.operator_name?.trim() || null,
    beneficiary_name: input.beneficiary_name?.trim() || null,
    beneficiary_contact: input.beneficiary_contact?.trim() || null,
    amount_sent: totals.amount_sent,
    commission_eur: totals.commission_eur,
    net_receive: totals.net_receive,
    margin_eur: totals.margin_eur,
    notes: input.notes?.trim() || null,
    status: input.status,
    updated_at: new Date().toISOString(),
  };
}

export function buildBaumeOrderPatch(input: BaumeOrderEditInput): Record<string, unknown> {
  const name = input.client_name.trim();
  const phone = input.client_phone.trim();
  if (!name || phone.replace(/\D/g, '').length < 8) {
    throw new Error('Nom et WhatsApp valides obligatoires.');
  }
  if (!isBaumeProductId(input.product_id)) {
    throw new Error('Choisissez Baume François ou Baume Leon.');
  }
  if (!isAcceptedPaymentMethod(input.payment_method)) {
    throw new Error('Choisissez un mode de paiement accepté.');
  }

  const quantity = normalizeBaumeQuantity(input.quantity);
  const fulfillment = input.fulfillment;
  const email = input.client_email?.trim().toLowerCase() || null;
  const address = input.delivery_address?.trim() || null;

  if (fulfillment === 'LIVRAISON') {
    if (!address || address.length < 8) {
      throw new Error('Indiquez l’adresse de livraison.');
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Indiquez un email valide pour le suivi de la livraison.');
    }
  }

  return {
    client_name: name,
    client_phone: phone,
    client_email: email,
    product_id: input.product_id,
    product_name: baumeProductName(input.product_id),
    quantity,
    delivery_fee_eur: baumeDeliveryFeeEur(fulfillment),
    total_eur: baumeOrderTotalEur(quantity, fulfillment),
    fulfillment,
    delivery_address: fulfillment === 'LIVRAISON' ? address : null,
    pickup_place: fulfillment === 'RETRAIT' ? BAUME_PICKUP_PLACE : null,
    payment_method: input.payment_method,
    payment_details: paymentMethodDetailsText(input.payment_method),
    notes: input.notes?.trim() || null,
    status: input.status,
    updated_at: new Date().toISOString(),
  };
}

function recipientContactFromForm(form: ReceiptFormData | undefined, channel: ReceiptChannel): string {
  if (!form) return '';
  if (channel === 'paypal') return form.ppIdentifierValue ?? '';
  if (channel === 'virement') return form.virIban ?? '';
  return form.mmRecipientPhone ?? '';
}

function recipientNameFromForm(form: ReceiptFormData | undefined, channel: ReceiptChannel): string {
  if (!form) return '';
  if (channel === 'paypal') return form.ppRecipientName ?? '';
  if (channel === 'virement') return form.virRecipientName ?? '';
  return form.mmRecipientName ?? '';
}

export {
  formatBulkMutationMessage,
  runBulkMutations,
  type BulkMutationResult,
} from '@/services/adminBulkMutations';

export function receiptEditDefaults(row: SupabaseReceiptRow): ReceiptAdminEditInput {
  const form = row.recipient_data?.form;
  return {
    status: row.status,
    senderName: row.sender_name || form?.senderName || '',
    senderPhone: row.sender_phone || form?.senderPhone || '',
    amountEur: Number(row.amount_eur) || 0,
    operatorName: row.operator_name || form?.operatorName || '',
    operatorNote: form?.operatorNote ?? '',
    recipientName: row.recipient_data?.recipientDisplayName || recipientNameFromForm(form, row.canal),
    recipientContact: recipientContactFromForm(form, row.canal),
  };
}

export function buildReceiptAdminPatch(
  row: SupabaseReceiptRow,
  input: ReceiptAdminEditInput
): Record<string, unknown> {
  const amount = Number(input.amountEur);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Le montant de la facture doit être supérieur à 0.');
  }
  const senderPhone = input.senderPhone.trim();
  if (!senderPhone) {
    throw new Error('Le téléphone expéditeur est obligatoire.');
  }

  const serviceType = resolveReceiptServiceType(row);
  const zeroCommission = serviceType === 'BAUME' || serviceType === 'SORTIES';
  const form: ReceiptFormData = {
    ...(row.recipient_data?.form ?? ({} as ReceiptFormData)),
    senderName: input.senderName.trim(),
    senderPhone,
    amountEur: amount,
    status: input.status,
    statusChosen: true,
    operatorName: input.operatorName.trim() || row.operator_name,
    operatorNote: input.operatorNote.trim(),
  };

  if (row.canal === 'paypal') {
    form.ppRecipientName = input.recipientName.trim();
    form.ppIdentifierValue = input.recipientContact.trim();
  } else if (row.canal === 'virement') {
    form.virRecipientName = input.recipientName.trim();
    form.virIban = input.recipientContact.trim();
  } else {
    form.mmRecipientName = input.recipientName.trim();
    form.mmRecipientPhone = input.recipientContact.trim();
  }

  const existingBreakdown = row.recipient_data?.breakdown;
  const breakdown = calculateCommission({
    amountEur: amount,
    channel: row.canal,
    commissionManual: zeroCommission || Boolean(form.commissionManual) || serviceType === 'B2B',
    manualCommissionEur: zeroCommission
      ? 0
      : Number(form.manualCommissionEur ?? existingBreakdown?.appliedCommission ?? row.commission) || 0,
    commissionReason: form.commissionReason || existingBreakdown?.commissionReason || '',
    exchangeRate: form.exchangeRate || existingBreakdown?.exchangeRate || DEFAULT_EXCHANGE_RATE_FCFA,
    feesIncludedMode: form.feesIncludedMode,
  });

  if (zeroCommission) {
    breakdown.appliedCommission = 0;
    breakdown.calculatedCommission = 0;
    breakdown.netAmountEur = amount;
    breakdown.commissionManual = true;
  } else if (serviceType === 'MM_RETRAIT') {
    const commission = Number(row.commission) || breakdown.appliedCommission;
    breakdown.appliedCommission = commission;
    breakdown.netAmountEur = Math.max(0, Number((amount - commission).toFixed(2)));
  }

  const recipientDisplayName =
    input.recipientName.trim() ||
    row.recipient_data?.recipientDisplayName ||
    input.senderName.trim() ||
    'Bénéficiaire';

  return {
    status: input.status,
    sender_name: input.senderName.trim() || null,
    sender_phone: senderPhone,
    operator_name: form.operatorName,
    amount_eur: breakdown.amountEur,
    commission: breakdown.appliedCommission,
    net_amount: breakdown.netAmountEur,
    net_amount_fcfa: breakdown.netAmountFcfa,
    recipient_data: {
      form,
      breakdown,
      recipientDisplayName,
    },
  };
}
