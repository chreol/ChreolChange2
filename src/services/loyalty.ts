import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { getStoredSessionToken } from '@/components/receipt/AdminAuthGate';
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
  referredBy: string | null;
  referralRewarded: boolean;
  canApplyReferral: boolean;
  cardBlocked: boolean;
  cardActive: boolean;
}

export interface LoyaltyAdminCard extends LoyaltyPublicCard {
  id: string;
  clientId: string | null;
  pointsBalance: number;
  euroValue: number;
  referredBy: string | null;
  referralRewarded: boolean;
  canApplyReferral: boolean;
  cardBlocked: boolean;
  cardActive: boolean;
  memberNumber: number | null;
  accountBlocked: boolean;
  accountActive: boolean;
  authProvider: string | null;
  orders: Array<Record<string, unknown>>;
  ledger: Array<{ kind: string; points: number; balance_after: number; note: string | null; created_at: string }>;
}

export interface LoyaltyAdminAccount {
  id: string;
  member_number: number;
  full_name: string;
  phone: string;
  email: string | null;
  is_blocked: boolean;
  is_active: boolean;
  admin_notes: string | null;
  auth_provider: string;
}

const REFERRAL_STORAGE = 'chreol_loyalty_ref';

async function callLoyalty<T>(body: Record<string, unknown>): Promise<T> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Connexion Supabase indisponible.');
  const { data, error } = await client.functions.invoke('loyalty', { body });
  if (error) throw new Error(`Service fidélité indisponible (${error.message}).`);
  const res = data as T & { error?: string };
  if (res?.error) throw new Error(res.error);
  return res;
}

function adminToken(): string {
  const token = getStoredSessionToken();
  if (!token) throw new Error('Session admin expirée. Reconnectez-vous.');
  return token;
}

export function rememberReferralCode(code: string): void {
  const normalized = parseLoyaltyQr(code) ?? code.trim().toUpperCase();
  if (!normalized) return;
  try {
    sessionStorage.setItem(REFERRAL_STORAGE, normalized);
    localStorage.setItem(REFERRAL_STORAGE, normalized);
  } catch {
    // Ignore storage errors
  }
}

