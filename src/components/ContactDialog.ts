// src/components/ContactDialog.ts
// Dialogue "Contacter le staff" : l'utilisateur décrit sa demande,
// le message WhatsApp est construit avec le contexte + le lien du site.
// Aucun envoi possible avec un message vide.

import { WhatsAppService } from '@/services/whatsapp';

const WA_ICON = `<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004c-1.775 0-3.548-.534-5.058-1.597l-.22-.155-2.33.61.62-2.27-.148-.236c-.99-1.577-1.514-3.397-1.514-5.268 0-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>`;

let backdrop: HTMLElement | null = null;
let textarea: HTMLTextAreaElement | null = null;
let contextChip: HTMLElement | null = null;
let errorEl: HTMLElement | null = null;
let currentContext = 'Contact depuis le site';
let bound = false;

function buildMessage(userText: string): string {
  const pageUrl = window.location.href;
  return (
    `Bonjour CHREOL EMPIRE 👋,\n` +
    `Je vous contacte depuis votre site de change EUR ↔ CFA.\n\n` +
    `📌 Sujet : ${currentContext}\n\n` +
    `✍️ Ma demande :\n${userText.trim()}\n\n` +
    `🔗 Lien du site : ${pageUrl}`
  );
}

function ensureDialog(): HTMLElement {
  if (backdrop) return backdrop;
  backdrop = document.createElement('div');
  backdrop.className = 'wa-dialog-backdrop';
  backdrop.id = 'wa-contact-dialog';
  backdrop.innerHTML = `
    <div class="wa-dialog-panel" role="dialog" aria-modal="true" aria-label="Contacter CHREOL EMPIRE sur WhatsApp">
      <div class="wa-dialog-head">
        <span class="wa-dialog-icon">${WA_ICON}</span>
        <div class="min-w-0">
          <h3 class="wa-dialog-title">Contacter CHREOL EMPIRE</h3>
          <p class="wa-dialog-sub">Réponse rapide sur WhatsApp · 7j/7</p>
        </div>
        <button type="button" class="wa-dialog-close" data-wa-close aria-label="Fermer">×</button>
      </div>
      <div class="wa-dialog-body">
        <span class="wa-context-chip" id="wa-context-chip"></span>
        <label for="wa-request-text" class="wa-dialog-label">✍️ Mentionnez votre requête</label>
        <textarea id="wa-request-text" class="wa-dialog-textarea" rows="4"
                  placeholder="Ex : Bonjour, je souhaite envoyer 200 € vers le Cameroun. Quels sont les frais et le délai ?"></textarea>
        <p class="wa-dialog-error hidden" id="wa-request-error">⚠️ Merci d'écrire votre demande avant d'envoyer — un message vide ne partira pas.</p>
        <p class="wa-dialog-hint">🔗 Le lien de cette page sera ajouté automatiquement à votre message.</p>
      </div>
      <div class="wa-dialog-actions">
        <button type="button" class="wa-btn-cancel" data-wa-close>Annuler</button>
        <button type="button" class="wa-btn-send" id="wa-send-btn">${WA_ICON}<span>Envoyer sur WhatsApp</span></button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  textarea = backdrop.querySelector('#wa-request-text') as HTMLTextAreaElement;
  contextChip = backdrop.querySelector('#wa-context-chip') as HTMLElement;
  errorEl = backdrop.querySelector('#wa-request-error') as HTMLElement;

  backdrop.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t === backdrop || t.closest('[data-wa-close]')) closeDialog();
    if (t.closest('#wa-send-btn')) submitDialog();
  });
  textarea.addEventListener('input', () => {
    if (textarea!.value.trim().length >= 3) {
      errorEl!.classList.add('hidden');
      textarea!.classList.remove('wa-textarea-error');
    }
  });
  textarea.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') submitDialog();
  });

  return backdrop;
}

function submitDialog(): void {
  const text = textarea?.value.trim() ?? '';
  if (text.length < 3) {
    errorEl?.classList.remove('hidden');
    textarea?.classList.remove('wa-shake');
    textarea?.classList.add('wa-textarea-error');
    void textarea?.offsetWidth; // relance l'animation
    textarea?.classList.add('wa-shake');
    textarea?.focus();
    return;
  }
  WhatsAppService.open({ phone: WhatsAppService.PHONE, text: encodeURIComponent(buildMessage(text)) });
  closeDialog();
}

function closeDialog(): void {
  backdrop?.classList.add('hidden');
  document.body.style.overflow = '';
}

export function openContactDialog(context = 'Contact depuis le site'): void {
  const dlg = ensureDialog();
  currentContext = context;
  if (contextChip) contextChip.textContent = `📌 ${context}`;
  if (textarea) {
    textarea.value = '';
    textarea.classList.remove('wa-textarea-error', 'wa-shake');
  }
  errorEl?.classList.add('hidden');
  dlg.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  window.setTimeout(() => textarea?.focus(), 60);
}

/** Délégation globale : tout élément [data-wa-contact] ouvre le dialogue. */
export function initWhatsAppContact(): void {
  if (bound) return;
  bound = true;
  document.addEventListener('click', (e) => {
    const trigger = (e.target as HTMLElement).closest('[data-wa-contact]') as HTMLElement | null;
    if (!trigger) return;
    e.preventDefault();
    openContactDialog(trigger.dataset.waContext || 'Contact depuis le site');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && backdrop && !backdrop.classList.contains('hidden')) closeDialog();
  });
}
