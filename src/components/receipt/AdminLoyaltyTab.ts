import type { LoyaltyAdminAccount, LoyaltyAdminCard } from '@/services/loyalty';
import {
  LOYALTY_ADMIN_STATUS_LABEL,
  loyaltyAdminStatus,
  type LoyaltyAdminStatus,
} from '@/services/adminBulkMutations';
import {
  renderBulkActionBar,
  renderRowSelectCheckbox,
  renderSelectAllCheckbox,
} from '@/components/receipt/adminBulkSelect';

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LOYALTY_STATUS_OPTIONS = (Object.keys(LOYALTY_ADMIN_STATUS_LABEL) as LoyaltyAdminStatus[]).map((value) => ({
  value,
  label: LOYALTY_ADMIN_STATUS_LABEL[value],
}));

function loyaltyBulkButtons(list: string): string {
  return `
    <button type="button" data-bulk-block="${esc(list)}" class="px-3 py-1.5 rounded-lg border border-[#D0894A]/50 text-xs font-bold text-[#D0894A] cursor-pointer">Bloquer</button>
    <button type="button" data-bulk-unblock="${esc(list)}" class="px-3 py-1.5 rounded-lg border border-[#8EAA88]/50 text-xs font-bold text-[#8EAA88] cursor-pointer">Débloquer</button>
    <button type="button" data-bulk-activate="${esc(list)}" class="px-3 py-1.5 rounded-lg border border-[#8EAA88]/50 text-xs font-bold text-[#8EAA88] cursor-pointer">Activer</button>
    <button type="button" data-bulk-deactivate="${esc(list)}" class="px-3 py-1.5 rounded-lg border border-[#D0894A]/50 text-xs font-bold text-[#D0894A] cursor-pointer">Désactiver</button>
  `;
}

function statusSelect(kind: 'card' | 'account', id: string, status: LoyaltyAdminStatus): string {
  const attr = kind === 'card' ? 'data-loyalty-card-status' : 'data-loyalty-account-status';
  return `
    <select ${attr}="${esc(id)}" class="rounded-lg border border-[#C4A46A]/35 bg-[#1A1713] px-2 py-1 text-[11px] font-bold text-[#F3EEE4]">
      ${LOYALTY_STATUS_OPTIONS.map(
        (option) => `<option value="${option.value}" ${status === option.value ? 'selected' : ''}>${option.label}</option>`
      ).join('')}
    </select>
  `;
}

