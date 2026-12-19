import { describe, expect, it, vi } from 'vitest';
import {
  buildOrderContext,
  formatCommissionEur,
  formatEur,
  formatFcfa,
  formatService,
  formatStatus,
  type OrderInput,
} from '../supabase/functions/client-order-notify/taxonomy.ts';
import {
  buildOrderEmailHtml,
  buildOrderTelegramPayload,
} from '../supabase/functions/client-order-notify/templates.ts';

describe('formatService taxonomy normalization', () => {
  it('normalizes every expected service key accurately', () => {
    expect(formatService('VIREMENT (Orange)')).toMatchObject({
      key: 'MOBILE_MONEY_ORANGE',
      label: 'Mobile Money (Orange)',
      category: 'ENVOI',
      icon: '📱',
    });

    expect(formatService('VIREMENT', 'Orange')).toMatchObject({
      key: 'MOBILE_MONEY_ORANGE',
      label: 'Mobile Money (Orange)',
      category: 'ENVOI',
    });

    expect(formatService('VIREMENT (MTN)')).toMatchObject({
      key: 'MOBILE_MONEY_MTN',
      label: 'Mobile Money (MTN)',
      category: 'ENVOI',
      icon: '📱',
    });

    expect(formatService('MOBILE_MONEY_ORANGE')).toMatchObject({
      key: 'MOBILE_MONEY_ORANGE',
      label: 'Mobile Money (Orange)',
      category: 'ENVOI',
    });

    expect(formatService('MOBILE_MONEY_MTN')).toMatchObject({
      key: 'MOBILE_MONEY_MTN',
      label: 'Mobile Money (MTN)',
      category: 'ENVOI',
    });

    expect(formatService('PAYPAL')).toMatchObject({
      key: 'PAYPAL',
      label: 'PayPal',
      category: 'PAYPAL',
      icon: '🅿️',
    });

    expect(formatService('  pAyPaL ')).toMatchObject({
      key: 'PAYPAL',
      label: 'PayPal',
      category: 'PAYPAL',
    });

    expect(formatService('VIREMENT_B2B')).toMatchObject({
      key: 'VIREMENT_B2B',
      label: 'Virement B2B',
      category: 'VIREMENT_B2B',
      icon: '🏦',
    });

    expect(formatService('B2B')).toMatchObject({
      key: 'VIREMENT_B2B',
      label: 'Virement B2B',
      category: 'VIREMENT_B2B',
    });

    expect(formatService('RETRAIT')).toMatchObject({
      key: 'RETRAIT',
      label: 'Retrait',
      category: 'RETRAIT',
      icon: '📲',
    });
  });

  it('falls back to AUTRE without throwing on unknown keys', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = formatService('  Crypto_USDT  ');
    expect(res).toMatchObject({
      key: 'AUTRE',
      label: 'Crypto_USDT',
      category: 'AUTRE',
      icon: '🔹',
    });
    expect(warnSpy).toHaveBeenCalledOnce();
    warnSpy.mockRestore();
  });
});

describe('amount and status formatting', () => {
  it('formats EUR, commission EUR, and FCFA with space thousands', () => {
    expect(formatEur(97)).toBe('97 EUR');
    expect(formatEur(2485)).toBe('2 485 EUR');
    expect(formatCommissionEur(3)).toBe('3.00 €');
    expect(formatFcfa(63050)).toBe('63 050 FCFA');
    expect(formatFcfa(1250000)).toBe('1 250 000 FCFA');
  });

  it('maps statuses to consistent labels', () => {
    expect(formatStatus('EN_ATTENTE').label).toBe('EN ATTENTE DE VALIDATION');
    expect(formatStatus('VALIDE').label).toBe('VALIDÉE');
    expect(formatStatus('REJETE').label).toBe('REJETÉE');
    expect(formatStatus('TERMINE').label).toBe('TERMINÉE');
  });
});

describe('buildOrderContext + Email & Telegram consistency + HTML escaping', () => {
  const sampleOrder: OrderInput = {
    order_number: 'CMD-20261219-7203',
    client_name: 'Jean Duponmd',
    client_phone: '699777888',
    service_type: 'VIREMENT (Orange)',
    beneficiary_name: 'Jean Duponmd',
    beneficiary_contact: '699777888',
    amount_sent: 97,
    currency_sent: 'EUR',
    commission_eur: 3,
    net_receive: 63050,
    currency_receive: 'FCFA',
    status: 'EN_ATTENTE',
  };

  it('produces identical normalized labels, amounts and tracking URL across Email and Telegram', () => {
    const ctx = buildOrderContext(sampleOrder);
    const emailHtml = buildOrderEmailHtml(ctx);
    const tg = buildOrderTelegramPayload(ctx);

    expect(ctx.service_lib).toBe('Mobile Money (Orange)');
    expect(ctx.statut_lib).toBe('EN ATTENTE DE VALIDATION');
    expect(ctx.tracking_url).toBe('https://send.chreolempire.com/client?order=CMD-20261219-7203');

    // Email assertions
    expect(emailHtml).toContain('Mobile Money (Orange)');
    expect(emailHtml).not.toContain('VIREMENT (Orange)');
    expect(emailHtml).toContain('EN ATTENTE DE VALIDATION');
    expect(emailHtml).toContain('97 EUR');
    expect(emailHtml).toContain('3.00 €');
    expect(emailHtml).toContain('63 050 FCFA');
    expect(emailHtml).toContain('https://send.chreolempire.com/client?order=CMD-20261219-7203');

    // Telegram assertions
    expect(tg.parse_mode).toBe('HTML');
    expect(tg.text).toContain('📱 <b>Service :</b> Mobile Money (Orange)');
    expect(tg.text).not.toContain('VIREMENT (Orange)');
    expect(tg.text).toContain('EN ATTENTE DE VALIDATION');
    expect(tg.text).toContain('97 EUR');
    expect(tg.text).toContain('3.00 €');
    expect(tg.text).toContain('63 050 FCFA');
    expect(tg.text).toContain('https://send.chreolempire.com/client?order=CMD-20261219-7203');
    expect(tg.reply_markup.inline_keyboard[0][0].url).toBe(
      'https://send.chreolempire.com/client?order=CMD-20261219-7203',
    );
  });

  it('escapes <, >, & in dynamic fields for both Email HTML and Telegram HTML', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const xssOrder: OrderInput = {
      ...sampleOrder,
      client_name: 'Alice <script> & Bob',
      beneficiary_name: 'Eve > Mallory & Co',
      service_type: 'Service <Custom> & Test',
    };

    const ctx = buildOrderContext(xssOrder);
    const emailHtml = buildOrderEmailHtml(ctx);
    const tg = buildOrderTelegramPayload(ctx);

    expect(emailHtml).toContain('Alice &lt;script&gt; &amp; Bob');
    expect(emailHtml).toContain('Eve &gt; Mallory &amp; Co');
    expect(emailHtml).toContain('Service &lt;Custom&gt; &amp; Test');
    expect(emailHtml).not.toContain('<script>');

    expect(tg.text).toContain('Alice &lt;script&gt; &amp; Bob');
    expect(tg.text).toContain('Eve &gt; Mallory &amp; Co');
    expect(tg.text).toContain('Service &lt;Custom&gt; &amp; Test');
    expect(tg.text).not.toContain('<script>');
    warnSpy.mockRestore();
  });
});
