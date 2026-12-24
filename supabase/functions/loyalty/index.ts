// Fidélité CHREOL EMPIRE : cartes, points, parrainage, ristourne.
// Les crédits et débits passent uniquement par cette fonction.

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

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

function ownerMatches(card: CardRow, phone?: string, email?: string): boolean {
  const phoneOk = phone ? digits(phone) === card.phone_digits || digits(phone).endsWith(card.phone_digits) || card.phone_digits.endsWith(digits(phone)) : false;
  const emailOk = email ? email.trim().toLowerCase() === card.email : false;
  return phoneOk || emailOk;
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
    if (input.clientId && !existing.client_id) {
      await supabase.from('loyalty_cards').update({ client_id: input.clientId }).eq('id', existing.id);
      existing.client_id = input.clientId;
    }
    return existing;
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
  if (input.referralCode?.trim()) {
    const referrer = await findCard(supabase, { cardNumber: input.referralCode });
    if (referrer && referrer.email !== input.email.trim().toLowerCase() && referrer.phone_digits !== digits(input.phone)) {
      referredBy = referrer.id;
    }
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
    })
    .select('*')
    .single<CardRow>();
  if (error || !data) throw new Error(error?.message ?? 'Création de carte impossible.');

  await sendEmail(
    data.email,
    data.full_name,
    `Votre carte fidélité ${data.card_number}`,
    `<p>Bonjour ${data.full_name},</p>
     <p>Votre carte de fidélité CHREOL EMPIRE est active.</p>
     <p><strong>Numéro :</strong> ${data.card_number}<br/>
     <strong>Inscription :</strong> ${new Date(data.created_at).toLocaleDateString('fr-FR')}</p>
     <p>100 points = 1 € de frais offerts. Le solde se consulte dans votre espace client.</p>`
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
      `<p>Bonjour ${refreshed.full_name},</p>
       <p>La commande ${order.order_number} est payée. ${points} points ont été ajoutés.</p>
       <p>Solde : <strong>${refreshed.points_balance} points</strong>, soit ${(refreshed.points_balance / POINTS_PER_EURO).toFixed(2)} € de frais offerts.</p>`
    );
  }

  if (card.referred_by && !card.referral_rewarded && sentEur(order) >= REFERRAL_MIN_EUR) {
    const { data: referrer } = await supabase.from('loyalty_cards').select('*').eq('id', card.referred_by).maybeSingle<CardRow>();
    if (referrer) {
      await addLedger(supabase, referrer, 'REFERRAL', REFERRAL_POINTS, `Parrainage ${card.card_number}`, order.id);
      await supabase.from('loyalty_cards').update({ referral_rewarded: true }).eq('id', card.id);
      await sendEmail(
        referrer.email,
        referrer.full_name,
        'Parrainage validé : +25 points',
        `<p>Bonjour ${referrer.full_name},</p><p>Votre filleul a terminé un transfert payé d’au moins 50 €. 25 points ont été ajoutés.</p>`
      );
    }
  }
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
      return json({
        card: publicCard(card),
        pointsBalance: card.points_balance,
        euroValue: card.points_balance / POINTS_PER_EURO,
        ledger: ledger ?? [],
      });
    }

    if (action === 'attach_order') {
      const card = await findCard(supabase, { cardNumber: body.cardNumber, phone: body.phone, email: body.email, clientId: body.clientId });
      if (!card) return json({ error: 'Carte introuvable.' }, 404);
      if (!body.clientId && !ownerMatches(card, body.phone, body.email)) {
        return json({ error: 'Téléphone ou email différent de la carte.' }, 403);
      }
      const { data: order } = await supabase
        .from('client_orders')
        .select('*')
        .eq('order_number', String(body.orderNumber ?? '').trim())
        .maybeSingle();
      if (!order) return json({ error: 'Commande introuvable.' }, 404);
      if (order.loyalty_credited_at) return json({ error: 'Les points de cette commande sont déjà attribués.' }, 409);
      await supabase.from('client_orders').update({ loyalty_card_id: card.id }).eq('id', order.id);
      if (order.status === 'PAYE') await creditPaidOrder(supabase, order.id);
      return json({ ok: true, card: publicCard(card) });
    }

    if (action === 'claim_orders') {
      const card = await findCard(supabase, body);
      if (!card || !ownerMatches(card, body.phone, body.email)) return json({ error: 'Identité non reconnue pour cette carte.' }, 403);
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
      const updatedFrom = await addLedger(supabase, from, 'TRANSFER_OUT', -points, `Transfert vers ${to.card_number}`);
      await addLedger(supabase, to, 'TRANSFER_IN', points, `Transfert depuis ${from.card_number}`);
      await sendEmail(from.email, from.full_name, 'Transfert de points envoyé', `<p>${points} points ont été envoyés à ${to.full_name}.</p>`);
      await sendEmail(to.email, to.full_name, 'Vous avez reçu des points', `<p>${from.full_name} vous a transféré ${points} points.</p>`);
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
        `<p>Bonjour ${name},</p>
         <p>Voici les informations retrouvées pour votre compte.</p>
         <p>${profile ? `<strong>Compte :</strong> #${profile.member_number}<br/><strong>Téléphone :</strong> ${profile.phone}<br/>` : ''}
         ${card ? `<strong>Carte :</strong> ${card.card_number}<br/><strong>Inscription :</strong> ${new Date(card.created_at).toLocaleDateString('fr-FR')}` : ''}</p>
         <p>Le solde de points se consulte dans l’espace client.</p>`
      );
      return json({ ok: true });
    }

    if (action === 'credit_status') {
      if (!body.orderId) return json({ error: 'orderId requis.' }, 400);
      await creditPaidOrder(supabase, body.orderId);
      return json({ ok: true });
    }

    if (action === 'admin_search') {
      const q = String(body.query ?? '').trim();
      if (q.length < 2) return json({ error: 'Recherche trop courte.' }, 400);
      const like = `%${q}%`;
      const { data: cards } = await supabase
        .from('loyalty_cards')
        .select('*')
        .or(`card_number.ilike.${like},full_name.ilike.${like},email.ilike.${like},phone.ilike.${like},phone_digits.ilike.${like}`)
        .limit(20);
      const results = [];
      for (const card of (cards ?? []) as CardRow[]) {
        const { data: orders } = await supabase
          .from('client_orders')
          .select('order_number, status, amount_sent, currency_sent, commission_eur, created_at, loyalty_points_earned')
          .eq('loyalty_card_id', card.id)
          .order('created_at', { ascending: false })
          .limit(20);
        results.push({ ...publicCard(card), pointsBalance: card.points_balance, orders: orders ?? [] });
      }
      return json({ results });
    }

    if (action === 'admin_resend') {
      const card = await findCard(supabase, { cardNumber: body.cardNumber });
      if (!card) return json({ error: 'Carte introuvable.' }, 404);
      await sendEmail(
        card.email,
        card.full_name,
        `Votre carte fidélité ${card.card_number}`,
        `<p>Bonjour ${card.full_name},</p><p>Numéro de carte : <strong>${card.card_number}</strong></p><p>Téléphone : ${card.phone}<br/>Email : ${card.email}</p><p>Solde actuel : ${card.points_balance} points.</p>`
      );
      return json({ ok: true });
    }

    return json({ error: 'Action inconnue.' }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Erreur fidélité.' }, 500);
  }
});
