import { describe, expect, it } from 'vitest';
import {
  ADMIN_LAYOUT_VERSION,
  migrateAdminLayoutBlocks,
  normalizeBlockOrder,
  normalizeTabOrder,
} from '../src/services/adminLayout';

describe('admin layout', () => {
  it('keeps a saved tab order and appends missing tabs', () => {
    expect(normalizeTabOrder(['fidelite', 'overview', 'inconnu'])).toEqual([
      'fidelite',
      'overview',
      'orders',
      'clients',
      'caisse',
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

  it('drops only the saved overview root order so accounting can move up', () => {
    const migrated = migrateAdminLayoutBlocks(
      {
        'overview:root': ['t:File du jour', '#dashboard-export-node'],
        'overview:day-tools': ['caisse', 'file'],
        'orders:root': ['a', 'b'],
      },
      1
    );
    expect(migrated.migrated).toBe(true);
    expect(migrated.version).toBe(ADMIN_LAYOUT_VERSION);
    expect(migrated.blocks['overview:root']).toBeUndefined();
    expect(migrated.blocks['overview:day-tools']).toEqual(['caisse', 'file']);
    expect(migrated.blocks['orders:root']).toEqual(['a', 'b']);
  });

  it('keeps a later overview root order after the accounting move migration', () => {
    const saved = {
      'overview:root': ['#dashboard-export-node', 't:File du jour'],
    };
    const migrated = migrateAdminLayoutBlocks(saved, ADMIN_LAYOUT_VERSION);
    expect(migrated.migrated).toBe(false);
    expect(migrated.blocks).toEqual(saved);
  });
});
