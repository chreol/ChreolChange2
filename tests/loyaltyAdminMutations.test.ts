import { describe, expect, it } from 'vitest';
import {
  clientAccountHoldReason,
  isLoyaltyAdminStatus,
  loyaltyAdminStatus,
  loyaltyStatusFlags,
} from '../src/services/adminBulkMutations';
import { loyaltyAccountHoldReason, loyaltyCardHoldReason } from '../supabase/functions/_shared/loyaltyCard.ts';
import type { LoyaltyCardRow } from '../supabase/functions/_shared/loyaltyCard.ts';

const card: LoyaltyCardRow = {
  id: 'card-1',
  card_number: 'CHL-50042',
  client_id: 'client-1',
  first_name: 'Amina',
  last_name: 'K.',
  full_name: 'Amina K.',
  phone: '+237690000000',
  phone_digits: '237690000000',
  email: 'amina@example.com',
  points_balance: 150,
  referred_by: null,
  referral_rewarded: false,
  referral_applied_at: null,
  is_blocked: false,
  is_active: true,
  created_at: '2026-12-24T10:00:00.000Z',
};

describe('loyalty admin mutations', () => {
  it('maps blocked and inactive flags to admin statuses', () => {
    expect(loyaltyAdminStatus({ blocked: false, active: true })).toBe('ACTIF');
    expect(loyaltyAdminStatus({ blocked: true, active: true })).toBe('BLOQUE');
    expect(loyaltyAdminStatus({ blocked: false, active: false })).toBe('DESACTIVE');
    expect(loyaltyStatusFlags('BLOQUE')).toEqual({ blocked: true, active: true });
    expect(loyaltyStatusFlags('DESACTIVE')).toEqual({ blocked: false, active: false });
    expect(isLoyaltyAdminStatus('ACTIF')).toBe(true);
    expect(isLoyaltyAdminStatus('PAYE')).toBe(false);
  });

  it('enforces blocked or inactive cards and accounts', () => {
    expect(loyaltyCardHoldReason(card)).toBeNull();
    expect(loyaltyCardHoldReason({ ...card, is_blocked: true })).toBe('Cette carte de fidélité est bloquée.');
    expect(loyaltyCardHoldReason({ ...card, is_active: false })).toBe('Cette carte de fidélité est désactivée.');
    expect(loyaltyAccountHoldReason({ is_blocked: true, is_active: true })).toBe('Ce compte client est bloqué.');
    expect(loyaltyAccountHoldReason({ is_blocked: false, is_active: false })).toBe('Ce compte client est désactivé.');
    expect(clientAccountHoldReason({ is_blocked: false, is_active: true })).toBeNull();
  });
});
