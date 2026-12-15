import type { ReceiptStats } from '@/types/receipt';

const STATS_KEY = 'chreol_receipt_stats_v1';

export function createEmptyStats(): ReceiptStats {
  return {
    totalFactures: 0,
    totalEnvoyees: 0,
    totalEmailEnvoyes: 0,
    totalTelegramEnvoyes: 0,
    todayCount: 0,
    parJour: {},
  };
}

export function getTodayIsoDate(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function loadReceiptStats(): ReceiptStats {
  const empty = createEmptyStats();
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<ReceiptStats>;
    const todayIso = getTodayIsoDate();
    const parJour = parsed.parJour && typeof parsed.parJour === 'object' ? parsed.parJour : {};
    return {
      totalFactures: Number(parsed.totalFactures) || 0,
      totalEnvoyees: Number(parsed.totalEnvoyees) || 0,
      totalEmailEnvoyes: Number(parsed.totalEmailEnvoyes) || 0,
      totalTelegramEnvoyes: Number(parsed.totalTelegramEnvoyes) || 0,
      todayCount: parJour[todayIso] ?? 0,
      parJour,
    };
  } catch {
    return empty;
  }
}

export function saveReceiptStats(stats: ReceiptStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}

export function incrementReceiptStats(options: {
  factureCreated?: boolean;
  sentSuccess?: boolean;
  emailSent?: boolean;
  telegramSent?: boolean;
  date?: Date;
}): ReceiptStats {
  const stats = loadReceiptStats();
  const dayKey = getTodayIsoDate(options.date ?? new Date());

  if (options.factureCreated) {
    stats.totalFactures += 1;
    stats.parJour[dayKey] = (stats.parJour[dayKey] ?? 0) + 1;
  }
  if (options.sentSuccess) {
    stats.totalEnvoyees += 1;
  }
  if (options.emailSent) {
    stats.totalEmailEnvoyes += 1;
  }
  if (options.telegramSent) {
    stats.totalTelegramEnvoyes += 1;
  }

  saveReceiptStats(stats);
  return stats;
}

export function resetReceiptStats(): ReceiptStats {
  const empty = createEmptyStats();
  saveReceiptStats(empty);
  return empty;
}
