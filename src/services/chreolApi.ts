export const CHREOL_API_URL = (
  (import.meta.env.VITE_CHREOL_API_URL as string | undefined) || 'https://api.chreolempire.com'
).replace(/\/$/, '');

async function requestChreolApi<T = unknown>(
  path: string,
  init: RequestInit
): Promise<T> {
  const url = `${CHREOL_API_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => null)) as
    | (T & { data?: T; error?: string })
    | null;

  if (!res.ok) {
    throw new Error(data?.error || `Erreur API (${res.status})`);
  }
  if (data && typeof data === 'object' && 'error' in data && data.error) {
    throw new Error(data.error);
  }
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
