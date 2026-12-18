import type { ClientMessage, ClientProfile } from '@/services/clientOrders';

export interface ChatThreadSummary {
  threadKey: string;
  clientId: string | null;
  memberNumber: number | null;
  name: string;
  phone: string;
  email: string | null;
  unreadCount: number;
  lastMessage: ClientMessage;
  messages: ClientMessage[];
}

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildChatThreads(
  messages: ClientMessage[],
  profiles: ClientProfile[]
): ChatThreadSummary[] {
  const byKey = new Map<string, ChatThreadSummary>();
  const profileById = new Map(profiles.map((p) => [p.id, p]));

  for (const m of messages) {
    const key = m.client_id || `phone:${m.sender_phone}`;
    const prof = m.client_id ? profileById.get(m.client_id) : undefined;
    let thread = byKey.get(key);
    if (!thread) {
      thread = {
        threadKey: key,
        clientId: m.client_id,
        memberNumber: prof?.member_number ?? m.member_number ?? null,
        name: prof?.full_name ?? m.sender_name,
        phone: prof?.phone ?? m.sender_phone,
        email: prof?.email ?? m.sender_email,
        unreadCount: 0,
        lastMessage: m,
        messages: [],
      };
      byKey.set(key, thread);
    }
    thread.messages.push(m);
    thread.lastMessage = m;
    if (m.sender_role === 'client' && !m.is_read_by_admin) {
      thread.unreadCount += 1;
    }
  }

  return Array.from(byKey.values()).sort(
    (a, b) =>
      new Date(b.lastMessage.created_at).getTime() -
      new Date(a.lastMessage.created_at).getTime()
  );
}

export function countUnreadMessages(messages: ClientMessage[]): number {
  return messages.filter((m) => m.sender_role === 'client' && !m.is_read_by_admin).length;
}

