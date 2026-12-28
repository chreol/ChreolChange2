import { getSendRate } from '@/services/dailyRates';
import { getStoredSessionToken } from '@/components/receipt/AdminAuthGate';
import { adminChangeDb } from '@/services/chreolApi';
import type { DispatchSettings, ReceiptFormData, SupabaseReceiptRow } from '@/types/receipt';

export const CASH_LEDGER_STORAGE_KEY = 'chreol_cash_ledger_v1';
export const CASH_COUNT_EVENT = 'chreol-cash-count';
export const CASH_COUNT_MIGRATION = '024_cash_ledger.sql';
export const CASH_COUNT_SECTION_ID = 'caisse-decompte';

export const CASH_BOXES = [
  { id: 'ESPECES', label: 'Espèces à Athènes', currency: 'EUR' },
  { id: 'IRIS_VIREMENT', label: 'IRIS / Virement bancaire', currency: 'EUR' },
  { id: 'PAYPAL', label: 'PayPal', currency: 'EUR' },
  { id: 'ZEN', label: 'ZEN International', currency: 'EUR' },
  { id: 'MOMOPAY', label: 'MOMOPAY', currency: 'FCFA' },
  { id: 'MOBILE_MONEY', label: 'Mobile Money', currency: 'FCFA' },
] as const;

export type CashBoxId = (typeof CASH_BOXES)[number]['id'];
export type CashCurrency = (typeof CASH_BOXES)[number]['currency'];
export type CashDirection = 'in' | 'out';
export type CashMovementKind =
  | 'adjustment_in'
  | 'adjustment_out'
  | 'invoice_in'
  | 'withdrawal_out'
  | 'sortie_out';
export type CashReviewStatus = 'pending' | 'exact' | 'review';

export interface CashMovementRecord {
  id: string;
  cashBox: CashBoxId;
  direction: CashDirection;
  amountEur: number;
  kind: CashMovementKind;
  receiptNumber: string | null;
  note: string;
  createdAt: string;
  reviewStatus: CashReviewStatus;
}

export interface CashBoxSnapshot {
  id: CashBoxId;
  label: string;
  currency: CashCurrency;
  balanceEur: number;
  countedEur: number | null;
  expectedEur: number | null;
  deductedEur: number;
  deductedTodayEur: number;
  receivedTodayEur: number;
  gapEur: number | null;
}

export interface CashDaySnapshot {
  dayKey: string;
  countedAt: string | null;
  source: 'default' | 'cache' | 'remote';
  boxes: CashBoxSnapshot[];
  movements: CashMovementRecord[];
  persistHint: string;
  persistedRemote: boolean;
}

export interface CashDeductionResult {
  applied: boolean;
  alreadyApplied: boolean;
  cashBox: CashBoxId | null;
  amountEur: number;
  receiptNumber: string;
  reason: string;
  persistedRemote: boolean;
}

interface CashLedgerState {
  balances: Record<CashBoxId, number>;
  movements: CashMovementRecord[];
  source: CashDaySnapshot['source'];
  updatedAt: string | null;
}

const memoryStorage = new Map<string, string>();

let state: CashLedgerState = emptyState();
let bootPromise: Promise<CashDaySnapshot> | null = null;
let lastReminder: CashDeductionResult | null = null;

function emptyBalances(): Record<CashBoxId, number> {
  return {
    ESPECES: 0,
    IRIS_VIREMENT: 0,
    PAYPAL: 0,
    ZEN: 0,
    MOMOPAY: 0,
    MOBILE_MONEY: 0,
  };
}

function emptyState(): CashLedgerState {
  return {
    balances: emptyBalances(),
    movements: [],
    source: 'default',
    updatedAt: null,
  };
}

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
  } catch {
    // Ignore storage errors
  }
  return memoryStorage.get(key) ?? null;
}

function storageSet(key: string, value: string): void {
  memoryStorage.set(key, value);
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors
  }
}

export function localDayKey(isoOrDate: string | Date = new Date()): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return '';
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function normalizeCashBoxId(value: string | null | undefined): CashBoxId | null {
  const raw = (value ?? '').trim().toUpperCase();
  if (!raw) return null;
  if (raw === 'IRIS' || raw === 'VIREMENT' || raw === 'IRIS_VIREMENT') return 'IRIS_VIREMENT';
  return CASH_BOXES.some((box) => box.id === raw) ? (raw as CashBoxId) : null;
}

export function isCashBoxId(value: string | null | undefined): value is CashBoxId {
  return normalizeCashBoxId(value) === value;
}

export function cashBoxLabel(id: CashBoxId): string {
  return CASH_BOXES.find((box) => box.id === id)?.label ?? id;
}

