import { getStoredSessionToken } from '@/components/receipt/AdminAuthGate';
import {
  deleteChreolApi,
  getChreolApi,
  patchChreolApi,
  postChreolApi,
  uploadChreolStorageFile,
} from '@/services/chreolApi';
import { buildBaumeOrderPatch, type BaumeOrderEditInput } from '@/services/adminRecordMutations';
import { getDateKey } from '@/services/receiptStorage';
import {
  BAUME_DELIVERY_FEE_EUR,
  BAUME_DELIVERY_ZONE_TEXT,
  BAUME_PICKUP_PLACE,
  BAUME_UNIT_PRICE_EUR,
  baumeDeliveryAddressIssue,
  baumeOrderTotalEur,
  baumeProductName,
  isBaumeProductId,
  normalizeBaumeQuantity,
  type BaumeFulfillment,
  type BaumeProductId,
} from '@/services/baumeSale';
import {
  isAcceptedPaymentMethod,
  paymentMethodDetailsText,
  type AcceptedPaymentMethod,
} from '@/components/PaymentMethods';
import {
  getOrderProofSignedUrl,
  sevenDaysFromNowIso,
  validateProofFile,
} from '@/services/clientOrders';

export type BaumeOrderStatus = 'EN_ATTENTE' | 'EN_COURS' | 'ENVOYE' | 'PAYE' | 'ANNULE';

