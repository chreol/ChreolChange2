import { getStoredSessionToken } from '@/components/receipt/AdminAuthGate';
import { getChreolApi, postChreolApi } from '@/services/chreolApi';

export const DEFAULT_SEND_RATE_FCFA = 650;
export const DEFAULT_WITHDRAWAL_RATE_FCFA = 660;

export const DAILY_RATES_STORAGE_KEY = 'chreol_daily_rates_v1';
export const DAILY_RATES_EVENT = 'chreol-daily-rates';
export const DAILY_RATES_MIGRATION = '022_daily_rates.sql';
const EXCHANGE_RATES_LABEL = 'CHREOL_DAILY';

export interface DailyRates {
  sendRateFcfa: number;
  withdrawalRateFcfa: number;
  updatedAt: string | null;
  source: 'default' | 'cache' | 'remote';
}

const DEFAULT_RATES: DailyRates = {
  sendRateFcfa: DEFAULT_SEND_RATE_FCFA,
  withdrawalRateFcfa: DEFAULT_WITHDRAWAL_RATE_FCFA,
  updatedAt: null,
  source: 'default',
};

let currentRates: DailyRates = { ...DEFAULT_RATES };
let bootPromise: Promise<DailyRates> | null = null;

function isPositiveRate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function normalizeDailyRates(input: {
  sendRateFcfa?: unknown;
  withdrawalRateFcfa?: unknown;
  updatedAt?: unknown;
  source?: DailyRates['source'];
}): DailyRates {
  const send = Number(input.sendRateFcfa);
  const withdrawal = Number(input.withdrawalRateFcfa);
  return {
    sendRateFcfa: isPositiveRate(send) ? send : DEFAULT_SEND_RATE_FCFA,
    withdrawalRateFcfa: isPositiveRate(withdrawal) ? withdrawal : DEFAULT_WITHDRAWAL_RATE_FCFA,
    updatedAt: typeof input.updatedAt === 'string' && input.updatedAt ? input.updatedAt : null,
    source: input.source ?? 'default',
  };
}

function readCachedRates(): DailyRates | null {
  try {
    const raw = localStorage.getItem(DAILY_RATES_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DailyRates>;
    return normalizeDailyRates({
      sendRateFcfa: parsed.sendRateFcfa,
      withdrawalRateFcfa: parsed.withdrawalRateFcfa,
      updatedAt: parsed.updatedAt,
      source: 'cache',
    });
  } catch {
    return null;
  }
}

function writeCachedRates(rates: DailyRates): void {
  try {
    localStorage.setItem(
      DAILY_RATES_STORAGE_KEY,
      JSON.stringify({
        sendRateFcfa: rates.sendRateFcfa,
        withdrawalRateFcfa: rates.withdrawalRateFcfa,
        updatedAt: rates.updatedAt,
      })
    );
  } catch {
    // Ignore storage errors
  }
}

function applyRates(next: DailyRates): DailyRates {
  currentRates = next;
  writeCachedRates(next);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DAILY_RATES_EVENT, { detail: next }));
  }
  return currentRates;
}

export function getDailyRates(): DailyRates {
  return currentRates;
}

export function getSendRate(): number {
  return currentRates.sendRateFcfa;
}

export function getWithdrawalRate(): number {
  return currentRates.withdrawalRateFcfa;
}

export function formatSendRateLabel(rate = getSendRate()): string {
  return `1 € = ${rate} FCFA`;
}

export function formatWithdrawalRateLabel(rate = getWithdrawalRate()): string {
  return `${rate} FCFA = 1 €`;
}

function isMissingTable(message: string, table: string): boolean {
  const text = message.toLowerCase();
  if (text.includes('row-level security') || text.includes('permission denied') || text.includes('rls')) {
    return false;
  }
  return (
    text.includes(`could not find the table '${table}'`) ||
    text.includes(`could not find the table "public.${table}"`) ||
    text.includes(`relation "public.${table}" does not exist`) ||
    text.includes(`relation "${table}" does not exist`) ||
    (text.includes(table) && (text.includes('schema cache') || text.includes('does not exist')))
  );
}