export function cashBoxCurrency(id: CashBoxId): CashCurrency {
  return CASH_BOXES.find((box) => box.id === id)?.currency ?? 'EUR';
}

export function roundCashAmount(cashBox: CashBoxId, value: number): number {
  return cashBoxCurrency(cashBox) === 'FCFA' ? Math.round(value) : roundEur(value);
}

export function formatCashAmount(cashBox: CashBoxId | null | undefined, value: number): string {
  if (cashBox && cashBoxCurrency(cashBox) === 'FCFA') {
    return `${Math.round(value).toLocaleString('fr-FR')} FCFA`;
  }
  return `${value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

export function eurToCashAmount(cashBox: CashBoxId, amountEur: number, rateFcfa = getSendRate()): number {
  if (cashBoxCurrency(cashBox) === 'FCFA') {
    const rate = rateFcfa > 0 ? rateFcfa : getSendRate();
    return Math.round(amountEur * rate);
  }
  return roundEur(amountEur);
}

export function cashAmountToEur(cashBox: CashBoxId, amount: number, rateFcfa = getSendRate()): number {
  if (cashBoxCurrency(cashBox) === 'FCFA') {
    const rate = rateFcfa > 0 ? rateFcfa : getSendRate();
    return roundEur(amount / rate);
  }
  return roundEur(amount);
}

export function normalizeCashReviewStatus(value: string | null | undefined): CashReviewStatus {
  return value === 'exact' || value === 'review' ? value : 'pending';
}

export function parseCashBoxFromText(raw: string | null | undefined): CashBoxId | null {
  const text = (raw ?? '').toLowerCase();
  if (!text.trim()) return null;
  if (/\bmomopay\b|\bmomo\s*pay\b/.test(text)) return 'MOMOPAY';
  if (/\bespeces\b|\bespèces\b|\bespece\b|\bcash\b|pakistanais|athènes|athenes/.test(text)) return 'ESPECES';
  if (/\biris\b|\bvirement\b|\bbank\b|\biban\b|alphabank|piraeus/.test(text)) return 'IRIS_VIREMENT';
  if (/\bpaypal\b/.test(text)) return 'PAYPAL';
  if (/\bzen\b/.test(text)) return 'ZEN';
  if (/mobile\s*money|\bmomo\b|\bmm\b/.test(text)) return 'MOBILE_MONEY';
  return null;
}

function roundEur(value: number): number {
  return Number(value.toFixed(2));
}

function newId(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function readCachedState(): CashLedgerState {
  try {
    const raw = storageGet(CASH_LEDGER_STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as Partial<CashLedgerState>;
    const balances = emptyBalances();
    for (const box of CASH_BOXES) {
      const value = Number(parsed.balances?.[box.id]);
      if (Number.isFinite(value)) balances[box.id] = roundCashAmount(box.id, value);
    }
    const movements: CashMovementRecord[] = [];
    for (const row of parsed.movements ?? []) {
      const cashBox = normalizeCashBoxId(row.cashBox);
      const amount = Number(row.amountEur);
      if (!cashBox || !Number.isFinite(amount) || amount <= 0) continue;
      if (row.direction !== 'in' && row.direction !== 'out') continue;
      movements.push({
        id: typeof row.id === 'string' && row.id ? row.id : newId(),
        cashBox,
        direction: row.direction,
        amountEur: roundCashAmount(cashBox, amount),
        kind: row.kind,
        receiptNumber: row.receiptNumber ?? null,
        note: typeof row.note === 'string' ? row.note : '',
        createdAt: typeof row.createdAt === 'string' ? row.createdAt : new Date().toISOString(),
        reviewStatus: normalizeCashReviewStatus(row.reviewStatus),
      });
    }
    return {
      balances,
      movements,
      source: 'cache',
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    };
  } catch {
    return emptyState();
  }
}

function writeCachedState(): void {
  storageSet(
    CASH_LEDGER_STORAGE_KEY,
    JSON.stringify({
      balances: state.balances,
      movements: state.movements,
      updatedAt: state.updatedAt,
    })
  );
}

function emitCashCountEvent(detail?: unknown): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(CASH_COUNT_EVENT, { detail }));
}

function skipRemoteSync(): boolean {
  try {
    return import.meta.env?.MODE === 'test';
  } catch {
    return false;
  }
}

async function withRemoteTimeout<T>(promise: Promise<T>, fallback: T, ms = 6000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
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

function hydrateFromCacheIfNeeded(): void {
  if (state.source !== 'default') return;
  if (state.movements.length > 0) return;
  if (CASH_BOXES.some((box) => state.balances[box.id] !== 0)) return;
  const cached = readCachedState();
  if (cached.source === 'cache') state = cached;
}

function todayMovements(dayKey: string): CashMovementRecord[] {
  return state.movements.filter((row) => localDayKey(row.createdAt) === dayKey);
}

export function getCashDaySnapshot(dayKey = localDayKey()): CashDaySnapshot {
  hydrateFromCacheIfNeeded();
  const today = todayMovements(dayKey);
  const boxes = CASH_BOXES.map((box) => {
    const balanceEur = roundCashAmount(box.id, state.balances[box.id] ?? 0);
    const deductedTodayEur = roundCashAmount(
      box.id,
      today
        .filter((row) => row.cashBox === box.id && row.direction === 'out')
        .reduce((sum, row) => sum + row.amountEur, 0)
    );
    const receivedTodayEur = roundCashAmount(
      box.id,
      today
        .filter((row) => row.cashBox === box.id && row.direction === 'in')
        .reduce((sum, row) => sum + row.amountEur, 0)
    );
    return {
      id: box.id,
      label: box.label,
      currency: box.currency,
      balanceEur,
      countedEur: balanceEur,
      expectedEur: balanceEur,
      deductedEur: deductedTodayEur,
      deductedTodayEur,
      receivedTodayEur,
      gapEur: 0,
    };
  });
  const persistedRemote = state.source === 'remote';
  return {
    dayKey,
    countedAt: state.updatedAt,
    source: state.source,
    boxes,
    movements: [...state.movements].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    persistedRemote,
    persistHint: persistedRemote
      ? 'Soldes lus depuis la base en ligne.'
      : `Soldes pas encore publiés. Appliquez la migration ${CASH_COUNT_MIGRATION}.`,
  };
}

export function getLastCashReminder(): CashDeductionResult | null {
  return lastReminder;
}

export function clearCashReminder(): void {
  lastReminder = null;
}

function rememberReminder(result: CashDeductionResult): CashDeductionResult {
  lastReminder = result.applied ? null : result;
  emitCashCountEvent(result);
  return result;
}

export function cashDirectionForReceipt(input: {
  serviceType?: string | null;
  receiptNumber?: string | null;
}): CashDirection {
  const service = (input.serviceType || '').toUpperCase();
  const receiptNumber = (input.receiptNumber || '').toUpperCase();
  if (
    service === 'MM_RETRAIT' ||
    service === 'SORTIES' ||
    receiptNumber.startsWith('RET-') ||
    receiptNumber.startsWith('SOR-')
  ) {
    return 'out';
  }
  return 'in';
}

export function resolveCashBoxForReceipt(input: {
  form?: Partial<ReceiptFormData> | null;
  canal?: string | null;
  serviceType?: string | null;
  receiptNumber?: string | null;
  operatorNote?: string | null;
  issuingBank?: string | null;
  executingService?: string | null;
}): CashBoxId | null {
  const form = input.form ?? {};
  const explicit = normalizeCashBoxId(form.cashBox);
  if (explicit) return explicit;

  const text = [
    form.operatorNote,
    input.operatorNote,
    form.issuingBank,
    input.issuingBank,
    form.executingService,
    input.executingService,
  ]
    .filter(Boolean)
    .join(' ');
  const fromText = parseCashBoxFromText(text);
  if (fromText) return fromText;

  const service = (input.serviceType || '').toUpperCase();
  const receiptNumber = (input.receiptNumber || '').toUpperCase();
  const canal = (input.canal || form.channel || '').toLowerCase();

  if (service === 'BAUME' || receiptNumber.startsWith('BAU-')) {
    return parseCashBoxFromText(text);
  }
  if (service === 'MM_ENVOI' || service === 'MM_RETRAIT' || receiptNumber.startsWith('RET-') || canal === 'mobile_money') {
    return 'MOBILE_MONEY';
  }
  if (service === 'PAYPAL' || canal === 'paypal') return 'PAYPAL';
  if (service === 'VIREMENT' || service === 'B2B' || canal === 'virement') return 'IRIS_VIREMENT';
  return null;
}

export function cashBoxForWithdrawal(input: {
  paypal: boolean;
  paypalPayoutMethod?: string | null;
  payoutCurrency?: string | null;
}): CashBoxId {
  if (input.paypal) {
    if (input.paypalPayoutMethod === 'IRIS' || input.paypalPayoutMethod === 'VIREMENT') return 'IRIS_VIREMENT';
    if (input.paypalPayoutMethod === 'MOBILE_MONEY') return 'MOBILE_MONEY';
    return 'ESPECES';
  }
  return input.payoutCurrency === 'FCFA' ? 'MOBILE_MONEY' : 'ESPECES';
}

function receiptCashAmount(row: SupabaseReceiptRow, cashBox: CashBoxId | null): number {
  const received = Number(row.recipient_data?.form?.cashReceivedEur);
  if (cashBox && Number.isFinite(received) && received > 0) return roundCashAmount(cashBox, received);
  if (cashBox && cashBoxCurrency(cashBox) === 'FCFA') {
    const amount = Number(row.amount_eur);
    if (Number.isFinite(amount) && amount > 0) {
      const rate = Number(row.recipient_data?.form?.exchangeRate) || getSendRate();
      return eurToCashAmount(cashBox, amount, rate);
    }
    const fcfa = Number(row.net_amount_fcfa ?? row.recipient_data?.breakdown?.netAmountFcfa);
    if (Number.isFinite(fcfa) && fcfa > 0) return Math.round(fcfa);
    return 0;
  }
  if (Number.isFinite(received) && received > 0) return roundEur(received);
  const amount = Number(row.amount_eur);
  if (Number.isFinite(amount) && amount > 0) return roundEur(amount);
  const net = Number(row.net_amount);
  return Number.isFinite(net) && net > 0 ? roundEur(net) : 0;
}

function applyBalanceDelta(cashBox: CashBoxId, direction: CashDirection, amountEur: number): void {
  const current = state.balances[cashBox] ?? 0;
  state.balances[cashBox] = roundCashAmount(
    cashBox,
    direction === 'in' ? current + amountEur : current - amountEur
  );
}

function undoMovement(movement: CashMovementRecord): void {
  applyBalanceDelta(movement.cashBox, movement.direction === 'in' ? 'out' : 'in', movement.amountEur);
}

async function fetchRemoteLedger(_settings?: DispatchSettings): Promise<boolean> {
  if (skipRemoteSync()) return false;
  const token = getStoredSessionToken();
  if (!token) return false;

  let balancesRows: Array<{ cash_box: string; balance_eur: number; updated_at: string }> = [];
  try {
    balancesRows = await adminChangeDb(token, {
      table: 'cash_balances',
      op: 'select',
      query: 'select=cash_box,balance_eur,updated_at',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (isMissingTable(msg, 'cash_balances')) return false;
    throw new Error(`Lecture des caisses impossible : ${msg}`);
  }

  let movementRows: Array<{
    id: string;
    cash_box: string;
    direction: string;
    amount_eur: number;
    kind: CashMovementKind;
    receipt_number: string | null;
    note: string | null;
    created_at: string;
    review_status?: string | null;
  }> = [];
  try {
    movementRows = await adminChangeDb(token, {
      table: 'cash_movements',
      op: 'select',
      query: 'select=id,cash_box,direction,amount_eur,kind,receipt_number,note,created_at,review_status&order=created_at.desc&limit=400',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/review_status/i.test(msg)) {
      movementRows = await adminChangeDb(token, {
        table: 'cash_movements',
        op: 'select',
        query: 'select=id,cash_box,direction,amount_eur,kind,receipt_number,note,created_at&order=created_at.desc&limit=400',
      });
    } else if (isMissingTable(msg, 'cash_movements')) {
      return false;
    } else {
      throw new Error(`Lecture des mouvements de caisse impossible : ${msg}`);
    }
  }

  const balances = emptyBalances();
  let updatedAt: string | null = null;
  for (const row of balancesRows) {
    const cashBox = normalizeCashBoxId(row.cash_box);
    const value = Number(row.balance_eur);
    if (!cashBox || !Number.isFinite(value)) continue;
    balances[cashBox] = roundCashAmount(cashBox, value);
    if (typeof row.updated_at === 'string' && (!updatedAt || row.updated_at > updatedAt)) {
      updatedAt = row.updated_at;
    }
  }

  const movements: CashMovementRecord[] = [];
  for (const row of movementRows) {
    const cashBox = normalizeCashBoxId(row.cash_box);
    const amount = Number(row.amount_eur);
    if (!cashBox || !Number.isFinite(amount) || amount <= 0) continue;
    if (row.direction !== 'in' && row.direction !== 'out') continue;
    movements.push({
      id: String(row.id),
      cashBox,
      direction: row.direction,
      amountEur: roundCashAmount(cashBox, amount),
      kind: row.kind,
      receiptNumber: row.receipt_number ?? null,
      note: row.note ?? '',
      createdAt: row.created_at,
      reviewStatus: normalizeCashReviewStatus('review_status' in row ? String(row.review_status ?? '') : ''),
    });
  }

  state = { balances, movements, source: 'remote', updatedAt };
  return true;
}

async function persistBalanceRemote(cashBox: CashBoxId, _settings?: DispatchSettings): Promise<boolean> {
  if (skipRemoteSync()) return false;
  const token = getStoredSessionToken();
  if (!token) return false;
  try {
    await adminChangeDb(token, {
      table: 'cash_balances',
      op: 'upsert',
      onConflict: 'cash_box',
      payload: {
        cash_box: cashBox,
        balance_eur: state.balances[cashBox] ?? 0,
        updated_at: state.updatedAt ?? new Date().toISOString(),
      },
    });
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (isMissingTable(msg, 'cash_balances')) return false;
    throw new Error(`Enregistrement du solde impossible : ${msg}`);
  }
}

async function persistMovementRemote(
  movement: CashMovementRecord,
  _settings?: DispatchSettings
): Promise<boolean> {
  if (skipRemoteSync()) return false;
  const token = getStoredSessionToken();
  if (!token) return false;
  const payload = {
    id: movement.id,
    cash_box: movement.cashBox,
    direction: movement.direction,
    amount_eur: movement.amountEur,
    kind: movement.kind,
    receipt_number: movement.receiptNumber,
    note: movement.note,
    created_at: movement.createdAt,
    review_status: movement.reviewStatus,
  };
  const onConflict = movement.receiptNumber ? 'receipt_number' : 'id';
  try {
    await adminChangeDb(token, {
      table: 'cash_movements',
      op: 'upsert',
      onConflict,
      payload,
    });
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/review_status/i.test(msg)) {
      const { review_status: _reviewStatus, ...withoutReview } = payload;
      await adminChangeDb(token, {
        table: 'cash_movements',
        op: 'upsert',
        onConflict,
        payload: withoutReview,
      });
      return true;
    }
    if (isMissingTable(msg, 'cash_movements')) return false;
    throw new Error(`Enregistrement du mouvement impossible : ${msg}`);
  }
}

async function deleteMovementRemote(receiptNumber: string, _settings?: DispatchSettings): Promise<void> {
  if (skipRemoteSync()) return;
  const token = getStoredSessionToken();
  if (!token) return;
  try {
    await adminChangeDb(token, {
      table: 'cash_movements',
      op: 'delete',
      query: `receipt_number=eq.${encodeURIComponent(receiptNumber)}`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (!isMissingTable(msg, 'cash_movements')) {
      throw new Error(`Annulation du mouvement impossible : ${msg}`);
    }
  }
}

async function deleteMovementRemoteById(id: string, _settings?: DispatchSettings): Promise<void> {
  if (skipRemoteSync()) return;
  const token = getStoredSessionToken();
  if (!token) return;
  try {
    await adminChangeDb(token, {
      table: 'cash_movements',
      op: 'delete',
      query: `id=eq.${encodeURIComponent(id)}`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (!isMissingTable(msg, 'cash_movements')) {
      throw new Error(`Suppression du mouvement impossible : ${msg}`);
    }
  }
}

export async function bootCashCount(settings?: DispatchSettings): Promise<CashDaySnapshot> {
  if (!bootPromise) {
    state = readCachedState();
    bootPromise = withRemoteTimeout(fetchRemoteLedger(settings), false)
      .then((remote) => {
        if (!remote) writeCachedState();
        else writeCachedState();
        emitCashCountEvent();
        return getCashDaySnapshot();
      })
      .catch(() => getCashDaySnapshot());
  }
  return bootPromise;
}

async function commitMovement(
  movement: CashMovementRecord,
  settings?: DispatchSettings
): Promise<boolean> {
  const existingIndex = movement.receiptNumber
    ? state.movements.findIndex((row) => row.receiptNumber === movement.receiptNumber)
    : -1;
  if (existingIndex >= 0) {
    undoMovement(state.movements[existingIndex]);
    state.movements.splice(existingIndex, 1);
  }
  applyBalanceDelta(movement.cashBox, movement.direction, movement.amountEur);
  state.movements.unshift(movement);
  state.updatedAt = movement.createdAt;
  if (state.source !== 'remote') state.source = 'cache';
  writeCachedState();

  let persistedRemote = false;
  try {
    const movementOk = await withRemoteTimeout(persistMovementRemote(movement, settings), false);
    const balanceOk = await withRemoteTimeout(persistBalanceRemote(movement.cashBox, settings), false);
    persistedRemote = movementOk && balanceOk;
    if (persistedRemote) {
      state.source = 'remote';
      writeCachedState();
    }
  } catch {
    persistedRemote = false;
  }
  emitCashCountEvent(movement);
  return persistedRemote;
}

export async function adjustCashBalance(
  input: {
    cashBox: CashBoxId;
    direction: CashDirection;
    amountEur: number;
    note?: string;
  },
  settings?: DispatchSettings
): Promise<{ snapshot: CashDaySnapshot; persistedRemote: boolean; message: string }> {
  hydrateFromCacheIfNeeded();
  const cashBox = normalizeCashBoxId(input.cashBox);
  if (!cashBox) throw new Error('Caisse introuvable.');
  const amountEur = roundCashAmount(cashBox, Number(input.amountEur));
  if (!Number.isFinite(amountEur) || amountEur <= 0) throw new Error('Indiquez un montant supérieur à 0.');

  const now = new Date().toISOString();
  const movement: CashMovementRecord = {
    id: newId(),
    cashBox,
    direction: input.direction,
    amountEur,
    kind: input.direction === 'in' ? 'adjustment_in' : 'adjustment_out',
    receiptNumber: null,
    note: input.note?.trim().slice(0, 500) || (input.direction === 'in' ? 'Ajout manuel' : 'Retrait manuel'),
    createdAt: now,
    reviewStatus: 'pending',
  };
  const persistedRemote = await commitMovement(movement, settings);
  const snapshot = getCashDaySnapshot();
  const verb = input.direction === 'in' ? 'ajouté à' : 'retiré de';
  return {
    snapshot,
    persistedRemote,
    message: persistedRemote
      ? `${formatCashAmount(cashBox, amountEur)} ${verb} ${cashBoxLabel(cashBox)}.`
      : `${formatCashAmount(cashBox, amountEur)} ${verb} ${cashBoxLabel(cashBox)} sur cet appareil. Appliquez la migration ${CASH_COUNT_MIGRATION} pour publier le solde.`,
  };
}

export async function saveCashCounts(
  counts: Partial<Record<CashBoxId, number>>,
  settings?: DispatchSettings
): Promise<{ snapshot: CashDaySnapshot; persistedRemote: boolean; message: string }> {
  hydrateFromCacheIfNeeded();
  let persistedRemote = true;
  for (const box of CASH_BOXES) {
    const next = counts[box.id];
    if (typeof next !== 'number' || !Number.isFinite(next)) continue;
    const current = state.balances[box.id] ?? 0;
    const delta = roundCashAmount(box.id, next - current);
    if (delta === 0) continue;
    const result = await adjustCashBalance(
      {
        cashBox: box.id,
        direction: delta > 0 ? 'in' : 'out',
        amountEur: Math.abs(delta),
        note: 'Mise à jour du solde',
      },
      settings
    );
    persistedRemote = persistedRemote && result.persistedRemote;
  }
  const snapshot = getCashDaySnapshot();
  return {
    snapshot,
    persistedRemote: snapshot.persistedRemote && persistedRemote,
    message: snapshot.persistedRemote
      ? 'Soldes des caisses enregistrés en ligne.'
      : `Soldes enregistrés sur cet appareil. Appliquez la migration ${CASH_COUNT_MIGRATION} pour les publier.`,
  };
}

export async function applyCashDeductionForReceipt(
  row: SupabaseReceiptRow,
  settings?: DispatchSettings
): Promise<CashDeductionResult> {
  hydrateFromCacheIfNeeded();
  const receiptNumber = row.receipt_number.trim();
  const cashBox = resolveCashBoxForReceipt({
    form: row.recipient_data?.form,
    canal: row.canal,
    serviceType: row.service_type,
    receiptNumber,
    operatorNote: row.recipient_data?.form?.operatorNote,
    issuingBank: row.recipient_data?.form?.issuingBank,
    executingService: row.service_executant,
  });
  const amountEur = receiptCashAmount(row, cashBox);
  const skip =
    !receiptNumber ||
    row.is_accounting_only ||
    row.status === 'ANNULE' ||
    amountEur <= 0;

  if (skip) {
    if (receiptNumber && (row.status === 'ANNULE' || row.is_accounting_only)) {
      await reverseCashDeduction(receiptNumber, settings);
    }
    lastReminder = null;
    emitCashCountEvent();
    return {
      applied: true,
      alreadyApplied: false,
      cashBox: null,
      amountEur,
      receiptNumber,
      reason:
        row.status === 'ANNULE'
          ? 'Facture annulée : mouvement de caisse retiré.'
          : 'Facture hors caisse.',
      persistedRemote: state.source === 'remote',
    };
  }

  if (!cashBox) {
    return rememberReminder({
      applied: false,
      alreadyApplied: false,
      cashBox: null,
      amountEur,
      receiptNumber,
      reason: `Caisse introuvable pour ${receiptNumber}. Indiquez la source des fonds.`,
      persistedRemote: false,
    });
  }

  const direction = cashDirectionForReceipt({
    serviceType: row.service_type,
    receiptNumber,
  });
  const kind: CashMovementKind =
    direction === 'out' ? (receiptNumber.startsWith('SOR-') || row.service_type === 'SORTIES' ? 'sortie_out' : 'withdrawal_out') : 'invoice_in';
  const existing = state.movements.find((item) => item.receiptNumber === receiptNumber);
  if (
    existing &&
    existing.cashBox === cashBox &&
    existing.amountEur === amountEur &&
    existing.direction === direction
  ) {
    lastReminder = null;
    emitCashCountEvent();
    return {
      applied: true,
      alreadyApplied: true,
      cashBox,
      amountEur,
      receiptNumber,
      reason: `Caisse déjà mise à jour sur ${cashBoxLabel(cashBox)}.`,
      persistedRemote: state.source === 'remote',
    };
  }

  const now = new Date().toISOString();
  const movement: CashMovementRecord = {
    id: existing?.id ?? newId(),
    cashBox,
    direction,
    amountEur,
    kind,
    receiptNumber,
    note:
      direction === 'in'
        ? `Encaissement ${receiptNumber}`
        : `Sortie de fonds ${receiptNumber}`,
    createdAt: existing?.createdAt ?? now,
    reviewStatus: existing?.reviewStatus ?? 'pending',
  };
  const previousBox = existing?.cashBox;
  const persistedRemote = await commitMovement(movement, settings);
  if (previousBox && previousBox !== cashBox) {
    await withRemoteTimeout(persistBalanceRemote(previousBox, settings), false).catch(() => false);
  }

  lastReminder = null;
  const result: CashDeductionResult = {
    applied: true,
    alreadyApplied: false,
    cashBox,
    amountEur,
    receiptNumber,
    reason:
      direction === 'in'
        ? `Ajouté ${formatCashAmount(cashBox, amountEur)} sur ${cashBoxLabel(cashBox)}.`
        : `Déduit ${formatCashAmount(cashBox, amountEur)} de ${cashBoxLabel(cashBox)}.`,
    persistedRemote,
  };
  emitCashCountEvent(result);
  return result;
}

export async function updateCashMovement(
  id: string,
  patch: {
    cashBox?: CashBoxId;
    direction?: CashDirection;
    amountEur?: number;
    note?: string;
    reviewStatus?: CashReviewStatus;
  },
  settings?: DispatchSettings
): Promise<{ snapshot: CashDaySnapshot; persistedRemote: boolean; message: string }> {
  hydrateFromCacheIfNeeded();
  const index = state.movements.findIndex((row) => row.id === id);
  if (index < 0) throw new Error('Mouvement introuvable.');
  const current = state.movements[index];
  const cashBox = normalizeCashBoxId(patch.cashBox ?? current.cashBox);
  if (!cashBox) throw new Error('Caisse introuvable.');
  const direction = patch.direction === 'out' || patch.direction === 'in' ? patch.direction : current.direction;
  const amountEur = roundCashAmount(cashBox, Number(patch.amountEur ?? current.amountEur));
  if (!Number.isFinite(amountEur) || amountEur <= 0) throw new Error('Indiquez un montant supérieur à 0.');

  undoMovement(current);
  const next: CashMovementRecord = {
    ...current,
    cashBox,
    direction,
    amountEur,
    note: typeof patch.note === 'string' ? patch.note.trim().slice(0, 500) : current.note,
    reviewStatus: patch.reviewStatus ? normalizeCashReviewStatus(patch.reviewStatus) : current.reviewStatus,
    kind:
      current.kind === 'adjustment_in' || current.kind === 'adjustment_out'
        ? direction === 'in'
          ? 'adjustment_in'
          : 'adjustment_out'
        : current.kind,
  };
  applyBalanceDelta(next.cashBox, next.direction, next.amountEur);
  state.movements[index] = next;
  state.updatedAt = new Date().toISOString();
  if (state.source !== 'remote') state.source = 'cache';
  writeCachedState();

  let persistedRemote = false;
  try {
    const movementOk = await withRemoteTimeout(persistMovementRemote(next, settings), false);
    const balanceOk = await withRemoteTimeout(persistBalanceRemote(next.cashBox, settings), false);
    const previousOk =
      current.cashBox === next.cashBox
        ? true
        : await withRemoteTimeout(persistBalanceRemote(current.cashBox, settings), false);
    persistedRemote = movementOk && balanceOk && previousOk;
    if (persistedRemote) {
      state.source = 'remote';
      writeCachedState();
    }
  } catch {
    persistedRemote = false;
  }
  emitCashCountEvent(next);
  return {
    snapshot: getCashDaySnapshot(),
    persistedRemote,
    message: persistedRemote
      ? `Mouvement mis à jour : ${formatCashAmount(next.cashBox, next.amountEur)}.`
      : `Mouvement mis à jour sur cet appareil. Appliquez la migration ${CASH_COUNT_MIGRATION} pour le publier.`,
  };
}

export async function setCashMovementReview(
  ids: string[],
  reviewStatus: CashReviewStatus,
  settings?: DispatchSettings
): Promise<{ snapshot: CashDaySnapshot; persistedRemote: boolean; message: string }> {
  hydrateFromCacheIfNeeded();
  const status = normalizeCashReviewStatus(reviewStatus);
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  if (uniqueIds.length === 0) throw new Error('Sélectionnez au moins un mouvement.');
  let persistedRemote = true;
  for (const id of uniqueIds) {
    const movement = state.movements.find((row) => row.id === id);
    if (!movement) continue;
    movement.reviewStatus = status;
    try {
      const ok = await withRemoteTimeout(persistMovementRemote(movement, settings), false);
      persistedRemote = persistedRemote && ok;
    } catch {
      persistedRemote = false;
    }
  }
  state.updatedAt = new Date().toISOString();
  if (state.source !== 'remote') state.source = 'cache';
  writeCachedState();
  emitCashCountEvent();
  const label = status === 'exact' ? 'exact' : status === 'review' ? 'à revoir' : 'en attente';
  return {
    snapshot: getCashDaySnapshot(),
    persistedRemote,
    message: `${uniqueIds.length} mouvement${uniqueIds.length > 1 ? 's' : ''} marqué${uniqueIds.length > 1 ? 's' : ''} ${label}.`,
  };
}

export async function deleteCashMovement(
  id: string,
  settings?: DispatchSettings
): Promise<{ snapshot: CashDaySnapshot; persistedRemote: boolean; message: string }> {
  hydrateFromCacheIfNeeded();
  const index = state.movements.findIndex((row) => row.id === id);
  if (index < 0) throw new Error('Mouvement introuvable.');
  const movement = state.movements[index];
  undoMovement(movement);
  state.movements.splice(index, 1);
  state.updatedAt = new Date().toISOString();
  writeCachedState();
  let persistedRemote = false;
  try {
    await withRemoteTimeout(deleteMovementRemoteById(movement.id, settings), undefined);
    persistedRemote = await withRemoteTimeout(persistBalanceRemote(movement.cashBox, settings), false);
    if (persistedRemote) state.source = 'remote';
    writeCachedState();
  } catch {
    persistedRemote = false;
  }
  emitCashCountEvent();
  return {
    snapshot: getCashDaySnapshot(),
    persistedRemote,
    message: persistedRemote
      ? `Mouvement supprimé. ${formatCashAmount(movement.cashBox, movement.amountEur)} rétabli sur ${cashBoxLabel(movement.cashBox)}.`
      : `Mouvement supprimé sur cet appareil. Appliquez la migration ${CASH_COUNT_MIGRATION} pour publier le solde.`,
  };
}

export async function reverseCashDeduction(
  receiptNumber: string,
  settings?: DispatchSettings
): Promise<void> {
  hydrateFromCacheIfNeeded();
  const key = receiptNumber.trim();
  if (!key) return;
  const index = state.movements.findIndex((row) => row.receiptNumber === key);
  if (index >= 0) {
    const movement = state.movements[index];
    undoMovement(movement);
    state.movements.splice(index, 1);
    state.updatedAt = new Date().toISOString();
    writeCachedState();
    try {
      await withRemoteTimeout(persistBalanceRemote(movement.cashBox, settings), false);
    } catch {
      // Local reverse already keeps the board consistent
    }
  }
  try {
    await withRemoteTimeout(deleteMovementRemote(key, settings), undefined);
  } catch {
    // Keep invoice deletion independent from cash sync errors
  }
  emitCashCountEvent();
}

export async function syncCashDeductionFromReceipt(
  row: SupabaseReceiptRow,
  settings?: DispatchSettings
): Promise<CashDeductionResult> {
  hydrateFromCacheIfNeeded();
  return applyCashDeductionForReceipt(row, settings);
}

/** Tests uniquement : remet le grand livre en mémoire. */
export function resetCashCountForTests(): void {
  state = emptyState();
  bootPromise = null;
  lastReminder = null;
  memoryStorage.clear();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(CASH_LEDGER_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}
