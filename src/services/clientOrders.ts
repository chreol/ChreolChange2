import { getSupabaseClient } from '@/services/supabaseClient';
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
  const client = getSupabaseClient();
  if (!client) throw new Error('Connexion Supabase indisponible.');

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

  // Passer par l'Edge Function `client-order-notify` (`register_local`) pour
  // vérifier Cloudflare Turnstile et bloquer les inscriptions factices côté serveur.
  const { data: fnData, error: fnErr } = await client.functions.invoke('client-order-notify', {
    body: {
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
    },
  });

  if (!fnErr && fnData) {
    const res = fnData as { profile?: ClientProfile; error?: string };
    if (res.error) throw new Error(res.error);
    if (res.profile) {
      setStoredClientProfile(res.profile);
      return res.profile;
    }
  } else if (fnErr && /403|anti-robot|refusées|existe déjà/i.test(fnErr.message)) {
    throw new Error(fnErr.message);
  }

  const profileInsert = {
    full_name: input.fullName.trim(),
    phone,
    email,
    wants_email_updates: input.wantsEmailUpdates,
    auth_provider: 'local' as const,
    password_hash: passwordHash,
  };
  let { data, error } = await client
    .from('client_profiles')
    .insert({ ...profileInsert, phone_digits: phone.replace(/\D/g, '') })
    .select(PROFILE_COLUMNS)
    .single<ClientProfile>();
  if (error?.message?.includes('phone_digits')) {
    const retry = await client.from('client_profiles').insert(profileInsert).select(PROFILE_COLUMNS).single<ClientProfile>();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) {
    const msg = error?.message ?? '';
    if (msg.includes('relation') || msg.includes('does not exist')) {
      throw new Error(
        'La table client_profiles n’est pas encore créée dans Supabase (exécutez 007_client_orders.sql).'
      );
    }
    throw new Error(
      msg.includes('duplicate')
        ? 'Un compte existe déjà avec cet email.'
        : msg || 'Impossible de créer le compte.'
    );
  }

  setStoredClientProfile(data);

  // Notification Email + Telegram pour nouvel inscrit
  await client.functions
    .invoke('client-order-notify', {
      body: { action: 'notify_signup', clientId: data.id },
    })
    .catch(() => undefined);

  return data;
}

function phoneDigits(value: string): string {
  return value.replace(/\D/g, '');
}

function phoneLookupValues(identifier: string): string[] {
  const raw = identifier.trim();
  const digits = phoneDigits(raw);
  const values = new Set<string>([raw, digits, digits ? `+${digits}` : '']);
  if (digits && !digits.startsWith('237') && digits.length <= 10) {
    values.add(`237${digits}`);
    values.add(`+237${digits}`);
  }
  return [...values].filter(Boolean);
}

export async function loginLocalClientAccount(input: {
  identifier: string;
  password: string;
}): Promise<ClientProfile> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Connexion Supabase indisponible.');

  const idVal = input.identifier.trim();
  const passwordHash = await sha256Hex(input.password.trim());
  const columns = `${PROFILE_COLUMNS}, password_hash`;

  let data: (ClientProfile & { password_hash?: string | null }) | null = null;
  if (idVal.includes('@')) {
    const found = await client
      .from('client_profiles')
      .select(columns)
      .eq('email', idVal.toLowerCase())
      .limit(1)
      .maybeSingle<ClientProfile & { password_hash?: string | null }>();
    if (found.error) throw new Error(`Erreur connexion : ${found.error.message}`);
    data = found.data;
  } else {
    const digits = phoneDigits(idVal);
    const byDigits = await client
      .from('client_profiles')
      .select(columns)
      .eq('phone_digits', digits)
      .limit(1)
      .maybeSingle<ClientProfile & { password_hash?: string | null }>();
    if (!byDigits.error && byDigits.data) {
      data = byDigits.data;
    } else {
      const found = await client
        .from('client_profiles')
        .select(columns)
        .in('phone', phoneLookupValues(idVal))
        .limit(1)
        .maybeSingle<ClientProfile & { password_hash?: string | null }>();
      if (found.error) throw new Error(`Erreur connexion : ${found.error.message}`);
      data = found.data;
      if (!data && digits.length >= 8) {
        const listed = await client
          .from('client_profiles')
          .select(columns)
          .limit(500);
        if (listed.error) throw new Error(`Erreur connexion : ${listed.error.message}`);
        data =
          ((listed.data ?? []) as Array<ClientProfile & { password_hash?: string | null }>).find(
            (row) => phoneDigits(row.phone).endsWith(digits) || digits.endsWith(phoneDigits(row.phone))
          ) ?? null;
      }
    }
  }

  if (!data) {
    throw new Error('Compte introuvable (vérifiez votre téléphone ou email).');
  }
  const loginHold = accountHoldMessage(data);
  if (loginHold) {
    throw new Error(loginHold);
  }
  if (!data.password_hash) {
    throw new Error('Ce compte se connecte avec Google. Utilisez « Continuer avec Google ».');
  }
  if (data.password_hash !== passwordHash) {
    throw new Error('Mot de passe incorrect.');
  }

  const profile: ClientProfile = {
    id: data.id,
    member_number: data.member_number,
    email: data.email,
    full_name: data.full_name,
    phone: data.phone,
    avatar_url: data.avatar_url,
    auth_provider: data.auth_provider,
    wants_email_updates: data.wants_email_updates,
    is_blocked: data.is_blocked,
    is_active: data.is_active !== false,
    admin_notes: data.admin_notes,
    created_at: data.created_at,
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
  const client = getSupabaseClient();
  if (!client) throw new Error('Connexion Supabase indisponible.');

  const { data, error } = await client.functions.invoke('client-order-notify', {
    body: { action: 'google_auth', idToken, phone },
  });

  if (error) {
    throw new Error(
      `Service Google Auth indisponible (${error.message}). Vérifiez le déploiement de client-order-notify.`
    );
  }
  const res = data as {
    profile?: ClientProfile;
    needsPhone?: boolean;
    googlePreview?: { email: string; name: string; picture: string };
    error?: string;
  };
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
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase non configuré.');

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
  const client = getSupabaseClient();
  if (!client) return [];

  const { data, error } = await client
    .from('client_profiles')
    .select(PROFILE_COLUMNS)
    .order('member_number', { ascending: false })
    .limit(500);

  if (error || !data) return [];
  return data as ClientProfile[];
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
  const client = getSupabaseClient();
  if (!client) return 0;
  try {
    const { data, error } = await client.rpc('cleanup_expired_payment_proofs');
    if (error) return 0;
    return Number(data ?? 0);
  } catch {
    return 0;
  }
}

