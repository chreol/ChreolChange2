import { describe, expect, it } from 'vitest';
import { buildLoyaltyWelcomeEmail, buildPointsStateEmail, loyaltyQrPayload } from '../supabase/functions/_shared/loyaltyEmail.ts';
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

describe('loyalty emails', () => {
  it('builds the welcome card with member details and escaped values', () => {
    const html = buildLoyaltyWelcomeEmail({
      card: { ...card, full_name: 'Amina <K>' },
      qrSrc: 'data:image/png;base64,abc',
      memberNumber: 50042,
    });
    expect(html).toContain('Bienvenue dans notre Empire.');
    expect(html).toContain('CHL-50042');
    expect(html).toContain('Compte #50042');
    expect(html).toContain('150 points');
    expect(html).toContain('Amina &lt;K&gt;');
    expect(html).toContain('+30 697 359 8677');
    expect(html).toContain('+237 697 657 734');
    expect(html).toContain('https://send.chreolempire.com/client');
    expect(html).toContain('logo-chreol.png');
    expect(loyaltyQrPayload(card)).toContain('CHL-50042');
  });

  it('shows the new balance after a points decrease', () => {
    const html = buildPointsStateEmail({
      card: { ...card, points_balance: 50 },
      kind: 'REDEEM',
      points: -100,
      previousBalance: 150,
      note: 'Frais offerts 1 € sur CMD-20261224-1001',
    });
    expect(html).toContain('Votre solde de points a diminué');
    expect(html).toContain('-100 points');
    expect(html).toContain('50 points');
    expect(html).toContain('CMD-20261224-1001');
  });
});
