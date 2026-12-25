import { getSupabaseClient } from '@/services/supabaseClient';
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
  const client = getSupabaseClient();
  if (!client) throw new Error('Connexion Supabase indisponible.');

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

  const { data, error } = await client.from('baume_orders').insert(payload).select('*').single<BaumeOrder>();
  if (error || !data) {
    const msg = error?.message ?? 'Erreur';
    if (missingTableMessage(msg)) {
      throw new Error('La table baume_orders n’est pas encore créée dans Supabase (exécutez 016_baume_orders.sql).');
    }
    if (/payment_method|payment_details/i.test(msg)) {
      throw new Error('Les colonnes de paiement baume manquent dans Supabase (exécutez 017_baume_order_payment.sql).');
    }
    throw new Error(`Enregistrement de la commande baume échoué : ${msg}`);
  }

  await notifyBaumeOrder(data, 'created');
  return data;
}

export async function fetchBaumeOrderByNumber(orderNumber: string): Promise<BaumeOrder | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client
    .from('baume_orders')
    .select('*')
    .ilike('order_number', orderNumber.trim())
    .maybeSingle<BaumeOrder>();
  if (error || !data) return null;
  return data;
}

export async function fetchAllBaumeOrders(): Promise<BaumeOrder[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('baume_orders')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) {
    throw new Error(`Chargement des commandes baume impossible : ${error.message}`);
  }
  return (data ?? []) as BaumeOrder[];
}

export async function uploadBaumeOrderPaymentProof(orderNumber: string, file: File): Promise<BaumeOrder> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase non configuré.');
  validateProofFile(file);

  const existing = await fetchBaumeOrderByNumber(orderNumber);
  if (!existing) throw new Error('Commande baume introuvable.');

  const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
  const safeExt = ['png', 'jpg', 'jpeg', 'webp', 'pdf'].includes(ext) ? ext : 'png';
  const path = `proofs/${existing.order_number}-${Date.now()}.${safeExt}`;

  const { error: upErr } = await client.storage.from('receipts-files').upload(path, file, {
    contentType: file.type || 'image/png',
    upsert: true,
  });
  if (upErr) {
    throw new Error(`Upload preuve échoué : ${upErr.message}`);
  }

  const { data, error } = await client
    .from('baume_orders')
    .update({
      payment_proof_path: path,
      proof_expires_at: sevenDaysFromNowIso(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', existing.id)
    .select('*')
    .single<BaumeOrder>();

  if (error || !data) {
    const msg = error?.message ?? 'Erreur';
    if (/payment_proof_path|proof_expires_at/i.test(msg)) {
      throw new Error('Les colonnes de preuve baume manquent dans Supabase (exécutez 018_baume_order_payment_proof.sql).');
    }
    throw new Error(`Enregistrement de la preuve échoué : ${msg}`);
  }

  await notifyBaumeOrder(data, 'proof_submitted');
  return data;
}

export { getOrderProofSignedUrl };

export async function updateBaumeOrderStatus(orderId: string, status: BaumeOrderStatus): Promise<BaumeOrder> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase non configuré.');
  const { data, error } = await client
    .from('baume_orders')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', orderId)
    .select('*')
    .single<BaumeOrder>();
  if (error || !data) {
    throw new Error(`Mise à jour statut baume : ${error?.message ?? 'Erreur'}`);
  }
  await notifyBaumeOrder(data, 'status_updated');
  return data;
}

export async function updateBaumeOrder(
  orderId: string,
  input: BaumeOrderEditInput
): Promise<BaumeOrder> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase non configuré.');
  const patch = buildBaumeOrderPatch(input);
  const { data, error } = await client
    .from('baume_orders')
    .update(patch)
    .eq('id', orderId)
    .select('*')
    .single<BaumeOrder>();
  if (error || !data) {
    throw new Error(`Modification de la commande baume impossible : ${error?.message ?? 'Erreur'}`);
  }
  await notifyBaumeOrder(data, 'status_updated');
  return data;
}

export async function deleteBaumeOrder(orderId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase non configuré.');
  const { error } = await client.from('baume_orders').delete().eq('id', orderId);
  if (error) {
    throw new Error(`Suppression de la commande baume impossible : ${error.message}`);
  }
}

async function notifyBaumeOrder(
  order: BaumeOrder,
  eventType: 'created' | 'status_updated' | 'proof_submitted'
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  const dedicated = await client.functions
    .invoke('client-order-notify', {
      body: { action: 'notify_baume_order', orderId: order.id, eventType },
    })
    .catch(() => null);

  const dedicatedError =
    dedicated?.error?.message ||
    (dedicated?.data && typeof dedicated.data === 'object' && 'error' in dedicated.data
      ? String((dedicated.data as { error?: string }).error ?? '')
      : '');

  if (dedicated && !dedicated.error && !dedicatedError) return;

  const fulfillmentLabel =
    order.fulfillment === 'LIVRAISON'
      ? `Livraison 2 € · ${BAUME_DELIVERY_ZONE_TEXT} · ${order.delivery_address ?? ''}`
      : `Retrait sur place · ${order.pickup_place ?? BAUME_PICKUP_PLACE}`;

  await client.functions
    .invoke('client-order-notify', {
      body: {
        action: 'notify_message',
        senderRole: 'client',
        messageType: 'TEXT',
        senderName: order.client_name,
        senderPhone: order.client_phone,
        senderEmail: order.client_email ?? undefined,
        subject:
          eventType === 'created'
            ? `Commande baume ${order.order_number}`
            : eventType === 'proof_submitted'
              ? `Preuve de paiement baume ${order.order_number}`
              : `Suivi baume ${order.order_number} · ${BAUME_ORDER_STATUS_LABEL[order.status]}`,
        message: [
          `N° ${order.order_number}`,
          `${order.product_name} × ${order.quantity}`,
          `Total : ${Number(order.total_eur).toFixed(2)} €`,
          fulfillmentLabel,
          `Paiement : ${order.payment_details || order.payment_method}`,
          `Statut : ${BAUME_ORDER_STATUS_LABEL[order.status]}`,
          eventType === 'proof_submitted' ? 'Preuve de paiement jointe.' : '',
          `Suivi : baumes.html?order=${order.order_number}`,
        ]
          .filter(Boolean)
          .join('\n'),
      },
    })
    .catch(() => undefined);
}