export function renderAdminLoyaltyTab(input: {
  query: string;
  cards: LoyaltyAdminCard[];
  accounts: LoyaltyAdminAccount[];
  accountsWithoutCard: LoyaltyAdminAccount[];
  selected: LoyaltyAdminCard | null;
  loading: boolean;
  scanMessage: string;
  selectedCardNumbers?: Iterable<string>;
  selectedAccountIds?: Iterable<string>;
  editingAccountId?: string | null;
  editingCardNumber?: string | null;
}): string {
  const selected = input.selected;
  const selectedCardNumbers = new Set(input.selectedCardNumbers ?? []);
  const selectedAccountIds = new Set(input.selectedAccountIds ?? []);
  const editingAccountId = input.editingAccountId ?? null;
  const editingCardNumber = input.editingCardNumber ?? null;

  return `
    <div class="space-y-5">
      <div class="rounded-2xl border border-[#C4A46A]/35 bg-[#1A1713] p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="text-lg font-extrabold text-[#F3EEE4]">FIDÉLITÉ</h2>
            <p class="text-xs text-[#B5AD9F]">Comptes, cartes, points, bonus, scan QR, rattachement, modification et suppression.</p>
          </div>
          <div class="flex flex-wrap gap-2 text-xs">
            <span class="px-3 py-1 rounded-full bg-[#C4A46A]/20 border border-[#C4A46A]/50 text-[#C4A46A] font-extrabold">Cartes : ${input.cards.length}</span>
            <span class="px-3 py-1 rounded-full bg-[#F3EEE4]/10 border border-[#4A4338] text-[#F3EEE4] font-bold">Comptes : ${input.accounts.length}</span>
            <span class="px-3 py-1 rounded-full bg-[#D0894A]/15 border border-[#D0894A]/40 text-[#D0894A] font-bold">Sans carte : ${input.accountsWithoutCard.length}</span>
            <button type="button" id="loyalty-admin-refresh" class="px-3 py-1.5 rounded-lg bg-[#1A1713] border border-[#C4A46A]/40 text-[#F3EEE4] font-bold cursor-pointer">Actualiser</button>
          </div>
        </div>

        <form id="loyalty-admin-search" class="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
          <input id="loyalty-admin-query" type="text" value="${esc(input.query)}" placeholder="Compte, carte CHL, nom, téléphone ou email" class="rounded-xl border border-[#C4A46A]/35 bg-[#100E0B] px-3.5 py-2 text-sm text-[#F3EEE4] placeholder-[#B5AD9F] focus:border-[#C4A46A] focus:outline-none" />
          <button type="submit" class="px-4 py-2 rounded-xl bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">Rechercher</button>
        </form>

        <div class="rounded-xl border border-[#C4A46A]/25 bg-[#100E0B] p-4 space-y-3">
          <div class="text-xs font-extrabold uppercase tracking-wider text-[#C4A46A]">Canal de scan QR</div>
          <form id="loyalty-admin-scan-form" class="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
            <input id="loyalty-admin-scan-input" type="text" placeholder="Coller le QR ou le numéro CHL-..." class="rounded-xl border border-[#C4A46A]/35 bg-[#1A1713] px-3.5 py-2 text-sm text-[#F3EEE4]" />
            <button type="submit" class="px-4 py-2 rounded-xl bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">Lire le code</button>
          </form>
          <div class="flex flex-wrap gap-2">
            <input id="loyalty-admin-scan-file" type="file" accept="image/*" class="text-xs text-[#F3EEE4]" />
            <button type="button" id="loyalty-admin-camera-btn" class="px-3 py-1.5 rounded-lg border border-[#C4A46A]/40 text-xs font-bold text-[#F3EEE4] cursor-pointer">Ouvrir la caméra</button>
            <button type="button" id="loyalty-admin-camera-stop" class="px-3 py-1.5 rounded-lg border border-red-400/40 text-xs font-bold text-red-300 cursor-pointer">Arrêter la caméra</button>
          </div>
          <video id="loyalty-admin-camera" class="hidden w-full max-w-md rounded-xl border border-[#C4A46A]/30 bg-black" playsinline muted></video>
          ${input.scanMessage ? `<div class="text-xs text-[#F3EEE4]">${esc(input.scanMessage)}</div>` : ''}
        </div>
      </div>

      ${
        selected
          ? `
            <div class="rounded-2xl border border-[#C4A46A]/35 bg-[#1A1713] p-5 space-y-4">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div class="font-mono text-xl font-extrabold text-[#C4A46A]">${esc(selected.cardNumber)}</div>
                  <div class="text-sm text-[#F3EEE4]">${esc(selected.fullName)} · ${esc(selected.phone)} · ${esc(selected.email)}</div>
                  <div class="text-xs text-[#B5AD9F]">Inscription ${new Date(selected.registeredAt).toLocaleDateString('fr-FR')}${selected.memberNumber ? ` · Compte #${selected.memberNumber}` : ' · Sans compte lié'}${selected.accountBlocked ? ' · Compte bloqué' : ''}${selected.accountActive === false ? ' · Compte désactivé' : ''}</div>
                  <div class="text-xs ${selected.cardBlocked || !selected.cardActive ? 'text-red-300' : 'text-[#8EAA88]'}">Carte ${selected.cardBlocked ? 'bloquée' : 'débloquée'} · ${selected.cardActive ? 'active' : 'désactivée'}</div>
                  <div class="text-xs text-[#B5AD9F]">Parrain : ${selected.referredBy ? esc(selected.referredBy) : 'aucun'} · Récompense : ${selected.referralRewarded ? 'déjà versée' : 'en attente ou absente'}</div>
                </div>
                <div class="text-right">
                  <div class="text-3xl font-extrabold text-[#F3EEE4]">${selected.pointsBalance}</div>
                  <div class="text-xs text-[#8EAA88]">${selected.euroValue.toFixed(2)} €</div>
                </div>
              </div>

              <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <form id="loyalty-admin-adjust-form" class="rounded-xl border border-[#4A4338] p-3 space-y-2">
                  <div class="text-xs font-bold text-[#F3EEE4]">Ajouter ou retirer des points</div>
                  <input id="loyalty-admin-adjust-points" type="number" step="1" required placeholder="+50 ou -20" class="w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4]" />
                  <input id="loyalty-admin-adjust-note" type="text" placeholder="Motif" class="w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4]" />
                  <button type="submit" class="w-full py-2 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">Appliquer l’ajustement</button>
                </form>
                <form id="loyalty-admin-bonus-form" class="rounded-xl border border-[#4A4338] p-3 space-y-2">
                  <div class="text-xs font-bold text-[#F3EEE4]">Bonus</div>
                  <input id="loyalty-admin-bonus-points" type="number" min="1" step="1" required placeholder="Points bonus" class="w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4]" />
                  <input id="loyalty-admin-bonus-note" type="text" placeholder="Motif du bonus" class="w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4]" />
                  <button type="submit" class="w-full py-2 rounded-lg bg-[#8EAA88] text-[#100E0B] text-xs font-extrabold cursor-pointer">Attribuer le bonus</button>
                </form>
                <form id="loyalty-admin-attach-form" class="rounded-xl border border-[#4A4338] p-3 space-y-2">
                  <div class="text-xs font-bold text-[#F3EEE4]">Rattacher à une transaction</div>
                  <input id="loyalty-admin-order" type="text" required placeholder="N° de commande" class="w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4]" />
                  <button type="submit" class="w-full py-2 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">Rattacher la carte</button>
                </form>
              </div>

              <form id="loyalty-admin-edit-form" class="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input id="loyalty-admin-edit-name" type="text" required value="${esc(selected.fullName)}" class="rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4]" />
                <input id="loyalty-admin-edit-phone" type="tel" required value="${esc(selected.phone)}" class="rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4]" />
                <input id="loyalty-admin-edit-email" type="email" required value="${esc(selected.email)}" class="rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4]" />
                <button type="submit" class="rounded-lg border border-[#C4A46A]/50 text-[#C4A46A] text-xs font-extrabold cursor-pointer">Modifier la carte</button>
              </form>

              <div class="flex flex-wrap gap-2">
                ${statusSelect('card', selected.cardNumber, loyaltyAdminStatus({ blocked: selected.cardBlocked, active: selected.cardActive }))}
                <button type="button" id="loyalty-admin-toggle-block" class="px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer ${
                  selected.cardBlocked
                    ? 'border-[#8EAA88]/50 text-[#8EAA88]'
                    : 'border-[#D0894A]/50 text-[#D0894A]'
                }">${selected.cardBlocked ? 'Débloquer la carte' : 'Bloquer la carte'}</button>
                <button type="button" id="loyalty-admin-toggle-active" class="px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer ${
                  selected.cardActive
                    ? 'border-[#D0894A]/50 text-[#D0894A]'
                    : 'border-[#8EAA88]/50 text-[#8EAA88]'
                }">${selected.cardActive ? 'Désactiver la carte' : 'Réactiver la carte'}</button>
                <button type="button" id="loyalty-admin-copy" class="px-3 py-2 rounded-lg border border-[#C4A46A]/40 text-xs font-bold text-[#F3EEE4] cursor-pointer">Copier le code</button>
                <button type="button" id="loyalty-admin-resend" class="px-3 py-2 rounded-lg border border-[#C4A46A]/40 text-xs font-bold text-[#F3EEE4] cursor-pointer">Renvoyer par email</button>
                <button type="button" id="loyalty-admin-delete" class="px-3 py-2 rounded-lg border border-red-400/50 text-xs font-bold text-red-300 cursor-pointer">Supprimer de la base</button>
              </div>

              <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <div class="text-xs font-bold text-[#C4A46A] mb-2">Transactions liées</div>
                  ${
                    selected.orders.length
                      ? selected.orders
                          .map(
                            (order) =>
                              `<div class="text-xs text-[#F3EEE4] border-b border-[#4A4338] py-1">${esc(order.order_number)} · ${esc(order.status)} · ${esc(order.amount_sent)} ${esc(order.currency_sent)}</div>`
                          )
                          .join('')
                      : '<div class="text-xs text-[#B5AD9F]">Aucune transaction liée.</div>'
                  }
                </div>
                <div>
                  <div class="text-xs font-bold text-[#C4A46A] mb-2">Mouvements de points</div>
                  ${
                    selected.ledger.length
                      ? selected.ledger
                          .map(
                            (row) =>
                              `<div class="flex justify-between text-xs text-[#F3EEE4] border-b border-[#4A4338] py-1"><span>${esc(row.note || row.kind)}</span><strong>${row.points > 0 ? '+' : ''}${row.points}</strong></div>`
                          )
                          .join('')
                      : '<div class="text-xs text-[#B5AD9F]">Aucun mouvement.</div>'
                  }
                </div>
              </div>
            </div>
          `
          : ''
      }

      <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div class="rounded-2xl border border-[#C4A46A]/25 bg-[#1A1713] p-4 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="text-sm font-extrabold text-[#F3EEE4]">Cartes de fidélité</div>
            ${renderSelectAllCheckbox(
              'loyalty-cards',
              input.cards.map((card) => card.cardNumber),
              selectedCardNumbers
            )}
          </div>
          ${renderBulkActionBar({
            list: 'loyalty-cards',
            count: selectedCardNumbers.size,
            statusOptions: LOYALTY_STATUS_OPTIONS,
            extraButtons: loyaltyBulkButtons('loyalty-cards'),
          })}
          ${
            input.loading
              ? '<div class="text-xs text-[#B5AD9F]">Chargement…</div>'
              : input.cards.length
                ? input.cards
                    .map((card) => {
                      const status = loyaltyAdminStatus({ blocked: card.cardBlocked, active: card.cardActive });
                      const isEditing = editingCardNumber === card.cardNumber;
                      return `
                        <div class="rounded-xl border ${selected?.cardNumber === card.cardNumber ? 'border-[#C4A46A]' : 'border-[#4A4338]'} bg-[#100E0B] p-3 space-y-2">
                          <div class="flex items-start gap-2">
                            ${renderRowSelectCheckbox('loyalty-cards', card.cardNumber, selectedCardNumbers.has(card.cardNumber))}
                            <button type="button" data-loyalty-open="${esc(card.cardNumber)}" class="flex-1 text-left cursor-pointer">
                              <div class="font-mono text-xs font-extrabold text-[#C4A46A]">${esc(card.cardNumber)} · ${card.pointsBalance} pts · ${LOYALTY_ADMIN_STATUS_LABEL[status]}</div>
                              <div class="text-xs text-[#F3EEE4]">${esc(card.fullName)} · ${esc(card.phone)} · ${esc(card.email)}</div>
                            </button>
                          </div>
                          <div class="flex flex-wrap gap-1.5">
                            <button type="button" data-loyalty-open="${esc(card.cardNumber)}" class="px-2 py-1 rounded-lg border border-[#C4A46A]/40 text-[11px] font-bold text-[#F3EEE4] cursor-pointer">Voir</button>
                            <button type="button" data-loyalty-card-edit="${esc(card.cardNumber)}" class="px-2 py-1 rounded-lg border border-[#C4A46A]/40 text-[11px] font-bold text-[#F3EEE4] cursor-pointer">${isEditing ? 'Fermer' : 'Modifier'}</button>
                            ${statusSelect('card', card.cardNumber, status)}
                            <button type="button" data-loyalty-card-block="${esc(card.cardNumber)}" data-blocked="${card.cardBlocked ? '1' : '0'}" class="px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${card.cardBlocked ? 'border-[#8EAA88]/50 text-[#8EAA88]' : 'border-[#D0894A]/50 text-[#D0894A]'}">${card.cardBlocked ? 'Débloquer' : 'Bloquer'}</button>
                            <button type="button" data-loyalty-card-active="${esc(card.cardNumber)}" data-active="${card.cardActive ? '1' : '0'}" class="px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${card.cardActive ? 'border-[#D0894A]/50 text-[#D0894A]' : 'border-[#8EAA88]/50 text-[#8EAA88]'}">${card.cardActive ? 'Désactiver' : 'Activer'}</button>
                            <button type="button" data-loyalty-card-copy="${esc(card.cardNumber)}" class="px-2 py-1 rounded-lg border border-[#4A4338] text-[11px] font-bold text-[#F3EEE4] cursor-pointer">Copier</button>
                            <button type="button" data-loyalty-card-adjust="${esc(card.cardNumber)}" class="px-2 py-1 rounded-lg border border-[#4A4338] text-[11px] font-bold text-[#F3EEE4] cursor-pointer">Points</button>
                            <button type="button" data-loyalty-card-resend="${esc(card.cardNumber)}" class="px-2 py-1 rounded-lg border border-[#4A4338] text-[11px] font-bold text-[#F3EEE4] cursor-pointer">Email</button>
                            <button type="button" data-loyalty-card-delete="${esc(card.cardNumber)}" class="px-2 py-1 rounded-lg border border-red-400/50 text-[11px] font-bold text-red-300 cursor-pointer">Supprimer</button>
                          </div>
                          ${
                            isEditing
                              ? `<form data-loyalty-card-edit-form="${esc(card.cardNumber)}" class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                  <input name="fullName" required value="${esc(card.fullName)}" class="rounded-lg border border-[#C4A46A]/35 bg-[#1A1713] px-2 py-1.5 text-xs text-[#F3EEE4]" />
                                  <input name="phone" required value="${esc(card.phone)}" class="rounded-lg border border-[#C4A46A]/35 bg-[#1A1713] px-2 py-1.5 text-xs text-[#F3EEE4]" />
                                  <input name="email" type="email" required value="${esc(card.email)}" class="rounded-lg border border-[#C4A46A]/35 bg-[#1A1713] px-2 py-1.5 text-xs text-[#F3EEE4]" />
                                  <button type="submit" class="sm:col-span-3 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold py-1.5 cursor-pointer">Enregistrer la carte</button>
                                </form>`
                              : ''
                          }
                        </div>`;
                    })
                    .join('')
                : '<div class="text-xs text-[#B5AD9F]">Aucune carte.</div>'
          }
        </div>
        <div class="rounded-2xl border border-[#C4A46A]/25 bg-[#1A1713] p-4 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="text-sm font-extrabold text-[#F3EEE4]">Comptes clients</div>
            ${renderSelectAllCheckbox(
              'loyalty-accounts',
              input.accounts.map((account) => account.id),
              selectedAccountIds
            )}
          </div>
          ${renderBulkActionBar({
            list: 'loyalty-accounts',
            count: selectedAccountIds.size,
            statusOptions: LOYALTY_STATUS_OPTIONS,
            extraButtons: loyaltyBulkButtons('loyalty-accounts'),
          })}
          ${
            input.accounts.length
              ? input.accounts
                  .map((account) => {
                    const card = input.cards.find(
                      (item) => item.clientId === account.id || (account.email && item.email === account.email.toLowerCase())
                    );
                    const status = loyaltyAdminStatus({
                      blocked: account.is_blocked,
                      active: account.is_active !== false,
                    });
                    const isEditing = editingAccountId === account.id;
                    return `
                      <div class="rounded-xl border border-[#4A4338] bg-[#100E0B] p-3 space-y-2">
                        <div class="flex items-start gap-2">
                          ${renderRowSelectCheckbox('loyalty-accounts', account.id, selectedAccountIds.has(account.id))}
                          <button type="button" data-loyalty-account="${esc(card?.cardNumber ?? '')}" data-loyalty-account-query="${esc(account.email || account.phone)}" class="flex-1 text-left cursor-pointer">
                            <div class="text-xs font-extrabold text-[#F3EEE4]">#${account.member_number} · ${esc(account.full_name)} · ${LOYALTY_ADMIN_STATUS_LABEL[status]}</div>
                            <div class="text-xs text-[#F3EEE4]">${esc(account.phone)} · ${esc(account.email ?? 'sans email')} · ${card ? esc(card.cardNumber) : 'pas encore de carte'}</div>
                            ${account.admin_notes ? `<div class="text-[11px] text-[#D0894A]/85">Note : ${esc(account.admin_notes)}</div>` : ''}
                          </button>
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                          <button type="button" data-loyalty-account="${esc(card?.cardNumber ?? '')}" data-loyalty-account-query="${esc(account.email || account.phone)}" class="px-2 py-1 rounded-lg border border-[#C4A46A]/40 text-[11px] font-bold text-[#F3EEE4] cursor-pointer">Voir</button>
                          <button type="button" data-loyalty-account-edit="${esc(account.id)}" class="px-2 py-1 rounded-lg border border-[#C4A46A]/40 text-[11px] font-bold text-[#F3EEE4] cursor-pointer">${isEditing ? 'Fermer' : 'Modifier'}</button>
                          ${statusSelect('account', account.id, status)}
                          <button type="button" data-loyalty-account-block="${esc(account.id)}" data-blocked="${account.is_blocked ? '1' : '0'}" class="px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${account.is_blocked ? 'border-[#8EAA88]/50 text-[#8EAA88]' : 'border-[#D0894A]/50 text-[#D0894A]'}">${account.is_blocked ? 'Débloquer' : 'Bloquer'}</button>
                          <button type="button" data-loyalty-account-active="${esc(account.id)}" data-active="${account.is_active === false ? '0' : '1'}" class="px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${account.is_active === false ? 'border-[#8EAA88]/50 text-[#8EAA88]' : 'border-[#D0894A]/50 text-[#D0894A]'}">${account.is_active === false ? 'Activer' : 'Désactiver'}</button>
                          <button type="button" data-loyalty-account-delete="${esc(account.id)}" data-account-label="#${esc(account.member_number)} ${esc(account.full_name)}" class="px-2 py-1 rounded-lg border border-red-400/50 text-[11px] font-bold text-red-300 cursor-pointer">Supprimer</button>
                        </div>
                        ${
                          isEditing
                            ? `<form data-loyalty-account-edit-form="${esc(account.id)}" class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input name="fullName" required value="${esc(account.full_name)}" class="rounded-lg border border-[#C4A46A]/35 bg-[#1A1713] px-2 py-1.5 text-xs text-[#F3EEE4]" />
                                <input name="phone" required value="${esc(account.phone)}" class="rounded-lg border border-[#C4A46A]/35 bg-[#1A1713] px-2 py-1.5 text-xs text-[#F3EEE4]" />
                                <input name="email" type="email" value="${esc(account.email ?? '')}" class="rounded-lg border border-[#C4A46A]/35 bg-[#1A1713] px-2 py-1.5 text-xs text-[#F3EEE4]" />
                                <input name="adminNotes" value="${esc(account.admin_notes ?? '')}" placeholder="Notes admin" class="rounded-lg border border-[#C4A46A]/35 bg-[#1A1713] px-2 py-1.5 text-xs text-[#F3EEE4]" />
                                <button type="submit" class="sm:col-span-2 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold py-1.5 cursor-pointer">Enregistrer le compte</button>
                              </form>`
                            : ''
                        }
                      </div>`;
                  })
                  .join('')
              : '<div class="text-xs text-[#B5AD9F]">Aucun compte.</div>'
          }
        </div>
      </div>
    </div>
  `;
}
