import {
  getChreolSignedUrl,
  postChreolApi,
  uploadChreolStorageFile,
} from '@/services/chreolApi';
import { getStoredSessionToken } from '@/components/receipt/AdminAuthGate';
import { invokeAdminApi } from '@/services/adminApi';
import { getSendRate } from '@/services/dailyRates';
import { getDateKey } from '@/services/receiptStorage';
import {
  buildClientOrderPatch,
  type ClientOrderEditInput,
} from '@/services/adminRecordMutations';

export type ClientOrderStatus =
  | 'EN_ATTENTE'
  | 'ENCAISSE'
  | 'EN_COURS'
  | 'ENVOYE'
  | 'PAYE'
  | 'ANNULE';

export type ClientOrderService = 'MM_ENVOI' | 'MM_RETRAIT' | 'VIREMENT' | 'PAYPAL';

export interface ClientProfile {
  id: string;
  member_number: number;
  email: string | null;
  full_name: string;
  phone: string;
  avatar_url: string | null;
  auth_provider: 'google' | 'local';
  wants_email_updates: boolean;
  is_blocked: boolean;
  is_active?: boolean;
  admin_notes?: string | null;
  created_at: string;
}

export interface ClientOrder {
  id: string;
  order_number: string;
  client_id: string | null;
  client_name: string;
  client_phone: string;
  client_email: string | null;
  direction: 'EUR_TO_CFA' | 'CFA_TO_EUR';
  service_type: ClientOrderService;
  country: string | null;
  operator_name: string | null;
  beneficiary_name: string | null;
  beneficiary_contact: string | null;
  amount_sent: number;
  currency_sent: string;
  commission_eur: number;
  net_receive: number;
  currency_receive: string;
  status: ClientOrderStatus;
  notes: string | null;
  payment_proof_path: string | null;
  proof_expires_at?: string | null;
  linked_receipt_number: string | null;
  actual_cost_eur?: number | null;
  margin_eur?: number | null;
  created_at: string;
  updated_at: string;
}

export interface ClientMessage {
  id: string;
  client_id: string | null;
  member_number: number | null;
  sender_name: string;
  sender_phone: string;
  sender_email: string | null;
  subject: string;
  message: string;
  sender_role: 'client' | 'admin';
  message_type: 'TEXT' | 'PROOF_REQUEST' | 'PROOF_SUBMITTED';
  proof_path: string | null;
  proof_expires_at: string | null;
  is_read_by_admin: boolean;
  is_read_by_client: boolean;
  status: 'NOUVEAU' | 'LU' | 'TRAITE';
  created_at: string;
}

const CLIENT_SESSION_KEY = 'chreol_client_profile_v1';