export function renderAdminMessagingTab(
  messages: ClientMessage[],
  profiles: ClientProfile[],
  selectedThreadKey: string | null,
  searchQuery: string
): string {
  const threads = buildChatThreads(messages, profiles);
  const q = searchQuery.trim().toLowerCase();
  const filteredThreads = q
    ? threads.filter((t) =>
        [
          t.name,
          t.phone,
          t.email ?? '',
          t.memberNumber ? `#${t.memberNumber}` : '',
          t.lastMessage.message,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
    : threads;

  const activeThread =
    filteredThreads.find((t) => t.threadKey === selectedThreadKey) ??
    filteredThreads[0] ??
    null;

  const totalUnread = countUnreadMessages(messages);

  return `
    <div class="space-y-4">
      <div class="rounded-2xl border border-[#C59A4A]/35 bg-[#171310] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-lg font-extrabold text-[#FAF6EE]">💬 Messagerie &amp; Communications internes</h2>
          <p class="text-xs text-[#E8D8B8]/70">
            Conversations par client · Demande de preuve de paiement en 1 clic · Suppression auto des preuves après 7 jours.
          </p>
        </div>
        <div class="flex items-center gap-2">
          ${
            totalUnread > 0
              ? `<span class="px-3 py-1 rounded-full bg-red-500 text-white text-xs font-extrabold">${totalUnread} non lu(s)</span>`
              : `<span class="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold">Tout est lu</span>`
          }
          <button type="button" id="btn-refresh-messages" class="px-3 py-1.5 rounded-lg bg-[#241E19] border border-[#C59A4A]/40 text-xs font-bold text-[#FAF6EE] hover:border-[#C59A4A] cursor-pointer">
            🔄 Actualiser
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <!-- Liste des chats par utilisateur -->
        <div class="lg:col-span-4 rounded-2xl border border-[#C59A4A]/30 bg-[#171310] p-3 space-y-3">
          <input
            id="msg-search-input"
            type="text"
            value="${esc(searchQuery)}"
            placeholder="Rechercher client, #50001, tél..."
            class="w-full rounded-xl border border-[#C59A4A]/35 bg-[#0e0b09] px-3 py-2 text-xs text-[#FAF6EE] placeholder-[#E8D8B8]/40 focus:border-[#C59A4A] focus:outline-none"
          />
          <div class="space-y-2 max-h-[540px] overflow-y-auto pr-1">
            ${
              filteredThreads.length === 0
                ? `<div class="py-8 text-center text-xs text-[#E8D8B8]/60">Aucune conversation.</div>`
                : filteredThreads
                    .map((t) => {
                      const isActive = activeThread?.threadKey === t.threadKey;
                      return `
                        <button
                          type="button"
                          data-chat-thread="${esc(t.threadKey)}"
                          class="w-full text-left rounded-xl border p-3 transition-all cursor-pointer ${
                            isActive
                              ? 'border-[#C59A4A] bg-[#C59A4A]/15'
                              : 'border-[#27272A] bg-[#0e0b09] hover:border-[#C59A4A]/50'
                          }"
                        >
                          <div class="flex items-center justify-between gap-2">
                            <div class="flex items-center gap-1.5 min-w-0">
                              ${
                                t.memberNumber
                                  ? `<span class="px-1.5 py-0.5 rounded bg-[#C59A4A]/20 text-[#C59A4A] font-mono text-[10px] font-extrabold">#${esc(t.memberNumber)}</span>`
                                  : ''
                              }
                              <strong class="text-xs text-[#FAF6EE] truncate">${esc(t.name)}</strong>
                            </div>
                            ${
                              t.unreadCount > 0
                                ? `<span class="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-extrabold">${t.unreadCount}</span>`
                                : ''
                            }
                          </div>
                          <div class="text-[11px] text-[#E8D8B8]/70 mt-0.5">${esc(t.phone)}</div>
                          <div class="text-[11px] text-zinc-400 truncate mt-1">${esc(t.lastMessage.message)}</div>
                        </button>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>

        <!-- Fil de conversation sélectionné -->
        <div class="lg:col-span-8 rounded-2xl border border-[#C59A4A]/30 bg-[#171310] p-4 space-y-4">
          ${
            !activeThread
              ? `<div class="py-16 text-center text-sm text-[#E8D8B8]/60">Sélectionnez une conversation à gauche pour afficher les messages.</div>`
              : `
                <!-- Détails utilisateur & action 1 clic -->
                <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#C59A4A]/25 pb-3">
                  <div>
                    <div class="flex items-center gap-2">
                      ${
                        activeThread.memberNumber
                          ? `<span class="px-2 py-0.5 rounded-full bg-[#C59A4A]/20 border border-[#C59A4A]/50 text-[#C59A4A] font-mono text-xs font-extrabold">#${esc(activeThread.memberNumber)}</span>`
                          : ''
                      }
                      <h3 class="text-sm font-extrabold text-[#FAF6EE]">${esc(activeThread.name)}</h3>
                    </div>
                    <div class="text-xs text-[#E8D8B8]/75 mt-0.5">
                      📱 ${esc(activeThread.phone)} ${activeThread.email ? `· ✉️ ${esc(activeThread.email)}` : '· Pas d’email'}
                    </div>
                  </div>
                  <button
                    type="button"
                    id="btn-request-proof-1click"
                    data-thread-key="${esc(activeThread.threadKey)}"
                    class="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#171310] text-xs font-extrabold shadow cursor-pointer"
                  >
                    📄 Demander preuve de paiement (1 clic)
                  </button>
                </div>

                <!-- Messages -->
                <div class="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                  ${activeThread.messages
                    .map((m) => {
                      const isAdmin = m.sender_role === 'admin';
                      return `
                        <div class="flex ${isAdmin ? 'justify-end' : 'justify-start'}">
                          <div class="max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs space-y-1.5 ${
                            m.message_type === 'PROOF_REQUEST'
                              ? 'bg-amber-500/20 border border-amber-400/50 text-amber-100'
                              : isAdmin
                                ? 'bg-[#C59A4A]/20 border border-[#C59A4A]/50 text-[#FAF6EE]'
                                : 'bg-[#0e0b09] border border-[#27272A] text-zinc-200'
                          }">
                            <div class="flex items-center justify-between gap-3 text-[10px] opacity-75">
                              <span class="font-bold">${isAdmin ? '🛡️ Support CHREOL' : esc(m.sender_name)}</span>
                              <span>${new Date(m.created_at).toLocaleString('fr-FR')}</span>
                            </div>
                            ${
                              m.subject && m.sender_role === 'client'
                                ? `<div class="text-[11px] font-bold text-[#C59A4A]">${esc(m.subject)}</div>`
                                : ''
                            }
                            <div class="whitespace-pre-wrap">${esc(m.message)}</div>
                            ${
                              m.proof_path
                                ? `<div class="pt-1">
                                     <button type="button" data-msg-open-proof="${esc(m.proof_path)}" class="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[11px] font-bold cursor-pointer">
                                       📄 Voir la preuve de paiement
                                     </button>
                                   </div>`
                                : ''
                            }
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>

                <!-- Réponse Admin -->
                <form id="admin-chat-reply-form" data-thread-key="${esc(activeThread.threadKey)}" class="flex gap-2 pt-2 border-t border-[#C59A4A]/20">
                  <input
                    id="admin-chat-reply-input"
                    type="text"
                    required
                    placeholder="Répondre au client..."
                    class="flex-1 rounded-xl border border-[#C59A4A]/35 bg-[#0e0b09] px-3.5 py-2.5 text-sm text-[#FAF6EE] placeholder-[#E8D8B8]/40 focus:border-[#C59A4A] focus:outline-none"
                  />
                  <button type="submit" class="px-4 py-2.5 rounded-xl bg-[#C59A4A] text-[#171310] font-extrabold text-xs cursor-pointer">
                    📩 Envoyer
                  </button>
                </form>
              `
          }
        </div>
      </div>
    </div>
  `;
}
