import type { ClientProfile } from '@/services/clientOrders';

export interface ClientsTabFilter {
  search: string;
  status: 'ALL' | 'ACTIVE' | 'BLOCKED';
}

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderAdminClientsTab(
  clients: ClientProfile[],
  filter: ClientsTabFilter,
  editingClientId: string | null
): string {
  const q = filter.search.trim().toLowerCase();
  const filtered = clients.filter((c) => {
    if (filter.status === 'ACTIVE' && c.is_blocked) return false;
    if (filter.status === 'BLOCKED' && !c.is_blocked) return false;
    if (!q) return true;
    const hay = [
      `#${c.member_number}`,
      String(c.member_number),
      c.full_name,
      c.phone,
      c.email ?? '',
      c.admin_notes ?? '',
      c.auth_provider,
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  const activeCount = clients.filter((c) => !c.is_blocked).length;
  const blockedCount = clients.filter((c) => c.is_blocked).length;
  const lastMemberNumber = clients.reduce(
    (max, c) => (c.member_number > max ? c.member_number : max),
    50000
  );

  return `
    <div class="space-y-5">
      <div class="rounded-2xl border border-[#C59A4A]/35 bg-[#171310] p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="text-lg font-extrabold text-[#FAF6EE]">👥 Clients inscrits (#50001+)</h2>
            <p class="text-xs text-[#E8D8B8]/70">
              Compteur croissant automatique dès #50001 · Modifier, bloquer, réinitialiser le mot de passe ou supprimer un compte.
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span class="px-3 py-1 rounded-full bg-[#C59A4A]/20 border border-[#C59A4A]/50 text-[#C59A4A] font-extrabold">
              Total : ${clients.length}
            </span>
            <span class="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold">
              Actifs : ${activeCount}
            </span>
            <span class="px-3 py-1 rounded-full bg-red-500/15 border border-red-500/40 text-red-300 font-bold">
              Bloqués : ${blockedCount}
            </span>
            <span class="px-3 py-1 rounded-full bg-[#241E19] border border-[#C59A4A]/30 text-[#E8D8B8] font-mono">
              Dernier n° : #${lastMemberNumber >= 50001 ? lastMemberNumber : 50001}
            </span>
            <button type="button" id="btn-refresh-clients" class="px-3 py-1.5 rounded-lg bg-[#241E19] border border-[#C59A4A]/40 text-[#FAF6EE] font-bold hover:border-[#C59A4A] cursor-pointer">
              🔄 Actualiser
            </button>
          </div>
        </div>

        <form id="loyalty-admin-search" class="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
          <input id="loyalty-admin-query" type="text" placeholder="Carte perdue : nom, téléphone, email ou n° CHL" class="rounded-xl border border-[#C59A4A]/35 bg-[#0e0b09] px-3.5 py-2 text-sm text-[#FAF6EE] placeholder-[#E8D8B8]/40 focus:border-[#C59A4A] focus:outline-none" />
          <button type="submit" class="px-4 py-2 rounded-xl bg-[#C59A4A] text-[#171310] text-xs font-extrabold cursor-pointer">Retrouver la carte</button>
        </form>
        <div id="loyalty-admin-results" class="space-y-2"></div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            id="clients-search-input"
            type="text"
            value="${esc(filter.search)}"
            placeholder="Rechercher #50001, nom, téléphone, email..."
            class="sm:col-span-2 rounded-xl border border-[#C59A4A]/35 bg-[#0e0b09] px-3.5 py-2 text-sm text-[#FAF6EE] placeholder-[#E8D8B8]/40 focus:border-[#C59A4A] focus:outline-none"
          />
          <select
            id="clients-status-filter"
            class="rounded-xl border border-[#C59A4A]/35 bg-[#0e0b09] px-3.5 py-2 text-sm text-[#FAF6EE] focus:border-[#C59A4A] focus:outline-none"
          >
            <option value="ALL" ${filter.status === 'ALL' ? 'selected' : ''}>Tous les comptes (${clients.length})</option>
            <option value="ACTIVE" ${filter.status === 'ACTIVE' ? 'selected' : ''}>Actifs uniquement (${activeCount})</option>
            <option value="BLOCKED" ${filter.status === 'BLOCKED' ? 'selected' : ''}>Bloqués uniquement (${blockedCount})</option>
          </select>
        </div>
      </div>

      ${
        filtered.length === 0
          ? `<div class="rounded-2xl border border-dashed border-[#C59A4A]/30 bg-[#171310] p-8 text-center text-sm text-[#E8D8B8]/65">
               Aucun inscrit trouvé pour ce filtre.
             </div>`
          : `<div class="space-y-3">
               ${filtered
                 .map((c) => {
                   const isEditing = editingClientId === c.id;
                   return `
                     <div class="rounded-2xl border ${c.is_blocked ? 'border-red-500/50 bg-red-950/20' : 'border-[#C59A4A]/30 bg-[#171310]'} p-4 space-y-3">
                       <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                         <div class="space-y-1">
                           <div class="flex flex-wrap items-center gap-2">
                             <span class="px-2.5 py-0.5 rounded-full bg-[#C59A4A]/20 border border-[#C59A4A]/50 text-[#C59A4A] font-mono text-xs font-extrabold">
                               #${esc(c.member_number)}
                             </span>
                             <strong class="text-sm text-[#FAF6EE]">${esc(c.full_name)}</strong>
                             <span class="px-2 py-0.5 rounded-full bg-[#241E19] border border-[#C59A4A]/25 text-[10px] font-bold uppercase text-[#E8D8B8]/80">
                               ${c.auth_provider === 'google' ? 'Google' : 'Local'}
                             </span>
                             ${
                               c.wants_email_updates
                                 ? '<span class="px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/40 text-blue-300 text-[10px] font-bold">📧 Suivi Email</span>'
                                 : ''
                             }
                             ${
                               c.is_blocked
                                 ? '<span class="px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/50 text-red-300 text-[10px] font-extrabold">⛔ BLOQUÉ</span>'
                                 : '<span class="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">✓ Actif</span>'
                             }
                           </div>
                           <div class="text-xs text-[#E8D8B8]/80">
                             📱 ${esc(c.phone)} ${c.email ? `· ✉️ ${esc(c.email)}` : '· Pas d’email'} · Inscrit le ${new Date(c.created_at).toLocaleString('fr-FR')}
                           </div>
                           ${
                             c.admin_notes
                               ? `<div class="text-[11px] text-amber-300/85">📝 Note : ${esc(c.admin_notes)}</div>`
                               : ''
                           }
                         </div>

                         <div class="flex flex-wrap items-center gap-2">
                           <button type="button" data-client-edit-toggle="${esc(c.id)}" class="px-3 py-1.5 rounded-lg border border-[#C59A4A]/45 text-xs font-bold text-[#FAF6EE] hover:bg-[#C59A4A]/15 cursor-pointer">
                             ${isEditing ? '✖ Fermer' : '✏️ Modifier / MDP'}
                           </button>
                           <button type="button" data-client-toggle-block="${esc(c.id)}" data-blocked="${c.is_blocked ? '1' : '0'}" class="px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                             c.is_blocked
                               ? 'border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/15'
                               : 'border-amber-500/50 text-amber-300 hover:bg-amber-500/15'
                           }">
                             ${c.is_blocked ? '🔓 Débloquer' : '🔒 Bloquer'}
                           </button>
                           <button type="button" data-client-delete="${esc(c.id)}" data-client-label="#${esc(c.member_number)} ${esc(c.full_name)}" class="px-3 py-1.5 rounded-lg border border-red-500/50 text-xs font-bold text-red-300 hover:bg-red-500/15 cursor-pointer">
                             🗑️ Supprimer
                           </button>
                         </div>
                       </div>

                       ${
                         isEditing
                           ? `
                             <form data-client-edit-form="${esc(c.id)}" class="rounded-xl border border-[#C59A4A]/35 bg-[#0e0b09] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                               <div>
                                 <label class="block text-[11px] font-bold uppercase text-[#E8D8B8]/70 mb-1">Nom complet</label>
                                 <input name="fullName" type="text" required value="${esc(c.full_name)}" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#171310] px-3 py-2 text-xs text-[#FAF6EE]" />
                               </div>
                               <div>
                                 <label class="block text-[11px] font-bold uppercase text-[#E8D8B8]/70 mb-1">Téléphone</label>
                                 <input name="phone" type="tel" required value="${esc(c.phone)}" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#171310] px-3 py-2 text-xs text-[#FAF6EE]" />
                               </div>
                               <div>
                                 <label class="block text-[11px] font-bold uppercase text-[#E8D8B8]/70 mb-1">Email</label>
                                 <input name="email" type="email" value="${esc(c.email ?? '')}" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#171310] px-3 py-2 text-xs text-[#FAF6EE]" />
                               </div>
                               <div>
                                 <label class="block text-[11px] font-bold uppercase text-[#E8D8B8]/70 mb-1">Nouveau mot de passe (optionnel)</label>
                                 <input name="newPassword" type="password" minlength="4" placeholder="Laisser vide si inchangé" class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#171310] px-3 py-2 text-xs text-[#FAF6EE]" />
                               </div>
                               <div>
                                 <label class="block text-[11px] font-bold uppercase text-[#E8D8B8]/70 mb-1">Notes admin</label>
                                 <input name="adminNotes" type="text" value="${esc(c.admin_notes ?? '')}" placeholder="Remarque interne..." class="w-full rounded-lg border border-[#C59A4A]/35 bg-[#171310] px-3 py-2 text-xs text-[#FAF6EE]" />
                               </div>
                               <div class="flex flex-col justify-between gap-2">
                                 <label class="inline-flex items-center gap-2 text-xs text-[#FAF6EE] pt-4 cursor-pointer">
                                   <input name="wantsEmailUpdates" type="checkbox" ${c.wants_email_updates ? 'checked' : ''} class="rounded border-[#C59A4A]/50 bg-[#171310]" />
                                   <span>Recevoir emails de suivi</span>
                                 </label>
                                 <button type="submit" class="w-full py-2 rounded-lg bg-[#C59A4A] text-[#171310] font-extrabold text-xs cursor-pointer">
                                   💾 Enregistrer les modifications
                                 </button>
                               </div>
                             </form>
                           `
                           : ''
                       }
                     </div>
                   `;
                 })
                 .join('')}
             </div>`
      }
    </div>
  `;
}
