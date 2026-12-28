import { recordActivityEvent } from '@/services/activityMonitor';

export const CHREOL_API_URL = (
  (import.meta.env.VITE_CHREOL_API_URL as string | undefined) || 'https://api.chreolempire.com'
).replace(/\/$/, '');

async function requestChreolApi<T = unknown>(
  path: string,
  init: RequestInit
): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${CHREOL_API_URL}${normalizedPath}`;
  const method = String(init.method || 'GET').toUpperCase();
  const started = performance.now();

  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    recordActivityEvent({
      method,
      path: normalizedPath,
      status: null,
      durationMs: Math.round(performance.now() - started),
      ok: false,
      error: `${msg} (serveur injoignable, CORS ou réseau)`,
    });
    throw err;
  }

  const durationMs = Math.round(performance.now() - started);
  const data = (await res.json().catch(() => null)) as
    | (T & { data?: T; error?: string })
    | null;

  if (!res.ok) {
    const errMsg = data?.error || `Erreur API (${res.status})`;
    recordActivityEvent({
      method,
      path: normalizedPath,
      status: res.status,
      durationMs,
      ok: false,
      error: errMsg,
    });
    throw new Error(errMsg);
  }
  if (data && typeof data === 'object' && 'error' in data && data.error) {
    recordActivityEvent({
      method,
      path: normalizedPath,
      status: res.status,
      durationMs,
      ok: false,
      error: String(data.error),
    });
    throw new Error(data.error);
  }
  recordActivityEvent({
    method,
    path: normalizedPath,
    status: res.status,
    durationMs,
    ok: true,
    error: null,
  });
  return (data && typeof data === 'object' && 'data' in data && data.data !== undefined
    ? data.data
    : data) as T;
}

export function getChreolApi<T = unknown>(
  path: string,
  headers: Record<string, string> = {}
): Promise<T> {
  return requestChreolApi<T>(path, { method: 'GET', headers });
}

export function postChreolApi<T = unknown>(
  path: string,
  body: Record<string, unknown>,
  headers: Record<string, string> = {}
): Promise<T> {
  return requestChreolApi<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

export function patchChreolApi<T = unknown>(
  path: string,
  body: Record<string, unknown>,
  headers: Record<string, string> = {}
): Promise<T> {
  return requestChreolApi<T>(path, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

export function deleteChreolApi<T = unknown>(
  path: string,
  headers: Record<string, string> = {}
): Promise<T> {
  return requestChreolApi<T>(path, { method: 'DELETE', headers });
}

export async function uploadChreolStorageFile(path: string, file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  const res = await postChreolApi<{ path?: string }>('/public/change/storage/upload', {
    path,
    base64,
    contentType: file.type || 'application/octet-stream',
  });
  return res?.path || path;
}

export async function getChreolSignedUrl(path: string, expiresIn = 3600): Promise<string> {
  const res = await postChreolApi<{ signedUrl?: string }>('/public/change/storage/signed-url', {
    path,
    expiresIn,
  });
  return res?.signedUrl || '';
}

export async function adminChangeDb<T = Record<string, unknown>>(
  token: string,
  params: {
    table: string;
    op: 'select' | 'insert' | 'upsert' | 'update' | 'delete';
    query?: string;
    onConflict?: string;
    payload?: unknown;
  }
): Promise<T[]> {
  const res = await postChreolApi<{ rows?: T[] }>(
    '/public/change/admin/db',
    params as unknown as Record<string, unknown>,
    { Authorization: `Bearer ${token}` }
  );
  return res?.rows ?? [];
}