export async function uploadOrderPaymentProof(
  orderNumber: string,
  file: File
): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase non configuré.');
  validateProofFile(file);

  const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
  const safeExt = ['png', 'jpg', 'jpeg', 'webp', 'pdf'].includes(ext) ? ext : 'png';
  const path = `proofs/${orderNumber}-${Date.now()}.${safeExt}`;

  const { error: upErr } = await client.storage.from('receipts-files').upload(path, file, {
    contentType: file.type || 'image/png',
    upsert: true,
  });

  if (upErr) {
    throw new Error(`Upload preuve échoué : ${upErr.message}`);
  }

  await client
    .from('client_orders')
    .update({
      payment_proof_path: path,
      proof_expires_at: sevenDaysFromNowIso(),
      updated_at: new Date().toISOString(),
    })
    .eq('order_number', orderNumber);

  return path;
}

export async function getOrderProofSignedUrl(path: string): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client || !path) return null;
  const { data, error } = await client.storage.from('receipts-files').createSignedUrl(path, 600);
  if (error || !data) return null;
  return data.signedUrl;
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
  const client = getSupabaseClient();
  if (!client) throw new Error('Connexion Supabase indisponible.');

  const orderNumber = generateOrderNumber();

  const { data, error } = await client
    .from('client_orders')
    .insert({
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
    })
    .select('*')
    .single<ClientOrder>();

  if (error || !data) {
    throw new Error(`Création commande échouée : ${error?.message ?? 'Erreur'}`);
  }

  if (input.proofFile) {
    try {
      const path = await uploadOrderPaymentProof(orderNumber, input.proofFile);
      data.payment_proof_path = path;
    } catch {
      // Ne bloque pas la commande si l'upload preuve échoue
    }
  }

  await client.functions
    .invoke('client-order-notify', {
      body: { action: 'notify_order', orderId: data.id, eventType: 'created' },
    })
    .catch(() => undefined);

  return data;
}

export async function fetchClientOrdersByClientId(clientId: string): Promise<ClientOrder[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const { data, error } = await client
    .from('client_orders')
    .select('*')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error || !data) return [];
  return data as ClientOrder[];
}

export async function fetchOrderByNumber(orderNumber: string): Promise<ClientOrder | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const { data, error } = await client
    .from('client_orders')
    .select('*')
    .ilike('order_number', orderNumber.trim())
    .maybeSingle<ClientOrder>();

  if (error || !data) return null;
  return data;
}

export async function fetchAllClientOrders(): Promise<ClientOrder[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const { data, error } = await client
    .from('client_orders')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    throw new Error(`Chargement des commandes clients impossible : ${error.message}`);
  }
  return (data ?? []) as ClientOrder[];
}

