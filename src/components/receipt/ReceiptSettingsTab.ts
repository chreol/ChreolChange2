import type { DispatchSettings } from '@/types/receipt';
import { PROJECT_LOGO_OPTIONS, type ReceiptInlineAssets } from '@/services/receiptAssets';

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderSettingsTab(
  settings: DispatchSettings,
  assets: ReceiptInlineAssets
): string {
  const inputCls =
    'w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] placeholder-[#B5AD9F] focus:border-[#C4A46A] focus:outline-none';
  const labelCls = 'block text-xs font-semibold uppercase tracking-wider text-[#B5AD9F] mb-1';

  return `
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <!-- Configuration Supabase + Notifications Edge Function -->
      <div class="bg-[#1A1713] border border-[#C4A46A]/30 rounded-2xl p-5 space-y-4 shadow-xl">
        <div class="border-b border-[#C4A46A]/20 pb-3">
          <h2 class="text-base font-extrabold text-[#C4A46A]">🔐 Connexion Supabase (clé anon uniquement)</h2>
          <p class="text-xs text-[#B5AD9F] mt-1">
            Les clés secrètes (<code>BREVO_API_KEY</code>, <code>TELEGRAM_BOT_TOKEN</code>) restent exclusivement dans les secrets de l'Edge Function Supabase <code>send-receipt-notifications</code>.
          </p>
        </div>

        <div class="space-y-3">
          <div>
            <label for="set-supa-url" class="${labelCls}">Supabase URL (VITE_SUPABASE_URL)</label>
            <input id="set-supa-url" type="url" value="${escapeAttr(settings.supabaseUrl)}" placeholder="https://xyz.supabase.co" class="${inputCls}" />
          </div>
          <div>
            <label for="set-supa-anon" class="${labelCls}">Supabase Anon Key (VITE_SUPABASE_ANON_KEY)</label>
            <input id="set-supa-anon" type="password" value="${escapeAttr(settings.supabaseAnonKey)}" placeholder="eyJhbGciOi..." class="${inputCls}" />
          </div>
        </div>

        <div class="border-t border-[#C4A46A]/20 pt-4 space-y-3">
          <div class="text-xs font-bold uppercase tracking-widest text-[#C4A46A]">
            Notifications automatiques (via Edge Function)
          </div>

          <label class="flex items-center justify-between bg-[#100E0B] p-3 rounded-xl border border-[#C4A46A]/20 cursor-pointer">
            <span class="text-sm font-semibold">📧 Activer l'envoi Email (Brevo)</span>
            <input id="set-email-enabled" type="checkbox" ${settings.emailEnabled ? 'checked' : ''} class="rounded border-[#C4A46A]/50 bg-[#100E0B] text-[#C4A46A]" />
          </label>

          <div>
            <label for="set-email-recipient" class="${labelCls}">Email destinataire (Brevo)</label>
            <input id="set-email-recipient" type="email" value="${escapeAttr(settings.emailRecipient)}" placeholder="compta@chreolempire.com" class="${inputCls}" />
          </div>

          <label class="flex items-center justify-between bg-[#100E0B] p-3 rounded-xl border border-[#C4A46A]/20 cursor-pointer">
            <span class="text-sm font-semibold">✈️ Activer la notification Telegram (sendDocument)</span>
            <input id="set-tg-enabled" type="checkbox" ${settings.telegramEnabled ? 'checked' : ''} class="rounded border-[#C4A46A]/50 bg-[#100E0B] text-[#C4A46A]" />
          </label>

          <button type="button" id="btn-test-supabase" class="w-full py-2.5 rounded-xl border border-[#C4A46A]/60 text-xs font-bold text-[#F3EEE4] hover:bg-[#C4A46A]/15 cursor-pointer">
            🧪 Tester la connexion Supabase
          </button>
        </div>
      </div>

      <!-- Upload Cachet & Signature Base64 + Sélection Logo Projet -->
      <div class="bg-[#1A1713] border border-[#C4A46A]/30 rounded-2xl p-5 space-y-4 shadow-xl h-fit">
        <h2 class="text-base font-extrabold text-[#C4A46A] border-b border-[#C4A46A]/20 pb-2.5">
          🖋️ Assets du projet, Cachet &amp; Signature
        </h2>

        <div class="bg-[#100E0B] p-3 rounded-xl border border-[#C4A46A]/25 space-y-2">
          <label for="select-project-logo" class="${labelCls}">Logo CHREOL (fichiers détectés dans <code>assets/</code>)</label>
          <div class="flex items-center gap-3">
            <img src="${assets.logoDataUrl}" alt="Logo sélectionné" class="h-12 w-12 object-contain rounded-lg bg-[#1A1713] border border-[#C4A46A]/40 p-1 shrink-0" />
            <select id="select-project-logo" class="${inputCls}">
              ${PROJECT_LOGO_OPTIONS.map(
                (opt) =>
                  `<option value="${opt.key}" ${assets.selectedLogoKey === opt.key ? 'selected' : ''}>${opt.label} (${opt.filename})</option>`
              ).join('')}
            </select>
          </div>
          <button type="button" id="btn-sync-email-assets" class="w-full py-2 px-3 rounded-lg bg-[#C4A46A]/20 border border-[#C4A46A]/50 text-xs font-bold text-[#F3EEE4] hover:bg-[#C4A46A]/30 cursor-pointer">
            ☁️ Synchroniser les images Email vers Supabase (<code>receipts-assets</code>)
          </button>
        </div>

        <p class="text-xs text-[#B5AD9F]">
          Importez un cachet et une signature (PNG/JPG) pour les sauvegarder en base et les afficher dans les emails Brevo :
        </p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="bg-[#100E0B] p-3 rounded-xl border border-[#C4A46A]/20 space-y-2">
            <div class="text-xs font-bold text-[#F3EEE4]">Cachet officiel</div>
            <img src="${assets.cachetDataUrl}" alt="Cachet" class="h-14 w-14 object-contain bg-[#FAF6EE] rounded p-1" />
            <div class="flex flex-wrap gap-2">
              <label class="px-2.5 py-1 rounded bg-[#C4A46A] text-[#100E0B] text-xs font-bold cursor-pointer">
                Importer
                <input type="file" id="upload-cachet" accept="image/*" class="hidden" />
              </label>
              ${
                assets.hasCustomCachet
                  ? `<button type="button" id="reset-cachet" class="px-2.5 py-1 rounded border border-[#4A4338] text-xs text-[#F3EEE4] cursor-pointer">Réinitialiser</button>`
                  : ''
              }
            </div>
          </div>

          <div class="bg-[#100E0B] p-3 rounded-xl border border-[#C4A46A]/20 space-y-2">
            <div class="text-xs font-bold text-[#F3EEE4]">Signature opérateur</div>
            <img src="${assets.signatureDataUrl}" alt="Signature" class="h-14 w-auto max-w-full object-contain bg-[#FAF6EE] rounded p-1" />
            <div class="flex flex-wrap gap-2">
              <label class="px-2.5 py-1 rounded bg-[#C4A46A] text-[#100E0B] text-xs font-bold cursor-pointer">
                Importer
                <input type="file" id="upload-signature" accept="image/*" class="hidden" />
              </label>
              ${
                assets.hasCustomSignature
                  ? `<button type="button" id="reset-signature" class="px-2.5 py-1 rounded border border-[#4A4338] text-xs text-[#F3EEE4] cursor-pointer">Réinitialiser</button>`
                  : ''
              }
            </div>
          </div>

          <div class="sm:col-span-2 bg-[#100E0B] p-3 rounded-xl border border-[#C4A46A]/20 space-y-2">
            <div class="text-xs font-bold text-[#F3EEE4]">Logo Facturier B2B</div>
            <img src="${assets.b2bLogoDataUrl}" alt="Logo B2B" class="h-14 w-auto max-w-full object-contain rounded p-1" />
            <div class="flex flex-wrap gap-2">
              <label class="px-2.5 py-1 rounded bg-[#C4A46A] text-[#100E0B] text-xs font-bold cursor-pointer">
                Changer le logo B2B
                <input type="file" id="upload-b2b-logo" accept="image/*" class="hidden" />
              </label>
              ${
                assets.hasCustomB2BLogo
                  ? `<button type="button" id="reset-b2b-logo" class="px-2.5 py-1 rounded border border-[#4A4338] text-xs text-[#F3EEE4] cursor-pointer">Réinitialiser</button>`
                  : ''
              }
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}
