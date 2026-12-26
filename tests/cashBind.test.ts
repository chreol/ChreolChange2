import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('cash add binding', () => {
  it('binds the cash module only once per admin event pass', () => {
    const source = readFileSync(new URL('../src/components/receipt/ReceiptAdminPage.ts', import.meta.url), 'utf8');
    const bindEvents = source.slice(
      source.indexOf('private bindEvents(): void'),
      source.indexOf('private bindOrdersEvents(): void')
    );
    expect(bindEvents.match(/this\.bindDashboardDayEvents\(\)/g)?.length).toBe(1);
    expect(source).toContain("overlay.dataset.cashBound === '1'");
  });
});