export interface BaumeOrder {
  id: string;
  order_number: string;
  client_name: string;
  client_phone: string;
  client_email: string | null;
  product_id: BaumeProductId;
  product_name: string;
  quantity: number;
  unit_price_eur: number;
  delivery_fee_eur: number;
  total_eur: number;
  fulfillment: BaumeFulfillment;
  delivery_address: string | null;
  pickup_place: string | null;
  payment_method: AcceptedPaymentMethod;
  payment_details: string | null;
  payment_proof_path: string | null;
  proof_expires_at?: string | null;
  linked_receipt_number?: string | null;
  status: BaumeOrderStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export const BAUME_ORDER_STATUS_LABEL: Record<BaumeOrderStatus, string> = {
  EN_ATTENTE: 'En attente',
  EN_COURS: 'En cours',
  ENVOYE: 'Envoyée / prête',
  PAYE: 'Payée',
  ANNULE: 'Annulée',
};

export function generateBaumeOrderNumber(date: Date = new Date()): string {
  const dateKey = getDateKey(date);
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `CMD-BAU-${dateKey}-${rand}`;
}

export function isBaumeOrderNumber(value: string): boolean {
  return /^CMD-BAU-\d{8}-\d{4}$/i.test(value.trim());
}

function missingTableMessage(message: string): boolean {
  return /baume_orders|does not exist|schema cache|relation/i.test(message);
}

export async function createBaumeOrder(input: {
  orderNumber?: string;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  productId: BaumeProductId;
  quantity: number;
  fulfillment: BaumeFulfillment;
  deliveryAddress?: string;
  paymentMethod: AcceptedPaymentMethod;
}): Promise<BaumeOrder> {
  const quantity = normalizeBaumeQuantity(input.quantity);
  const fulfillment = input.fulfillment;
  const email = input.clientEmail?.trim().toLowerCase() || null;
  const address = input.deliveryAddress?.trim() || null;

  if (!input.clientName.trim() || input.clientPhone.replace(/\D/g, '').length < 8) {
    throw new Error('Nom et WhatsApp valides obligatoires.');
  }
  if (!isBaumeProductId(input.productId)) {
    throw new Error('Choisissez Baume François ou Baume Leon.');
  }
  if (fulfillment === 'LIVRAISON') {
    const zoneIssue = baumeDeliveryAddressIssue(address ?? '');
    if (zoneIssue) {
      throw new Error(zoneIssue);
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Indiquez un email valide pour le suivi de la livraison.');
    }
  }
  if (!isAcceptedPaymentMethod(input.paymentMethod)) {
    throw new Error('Choisissez un mode de paiement accepté.');
  }

  const payload = {
    order_number: input.orderNumber?.trim() || generateBaumeOrderNumber(),
    client_name: input.clientName.trim(),
    client_phone: input.clientPhone.trim(),
    client_email: email,
    product_id: input.productId,
    product_name: baumeProductName(input.productId),
    quantity,
    unit_price_eur: BAUME_UNIT_PRICE_EUR,
    delivery_fee_eur: fulfillment === 'LIVRAISON' ? BAUME_DELIVERY_FEE_EUR : 0,
    total_eur: baumeOrderTotalEur(quantity, fulfillment),
    fulfillment,
    delivery_address: fulfillment === 'LIVRAISON' ? address : null,
    pickup_place: fulfillment === 'RETRAIT' ? BAUME_PICKUP_PLACE : null,
    payment_method: input.paymentMethod,
    payment_details: paymentMethodDetailsText(input.paymentMethod),
    status: 'EN_ATTENTE' as const,
  };

  const res = await postChreolApi<{ order?: BaumeOrder | null }>('/public/change/baume-orders', payload);
  const data = res?.order;
  if (!data) {
    throw new Error('Enregistrement de la commande baume échoué.');
  }

  await notifyBaumeOrder(data, 'created');
  return data;
}

export async function fetchBaumeOrderByNumber(orderNumber: string): Promise<BaumeOrder | null> {
  try {
    const res = await getChreolApi<{ order?: BaumeOrder | null }>(
      `/public/change/baume-orders?orderNumber=${encodeURIComponent(orderNumber.trim())}`
    );
    return res?.order ?? null;
  } catch {
    return null;
  }
}

export async function fetchAllBaumeOrders(): Promise<BaumeOrder[]> {
  const token = getStoredSessionToken();
  if (!token) return [];
  const res = await getChreolApi<{ orders?: BaumeOrder[] }>('/public/change/admin/baume-orders', {
    Authorization: `Bearer ${token}`,
  });
  return res?.orders ?? [];
}

export async function uploadBaumeOrderPaymentProof(orderNumber: string, file: File): Promise<BaumeOrder> {
  validateProofFile(file);

  const existing = await fetchBaumeOrderByNumber(orderNumber);
  if (!existing) throw new Error('Commande baume introuvable.');

  const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
  const safeExt = ['png', 'jpg', 'jpeg', 'webp', 'pdf'].includes(ext) ? ext : 'png';
  const path = `proofs/${existing.order_number}-${Date.now()}.${safeExt}`;

  await uploadChreolStorageFile(path, file);

  const res = await patchChreolApi<{ order?: BaumeOrder | null }>('/public/change/baume-orders', {
    id: existing.id,
    patch: {
      payment_proof_path: path,
      proof_expires_at: sevenDaysFromNowIso(),
      updated_at: new Date().toISOString(),
    },
  });
  const data = res?.order;
  if (!data) {
    throw new Error('Enregistrement de la preuve échoué.');
  }

  await notifyBaumeOrder(data, 'proof_submitted');
  return data;
}

export { getOrderProofSignedUrl };

export async function updateBaumeOrderStatus(orderId: string, status: BaumeOrderStatus): Promise<BaumeOrder> {
  const token = getStoredSessionToken();
  if (!token) throw new Error('Session administrateur expirée.');
  const res = await patchChreolApi<{ order?: BaumeOrder | null }>(
    '/public/change/admin/baume-orders',
    { id: orderId, patch: { status, updated_at: new Date().toISOString() } },
    { Authorization: `Bearer ${token}` }
  );
  if (!res?.order) throw new Error('Mise à jour statut baume échouée');
  await notifyBaumeOrder(res.order, 'status_updated');
  return res.order;
}

export async function updateBaumeOrder(
  orderId: string,
  input: BaumeOrderEditInput
): Promise<BaumeOrder> {
  const token = getStoredSessionToken();
  if (!token) throw new Error('Session administrateur expirée.');
  const patch = buildBaumeOrderPatch(input);
  const res = await patchChreolApi<{ order?: BaumeOrder | null }>(
    '/public/change/admin/baume-orders',
    { id: orderId, patch },
    { Authorization: `Bearer ${token}` }
  );
  if (!res?.order) throw new Error('Modification de la commande baume impossible');
  await notifyBaumeOrder(res.order, 'status_updated');
  return res.order;
}

export async function deleteBaumeOrder(orderId: string): Promise<void> {
  const token = getStoredSessionToken();
  if (!token) throw new Error('Session administrateur expirée.');
  await deleteChreolApi(`/public/change/admin/baume-orders?id=${encodeURIComponent(orderId)}`, {
    Authorization: `Bearer ${token}`,
  });
}

async function notifyBaumeOrder(
  order: BaumeOrder,
  eventType: 'created' | 'status_updated' | 'proof_submitted'
): Promise<void> {
  await postChreolApi('/public/change/notify', {
    action: 'notify_baume_order',
    orderId: order.id,
    eventType,
  }).catch(() => undefined);
}
