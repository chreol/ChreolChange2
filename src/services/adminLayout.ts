export const ADMIN_LAYOUT_TABS = [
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
  'fidelite',
] as const;

export type AdminLayoutTab = (typeof ADMIN_LAYOUT_TABS)[number];

export interface AdminLayoutState {
  locked: boolean;
  tabOrder: AdminLayoutTab[];
  blocks: Record<string, string[]>;
  statsPinned: boolean;
  version: number;
}

export const ADMIN_LAYOUT_KEY = 'chreol_admin_layout';
export const ADMIN_LAYOUT_VERSION = 2;
export const OVERVIEW_ROOT_BLOCK_KEY = 'overview:root';

export function defaultAdminLayout(): AdminLayoutState {
  return {
    locked: true,
    tabOrder: [...ADMIN_LAYOUT_TABS],
    blocks: {},
    statsPinned: false,
    version: ADMIN_LAYOUT_VERSION,
  };
}

export function migrateAdminLayoutBlocks(
  blocks: Record<string, string[]>,
  version: number
): { blocks: Record<string, string[]>; version: number; migrated: boolean } {
  if (version >= ADMIN_LAYOUT_VERSION) {
    return { blocks, version, migrated: false };
  }
  const next = { ...blocks };
  delete next[OVERVIEW_ROOT_BLOCK_KEY];
  return { blocks: next, version: ADMIN_LAYOUT_VERSION, migrated: true };
}

export function normalizeTabOrder(saved: unknown): AdminLayoutTab[] {
  const known = new Set<string>(ADMIN_LAYOUT_TABS);
  const order: AdminLayoutTab[] = [];
  if (Array.isArray(saved)) {
    for (const item of saved) {
      if (typeof item === 'string' && known.has(item) && !order.includes(item as AdminLayoutTab)) {
        order.push(item as AdminLayoutTab);
      }
    }
  }
  for (const tab of ADMIN_LAYOUT_TABS) {
    if (order.includes(tab)) continue;
    if (tab === 'caisse') {
      const clientsIndex = order.indexOf('clients');
      if (clientsIndex >= 0) {
        order.splice(clientsIndex + 1, 0, tab);
        continue;
      }
    }
    order.push(tab);
  }
  return order;
}

export function normalizeBlockOrder(saved: unknown, current: string[]): string[] {
  const next: string[] = [];
  if (Array.isArray(saved)) {
    for (const item of saved) {
      if (typeof item === 'string' && current.includes(item) && !next.includes(item)) next.push(item);
    }
  }
  for (const item of current) {
    if (!next.includes(item)) next.push(item);
  }
  return next;
}

export function loadAdminLayout(): AdminLayoutState {
  const fallback = defaultAdminLayout();
  try {
    const raw = localStorage.getItem(ADMIN_LAYOUT_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AdminLayoutState>;
    const blocks: Record<string, string[]> = {};
    if (parsed.blocks && typeof parsed.blocks === 'object') {
      for (const [key, value] of Object.entries(parsed.blocks)) {
        if (Array.isArray(value)) blocks[key] = value.filter((item) => typeof item === 'string');
      }
    }
    const savedVersion = typeof parsed.version === 'number' ? parsed.version : 1;
    const migrated = migrateAdminLayoutBlocks(blocks, savedVersion);
    const state: AdminLayoutState = {
      locked: parsed.locked !== false,
      tabOrder: normalizeTabOrder(parsed.tabOrder),
      blocks: migrated.blocks,
      statsPinned: parsed.statsPinned === true,
      version: migrated.version,
    };
    if (migrated.migrated) saveAdminLayout(state);
    return state;
  } catch {
    return fallback;
  }
}

export function saveAdminLayout(state: AdminLayoutState): void {
  try {
    localStorage.setItem(
      ADMIN_LAYOUT_KEY,
      JSON.stringify({
        locked: state.locked,
        tabOrder: normalizeTabOrder(state.tabOrder),
        blocks: state.blocks,
        statsPinned: state.statsPinned === true,
        version: state.version ?? ADMIN_LAYOUT_VERSION,
      })
    );
  } catch {
    // Ignore storage errors
  }
}
