import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

export interface LoyaltyCardRow {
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

export function loyaltyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { firstName: parts[0] ?? '', lastName: '' };
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
}

export async function findLoyaltyCard(
  supabase: SupabaseClient,
  input: { cardNumber?: string; phone?: string; email?: string; clientId?: string }
): Promise<LoyaltyCardRow | null> {
  if (input.clientId) {
    const { data } = await supabase.from('loyalty_cards').select('*').eq('client_id', input.clientId).maybeSingle<LoyaltyCardRow>();
    if (data) return data;
  }
  if (input.cardNumber?.trim()) {
    const { data } = await supabase
      .from('loyalty_cards')
      .select('*')
      .eq('card_number', input.cardNumber.trim().toUpperCase())
      .maybeSingle<LoyaltyCardRow>();
    if (data) return data;
  }
  if (input.email?.trim()) {
    const { data } = await supabase
      .from('loyalty_cards')
      .select('*')
      .eq('email', input.email.trim().toLowerCase())
      .maybeSingle<LoyaltyCardRow>();
    if (data) return data;
  }
  if (input.phone?.trim()) {
    const { data } = await supabase
      .from('loyalty_cards')
      .select('*')
      .eq('phone_digits', loyaltyDigits(input.phone))
      .maybeSingle<LoyaltyCardRow>();
    if (data) return data;
  }
  return null;
}

export function loyaltyCardHoldReason(card: LoyaltyCardRow): string | null {
  if (card.is_blocked) return 'Cette carte de fidélité est bloquée.';
  if (card.is_active === false) return 'Cette carte de fidélité est désactivée.';
  return null;
}

export function loyaltyAccountHoldReason(profile: {
  is_blocked?: boolean | null;
  is_active?: boolean | null;
} | null): string | null {
  if (!profile) return null;
  if (profile.is_blocked) return 'Ce compte client est bloqué.';
  if (profile.is_active === false) return 'Ce compte client est désactivé.';
  return null;
}

export function loyaltyCardStatusLabel(card: Pick<LoyaltyCardRow, 'is_blocked' | 'is_active'>): string {
  if (card.is_blocked) return 'Bloquée';
  if (card.is_active === false) return 'Désactivée';
  return 'Actif';
}

export async function ensureLoyaltyCard(
  supabase: SupabaseClient,
  input: {
    clientId?: string;
    fullName: string;
    phone: string;
    email: string;
  }
): Promise<{ card: LoyaltyCardRow; created: boolean }> {
  const existing = await findLoyaltyCard(supabase, {
    clientId: input.clientId,
    phone: input.phone,
    email: input.email,
  });
  if (existing) {
    const byEmail = input.email.trim() ? await findLoyaltyCard(supabase, { email: input.email }) : null;
    const byPhone = input.phone.trim() ? await findLoyaltyCard(supabase, { phone: input.phone }) : null;
    if (byEmail && byPhone && byEmail.id !== byPhone.id) {
      throw new Error('Cet email et ce téléphone appartiennent déjà à deux cartes différentes.');
    }
    if (input.clientId && !existing.client_id) {
      await supabase.from('loyalty_cards').update({ client_id: input.clientId }).eq('id', existing.id);
      existing.client_id = input.clientId;
    }
    return { card: existing, created: false };
  }

  const emailCard = await findLoyaltyCard(supabase, { email: input.email });
  const phoneCard = await findLoyaltyCard(supabase, { phone: input.phone });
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
  const { data, error } = await supabase
    .from('loyalty_cards')
    .insert({
      card_number: cardNumber,
      client_id: input.clientId ?? null,
      first_name: names.firstName,
      last_name: names.lastName,
      full_name: input.fullName.trim(),
      phone: input.phone.trim(),
      phone_digits: loyaltyDigits(input.phone),
      email: input.email.trim().toLowerCase(),
    })
    .select('*')
    .single<LoyaltyCardRow>();
  if (error || !data) throw new Error(error?.message ?? 'Création de carte impossible.');
  return { card: data, created: true };
}