export async function updateClientOrderStatus(
  orderId: string,
  status: ClientOrderStatus,
  linkedReceiptNumber?: string
): Promise<ClientOrder> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase non configuré.');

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
  await client.functions
    .invoke('client-order-notify', {
      body: { action: 'notify_order', orderId: data.id, eventType: 'status_updated', adminToken },
    })
    .catch(() => undefined);

  await client.functions.invoke('loyalty', { body: { action: 'credit_status', orderId: data.id } }).catch(() => undefined);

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
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase non configuré.');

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
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase non configuré.');

  const patch = buildClientOrderPatch(order, input);
  const data = await invokeAdminApi<ClientOrder>({
    action: 'update_order',
    id: order.id,
    patch,
  });

  if (input.status !== order.status) {
    const adminToken = getStoredSessionToken() ?? undefined;
    await client.functions
      .invoke('client-order-notify', {
        body: { action: 'notify_order', orderId: data.id, eventType: 'status_updated', adminToken },
      })
      .catch(() => undefined);
    await client.functions
      .invoke('loyalty', { body: { action: 'credit_status', orderId: data.id } })
      .catch(() => undefined);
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
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase non configuré.');

  const { error: insertErr } = await client.from('client_messages').insert({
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
  });

  if (insertErr) {
    throw new Error(`Enregistrement message échoué : ${insertErr.message}`);
  }

  const { data, error } = await client.functions.invoke('client-order-notify', {
    body: {
      action: 'notify_message',
      senderRole: 'client',
      messageType: 'TEXT',
      senderName: input.senderName.trim(),
      senderPhone: input.senderPhone.trim(),
      senderEmail: input.senderEmail?.trim() || undefined,
      memberNumber: input.memberNumber,
      subject: input.subject.trim(),
      message: input.message.trim(),
    },
  });

  if (error) throw new Error(error.message);
  const res = data as { emailSent?: boolean; telegramSent?: boolean; error?: string };
  if (res.error) throw new Error(res.error);
  return { emailSent: Boolean(res.emailSent), telegramSent: Boolean(res.telegramSent) };
}

export async function fetchAllClientMessages(): Promise<ClientMessage[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  void cleanupExpiredPaymentProofs();
  const { data, error } = await client
    .from('client_messages')
    .select('*')
    .order('created_at', { ascending: true })
    .limit(500);
  if (error || !data) return [];
  return data as ClientMessage[];
}

export async function fetchMessagesForClient(clientId: string): Promise<ClientMessage[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('client_messages')
    .select('*')
    .eq('client_id', clientId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error || !data) return [];
  return data as ClientMessage[];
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
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase non configuré.');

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
  await client.functions
    .invoke('client-order-notify', {
      body: {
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
      },
    })
    .catch(() => undefined);
}

export async function uploadChatPaymentProof(input: {
  clientId: string | null;
  memberNumber?: number;
  senderName: string;
  senderPhone: string;
  senderEmail?: string | null;
  file: File;
}): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase non configuré.');
  validateProofFile(input.file);

  const ext = input.file.name.split('.').pop()?.toLowerCase() || 'png';
  const safeExt = ['png', 'jpg', 'jpeg', 'webp', 'pdf'].includes(ext) ? ext : 'png';
  const path = `proofs/chat-${input.memberNumber ?? 'client'}-${Date.now()}.${safeExt}`;

  const { error: upErr } = await client.storage.from('receipts-files').upload(path, input.file, {
    contentType: input.file.type || 'image/png',
    upsert: true,
  });

  if (upErr) {
    throw new Error(`Upload preuve échoué : ${upErr.message}`);
  }

  const expiresAt = sevenDaysFromNowIso();
  const { error: insertErr } = await client.from('client_messages').insert({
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
  });

  if (insertErr) {
    throw new Error(`Enregistrement preuve échoué : ${insertErr.message}`);
  }

  await client.functions
    .invoke('client-order-notify', {
      body: {
        action: 'notify_message',
        senderRole: 'client',
        messageType: 'PROOF_SUBMITTED',
        senderName: input.senderName,
        senderPhone: input.senderPhone,
        senderEmail: input.senderEmail ?? undefined,
        memberNumber: input.memberNumber,
        subject: 'Preuve de paiement reçue via messagerie',
        message: `Le client a transmis sa preuve (${input.file.name}).`,
      },
    })
    .catch(() => undefined);

  return path;
}

export async function sendClientOrdersSummaryEmail(clientId: string): Promise<number> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase non configuré.');

  const { data, error } = await client.functions.invoke('client-order-notify', {
    body: { action: 'send_summary', clientId },
  });

  if (error) throw new Error(error.message);
  const res = data as { sent?: boolean; count?: number; error?: string };
  if (res.error) throw new Error(res.error);
  return res.count ?? 0;
}
