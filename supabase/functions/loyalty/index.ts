// Fidélité CHREOL EMPIRE : cartes, points, parrainage, ristourne.
// Les crédits et débits passent uniquement par cette fonction.

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { detailTable, escEmail, premiumEmail } from '../_shared/premiumEmail.ts';
import {
  ensureLoyaltyCard,
  findLoyaltyCard,
  loyaltyAccountHoldReason,
  loyaltyCardHoldReason,
  loyaltyDigits,
  type LoyaltyCardRow,
} from '../_shared/loyaltyCard.ts';
import { buildLoyaltyWelcomeEmail, buildPointsStateEmail } from '../_shared/loyaltyEmail.ts';
import { loyaltyQrDataUrl } from '../_shared/loyaltyQr.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const POINTS_PER_EURO = 100;
const REFERRAL_POINTS = 25;
const REFERRAL_MIN_EUR = 50;
const TRANSFER_LIMIT_PER_MONTH = 3;
const CLAIM_MAX_AGE_DAYS = 30;

type CardRow = LoyaltyCardRow;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function digits(value: string): string {
  return loyaltyDigits(value);
}

function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { firstName: parts[0] ?? '', lastName: '' };
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
}

function publicCard(card: CardRow) {
  return {
    cardNumber: card.card_number,
    registeredAt: card.created_at,
    firstName: card.first_name,
    lastName: card.last_name,
    fullName: card.full_name,
    phone: card.phone,
    email: card.email,
  };
}

function sentEur(order: { amount_sent: number; currency_sent: string; direction: string }): number {
  const amount = Number(order.amount_sent) || 0;
  if ((order.currency_sent || 'EUR').toUpperCase() === 'EUR') return amount;
  const rate = order.direction === 'CFA_TO_EUR' ? 660 : 650;
  return amount / rate;
}

async function sendEmail(to: string, name: string, subject: string, html: string): Promise<void> {
  const key = Deno.env.get('BREVO_API_KEY');
  if (!key || !to) return;
  const senderEmail = (Deno.env.get('BREVO_SENDER_EMAIL') ?? 'no-reply@chreolempire.com').trim();
  await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'CHREOL EMPIRE TRANSFERT', email: senderEmail },
      to: [{ email: to, name }],
      subject,
      htmlContent: html,
    }),
  }).catch(() => undefined);
}

async function sendCardEmail(supabase: SupabaseClient, card: CardRow, reminder = false): Promise<void> {
  const qrSrc = await loyaltyQrDataUrl(card);
  let memberNumber: number | null = null;
  if (card.client_id) {
    const { data: profile } = await supabase
      .from('client_profiles')
      .select('member_number')
      .eq('id', card.client_id)
      .maybeSingle<{ member_number: number }>();
    memberNumber = profile?.member_number ?? null;
  }
  await sendEmail(
    card.email,
    card.full_name,
    reminder ? `Rappel de votre carte fidélité ${card.card_number}` : `Bienvenue, votre carte fidélité ${card.card_number}`,
    buildLoyaltyWelcomeEmail({ card, qrSrc, memberNumber, reminder })
  );
}

async function addLedger(
  supabase: SupabaseClient,
  card: CardRow,
  kind: string,
  points: number,
  note: string,
  orderId?: string | null
): Promise<CardRow> {
  const next = card.points_balance + points;
  if (next < 0) throw new Error('Solde de points insuffisant.');
  const { data, error } = await supabase
    .from('loyalty_cards')
    .update({ points_balance: next, updated_at: new Date().toISOString() })
    .eq('id', card.id)
    .eq('points_balance', card.points_balance)
    .select('*')
    .single<CardRow>();
  if (error || !data) throw new Error('Mise à jour du solde impossible.');
  await supabase.from('loyalty_ledger').insert({
    card_id: card.id,
    order_id: orderId ?? null,
    kind,
    points,
    balance_after: next,
    note,
  });
  if (points !== 0) {
    try {
      await sendEmail(
        data.email,
        data.full_name,
        `Solde fidélité ${data.card_number} : ${data.points_balance} points`,
        buildPointsStateEmail({
          card: data,
          kind,
          points,
          previousBalance: card.points_balance,
          note,
        })
      );
    } catch {
      // Le solde est déjà enregistré. L'échec d'email ne doit pas annuler le mouvement.
    }
  }
  return data;
}

async function findCard(
  supabase: SupabaseClient,
  input: { cardNumber?: string; phone?: string; email?: string; clientId?: string }
): Promise<CardRow | null> {
  return findLoyaltyCard(supabase, input);
}

function cardHoldReason(card: CardRow): string | null {
  return loyaltyCardHoldReason(card);
}

