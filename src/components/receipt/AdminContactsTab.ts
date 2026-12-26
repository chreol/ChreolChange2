import type { ContactBeneficiary, ContactLink, ContactSender } from '@/services/contactDirectory';
import { renderRowSelectCheckbox, renderSelectAllCheckbox } from '@/components/receipt/adminBulkSelect';

export interface ContactsTabState {
  mode: 'senders' | 'beneficiaries';
  query: string;
  senders: ContactSender[];
  beneficiaries: ContactBeneficiary[];
  links: ContactLink[];
  editingSenderId: string | null;
  editingBeneficiaryId: string | null;
  selectedSenderId: string | null;
  selectedSenderIds: Iterable<string>;
  selectedBeneficiaryIds: Iterable<string>;
  pinnedSenderIds: Iterable<string>;
  pinnedBeneficiaryIds: Iterable<string>;
  senderToolsOpen: boolean;
  beneficiaryToolsOpen: boolean;
  error: string;
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function beneficiaryDetail(row: ContactBeneficiary): string {
  if (row.channel === 'virement') return [row.iban, row.bic, row.bank_name].filter(Boolean).join(' · ');
  if (row.channel === 'paypal') return row.paypal_value || row.email || '—';
  return [row.phone, row.country, row.operator_name].filter(Boolean).join(' · ');
}

function channelLabel(channel: ContactBeneficiary['channel']): string {
  if (channel === 'virement') return 'Virement';
  if (channel === 'paypal') return 'PayPal';
  if (channel === 'mobile_money') return 'Mobile Money';
  return 'Contact';
}

function pinnedFirst<T extends { id: string }>(rows: T[], pinned: Set<string>): T[] {
  return [...rows.filter((row) => pinned.has(row.id)), ...rows.filter((row) => !pinned.has(row.id))];
}

function renderContactToolsToggle(mode: 'senders' | 'beneficiaries', open: boolean): string {
  return `
    <button type="button" data-contacts-tools="${mode}" aria-expanded="${open ? 'true' : 'false'}" class="px-3 py-2 rounded-xl border border-[#C59A4A]/40 text-xs font-bold text-[#FAF6EE] cursor-pointer">
      ${open ? 'Masquer recherche, import et ajout' : 'Afficher recherche, import et ajout'}
    </button>`;
}

function renderContactBulkBar(input: {
  list: 'contact-senders' | 'contact-beneficiaries';
  count: number;
  singleActions: string;
  extraActions?: string;
}): string {
  if (input.count <= 0) return '';
  return `
    <div data-contact-bulk-bar="${input.list}" class="rounded-xl border border-[#C59A4A]/45 bg-[#241E19] px-3 py-2.5 flex flex-wrap items-center gap-2">
      <span class="text-xs font-extrabold text-[#C59A4A]">${input.count} sélectionné${input.count > 1 ? 's' : ''}</span>
      ${input.singleActions}
      ${input.extraActions ?? ''}
      <button type="button" data-contact-pin="${input.list}" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/40 text-xs font-bold text-[#FAF6EE] cursor-pointer">Épingler</button>
      <button type="button" data-contact-unpin="${input.list}" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/40 text-xs font-bold text-[#FAF6EE] cursor-pointer">Désépingler</button>
      <button type="button" data-contact-bulk-delete="${input.list}" class="px-3 py-1.5 rounded-lg border border-red-400/50 text-xs font-bold text-red-300 cursor-pointer">Supprimer</button>
      <button type="button" data-bulk-clear="${input.list}" class="px-3 py-1.5 rounded-lg border border-white/15 text-xs font-bold text-[#E8D8B8] cursor-pointer">Annuler la sélection</button>
    </div>`;
}

export function renderAdminContactsTab(state: ContactsTabState): string {
  const q = state.query.trim().toLowerCase();
  const inputCls =
    'w-full rounded-xl border border-[#C59A4A]/35 bg-[#0e0b09] px-3 py-2 text-sm text-[#FAF6EE] placeholder-[#E8D8B8]/40 focus:border-[#C59A4A] focus:outline-none';

  if (state.mode === 'senders') {
    const pinned = new Set(state.pinnedSenderIds);
    const selected = new Set(state.selectedSenderIds);
    const rows = pinnedFirst(
      state.senders.filter((sender) => {
        if (!q) return true;
        return `${sender.full_name} ${sender.phone} ${sender.email ?? ''}`.toLowerCase().includes(q);
      }),
      pinned
    );
    const selectedCount = [...selected].filter((id) => state.senders.some((sender) => sender.id === id)).length;
    const singleId = selectedCount === 1;
    return `
      <div class="space-y-5">
        <div class="rounded-2xl border border-[#C59A4A]/35 bg-[#171310] p-5 space-y-4">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 class="text-lg font-extrabold text-[#FAF6EE]">Expéditeurs</h2>
              <p class="text-xs text-[#E8D8B8]/70">Carnet alimenté par les factures, les inscrits et les imports vCard. La sélection dans le facturier remplit la facture.</p>
            </div>
            <span class="px-3 py-1 rounded-full bg-[#C59A4A]/20 border border-[#C59A4A]/50 text-[#C59A4A] text-xs font-extrabold">${state.senders.length} expéditeur(s)</span>
          </div>
          ${state.error ? `<p class="text-xs text-red-300">${esc(state.error)}</p>` : ''}
          ${renderContactToolsToggle('senders', state.senderToolsOpen)}
          <div data-contacts-tools-panel="senders" class="${state.senderToolsOpen ? 'space-y-4' : 'hidden'}">
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <input id="contacts-search-senders" type="text" value="${esc(state.query)}" placeholder="Rechercher un nom, un WhatsApp ou un email" class="${inputCls} lg:col-span-2" />
              <label class="rounded-xl border border-[#C59A4A]/40 bg-[#241E19] px-3 py-2 text-xs font-bold text-[#FAF6EE] cursor-pointer text-center">
                Importer un fichier .vcf / vCard
                <input id="contacts-vcard-senders" type="file" accept=".vcf,.vcard,text/vcard,text/x-vcard" class="hidden" />
              </label>
            </div>
            <form id="sender-manual-form" class="grid grid-cols-1 md:grid-cols-4 gap-2">
              <input name="fullName" required placeholder="Nom de l’expéditeur" value="" class="${inputCls}" />
              <input name="phone" required placeholder="WhatsApp" value="" class="${inputCls}" />
              <input name="email" type="email" placeholder="Email (optionnel)" value="" class="${inputCls}" />
              <div class="flex gap-2">
                <button type="submit" class="flex-1 rounded-xl bg-[#C59A4A] text-[#171310] text-xs font-extrabold px-3 py-2 cursor-pointer">Ajouter</button>
              </div>
            </form>
          </div>
        </div>
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          ${renderSelectAllCheckbox('contact-senders', rows.map((sender) => sender.id), selected)}
          ${state.query.trim() ? `<span class="text-[11px] text-[#E8D8B8]/70">Filtre actif : ${esc(state.query.trim())}</span>` : ''}
        </div>
        ${renderContactBulkBar({
          list: 'contact-senders',
          count: selectedCount,
          singleActions: singleId
            ? `<button type="button" data-contact-bulk-invoice="contact-senders" class="px-3 py-1.5 rounded-lg bg-[#C59A4A] text-[#171310] text-xs font-extrabold cursor-pointer">Utiliser en facture</button>
               <button type="button" data-contact-bulk-edit="contact-senders" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/40 text-xs font-bold text-[#FAF6EE] cursor-pointer">Modifier</button>
               <button type="button" data-contact-bulk-links="contact-senders" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/40 text-xs font-bold text-[#FAF6EE] cursor-pointer">Bénéficiaires</button>`
            : '',
        })}
        ${
          rows.length === 0
            ? '<div class="rounded-2xl border border-dashed border-[#C59A4A]/30 bg-[#171310] p-8 text-center text-sm text-[#E8D8B8]/65">Aucun expéditeur pour ce filtre.</div>'
            : `<div class="space-y-3">${rows
                .map((sender) => {
                  const linked = state.links.filter((link) => link.sender_id === sender.id).length;
                  const open = state.selectedSenderId === sender.id;
                  const isPinned = pinned.has(sender.id);
                  const linkedRows = state.beneficiaries.filter((beneficiary) =>
                    state.links.some((link) => link.sender_id === sender.id && link.beneficiary_id === beneficiary.id)
                  );
                  return `
                    <div class="rounded-2xl border ${isPinned ? 'border-[#C59A4A]' : 'border-[#C59A4A]/30'} bg-[#171310] p-4 space-y-3" data-contact-card="sender" data-contact-id="${esc(sender.id)}" data-contact-pinned="${isPinned ? '1' : '0'}">
                      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div class="flex items-start gap-3">
                          ${renderRowSelectCheckbox('contact-senders', sender.id, selected.has(sender.id))}
                          <div>
                            <strong class="text-sm text-[#FAF6EE]">${esc(sender.full_name || 'Sans nom')}</strong>
                            ${isPinned ? '<span class="ml-2 text-[11px] font-extrabold text-[#C59A4A]">Épinglé</span>' : ''}
                            <div class="text-xs text-[#E8D8B8]/75">${esc(sender.phone)}${sender.email ? ` · ${esc(sender.email)}` : ''}</div>
                            <div class="text-[11px] text-[#C59A4A] mt-1">${linked} bénéficiaire(s) rattaché(s)</div>
                          </div>
                        </div>
                        <div class="flex flex-wrap gap-2">
                          <button type="button" data-sender-pin="${esc(sender.id)}" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/40 text-xs font-bold cursor-pointer">${isPinned ? 'Désépingler' : 'Épingler'}</button>
                          <button type="button" data-sender-open="${esc(sender.id)}" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/40 text-xs font-bold cursor-pointer">${open ? 'Masquer' : 'Bénéficiaires'}</button>
                          <button type="button" data-sender-invoice="${esc(sender.id)}" class="px-3 py-1.5 rounded-lg bg-[#C59A4A] text-[#171310] text-xs font-extrabold cursor-pointer">Utiliser en facture</button>
                          <button type="button" data-sender-edit="${esc(sender.id)}" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/40 text-xs font-bold cursor-pointer">Modifier</button>
                          <button type="button" data-sender-delete="${esc(sender.id)}" class="px-3 py-1.5 rounded-lg border border-red-500/40 text-red-300 text-xs font-bold cursor-pointer">Supprimer</button>
                        </div>
                      </div>
                      ${
                        open
                          ? `<div class="rounded-xl border border-[#C59A4A]/20 bg-[#0e0b09] p-3 space-y-2">
                              <label class="inline-flex items-center gap-2 text-xs font-bold text-[#FAF6EE] cursor-pointer">
                                Importer les contacts de cet expéditeur (.vcf)
                                <input data-sender-vcard="${esc(sender.id)}" type="file" accept=".vcf,.vcard,text/vcard,text/x-vcard" class="text-xs" />
                              </label>
                              ${
                                linkedRows.length === 0
                                  ? '<p class="text-xs text-[#E8D8B8]/65">Aucun bénéficiaire rattaché.</p>'
                                  : linkedRows
                                      .map(
                                        (beneficiary) =>
                                          `<div class="text-xs text-[#FAF6EE]">${esc(beneficiary.full_name)} · ${esc(channelLabel(beneficiary.channel))} · ${esc(beneficiaryDetail(beneficiary))}</div>`
                                      )
                                      .join('')
                              }
                            </div>`
                          : ''
                      }
                    </div>`;
                })
                .join('')}</div>`
        }
      </div>`;
  }

  const pinned = new Set(state.pinnedBeneficiaryIds);
  const selected = new Set(state.selectedBeneficiaryIds);
  const rows = pinnedFirst(
    state.beneficiaries.filter((beneficiary) => {
      if (!q) return true;
      return `${beneficiary.full_name} ${beneficiaryDetail(beneficiary)} ${beneficiary.email ?? ''}`.toLowerCase().includes(q);
    }),
    pinned
  );
  const selectedCount = [...selected].filter((id) => state.beneficiaries.some((beneficiary) => beneficiary.id === id)).length;
  const singleId = selectedCount === 1;
  return `
    <div class="space-y-5">
      <div class="rounded-2xl border border-[#C59A4A]/35 bg-[#171310] p-5 space-y-4">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 class="text-lg font-extrabold text-[#FAF6EE]">Bénéficiaires</h2>
            <p class="text-xs text-[#E8D8B8]/70">Chaque bénéficiaire peut être rattaché à un ou plusieurs expéditeurs, puis choisi dans le facturier.</p>
          </div>
          <span class="px-3 py-1 rounded-full bg-[#C59A4A]/20 border border-[#C59A4A]/50 text-[#C59A4A] text-xs font-extrabold">${state.beneficiaries.length} bénéficiaire(s)</span>
        </div>
        ${state.error ? `<p class="text-xs text-red-300">${esc(state.error)}</p>` : ''}
        ${renderContactToolsToggle('beneficiaries', state.beneficiaryToolsOpen)}
        <div data-contacts-tools-panel="beneficiaries" class="${state.beneficiaryToolsOpen ? 'space-y-4' : 'hidden'}">
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <input id="contacts-search-beneficiaries" type="text" value="${esc(state.query)}" placeholder="Rechercher un bénéficiaire" class="${inputCls} lg:col-span-2" />
            <label class="rounded-xl border border-[#C59A4A]/40 bg-[#241E19] px-3 py-2 text-xs font-bold text-[#FAF6EE] cursor-pointer text-center">
              Importer un fichier .vcf / vCard
              <input id="contacts-vcard-beneficiaries" type="file" accept=".vcf,.vcard,text/vcard,text/x-vcard" class="hidden" />
            </label>
          </div>
          <form id="beneficiary-manual-form" class="grid grid-cols-1 md:grid-cols-3 gap-2">
            <input name="fullName" required placeholder="Nom du bénéficiaire" value="" class="${inputCls}" />
            <select name="channel" class="${inputCls}">
              <option value="mobile_money" selected>Mobile Money</option>
              <option value="virement">Virement</option>
              <option value="paypal">PayPal</option>
              <option value="contact">Contact</option>
            </select>
            <input name="phone" placeholder="Téléphone" value="" class="${inputCls}" />
            <input name="country" placeholder="Pays" value="" class="${inputCls}" />
            <input name="operatorName" placeholder="Opérateur" value="" class="${inputCls}" />
            <input name="iban" placeholder="IBAN" value="" class="${inputCls}" />
            <input name="bic" placeholder="BIC" value="" class="${inputCls}" />
            <input name="bankName" placeholder="Banque" value="" class="${inputCls}" />
            <input name="paypalValue" placeholder="Identifiant PayPal ou email" value="" class="${inputCls}" />
            <select name="senderId" class="${inputCls}">
              <option value="">Rattacher à un expéditeur (optionnel)</option>
              ${state.senders.map((sender) => `<option value="${esc(sender.id)}">${esc(sender.full_name || sender.phone)} · ${esc(sender.phone)}</option>`).join('')}
            </select>
            <div class="flex gap-2 md:col-span-3">
              <button type="submit" class="rounded-xl bg-[#C59A4A] text-[#171310] text-xs font-extrabold px-4 py-2 cursor-pointer">Ajouter</button>
            </div>
          </form>
        </div>
      </div>
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        ${renderSelectAllCheckbox('contact-beneficiaries', rows.map((beneficiary) => beneficiary.id), selected)}
        ${state.query.trim() ? `<span class="text-[11px] text-[#E8D8B8]/70">Filtre actif : ${esc(state.query.trim())}</span>` : ''}
      </div>
      ${renderContactBulkBar({
        list: 'contact-beneficiaries',
        count: selectedCount,
        singleActions: singleId
          ? `<button type="button" data-contact-bulk-invoice="contact-beneficiaries" class="px-3 py-1.5 rounded-lg bg-[#C59A4A] text-[#171310] text-xs font-extrabold cursor-pointer">Utiliser en facture</button>
             <button type="button" data-contact-bulk-edit="contact-beneficiaries" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/40 text-xs font-bold text-[#FAF6EE] cursor-pointer">Modifier</button>`
          : '',
        extraActions:
          selectedCount > 0
            ? `<select id="contact-bulk-link-sender" class="rounded-lg border border-[#C59A4A]/40 bg-[#0e0b09] px-2.5 py-1.5 text-xs font-bold text-white">
                 <option value="">Rattacher à un expéditeur…</option>
                 ${state.senders.map((sender) => `<option value="${esc(sender.id)}">${esc(sender.full_name || sender.phone)} · ${esc(sender.phone)}</option>`).join('')}
               </select>
               <button type="button" data-contact-bulk-link class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/40 text-xs font-bold text-[#FAF6EE] cursor-pointer">Rattacher</button>`
            : '',
      })}
      ${
        rows.length === 0
          ? '<div class="rounded-2xl border border-dashed border-[#C59A4A]/30 bg-[#171310] p-8 text-center text-sm text-[#E8D8B8]/65">Aucun bénéficiaire pour ce filtre.</div>'
          : `<div class="space-y-3">${rows
              .map((beneficiary) => {
                const owners = state.senders.filter((sender) =>
                  state.links.some((link) => link.beneficiary_id === beneficiary.id && link.sender_id === sender.id)
                );
                const isPinned = pinned.has(beneficiary.id);
                return `
                  <div class="rounded-2xl border ${isPinned ? 'border-[#C59A4A]' : 'border-[#C59A4A]/30'} bg-[#171310] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3" data-contact-card="beneficiary" data-contact-id="${esc(beneficiary.id)}" data-contact-pinned="${isPinned ? '1' : '0'}">
                    <div class="flex items-start gap-3">
                      ${renderRowSelectCheckbox('contact-beneficiaries', beneficiary.id, selected.has(beneficiary.id))}
                      <div>
                        <strong class="text-sm text-[#FAF6EE]">${esc(beneficiary.full_name || 'Sans nom')}</strong>
                        ${isPinned ? '<span class="ml-2 text-[11px] font-extrabold text-[#C59A4A]">Épinglé</span>' : ''}
                        <div class="text-xs text-[#E8D8B8]/75">${esc(channelLabel(beneficiary.channel))} · ${esc(beneficiaryDetail(beneficiary))}</div>
                        <div class="text-[11px] text-[#C59A4A] mt-1">${owners.length ? owners.map((sender) => esc(sender.full_name || sender.phone)).join(', ') : 'Aucun expéditeur rattaché'}</div>
                      </div>
                    </div>
                    <div class="flex flex-wrap gap-2">
                      <button type="button" data-beneficiary-pin="${esc(beneficiary.id)}" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/40 text-xs font-bold cursor-pointer">${isPinned ? 'Désépingler' : 'Épingler'}</button>
                      <button type="button" data-beneficiary-invoice="${esc(beneficiary.id)}" class="px-3 py-1.5 rounded-lg bg-[#C59A4A] text-[#171310] text-xs font-extrabold cursor-pointer">Utiliser en facture</button>
                      <button type="button" data-beneficiary-edit="${esc(beneficiary.id)}" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/40 text-xs font-bold cursor-pointer">Modifier</button>
                      <button type="button" data-beneficiary-delete="${esc(beneficiary.id)}" class="px-3 py-1.5 rounded-lg border border-red-500/40 text-red-300 text-xs font-bold cursor-pointer">Supprimer</button>
                    </div>
                  </div>`;
              })
              .join('')}</div>`
      }
    </div>`;
}

export function renderContactEditPopup(state: ContactsTabState): string {
  const inputCls =
    'w-full rounded-xl border border-[#C59A4A]/35 bg-[#0e0b09] px-3 py-2 text-sm text-[#FAF6EE] placeholder-[#E8D8B8]/40 focus:border-[#C59A4A] focus:outline-none';

  if (state.mode === 'senders') {
    const editing = state.senders.find((sender) => sender.id === state.editingSenderId) ?? null;
    if (!editing) return '';
    return `
      <div id="contact-edit-popup" class="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/70 p-3 sm:p-4" role="presentation" tabindex="-1">
        <div class="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#C59A4A]/40 bg-[#171310] p-4 sm:p-5 space-y-4 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="contact-edit-title">
          <div class="flex items-start justify-between gap-3">
            <div>
              <h2 id="contact-edit-title" class="text-base font-extrabold text-[#FAF6EE]">Modifier l’expéditeur</h2>
              <p class="text-xs text-[#E8D8B8]/70">Les changements restent dans le carnet. Annuler laisse la fiche inchangée.</p>
            </div>
            <button type="button" id="contact-edit-close" class="px-2.5 py-1 rounded-lg border border-[#C59A4A]/40 text-xs font-bold text-[#FAF6EE] cursor-pointer" aria-label="Fermer">Fermer</button>
          </div>
          <form id="sender-edit-form" class="grid grid-cols-1 gap-2">
            <input name="fullName" required placeholder="Nom de l’expéditeur" value="${esc(editing.full_name)}" class="${inputCls}" />
            <input name="phone" required placeholder="WhatsApp" value="${esc(editing.phone)}" class="${inputCls}" />
            <input name="email" type="email" placeholder="Email (optionnel)" value="${esc(editing.email ?? '')}" class="${inputCls}" />
            <div class="flex gap-2 pt-1">
              <button type="submit" class="flex-1 rounded-xl bg-[#C59A4A] text-[#171310] text-xs font-extrabold px-3 py-2 cursor-pointer">Enregistrer</button>
              <button type="button" id="sender-edit-cancel" class="rounded-xl border border-[#C59A4A]/40 px-3 py-2 text-xs font-bold cursor-pointer">Annuler</button>
            </div>
          </form>
        </div>
      </div>`;
  }

  const editing = state.beneficiaries.find((beneficiary) => beneficiary.id === state.editingBeneficiaryId) ?? null;
  if (!editing) return '';
  const linkedSenderId =
    state.links.find((link) => link.beneficiary_id === editing.id)?.sender_id ?? '';
  return `
    <div id="contact-edit-popup" class="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/70 p-3 sm:p-4" role="presentation" tabindex="-1">
      <div class="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#C59A4A]/40 bg-[#171310] p-4 sm:p-5 space-y-4 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="contact-edit-title">
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 id="contact-edit-title" class="text-base font-extrabold text-[#FAF6EE]">Modifier le bénéficiaire</h2>
            <p class="text-xs text-[#E8D8B8]/70">Les changements restent dans le carnet. Annuler laisse la fiche inchangée.</p>
          </div>
          <button type="button" id="contact-edit-close" class="px-2.5 py-1 rounded-lg border border-[#C59A4A]/40 text-xs font-bold text-[#FAF6EE] cursor-pointer" aria-label="Fermer">Fermer</button>
        </div>
        <form id="beneficiary-edit-form" class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input type="hidden" name="id" value="${esc(editing.id)}" />
          <input name="fullName" required placeholder="Nom du bénéficiaire" value="${esc(editing.full_name)}" class="${inputCls} sm:col-span-2" />
          <select name="channel" class="${inputCls}">
            <option value="mobile_money" ${editing.channel === 'mobile_money' ? 'selected' : ''}>Mobile Money</option>
            <option value="virement" ${editing.channel === 'virement' ? 'selected' : ''}>Virement</option>
            <option value="paypal" ${editing.channel === 'paypal' ? 'selected' : ''}>PayPal</option>
            <option value="contact" ${editing.channel === 'contact' ? 'selected' : ''}>Contact</option>
          </select>
          <input name="phone" placeholder="Téléphone" value="${esc(editing.phone ?? '')}" class="${inputCls}" />
          <input name="country" placeholder="Pays" value="${esc(editing.country ?? '')}" class="${inputCls}" />
          <input name="operatorName" placeholder="Opérateur" value="${esc(editing.operator_name ?? '')}" class="${inputCls}" />
          <input name="iban" placeholder="IBAN" value="${esc(editing.iban ?? '')}" class="${inputCls}" />
          <input name="bic" placeholder="BIC" value="${esc(editing.bic ?? '')}" class="${inputCls}" />
          <input name="bankName" placeholder="Banque" value="${esc(editing.bank_name ?? '')}" class="${inputCls}" />
          <input name="paypalValue" placeholder="Identifiant PayPal ou email" value="${esc(editing.paypal_value ?? editing.email ?? '')}" class="${inputCls}" />
          <select name="senderId" class="${inputCls} sm:col-span-2">
            <option value="">Rattacher à un expéditeur (optionnel)</option>
            ${state.senders
              .map(
                (sender) =>
                  `<option value="${esc(sender.id)}" ${sender.id === linkedSenderId ? 'selected' : ''}>${esc(sender.full_name || sender.phone)} · ${esc(sender.phone)}</option>`
              )
              .join('')}
          </select>
          <div class="flex gap-2 sm:col-span-2 pt-1">
            <button type="submit" class="rounded-xl bg-[#C59A4A] text-[#171310] text-xs font-extrabold px-4 py-2 cursor-pointer">Enregistrer</button>
            <button type="button" id="beneficiary-edit-cancel" class="rounded-xl border border-[#C59A4A]/40 px-3 py-2 text-xs font-bold cursor-pointer">Annuler</button>
          </div>
        </form>
      </div>
    </div>`;
}