export async function fetchDailyRatesFromSupabase(): Promise<DailyRates> {
  try {
    const data = await getChreolApi<{
      sendRateFcfa?: number | null;
      withdrawalRateFcfa?: number | null;
      updatedAt?: string | null;
    }>('/public/change/rates');
    if (
      data &&
      typeof data.sendRateFcfa === 'number' &&
      data.sendRateFcfa > 0 &&
      typeof data.withdrawalRateFcfa === 'number' &&
      data.withdrawalRateFcfa > 0
    ) {
      return normalizeDailyRates({
        sendRateFcfa: data.sendRateFcfa,
        withdrawalRateFcfa: data.withdrawalRateFcfa,
        updatedAt: data.updatedAt ?? null,
        source: 'remote',
      });
    }
  } catch {
    // Fallback cache local
  }
  const cached = readCachedRates();
  return cached ?? { ...DEFAULT_RATES };
}

export async function bootDailyRates(): Promise<DailyRates> {
  if (!bootPromise) {
    const cached = typeof localStorage !== 'undefined' ? readCachedRates() : null;
    if (cached) currentRates = cached;
    bootPromise = fetchDailyRatesFromSupabase()
      .then((rates) => applyRates(rates))
      .catch(() => {
        const cachedFallback = readCachedRates();
        return cachedFallback ? applyRates(cachedFallback) : currentRates;
      });
  }
  return bootPromise;
}

export async function saveDailyRates(input: {
  sendRateFcfa: number;
  withdrawalRateFcfa: number;
}): Promise<{ rates: DailyRates; persistedRemote: boolean; message: string }> {
  const next = normalizeDailyRates({
    sendRateFcfa: input.sendRateFcfa,
    withdrawalRateFcfa: input.withdrawalRateFcfa,
    updatedAt: new Date().toISOString(),
    source: 'cache',
  });

  if (!(next.sendRateFcfa > 0) || !(next.withdrawalRateFcfa > 0)) {
    throw new Error('Les taux doivent être des nombres strictement positifs.');
  }

  applyRates(next);

  const token = getStoredSessionToken();
  if (!token) {
    return {
      rates: next,
      persistedRemote: false,
      message:
        'Taux enregistrés sur cet appareil. Connectez-vous en admin pour les publier au site.',
    };
  }

  try {
    await postChreolApi(
      '/public/change/admin/rates',
      {
        sendRateFcfa: next.sendRateFcfa,
        withdrawalRateFcfa: next.withdrawalRateFcfa,
        updatedAt: next.updatedAt,
      },
      { Authorization: `Bearer ${token}` }
    );
    const remote = { ...next, source: 'remote' as const };
    applyRates(remote);
    bootPromise = Promise.resolve(remote);
    return {
      rates: remote,
      persistedRemote: true,
      message: `Taux du jour enregistrés : envoi ${remote.sendRateFcfa} · retrait ${remote.withdrawalRateFcfa}.`,
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'erreur distante';
    return {
      rates: next,
      persistedRemote: false,
      message: `Taux enregistrés sur cet appareil. ${detail}`,
    };
  }
}

export function applyDailyRateLabels(root: ParentNode = document): void {
  const send = getSendRate();
  const withdrawal = getWithdrawalRate();
  root.querySelectorAll<HTMLElement>('[data-rate="send"]').forEach((el) => {
    el.textContent = String(send);
  });
  root.querySelectorAll<HTMLElement>('[data-rate="withdrawal"]').forEach((el) => {
    el.textContent = String(withdrawal);
  });
  root.querySelectorAll<HTMLElement>('[data-rate-label="send"]').forEach((el) => {
    el.textContent = formatSendRateLabel(send);
  });
  root.querySelectorAll<HTMLElement>('[data-rate-label="withdrawal"]').forEach((el) => {
    el.textContent = formatWithdrawalRateLabel(withdrawal);
  });
}

/** Tests uniquement : remet les taux par défaut. */
export function resetDailyRatesForTests(): void {
  currentRates = { ...DEFAULT_RATES };
  bootPromise = null;
}
