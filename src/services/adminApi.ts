import { getStoredSessionToken } from '@/components/receipt/AdminAuthGate';
import { postChreolApi } from '@/services/chreolApi';
import type { DispatchSettings } from '@/types/receipt';

export async function invokeAdminApi<T = unknown>(
  body: Record<string, unknown>,
  _settings?: DispatchSettings
): Promise<T> {
  const adminToken = getStoredSessionToken();
  if (!adminToken) {
    throw new Error('Session administrateur expirée. Reconnectez-vous via OTP.');
  }

  return postChreolApi<T>(
    '/public/change/admin/invoke',
    { ...body, adminToken },
    { Authorization: `Bearer ${adminToken}` }
  );
}
