// Fidélité CHREOL EMPIRE : cartes, points, parrainage, ristourne.
// Les crédits et débits passent uniquement par cette fonction.

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { detailTable, escEmail, premiumEmail } from '../_shared/premiumEmail.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const POINTS_PER_EURO = 100;
const REFERRAL_POINTS = 25;
const REFERRAL_MIN_EUR = 50;
const TRANSFER_LIMIT_PER_MONTH = 3;
const CLAIM_MAX_AGE_DAYS = 30;

interface CardRow {
  id: string;
  card_number: string;
  client_id: string | null;
  first_name: string;
  last_name: string;
  full_name: string;
  phone: string;
  phone_digits: string;
  email: string;
  points_balance: number;
  referred_by: string | null;
  referral_rewarded: boolean;
  referral_applied_at: string | null;
  is_blocked: boolean;
  is_active: boolean;
  created_at: string;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function digits(value: string): string {
  return value.replace(/\D/g, '');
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
  return data;
}

async function findCard(
  supabase: SupabaseClient,
  input: { cardNumber?: string; phone?: string; email?: string; clientId?: string }
): Promise<CardRow | null> {
  if (input.clientId) {
    const { data } = await supabase.from('loyalty_cards').select('*').eq('client_id', input.clientId).maybeSingle<CardRow>();
    if (data) return data;
  }
  if (input.cardNumber?.trim()) {
    const { data } = await supabase
      .from('loyalty_cards')
      .select('*')
      .eq('card_number', input.cardNumber.trim().toUpperCase())
      .maybeSingle<CardRow>();
    if (data) return data;
  }
  if (input.email?.trim()) {
    const { data } = await supabase
      .from('loyalty_cards')
      .select('*')
      .eq('email', input.email.trim().toLowerCase())
      .maybeSingle<CardRow>();
    if (data) return data;
  }
  if (input.phone?.trim()) {
    const { data } = await supabase
      .from('loyalty_cards')
      .select('*')
      .eq('phone_digits', digits(input.phone))
      .maybeSingle<CardRow>();
    if (data) return data;
  }
  return null;
}

function cardHoldReason(card: CardRow): string | null {
  if (card.is_blocked) return 'Cette carte de fidélité est bloquée.';
  if (card.is_active === false) return 'Cette carte de fidélité est désactivée.';
  return null;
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
  const hold = cardHoldReason(card);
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
  const existing = await findCard(supabase, {
    clientId: input.clientId,
    phone: input.phone,
    email: input.email,
  });
  if (existing) {
    const byEmail = input.email.trim()
      ? await findCard(supabase, { email: input.email })
      : null;
    const byPhone = input.phone.trim()
      ? await findCard(supabase, { phone: input.phone })
      : null;
    if (byEmail && byPhone && byEmail.id !== byPhone.id) {
      throw new Error('Cet email et ce téléphone appartiennent déjà à deux cartes différentes.');
    }
    if (input.clientId && !existing.client_id) {
      await supabase.from('loyalty_cards').update({ client_id: input.clientId }).eq('id', existing.id);
      existing.client_id = input.clientId;
    }
    if (input.referralCode?.trim() && !existing.referred_by && !existing.referral_rewarded) {
      return applyReferral(supabase, existing, input.referralCode);
    }
    return existing;
  }

  const emailCard = await findCard(supabase, { email: input.email });
  const phoneCard = await findCard(supabase, { phone: input.phone });
  if (emailCard || phoneCard) {
    throw new Error('Une carte de fidélité existe déjà pour cet email ou ce téléphone.');
  }

  let cardNumber = '';
  if (input.clientId) {
    const { data: profile } = await supabase
      .from('client_profiles')
      .select('member_number')
      .eq('id', input.clientId)
      .maybeSingle<{ member_number: number }>();
    cardNumber = `CHL-${profile?.member_number ?? Date.now()}`;
  } else {
    const { data: seq } = await supabase.rpc('next_loyalty_guest_number');
    cardNumber = `CHL-${seq ?? Date.now()}`;
  }

  const names = splitName(input.fullName);
  let referredBy: string | null = null;
  const referralCode = normalizeReferralCode(input.referralCode);
  if (referralCode) {
    const referrer = await findCard(supabase, { cardNumber: referralCode });
    if (!referrer) throw new Error('Code de parrainage introuvable.');
    if (referrer.email === input.email.trim().toLowerCase() || referrer.phone_digits === digits(input.phone)) {
      throw new Error('Vous ne pouvez pas utiliser votre propre carte comme parrain.');
    }
    referredBy = referrer.id;
  }

  const { data, error } = await supabase
    .from('loyalty_cards')
    .insert({
      card_number: cardNumber,
      client_id: input.clientId ?? null,
      first_name: names.firstName,
      last_name: names.lastName,
      full_name: input.fullName.trim(),
      phone: input.phone.trim(),
      phone_digits: digits(input.phone),
      email: input.email.trim().toLowerCase(),
      referred_by: referredBy,
      referral_applied_at: referredBy ? new Date().toISOString() : null,
    })
    .select('*')
    .single<CardRow>();
  if (error || !data) throw new Error(error?.message ?? 'Création de carte impossible.');

  await sendEmail(
    data.email,
    data.full_name,
    `Votre carte fidélité ${data.card_number}`,
    premiumEmail({
      title: `Carte fidélité ${data.card_number}`,
      preheader: `Votre carte ${data.card_number} est active.`,
      kicker: 'Carte de fidélité',
      heading: 'Votre carte de fidélité est active',
      introHtml: `Bonjour <strong>${escEmail(data.full_name)}</strong>, votre carte CHREOL EMPIRE est prête. Conservez son numéro : il sert au suivi, au parrainage et à la récupération du compte.`,
      bodyHtml: detailTable([
        { label: 'Numéro de carte', value: escEmail(data.card_number), emphasize: true },
        { label: 'Inscription', value: escEmail(new Date(data.created_at).toLocaleDateString('fr-FR')) },
        { label: 'Règle', value: '100 points = 1 € de frais offerts' },
      ]),
      cta: { href: 'https://send.chreolempire.com/client', label: 'Voir ma carte dans l’espace client' },
    })
  );
  return data;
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
  if (cardHoldReason(card)) return;

  const points = Math.floor(sentEur(order));
  if (points > 0) {
    await addLedger(supabase, card, 'EARN', points, `Transfert payé ${order.order_number}`, order.id);
  }
  await supabase
    .from('client_orders')
    .update({ loyalty_points_earned: points, loyalty_credited_at: new Date().toISOString() })
    .eq('id', order.id);

  const refreshed = await findCard(supabase, { cardNumber: card.card_number });
  if (refreshed) {
    await sendEmail(
      refreshed.email,
      refreshed.full_name,
      `+${points} points fidélité`,
      premiumEmail({
        title: `+${points} points fidélité`,
        preheader: `${points} points ajoutés après la commande ${order.order_number}.`,
        kicker: 'Points fidélité',
        heading: `${points} points viennent d’être ajoutés`,
        introHtml: `Bonjour <strong>${escEmail(refreshed.full_name)}</strong>, la commande <strong>${escEmail(order.order_number)}</strong> est payée. Les points correspondants sont crédités sur votre carte.`,
        bodyHtml: detailTable([
          { label: 'Commande', value: escEmail(order.order_number) },
          { label: 'Points ajoutés', value: `+${points}`, emphasize: true },
          { label: 'Solde', value: `${refreshed.points_balance} points`, emphasize: true },
          { label: 'Valeur', value: `${(refreshed.points_balance / POINTS_PER_EURO).toFixed(2)} € de frais offerts` },
        ]),
        cta: { href: 'https://send.chreolempire.com/client', label: 'Consulter mon solde' },
      })
    );
  }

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
    if (referrer && !cardHoldReason(referrer)) {
      const { error: rewardErr } = await supabase
        .from('loyalty_cards')
        .update({ referral_rewarded: true, updated_at: new Date().toISOString() })
        .eq('id', current.id)
        .eq('referral_rewarded', false)
        .select('id')
        .maybeSingle();
      if (!rewardErr) {
        await addLedger(supabase, referrer, 'REFERRAL', REFERRAL_POINTS, `Parrainage ${current.card_number}`, order.id);
        await sendEmail(
          referrer.email,
          referrer.full_name,
          'Parrainage validé : +25 points',
          premiumEmail({
            title: 'Parrainage validé',
            preheader: '25 points ont été ajoutés grâce à votre parrainage.',
            kicker: 'Parrainage',
            heading: 'Votre parrainage est validé',
            introHtml: `Bonjour <strong>${escEmail(referrer.full_name)}</strong>, votre filleul a terminé un transfert payé d’au moins 50 €. La récompense est créditée sur votre carte.`,
            bodyHtml: detailTable([
              { label: 'Points ajoutés', value: '+25', emphasize: true },
              { label: 'Carte filleul', value: escEmail(current.card_number) },
            ]),
            cta: { href: 'https://send.chreolempire.com/client', label: 'Voir mon solde de points' },
          })
        );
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
          .select('id, member_number, full_name, phone, email, is_blocked, auth_provider')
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
        canApplyReferral: !card.referred_by && !card.referral_rewarded && !cardHoldReason(card),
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
      const hold = cardHoldReason(card);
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
      const attachHold = cardHoldReason(card);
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
      const claimHold = cardHoldReason(card);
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
      const redeemHold = cardHoldReason(card);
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
      const fromHold = cardHoldReason(from);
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
      const toHold = cardHoldReason(to);
      if (toHold) return json({ error: 'La carte destinataire est bloquée ou désactivée.' }, 403);
      const updatedFrom = await addLedger(supabase, from, 'TRANSFER_OUT', -points, `Transfert vers ${to.card_number}`);
      await addLedger(supabase, to, 'TRANSFER_IN', points, `Transfert depuis ${from.card_number}`);
      await sendEmail(
        from.email,
        from.full_name,
        'Transfert de points envoyé',
        premiumEmail({
          title: 'Transfert de points envoyé',
          preheader: `${points} points ont été envoyés à ${to.full_name}.`,
          kicker: 'Transfert de points',
          heading: 'Votre transfert de points est confirmé',
          introHtml: `Bonjour <strong>${escEmail(from.full_name)}</strong>, le transfert a été enregistré.`,
          bodyHtml: detailTable([
            { label: 'Points envoyés', value: String(points), emphasize: true },
            { label: 'Destinataire', value: escEmail(to.full_name) },
            { label: 'Carte destinataire', value: escEmail(to.card_number) },
            { label: 'Nouveau solde', value: `${updatedFrom.points_balance} points`, emphasize: true },
          ]),
          cta: { href: 'https://send.chreolempire.com/client', label: 'Voir mon solde' },
        })
      );
      await sendEmail(
        to.email,
        to.full_name,
        'Vous avez reçu des points',
        premiumEmail({
          title: 'Vous avez reçu des points',
          preheader: `${from.full_name} vous a transféré ${points} points.`,
          kicker: 'Transfert de points',
          heading: 'Des points ont été ajoutés à votre carte',
          introHtml: `Bonjour <strong>${escEmail(to.full_name)}</strong>, un transfert de points vient d’être crédité.`,
          bodyHtml: detailTable([
            { label: 'Points reçus', value: `+${points}`, emphasize: true },
            { label: 'Envoyé par', value: escEmail(from.full_name) },
            { label: 'Carte', value: escEmail(to.card_number) },
          ]),
          cta: { href: 'https://send.chreolempire.com/client', label: 'Voir mon solde' },
        })
      );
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

    if (action === 'admin_search' || action === 'admin_list' || action === 'admin_get' || action === 'admin_adjust' || action === 'admin_bonus' || action === 'admin_update' || action === 'admin_delete' || action === 'admin_attach' || action === 'admin_resend' || action === 'admin_scan' || action === 'admin_set_blocked' || action === 'admin_set_active') {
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
          .select('id, member_number, full_name, phone, email, is_blocked, auth_provider, created_at')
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
        auth_provider: string;
      }>).filter((profile) => {
        if (q.length < 2) return true;
        const hay = `#${profile.member_number} ${profile.full_name} ${profile.phone} ${profile.email ?? ''}`.toLowerCase();
        return hay.includes(q.toLowerCase());
      });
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
      const adminHold = cardHoldReason(card);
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

    if (action === 'admin_resend') {
      const card = await findCard(supabase, { cardNumber: body.cardNumber });
      if (!card) return json({ error: 'Carte introuvable.' }, 404);
      await sendEmail(
        card.email,
        card.full_name,
        `Votre carte fidélité ${card.card_number}`,
        premiumEmail({
          title: `Carte fidélité ${card.card_number}`,
          preheader: `Rappel de votre carte ${card.card_number}.`,
          kicker: 'Carte de fidélité',
          heading: 'Rappel de votre carte de fidélité',
          introHtml: `Bonjour <strong>${escEmail(card.full_name)}</strong>, voici le rappel de votre carte. Le solde ci-dessous est celui enregistré au moment de l’envoi.`,
          bodyHtml: detailTable([
            { label: 'Numéro de carte', value: escEmail(card.card_number), emphasize: true },
            { label: 'Téléphone', value: escEmail(card.phone) },
            { label: 'Email', value: escEmail(card.email) },
            { label: 'Solde', value: `${card.points_balance} points`, emphasize: true },
          ]),
          cta: { href: 'https://send.chreolempire.com/client', label: 'Ouvrir mon espace client' },
        })
      );
      return json({ ok: true });
    }

    return json({ error: 'Action inconnue.' }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Erreur fidélité.' }, 500);
  }
});
