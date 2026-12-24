import QRCode from 'qrcode';
import { getSupabaseClient } from '@/services/supabaseClient';

export interface LoyaltyPublicCard {
  cardNumber: string;
  registeredAt: string;
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string;
  email: string;
}

export interface LoyaltyBalance {
  card: LoyaltyPublicCard;
  pointsBalance: number;
  euroValue: number;
  ledger: Array<{ kind: string; points: number; balance_after: number; note: string | null; created_at: string }>;
}

async function callLoyalty<T>(body: Record<string, unknown>): Promise<T> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Connexion Supabase indisponible.');
  const { data, error } = await client.functions.invoke('loyalty', { body });
  if (error) throw new Error(`Service fidélité indisponible (${error.message}).`);
  const res = data as T & { error?: string };
  if (res?.error) throw new Error(res.error);
  return res;
}

export function loyaltyQrPayload(card: LoyaltyPublicCard): string {
  return JSON.stringify({
    carte: card.cardNumber,
    inscription: card.registeredAt,
    prenom: card.firstName,
    nom: card.lastName,
    telephone: card.phone,
    email: card.email,
  });
}

export async function loyaltyQrDataUrl(card: LoyaltyPublicCard): Promise<string> {
  return QRCode.toDataURL(loyaltyQrPayload(card), { margin: 1, width: 220, color: { dark: '#171310', light: '#FAF6EE' } });
}

export function parseLoyaltyQr(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  if (/^CHL-/i.test(text)) return text.toUpperCase();
  try {
    const parsed = JSON.parse(text) as { carte?: string; cardNumber?: string };
    const card = parsed.carte || parsed.cardNumber;
    return card ? card.toUpperCase() : null;
  } catch {
    return null;
  }
}

export async function ensureLoyaltyCard(input: {
  clientId?: string;
  fullName: string;
  phone: string;
  email: string;
  referralCode?: string;
}): Promise<{ card: LoyaltyPublicCard; pointsBalance: number }> {
  return callLoyalty({ action: 'ensure_card', ...input });
}

export async function lookupLoyaltyCard(cardNumber: string): Promise<LoyaltyPublicCard> {
  const res = await callLoyalty<{ card: LoyaltyPublicCard }>({ action: 'lookup_public', cardNumber });
  return res.card;
}

export async function fetchLoyaltyBalance(input: {
  clientId?: string;
  cardNumber?: string;
  phone?: string;
  email?: string;
}): Promise<LoyaltyBalance> {
  return callLoyalty({ action: 'get_balance', ...input });
}

export async function attachLoyaltyOrder(input: {
  orderNumber: string;
  cardNumber: string;
  phone?: string;
  email?: string;
  clientId?: string;
}): Promise<void> {
  await callLoyalty({ action: 'attach_order', ...input });
}

export async function claimLoyaltyOrders(input: {
  cardNumber?: string;
  phone: string;
  email: string;
  orderNumber?: string;
}): Promise<{ claimed: number; pointsBalance: number }> {
  return callLoyalty({ action: 'claim_orders', ...input });
}

export async function redeemLoyaltyEuros(input: {
  orderId: string;
  euros: number;
  clientId?: string;
  cardNumber?: string;
  phone?: string;
  email?: string;
}): Promise<{ pointsBalance: number; discountEur: number }> {
  return callLoyalty({ action: 'redeem', ...input });
}

export async function transferLoyaltyPoints(input: {
  fromCard: string;
  to: string;
  points: number;
  clientId?: string;
  phone?: string;
  email?: string;
}): Promise<{ pointsBalance: number }> {
  return callLoyalty({ action: 'transfer', ...input });
}

export async function recoverLoyaltyAccount(email: string): Promise<void> {
  await callLoyalty({ action: 'recover', email });
}

export async function creditLoyaltyForOrder(orderId: string): Promise<void> {
  await callLoyalty({ action: 'credit_status', orderId });
}

export async function adminSearchLoyalty(query: string): Promise<
  Array<LoyaltyPublicCard & { pointsBalance: number; orders: Array<Record<string, unknown>> }>
> {
  const res = await callLoyalty<{ results: Array<LoyaltyPublicCard & { pointsBalance: number; orders: Array<Record<string, unknown>> }> }>({
    action: 'admin_search',
    query,
  });
  return res.results ?? [];
}

export async function adminResendLoyaltyCard(cardNumber: string): Promise<void> {
  await callLoyalty({ action: 'admin_resend', cardNumber });
}
