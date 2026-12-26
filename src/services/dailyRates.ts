import { getSupabaseClient } from '@/services/supabaseClient';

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

async function fetchFromDailyRatesTable(): Promise<DailyRates | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client
    .from('daily_rates')
    .select('send_rate_fcfa, withdrawal_rate_fcfa, updated_at')
    .eq('id', 'current')
    .maybeSingle<{
      send_rate_fcfa: number;
      withdrawal_rate_fcfa: number;
      updated_at: string | null;
    }>();
  if (error) {
    if (isMissingTable(error.message, 'daily_rates')) return null;
    throw new Error(`Lecture des taux du jour impossible : ${error.message}`);
  }
  if (!data) return null;
  return normalizeDailyRates({
    sendRateFcfa: Number(data.send_rate_fcfa),
    withdrawalRateFcfa: Number(data.withdrawal_rate_fcfa),
    updatedAt: data.updated_at,
    source: 'remote',
  });
}

async function fetchFromExchangeRatesTable(): Promise<DailyRates | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client
    .from('exchange_rates')
    .select('sell_rate, buy_rate, updated_at, label')
    .eq('label', EXCHANGE_RATES_LABEL)
    .maybeSingle<{
      sell_rate: number;
      buy_rate: number;
      updated_at: string | null;
      label: string | null;
    }>();
  if (error) {
    if (isMissingTable(error.message, 'exchange_rates')) return null;
    const fallback = await client
      .from('exchange_rates')
      .select('sell_rate, buy_rate, updated_at')
      .limit(1)
      .maybeSingle<{ sell_rate: number; buy_rate: number; updated_at: string | null }>();
    if (fallback.error || !fallback.data) return null;
    return normalizeDailyRates({
      sendRateFcfa: Number(fallback.data.sell_rate),
      withdrawalRateFcfa: Number(fallback.data.buy_rate),
      updatedAt: fallback.data.updated_at,
      source: 'remote',
    });
  }
  if (!data) return null;
  return normalizeDailyRates({
    sendRateFcfa: Number(data.sell_rate),
    withdrawalRateFcfa: Number(data.buy_rate),
    updatedAt: data.updated_at,
    source: 'remote',
  });
}

export async function fetchDailyRatesFromSupabase(): Promise<DailyRates> {
  const dedicated = await fetchFromDailyRatesTable();
  if (dedicated) return dedicated;
  const legacy = await fetchFromExchangeRatesTable();
  if (legacy) return legacy;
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

async function saveToDailyRatesTable(rates: DailyRates): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { error } = await client.from('daily_rates').upsert(
    {
      id: 'current',
      send_rate_fcfa: rates.sendRateFcfa,
      withdrawal_rate_fcfa: rates.withdrawalRateFcfa,
      updated_at: rates.updatedAt,
    },
    { onConflict: 'id' }
  );
  if (!error) return true;
  if (isMissingTable(error.message, 'daily_rates')) return false;
  throw new Error(`Enregistrement des taux impossible : ${error.message}`);
}

async function saveToExchangeRatesTable(rates: DailyRates): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const existing = await client
    .from('exchange_rates')
    .select('id')
    .eq('label', EXCHANGE_RATES_LABEL)
    .maybeSingle<{ id: string | number }>();
  if (existing.error && isMissingTable(existing.error.message, 'exchange_rates')) return false;
  if (existing.error) throw new Error(`Enregistrement des taux impossible : ${existing.error.message}`);

  const payload = {
    label: EXCHANGE_RATES_LABEL,
    sell_rate: rates.sendRateFcfa,
    buy_rate: rates.withdrawalRateFcfa,
    updated_at: rates.updatedAt,
  };

  if (existing.data?.id != null) {
    const { error } = await client.from('exchange_rates').update(payload).eq('id', existing.data.id);
    if (error) throw new Error(`Enregistrement des taux impossible : ${error.message}`);
    return true;
  }

  const insertPayload = {
    ...payload,
    id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `daily-${Date.now()}`,
  };
  const { error } = await client.from('exchange_rates').insert(insertPayload);
  if (error) {
    if (isMissingTable(error.message, 'exchange_rates')) return false;
    throw new Error(`Enregistrement des taux impossible : ${error.message}`);
  }
  return true;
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

  const client = getSupabaseClient();
  if (!client) {
    return {
      rates: next,
      persistedRemote: false,
      message:
        'Taux enregistrés sur cet appareil. Connexion Supabase indisponible pour les publier au site.',
    };
  }

  try {
    const savedDedicated = await saveToDailyRatesTable(next);
    const savedLegacy = savedDedicated ? false : await saveToExchangeRatesTable(next);
    if (savedDedicated || savedLegacy) {
      const remote = { ...next, source: 'remote' as const };
      applyRates(remote);
      bootPromise = Promise.resolve(remote);
      return {
        rates: remote,
        persistedRemote: true,
        message: `Taux du jour enregistrés : envoi ${remote.sendRateFcfa} · retrait ${remote.withdrawalRateFcfa}.`,
      };
    }
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'erreur distante';
    return {
      rates: next,
      persistedRemote: false,
      message: `Taux enregistrés sur cet appareil. ${detail} Appliquez la migration ${DAILY_RATES_MIGRATION} si la table dédiée manque encore.`,
    };
  }

  return {
    rates: next,
    persistedRemote: false,
    message: `Taux enregistrés sur cet appareil. Appliquez la migration ${DAILY_RATES_MIGRATION} pour les publier au site.`,
  };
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
