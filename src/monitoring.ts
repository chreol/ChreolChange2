import './styles/main.css';
import { AdminAuthGate, getStoredSessionToken } from '@/components/receipt/AdminAuthGate';
import {
  clearActivityLog,
  getActivityLog,
  recordActivityEvent,
  type ActivityLogEntry,
} from '@/services/activityMonitor';
import { CHREOL_API_URL, getChreolApi } from '@/services/chreolApi';

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

type FilterMode = 'all' | 'errors' | 'ok';

interface HealthResult {
  checkedAt: string;
  healthOk: boolean;
  healthDetail: string;
  ratesOk: boolean;
  ratesDetail: string;
  latencyMs: number;
}

interface ServerAuditEntry {
  action?: string;
  detail?: string;
  actor?: string;
  project?: string;
  createdAt?: string;
}

class MonitoringApp {
  private root: HTMLElement;
  private filter: FilterMode = 'all';
  private search = '';
  private health: HealthResult | null = null;
  private serverAudit: ServerAuditEntry[] = [];
  private serverStatusText = '';
  private testing = false;

  constructor(root: HTMLElement) {
    this.root = root;
    this.attachGlobalErrorListeners();
    this.render();
    void this.runHealthCheck();
  }

  private attachGlobalErrorListeners(): void {
    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason instanceof Error ? event.reason.message : String(event.reason ?? 'Erreur promesse');
      if (/fetch|network|cors|api/i.test(reason)) {
        recordActivityEvent({
          method: 'RUNTIME',
          path: window.location.pathname,
          status: null,
          durationMs: 0,
          ok: false,
          error: reason,
        });
      }
    });
  }

  private async runHealthCheck(): Promise<void> {
    if (this.testing) return;
    this.testing = true;
    this.render();

    const started = performance.now();
    let healthOk = false;
    let healthDetail = '';
    let ratesOk = false;
    let ratesDetail = '';

    try {
      const h = await getChreolApi<{ ok?: boolean; status?: string }>('/public/health');
      healthOk = true;
      healthDetail = `OK (${h?.status || 'healthy'})`;
    } catch (err) {
      healthDetail = err instanceof Error ? err.message : 'Failed to fetch';
    }

    try {
      const r = await getChreolApi<{ sendRateFcfa?: number | null; withdrawalRateFcfa?: number | null }>(
        '/public/change/rates'
      );
      ratesOk = true;
      ratesDetail = `OK (envoi ${r?.sendRateFcfa ?? '-'} · retrait ${r?.withdrawalRateFcfa ?? '-'})`;
    } catch (err) {
      ratesDetail = err instanceof Error ? err.message : 'Failed to fetch';
    }

    const token = getStoredSessionToken();
    if (token) {
      try {
        const auditRes = await getChreolApi<{ items?: ServerAuditEntry[]; entries?: ServerAuditEntry[] }>(
          '/public/change/admin/audit',
          { Authorization: `Bearer ${token}` }
        );
        this.serverAudit = (auditRes?.items ?? auditRes?.entries ?? []).slice(0, 40);
        this.serverStatusText = `Connecté (${this.serverAudit.length} événements serveur chargés)`;
      } catch (err) {
        this.serverStatusText = `Audit admin indisponible : ${err instanceof Error ? err.message : 'erreur'}`;
      }
    } else {
      this.serverStatusText = 'Non connecté en admin (connectez-vous sur admin.html pour voir l’audit serveur)';
    }

    this.health = {
      checkedAt: new Date().toLocaleTimeString('fr-FR'),
      healthOk,
      healthDetail,
      ratesOk,
      ratesDetail,
      latencyMs: Math.round(performance.now() - started),
    };
    this.testing = false;
    this.render();
  }

  private filteredLogs(): ActivityLogEntry[] {
    const q = this.search.trim().toLowerCase();
    return getActivityLog().filter((item) => {
      if (this.filter === 'errors' && item.ok) return false;
      if (this.filter === 'ok' && !item.ok) return false;
      if (!q) return true;
      return `${item.method} ${item.path} ${item.error ?? ''} ${item.status ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }

  private exportLogs(): void {
    const data = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        apiUrl: CHREOL_API_URL,
        origin: window.location.origin,
        health: this.health,
        logs: getActivityLog(),
      },
      null,
      2
    );
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chreol-monitoring-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  private render(): void {
    const allLogs = getActivityLog();
    const errorCount = allLogs.filter((l) => !l.ok).length;
    const okCount = allLogs.filter((l) => l.ok).length;
    const logs = this.filteredLogs();

    this.root.innerHTML = `
      <div class="min-h-screen bg-[#100E0B] text-[#F3EEE4] px-4 py-6 sm:px-8">
        <div class="mx-auto max-w-6xl space-y-6">
          <header class="flex flex-wrap items-center justify-between gap-4 border-b border-[#4A4338]/60 pb-5">
            <div>
              <p class="text-[11px] font-bold uppercase tracking-[0.2em] text-[#C4A46A]">Surveillance &amp; Diagnostics</p>
              <h1 class="mt-1 text-2xl font-extrabold text-[#F3EEE4]">Centre d'Activité API — CHREOL EMPIRE</h1>
              <p class="mt-1 text-xs text-[#B5AD9F]">
                Hub cible : <code class="rounded bg-[#1A1713] px-1.5 py-0.5 text-[#C4A46A]">${esc(CHREOL_API_URL)}</code>
                · Origine : <code class="rounded bg-[#1A1713] px-1.5 py-0.5 text-[#F3EEE4]">${esc(window.location.origin)}</code>
              </p>
            </div>
            <div class="flex flex-wrap gap-2">
              <a href="./admin.html" class="rounded-lg border border-[#4A4338] px-3 py-2 text-xs font-bold text-[#F3EEE4] hover:border-[#C4A46A]">← Retour Admin</a>
              <button id="mon-test-btn" class="rounded-lg bg-[#C4A46A] px-4 py-2 text-xs font-extrabold text-[#100E0B] cursor-pointer">
                ${this.testing ? 'Test en cours…' : 'Tester chreolempireAPI'}
              </button>
            </div>
          </header>

          <section class="grid gap-4 sm:grid-cols-3">
            <div class="rounded-xl border border-[#4A4338]/70 bg-[#1A1713] p-4">
              <div class="text-[11px] font-bold uppercase tracking-wider text-[#B5AD9F]">État API (/public/health)</div>
              <div class="mt-2 text-sm font-extrabold ${this.health?.healthOk ? 'text-emerald-400' : 'text-red-400'}">
                ${this.health ? esc(this.health.healthDetail) : 'En attente…'}
              </div>
              <div class="mt-1 text-[11px] text-[#B5AD9F]">${this.health ? `Latence totale : ${this.health.latencyMs} ms · ${this.health.checkedAt}` : ''}</div>
            </div>
            <div class="rounded-xl border border-[#4A4338]/70 bg-[#1A1713] p-4">
              <div class="text-[11px] font-bold uppercase tracking-wider text-[#B5AD9F]">Taux publics (/public/change/rates)</div>
              <div class="mt-2 text-sm font-extrabold ${this.health?.ratesOk ? 'text-emerald-400' : 'text-red-400'}">
                ${this.health ? esc(this.health.ratesDetail) : 'En attente…'}
              </div>
              <div class="mt-1 text-[11px] text-[#B5AD9F]">Vérifie le CORS et la passerelle Supabase</div>
            </div>
            <div class="rounded-xl border border-[#4A4338]/70 bg-[#1A1713] p-4">
              <div class="text-[11px] font-bold uppercase tracking-wider text-[#B5AD9F]">Journal local navigateur</div>
              <div class="mt-2 text-sm font-extrabold text-[#F3EEE4]">
                ${allLogs.length} requêtes (<span class="text-emerald-400">${okCount} OK</span> · <span class="text-red-400">${errorCount} erreurs</span>)
              </div>
              <div class="mt-1 text-[11px] text-[#B5AD9F] truncate">${esc(this.serverStatusText)}</div>
            </div>
          </section>

          <section class="rounded-xl border border-[#4A4338]/70 bg-[#1A1713] p-4 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex flex-wrap items-center gap-2">
                <button data-filter="all" class="mon-filter rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${this.filter === 'all' ? 'bg-[#C4A46A] text-[#100E0B]' : 'border border-[#4A4338] text-[#B5AD9F]'}">Toutes (${allLogs.length})</button>
                <button data-filter="errors" class="mon-filter rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${this.filter === 'errors' ? 'bg-red-500 text-white' : 'border border-[#4A4338] text-[#B5AD9F]'}">Erreurs (${errorCount})</button>
                <button data-filter="ok" class="mon-filter rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${this.filter === 'ok' ? 'bg-emerald-500 text-white' : 'border border-[#4A4338] text-[#B5AD9F]'}">Succès (${okCount})</button>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <input id="mon-search" type="search" value="${esc(this.search)}" placeholder="Filtrer par route ou erreur…" class="rounded-lg border border-[#4A4338] bg-[#100E0B] px-3 py-1.5 text-xs text-[#F3EEE4] focus:border-[#C4A46A] focus:outline-none" />
                <button id="mon-export" class="rounded-lg border border-[#4A4338] px-3 py-1.5 text-xs font-bold text-[#F3EEE4] cursor-pointer hover:border-[#C4A46A]">Exporter JSON</button>
                <button id="mon-clear" class="rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-bold text-red-300 cursor-pointer hover:bg-red-500/10">Vider</button>
              </div>
            </div>

            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead>
                  <tr class="border-b border-[#4A4338]/70 text-[11px] uppercase tracking-wider text-[#B5AD9F]">
                    <th class="py-2 pr-3">Heure</th>
                    <th class="py-2 pr-3">Statut</th>
                    <th class="py-2 pr-3">Méthode</th>
                    <th class="py-2 pr-3">Endpoint</th>
                    <th class="py-2 pr-3">Durée</th>
                    <th class="py-2">Détail / Erreur</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[#4A4338]/30">
                  ${
                    logs.length === 0
                      ? '<tr><td colspan="6" class="py-6 text-center text-[#B5AD9F]">Aucune activité enregistrée pour ce filtre.</td></tr>'
                      : logs
                          .map(
                            (l) => `
                    <tr>
                      <td class="py-2 pr-3 whitespace-nowrap text-[#B5AD9F]">${esc(new Date(l.timestamp).toLocaleString('fr-FR'))}</td>
                      <td class="py-2 pr-3 whitespace-nowrap">
                        <span class="rounded px-1.5 py-0.5 text-[10px] font-bold ${l.ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'}">
                          ${l.ok ? `OK ${l.status ?? ''}` : l.status ? `ERR ${l.status}` : 'NETWORK / CORS'}
                        </span>
                      </td>
                      <td class="py-2 pr-3 font-mono text-[#C4A46A]">${esc(l.method)}</td>
                      <td class="py-2 pr-3 font-mono text-[#F3EEE4]">${esc(l.path)}</td>
                      <td class="py-2 pr-3 whitespace-nowrap text-[#B5AD9F]">${l.durationMs} ms</td>
                      <td class="py-2 ${l.ok ? 'text-[#B5AD9F]' : 'text-red-300'}">${esc(l.error ?? 'Succès')}</td>
                    </tr>`
                          )
                          .join('')
                  }
                </tbody>
              </table>
            </div>
          </section>

          ${
            this.serverAudit.length > 0
              ? `
          <section class="rounded-xl border border-[#4A4338]/70 bg-[#1A1713] p-4 space-y-3">
            <h2 class="text-sm font-extrabold text-[#C4A46A]">Audit Serveur (chreolempireAPI)</h2>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead>
                  <tr class="border-b border-[#4A4338]/70 text-[11px] uppercase tracking-wider text-[#B5AD9F]">
                    <th class="py-2 pr-3">Date</th>
                    <th class="py-2 pr-3">Projet</th>
                    <th class="py-2 pr-3">Action</th>
                    <th class="py-2 pr-3">Acteur</th>
                    <th class="py-2">Détail</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[#4A4338]/30">
                  ${this.serverAudit
                    .map(
                      (a) => `
                    <tr>
                      <td class="py-2 pr-3 whitespace-nowrap text-[#B5AD9F]">${esc(a.createdAt ? new Date(a.createdAt).toLocaleString('fr-FR') : '-')}</td>
                      <td class="py-2 pr-3 text-[#C4A46A]">${esc(a.project ?? '-')}</td>
                      <td class="py-2 pr-3 font-mono">${esc(a.action ?? '-')}</td>
                      <td class="py-2 pr-3 text-[#B5AD9F]">${esc(a.actor ?? '-')}</td>
                      <td class="py-2">${esc(a.detail ?? '-')}</td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </section>`
              : ''
          }
        </div>
      </div>
    `;

    this.root.querySelector('#mon-test-btn')?.addEventListener('click', () => void this.runHealthCheck());
    this.root.querySelectorAll<HTMLButtonElement>('.mon-filter').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.filter = (btn.dataset.filter as FilterMode) || 'all';
        this.render();
      });
    });
    this.root.querySelector<HTMLInputElement>('#mon-search')?.addEventListener('input', (e) => {
      this.search = (e.target as HTMLInputElement).value;
      this.render();
    });
    this.root.querySelector('#mon-export')?.addEventListener('click', () => this.exportLogs());
    this.root.querySelector('#mon-clear')?.addEventListener('click', () => {
      clearActivityLog();
      this.render();
    });
  }
}

const root = document.getElementById('monitoring-app');
if (root) {
  const gate = new AdminAuthGate(root, () => {
    new MonitoringApp(root);
  });
  void gate.checkAndMount();
}
