import type { SavedReceiptRecord } from '@/types/receipt';

const DB_NAME = 'chreol_receipts_db';
const DB_VERSION = 1;
const STORE_NAME = 'receipts';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'receiptNumber' });
        store.createIndex('issuedAtIso', 'issuedAtIso', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Erreur ouverture IndexedDB'));
  });
}

export async function saveReceiptRecord(record: SavedReceiptRecord): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Erreur sauvegarde IndexedDB'));
  });
  db.close();
}

export async function getAllReceipts(): Promise<SavedReceiptRecord[]> {
  const db = await openDatabase();
  const records = await new Promise<SavedReceiptRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as SavedReceiptRecord[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('Erreur lecture IndexedDB'));
  });
  db.close();
  return records.sort((a, b) => b.issuedAtIso.localeCompare(a.issuedAtIso));
}

export async function getReceiptByNumber(
  receiptNumber: string
): Promise<SavedReceiptRecord | undefined> {
  const db = await openDatabase();
  const record = await new Promise<SavedReceiptRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(receiptNumber);
    req.onsuccess = () => resolve(req.result as SavedReceiptRecord | undefined);
    req.onerror = () => reject(req.error ?? new Error('Erreur lecture reçu IndexedDB'));
  });
  db.close();
  return record;
}

export async function deleteReceiptRecord(receiptNumber: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(receiptNumber);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Erreur suppression IndexedDB'));
  });
  db.close();
}

export async function exportHistoryAsJson(): Promise<string> {
  const records = await getAllReceipts();
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 1,
      receipts: records,
    },
    null,
    2
  );
}

export async function importHistoryFromJson(jsonText: string): Promise<number> {
  const parsed = JSON.parse(jsonText) as { receipts?: SavedReceiptRecord[] } | SavedReceiptRecord[];
  const list = Array.isArray(parsed) ? parsed : parsed.receipts;
  if (!Array.isArray(list)) {
    throw new Error('Format JSON invalide : tableau de reçus attendu.');
  }
  let count = 0;
  for (const item of list) {
    if (item && typeof item.receiptNumber === 'string' && item.form) {
      await saveReceiptRecord(item);
      count += 1;
    }
  }
  return count;
}
