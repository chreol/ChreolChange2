import type { DispatchSettings } from '@/types/receipt';

const SETTINGS_KEY = 'chreol_supabase_settings_v1';

export function loadDispatchSettings(): DispatchSettings {
  const defaults: DispatchSettings = {
    supabaseUrl: '',
    supabaseAnonKey: '',
    emailEnabled: true,
    emailRecipient: '',
    telegramEnabled: true,
  };

  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<DispatchSettings>;
    return {
      supabaseUrl: '',
      supabaseAnonKey: '',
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
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({
        emailEnabled: settings.emailEnabled,
        emailRecipient: settings.emailRecipient,
        telegramEnabled: settings.telegramEnabled,
      })
    );
  } catch {
    // Ignore storage errors
  }
}