export function readStoredReferralCode(): string {
  try {
    return (sessionStorage.getItem(REFERRAL_STORAGE) || localStorage.getItem(REFERRAL_STORAGE) || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

export function clearStoredReferralCode(): void {
  try {
    sessionStorage.removeItem(REFERRAL_STORAGE);
    localStorage.removeItem(REFERRAL_STORAGE);
  } catch {
    // Ignore storage errors
  }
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

export function referralShareLink(cardNumber: string): string {
  const url = new URL('client.html', window.location.href);
  url.search = `?ref=${encodeURIComponent(cardNumber)}`;
  url.hash = '';
  return url.toString();
}

async function decodeQrFromSource(source: ImageBitmap | HTMLVideoElement): Promise<string | null> {
  if (!('BarcodeDetector' in window)) return null;
  const detector = new (window as unknown as {
    BarcodeDetector: new (opts: { formats: string[] }) => {
      detect: (src: ImageBitmap | HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
    };
  }).BarcodeDetector({ formats: ['qr_code'] });
  const codes = await detector.detect(source);
  return parseLoyaltyQr(codes[0]?.rawValue ?? '');
}

export async function decodeLoyaltyQrFromFile(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  try {
    return await decodeQrFromSource(bitmap);
  } finally {
    bitmap.close();
  }
}

export async function decodeLoyaltyQrFromVideo(video: HTMLVideoElement): Promise<string | null> {
  return decodeQrFromSource(video);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image de carte illisible.'));
    img.src = src;
  });
}

async function renderLoyaltyCardCanvas(card: LoyaltyPublicCard): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = 1050;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponible.');

  ctx.fillStyle = '#171310';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#C59A4A';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);

  ctx.fillStyle = '#C59A4A';
  ctx.font = '700 28px Georgia, serif';
  ctx.fillText('CHREOL EMPIRE', 56, 86);
  ctx.font = '600 22px Arial, sans-serif';
  ctx.fillStyle = '#FAF6EE';
  ctx.fillText('Carte de fidélité', 56, 122);

  ctx.fillStyle = '#E8D8B8';
  ctx.font = '700 42px Consolas, monospace';
  ctx.fillText(card.cardNumber, 56, 200);

  ctx.fillStyle = '#FAF6EE';
  ctx.font = '600 28px Arial, sans-serif';
  ctx.fillText(`${card.firstName} ${card.lastName}`.trim() || card.fullName, 56, 270);

  ctx.font = '500 22px Arial, sans-serif';
  ctx.fillStyle = '#E8D8B8';
  ctx.fillText(`Téléphone : ${card.phone}`, 56, 330);
  ctx.fillText(`Email : ${card.email}`, 56, 370);
  ctx.fillText(`Inscription : ${new Date(card.registeredAt).toLocaleDateString('fr-FR')}`, 56, 410);
  ctx.font = '500 16px Arial, sans-serif';
  ctx.fillText('Le solde se consulte dans l’espace client.', 56, 560);

  const qr = await loadImage(await loyaltyQrDataUrl(card));
  ctx.fillStyle = '#FAF6EE';
  ctx.fillRect(760, 150, 230, 230);
  ctx.drawImage(qr, 770, 160, 210, 210);
  return canvas;
}

function triggerDownload(href: string, filename: string): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.click();
}

export async function downloadLoyaltyCard(card: LoyaltyPublicCard, format: 'jpg' | 'pdf'): Promise<void> {
  const canvas = await renderLoyaltyCardCanvas(card);
  const filename = `carte-fidelite-${card.cardNumber}`;
  if (format === 'jpg') {
    triggerDownload(canvas.toDataURL('image/jpeg', 0.92), `${filename}.jpg`);
    return;
  }
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [1050, 640] });
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, 1050, 640);
  pdf.save(`${filename}.pdf`);
}

