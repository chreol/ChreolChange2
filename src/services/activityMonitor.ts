export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  method: string;
  path: string;
  status: number | null;
  durationMs: number;
  ok: boolean;
  error: string | null;
  origin: string;
}

const STORAGE_KEY = 'chreol_activity_log_v1';
const MAX_ENTRIES = 250;

export function getActivityLog(): ActivityLogEntry[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ActivityLogEntry[]) : [];
  } catch {
    return [];
  }
}

export function recordActivityEvent(entry: Omit<ActivityLogEntry, 'id' | 'timestamp' | 'origin'>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const list = getActivityLog();
    const item: ActivityLogEntry = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      origin: typeof window !== 'undefined' ? window.location.origin : '',
    };
    const next = [item, ...list].slice(0, MAX_ENTRIES);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearActivityLog(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
