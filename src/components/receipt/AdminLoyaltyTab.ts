import type { LoyaltyAdminAccount, LoyaltyAdminCard } from '@/services/loyalty';

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderAdminLoyaltyTab(input: {
  query: string;
  cards: LoyaltyAdminCard[];
  accounts: LoyaltyAdminAccount[];
  accountsWithoutCard: LoyaltyAdminAccount[];
  selected: LoyaltyAdminCard | null;
  loading: boolean;
  scanMessage: string;
}): string {
  const selected = input.selected;
  return `
    <div class="space-y-5">
      <div class="rounded-2xl border border-[#C59A4A]/35 bg-[#171310] p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="text-lg font-extrabold text-[#FAF6EE]">FIDÉLITÉ</h2>
            <p class="text-xs text-[#E8D8B8]/70">Comptes, cartes, points, bonus, scan QR, rattachement, modification et suppression.</p>
          </div>
          <div class="flex flex-wrap gap-2 text-xs">
            <span class="px-3 py-1 rounded-full bg-[#C59A4A]/20 border border-[#C59A4A]/50 text-[#C59A4A] font-extrabold">Cartes : ${input.cards.length}</span>
            <span class="px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[#FAF6EE] font-bold">Comptes : ${input.accounts.length}</span>
            <span class="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 font-bold">Sans carte : ${input.accountsWithoutCard.length}</span>
            <button type="button" id="loyalty-admin-refresh" class="px-3 py-1.5 rounded-lg bg-[#241E19] border border-[#C59A4A]/40 text-[#FAF6EE] font-bold cursor-pointer">Actualiser</button>
          </div>
        </div>

        <form id="loyalty-admin-search" class="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
          <input id="loyalty-admin-query" type="text" value="${esc(input.query)}" placeholder="Compte, carte CHL, nom, téléphone ou email" class="rounded-xl border border-[#C59A4A]/35 bg-[#0e0b09] px-3.5 py-2 text-sm text-[#FAF6EE] placeholder-[#E8D8B8]/40 focus:border-[#C59A4A] focus:outline-none" />
          <button type="submit" class="px-4 py-2 rounded-xl bg-[#C59A4A] text-[#171310] text-xs font-extrabold cursor-pointer">Rechercher</button>
        </form>

        <div class="rounded-xl border border-[#C59A4A]/25 bg-[#0e0b09] p-4 space-y-3">
          <div class="text-xs font-extrabold uppercase tracking-wider text-[#C59A4A]">Canal de scan QR</div>
          <form id="loyalty-admin-scan-form" class="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
            <input id="loyalty-admin-scan-input" type="text" placeholder="Coller le QR ou le numéro CHL-..." class="rounded-xl border border-[#C59A4A]/35 bg-[#171310] px-3.5 py-2 text-sm text-[#FAF6EE]" />
            <button type="submit" class="px-4 py-2 rounded-xl bg-white text-[#171310] text-xs font-extrabold cursor-pointer">Lire le code</button>
          </form>
          <div class="flex flex-wrap gap-2">
            <input id="loyalty-admin-scan-file" type="file" accept="image/*" class="text-xs text-[#E8D8B8]" />
            <button type="button" id="loyalty-admin-camera-btn" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/40 text-xs font-bold text-[#E8D8B8] cursor-pointer">Ouvrir la caméra</button>
            <button type="button" id="loyalty-admin-camera-stop" class="px-3 py-1.5 rounded-lg border border-red-400/40 text-xs font-bold text-red-300 cursor-pointer">Arrêter la caméra</button>
          </div>
          <video id="loyalty-admin-camera" class="hidden w-full max-w-md rounded-xl border border-[#C59A4A]/30 bg-black" playsinline muted></video>
          ${input.scanMessage ? `<div class="text-xs text-[#E8D8B8]">${esc(input.scanMessage)}</div>` : ''}
        </div>
      </div>

      ${
        selected
          ? `
            <div class="rounded-2xl border border-[#C59A4A]/35 bg-[#171310] p-5 space-y-4">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div class="font-mono text-xl font-extrabold text-[#C59A4A]">${esc(selected.cardNumber)}</div>
                  <div class="text-sm text-[#FAF6EE]">${esc(selected.fullName)} · ${esc(selected.phone)} · ${esc(selected.email)}</div>
                  <div class="text-xs text-[#E8D8B8]/70">Inscription ${new Date(selected.registeredAt).toLocaleDateString('fr-FR')}${selected.memberNumber ? ` · Compte #${selected.memberNumber}` : ' · Sans compte lié'}${selected.accountBlocked ? ' · Compte bloqué' : ''}</div>
                  <div class="text-xs ${selected.cardBlocked || !selected.cardActive ? 'text-red-300' : 'text-emerald-300'}">Carte ${selected.cardBlocked ? 'bloquée' : 'débloquée'} · ${selected.cardActive ? 'active' : 'désactivée'}</div>
                  <div class="text-xs text-[#E8D8B8]/70">Parrain : ${selected.referredBy ? esc(selected.referredBy) : 'aucun'} · Récompense : ${selected.referralRewarded ? 'déjà versée' : 'en attente ou absente'}</div>
                </div>
                <div class="text-right">
                  <div class="text-3xl font-extrabold text-white">${selected.pointsBalance}</div>
                  <div class="text-xs text-emerald-300">${selected.euroValue.toFixed(2)} €</div>
                </div>
              </div>

              <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <form id="loyalty-admin-adjust-form" class="rounded-xl border border-white/10 p-3 space-y-2">
                  <div class="text-xs font-bold text-[#E8D8B8]">Ajouter ou retirer des points</div>
                  <input id="loyalty-admin-adjust-points" type="number" step="1" required placeholder="+50 ou -20" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#0e0b09] px-3 py-2 text-sm text-white" />
                  <input id="loyalty-admin-adjust-note" type="text" placeholder="Motif" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#0e0b09] px-3 py-2 text-sm text-white" />
                  <button type="submit" class="w-full py-2 rounded-lg bg-[#C59A4A] text-[#171310] text-xs font-extrabold cursor-pointer">Appliquer l’ajustement</button>
                </form>
                <form id="loyalty-admin-bonus-form" class="rounded-xl border border-white/10 p-3 space-y-2">
                  <div class="text-xs font-bold text-[#E8D8B8]">Bonus</div>
                  <input id="loyalty-admin-bonus-points" type="number" min="1" step="1" required placeholder="Points bonus" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#0e0b09] px-3 py-2 text-sm text-white" />
                  <input id="loyalty-admin-bonus-note" type="text" placeholder="Motif du bonus" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#0e0b09] px-3 py-2 text-sm text-white" />
                  <button type="submit" class="w-full py-2 rounded-lg bg-emerald-400 text-[#171310] text-xs font-extrabold cursor-pointer">Attribuer le bonus</button>
                </form>
                <form id="loyalty-admin-attach-form" class="rounded-xl border border-white/10 p-3 space-y-2">
                  <div class="text-xs font-bold text-[#E8D8B8]">Rattacher à une transaction</div>
                  <input id="loyalty-admin-order" type="text" required placeholder="N° de commande" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#0e0b09] px-3 py-2 text-sm text-white" />
                  <button type="submit" class="w-full py-2 rounded-lg bg-white text-[#171310] text-xs font-extrabold cursor-pointer">Rattacher la carte</button>
                </form>
              </div>

              <form id="loyalty-admin-edit-form" class="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input id="loyalty-admin-edit-name" type="text" required value="${esc(selected.fullName)}" class="rounded-lg border border-[#C59A4A]/35 bg-[#0e0b09] px-3 py-2 text-sm text-white" />
                <input id="loyalty-admin-edit-phone" type="tel" required value="${esc(selected.phone)}" class="rounded-lg border border-[#C59A4A]/35 bg-[#0e0b09] px-3 py-2 text-sm text-white" />
                <input id="loyalty-admin-edit-email" type="email" required value="${esc(selected.email)}" class="rounded-lg border border-[#C59A4A]/35 bg-[#0e0b09] px-3 py-2 text-sm text-white" />
                <button type="submit" class="rounded-lg border border-[#C59A4A]/50 text-[#C59A4A] text-xs font-extrabold cursor-pointer">Modifier la carte</button>
              </form>

              <div class="flex flex-wrap gap-2">
                <button type="button" id="loyalty-admin-toggle-block" class="px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer ${
                  selected.cardBlocked
                    ? 'border-emerald-500/50 text-emerald-300'
                    : 'border-amber-500/50 text-amber-300'
                }">${selected.cardBlocked ? 'Débloquer la carte' : 'Bloquer la carte'}</button>
                <button type="button" id="loyalty-admin-toggle-active" class="px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer ${
                  selected.cardActive
                    ? 'border-amber-500/50 text-amber-300'
                    : 'border-emerald-500/50 text-emerald-300'
                }">${selected.cardActive ? 'Désactiver la carte' : 'Réactiver la carte'}</button>
                <button type="button" id="loyalty-admin-resend" class="px-3 py-2 rounded-lg border border-[#C59A4A]/40 text-xs font-bold text-[#E8D8B8] cursor-pointer">Renvoyer par email</button>
                <button type="button" id="loyalty-admin-delete" class="px-3 py-2 rounded-lg border border-red-400/50 text-xs font-bold text-red-300 cursor-pointer">Supprimer de la base</button>
              </div>

              <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <div class="text-xs font-bold text-[#C59A4A] mb-2">Transactions liées</div>
                  ${
                    selected.orders.length
                      ? selected.orders
                          .map(
                            (order) =>
                              `<div class="text-xs text-[#E8D8B8] border-b border-white/5 py-1">${esc(order.order_number)} · ${esc(order.status)} · ${esc(order.amount_sent)} ${esc(order.currency_sent)}</div>`
                          )
                          .join('')
                      : '<div class="text-xs text-[#E8D8B8]/60">Aucune transaction liée.</div>'
                  }
                </div>
                <div>
                  <div class="text-xs font-bold text-[#C59A4A] mb-2">Mouvements de points</div>
                  ${
                    selected.ledger.length
                      ? selected.ledger
                          .map(
                            (row) =>
                              `<div class="flex justify-between text-xs text-[#E8D8B8] border-b border-white/5 py-1"><span>${esc(row.note || row.kind)}</span><strong>${row.points > 0 ? '+' : ''}${row.points}</strong></div>`
                          )
                          .join('')
                      : '<div class="text-xs text-[#E8D8B8]/60">Aucun mouvement.</div>'
                  }
                </div>
              </div>
            </div>
          `
          : ''
      }

      <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div class="rounded-2xl border border-[#C59A4A]/25 bg-[#171310] p-4 space-y-2">
          <div class="text-sm font-extrabold text-[#FAF6EE]">Cartes de fidélité</div>
          ${
            input.loading
              ? '<div class="text-xs text-[#E8D8B8]/70">Chargement…</div>'
              : input.cards.length
                ? input.cards
                    .map(
                      (card) => `
                        <button type="button" data-loyalty-open="${esc(card.cardNumber)}" class="w-full text-left rounded-xl border ${selected?.cardNumber === card.cardNumber ? 'border-[#C59A4A]' : 'border-white/10'} bg-[#0e0b09] p-3 cursor-pointer">
                          <div class="font-mono text-xs font-extrabold text-[#C59A4A]">${esc(card.cardNumber)} · ${card.pointsBalance} pts${card.cardBlocked ? ' · bloquée' : ''}${card.cardActive ? '' : ' · désactivée'}</div>
                          <div class="text-xs text-[#E8D8B8]">${esc(card.fullName)} · ${esc(card.phone)} · ${esc(card.email)}</div>
                        </button>`
                    )
                    .join('')
                : '<div class="text-xs text-[#E8D8B8]/70">Aucune carte.</div>'
          }
        </div>
        <div class="rounded-2xl border border-[#C59A4A]/25 bg-[#171310] p-4 space-y-2">
          <div class="text-sm font-extrabold text-[#FAF6EE]">Comptes clients</div>
          ${
            input.accounts.length
              ? input.accounts
                  .map((account) => {
                    const card = input.cards.find(
                      (item) => item.clientId === account.id || (account.email && item.email === account.email.toLowerCase())
                    );
                    return `
                      <button type="button" data-loyalty-account="${esc(card?.cardNumber ?? '')}" data-loyalty-account-query="${esc(account.email || account.phone)}" class="w-full text-left rounded-xl border border-white/10 bg-[#0e0b09] p-3 cursor-pointer">
                        <div class="text-xs font-extrabold text-white">#${account.member_number} · ${esc(account.full_name)}${account.is_blocked ? ' · bloqué' : ''}</div>
                        <div class="text-xs text-[#E8D8B8]">${esc(account.phone)} · ${esc(account.email ?? 'sans email')} · ${card ? esc(card.cardNumber) : 'pas encore de carte'}</div>
                      </button>`;
                  })
                  .join('')
              : '<div class="text-xs text-[#E8D8B8]/70">Aucun compte.</div>'
          }
        </div>
      </div>
    </div>
  `;
}