export async function shareLoyaltyReferral(cardNumber: string): Promise<'shared' | 'copied'> {
  const url = referralShareLink(cardNumber);
  const text = `Rejoins CHREOL EMPIRE avec mon code de parrainage ${cardNumber} : ${url}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Parrainage CHREOL EMPIRE', text, url });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
    }
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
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

export async function applyLoyaltyReferral(input: {
  referralCode: string;
  clientId?: string;
  phone?: string;
  email?: string;
  cardNumber?: string;
}): Promise<void> {
  await callLoyalty({ action: 'apply_referral', ...input });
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

export async function adminSearchLoyalty(query: string): Promise<LoyaltyAdminCard[]> {
  const res = await callLoyalty<{ results: LoyaltyAdminCard[] }>({
    action: 'admin_search',
    query,
    token: adminToken(),
  });
  return res.results ?? [];
}

export async function adminListLoyalty(query = ''): Promise<{
  results: LoyaltyAdminCard[];
  accounts: LoyaltyAdminAccount[];
  accountsWithoutCard: LoyaltyAdminAccount[];
}> {
  return callLoyalty({ action: 'admin_list', query, token: adminToken() });
}

export async function adminGetLoyaltyCard(cardNumber: string): Promise<LoyaltyAdminCard> {
  const res = await callLoyalty<{ card: LoyaltyAdminCard }>({
    action: 'admin_get',
    cardNumber,
    token: adminToken(),
  });
  return res.card;
}

export async function adminAdjustLoyaltyPoints(input: {
  cardNumber: string;
  points: number;
  note?: string;
  bonus?: boolean;
}): Promise<LoyaltyAdminCard> {
  const res = await callLoyalty<{ card: LoyaltyAdminCard }>({
    action: input.bonus ? 'admin_bonus' : 'admin_adjust',
    cardNumber: input.cardNumber,
    points: input.points,
    note: input.note,
    token: adminToken(),
  });
  return res.card;
}

export async function adminUpdateLoyaltyCard(input: {
  cardNumber: string;
  fullName: string;
  phone: string;
  email: string;
}): Promise<LoyaltyAdminCard> {
  const res = await callLoyalty<{ card: LoyaltyAdminCard }>({
    action: 'admin_update',
    ...input,
    token: adminToken(),
  });
  return res.card;
}

export async function adminDeleteLoyaltyCard(cardNumber: string): Promise<void> {
  await callLoyalty({ action: 'admin_delete', cardNumber, token: adminToken() });
}

export async function adminAttachLoyaltyOrder(cardNumber: string, orderNumber: string): Promise<LoyaltyAdminCard | null> {
  const res = await callLoyalty<{ card: LoyaltyAdminCard | null }>({
    action: 'admin_attach',
    cardNumber,
    orderNumber,
    token: adminToken(),
  });
  return res.card;
}

export async function adminResendLoyaltyCard(cardNumber: string): Promise<void> {
  await callLoyalty({ action: 'admin_resend', cardNumber, token: adminToken() });
}

export async function adminSetLoyaltyCardBlocked(cardNumber: string, blocked: boolean): Promise<LoyaltyAdminCard> {
  const res = await callLoyalty<{ card: LoyaltyAdminCard }>({
    action: 'admin_set_blocked',
    cardNumber,
    blocked,
    token: adminToken(),
  });
  return res.card;
}

export async function adminSetLoyaltyCardActive(cardNumber: string, active: boolean): Promise<LoyaltyAdminCard> {
  const res = await callLoyalty<{ card: LoyaltyAdminCard }>({
    action: 'admin_set_active',
    cardNumber,
    active,
    token: adminToken(),
  });
  return res.card;
}

export async function adminSetLoyaltyCardStatus(
  cardNumber: string,
  status: 'ACTIF' | 'BLOQUE' | 'DESACTIVE'
): Promise<LoyaltyAdminCard> {
  const res = await callLoyalty<{ card: LoyaltyAdminCard }>({
    action: 'admin_set_card_status',
    cardNumber,
    status,
    token: adminToken(),
  });
  return res.card;
}

export async function adminUpdateLoyaltyAccount(input: {
  accountId: string;
  fullName: string;
  phone: string;
  email: string | null;
  adminNotes?: string | null;
}): Promise<LoyaltyAdminAccount> {
  const res = await callLoyalty<{ account: LoyaltyAdminAccount }>({
    action: 'admin_update_account',
    ...input,
    token: adminToken(),
  });
  return res.account;
}

export async function adminSetLoyaltyAccountBlocked(accountId: string, blocked: boolean): Promise<LoyaltyAdminAccount> {
  const res = await callLoyalty<{ account: LoyaltyAdminAccount }>({
    action: 'admin_set_account_blocked',
    accountId,
    blocked,
    token: adminToken(),
  });
  return res.account;
}

export async function adminSetLoyaltyAccountActive(accountId: string, active: boolean): Promise<LoyaltyAdminAccount> {
  const res = await callLoyalty<{ account: LoyaltyAdminAccount }>({
    action: 'admin_set_account_active',
    accountId,
    active,
    token: adminToken(),
  });
  return res.account;
}

export async function adminSetLoyaltyAccountStatus(
  accountId: string,
  status: 'ACTIF' | 'BLOQUE' | 'DESACTIVE'
): Promise<LoyaltyAdminAccount> {
  const res = await callLoyalty<{ account: LoyaltyAdminAccount }>({
    action: 'admin_set_account_status',
    accountId,
    status,
    token: adminToken(),
  });
  return res.account;
}

export async function adminDeleteLoyaltyAccount(accountId: string): Promise<void> {
  await callLoyalty({ action: 'admin_delete_account', accountId, token: adminToken() });
}
