import { getStoredSessionToken } from '@/components/receipt/AdminAuthGate';
import { getSupabaseClient } from '@/services/supabaseClient';
import type { DispatchSettings } from '@/types/receipt';

export async function invokeAdminApi<T = unknown>(
  body: Record<string, unknown>,
  settings?: DispatchSettings
): Promise<T> {
  const client = getSupabaseClient(settings);
  if (!client) throw new Error('Supabase non configuré.');

  const adminToken = getStoredSessionToken();
  if (!adminToken) {
    throw new Error('Session administrateur expirée. Reconnectez-vous via OTP.');
  }

  const { data, error } = await client.functions.invoke('admin-api', {
    headers: { 'x-admin-token': adminToken },
    body: { ...body, adminToken },
  });

  if (error) {
    throw new Error(error.message || 'Erreur appel admin-api');
  }

  const res = data as { data?: T; ok?: boolean; error?: string } | null;
  if (res?.error) {
    throw new Error(res.error);
  }
  return (res?.data ?? res) as T;
}
