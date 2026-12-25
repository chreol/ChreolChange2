import { describe, expect, it } from 'vitest';
import { normalizeBlockOrder, normalizeTabOrder } from '../src/services/adminLayout';

describe('admin layout', () => {
  it('keeps a saved tab order and appends missing tabs', () => {
    expect(normalizeTabOrder(['fidelite', 'overview', 'inconnu'])).toEqual([
      'fidelite',
      'overview',
      'orders',
      'clients',
      'senders',
      'beneficiaries',
      'facturier',
      'sorties',
      'baume',
      'withdrawal',
      'b2b',
      'history',
      'messages',
      'settings',
    ]);
  });

  it('keeps a saved block order and appends new blocks', () => {
    expect(normalizeBlockOrder(['b', 'a'], ['a', 'b', 'c'])).toEqual(['b', 'a', 'c']);
  });
});
