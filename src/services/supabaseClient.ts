import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DispatchSettings } from '@/types/receipt';

const SETTINGS_KEY = 'chreol_supabase_settings_v1';
const DEFAULT_SUPABASE_URL = 'https://voiagfmtqezelocvjjcb.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_YzK5gzVbWLLepN9Xvi28dg_37M_fAvO';

export function loadDispatchSettings(): DispatchSettings {
  const envUrl =
    (import.meta.env.VITE_SUPABASE_URL as string | undefined) || DEFAULT_SUPABASE_URL;
  const envAnon =
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
    DEFAULT_SUPABASE_ANON_KEY;

  const defaults: DispatchSettings = {
    supabaseUrl: envUrl,
    supabaseAnonKey: envAnon,
    emailEnabled: true,
    emailRecipient: '',
    telegramEnabled: true,
  };

  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<DispatchSettings>;
    return {
      supabaseUrl: parsed.supabaseUrl?.trim() || envUrl,
      supabaseAnonKey: parsed.supabaseAnonKey?.trim() || envAnon,
      emailEnabled: parsed.emailEnabled ?? true,
      emailRecipient: parsed.emailRecipient ?? '',
      telegramEnabled: parsed.telegramEnabled ?? true,
    };
  } catch {
    return defaults;
  }
}

export function saveDispatchSettings(settings: DispatchSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function getSupabaseClient(settings?: DispatchSettings): SupabaseClient | null {
  const cfg = settings ?? loadDispatchSettings();
  const url = cfg.supabaseUrl.trim();
  const anonKey = cfg.supabaseAnonKey.trim();
  if (!url || !anonKey) return null;

  const signature = `${url}|${anonKey}`;
  if (cachedClient && cachedKey === signature) {
    return cachedClient;
  }

  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  cachedKey = signature;
  return cachedClient;
}