export const GOOGLE_CLIENT_ID =
  (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ||
  '685830532324-8o3i1op8l7ivbqqf4h1hms6ou8am0081.apps.googleusercontent.com';

export function getStoredClientProfile(): ClientProfile | null {
  try {
    const raw = localStorage.getItem(CLIENT_SESSION_KEY);
    if (!raw) return null;
    const profile = JSON.parse(raw) as ClientProfile;
    if (profile.is_blocked || profile.is_active === false) {
      setStoredClientProfile(null);
      return null;
    }
    return profile;
  } catch {
    return null;
  }
}

export function setStoredClientProfile(profile: ClientProfile | null): void {
  try {
    if (profile) {
      localStorage.setItem(CLIENT_SESSION_KEY, JSON.stringify(profile));
    } else {
      localStorage.removeItem(CLIENT_SESSION_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

const PROFILE_COLUMNS =
  'id, member_number, email, full_name, phone, avatar_url, auth_provider, wants_email_updates, is_blocked, is_active, admin_notes, created_at';

function accountHoldMessage(profile: { is_blocked?: boolean | null; is_active?: boolean | null }): string | null {
  if (profile.is_blocked) return 'Votre compte a été suspendu par l’administrateur. Contactez le support.';
  if (profile.is_active === false) return 'Votre compte a été désactivé par l’administrateur. Contactez le support.';
  return null;
}

export async function registerLocalClientAccount(input: {
  fullName: string;
  phone: string;
  email?: string;
  wantsEmailUpdates: boolean;
  password: string;
  turnstileToken?: string;
  challengeToken?: string;
  challengeAnswer?: string;
  honeypot?: string;
}): Promise<ClientProfile> {
  const phone = input.phone.trim();
  const email = input.email?.trim().toLowerCase() || null;

  if (!input.fullName.trim() || !phone) {
    throw new Error('Nom complet et numéro de téléphone obligatoires.');
  }
  if (input.wantsEmailUpdates && !email) {
    throw new Error('Adresse email obligatoire pour recevoir les notifications par email.');
  }
  if (input.password.trim().length < 4) {
    throw new Error('Mot de passe / code PIN : minimum 4 caractères.');
  }

  const passwordHash = await sha256Hex(input.password.trim());
  if (!email) {
    throw new Error('Adresse email obligatoire pour créer le compte et la carte de fidélité.');
  }

  try {
    const fnData = await postChreolApi<{ profile?: ClientProfile; error?: string }>(
      '/public/change/notify',
      {
        action: 'register_local',
        fullName: input.fullName.trim(),
        phone,
        email,
        wantsEmailUpdates: input.wantsEmailUpdates,
        passwordHash,
        turnstileToken: input.turnstileToken,
        challengeToken: input.challengeToken,
        challengeAnswer: input.challengeAnswer,
        honeypot: input.honeypot,
      }
    );
    if (fnData?.profile) {
      setStoredClientProfile(fnData.profile);
      return fnData.profile;
    }
  } catch (fnErr) {
    const msg = fnErr instanceof Error ? fnErr.message : '';
    if (/403|anti-robot|refusées|existe déjà/i.test(msg)) {
      throw new Error(msg);
    }
  }

  const profileInsert = {
    full_name: input.fullName.trim(),
    phone,
    email,
    wants_email_updates: input.wantsEmailUpdates,
    auth_provider: 'local' as const,
    password_hash: passwordHash,
  };
  const created = await postChreolApi<{ profile?: ClientProfile | null }>('/public/change/client', {
    action: 'register_local',
    payload: profileInsert,
  });
  const data = created?.profile;
  if (!data) {
    throw new Error('Impossible de créer le compte.');
  }

  setStoredClientProfile(data);

  await postChreolApi('/public/change/notify', {
    action: 'notify_signup',
    clientId: data.id,
  }).catch(() => undefined);

  return data;
}

export async function loginLocalClientAccount(input: {
  identifier: string;
  password: string;
}): Promise<ClientProfile> {
  const idVal = input.identifier.trim();
  const passwordHash = await sha256Hex(input.password.trim());

  const res = await postChreolApi<{ profile?: ClientProfile | null }>('/public/change/client', {
    action: 'login_local',
    identifier: idVal,
    passwordHash,
  });
  const data = res?.profile;
  if (!data) {
    throw new Error('Compte introuvable (vérifiez votre téléphone ou email).');
  }
  const loginHold = accountHoldMessage(data);
  if (loginHold) {
    throw new Error(loginHold);
  }
  const profile: ClientProfile = {
    ...data,
    is_active: data.is_active !== false,
  };
  setStoredClientProfile(profile);
  return profile;
}

export async function authenticateWithGoogleIdToken(
  idToken: string,
  phone?: string
): Promise<{
  profile?: ClientProfile;
  needsPhone?: boolean;
  googlePreview?: { email: string; name: string; picture: string };
}> {
  const res = await postChreolApi<{
    profile?: ClientProfile;
    needsPhone?: boolean;
    googlePreview?: { email: string; name: string; picture: string };
    error?: string;
  }>('/public/change/notify', { action: 'google_auth', idToken, phone });
  if (res.error) throw new Error(res.error);
  if (res.profile) {
    const googleHold = accountHoldMessage(res.profile);
    if (googleHold) {
      throw new Error(googleHold);
    }
    setStoredClientProfile(res.profile);
  }
  return res;
}

export async function updateClientAccountDetails(
  clientId: string,
  updates: {
    fullName?: string;
    phone?: string;
    email?: string | null;
    wantsEmailUpdates?: boolean;
    newPassword?: string;
    isBlocked?: boolean;
    isActive?: boolean;
    adminNotes?: string | null;
  }
): Promise<ClientProfile> {
  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (updates.fullName !== undefined) patch.full_name = updates.fullName.trim();
  if (updates.phone !== undefined) patch.phone = updates.phone.trim();
  if (updates.email !== undefined) patch.email = updates.email ? updates.email.trim().toLowerCase() : null;
  if (updates.wantsEmailUpdates !== undefined) patch.wants_email_updates = updates.wantsEmailUpdates;
  if (updates.isBlocked !== undefined) patch.is_blocked = updates.isBlocked;
  if (updates.isActive !== undefined) patch.is_active = updates.isActive;
  if (updates.adminNotes !== undefined) patch.admin_notes = updates.adminNotes;
  if (updates.newPassword && updates.newPassword.trim().length >= 4) {
    patch.password_hash = await sha256Hex(updates.newPassword.trim());
  }

  const data = await invokeAdminApi<ClientProfile>({
    action: 'update_client_profile',
    id: clientId,
    patch,
  });

  const current = getStoredClientProfile();
  if (current && current.id === data.id) {
    setStoredClientProfile(data);
  }
  return data;
}

export async function fetchAllClientProfiles(): Promise<ClientProfile[]> {
  const token = getStoredSessionToken();
  if (!token) return [];
  try {
    const res = await postChreolApi<{ profiles?: ClientProfile[] }>(
      '/public/change/admin/client',
      { action: 'list_all_profiles' },
      { Authorization: `Bearer ${token}` }
    );
    return res?.profiles ?? [];
  } catch {
    return [];
  }
}

export async function deleteClientProfile(clientId: string): Promise<void> {
  await invokeAdminApi({ action: 'delete_client_profile', id: clientId });
}

export function generateOrderNumber(): string {
  const now = new Date();
  const dateKey = getDateKey(now);
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `CMD-${dateKey}-${rand}`;
}

const ALLOWED_PROOF_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
const MAX_PROOF_BYTES = 5 * 1024 * 1024; // 5 Mo max

export function validateProofFile(file: File): void {
  if (file.size > MAX_PROOF_BYTES) {
    throw new Error('La preuve ne doit pas dépasser 5 Mo.');
  }
  if (file.type && !ALLOWED_PROOF_MIMES.includes(file.type)) {
    throw new Error('Format non autorisé (PNG, JPG, WebP ou PDF uniquement).');
  }
}

export function sevenDaysFromNowIso(): string {
  return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
}

export async function cleanupExpiredPaymentProofs(): Promise<number> {
  return 0;
}

export async function uploadOrderPaymentProof(
  orderNumber: string,
  file: File
): Promise<string> {
  validateProofFile(file);

  const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
  const safeExt = ['png', 'jpg', 'jpeg', 'webp', 'pdf'].includes(ext) ? ext : 'png';
  const path = `proofs/${orderNumber}-${Date.now()}.${safeExt}`;

  await uploadChreolStorageFile(path, file);

  await postChreolApi('/public/change/client', {
    action: 'attach_order_proof',
    orderNumber,
    payload: {
      payment_proof_path: path,
      proof_expires_at: sevenDaysFromNowIso(),
      updated_at: new Date().toISOString(),
    },
  });

  return path;
}

export async function getOrderProofSignedUrl(path: string): Promise<string | null> {
  if (!path) return null;
  try {
    const url = await getChreolSignedUrl(path, 600);
    return url || null;
  } catch {
    return null;
  }
}

export async function createClientOrder(input: {
  clientId?: string | null;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  direction: 'EUR_TO_CFA' | 'CFA_TO_EUR';
  serviceType: ClientOrderService;
  country?: string;
  operatorName?: string;
  beneficiaryName?: string;
  beneficiaryContact?: string;
  amountSent: number;
  currencySent: string;
  commissionEur: number;
  netReceive: number;
  currencyReceive: string;
  notes?: string;
  proofFile?: File | null;
}): Promise<ClientOrder> {
  const orderNumber = generateOrderNumber();

  const res = await postChreolApi<{ order?: ClientOrder | null }>('/public/change/client', {
    action: 'insert',
    payload: {
      order_number: orderNumber,
      client_id: input.clientId ?? null,
      client_name: input.clientName.trim(),
      client_phone: input.clientPhone.trim(),
      client_email: input.clientEmail?.trim() || null,
      direction: input.direction,
      service_type: input.serviceType,
      country: input.country?.trim() || null,
      operator_name: input.operatorName?.trim() || null,
      beneficiary_name: input.beneficiaryName?.trim() || null,
      beneficiary_contact: input.beneficiaryContact?.trim() || null,
      amount_sent: input.amountSent,
      currency_sent: input.currencySent,
      commission_eur: input.commissionEur,
      net_receive: input.netReceive,
      currency_receive: input.currencyReceive,
      status: 'EN_ATTENTE',
      notes: input.notes?.trim() || null,
    },
  });
  const data = res?.order;
  if (!data) {
    throw new Error('Création commande échouée.');
  }

  if (input.proofFile) {
    try {
      const path = await uploadOrderPaymentProof(orderNumber, input.proofFile);
      data.payment_proof_path = path;
    } catch {
      // Ne bloque pas la commande si l'upload preuve échoue
    }
  }

  await postChreolApi('/public/change/notify', {
    action: 'notify_order',
    orderId: data.id,
    eventType: 'created',
  }).catch(() => undefined);

  return data;
}

export async function fetchClientOrdersByClientId(clientId: string): Promise<ClientOrder[]> {
  try {
    const res = await postChreolApi<{ orders?: ClientOrder[] }>('/public/change/client', {
      action: 'list_by_client',
      clientId,
    });
    return res?.orders ?? [];
  } catch {
    return [];
  }
}

export async function fetchOrderByNumber(orderNumber: string): Promise<ClientOrder | null> {
  try {
    const res = await postChreolApi<{ order?: ClientOrder | null }>('/public/change/client', {
      action: 'get_order_by_number',
      orderNumber: orderNumber.trim(),
    });
    return res?.order ?? null;
  } catch {
    return null;
  }
}

export async function fetchAllClientOrders(): Promise<ClientOrder[]> {
  const token = getStoredSessionToken();
  if (!token) return [];
  const res = await postChreolApi<{ orders?: ClientOrder[] }>(
    '/public/change/admin/client',
    { action: 'list_all_orders' },
    { Authorization: `Bearer ${token}` }
  );
  return res?.orders ?? [];
}

export async function updateClientOrderStatus(
  orderId: string,
  status: ClientOrderStatus,
  linkedReceiptNumber?: string
): Promise<ClientOrder> {

  const patch: Record<string, unknown> = {
    status,
    updated_at: new Date().toISOString(),
  };
  if (linkedReceiptNumber) {
    patch.linked_receipt_number = linkedReceiptNumber;
  }

  const data = await invokeAdminApi<ClientOrder>({
    action: 'update_order_status',
    id: orderId,
    patch,
  });

  const adminToken = getStoredSessionToken() ?? undefined;
  await postChreolApi('/public/change/notify', {
    action: 'notify_order',
    orderId: data.id,
    eventType: 'status_updated',
    adminToken,
  }).catch(() => undefined);

  await postChreolApi('/public/change/loyalty', {
    action: 'credit_status',
    orderId: data.id,
  }).catch(() => undefined);

  return data;
}

/**
 * Calcule le net théorique EUR, la marge (net théorique - montant déboursé)
 * et le gain total (commission + marge) pour une commande client.
 */
export function computeOrderMarginAndGain(
  order: Pick<ClientOrder, 'amount_sent' | 'currency_sent' | 'commission_eur' | 'net_receive' | 'currency_receive'>,
  actualCostEur: number
): { netTheoreticalEur: number; marginEur: number; totalGainEur: number } {
  const commission = Number(order.commission_eur) || 0;
  const curRecv = (order.currency_receive ?? '').toUpperCase();
  const netTheoreticalEur =
    (curRecv === 'FCFA' || curRecv === 'XAF' || curRecv === 'XOF') && Number(order.net_receive) > 0
      ? Number((Number(order.net_receive) / getSendRate()).toFixed(2))
      : Number(order.amount_sent) || 0;

  const marginEur = Number((netTheoreticalEur - actualCostEur).toFixed(2));
  const totalGainEur = Number((commission + marginEur).toFixed(2));
  return { netTheoreticalEur, marginEur, totalGainEur };
}

/**
 * Enregistre le montant déboursé réel (€) et la marge dégagée sur une commande client.
 */
export async function updateClientOrderDisbursed(
  order: ClientOrder,
  actualCostEur: number | null
): Promise<ClientOrder> {
  const cleanCost =
    typeof actualCostEur === 'number' && Number.isFinite(actualCostEur) && actualCostEur >= 0
      ? Number(actualCostEur.toFixed(2))
      : null;

  const marginEur =
    cleanCost !== null ? computeOrderMarginAndGain(order, cleanCost).marginEur : 0;

  const data = await invokeAdminApi<ClientOrder>({
    action: 'update_order_disbursed',
    id: order.id,
    patch: {
      actual_cost_eur: cleanCost,
      margin_eur: marginEur,
      updated_at: new Date().toISOString(),
    },
  });

  return data;
}

export async function updateClientOrder(
  order: ClientOrder,
  input: ClientOrderEditInput
): Promise<ClientOrder> {
  const patch = buildClientOrderPatch(order, input);
  const data = await invokeAdminApi<ClientOrder>({
    action: 'update_order',
    id: order.id,
    patch,
  });

  if (input.status !== order.status) {
    const adminToken = getStoredSessionToken() ?? undefined;
    await postChreolApi('/public/change/notify', {
      action: 'notify_order',
      orderId: data.id,
      eventType: 'status_updated',
      adminToken,
    }).catch(() => undefined);
    await postChreolApi('/public/change/loyalty', {
      action: 'credit_status',
      orderId: data.id,
    }).catch(() => undefined);
  }

  return data;
}

export async function deleteClientOrder(orderId: string): Promise<void> {
  await invokeAdminApi({ action: 'delete_order', id: orderId });
}

export async function sendClientInternalMessage(input: {
  clientId?: string | null;
  memberNumber?: number;
  senderName: string;
  senderPhone: string;
  senderEmail?: string;
  subject: string;
  message: string;
}): Promise<{ emailSent: boolean; telegramSent: boolean }> {
  await postChreolApi('/public/change/client', {
    action: 'insert_message',
    payload: {
      client_id: input.clientId ?? null,
      member_number: input.memberNumber ?? null,
      sender_name: input.senderName.trim(),
      sender_phone: input.senderPhone.trim(),
      sender_email: input.senderEmail?.trim() || null,
      subject: input.subject.trim(),
      message: input.message.trim(),
      sender_role: 'client',
      message_type: 'TEXT',
      is_read_by_admin: false,
      is_read_by_client: true,
    },
  });

  const res = await postChreolApi<{ emailSent?: boolean; telegramSent?: boolean; error?: string }>(
    '/public/change/notify',
    {
      action: 'notify_message',
      senderRole: 'client',
      messageType: 'TEXT',
      senderName: input.senderName.trim(),
      senderPhone: input.senderPhone.trim(),
      senderEmail: input.senderEmail?.trim() || undefined,
      memberNumber: input.memberNumber,
      subject: input.subject.trim(),
      message: input.message.trim(),
    }
  );
  return { emailSent: Boolean(res?.emailSent), telegramSent: Boolean(res?.telegramSent) };
}

export async function fetchAllClientMessages(): Promise<ClientMessage[]> {
  const token = getStoredSessionToken();
  if (!token) return [];
  try {
    const res = await postChreolApi<{ messages?: ClientMessage[] }>(
      '/public/change/admin/client',
      { action: 'list_all_messages' },
      { Authorization: `Bearer ${token}` }
    );
    return res?.messages ?? [];
  } catch {
    return [];
  }
}

export async function fetchMessagesForClient(clientId: string): Promise<ClientMessage[]> {
  try {
    const res = await postChreolApi<{ messages?: ClientMessage[] }>('/public/change/client', {
      action: 'list_messages',
      clientId,
    });
    return res?.messages ?? [];
  } catch {
    return [];
  }
}

export async function markThreadReadByAdmin(
  clientId: string | null,
  senderPhone: string
): Promise<void> {
  await invokeAdminApi({
    action: 'mark_thread_read',
    clientId,
    senderPhone,
  }).catch(() => undefined);
}

export async function sendAdminChatReply(input: {
  clientId: string | null;
  memberNumber: number | null;
  recipientName: string;
  recipientPhone: string;
  recipientEmail: string | null;
  message: string;
  messageType?: 'TEXT' | 'PROOF_REQUEST';
}): Promise<void> {
  const msgType = input.messageType ?? 'TEXT';
  await invokeAdminApi({
    action: 'insert_admin_message',
    payload: {
      client_id: input.clientId,
      member_number: input.memberNumber,
      sender_name: input.recipientName,
      sender_phone: input.recipientPhone,
      sender_email: input.recipientEmail,
      subject:
        msgType === 'PROOF_REQUEST'
          ? 'Demande de preuve de paiement'
          : 'Réponse Support CHREOL EMPIRE',
      message: input.message.trim(),
      sender_role: 'admin',
      message_type: msgType,
      is_read_by_admin: true,
      is_read_by_client: false,
      status: 'TRAITE',
    },
  });

  const adminToken = getStoredSessionToken() ?? undefined;
  await postChreolApi('/public/change/notify', {
    action: 'notify_message',
    adminToken,
    senderRole: 'admin',
    messageType: msgType,
    senderName: input.recipientName,
    senderPhone: input.recipientPhone,
    senderEmail: input.recipientEmail ?? undefined,
    memberNumber: input.memberNumber ?? undefined,
    subject:
      msgType === 'PROOF_REQUEST'
        ? 'Demande de preuve de paiement'
        : 'Réponse Support CHREOL EMPIRE',
    message: input.message.trim(),
  }).catch(() => undefined);
}

export async function uploadChatPaymentProof(input: {
  clientId: string | null;
  memberNumber?: number;
  senderName: string;
  senderPhone: string;
  senderEmail?: string | null;
  file: File;
}): Promise<string> {
  validateProofFile(input.file);

  const ext = input.file.name.split('.').pop()?.toLowerCase() || 'png';
  const safeExt = ['png', 'jpg', 'jpeg', 'webp', 'pdf'].includes(ext) ? ext : 'png';
  const path = `proofs/chat-${input.memberNumber ?? 'client'}-${Date.now()}.${safeExt}`;

  await uploadChreolStorageFile(path, input.file);

  const expiresAt = sevenDaysFromNowIso();
  await postChreolApi('/public/change/client', {
    action: 'insert_message',
    payload: {
      client_id: input.clientId,
      member_number: input.memberNumber ?? null,
      sender_name: input.senderName,
      sender_phone: input.senderPhone,
      sender_email: input.senderEmail ?? null,
      subject: 'Preuve de paiement transmise',
      message: `Preuve de paiement envoyée (${input.file.name}). Suppression automatique dans 7 jours.`,
      sender_role: 'client',
      message_type: 'PROOF_SUBMITTED',
      proof_path: path,
      proof_expires_at: expiresAt,
      is_read_by_admin: false,
      is_read_by_client: true,
      status: 'NOUVEAU',
    },
  });

  await postChreolApi('/public/change/notify', {
    action: 'notify_message',
    senderRole: 'client',
    messageType: 'PROOF_SUBMITTED',
    senderName: input.senderName,
    senderPhone: input.senderPhone,
    senderEmail: input.senderEmail ?? undefined,
    memberNumber: input.memberNumber,
    subject: 'Preuve de paiement reçue via messagerie',
    message: `Le client a transmis sa preuve (${input.file.name}).`,
  }).catch(() => undefined);

  return path;
}

export async function sendClientOrdersSummaryEmail(clientId: string): Promise<number> {
  const res = await postChreolApi<{ sent?: boolean; count?: number; error?: string }>(
    '/public/change/notify',
    { action: 'send_summary', clientId }
  );
  return res?.count ?? 0;
}