async function accountHoldReason(supabase: SupabaseClient, clientId: string | null | undefined): Promise<string | null> {
  if (!clientId) return null;
  const { data } = await supabase
    .from('client_profiles')
    .select('is_blocked, is_active')
    .eq('id', clientId)
    .maybeSingle<{ is_blocked: boolean; is_active: boolean | null }>();
  return loyaltyAccountHoldReason(data);
}

async function fullHoldReason(supabase: SupabaseClient, card: CardRow): Promise<string | null> {
  return cardHoldReason(card) ?? (await accountHoldReason(supabase, card.client_id));
}

function loyaltyStatusFlags(status: string): { is_blocked: boolean; is_active: boolean } | null {
  if (status === 'ACTIF') return { is_blocked: false, is_active: true };
  if (status === 'BLOQUE') return { is_blocked: true, is_active: true };
  if (status === 'DESACTIVE') return { is_blocked: false, is_active: false };
  return null;
}

function adminAccountPayload(profile: {
  id: string;
  member_number: number;
  full_name: string;
  phone: string;
  email: string | null;
  is_blocked: boolean;
  is_active?: boolean | null;
  admin_notes?: string | null;
  auth_provider: string;
}) {
  return {
    id: profile.id,
    member_number: profile.member_number,
    full_name: profile.full_name,
    phone: profile.phone,
    email: profile.email,
    is_blocked: Boolean(profile.is_blocked),
    is_active: profile.is_active !== false,
    admin_notes: profile.admin_notes ?? null,
    auth_provider: profile.auth_provider,
  };
}

function ownerMatches(card: CardRow, phone?: string, email?: string): boolean {
  const phoneOk = phone ? digits(phone) === card.phone_digits || digits(phone).endsWith(card.phone_digits) || card.phone_digits.endsWith(digits(phone)) : false;
  const emailOk = email ? email.trim().toLowerCase() === card.email : false;
  return phoneOk || emailOk;
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function requireAdmin(supabase: SupabaseClient, token: unknown): Promise<boolean> {
  const raw = String(token ?? '').trim();
  if (!raw) return false;
  const tokenHash = await sha256Hex(raw);
  const { data } = await supabase
    .from('admin_sessions')
    .select('id')
    .eq('token_hash', tokenHash)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();
  return Boolean(data);
}

function normalizeReferralCode(raw: string | undefined): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  if (/^CHL-/i.test(text)) return text.toUpperCase();
  try {
    const parsed = JSON.parse(text) as { carte?: string; cardNumber?: string };
    return String(parsed.carte || parsed.cardNumber || '').trim().toUpperCase();
  } catch {
    return text.toUpperCase();
  }
}

async function applyReferral(
  supabase: SupabaseClient,
  card: CardRow,
  referralCode: string | undefined
): Promise<CardRow> {
  const code = normalizeReferralCode(referralCode);
  if (!code) return card;
  const hold = await fullHoldReason(supabase, card);
  if (hold) throw new Error(hold);
  if (card.referred_by || card.referral_rewarded) {
    throw new Error('Un code de parrainage est déjà enregistré sur cette carte.');
  }
  const referrer = await findCard(supabase, { cardNumber: code });
  if (!referrer) throw new Error('Code de parrainage introuvable.');
  if (
    referrer.id === card.id ||
    referrer.email === card.email ||
    referrer.phone_digits === card.phone_digits ||
    (referrer.client_id && card.client_id && referrer.client_id === card.client_id)
  ) {
    throw new Error('Vous ne pouvez pas utiliser votre propre carte comme parrain.');
  }
  const { data, error } = await supabase
    .from('loyalty_cards')
    .update({
      referred_by: referrer.id,
      referral_applied_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', card.id)
    .is('referred_by', null)
    .eq('referral_rewarded', false)
    .select('*')
    .single<CardRow>();
  if (error || !data) throw new Error('Ce code de parrainage est déjà utilisé sur cette carte.');
  return data;
}

async function ensureCard(
  supabase: SupabaseClient,
  input: {
    clientId?: string;
    fullName: string;
    phone: string;
    email: string;
    referralCode?: string;
  }
): Promise<CardRow> {
  const accountHold = await accountHoldReason(supabase, input.clientId);
  if (accountHold) throw new Error(accountHold);
  const referralCode = normalizeReferralCode(input.referralCode);
  if (referralCode) {
    const referrer = await findCard(supabase, { cardNumber: referralCode });
    if (!referrer) throw new Error('Code de parrainage introuvable.');
    if (referrer.email === input.email.trim().toLowerCase() || referrer.phone_digits === digits(input.phone)) {
      throw new Error('Vous ne pouvez pas utiliser votre propre carte comme parrain.');
    }
  }
  const ensured = await ensureLoyaltyCard(supabase, input);
  let card = ensured.card;
  if (referralCode && !card.referred_by && !card.referral_rewarded) {
    card = await applyReferral(supabase, card, referralCode);
  }
  if (ensured.created) {
    try {
      await sendCardEmail(supabase, card);
    } catch {
      // La carte est créée. L'email de bienvenue ne doit pas bloquer l'inscription.
    }
  }
  return card;
}

async function creditPaidOrder(supabase: SupabaseClient, orderId: string): Promise<void> {
  const { data: order } = await supabase.from('client_orders').select('*').eq('id', orderId).maybeSingle();
  if (!order) return;

  if (order.status === 'ANNULE' && order.loyalty_points_spent > 0 && order.loyalty_card_id) {
    const card = await findCard(supabase, { clientId: undefined });
    const { data: spentCard } = await supabase.from('loyalty_cards').select('*').eq('id', order.loyalty_card_id).maybeSingle<CardRow>();
    if (spentCard) {
      await addLedger(supabase, spentCard, 'REFUND', order.loyalty_points_spent, `Annulation ${order.order_number}`, order.id);
      await supabase.from('client_orders').update({ loyalty_points_spent: 0, loyalty_discount_eur: 0 }).eq('id', order.id);
    }
    void card;
    return;
  }

  if (order.status !== 'PAYE' || order.loyalty_credited_at || !order.loyalty_card_id) return;

  const { data: card } = await supabase.from('loyalty_cards').select('*').eq('id', order.loyalty_card_id).maybeSingle<CardRow>();
  if (!card) return;
  if (await fullHoldReason(supabase, card)) return;

  const points = Math.floor(sentEur(order));
  if (points > 0) {
    await addLedger(supabase, card, 'EARN', points, `Transfert payé ${order.order_number}`, order.id);
  }
  await supabase
    .from('client_orders')
    .update({ loyalty_points_earned: points, loyalty_credited_at: new Date().toISOString() })
    .eq('id', order.id);

  const current = await findCard(supabase, { cardNumber: card.card_number });
  if (current?.referred_by && !current.referral_rewarded && sentEur(order) >= REFERRAL_MIN_EUR) {
    const { data: already } = await supabase
      .from('loyalty_ledger')
      .select('id')
      .eq('card_id', current.referred_by)
      .eq('kind', 'REFERRAL')
      .eq('order_id', order.id)
      .maybeSingle();
    if (already) {
      await supabase.from('loyalty_cards').update({ referral_rewarded: true }).eq('id', current.id);
      return;
    }
    const { data: referrer } = await supabase.from('loyalty_cards').select('*').eq('id', current.referred_by).maybeSingle<CardRow>();
    if (referrer && !(await fullHoldReason(supabase, referrer))) {
      const { error: rewardErr } = await supabase
        .from('loyalty_cards')
        .update({ referral_rewarded: true, updated_at: new Date().toISOString() })
        .eq('id', current.id)
        .eq('referral_rewarded', false)
        .select('id')
        .maybeSingle();
      if (!rewardErr) {
        await addLedger(supabase, referrer, 'REFERRAL', REFERRAL_POINTS, `Parrainage ${current.card_number}`, order.id);
      }
    }
  }
}

async function adminCardPayload(supabase: SupabaseClient, card: CardRow) {
  let referredBy: string | null = null;
  if (card.referred_by) {
    const { data: referrer } = await supabase
      .from('loyalty_cards')
      .select('card_number')
      .eq('id', card.referred_by)
      .maybeSingle<{ card_number: string }>();
    referredBy = referrer?.card_number ?? null;
  }
  const [{ data: orders }, { data: ledger }, profileRes] = await Promise.all([
    supabase
      .from('client_orders')
      .select('id, order_number, status, amount_sent, currency_sent, commission_eur, created_at, loyalty_points_earned, loyalty_card_id')
      .eq('loyalty_card_id', card.id)
      .order('created_at', { ascending: false })
      .limit(30),
    supabase
      .from('loyalty_ledger')
      .select('kind, points, balance_after, note, created_at')
      .eq('card_id', card.id)
      .order('created_at', { ascending: false })
      .limit(40),
    card.client_id
      ? supabase
          .from('client_profiles')
          .select('id, member_number, full_name, phone, email, is_blocked, is_active, admin_notes, auth_provider')
          .eq('id', card.client_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const profile = profileRes.data as {
    id: string;
    member_number: number;
    full_name: string;
    phone: string;
    email: string | null;
    is_blocked: boolean;
    is_active?: boolean | null;
    admin_notes?: string | null;
    auth_provider: string;
  } | null;
  return {
    ...publicCard(card),
    id: card.id,
    clientId: card.client_id,
    pointsBalance: card.points_balance,
    euroValue: card.points_balance / POINTS_PER_EURO,
    referredBy,
    referralRewarded: card.referral_rewarded,
    canApplyReferral: !card.referred_by && !card.referral_rewarded,
    cardBlocked: Boolean(card.is_blocked),
    cardActive: card.is_active !== false,
    memberNumber: profile?.member_number ?? null,
    accountBlocked: profile?.is_blocked ?? false,
    accountActive: profile ? profile.is_active !== false : true,
    authProvider: profile?.auth_provider ?? null,
    orders: orders ?? [],
    ledger: ledger ?? [],
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) return json({ error: 'Configuration Supabase manquante.' }, 500);
    const supabase = createClient(url, key);
    const body = await req.json();
    const action = String(body.action ?? '');

    if (action === 'ensure_card') {
      if (!body.fullName || !body.phone || !body.email) return json({ error: 'Nom, téléphone et email obligatoires.' }, 400);
      const card = await ensureCard(supabase, body);
      const ensureHold = await fullHoldReason(supabase, card);
      if (ensureHold) return json({ error: ensureHold }, 403);
      return json({ card: publicCard(card), pointsBalance: card.points_balance });
    }

    if (action === 'lookup_public') {
      const card = await findCard(supabase, { cardNumber: body.cardNumber });
      if (!card) return json({ error: 'Carte introuvable.' }, 404);
      return json({ card: publicCard(card) });
    }

    if (action === 'get_balance') {
      const card = await findCard(supabase, body);
      if (!card || (!body.clientId && !ownerMatches(card, body.phone, body.email))) {
        return json({ error: 'Carte introuvable pour ces informations.' }, 404);
      }
      if (body.clientId && card.client_id && card.client_id !== body.clientId) {
        return json({ error: 'Cette carte appartient à un autre compte.' }, 403);
      }
      const { data: ledger } = await supabase
        .from('loyalty_ledger')
        .select('kind, points, balance_after, note, created_at')
        .eq('card_id', card.id)
        .order('created_at', { ascending: false })
        .limit(30);
      let referredBy: string | null = null;
      if (card.referred_by) {
        const { data: referrer } = await supabase
          .from('loyalty_cards')
          .select('card_number')
          .eq('id', card.referred_by)
          .maybeSingle<{ card_number: string }>();
        referredBy = referrer?.card_number ?? null;
      }
      return json({
        card: publicCard(card),
        pointsBalance: card.points_balance,
        euroValue: card.points_balance / POINTS_PER_EURO,
        ledger: ledger ?? [],
        referredBy,
        referralRewarded: card.referral_rewarded,
        canApplyReferral: !card.referred_by && !card.referral_rewarded && !(await fullHoldReason(supabase, card)),
        cardBlocked: Boolean(card.is_blocked),
        cardActive: card.is_active !== false,
      });
    }

    if (action === 'apply_referral') {
      const card = await findCard(supabase, body);
      if (!card || (!body.clientId && !ownerMatches(card, body.phone, body.email))) {
        return json({ error: 'Carte introuvable pour ces informations.' }, 404);
      }
      if (body.clientId && card.client_id && card.client_id !== body.clientId) {
        return json({ error: 'Cette carte appartient à un autre compte.' }, 403);
      }
      const hold = await fullHoldReason(supabase, card);
      if (hold) return json({ error: hold }, 403);
      const updated = await applyReferral(supabase, card, String(body.referralCode ?? ''));
      return json({
        ok: true,
        card: publicCard(updated),
        canApplyReferral: false,
        referredBy: normalizeReferralCode(String(body.referralCode ?? '')),
      });
    }

    if (action === 'attach_order') {
      const card = await findCard(supabase, { cardNumber: body.cardNumber, phone: body.phone, email: body.email, clientId: body.clientId });
      if (!card) return json({ error: 'Carte introuvable.' }, 404);
      if (!body.clientId && !ownerMatches(card, body.phone, body.email)) {
        return json({ error: 'Téléphone ou email différent de la carte.' }, 403);
      }
      const attachHold = await fullHoldReason(supabase, card);
      if (attachHold) return json({ error: attachHold }, 403);
      const { data: order } = await supabase
        .from('client_orders')
        .select('*')
        .eq('order_number', String(body.orderNumber ?? '').trim())
        .maybeSingle();
      if (!order) return json({ error: 'Commande introuvable.' }, 404);
      if (order.loyalty_credited_at) return json({ error: 'Les points de cette commande sont déjà attribués.' }, 409);
      if (order.loyalty_card_id && order.loyalty_card_id !== card.id) {
        return json({ error: 'Cette commande est déjà rattachée à une autre carte.' }, 409);
      }
      await supabase.from('client_orders').update({ loyalty_card_id: card.id }).eq('id', order.id);
      if (order.status === 'PAYE') await creditPaidOrder(supabase, order.id);
      return json({ ok: true, card: publicCard(card) });
    }

    if (action === 'claim_orders') {
      const card = await findCard(supabase, body);
      if (!card || !ownerMatches(card, body.phone, body.email)) return json({ error: 'Identité non reconnue pour cette carte.' }, 403);
      const claimHold = await fullHoldReason(supabase, card);
      if (claimHold) return json({ error: claimHold }, 403);
      const since = new Date(Date.now() - CLAIM_MAX_AGE_DAYS * 86400000).toISOString();
      let query = supabase
        .from('client_orders')
        .select('*')
        .eq('status', 'PAYE')
        .gte('created_at', since)
        .is('loyalty_credited_at', null);
      if (body.orderNumber) query = query.eq('order_number', String(body.orderNumber).trim());
      const { data: orders } = await query.limit(50);
      const matched = (orders ?? []).filter((order) => {
        const samePhone = digits(order.client_phone) === card.phone_digits;
        const sameEmail = (order.client_email ?? '').toLowerCase() === card.email;
        return samePhone || sameEmail;
      });
      for (const order of matched) {
        if (order.loyalty_card_id && order.loyalty_card_id !== card.id) continue;
        await supabase.from('client_orders').update({ loyalty_card_id: card.id }).eq('id', order.id);
        await creditPaidOrder(supabase, order.id);
      }
      const refreshed = await findCard(supabase, { cardNumber: card.card_number });
      return json({ claimed: matched.length, pointsBalance: refreshed?.points_balance ?? card.points_balance });
    }

    if (action === 'redeem') {
      const card = await findCard(supabase, body);
      if (!card || (!body.clientId && !ownerMatches(card, body.phone, body.email))) {
        return json({ error: 'Carte introuvable.' }, 404);
      }
      const redeemHold = await fullHoldReason(supabase, card);
      if (redeemHold) return json({ error: redeemHold }, 403);
      const euros = Math.floor(Number(body.euros) || 0);
      if (euros <= 0) return json({ error: 'Indiquez un montant en euros entiers.' }, 400);
      const { data: order } = await supabase.from('client_orders').select('*').eq('id', body.orderId).maybeSingle();
      if (!order) return json({ error: 'Commande introuvable.' }, 404);
      if (euros > Number(order.commission_eur)) return json({ error: 'La ristourne ne peut pas dépasser les frais.' }, 400);
      const points = euros * POINTS_PER_EURO;
      const updated = await addLedger(supabase, card, 'REDEEM', -points, `Frais offerts ${euros} € sur ${order.order_number}`, order.id);
      await supabase
        .from('client_orders')
        .update({
          loyalty_card_id: card.id,
          loyalty_discount_eur: euros,
          loyalty_points_spent: points,
          commission_eur: Number(order.commission_eur) - euros,
        })
        .eq('id', order.id);
      return json({ pointsBalance: updated.points_balance, discountEur: euros });
    }

    if (action === 'transfer') {
      const from = await findCard(supabase, { cardNumber: body.fromCard, clientId: body.clientId, phone: body.phone, email: body.email });
      if (!from || (!body.clientId && !ownerMatches(from, body.phone, body.email))) return json({ error: 'Carte source introuvable.' }, 404);
      const fromHold = await fullHoldReason(supabase, from);
      if (fromHold) return json({ error: fromHold }, 403);
      const points = Math.floor(Number(body.points) || 0);
      if (points < POINTS_PER_EURO || points % POINTS_PER_EURO !== 0) {
        return json({ error: 'Le transfert se fait par palier de 100 points.' }, 400);
      }
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      const { count } = await supabase
        .from('loyalty_ledger')
        .select('id', { count: 'exact', head: true })
        .eq('card_id', from.id)
        .eq('kind', 'TRANSFER_OUT')
        .gte('created_at', monthStart.toISOString());
      if ((count ?? 0) >= TRANSFER_LIMIT_PER_MONTH) return json({ error: 'Limite de 3 transferts de points ce mois-ci.' }, 429);
      const to = await findCard(supabase, {
        cardNumber: body.to,
        phone: body.to,
        email: body.to,
      });
      if (!to) return json({ error: 'Destinataire introuvable.' }, 404);
      if (to.id === from.id) return json({ error: 'Choisissez une autre carte.' }, 400);
      const toHold = await fullHoldReason(supabase, to);
      if (toHold) return json({ error: 'La carte destinataire est bloquée ou désactivée.' }, 403);
      const updatedFrom = await addLedger(supabase, from, 'TRANSFER_OUT', -points, `Transfert vers ${to.card_number}`);
      await addLedger(supabase, to, 'TRANSFER_IN', points, `Transfert depuis ${from.card_number}`);
      return json({ pointsBalance: updatedFrom.points_balance });
    }

    if (action === 'recover') {
      const email = String(body.email ?? '').trim().toLowerCase();
      if (!email) return json({ error: 'Email obligatoire.' }, 400);
      const card = await findCard(supabase, { email });
      const { data: profile } = await supabase.from('client_profiles').select('full_name, phone, email, member_number').eq('email', email).maybeSingle();
      if (!card && !profile) return json({ error: 'Aucun compte ni carte pour cet email.' }, 404);
      const name = card?.full_name ?? profile?.full_name ?? '';
      await sendEmail(
        email,
        name,
        'Vos informations CHREOL EMPIRE',
        premiumEmail({
          title: 'Vos informations CHREOL EMPIRE',
          preheader: 'Voici les informations retrouvées pour votre compte.',
          kicker: 'Récupération de compte',
          heading: 'Vos informations ont été retrouvées',
          introHtml: `Bonjour <strong>${escEmail(name)}</strong>, voici les éléments associés à cet email. Le solde de points se consulte uniquement dans l’espace client.`,
          bodyHtml: detailTable([
            ...(profile
              ? [
                  { label: 'Compte', value: `#${escEmail(profile.member_number)}`, emphasize: true },
                  { label: 'Téléphone', value: escEmail(profile.phone) },
                ]
              : []),
            ...(card
              ? [
                  { label: 'Carte', value: escEmail(card.card_number), emphasize: true },
                  { label: 'Inscription', value: escEmail(new Date(card.created_at).toLocaleDateString('fr-FR')) },
                ]
              : []),
          ]),
          cta: { href: 'https://send.chreolempire.com/client', label: 'Ouvrir mon espace client' },
        })
      );
      return json({ ok: true });
    }

    if (action === 'credit_status') {
      if (!body.orderId) return json({ error: 'orderId requis.' }, 400);
      await creditPaidOrder(supabase, body.orderId);
      return json({ ok: true });
    }

    if (action === 'admin_search' || action === 'admin_list' || action === 'admin_get' || action === 'admin_adjust' || action === 'admin_bonus' || action === 'admin_update' || action === 'admin_delete' || action === 'admin_attach' || action === 'admin_resend' || action === 'admin_scan' || action === 'admin_set_blocked' || action === 'admin_set_active' || action === 'admin_set_card_status' || action === 'admin_update_account' || action === 'admin_set_account_blocked' || action === 'admin_set_account_active' || action === 'admin_set_account_status' || action === 'admin_delete_account') {
      if (!(await requireAdmin(supabase, body.token))) {
        return json({ error: 'Session admin invalide.' }, 401);
      }
    }

    if (action === 'admin_list' || action === 'admin_search') {
      const q = String(body.query ?? '').trim();
      if (action === 'admin_search' && q.length < 2) return json({ error: 'Recherche trop courte.' }, 400);
      let cardQuery = supabase.from('loyalty_cards').select('*').order('created_at', { ascending: false }).limit(120);
      if (q.length >= 2) {
        const like = `%${q}%`;
        cardQuery = cardQuery.or(`card_number.ilike.${like},full_name.ilike.${like},email.ilike.${like},phone.ilike.${like},phone_digits.ilike.${like}`);
      }
      const [{ data: cards }, { data: profiles }] = await Promise.all([
        cardQuery,
        supabase
          .from('client_profiles')
          .select('id, member_number, full_name, phone, email, is_blocked, is_active, admin_notes, auth_provider, created_at')
          .order('member_number', { ascending: false })
          .limit(200),
      ]);
      const results = [];
      for (const card of (cards ?? []) as CardRow[]) {
        results.push(await adminCardPayload(supabase, card));
      }
      const cardClientIds = new Set(results.map((row) => row.clientId).filter(Boolean));
      const cardEmails = new Set(results.map((row) => row.email));
      const accounts = ((profiles ?? []) as Array<{
        id: string;
        member_number: number;
        full_name: string;
        phone: string;
        email: string | null;
        is_blocked: boolean;
        is_active?: boolean | null;
        admin_notes?: string | null;
        auth_provider: string;
      }>)
        .filter((profile) => {
          if (q.length < 2) return true;
          const hay = `#${profile.member_number} ${profile.full_name} ${profile.phone} ${profile.email ?? ''}`.toLowerCase();
          return hay.includes(q.toLowerCase());
        })
        .map((profile) => adminAccountPayload(profile));
      const accountsWithoutCard = accounts.filter((profile) => {
        if (cardClientIds.has(profile.id)) return false;
        if (profile.email && cardEmails.has(profile.email.toLowerCase())) return false;
        return true;
      });
      return json({ results, accounts, accountsWithoutCard });
    }

    if (action === 'admin_get' || action === 'admin_scan') {
      const cardNumber = normalizeReferralCode(String(body.cardNumber ?? body.query ?? ''));
      const card = await findCard(supabase, {
        cardNumber: cardNumber || undefined,
        phone: body.phone,
        email: body.email,
        clientId: body.clientId,
      });
      if (!card) return json({ error: 'Carte introuvable.' }, 404);
      return json({ card: await adminCardPayload(supabase, card) });
    }

    if (action === 'admin_adjust' || action === 'admin_bonus') {
      const card = await findCard(supabase, { cardNumber: body.cardNumber });
      if (!card) return json({ error: 'Carte introuvable.' }, 404);
      const points = Math.trunc(Number(body.points) || 0);
      if (action === 'admin_bonus' && points <= 0) return json({ error: 'Le bonus doit être un nombre positif de points.' }, 400);
      if (action === 'admin_adjust' && points === 0) return json({ error: 'Indiquez un nombre de points à ajouter ou à retirer.' }, 400);
      const note = String(body.note ?? '').trim() || (action === 'admin_bonus' ? 'Bonus admin' : 'Ajustement admin');
      const updated = await addLedger(supabase, card, action === 'admin_bonus' ? 'BONUS' : 'ADJUST', points, note);
      return json({ card: await adminCardPayload(supabase, updated) });
    }

    if (action === 'admin_update') {
      const card = await findCard(supabase, { cardNumber: body.cardNumber });
      if (!card) return json({ error: 'Carte introuvable.' }, 404);
      const fullName = String(body.fullName ?? card.full_name).trim();
      const phone = String(body.phone ?? card.phone).trim();
      const email = String(body.email ?? card.email).trim().toLowerCase();
      if (!fullName || !phone || !email) return json({ error: 'Nom, téléphone et email obligatoires.' }, 400);
      const emailOwner = await findCard(supabase, { email });
      const phoneOwner = await findCard(supabase, { phone });
      if (emailOwner && emailOwner.id !== card.id) return json({ error: 'Cet email est déjà utilisé par une autre carte.' }, 409);
      if (phoneOwner && phoneOwner.id !== card.id) return json({ error: 'Ce téléphone est déjà utilisé par une autre carte.' }, 409);
      const names = splitName(fullName);
      const { data, error } = await supabase
        .from('loyalty_cards')
        .update({
          full_name: fullName,
          first_name: names.firstName,
          last_name: names.lastName,
          phone,
          phone_digits: digits(phone),
          email,
          updated_at: new Date().toISOString(),
        })
        .eq('id', card.id)
        .select('*')
        .single<CardRow>();
      if (error || !data) return json({ error: error?.message ?? 'Modification impossible.' }, 500);
      return json({ card: await adminCardPayload(supabase, data) });
    }

    if (action === 'admin_delete') {
      const card = await findCard(supabase, { cardNumber: body.cardNumber });
      if (!card) return json({ error: 'Carte introuvable.' }, 404);
      const { error } = await supabase.from('loyalty_cards').delete().eq('id', card.id);
      if (error) return json({ error: error.message }, 500);
      return json({ ok: true });
    }

    if (action === 'admin_set_blocked' || action === 'admin_set_active') {
      const card = await findCard(supabase, { cardNumber: body.cardNumber });
      if (!card) return json({ error: 'Carte introuvable.' }, 404);
      const patch =
        action === 'admin_set_blocked'
          ? { is_blocked: Boolean(body.blocked), updated_at: new Date().toISOString() }
          : { is_active: Boolean(body.active), updated_at: new Date().toISOString() };
      if (action === 'admin_set_blocked' && typeof body.blocked !== 'boolean') {
        return json({ error: 'Indiquez si la carte doit être bloquée ou débloquée.' }, 400);
      }
      if (action === 'admin_set_active' && typeof body.active !== 'boolean') {
        return json({ error: 'Indiquez si la carte doit être activée ou désactivée.' }, 400);
      }
      const { data, error } = await supabase
        .from('loyalty_cards')
        .update(patch)
        .eq('id', card.id)
        .select('*')
        .single<CardRow>();
      if (error || !data) return json({ error: error?.message ?? 'Mise à jour du statut impossible.' }, 500);
      return json({ card: await adminCardPayload(supabase, data) });
    }

    if (action === 'admin_attach') {
      const card = await findCard(supabase, { cardNumber: body.cardNumber });
      if (!card) return json({ error: 'Carte introuvable.' }, 404);
      const adminHold = await fullHoldReason(supabase, card);
      if (adminHold) return json({ error: adminHold }, 403);
      const { data: order } = await supabase
        .from('client_orders')
        .select('*')
        .eq('order_number', String(body.orderNumber ?? '').trim())
        .maybeSingle();
      if (!order) return json({ error: 'Commande introuvable.' }, 404);
      if (order.loyalty_credited_at) return json({ error: 'Les points de cette commande sont déjà attribués.' }, 409);
      if (order.loyalty_card_id && order.loyalty_card_id !== card.id) {
        return json({ error: 'Cette commande est déjà rattachée à une autre carte.' }, 409);
      }
      await supabase.from('client_orders').update({ loyalty_card_id: card.id }).eq('id', order.id);
      if (order.status === 'PAYE') await creditPaidOrder(supabase, order.id);
      const refreshed = await findCard(supabase, { cardNumber: card.card_number });
      return json({ ok: true, card: refreshed ? await adminCardPayload(supabase, refreshed) : null });
    }

    if (action === 'admin_set_card_status') {
      const card = await findCard(supabase, { cardNumber: body.cardNumber });
      if (!card) return json({ error: 'Carte introuvable.' }, 404);
      const flags = loyaltyStatusFlags(String(body.status ?? ''));
      if (!flags) return json({ error: 'État de carte invalide.' }, 400);
      const { data, error } = await supabase
        .from('loyalty_cards')
        .update({ ...flags, updated_at: new Date().toISOString() })
        .eq('id', card.id)
        .select('*')
        .single<CardRow>();
      if (error || !data) return json({ error: error?.message ?? 'Mise à jour de l’état impossible.' }, 500);
      return json({ card: await adminCardPayload(supabase, data) });
    }

    if (action === 'admin_update_account' || action === 'admin_set_account_blocked' || action === 'admin_set_account_active' || action === 'admin_set_account_status' || action === 'admin_delete_account') {
      const accountId = String(body.accountId ?? '').trim();
      if (!accountId) return json({ error: 'Compte introuvable.' }, 400);
      const { data: profile } = await supabase.from('client_profiles').select('*').eq('id', accountId).maybeSingle();
      if (!profile) return json({ error: 'Compte introuvable.' }, 404);

      if (action === 'admin_delete_account') {
        const { error } = await supabase.from('client_profiles').delete().eq('id', accountId);
        if (error) return json({ error: error.message }, 500);
        return json({ ok: true });
      }

      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (action === 'admin_update_account') {
        const fullName = String(body.fullName ?? profile.full_name).trim();
        const phone = String(body.phone ?? profile.phone).trim();
        const emailRaw = body.email === undefined ? profile.email : body.email;
        const email = emailRaw ? String(emailRaw).trim().toLowerCase() : null;
        if (!fullName || !phone) return json({ error: 'Nom et téléphone obligatoires.' }, 400);
        patch.full_name = fullName;
        patch.phone = phone;
        patch.phone_digits = digits(phone);
        patch.email = email;
        if (body.adminNotes !== undefined) patch.admin_notes = String(body.adminNotes ?? '').trim() || null;
      }
      if (action === 'admin_set_account_blocked') {
        if (typeof body.blocked !== 'boolean') return json({ error: 'Indiquez si le compte doit être bloqué ou débloqué.' }, 400);
        patch.is_blocked = body.blocked;
      }
      if (action === 'admin_set_account_active') {
        if (typeof body.active !== 'boolean') return json({ error: 'Indiquez si le compte doit être activé ou désactivé.' }, 400);
        patch.is_active = body.active;
      }
      if (action === 'admin_set_account_status') {
        const flags = loyaltyStatusFlags(String(body.status ?? ''));
        if (!flags) return json({ error: 'État de compte invalide.' }, 400);
        patch.is_blocked = flags.is_blocked;
        patch.is_active = flags.is_active;
      }

      const { data, error } = await supabase
        .from('client_profiles')
        .update(patch)
        .eq('id', accountId)
        .select('id, member_number, full_name, phone, email, is_blocked, is_active, admin_notes, auth_provider')
        .single();
      if (error || !data) return json({ error: error?.message ?? 'Mise à jour du compte impossible.' }, 500);
      return json({ account: adminAccountPayload(data) });
    }

    if (action === 'admin_resend') {
      const card = await findCard(supabase, { cardNumber: body.cardNumber });
      if (!card) return json({ error: 'Carte introuvable.' }, 404);
      await sendCardEmail(supabase, card, true);
      return json({ ok: true });
    }

    return json({ error: 'Action inconnue.' }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Erreur fidélité.' }, 500);
  }
});
