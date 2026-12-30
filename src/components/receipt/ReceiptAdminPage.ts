import type {
  DispatchSettings,
  MobileMoneyOperator,
  PayPalIdentifierType,
  ReceiptChannel,
  ReceiptFormData,
  ReceiptServiceType,
  ReceiptStats,
  ReceiptStatus,
  SavedReceiptRecord,
  SupabaseReceiptRow,
} from '@/types/receipt';
import { calculateCommission, currentExchangeRateFcfa } from '@/services/receiptCommission';
import { applyNetworkToSelects, enhancePhoneInputs, setPhoneDial } from '@/components/PhoneField';
import {
  clearChannelDraft,
  clearDraft,
  clearSortiesDraft,
  generateLocalControlCode,
  getDateKey,
  loadActionFooterText,
  loadChannelDraft,
  loadDraft,
  loadSortiesDraft,
  nextReceiptNumberFromSaved,
  nextSortieNumberFromSaved,
  peekNextReceiptNumber,
  resetDailyCounter,
  saveActionFooterText,
  saveChannelDraft,
  saveDraft,
  saveSortiesDraft,
} from '@/services/receiptStorage';
import {
  getRecipientDisplayName,
  sanitizeFilenameSegment,
  validateReceiptForm,
} from '@/services/receiptValidation';
import {
  loadReceiptInlineAssets,
  saveCustomAssetBase64,
  setSelectedProjectLogoKey,
  syncPublicEmailAssetsToSupabase,
  type ProjectLogoKey,
  type ReceiptInlineAssets,
} from '@/services/receiptAssets';
import {
  captureReceiptDataUrls,
  copyReceiptImageToClipboard,
  exportReceiptAsImage,
  exportReceiptAsPdf,
  shareReceiptOnWhatsApp,
} from '@/services/receiptExport';
import { saveReceiptRecord } from '@/services/receiptDb';
import { createEmptyStats, getTodayIsoDate } from '@/services/receiptStats';
import { getChreolApi } from '@/services/chreolApi';
import {
  loadDispatchSettings,
  saveDispatchSettings,
} from '@/services/supabaseClient';
import {
  createAccountingEntryInSupabase,
  createSignedStorageUrl,
  deleteReceiptFromSupabase,
  fetchReceiptsFromSupabase,
  fetchStatsFromSupabase,
  getReceiptByIdFromSupabase,
  invokeReceiptNotifications,
  saveReceiptToSupabase,
  updateReceiptRecordInSupabase,
  updateReceiptStatusInSupabase,
} from '@/services/receiptSupabase';
import { renderCommissionCard } from '@/components/receipt/CommissionCard';
import { renderReceiptPreview } from '@/components/receipt/ReceiptPreview';
import { STATUS_META } from '@/components/receipt/StatusBadge';
import { renderHistoryTab, type HistoryFilters } from '@/components/receipt/ReceiptHistoryTab';
import { renderSettingsTab } from '@/components/receipt/ReceiptSettingsTab';
import { logoutAdminSession } from '@/components/receipt/AdminAuthGate';
import { COUNTRY_OPTIONS } from '@/services/receiptCountries';
import { B2BInvoiceController } from '@/components/receipt/B2BInvoiceTab';
import { BaumeSaleController } from '@/components/receipt/BaumeSaleTab';
import { MobileMoneyWithdrawalController } from '@/components/receipt/MobileMoneyWithdrawalTab';
import {
  renderDashboardOverviewTab,
  type OverviewDetailKey,
} from '@/components/receipt/DashboardOverviewTab';
import type { DashboardDayContext } from '@/components/receipt/DashboardDayTools';
import {
  bootDailyRates,
  getDailyRates,
  saveDailyRates,
} from '@/services/dailyRates';
import {
  adjustCashBalance,
  bootCashCount,
  CASH_BOXES,
  CASH_COUNT_EVENT,
  cashAmountToEur,
  cashBoxCurrency,
  clearCashReminder,
  deleteCashMovement,
  eurToCashAmount,
  getCashDaySnapshot,
  getLastCashReminder,
  normalizeCashBoxId,
  resolveCashBoxForReceipt,
  roundCashAmount,
  setCashMovementReview,
  updateCashMovement,
} from '@/services/cashCount';
import { promptCashSource } from '@/services/cashSourcePrompt';
import { renderCashAdjustModal, renderCashModuleTab } from '@/components/receipt/CashModuleTab';
import {
  exportDashboardAsImage,
  exportReportCsv,
  exportReportJson,
  exportReportPdf,
  exportReportXml,
  filterRowsByPeriod,
  type PeriodFilter,
  type PeriodPreset,
} from '@/services/receiptReportExport';
import {
  findRecentDuplicate,
  promptDuplicateJustification,
} from '@/services/receiptDuplicateCheck';
import {
  computeOrderMarginAndGain,
  deleteClientProfile,
  fetchAllClientMessages,
  fetchAllClientOrders,
  fetchAllClientProfiles,
  getOrderProofSignedUrl,
  markThreadReadByAdmin,
  sendAdminChatReply,
  updateClientAccountDetails,
  deleteClientOrder,
  updateClientOrder,
  updateClientOrderDisbursed,
  updateClientOrderStatus,
  type ClientMessage,
  type ClientOrder,
  type ClientOrderStatus,
  type ClientProfile,
} from '@/services/clientOrders';
import {
  deleteBaumeOrder,
  fetchAllBaumeOrders,
  updateBaumeOrder,
  updateBaumeOrderStatus,
  type BaumeOrder,
  type BaumeOrderStatus,
} from '@/services/baumeOrders';
import { linkPublicOrderToReceipt, resolveLinkedReceiptNumber, unlinkReceiptFromOrders } from '@/services/orderInvoice';
import { renderAdminOrdersTab, type OrdersFilter } from '@/components/receipt/AdminOrdersTab';
import { resolveReceiptServiceType } from '@/services/receiptAnalytics';
import type { BaumeFulfillment, BaumeProductId } from '@/services/baumeSale';
import type { AcceptedPaymentMethod } from '@/components/PaymentMethods';
import { renderAdminClientsTab, type ClientsTabFilter } from '@/components/receipt/AdminClientsTab';
import { renderAdminLoyaltyTab } from '@/components/receipt/AdminLoyaltyTab';
import { bindAdminBulkSelection } from '@/components/receipt/adminBulkSelect';
import {
  formatBulkMutationMessage,
  isLoyaltyAdminStatus,
  runBulkMutations,
} from '@/services/adminBulkMutations';
import {
  adminAdjustLoyaltyPoints,
  adminAttachLoyaltyOrder,
  adminDeleteLoyaltyCard,
  adminGetLoyaltyCard,
  adminListLoyalty,
  adminResendLoyaltyCard,
  adminDeleteLoyaltyAccount,
  adminSetLoyaltyAccountActive,
  adminSetLoyaltyAccountBlocked,
  adminSetLoyaltyAccountStatus,
  adminSetLoyaltyCardActive,
  adminSetLoyaltyCardBlocked,
  adminSetLoyaltyCardStatus,
  adminUpdateLoyaltyAccount,
  adminUpdateLoyaltyCard,
  decodeLoyaltyQrFromFile,
  decodeLoyaltyQrFromVideo,
  parseLoyaltyQr,
  type LoyaltyAdminAccount,
  type LoyaltyAdminCard,
} from '@/services/loyalty';
import {
  buildChatThreads,
  countUnreadMessages,
  renderAdminMessagingTab,
} from '@/components/receipt/AdminMessagingTab';
import { renderAdminContactsTab, renderContactEditPopup } from '@/components/receipt/AdminContactsTab';
import { applyAdminLayoutDom, bindTabReorder, tabClickWasDrag } from '@/components/receipt/adminLayoutDom';
import {
  defaultAdminLayout,
  loadAdminLayout,
  normalizeTabOrder,
  saveAdminLayout,
  type AdminLayoutState,
} from '@/services/adminLayout';
import {
  playAdminNoticeSounds,
  unlockAdminNoticeAudio,
  type AdminNoticeKind,
} from '@/services/adminNoticeSound';
import {
  applyBeneficiaryToForm,
  applySenderToForm,
  backfillContactDirectory,
  contactDigits,
  deleteBeneficiary,
  deleteSender,
  directorySetupMessage,
  importVCards,
  linkSenderBeneficiary,
  loadContactDirectory,
  rememberInvoiceContacts,
  updateBeneficiary,
  updateSender,
  upsertBeneficiary,
  upsertSender,
  type ContactBeneficiary,
  type ContactLink,
  type ContactSender,
} from '@/services/contactDirectory';

type AdminTab = 'overview' | 'orders' | 'clients' | 'caisse' | 'senders' | 'beneficiaries' | 'fidelite' | 'facturier' | 'sorties' | 'baume' | 'withdrawal' | 'b2b' | 'history' | 'messages' | 'settings';

const MM_COUNTRIES = [
  'Cameroun',
  "Côte d'Ivoire",
  'Sénégal',
  'Mali',
  'Burkina Faso',
  'Bénin',
  'Togo',
  'Niger',
  'Guinée',
  'Autre',
];

const MM_OPERATORS: MobileMoneyOperator[] = [
  'Orange Money',
  'MTN Mobile Money',
  'Wave',
  'Moov Money',
  'Airtel Money',
  'Autre',
];

const STATUS_LIST: ReceiptStatus[] = ['ENCAISSE', 'EN_COURS', 'ENVOYE', 'PAYE', 'ANNULE'];

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export class ReceiptAdminPage {
  private root: HTMLElement;
  private activeTab: AdminTab = 'overview';
  private prevTopTabRect: { left: number; width: number } | null = null;
  private animateTabTransition = false;
  private form: ReceiptFormData;
  private receiptNumber: string;
  private editingExisting = false;
  private pendingDuplicateNote: string | null = null;
  private sidebarCollapsed = false;
  private invoiceDockOpen = false;
  private issuedAt: Date;
  private assets: ReceiptInlineAssets | null = null;
  private settings: DispatchSettings;
  private stats: ReceiptStats = createEmptyStats();
  private history: SupabaseReceiptRow[] = [];
  private clientOrders: ClientOrder[] = [];
  private baumeOrders: BaumeOrder[] = [];
  private clientProfiles: ClientProfile[] = [];
  private clientMessages: ClientMessage[] = [];
  private selectedThreadKey: string | null = null;
  private messageSearch = '';
  private isCurrentReceiptSaved = false;
  private hasUnsavedEdits = false;
  private overviewAcctFilter: 'ALL' | 'TRANSACTIONS' | 'MARGINS' | 'BONUSES' | 'LOSSES_ERRORS' = 'ALL';
  private overviewOpenDetails = new Set<OverviewDetailKey>();
  private overviewPeriodOpen = false;
  private historyPeriodOpen = false;
  private freshNotices: Array<{ key: string; kind: AdminNoticeKind; label: string }> = [];
  private cashCountReminder: { receiptNumber: string; reason: string } | null = null;
  private ordersFilter: OrdersFilter = { query: '', status: 'ALL' };
  private editingOrderId: string | null = null;
  private editingBaumeOrderId: string | null = null;
  private editingReceiptId: string | null = null;
  private pendingBaumeSaleReload: SupabaseReceiptRow | null = null;
  private clientsFilter: ClientsTabFilter = { search: '', status: 'ALL' };
  private editingClientId: string | null = null;
  private loyaltyQuery = '';
  private loyaltyCards: LoyaltyAdminCard[] = [];
  private loyaltyCardCount = 0;
  private loyaltyAccounts: LoyaltyAdminAccount[] = [];
  private loyaltyAccountsWithoutCard: LoyaltyAdminAccount[] = [];
  private loyaltySelected: LoyaltyAdminCard | null = null;
  private loyaltyLoading = false;
  private loyaltyScanMessage = '';
  private loyaltyCamera: MediaStream | null = null;
  private selectedOrderIds = new Set<string>();
  private selectedBaumeOrderIds = new Set<string>();
  private selectedReceiptIds = new Set<string>();
  private selectedCashMovementIds = new Set<string>();
  private cashAdjustSaving = false;
  private selectedLoyaltyCardNumbers = new Set<string>();
  private selectedLoyaltyAccountIds = new Set<string>();
  private loyaltyEditingAccountId: string | null = null;
  private loyaltyEditingCardNumber: string | null = null;
  private contactSenders: ContactSender[] = [];
  private contactBeneficiaries: ContactBeneficiary[] = [];
  private contactLinks: ContactLink[] = [];
  private contactQuery = '';
  private contactError = '';
  private editingSenderId: string | null = null;
  private editingBeneficiaryId: string | null = null;
  private selectedContactSenderId: string | null = null;
  private selectedSenderContactIds = new Set<string>();
  private selectedBeneficiaryContactIds = new Set<string>();
  private pinnedSenderIds = new Set<string>();
  private pinnedBeneficiaryIds = new Set<string>();
  private senderToolsOpen = false;
  private beneficiaryToolsOpen = false;
  private contactsBackfilled = false;
  private adminLayout: AdminLayoutState = defaultAdminLayout();
  private layoutObserver: MutationObserver | null = null;
  private layoutApplying = false;
  private layoutApplyTimer: number | null = null;
  private noticeKeys = new Set<string>();
  private noticesPrimed = false;
  private noticePollTimer: number | null = null;
  private heatmapEndOffset = 0;
  private heatmapPopupDay: string | null = null;
  private heatmapDragged = false;
  private historyFilters: HistoryFilters = {
    query: '',
    date: '',
    status: 'ALL',
    serviceType: 'ALL',
  };
  private periodFilter: PeriodFilter = {
    preset: 'month',
    startDate: '',
    endDate: '',
  };
  private showErrors = false;
  private factAccOpen = new Set<string>(['operation']);
  private isSaving = false;
  private toastTimer: number | null = null;
  private b2bController: B2BInvoiceController | null = null;
  private baumeController: BaumeSaleController | null = null;
  private pendingBaumeInvoiceOrder: BaumeOrder | null = null;
  private pendingWithdrawalOrder: ClientOrder | null = null;
  private withdrawalController: MobileMoneyWithdrawalController | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.form = loadDraft();
    this.issuedAt = new Date();
    this.receiptNumber = peekNextReceiptNumber(this.issuedAt);
    this.settings = loadDispatchSettings();
    try {
      const savedSidebar = localStorage.getItem('chreol_admin_sidebar_collapsed');
      this.sidebarCollapsed = savedSidebar !== '0';
    } catch {
      this.sidebarCollapsed = true;
    }
    this.adminLayout = loadAdminLayout();
    this.loadContactListPrefs();
  }

  private dashboardDayContext(): DashboardDayContext {
    return {
      orders: this.clientOrders,
      baumeOrders: this.baumeOrders,
      messages: this.clientMessages,
      receipts: this.history,
      rates: getDailyRates(),
      periodFilter: this.periodFilter,
      cashSnapshot: getCashDaySnapshot(),
    };
  }

  public async mount(): Promise<void> {
    this.renderShell();
    this.bindEvents();
    this.updateLiveRegions();
    window.addEventListener('resize', () => {
      this.applyResponsivePreviewScale();
      this.syncStatsBarPin();
    });
    this.watchAdminLayout();
    this.root.addEventListener('pointerdown', () => unlockAdminNoticeAudio(), { once: true });
    const assetsTask = loadReceiptInlineAssets().then((assets) => {
      this.assets = assets;
    });
    const ratesTask = bootDailyRates();
    const tabTask = this.loadForTab(this.activeTab);
    window.addEventListener(CASH_COUNT_EVENT, () => {
      const reminder = getLastCashReminder();
      if (reminder && !reminder.applied) {
        this.cashCountReminder = { receiptNumber: reminder.receiptNumber, reason: reminder.reason };
        if (!this.isSaving) this.refreshAdminView();
      }
    });
    await Promise.allSettled([assetsTask, ratesTask, tabTask]);
    this.announceNewNotices();
    this.syncReceiptNumberFromHistory();
    this.refreshAdminView();
  }

  private noticeEntries(): Array<{ key: string; kind: AdminNoticeKind }> {
    return [
      ...this.clientOrders.map((order) => ({ key: `order:${order.id}`, kind: 'order' as const })),
      ...this.baumeOrders.map((order) => ({ key: `baume:${order.id}`, kind: 'order' as const })),
      ...this.clientMessages
        .filter((message) => message.sender_role === 'client')
        .map((message) => ({ key: `message:${message.id}`, kind: 'message' as const })),
      ...this.clientProfiles.map((profile) => ({ key: `client:${profile.id}`, kind: 'client' as const })),
      ...this.history.map((receipt) => ({ key: `receipt:${receipt.id}`, kind: 'receipt' as const })),
      ...this.loyaltyCards.map((card) => ({ key: `loyalty:${card.id}`, kind: 'loyalty' as const })),
    ];
  }

  private announceNewNotices(): void {
    const entries = this.noticeEntries();
    if (!this.noticesPrimed) {
      for (const entry of entries) this.noticeKeys.add(entry.key);
      this.noticesPrimed = true;
      return;
    }
    const fresh = entries.filter((entry) => !this.noticeKeys.has(entry.key));
    for (const entry of entries) this.noticeKeys.add(entry.key);
    if (fresh.length === 0) return;
    for (const entry of fresh) {
      if (this.freshNotices.some((notice) => notice.key === entry.key)) continue;
      this.freshNotices.push({ key: entry.key, kind: entry.kind, label: this.noticeLabel(entry.key) });
    }
    this.freshNotices = this.freshNotices.slice(-12);
    void playAdminNoticeSounds(fresh.map((entry) => entry.kind));
    this.refreshStatsBar();
  }

  private noticeLabel(key: string): string {
    const id = key.slice(key.indexOf(':') + 1);
    if (key.startsWith('order:')) {
      const order = this.clientOrders.find((row) => row.id === id);
      return order ? `Commande ${order.order_number}` : 'Nouvelle commande';
    }
    if (key.startsWith('baume:')) {
      const order = this.baumeOrders.find((row) => row.id === id);
      return order ? `Commande ${order.order_number}` : 'Nouvelle commande baume';
    }
    if (key.startsWith('message:')) {
      const message = this.clientMessages.find((row) => row.id === id);
      return message ? `Message de ${message.sender_name}` : 'Nouveau message';
    }
    if (key.startsWith('client:')) {
      const profile = this.clientProfiles.find((row) => row.id === id);
      return profile ? `Inscrit ${profile.full_name}` : 'Nouvel inscrit';
    }
    if (key.startsWith('receipt:')) {
      const receipt = this.history.find((row) => row.id === id);
      return receipt ? `Facture ${receipt.receipt_number}` : 'Nouvelle facture';
    }
    return 'Nouvelle carte fidélité';
  }

  private refreshStatsBar(): void {
    const slot = this.root.querySelector('#stats-bar-slot');
    if (!slot) return;
    slot.innerHTML = this.renderStatsBar();
    this.bindNoticeBubbles();
    this.bindStatsBarPin();
    this.syncStatsBarPin();
  }

  private bindStatsBarPin(): void {
    this.root.querySelector<HTMLButtonElement>('[data-stats-pin]')?.addEventListener('click', () => {
      this.adminLayout = { ...this.adminLayout, statsPinned: !this.adminLayout.statsPinned };
      this.persistAdminLayout();
      this.refreshStatsBar();
    });
  }

  private syncStatsBarPin(): void {
    const slot = this.root.querySelector<HTMLElement>('#stats-bar-slot');
    const header = this.root.querySelector<HTMLElement>('#admin-main-header');
    if (!slot) return;
    const pinned = this.adminLayout.statsPinned;
    slot.classList.toggle('admin-stats-pinned', pinned);
    slot.dataset.statsPinned = pinned ? '1' : '0';
    if (pinned && header) {
      slot.style.top = `${header.offsetHeight}px`;
    } else {
      slot.style.top = '';
    }
  }

  private refreshSidebarBadges(): void {
    const unread = countUnreadMessages(this.clientMessages);
    const values: Record<string, string> = {
      orders: String(this.clientOrders.length + this.baumeOrders.length),
      clients: String(this.clientProfiles.length),
      senders: String(this.contactSenders.length),
      beneficiaries: String(this.contactBeneficiaries.length),
      history: String(this.history.length),
      messages: String(unread),
      fidelite: String(this.loyaltyCardCount),
    };
    for (const [key, value] of Object.entries(values)) {
      this.root.querySelectorAll<HTMLElement>(`[data-side-badge="${key}"]`).forEach((badge) => {
        badge.textContent = value;
      });
    }
  }

  private async pollAdminNotices(): Promise<void> {
    await this.refreshSupabaseData();
    await this.loadLoyaltyCardCount();
    if (this.noticesPrimed) this.announceNewNotices();
    this.refreshSidebarBadges();
    this.refreshStatsBar();
  }

  private applyResponsivePreviewScale(): void {
    const viewport = this.root.querySelector<HTMLElement>('#receipt-responsive-viewport');
    const wrapper = this.root.querySelector<HTMLElement>('#receipt-scale-wrapper');
    const node = this.root.querySelector<HTMLElement>('#receipt-export-node');
    if (!viewport || !wrapper || !node) return;

    const availableWidth = viewport.clientWidth;
    if (availableWidth <= 0) return;
    const nativeWidth = 440;
    const scale = availableWidth < nativeWidth ? availableWidth / nativeWidth : 1;

    wrapper.style.width = `${nativeWidth}px`;
    wrapper.style.transform = scale < 1 ? `scale(${scale.toFixed(4)})` : '';
    const nativeHeight = node.offsetHeight || 680;
    viewport.style.height = scale < 1 ? `${Math.ceil(nativeHeight * scale) + 16}px` : '';
  }

  private async loadForTab(tab: string): Promise<void> {
    if (tab === 'fidelite') {
      await this.refreshLoyaltyAdmin();
      return;
    }
    if (tab === 'senders' || tab === 'beneficiaries') {
      await this.loadContactDirectory();
      return;
    }
    if (tab === 'caisse') {
      await bootCashCount(this.settings);
      this.refreshAdminView();
      return;
    }
    await this.refreshSupabaseData(tab);
    this.refreshAdminView();
  }

  private async refreshSupabaseData(scope: string = this.activeTab): Promise<void> {
    try {
      const loadErrors: string[] = [];
      const needReceipts = scope === 'all' || scope === 'history' || scope === 'overview';
      const needStats =
        needReceipts ||
        scope === 'facturier' ||
        scope === 'sorties' ||
        scope === 'withdrawal' ||
        scope === 'b2b' ||
        scope === 'baume';
      const needOrders = scope === 'all' || scope === 'orders';
      const needProfiles = scope === 'all' || scope === 'clients' || scope === 'messages';
      const needMessages = scope === 'all' || scope === 'messages';

      const [rows, stats, orders, baumeOrders, profiles, messages] = await Promise.allSettled([
        needReceipts ? fetchReceiptsFromSupabase(this.settings) : Promise.resolve(this.history),
        needStats ? fetchStatsFromSupabase(this.settings) : Promise.resolve(this.stats),
        needOrders ? fetchAllClientOrders() : Promise.resolve(this.clientOrders),
        needOrders ? fetchAllBaumeOrders() : Promise.resolve(this.baumeOrders),
        needProfiles ? fetchAllClientProfiles() : Promise.resolve(this.clientProfiles),
        needMessages ? fetchAllClientMessages() : Promise.resolve(this.clientMessages),
      ]);

      if (needReceipts) {
        if (rows.status === 'fulfilled') this.history = rows.value;
        else loadErrors.push(rows.reason instanceof Error ? rows.reason.message : 'Historique indisponible');
      }
      if (needStats) {
        if (stats.status === 'fulfilled') this.stats = stats.value;
        else loadErrors.push(stats.reason instanceof Error ? stats.reason.message : 'Stats indisponibles');
      }
      if (needOrders) {
        if (orders.status === 'fulfilled') this.clientOrders = orders.value;
        else loadErrors.push(orders.reason instanceof Error ? orders.reason.message : 'Commandes clients indisponibles');
        if (baumeOrders.status === 'fulfilled') this.baumeOrders = baumeOrders.value;
        else loadErrors.push(baumeOrders.reason instanceof Error ? baumeOrders.reason.message : 'Commandes baume indisponibles');
      }
      if (needProfiles) {
        if (profiles.status === 'fulfilled') this.clientProfiles = profiles.value;
        else loadErrors.push(profiles.reason instanceof Error ? profiles.reason.message : 'Clients indisponibles');
      }
      if (needMessages) {
        if (messages.status === 'fulfilled') this.clientMessages = messages.value;
        else loadErrors.push(messages.reason instanceof Error ? messages.reason.message : 'Messages indisponibles');
      }

      this.syncReceiptNumberFromHistory();
      if (this.noticesPrimed) this.announceNewNotices();
      this.refreshSidebarBadges();
      if (loadErrors.length > 0) {
        this.showToast(loadErrors.join(' · '), 'error');
      }
    } catch (err) {
      this.showToast(
        err instanceof Error ? err.message : 'Erreur chargement données',
        'error'
      );
    }
  }

  private showToast(message: string, variant: 'success' | 'error' | 'info' = 'success'): void {
    const el = this.root.querySelector<HTMLElement>('#admin-toast');
    if (!el) return;
    const colors =
      variant === 'error'
        ? 'bg-red-950/95 border-red-500 text-red-200'
        : variant === 'info'
          ? 'bg-[#1A1713]/95 border-[#C4A46A] text-[#F3EEE4]'
          : 'bg-[#1A1713]/95 border-[#8EAA88] text-[#8EAA88]';
    el.className = `fixed bottom-5 right-5 z-[70] px-4 py-3 rounded-xl border shadow-2xl text-sm font-semibold transition-all ${colors}`;
    el.textContent = message;
    el.classList.remove('hidden');

    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      el.classList.add('hidden');
    }, 4500);
  }

  private isSortiesMode(): boolean {
    return this.activeTab === 'sorties' || this.receiptNumber.startsWith('SOR-');
  }

  private persistInvoiceDraft(): void {
    if (this.isSortiesMode()) {
      saveSortiesDraft(this.form);
      return;
    }
    saveChannelDraft(this.form.channel, this.form);
    saveDraft(this.form);
  }

  private getBreakdown() {
    const breakdown = calculateCommission({
      amountEur: this.form.amountEur,
      channel: this.form.channel,
      commissionManual: this.form.commissionManual,
      manualCommissionEur: this.form.manualCommissionEur,
      commissionReason: this.form.commissionReason,
      exchangeRate: this.form.exchangeRate,
      feesIncludedMode: Boolean(this.form.feesIncludedMode),
    });
    if (!this.isSortiesMode()) return breakdown;
    const amountEur = breakdown.amountEur;
    const rate = breakdown.exchangeRate;
    return {
      ...breakdown,
      tranches: 0,
      calculatedCommission: 0,
      appliedCommission: 0,
      commissionManual: false,
      commissionReason: '',
      netAmountEur: amountEur,
      netAmountFcfa: this.form.channel === 'mobile_money' ? Math.round(amountEur * rate) : null,
    };
  }

  private getControlCode(): string {
    return generateLocalControlCode(
      this.receiptNumber,
      this.form.amountEur,
      getDateKey(this.issuedAt)
    );
  }

  private renderStatsBar(): string {
    const pinned = this.adminLayout.statsPinned;
    return `
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
        <div class="flex items-center justify-end mb-1.5">
          <button
            type="button"
            data-stats-pin
            class="px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
              pinned
                ? 'border-[#C4A46A] bg-[#C4A46A]/20 text-[#F3EEE4]'
                : 'border-[#4A4338] text-[#B5AD9F] hover:border-[#C4A46A] hover:text-[#F3EEE4]'
            }"
            aria-pressed="${pinned ? 'true' : 'false'}"
            title="${pinned ? 'Désépingler la barre des totaux' : 'Épingler la barre des totaux'}"
          >
            ${pinned ? 'Désépingler' : 'Épingler'}
          </button>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div class="rounded-xl border border-[#C4A46A]/25 bg-[#1A1713] px-3.5 py-2.5">
            <div class="text-[11px] uppercase tracking-wider text-[#B5AD9F]">Total factures</div>
            <div class="text-lg font-extrabold text-[#F3EEE4] tabular-nums">${this.stats.totalFactures}</div>
          </div>
          <div class="rounded-xl border border-[#C4A46A]/25 bg-[#1A1713] px-3.5 py-2.5">
            <div class="text-[11px] uppercase tracking-wider text-[#B5AD9F]">Total du jour</div>
            <div class="text-lg font-extrabold text-[#C4A46A] tabular-nums">${this.stats.todayCount}</div>
          </div>
          <div class="rounded-xl border border-[#C4A46A]/25 bg-[#1A1713] px-3.5 py-2.5">
            <div class="text-[11px] uppercase tracking-wider text-[#B5AD9F]">Total envoyées</div>
            <div class="text-lg font-extrabold text-[#8EAA88] tabular-nums">${this.stats.totalEnvoyees}</div>
          </div>
          <div class="rounded-xl border border-[#C4A46A]/25 bg-[#1A1713] px-3.5 py-2.5">
            <div class="text-[11px] uppercase tracking-wider text-[#B5AD9F]">Total Email (Brevo)</div>
            <div class="text-lg font-extrabold text-[#B5AD9F] tabular-nums">${this.stats.totalEmailEnvoyes}</div>
          </div>
          <div class="col-span-2 sm:col-span-1 rounded-xl border border-[#C4A46A]/25 bg-[#1A1713] px-3.5 py-2.5">
            <div class="text-[11px] uppercase tracking-wider text-[#B5AD9F]">Total Telegram</div>
            <div class="text-lg font-extrabold text-[#B5AD9F] tabular-nums">${this.stats.totalTelegramEnvoyes}</div>
          </div>
        </div>
        ${
          this.freshNotices.length === 0 && !this.cashCountReminder
            ? ''
            : `<div class="mt-2 flex flex-wrap gap-2">${this.freshNotices
                .map(
                  (notice) =>
                    `<button type="button" data-notice-open="${notice.key}" class="inline-flex items-center gap-1.5 rounded-full border border-[#C4A46A]/60 bg-[#C4A46A]/15 px-2.5 py-1 text-[11px] font-bold text-[#F3EEE4] cursor-pointer hover:bg-[#C4A46A]/30"><span class="w-2 h-2 rounded-full bg-[#C4A46A]"></span>${notice.label}</button>`
                )
                .join('')}${
                this.cashCountReminder
                  ? `<button type="button" data-cash-count-link class="inline-flex items-center gap-1.5 rounded-full border border-[#D0894A]/70 bg-[#D0894A]/15 px-2.5 py-1 text-[11px] font-bold text-[#F3EEE4] cursor-pointer hover:bg-[#D0894A]/30"><span class="w-2 h-2 rounded-full bg-[#D0894A]"></span>Décompte à faire${this.cashCountReminder.receiptNumber ? ` · ${this.cashCountReminder.receiptNumber}` : ''}</button>`
                  : ''
              }</div>`
        }
        ${
          this.cashCountReminder
            ? `<div class="mt-2 rounded-xl border border-[#D0894A]/50 bg-[#D0894A]/10 px-3 py-2 text-xs text-[#F3EEE4]" data-cash-count-bubble>
                <div class="font-bold text-[#D0894A]">Source des fonds à indiquer</div>
                <p class="mt-0.5 text-[#B5AD9F]">${this.cashCountReminder.reason} La facture est enregistrée : ouvrez Caisse pour garder les soldes justes.</p>
                <button type="button" data-cash-count-link class="mt-1 font-bold text-[#C4A46A] underline cursor-pointer">Aller au module Caisse</button>
              </div>`
            : ''
        }
      </div>
    `;
  }

  private localDayKey(value: Date): string {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private heatmapWindow(): { start: Date; end: Date; keys: string[] } {
    const end = new Date();
    end.setHours(12, 0, 0, 0);
    end.setDate(end.getDate() - this.heatmapEndOffset);
    const keys: string[] = [];
    for (let i = 20; i >= 0; i -= 1) {
      const day = new Date(end);
      day.setDate(end.getDate() - i);
      keys.push(this.localDayKey(day));
    }
    const start = new Date(end);
    start.setDate(end.getDate() - 20);
    return { start, end, keys };
  }

  private receiptsForDay(dayKey: string): SupabaseReceiptRow[] {
    return this.history.filter((row) => this.localDayKey(new Date(row.created_at)) === dayKey);
  }

  private heatmapCounts(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const row of this.history) {
      const key = this.localDayKey(new Date(row.created_at));
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }

  private renderHeatmapDayButton(key: string, counts: Map<string, number>, extraClass = ''): string {
    const count = counts.get(key) ?? 0;
    const dayNumber = key.slice(8);
    return `<button type="button" data-heatmap-day="${key}" title="${key} · ${count} opération(s)" class="w-7 h-7 rounded-[4px] text-[10px] font-bold cursor-pointer ${extraClass} ${
      count > 0 ? 'bg-[#C4A46A] text-[#100E0B]' : 'bg-[#4A4338] text-[#B5AD9F]'
    }">${dayNumber}</button>`;
  }

  private renderSidebarHeatmap(): string {
    const counts = this.heatmapCounts();
    return this.heatmapWindow()
      .keys.map((key) => this.renderHeatmapDayButton(key, counts))
      .join('');
  }

  private renderHeatmapTodayOnly(): string {
    const today = this.localDayKey(new Date());
    return this.renderHeatmapDayButton(today, this.heatmapCounts(), 'heatmap-today-only');
  }

  private renderHeatmapPopup(): string {
    if (!this.heatmapPopupDay) return '';
    const rows = this.receiptsForDay(this.heatmapPopupDay);
    const total = rows.reduce((sum, row) => sum + Number(row.amount_eur || 0), 0);
    const commission = rows.reduce((sum, row) => {
      if (row.service_type === 'SORTIES' || row.receipt_number.startsWith('SOR-')) {
        return sum - (Number(row.amount_eur) || 0);
      }
      if (row.service_type === 'BAUME' || row.receipt_number.startsWith('BAU-')) {
        return sum + (Number(row.amount_eur) || 0);
      }
      return sum + Number(row.commission || 0);
    }, 0);
    const label = new Date(`${this.heatmapPopupDay}T12:00:00`).toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return `
      <div id="heatmap-day-popup" class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
        <div class="w-full max-w-lg rounded-2xl border border-[#C4A46A]/40 bg-[#1A1713] p-5 space-y-3 shadow-2xl">
          <div class="flex items-start justify-between gap-3">
            <div>
              <h2 class="text-base font-extrabold text-[#F3EEE4]">${label}</h2>
              <p class="text-xs text-[#B5AD9F]">${rows.length} opération(s) · ${total.toFixed(2)} € · commissions ${commission.toFixed(2)} €</p>
            </div>
            <button type="button" id="heatmap-day-close" class="px-2.5 py-1 rounded-lg border border-[#4A4338] text-xs text-[#B5AD9F] cursor-pointer">Fermer</button>
          </div>
          ${
            rows.length === 0
              ? '<p class="text-sm text-[#B5AD9F]">Aucune opération enregistrée ce jour.</p>'
              : `<div class="max-h-72 overflow-y-auto space-y-2">${rows
                  .map(
                    (row) => `<div class="rounded-xl border border-[#4A4338] bg-[#100E0B] px-3 py-2 text-xs text-[#F3EEE4]">
                      <div class="flex justify-between gap-2"><strong>${row.receipt_number}</strong><span>${Number(row.amount_eur || 0).toFixed(2)} €</span></div>
                      <div class="text-[#B5AD9F]">${row.sender_name || 'Sans nom'} · ${row.sender_phone || '—'} · ${row.status}</div>
                    </div>`
                  )
                  .join('')}</div>`
          }
        </div>
      </div>`;
  }

  private syncReceiptNumberFromHistory(): void {
    if (this.editingExisting) return;
    const numbers = this.history.map((row) => row.receipt_number);
    if (this.isSortiesMode()) {
      this.receiptNumber = nextSortieNumberFromSaved(numbers, this.issuedAt);
      return;
    }
    this.receiptNumber = nextReceiptNumberFromSaved(numbers, this.issuedAt);
  }

  private titleCaseName(value: string): string {
    return value.replace(/(^|[\s'’-])(\p{L})/gu, (full, sep: string, letter: string) =>
      `${sep}${letter.toLocaleUpperCase('fr-FR')}`
    );
  }

  private applyNameCase(input: HTMLInputElement): void {
    const next = this.titleCaseName(input.value);
    if (next === input.value) return;
    const pos = input.selectionStart ?? next.length;
    input.value = next;
    input.setSelectionRange(pos, pos);
  }

  private invoiceChecklist(): { label: string; done: boolean }[] {
    const form = this.form;
    const items = [
      { label: 'État du reçu', done: !!form.statusChosen },
      { label: 'Service exécutant', done: !!form.executingService.trim() },
      { label: 'Opérateur', done: !!form.operatorName.trim() },
      { label: 'WhatsApp expéditeur', done: !!form.senderPhone.replace(/\D/g, '') },
      { label: 'Montant', done: Number.isFinite(form.amountEur) && form.amountEur > 0 },
    ];
    if (form.channel === 'mobile_money') {
      items.push(
        { label: 'Pays bénéficiaire', done: !!form.mmCountry.trim() && (form.mmCountry !== 'Autre' || !!form.mmCustomCountry?.trim()) },
        { label: 'Nom bénéficiaire', done: !!form.mmRecipientName.trim() },
        { label: 'Téléphone bénéficiaire', done: !!form.mmRecipientPhone.replace(/\D/g, '') },
      );
    } else if (form.channel === 'virement') {
      items.push(
        { label: 'Nom bénéficiaire', done: !!form.virRecipientName.trim() },
        { label: 'IBAN', done: !!form.virIban.trim() },
        { label: 'BIC', done: !!form.virBic.trim() },
      );
    } else {
      items.push({ label: 'Identifiant PayPal', done: !!form.ppIdentifierValue.trim() });
    }
    return items;
  }

  private renderFillProgress(compact = false): string {
    const items = this.invoiceChecklist();
    const done = items.filter((item) => item.done).length;
    const percent = Math.round((done / items.length) * 100);
    const missing = items.filter((item) => !item.done);
    return `
      <div class="invoice-progress ${compact ? 'invoice-progress-compact' : ''}">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-bold uppercase tracking-wider text-[#C4A46A]">Facture ${percent}%</span>
          <span class="text-[11px] font-semibold text-[#B5AD9F]">${done}/${items.length}</span>
        </div>
        <div class="mt-1.5 h-1.5 rounded-full bg-[#4A4338] overflow-hidden">
          <div class="h-full rounded-full ${percent === 100 ? 'bg-[#8EAA88]' : 'bg-[#D0894A]'}" style="width:${percent}%"></div>
        </div>
        <ul class="mt-2 space-y-1 ${compact ? 'flex flex-wrap gap-1 space-y-0' : ''}">
          ${items
            .map(
              (item) => `<li class="${compact ? 'inline-flex' : 'flex'} items-center gap-1.5 text-[11px] font-semibold ${
                item.done ? 'text-[#8EAA88]' : 'text-[#D0894A]'
              }">${item.done ? '✓' : '•'} ${item.label}</li>`
            )
            .join('')}
        </ul>
        ${
          missing.length
            ? `<p class="mt-1.5 text-[11px] text-[#D0894A]">À remplir : ${missing.map((item) => item.label).join(', ')}.</p>`
            : `<p class="mt-1.5 text-[11px] text-[#8EAA88]">Toutes les cases obligatoires sont remplies.</p>`
        }
      </div>
    `;
  }

  private renderInvoiceProgressDock(): string {
    const items = this.invoiceChecklist();
    const done = items.filter((item) => item.done).length;
    const percent = Math.round((done / items.length) * 100);
    const missing = items.filter((item) => !item.done);

    if (!this.invoiceDockOpen) {
      return `
        <div class="fixed bottom-3 right-3 z-40">
          <button
            type="button"
            data-toggle-invoice-dock
            class="inline-flex items-center gap-2 rounded-full border border-[#C4A46A]/50 bg-[#100E0B]/95 backdrop-blur px-3.5 py-2 text-xs font-bold text-[#F3EEE4] shadow-lg hover:border-[#C4A46A] hover:bg-[#1A1713] transition-all cursor-pointer"
            title="Afficher le chargement de la facture"
          >
            <span class="w-2 h-2 rounded-full ${percent === 100 ? 'bg-[#8EAA88]' : 'bg-[#D0894A]'}"></span>
            <span class="text-[#C4A46A]">Facture ${percent}%</span>
            <span class="text-[#B5AD9F]">(${done}/${items.length})</span>
            <span class="text-[#C4A46A] text-[10px]">▲</span>
          </button>
        </div>
      `;
    }

    return `
      <div class="fixed bottom-0 inset-x-0 z-40 border-t border-[#4A4338] bg-[#100E0B]/95 backdrop-blur px-4 py-3 shadow-2xl">
        <div class="max-w-7xl mx-auto">
          <div class="flex items-center justify-between gap-3">
            <div class="flex items-center gap-2.5">
              <span class="text-xs font-bold uppercase tracking-wider text-[#C4A46A]">Chargement de la facture · ${percent}%</span>
              <span class="text-xs font-semibold text-[#B5AD9F]">${done}/${items.length}</span>
            </div>
            <button
              type="button"
              data-toggle-invoice-dock
              class="inline-flex items-center gap-1.5 rounded-lg border border-[#4A4338] bg-[#1A1713] px-2.5 py-1 text-xs font-semibold text-[#F3EEE4] hover:border-[#C4A46A] hover:text-[#C4A46A] transition-colors cursor-pointer"
              title="Masquer le chargement de la facture"
            >
              <span>Masquer</span>
              <span aria-hidden="true">✕</span>
            </button>
          </div>
          <div class="mt-2 h-2 rounded-full bg-[#4A4338] overflow-hidden">
            <div class="h-full rounded-full transition-all ${percent === 100 ? 'bg-[#8EAA88]' : 'bg-[#D0894A]'}" style="width:${percent}%"></div>
          </div>
          <ul class="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5">
            ${items
              .map(
                (item) => `<li class="inline-flex items-center gap-1.5 text-xs font-semibold ${
                  item.done ? 'text-[#8EAA88]' : 'text-[#D0894A]'
                }">${item.done ? '✓' : '•'} ${item.label}</li>`
              )
              .join('')}
          </ul>
          ${
            missing.length
              ? `<p class="mt-2 text-xs text-[#D0894A]">À remplir : ${missing.map((item) => item.label).join(', ')}.</p>`
              : `<p class="mt-2 text-xs text-[#8EAA88]">Toutes les cases obligatoires sont remplies.</p>`
          }
        </div>
      </div>
    `;
  }

  private captureFactAccOpen(): void {
    const nodes = this.root.querySelectorAll<HTMLDetailsElement>('details.fact-acc[data-fact-acc]');
    if (!nodes.length) return;
    this.factAccOpen = new Set(
      [...nodes].filter((node) => node.open).map((node) => node.dataset.factAcc ?? '').filter(Boolean)
    );
  }

  private factAccOpenAttr(id: string): string {
    return this.factAccOpen.has(id) ? 'open' : '';
  }

  private revealFactAccErrors(): void {
    this.root.querySelectorAll<HTMLElement>('[data-error]').forEach((errorEl) => {
      if (errorEl.classList.contains('hidden') || !errorEl.textContent?.trim()) return;
      const section = errorEl.closest<HTMLDetailsElement>('details.fact-acc');
      if (!section) return;
      section.open = true;
      if (section.dataset.factAcc) this.factAccOpen.add(section.dataset.factAcc);
    });
  }

  private renderSideTab(tab: AdminTab, sideItemCls: (tab: AdminTab) => string): string {
    const unread = countUnreadMessages(this.clientMessages);
    const icons: Record<AdminTab, string> = {
      overview: '📊',
      orders: '🛒',
      clients: '👥',
      caisse: '💶',
      senders: '📤',
      beneficiaries: '📥',
      facturier: '📝',
      sorties: '🧾',
      baume: '🧴',
      withdrawal: '📲',
      b2b: '🏢',
      history: '📚',
      messages: '💬',
      settings: '⚙️',
      fidelite: '🎁',
    };
    const labels: Record<AdminTab, string> = {
      overview: 'Tableau de bord',
      orders: 'Commandes',
      clients: 'Inscrits',
      caisse: 'Caisse',
      senders: 'Expéditeurs',
      beneficiaries: 'Bénéficiaires',
      facturier: 'Facturier Envoi',
      sorties: 'SORTIES',
      baume: 'Baume',
      withdrawal: 'Retrait Mobile Money',
      b2b: 'Facturier B2B',
      history: 'Historique',
      messages: 'Messagerie',
      settings: 'Paramètres',
      fidelite: 'Fidélité',
    };
    const badges: Partial<Record<AdminTab, string>> = {
      orders: `<span class="admin-side-badge px-1.5 py-0.5 rounded bg-[#D0894A]/20 text-[#D0894A] text-[10px] font-bold" data-side-badge="orders">${this.clientOrders.length + this.baumeOrders.length}</span>`,
      clients: `<span class="admin-side-badge px-1.5 py-0.5 rounded bg-[#C4A46A]/20 text-[#C4A46A] text-[10px] font-bold" data-side-badge="clients">${this.clientProfiles.length}</span>`,
      senders: `<span class="admin-side-badge px-1.5 py-0.5 rounded bg-[#C4A46A]/20 text-[#C4A46A] text-[10px] font-bold" data-side-badge="senders">${this.contactSenders.length}</span>`,
      beneficiaries: `<span class="admin-side-badge px-1.5 py-0.5 rounded bg-[#C4A46A]/20 text-[#C4A46A] text-[10px] font-bold" data-side-badge="beneficiaries">${this.contactBeneficiaries.length}</span>`,
      history: `<span class="admin-side-badge px-1.5 py-0.5 rounded bg-[#4A4338] text-[#F3EEE4] text-[10px] font-bold" data-side-badge="history">${this.history.length}</span>`,
      messages:
        unread > 0
          ? `<span class="admin-side-badge px-1.5 py-0.5 rounded-full bg-[#D0894A] text-[#100E0B] text-[10px] font-extrabold shadow" data-side-badge="messages">${unread}</span>`
          : `<span class="admin-side-badge px-1.5 py-0.5 rounded bg-[#4A4338] text-[#B5AD9F] text-[10px] font-bold" data-side-badge="messages">0</span>`,
      fidelite: `<span class="admin-side-badge px-1.5 py-0.5 rounded bg-[#C4A46A]/20 text-[#C4A46A] text-[10px] font-bold" data-side-badge="fidelite">${this.loyaltyCardCount}</span>`,
    };
    return `<button type="button" data-admin-tab="${tab}" class="${sideItemCls(tab)}" title="${labels[tab]}"><span class="admin-side-icon">${icons[tab]}</span><span class="admin-side-text">${labels[tab]}</span>${badges[tab] ?? ''}</button>`;
  }

  private renderTopTab(tab: AdminTab, topTabCls: (tab: AdminTab) => string): string {
    const unread = countUnreadMessages(this.clientMessages);
    const labels: Record<AdminTab, string> = {
      overview: "Vue d'ensemble",
      orders: `Commandes (${this.clientOrders.length + this.baumeOrders.length})`,
      clients: `Inscrits (${this.clientProfiles.length})`,
      caisse: 'Caisse',
      senders: `Expéditeurs (${this.contactSenders.length})`,
      beneficiaries: `Bénéficiaires (${this.contactBeneficiaries.length})`,
      facturier: 'Envois',
      sorties: 'SORTIES',
      baume: 'Baume',
      withdrawal: 'Retraits MM',
      b2b: 'B2B',
      history: `Historique (${this.history.length})`,
      messages: `Messagerie ${unread > 0 ? `<span class="ml-1 px-1.5 py-0.5 rounded-full bg-[#D0894A] text-[#100E0B] text-[10px] font-extrabold">${unread}</span>` : ''}`,
      settings: 'Paramètres',
      fidelite: `Fidélité (${this.loyaltyCardCount})`,
    };
    return `<button type="button" data-admin-tab="${tab}" class="${topTabCls(tab)}">${labels[tab]}</button>`;
  }

  private persistAdminLayout(): void {
    saveAdminLayout(this.adminLayout);
  }

  private applyAdminLayout(): void {
    const active = document.activeElement;
    const focused = active instanceof HTMLElement && this.root.contains(active) ? active : null;
    const focusId = focused?.id ?? '';
    const selectionStart =
      focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement ? focused.selectionStart : null;
    const selectionEnd =
      focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement ? focused.selectionEnd : null;

    this.layoutApplying = true;
    this.layoutObserver?.disconnect();
    applyAdminLayoutDom(this.root, this.activeTab, this.adminLayout, (blocks) => {
      this.adminLayout = { ...this.adminLayout, blocks };
      this.persistAdminLayout();
    });
    bindTabReorder(this.root, this.adminLayout.locked, (order) => {
      this.adminLayout = { ...this.adminLayout, tabOrder: normalizeTabOrder(order) };
      this.persistAdminLayout();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
    });
    this.layoutObserver?.observe(this.root, { childList: true, subtree: true });
    this.layoutApplying = false;

    if (!focused || document.activeElement === focused) return;
    const next = focused.isConnected
      ? focused
      : focusId
        ? this.root.querySelector<HTMLElement>(`#${CSS.escape(focusId)}`)
        : null;
    if (!(next instanceof HTMLElement) || !next.isConnected) return;
    next.focus();
    if (
      (next instanceof HTMLInputElement || next instanceof HTMLTextAreaElement) &&
      selectionStart != null &&
      selectionEnd != null
    ) {
      try {
        next.setSelectionRange(selectionStart, selectionEnd);
      } catch {
        // Certains champs numériques refusent setSelectionRange.
      }
    }
  }

  private keepSearchFocus(selector: string, cursor: number | null): void {
    const next = this.root.querySelector<HTMLInputElement>(selector);
    if (!next) return;
    next.focus();
    if (cursor != null) next.setSelectionRange(cursor, cursor);
  }

  private isLivePreviewMutation(mutation: MutationRecord): boolean {
    const target = mutation.target;
    const el = target instanceof Element ? target : target.parentElement;
    return Boolean(
      el?.closest(
        '#receipt-preview-slot, #commission-card-slot, #sidebar-progress, #invoice-progress-dock, #wd-summary-slot, #wd-preview-slot, #b2b-preview-slot, #b2b-calc-hint, #mm-phone-detect'
      )
    );
  }

  private watchAdminLayout(): void {
    if (this.layoutObserver || typeof MutationObserver === 'undefined') return;
    this.layoutObserver = new MutationObserver((mutations) => {
      if (this.layoutApplying) return;
      if (mutations.every((mutation) => this.isLivePreviewMutation(mutation))) return;
      if (this.layoutApplyTimer != null) window.clearTimeout(this.layoutApplyTimer);
      this.layoutApplyTimer = window.setTimeout(() => this.applyAdminLayout(), 40);
    });
    this.layoutObserver.observe(this.root, { childList: true, subtree: true });
  }

  private renderShell(): void {
    this.captureFactAccOpen();
    const inputCls =
      'w-full rounded-lg border border-[#C4A46A]/35 bg-[#100E0B] px-3 py-2 text-sm text-[#F3EEE4] placeholder-[#B5AD9F] focus:border-[#C4A46A] focus:outline-none focus:ring-1 focus:ring-[#C4A46A]';
    const labelCls = 'block text-xs font-semibold uppercase tracking-wider text-[#B5AD9F] mb-1';
    const isSupaReady = true;

    const sideItemCls = (tab: AdminTab) =>
      `shrink-0 lg:w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-all cursor-pointer ${
        this.activeTab === tab
          ? 'bg-[#C4A46A] text-[#100E0B] shadow'
          : 'text-[#B5AD9F] hover:bg-[#F3EEE4]/5 hover:text-[#F3EEE4]'
      }`;

    const topTabCls = (tab: AdminTab) =>
      `relative z-10 px-3.5 py-1.5 my-1 rounded-full text-xs sm:text-sm font-semibold transition-colors duration-200 cursor-pointer whitespace-nowrap ${
        this.activeTab === tab
          ? 'text-[#C4A46A]'
          : 'text-[#B5AD9F] hover:text-[#F3EEE4]'
      }`;

    const viewAnimCls = (tab: AdminTab) =>
      this.animateTabTransition && this.activeTab === tab ? 'admin-view-enter' : '';

    const sectionTitles: Record<AdminTab, { title: string; subtitle: string }> = {
      overview: {
        title: 'PANNEAU D’ADMINISTRATION GLOBALE',
        subtitle: `Tableau de bord · ${this.stats.totalFactures} facture(s) · ${this.clientOrders.length} commande(s) transfert · ${this.baumeOrders.length} commande(s) baume.`,
      },
      orders: {
        title: 'Commandes Clients (Plateforme)',
        subtitle: 'Suivi en temps réel, mise à jour de statut avec email client et conversion en facture.',
      },
      clients: {
        title: 'Clients Inscrits (#50001+)',
        subtitle: 'Gestion complète des comptes clients : modifier, bloquer, changer mot de passe ou supprimer.',
      },
      caisse: {
        title: 'Caisse',
        subtitle: 'Soldes en ligne, ajouts, diminutions, encaissements de factures et sorties de fonds.',
      },
      fidelite: {
        title: 'FIDELITE',
        subtitle: 'Cartes, comptes, points, bonus, scan QR, rattachement, modification et suppression.',
      },
      senders: {
        title: 'Expéditeurs',
        subtitle: 'Carnet des expéditeurs, bénéficiaires rattachés, import vCard et reprise en facture.',
      },
      beneficiaries: {
        title: 'Bénéficiaires',
        subtitle: 'Carnet des bénéficiaires, rattachement à un expéditeur et reprise en facture.',
      },
      facturier: {
        title: 'Facturier Envoi (EUR → Afrique)',
        subtitle: 'Mobile Money, Virement Bancaire et PayPal avec aperçu 440px et export HD.',
      },
      sorties: {
        title: 'SORTIES',
        subtitle: 'Bon de sortie au format facture d’envoi. Le montant est prélevé sur les commissions, sans commission ajoutée.',
      },
      baume: {
        title: 'Baumes',
        subtitle: 'Choix entre Baume François et Baume Leon à 5 € sans commission. Chaque vente s’ajoute au total des commissions.',
      },
      withdrawal: {
        title: 'Retrait Mobile Money (CFA → EUR)',
        subtitle: `Logique page d’accueil : taux ${getDailyRates().withdrawalRateFcfa} FCFA = 1 €, commission 3 € / tranche de 100 €.`,
      },
      b2b: {
        title: 'Facturier B2B Corporate',
        subtitle: 'Confirmations de paiement personnalisables EUR / FCFA / USD avec mentions CHREOL EMPIRE.',
      },
      history: {
        title: 'Historique Supabase',
        subtitle: 'Recherche multi-critères, rechargement à l’identique, visualisation PNG/PDF et renvoi.',
      },
      messages: {
        title: 'Messagerie interne & Preuves',
        subtitle: 'Chats par client, réponse directe et demande de preuve de paiement en 1 clic.',
      },
      settings: {
        title: 'Paramètres & Assets',
        subtitle: 'Connexion Supabase, notifications Brevo / Telegram, logo, cachet et signature.',
      },
    };
    const currentMeta = sectionTitles[this.activeTab];

    const collapsed = this.sidebarCollapsed;
    const invoiceTab = this.activeTab === 'facturier' || this.activeTab === 'sorties' || this.activeTab === 'withdrawal' || this.activeTab === 'b2b';
    this.root.innerHTML = `
      <div class="min-h-screen bg-[#100E0B] text-[#F3EEE4] flex flex-col lg:flex-row ${collapsed ? 'admin-sidebar-collapsed' : ''}">
        <!-- Sidebar gauche : suit l'écran et se réduit d'un clic -->
        <aside class="admin-sidebar w-full ${collapsed ? 'lg:w-[3.6rem]' : 'lg:w-64'} shrink-0 border-b lg:border-b-0 lg:border-r border-[#4A4338] bg-[#100E0B] p-3 lg:p-4 flex flex-col justify-between gap-4 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto">
          <div class="space-y-5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <img src="${this.assets?.logoDataUrl ?? ''}" alt="CHREOL" class="w-7 h-7 rounded-md object-contain bg-[#1A1713] border border-[#C4A46A]/50 p-0.5 shrink-0" />
                <span class="admin-side-label text-sm sm:text-base font-extrabold tracking-tight text-[#F3EEE4]">
                  <span class="hidden lg:inline">CHREOL EMPIRE TRANSFERT</span>
                  <span class="lg:hidden">CHREOL</span>
                </span>
              </div>
              <div class="flex items-center gap-1">
                <button type="button" id="btn-collapse-sidebar" class="admin-collapse-btn min-w-9 h-9 px-2.5 rounded-lg border-2 border-[#C4A46A] bg-[#C4A46A] text-[#100E0B] text-base font-extrabold hover:bg-[#D4B67A] cursor-pointer" title="Réduire le menu" aria-label="Réduire le menu">${collapsed ? '»' : '«'}</button>
                <a href="monitoring.html" class="admin-side-label text-[11px] px-2 py-1 rounded border border-[#C4A46A]/60 text-[#C4A46A] hover:bg-[#C4A46A]/10 transition-colors" title="Surveillance API et journaux">
                  Monitoring
                </a>
                <a href="index.html" class="admin-side-label text-[11px] px-2 py-1 rounded border border-[#4A4338] text-[#B5AD9F] hover:text-[#F3EEE4] hover:border-[#C4A46A] transition-colors">
                  Site ↗
                </a>
              </div>
            </div>

            <!-- Navigation principale -->
            <nav id="admin-side-nav" class="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0">
              ${this.adminLayout.tabOrder.map((tab) => this.renderSideTab(tab, sideItemCls)).join('')}
            </nav>
            ${
              this.adminLayout.locked
                ? ''
                : '<p class="admin-side-label text-[11px] text-[#C4A46A]">Glissez un onglet ou une poignée pour organiser, puis verrouillez.</p>'
            }
            ${
              invoiceTab
                ? `<div id="sidebar-progress" class="admin-side-label hidden lg:block rounded-xl border border-[#4A4338] bg-[#1A1713] p-3">
              ${this.renderFillProgress()}
            </div>`
                : ''
            }
          </div>

          <!-- Widget activité + Paramètres & Déconnexion (desktop) -->
          <div class="flex flex-col gap-3 pt-3 lg:pt-4 lg:border-t lg:border-[#4A4338]">
            <div class="admin-side-activity space-y-2">
              <div class="heatmap-range text-[11px] text-[#B5AD9F]">
                ${this.heatmapEndOffset === 0 ? 'Activité des 21 derniers jours' : `Activité · ${this.heatmapWindow().keys[0]} → ${this.heatmapWindow().keys[20]}`}
              </div>
              <div id="sidebar-heatmap" class="heatmap-full grid grid-cols-7 gap-1.5 w-fit touch-pan-y">
                ${this.renderSidebarHeatmap()}
              </div>
              ${this.renderHeatmapTodayOnly()}
              <p class="heatmap-hint text-[10px] text-[#B5AD9F]">Glissez le calendrier pour changer de jours.</p>
            </div>

            <div class="hidden lg:block space-y-1 pt-2 border-t border-[#4A4338]">
              <button type="button" data-admin-tab="settings" class="admin-side-settings ${sideItemCls('settings')}" title="Paramètres">
                <span class="admin-side-icon">⚙️</span>
                <span class="admin-side-text">Paramètres</span>
              </button>
              <button type="button" id="btn-admin-logout" class="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold text-[#B5AD9F] hover:text-red-300 hover:bg-red-500/10 transition-colors cursor-pointer" title="Se déconnecter">
                <span class="admin-side-icon">🚪</span>
                <span class="admin-side-text">Se déconnecter</span>
              </button>
            </div>
          </div>
        </aside>

        <!-- Zone principale -->
        <div class="flex-1 min-w-0 bg-[#100E0B] ${invoiceTab ? 'pb-28' : 'pb-12'}">
          <!-- En-tête principal -->
          <header id="admin-main-header" class="border-b border-[#4A4338] bg-[#100E0B]/95 backdrop-blur sticky top-0 z-30">
            <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div class="admin-title-mask">
                  <h1 class="${this.animateTabTransition ? 'admin-title-roll ' : ''}text-lg sm:text-xl font-extrabold text-[#F3EEE4] tracking-tight">${
                    this.activeTab === 'overview'
                      ? '<span class="hidden lg:inline">PANNEAU D’ADMINISTRATION GLOBALE</span><span class="lg:hidden">PANNEAU</span>'
                      : currentMeta.title
                  }</h1>
                </div>
                <p class="text-xs text-[#B5AD9F]">${currentMeta.subtitle}</p>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <button type="button" id="btn-global-refresh" class="px-3 py-1.5 rounded-lg border border-[#C4A46A]/50 bg-[#C4A46A]/15 text-xs font-bold text-[#F3EEE4] hover:bg-[#C4A46A]/25 transition-colors cursor-pointer" title="Actualiser les données Supabase">
                  ↻ Actualiser
                </button>
                <button type="button" id="btn-layout-lock" class="px-3 py-1.5 rounded-lg border border-[#C4A46A]/50 text-xs font-bold text-[#F3EEE4] hover:bg-[#C4A46A]/15 transition-colors cursor-pointer">
                  ${this.adminLayout.locked ? 'Déverrouiller' : 'Verrouiller'}
                </button>
                ${
                  this.adminLayout.locked
                    ? ''
                    : '<button type="button" id="btn-layout-reset" class="px-3 py-1.5 rounded-lg border border-[#4A4338] text-xs font-semibold text-[#B5AD9F] hover:bg-[#F3EEE4]/5 transition-colors cursor-pointer">Ordre d’origine</button>'
                }
                ${
                  invoiceTab
                    ? `<span id="header-receipt-num" class="px-3 py-1.5 rounded-lg bg-[#1A1713] border border-[#4A4338] text-xs font-mono font-bold text-[#C4A46A]">
                  ${escapeAttr(this.receiptNumber)}
                </span>
                <button type="button" id="btn-new-receipt" class="px-3.5 py-1.5 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold hover:bg-[#D4B67A] transition-colors cursor-pointer">
                  + Nouveau reçu
                </button>
                <button type="button" id="btn-reset-counter" class="px-3 py-1.5 rounded-lg border border-[#4A4338] text-xs font-semibold text-[#B5AD9F] hover:bg-[#F3EEE4]/5 transition-colors cursor-pointer" title="Remettre le compteur du jour à 0001">
                  ↺ 0001
                </button>`
                    : ''
                }
                <button type="button" data-admin-tab="settings" class="lg:hidden px-2.5 py-1.5 rounded-lg border border-[#4A4338] text-xs text-[#B5AD9F] cursor-pointer" title="Paramètres">
                  ⚙️
                </button>
                <button type="button" data-admin-logout class="lg:hidden px-2.5 py-1.5 rounded-lg border border-red-500/40 text-xs text-red-300 cursor-pointer" title="Se déconnecter">
                  🚪
                </button>
              </div>
            </div>

            <!-- Sous-onglets horizontaux (pilule pleine glissante façon Tessel) -->
            <div id="admin-top-tabs" class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-1 flex items-center gap-1.5 overflow-x-auto">
              <span id="admin-tab-slider" class="admin-tab-slider"></span>
              ${this.adminLayout.tabOrder.map((tab) => this.renderTopTab(tab, topTabCls)).join('')}
            </div>
          </header>

          <!-- Barre de compteurs croissants -->
          <div id="stats-bar-slot" class="${this.adminLayout.statsPinned ? 'admin-stats-pinned' : ''}">${this.renderStatsBar()}</div>

          <!-- Onglet 0 : Vue d'ensemble (Graphe de gestion) -->
          <section id="overview-tab-slot" data-admin-panel="overview" class="${this.activeTab === 'overview' ? viewAnimCls('overview') : 'hidden'} ${this.animateTabTransition && this.activeTab === 'overview' ? 'admin-stagger' : ''} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
            ${renderDashboardOverviewTab(this.history, this.stats, this.periodFilter, this.overviewAcctFilter, [...this.overviewOpenDetails], this.overviewPeriodOpen, this.dashboardDayContext())}
          </section>

          <!-- Onglet Commandes Clients -->
          <section data-admin-panel="orders" class="${this.activeTab === 'orders' ? viewAnimCls('orders') : 'hidden'} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
            <div id="orders-tab-slot" class="${this.animateTabTransition && this.activeTab === 'orders' ? 'admin-stagger' : ''}">
              ${renderAdminOrdersTab(this.clientOrders, this.ordersFilter, this.baumeOrders, this.history, {
                orderId: this.editingOrderId,
                baumeOrderId: this.editingBaumeOrderId,
              }, {
                orderIds: this.selectedOrderIds,
                baumeOrderIds: this.selectedBaumeOrderIds,
              })}
            </div>
          </section>

          <!-- Onglet Clients Inscrits (#50001+) -->
          <section data-admin-panel="clients" class="${this.activeTab === 'clients' ? viewAnimCls('clients') : 'hidden'} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
            <div id="clients-tab-slot" class="${this.animateTabTransition && this.activeTab === 'clients' ? 'admin-stagger' : ''}">
              ${renderAdminClientsTab(this.clientProfiles, this.clientsFilter, this.editingClientId)}
            </div>
          </section>

          <section data-admin-panel="caisse" class="${this.activeTab === 'caisse' ? viewAnimCls('caisse') : 'hidden'} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
            <div id="caisse-tab-slot">
              ${renderCashModuleTab(getCashDaySnapshot(), this.selectedCashMovementIds)}
            </div>
          </section>

          <section data-admin-panel="senders" class="${this.activeTab === 'senders' ? viewAnimCls('senders') : 'hidden'} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
            ${renderAdminContactsTab(this.contactsTabState('senders'))}
          </section>

          <section data-admin-panel="beneficiaries" class="${this.activeTab === 'beneficiaries' ? viewAnimCls('beneficiaries') : 'hidden'} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
            ${renderAdminContactsTab(this.contactsTabState('beneficiaries'))}
          </section>

          <!-- Onglet FIDELITE -->
          <section data-admin-panel="fidelite" class="${this.activeTab === 'fidelite' ? viewAnimCls('fidelite') : 'hidden'} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
            <div id="loyalty-tab-slot" class="${this.animateTabTransition && this.activeTab === 'fidelite' ? 'admin-stagger' : ''}">
              ${renderAdminLoyaltyTab({
                query: this.loyaltyQuery,
                cards: this.loyaltyCards,
                accounts: this.loyaltyAccounts,
                accountsWithoutCard: this.loyaltyAccountsWithoutCard,
                selected: this.loyaltySelected,
                loading: this.loyaltyLoading,
                scanMessage: this.loyaltyScanMessage,
                selectedCardNumbers: this.selectedLoyaltyCardNumbers,
                selectedAccountIds: this.selectedLoyaltyAccountIds,
                editingAccountId: this.loyaltyEditingAccountId,
                editingCardNumber: this.loyaltyEditingCardNumber,
              })}
            </div>
          </section>

          <!-- Onglet Messagerie Interne -->
          <section data-admin-panel="messages" class="${this.activeTab === 'messages' ? viewAnimCls('messages') : 'hidden'} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
            <div id="messages-tab-slot">
              ${renderAdminMessagingTab(this.clientMessages, this.clientProfiles, this.selectedThreadKey, this.messageSearch)}
            </div>
          </section>

        <!-- Onglet 1 : Facturier -->
        <main data-admin-panel="facturier" class="${this.activeTab === 'facturier' || this.activeTab === 'sorties' ? viewAnimCls(this.activeTab) : 'hidden'} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <!-- Colonne Gauche : Formulaire -->
          <section class="order-2 lg:order-1 lg:col-span-6 space-y-2 bg-[#1A1713] border border-[#C4A46A]/30 rounded-2xl p-3 sm:p-4 shadow-xl">
            <details class="fact-acc" data-fact-acc="operation" ${this.factAccOpenAttr('operation')}>
            <summary class="fact-acc-summary">2. Opération</summary>
            <div class="fact-acc-body space-y-3">
              <div class="flex items-center justify-between gap-2">
                <span class="${labelCls} mb-0">Mode de paiement / Type d'opération</span>
                <button type="button" id="btn-reset-channel" class="px-2.5 py-1 rounded-lg border border-red-400/35 text-[11px] font-bold text-red-300 hover:bg-red-500/15 cursor-pointer" title="Vider uniquement les champs de ce canal">
                  🧹 Réinitialiser ce canal
                </button>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2" id="channel-tabs">
                <button type="button" data-channel="mobile_money" class="channel-tab flex items-center justify-center gap-2 py-2.5 px-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer">
                  <img src="${this.assets?.channelLogos.mobile_money ?? ''}" alt="Mobile Money" class="w-5 h-5 rounded object-contain bg-white p-0.5 shrink-0" />
                  <span>Mobile Money</span>
                </button>
                <button type="button" data-channel="virement" class="channel-tab flex items-center justify-center gap-2 py-2.5 px-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer">
                  <img src="${this.assets?.channelLogos.virement ?? ''}" alt="Virement" class="w-5 h-5 rounded object-contain bg-white p-0.5 shrink-0" />
                  <span>Virement</span>
                </button>
                <button type="button" data-channel="paypal" class="channel-tab flex items-center justify-center gap-2 py-2.5 px-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer">
                  <img src="${this.assets?.channelLogos.paypal ?? ''}" alt="PayPal" class="w-5 h-5 rounded object-contain bg-white p-0.5 shrink-0" />
                  <span>PayPal</span>
                </button>
              </div>
              <div>
                <label for="field-status" class="${labelCls}">État du reçu (visuel immédiat)</label>
                <select id="field-status" class="${inputCls}">
                  <option value="" ${this.form.statusChosen ? '' : 'selected'}>Choisir un état…</option>
                  ${STATUS_LIST.map((st) => {
                    const meta = STATUS_META[st];
                    return `<option value="${st}" ${this.form.statusChosen && this.form.status === st ? 'selected' : ''}>${meta.shortLabel} — ${meta.badgeLabel}</option>`;
                  }).join('')}
                </select>
                <p data-error="status" class="text-xs text-red-400 mt-1 hidden"></p>
              </div>
            </div>
            </details>

            <details class="fact-acc" data-fact-acc="sender" ${this.factAccOpenAttr('sender')}>
            <summary class="fact-acc-summary">3. Expéditeur</summary>
            <div class="fact-acc-body space-y-3.5">
              <div>
                <label for="field-sender-pick" class="${labelCls}">Choisir un expéditeur enregistré</label>
                <select id="field-sender-pick" class="${inputCls}">
                  <option value="">Saisie manuelle ou recherche ci-dessous</option>
                  ${this.contactSenders
                    .map(
                      (sender) =>
                        `<option value="${escapeAttr(sender.id)}" ${contactDigits(this.form.senderPhone) === sender.phone_digits ? 'selected' : ''}>${escapeAttr(sender.full_name || 'Sans nom')} · ${escapeAttr(sender.phone)}</option>`
                    )
                    .join('')}
                </select>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="field-executing-service" class="${labelCls}">Canal / Service exécutant *</label>
                  <input id="field-executing-service" type="text" value="${escapeAttr(this.form.executingService)}" placeholder="Chreol Empire Transfert" class="${inputCls}" />
                  <p data-error="executingService" class="text-xs text-red-400 mt-1 hidden"></p>
                </div>
                <div>
                  <label for="field-operator" class="${labelCls}">Opérateur *</label>
                  <input id="field-operator" type="text" value="${escapeAttr(this.form.operatorName)}" placeholder="Ex: CHREOL-OP1" class="${inputCls}" />
                  <p data-error="operatorName" class="text-xs text-red-400 mt-1 hidden"></p>
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="field-sender-name" class="${labelCls}">Nom expéditeur (optionnel)</label>
                  <input id="field-sender-name" type="text" value="${escapeAttr(this.form.senderName)}" placeholder="Ex: Marc Dupont" class="${inputCls}" />
                </div>
                <div>
                  <label for="field-sender-phone" class="${labelCls}">WhatsApp expéditeur *</label>
                  <input id="field-sender-phone" type="tel" value="${escapeAttr(this.form.senderPhone)}" placeholder="+33612345678" class="${inputCls}" />
                  <p data-error="senderPhone" class="text-xs text-red-400 mt-1 hidden"></p>
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="field-issuing-bank" class="${labelCls}">Banque émettrice (optionnel)</label>
                  <input id="field-issuing-bank" type="text" value="${escapeAttr(this.form.issuingBank ?? '')}" placeholder="Ex: ZEN.COM, Revolut, BNP..." class="${inputCls}" />
                </div>
                <div>
                  <label for="field-transaction-number" class="${labelCls}">N° de transaction (optionnel)</label>
                  <input id="field-transaction-number" type="text" value="${escapeAttr(this.form.transactionNumber ?? '')}" placeholder="Ex: TXN-2026-9941" class="${inputCls}" />
                </div>
              </div>
            </div>
            </details>

            <details class="fact-acc" data-fact-acc="amount" ${this.factAccOpenAttr('amount')}>
            <summary class="fact-acc-summary">4. Montant</summary>
            <div class="fact-acc-body space-y-2">
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label for="field-input-currency" class="${labelCls}">Devise reçue</label>
                  <select id="field-input-currency" class="${inputCls}">
                    <option value="EUR" ${(this.form.inputCurrency ?? 'EUR') === 'EUR' ? 'selected' : ''}>EUR (€)</option>
                    <option value="FCFA" ${this.form.inputCurrency === 'FCFA' ? 'selected' : ''}>FCFA</option>
                  </select>
                </div>
                <div class="sm:col-span-2">
                  <label for="field-amount" class="${labelCls}">
                    ${this.isSortiesMode() ? 'Montant de la sortie' : 'Montant total reçu'} (${this.form.inputCurrency === 'FCFA' ? 'FCFA' : '€'}) *
                  </label>
                  <input id="field-amount" type="number" min="1" step="${this.form.inputCurrency === 'FCFA' ? '100' : '0.01'}" value="${this.form.inputCurrency === 'FCFA' ? (this.form.amountInputValue ?? Math.round(this.form.amountEur * (this.form.exchangeRate || currentExchangeRateFcfa()))) : this.form.amountEur}" class="${inputCls} text-base font-bold" />
                  <p data-error="amountEur" class="text-xs text-red-400 mt-1 hidden"></p>
                </div>
              </div>
              <label class="inline-flex items-center gap-2 cursor-pointer select-none">
                <input id="field-fees-included" type="checkbox" ${this.form.feesIncludedMode ? 'checked' : ''} class="rounded border-[#C4A46A]/50 bg-[#100E0B] text-[#C4A46A] focus:ring-[#C4A46A]" />
                <span class="text-xs font-semibold text-[#D0894A]">
                  Frais inclus dans le total reçu (103 € → 3 € · 515 € → 15 € · 1030 € → 30 €)
                </span>
              </label>
            </div>
            </details>

            <details class="fact-acc" id="acc-beneficiary" data-fact-acc="beneficiary" ${this.factAccOpenAttr('beneficiary')}>
            <summary class="fact-acc-summary">5. Bénéficiaire</summary>
            <div class="fact-acc-body space-y-2">
              <label for="field-beneficiary-pick" class="${labelCls}">Choisir un bénéficiaire enregistré</label>
              <select id="field-beneficiary-pick" class="${inputCls}">
                <option value="">Saisie manuelle</option>
                ${this.invoiceBeneficiaryChoices()
                  .map((beneficiary) => {
                    const selected = this.invoiceBeneficiarySelected(beneficiary) ? 'selected' : '';
                    return `<option value="${escapeAttr(beneficiary.id)}" ${selected}>${escapeAttr(beneficiary.full_name || 'Sans nom')} · ${escapeAttr(beneficiary.phone || beneficiary.iban || beneficiary.paypal_value || '')}</option>`;
                  })
                  .join('')}
              </select>
            </div>
            <div id="fields-mobile_money" class="fact-acc-body space-y-3.5">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="field-mm-country" class="${labelCls}">Pays bénéficiaire *</label>
                  <select id="field-mm-country" class="${inputCls}">
                    ${COUNTRY_OPTIONS.map((c) => `<option value="${c.name}" ${this.form.mmCountry === c.name ? 'selected' : ''}>${c.flag} ${c.name}</option>`).join('')}
                  </select>
                  <p data-error="mmCountry" class="text-xs text-red-400 mt-1 hidden"></p>
                  <div id="mm-custom-country-box" class="${this.form.mmCountry === 'Autre' ? '' : 'hidden'} mt-2">
                    <input id="field-mm-custom-country" type="text" value="${escapeAttr(this.form.mmCustomCountry ?? '')}" placeholder="Saisir le pays..." class="${inputCls}" />
                    <p data-error="mmCustomCountry" class="text-xs text-red-400 mt-1 hidden"></p>
                  </div>
                </div>
                <div>
                  <label for="field-mm-operator" class="${labelCls}">Opérateur Mobile Money *</label>
                  <div class="flex items-center gap-2">
                    <img id="mm-operator-logo-preview" src="${this.assets?.operatorLogos[this.form.mmOperator] ?? ''}" alt="${escapeAttr(this.form.mmOperator)}" class="w-9 h-9 rounded-lg object-contain bg-white border border-[#C4A46A]/50 p-1 shrink-0" />
                    <select id="field-mm-operator" class="${inputCls}">
                      ${MM_OPERATORS.map((op) => `<option value="${op}" ${this.form.mmOperator === op ? 'selected' : ''}>${op}</option>`).join('')}
                    </select>
                  </div>
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="field-mm-name" class="${labelCls}">Nom complet bénéficiaire *</label>
                  <input id="field-mm-name" type="text" value="${escapeAttr(this.form.mmRecipientName)}" placeholder="Ex: Jean Mballa" class="${inputCls}" />
                  <p data-error="mmRecipientName" class="text-xs text-red-400 mt-1 hidden"></p>
                </div>
                <div>
                  <label for="field-mm-phone" class="${labelCls}">Téléphone bénéficiaire *</label>
                  <input id="field-mm-phone" type="tel" value="${escapeAttr(this.form.mmRecipientPhone)}" placeholder="+237690000000" class="${inputCls}" />
                  <p data-error="mmRecipientPhone" class="text-xs text-red-400 mt-1 hidden"></p>
                  <p id="mm-phone-detect" class="text-xs mt-1 font-semibold hidden" aria-live="polite"></p>
                </div>
              </div>
            </div>

            <div id="fields-virement" class="hidden fact-acc-body space-y-3.5">
              <div>
                <label for="field-vir-name" class="${labelCls}">Nom bénéficiaire *</label>
                <input id="field-vir-name" type="text" value="${escapeAttr(this.form.virRecipientName)}" placeholder="Ex: Société / Nom complet" class="${inputCls}" />
                <p data-error="virRecipientName" class="text-xs text-red-400 mt-1 hidden"></p>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="field-vir-iban" class="${labelCls}">Numéro IBAN *</label>
                  <input id="field-vir-iban" type="text" value="${escapeAttr(this.form.virIban)}" placeholder="CM2110002000300040005000678" class="${inputCls} font-mono uppercase" />
                  <p data-error="virIban" class="text-xs text-red-400 mt-1 hidden"></p>
                </div>
                <div>
                  <label for="field-vir-bic" class="${labelCls}">Code BIC / SWIFT *</label>
                  <input id="field-vir-bic" type="text" value="${escapeAttr(this.form.virBic)}" placeholder="AFRICMCX" class="${inputCls} font-mono uppercase" />
                  <p data-error="virBic" class="text-xs text-red-400 mt-1 hidden"></p>
                </div>
              </div>
              <div>
                <label for="field-vir-bank" class="${labelCls}">Banque (optionnel)</label>
                <input id="field-vir-bank" type="text" value="${escapeAttr(this.form.virBankName)}" placeholder="Ex: Afriland First Bank" class="${inputCls}" />
              </div>
            </div>

            <div id="fields-paypal" class="hidden fact-acc-body space-y-3.5">
              <div>
                <label for="field-pp-name" class="${labelCls}">Nom bénéficiaire (optionnel)</label>
                <input id="field-pp-name" type="text" value="${escapeAttr(this.form.ppRecipientName)}" placeholder="Ex: Claire Ndi" class="${inputCls}" />
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label for="field-pp-type" class="${labelCls}">Type identifiant *</label>
                  <select id="field-pp-type" class="${inputCls}">
                    <option value="email" ${this.form.ppIdentifierType === 'email' ? 'selected' : ''}>Email</option>
                    <option value="phone" ${this.form.ppIdentifierType === 'phone' ? 'selected' : ''}>Téléphone</option>
                    <option value="paypal_me" ${this.form.ppIdentifierType === 'paypal_me' ? 'selected' : ''}>PayPal.me</option>
                    <option value="direct_link" ${this.form.ppIdentifierType === 'direct_link' ? 'selected' : ''}>Lien direct</option>
                  </select>
                </div>
                <div class="sm:col-span-2">
                  <label for="field-pp-value" class="${labelCls}">Identifiant PayPal *</label>
                  <input id="field-pp-value" type="text" value="${escapeAttr(this.form.ppIdentifierValue)}" placeholder="client@exemple.com" class="${inputCls}" />
                  <p data-error="ppIdentifierValue" class="text-xs text-red-400 mt-1 hidden"></p>
                </div>
              </div>
            </div>
            </details>

            <details class="fact-acc" data-fact-acc="rules" ${this.factAccOpenAttr('rules')}>
            <summary class="fact-acc-summary">6. Règle interne</summary>
            <div class="fact-acc-body space-y-3">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="field-exchange-rate" class="${labelCls}">Taux interne (1 € = X FCFA — non affiché sur le reçu)</label>
                  <input id="field-exchange-rate" type="number" min="1" step="1" value="${this.form.exchangeRate || currentExchangeRateFcfa()}" class="${inputCls}" />
                  <p data-error="exchangeRate" class="text-xs text-red-400 mt-1 hidden"></p>
                </div>
                <div>
                  <label for="field-actual-cost" class="${labelCls}">Coût réel déboursé (€) — marge interne</label>
                  <input id="field-actual-cost" type="number" min="0" step="0.01" value="${this.form.actualCostEur !== null && this.form.actualCostEur !== undefined ? this.form.actualCostEur : ''}" placeholder="Ex: 92 (jamais sur le reçu)" class="${inputCls}" />
                </div>
              </div>
              ${
                this.isSortiesMode()
                  ? '<p class="text-xs text-[#B5AD9F]">Aucune commission sur une sortie. Le montant est prélevé sur le total des commissions, qui peut passer en négatif.</p>'
                  : `<label class="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <input id="field-comm-manual" type="checkbox" ${this.form.commissionManual ? 'checked' : ''} class="rounded border-[#C4A46A]/50 bg-[#100E0B] text-[#C4A46A] focus:ring-[#C4A46A]" />
                <span class="text-sm font-semibold text-[#F3EEE4]">Commission personnalisée (surcharge manuelle)</span>
              </label>`
              }
              <div id="custom-commission-box" class="${this.form.commissionManual ? '' : 'hidden'} grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#100E0B] p-3 rounded-xl border border-[#D0894A]/35">
                <div>
                  <label for="field-comm-value" class="${labelCls}">Commission (€) *</label>
                  <input id="field-comm-value" type="number" min="0" step="0.5" value="${this.form.manualCommissionEur}" class="${inputCls}" />
                  <p data-error="manualCommissionEur" class="text-xs text-red-400 mt-1 hidden"></p>
                </div>
                <div>
                  <label for="field-comm-reason" class="${labelCls}">Motif obligatoire *</label>
                  <input id="field-comm-reason" type="text" value="${escapeAttr(this.form.commissionReason)}" placeholder="Ex: Geste commercial client fidèle" class="${inputCls}" />
                  <p data-error="commissionReason" class="text-xs text-red-400 mt-1 hidden"></p>
                </div>
              </div>
            </div>
            </details>

            <details class="fact-acc" data-fact-acc="receipt-text" ${this.factAccOpenAttr('receipt-text')}>
            <summary class="fact-acc-summary">7. Texte du reçu</summary>
            <div class="fact-acc-body space-y-3">
              <div>
                <label for="field-operator-note" class="${labelCls}">Particularité / Note sur la facture (optionnel)</label>
                <input id="field-operator-note" type="text" value="${escapeAttr(this.form.operatorNote ?? '')}" placeholder="Ex: Remise confirmée sur WhatsApp · Prioritaire" class="${inputCls}" />
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="field-receipt-header-title" class="${labelCls}">Titre en-tête du reçu</label>
                  <input id="field-receipt-header-title" type="text" value="${escapeAttr(this.form.receiptHeaderTitle ?? 'CHREOL EMPIRE TRANSFERT')}" placeholder="CHREOL EMPIRE TRANSFERT" class="${inputCls}" />
                </div>
                <div>
                  <label for="field-custom-footer" class="${labelCls}">Texte bas de page (mémorisé par action)</label>
                  <input id="field-custom-footer" type="text" value="${escapeAttr(this.form.customFooterText ?? loadActionFooterText(this.form.channel))}" placeholder="Mentions légales personnalisées..." class="${inputCls}" />
                </div>
              </div>
              <label class="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <input id="field-show-signatures" type="checkbox" ${this.form.showSignaturesAndStamp !== false ? 'checked' : ''} class="rounded border-[#C4A46A]/50 bg-[#100E0B] text-[#C4A46A] focus:ring-[#C4A46A]" />
                <span class="text-sm font-semibold text-[#F3EEE4]">Afficher les signatures et le cachet</span>
              </label>
            </div>
            </details>

            <details class="fact-acc" data-fact-acc="accounting" ${this.factAccOpenAttr('accounting')}>
            <summary class="fact-acc-summary">8. Comptabilité</summary>
            <div class="fact-acc-body space-y-3">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold uppercase tracking-widest text-[#C4A46A]">Marge / Perte / Bonus / Erreur</span>
                <span class="text-[10px] text-[#B5AD9F]">Jamais affiché sur le reçu</span>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label for="field-adj-type" class="${labelCls}">Ajustement</label>
                  <select id="field-adj-type" class="${inputCls}">
                    <option value="NONE" ${(this.form.adjustmentType ?? 'NONE') === 'NONE' ? 'selected' : ''}>Aucun</option>
                    <option value="MARGIN" ${this.form.adjustmentType === 'MARGIN' ? 'selected' : ''}>💹 Marge (+)</option>
                    <option value="BONUS" ${this.form.adjustmentType === 'BONUS' ? 'selected' : ''}>🎁 Bonus (+)</option>
                    <option value="LOSS" ${this.form.adjustmentType === 'LOSS' ? 'selected' : ''}>📉 Perte (-)</option>
                    <option value="ERROR" ${this.form.adjustmentType === 'ERROR' ? 'selected' : ''}>🚨 Erreur (-)</option>
                  </select>
                </div>
                <div>
                  <label for="field-adj-amount" class="${labelCls}">Montant (€)</label>
                  <input id="field-adj-amount" type="number" min="0" step="0.01" value="${this.form.adjustmentAmountEur ?? ''}" placeholder="Ex: 10" class="${inputCls}" />
                </div>
                <div>
                  <label for="field-adj-reason" class="${labelCls}">Motif</label>
                  <input id="field-adj-reason" type="text" value="${escapeAttr(this.form.adjustmentReason ?? '')}" placeholder="Ex: Manque 10€ dépôt / Bonus" class="${inputCls}" />
                </div>
              </div>
            </div>
            </details>
          </section>

          <!-- Colonne Droite : la facture reste visible, le calcul se déplie -->
          <section class="facturier-preview order-1 lg:order-2 lg:col-span-6 space-y-3 lg:sticky lg:top-4">
            <div id="commission-card-slot"></div>

            <!-- Boutons d'action (menu déroulant replié par défaut pour remonter l'aperçu de la facture) -->
            <details class="group bg-[#1A1713] border border-[#C4A46A]/30 rounded-2xl overflow-hidden">
              <summary class="flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer select-none list-none hover:bg-[#F3EEE4]/5 transition-colors">
                <span class="text-xs font-bold uppercase tracking-widest text-[#C4A46A]">
                  Enregistrement Supabase, Envoi &amp; Exportation
                </span>
                <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#B5AD9F]">
                  <span>Actions</span>
                  <svg class="w-4 h-4 text-[#C4A46A] transition-transform duration-200 group-open:rotate-180" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
                </span>
              </summary>
              <div class="px-4 pb-4 pt-1 space-y-3 border-t border-[#C4A46A]/20">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                <button type="button" id="btn-save-dispatch" class="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-gradient-to-r from-[#C4A46A] to-[#D4B67A] hover:brightness-110 text-[#100E0B] font-extrabold text-sm shadow-lg transition-all cursor-pointer">
                  ☁️ Sauvegarder &amp; Envoyer (Email / Telegram)
                </button>
                <button type="button" id="btn-save-only" class="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl border border-[#C4A46A] hover:bg-[#C4A46A]/15 text-[#F3EEE4] font-extrabold text-sm transition-all cursor-pointer">
                  💾 Sauvegarder uniquement
                </button>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button type="button" id="btn-save-receipt-json" class="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[#C4A46A]/50 hover:bg-[#C4A46A]/15 text-[#F3EEE4] font-bold text-sm transition-all cursor-pointer">
                  📥 Sauvegarder en JSON
                </button>
                <label class="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[#4A4338] hover:bg-[#F3EEE4]/10 text-[#F3EEE4] font-bold text-sm transition-all cursor-pointer">
                  📂 Ouvrir un JSON
                  <input type="file" id="input-load-receipt-json" accept="application/json" class="hidden" />
                </label>
                <button type="button" id="btn-export-wa" class="sm:col-span-2 flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-[#0b2916] font-extrabold text-sm shadow-lg transition-all cursor-pointer">
                  📲 Partager sur WhatsApp
                </button>
                <div class="sm:col-span-2 grid grid-cols-3 gap-2">
                  <button type="button" id="btn-export-png" class="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#C4A46A] hover:bg-[#D4B67A] text-[#100E0B] font-bold text-xs sm:text-sm transition-all cursor-pointer">
                    🖼️ PNG (HD)
                  </button>
                  <button type="button" id="btn-export-jpg" class="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#C4A46A]/85 hover:bg-[#D4B67A] text-[#100E0B] font-bold text-xs sm:text-sm transition-all cursor-pointer">
                    🖼️ JPG
                  </button>
                  <button type="button" id="btn-export-webp" class="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#C4A46A]/70 hover:bg-[#D4B67A] text-[#100E0B] font-bold text-xs sm:text-sm transition-all cursor-pointer">
                    🖼️ WebP
                  </button>
                </div>
                <button type="button" id="btn-export-pdf" class="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[#C4A46A]/60 hover:bg-[#C4A46A]/15 text-[#F3EEE4] font-bold text-sm transition-all cursor-pointer">
                  📄 Télécharger PDF
                </button>
                <button type="button" id="btn-copy-img" class="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[#4A4338] hover:bg-[#F3EEE4]/10 text-[#F3EEE4] font-semibold text-sm transition-all cursor-pointer">
                  📋 Copier l’image
                </button>
              </div>
              </div>
            </details>

            <!-- Aperçu en direct (440px natif, responsive sur mobile) -->
            <div class="flex flex-col items-center w-full">
              <div class="text-xs font-semibold uppercase tracking-widest text-[#B5AD9F] mb-2.5">
                Aperçu officiel en direct
              </div>
              <label class="inline-flex items-center gap-2 mb-2.5 cursor-pointer select-none">
                <input id="field-show-signatures-preview" type="checkbox" ${this.form.showSignaturesAndStamp !== false ? 'checked' : ''} class="rounded border-[#C4A46A]/50 bg-[#100E0B] text-[#C4A46A] focus:ring-[#C4A46A]" />
                <span class="text-xs font-semibold text-[#F3EEE4]">Afficher les signatures et le cachet</span>
              </label>
              <div id="receipt-responsive-viewport" class="w-full flex justify-center overflow-hidden pb-4">
                <div id="receipt-scale-wrapper" style="transform-origin: top center;">
                  <div id="receipt-preview-slot"></div>
                </div>
              </div>
            </div>
          </section>
        </main>

        <section data-admin-panel="baume" class="${this.activeTab === 'baume' ? viewAnimCls('baume') : 'hidden'} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
          <div id="baume-tab-slot"></div>
        </section>

        <!-- Onglet 2 : Retrait Mobile Money -->
        <section data-admin-panel="withdrawal" class="${this.activeTab === 'withdrawal' ? viewAnimCls('withdrawal') : 'hidden'} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
          <div id="withdrawal-tab-slot"></div>
        </section>

        <!-- Onglet 3 : Facturier B2B indépendant -->
        <section data-admin-panel="b2b" class="${this.activeTab === 'b2b' ? viewAnimCls('b2b') : 'hidden'} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
          <div id="b2b-tab-slot"></div>
        </section>

        <!-- Onglet 3 : Historique Supabase -->
        <section data-admin-panel="history" class="${this.activeTab === 'history' ? viewAnimCls('history') : 'hidden'} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
          <div id="history-tab-slot">
            ${renderHistoryTab(this.history, this.historyFilters, isSupaReady, this.periodFilter, this.historyPeriodOpen, this.editingReceiptId, this.selectedReceiptIds)}
          </div>
        </section>

        ${renderCashAdjustModal()}

        <!-- Onglet 3 : Paramètres -->
        <section data-admin-panel="settings" class="${this.activeTab === 'settings' ? viewAnimCls('settings') : 'hidden'} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
          <div id="settings-tab-slot">
            ${this.assets ? renderSettingsTab(this.settings, this.assets) : ''}
          </div>
        </section>
        </div>

        <div id="admin-toast" class="hidden"></div>
        ${this.renderContactEditPopup()}
        ${this.renderHeatmapPopup()}
        ${
          invoiceTab
            ? `<div id="invoice-progress-dock">${this.renderInvoiceProgressDock()}</div>`
            : ''
        }
      </div>
    `;
  }

  private applyTabMotion(): void {
    const slider = this.root.querySelector<HTMLElement>('#admin-tab-slider');
    const activeBtn = this.root.querySelector<HTMLButtonElement>(
      `#admin-top-tabs [data-admin-tab="${this.activeTab}"]`
    );

    if (slider && activeBtn) {
      const targetLeft = activeBtn.offsetLeft;
      const targetWidth = activeBtn.offsetWidth;

      if (this.prevTopTabRect && this.animateTabTransition) {
        slider.style.transition = 'none';
        slider.style.width = `${this.prevTopTabRect.width}px`;
        slider.style.transform = `translateX(${this.prevTopTabRect.left}px)`;
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            slider.style.transition =
              'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), width 320ms cubic-bezier(0.22, 1, 0.36, 1)';
            slider.style.width = `${targetWidth}px`;
            slider.style.transform = `translateX(${targetLeft}px)`;
          });
        });
      } else {
        slider.style.transition = 'none';
        slider.style.width = `${targetWidth}px`;
        slider.style.transform = `translateX(${targetLeft}px)`;
      }
    }

    if (this.animateTabTransition && this.activeTab === 'overview') {
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (!prefersReduced) {
        this.root.querySelectorAll<HTMLElement>('#stats-bar-slot strong, #stats-bar-slot .tabular-nums').forEach((el) => {
          const raw = el.textContent?.trim() ?? '';
          const match = raw.match(/^([+-]?\s*\d[\d\s\u202f]*(?:[.,]\d+)?)(.*)$/);
          if (!match) return;
          const numericStr = match[1].replace(/[\s\u202f]/g, '').replace(',', '.');
          const target = Number.parseFloat(numericStr);
          if (!Number.isFinite(target) || target === 0) return;
          const suffix = match[2] ?? '';
          const hasDecimal = /[.,]\d+/.test(match[1]);
          const start = performance.now();
          const duration = 380;
          const step = (now: number) => {
            const p = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - p, 3);
            const val = target * eased;
            el.textContent = hasDecimal
              ? `${val.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${suffix}`
              : `${Math.round(val).toLocaleString('fr-FR')}${suffix}`;
            if (p < 1) requestAnimationFrame(step);
            else el.textContent = raw;
          };
          requestAnimationFrame(step);
        });
      }
    }

    this.animateTabTransition = false;
    this.prevTopTabRect = null;
  }

  private invoiceBeneficiaryChoices(): ContactBeneficiary[] {
    const digits = contactDigits(this.form.senderPhone);
    const sender = this.contactSenders.find((row) => row.phone_digits === digits);
    if (!sender) return this.contactBeneficiaries;
    const linkedIds = new Set(
      this.contactLinks.filter((link) => link.sender_id === sender.id).map((link) => link.beneficiary_id)
    );
    const linked = this.contactBeneficiaries.filter((row) => linkedIds.has(row.id));
    return linked.length > 0 ? linked : this.contactBeneficiaries;
  }

  private invoiceBeneficiarySelected(beneficiary: ContactBeneficiary): boolean {
    if (beneficiary.channel === 'virement') {
      return this.form.channel === 'virement' && this.form.virIban.trim().toUpperCase() === (beneficiary.iban ?? '').trim().toUpperCase();
    }
    if (beneficiary.channel === 'paypal') {
      return this.form.channel === 'paypal' && this.form.ppIdentifierValue.trim() === (beneficiary.paypal_value ?? beneficiary.email ?? '').trim();
    }
    return this.form.channel === 'mobile_money' && contactDigits(this.form.mmRecipientPhone) === contactDigits(beneficiary.phone ?? '');
  }

  private revealInvoiceContact(section: 'sender' | 'beneficiary'): void {
    this.factAccOpen.add(section);
    const details = this.root.querySelector<HTMLDetailsElement>(`details[data-fact-acc="${section}"]`);
    if (details) details.open = true;
  }

  private async loadContactDirectory(): Promise<void> {
    try {
      let directory = await loadContactDirectory();
      if (!this.contactsBackfilled && directory.senders.length === 0) {
        let receipts = this.history;
        if (receipts.length === 0) {
          receipts = await fetchReceiptsFromSupabase(this.settings).catch(() => []);
        }
        await backfillContactDirectory({
          receipts,
          profiles: this.clientProfiles,
          orders: this.clientOrders,
        });
        directory = await loadContactDirectory();
      }
      this.contactsBackfilled = true;
      this.contactSenders = directory.senders;
      this.contactBeneficiaries = directory.beneficiaries;
      this.contactLinks = directory.links;
      this.pruneContactListPrefs();
      this.contactError = '';
    } catch (error) {
      this.contactError = directorySetupMessage(error);
    }
    if (this.activeTab === 'senders' || this.activeTab === 'beneficiaries' || this.activeTab === 'facturier' || this.activeTab === 'sorties') {
      this.refreshAdminView();
    }
  }

  private renderContactEditPopup(): string {
    if (this.activeTab !== 'senders' && this.activeTab !== 'beneficiaries') return '';
    return renderContactEditPopup(this.contactsTabState(this.activeTab));
  }

  private contactsTabState(mode: 'senders' | 'beneficiaries') {
    return {
      mode,
      query: this.contactQuery,
      senders: this.contactSenders,
      beneficiaries: this.contactBeneficiaries,
      links: this.contactLinks,
      editingSenderId: this.editingSenderId,
      editingBeneficiaryId: this.editingBeneficiaryId,
      selectedSenderId: this.selectedContactSenderId,
      selectedSenderIds: this.selectedSenderContactIds,
      selectedBeneficiaryIds: this.selectedBeneficiaryContactIds,
      pinnedSenderIds: this.pinnedSenderIds,
      pinnedBeneficiaryIds: this.pinnedBeneficiaryIds,
      senderToolsOpen: this.senderToolsOpen,
      beneficiaryToolsOpen: this.beneficiaryToolsOpen,
      error: this.contactError,
    };
  }

  private loadContactListPrefs(): void {
    try {
      const raw = localStorage.getItem('chreol_admin_contact_list_v1');
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        selectedSenders?: string[];
        selectedBeneficiaries?: string[];
        pinnedSenders?: string[];
        pinnedBeneficiaries?: string[];
        senderToolsOpen?: boolean;
        beneficiaryToolsOpen?: boolean;
      };
      this.selectedSenderContactIds = new Set((parsed.selectedSenders ?? []).filter(Boolean));
      this.selectedBeneficiaryContactIds = new Set((parsed.selectedBeneficiaries ?? []).filter(Boolean));
      this.pinnedSenderIds = new Set((parsed.pinnedSenders ?? []).filter(Boolean));
      this.pinnedBeneficiaryIds = new Set((parsed.pinnedBeneficiaries ?? []).filter(Boolean));
      this.senderToolsOpen = parsed.senderToolsOpen === true;
      this.beneficiaryToolsOpen = parsed.beneficiaryToolsOpen === true;
    } catch {
      this.selectedSenderContactIds = new Set();
      this.selectedBeneficiaryContactIds = new Set();
      this.pinnedSenderIds = new Set();
      this.pinnedBeneficiaryIds = new Set();
    }
  }

  private saveContactListPrefs(): void {
    try {
      localStorage.setItem(
        'chreol_admin_contact_list_v1',
        JSON.stringify({
          selectedSenders: [...this.selectedSenderContactIds],
          selectedBeneficiaries: [...this.selectedBeneficiaryContactIds],
          pinnedSenders: [...this.pinnedSenderIds],
          pinnedBeneficiaries: [...this.pinnedBeneficiaryIds],
          senderToolsOpen: this.senderToolsOpen,
          beneficiaryToolsOpen: this.beneficiaryToolsOpen,
        })
      );
    } catch {
      /* ignore quota or private mode */
    }
  }

  private pruneContactListPrefs(): void {
    const senderIds = new Set(this.contactSenders.map((row) => row.id));
    const beneficiaryIds = new Set(this.contactBeneficiaries.map((row) => row.id));
    for (const id of [...this.selectedSenderContactIds]) if (!senderIds.has(id)) this.selectedSenderContactIds.delete(id);
    for (const id of [...this.pinnedSenderIds]) if (!senderIds.has(id)) this.pinnedSenderIds.delete(id);
    for (const id of [...this.selectedBeneficiaryContactIds]) if (!beneficiaryIds.has(id)) this.selectedBeneficiaryContactIds.delete(id);
    for (const id of [...this.pinnedBeneficiaryIds]) if (!beneficiaryIds.has(id)) this.pinnedBeneficiaryIds.delete(id);
    this.saveContactListPrefs();
  }

  private readContactEditDraft(): Record<string, string> | null {
    const form = this.root.querySelector<HTMLFormElement>('#sender-edit-form, #beneficiary-edit-form');
    if (!form) return null;
    const draft: Record<string, string> = {};
    for (const [key, value] of new FormData(form).entries()) draft[key] = String(value);
    return draft;
  }

  private restoreContactEditDraft(draft: Record<string, string> | null): void {
    if (!draft) return;
    const form = this.root.querySelector<HTMLFormElement>('#sender-edit-form, #beneficiary-edit-form');
    if (!form) return;
    for (const [key, value] of Object.entries(draft)) {
      const field = form.elements.namedItem(key);
      if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) {
        field.value = value;
      }
    }
  }

  private closeContactEdit(): void {
    this.editingSenderId = null;
    this.editingBeneficiaryId = null;
    this.refreshAdminView();
  }

  private refreshAdminView(): void {
    const keepContactsScroll = this.activeTab === 'senders' || this.activeTab === 'beneficiaries';
    const scrollY = keepContactsScroll ? window.scrollY : 0;
    const draft = keepContactsScroll ? this.readContactEditDraft() : null;
    const active = document.activeElement;
    const popupField =
      active instanceof HTMLInputElement || active instanceof HTMLSelectElement || active instanceof HTMLTextAreaElement
        ? active.closest('#contact-edit-popup')
          ? active
          : null
        : null;
    const focusName = popupField?.name ?? '';
    const selectionStart = popupField instanceof HTMLInputElement || popupField instanceof HTMLTextAreaElement ? popupField.selectionStart : null;
    const selectionEnd = popupField instanceof HTMLInputElement || popupField instanceof HTMLTextAreaElement ? popupField.selectionEnd : null;

    this.renderShell();
    this.bindEvents();
    this.updateLiveRegions();

    this.restoreContactEditDraft(draft);
    if (keepContactsScroll) window.scrollTo(0, scrollY);
    if (!focusName) return;
    const next = this.root.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      `#contact-edit-popup [name="${CSS.escape(focusName)}"]`
    );
    if (!next) return;
    next.focus();
    if (
      (next instanceof HTMLInputElement || next instanceof HTMLTextAreaElement) &&
      selectionStart != null &&
      selectionEnd != null
    ) {
      try {
        next.setSelectionRange(selectionStart, selectionEnd);
      } catch {
        // Certains champs refusent setSelectionRange.
      }
    }
  }

  private bindContactEvents(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-contacts-tools]').forEach((button) => {
      button.addEventListener('click', () => {
        const mode = button.dataset.contactsTools;
        if (mode === 'senders') this.senderToolsOpen = !this.senderToolsOpen;
        if (mode === 'beneficiaries') this.beneficiaryToolsOpen = !this.beneficiaryToolsOpen;
        this.saveContactListPrefs();
        this.refreshAdminView();
      });
    });

    const refreshContactSelection = () => {
      this.saveContactListPrefs();
      this.refreshAdminView();
    };
    const sendersPanel = this.root.querySelector<HTMLElement>('[data-admin-panel="senders"]');
    const beneficiariesPanel = this.root.querySelector<HTMLElement>('[data-admin-panel="beneficiaries"]');
    if (sendersPanel) {
      bindAdminBulkSelection(sendersPanel, { 'contact-senders': this.selectedSenderContactIds }, refreshContactSelection);
    }
    if (beneficiariesPanel) {
      bindAdminBulkSelection(
        beneficiariesPanel,
        { 'contact-beneficiaries': this.selectedBeneficiaryContactIds },
        refreshContactSelection
      );
    }

    this.root.querySelectorAll<HTMLButtonElement>('[data-sender-pin]').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.dataset.senderPin ?? '';
        if (!id) return;
        if (this.pinnedSenderIds.has(id)) this.pinnedSenderIds.delete(id);
        else this.pinnedSenderIds.add(id);
        this.saveContactListPrefs();
        this.refreshAdminView();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-beneficiary-pin]').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.dataset.beneficiaryPin ?? '';
        if (!id) return;
        if (this.pinnedBeneficiaryIds.has(id)) this.pinnedBeneficiaryIds.delete(id);
        else this.pinnedBeneficiaryIds.add(id);
        this.saveContactListPrefs();
        this.refreshAdminView();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-contact-pin]').forEach((button) => {
      button.addEventListener('click', () => {
        const list = button.dataset.contactPin;
        const ids = list === 'contact-senders' ? this.selectedSenderContactIds : this.selectedBeneficiaryContactIds;
        const pinned = list === 'contact-senders' ? this.pinnedSenderIds : this.pinnedBeneficiaryIds;
        ids.forEach((id) => pinned.add(id));
        this.saveContactListPrefs();
        this.refreshAdminView();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-contact-unpin]').forEach((button) => {
      button.addEventListener('click', () => {
        const list = button.dataset.contactUnpin;
        const ids = list === 'contact-senders' ? this.selectedSenderContactIds : this.selectedBeneficiaryContactIds;
        const pinned = list === 'contact-senders' ? this.pinnedSenderIds : this.pinnedBeneficiaryIds;
        ids.forEach((id) => pinned.delete(id));
        this.saveContactListPrefs();
        this.refreshAdminView();
      });
    });

    const onlySelectedId = (ids: Set<string>): string | null => (ids.size === 1 ? [...ids][0] : null);

    this.root.querySelectorAll<HTMLButtonElement>('[data-contact-bulk-edit]').forEach((button) => {
      button.addEventListener('click', () => {
        const list = button.dataset.contactBulkEdit;
        if (list === 'contact-senders') {
          const id = onlySelectedId(this.selectedSenderContactIds);
          if (!id) return;
          this.editingBeneficiaryId = null;
          this.editingSenderId = id;
        } else if (list === 'contact-beneficiaries') {
          const id = onlySelectedId(this.selectedBeneficiaryContactIds);
          if (!id) return;
          this.editingSenderId = null;
          this.editingBeneficiaryId = id;
        }
        this.refreshAdminView();
        this.root.querySelector<HTMLInputElement>('#sender-edit-form input[name="fullName"], #beneficiary-edit-form input[name="fullName"]')?.focus();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-contact-bulk-invoice]').forEach((button) => {
      button.addEventListener('click', () => {
        const list = button.dataset.contactBulkInvoice;
        if (list === 'contact-senders') {
          const id = onlySelectedId(this.selectedSenderContactIds);
          const sender = this.contactSenders.find((row) => row.id === id);
          if (!sender) return;
          applySenderToForm(this.form, sender);
          this.persistInvoiceDraft();
          this.activeTab = this.activeTab === 'sorties' ? 'sorties' : 'facturier';
          this.refreshAdminView();
          this.revealInvoiceContact('sender');
          this.showToast('Expéditeur chargé dans la facture.', 'info');
          return;
        }
        if (list === 'contact-beneficiaries') {
          const id = onlySelectedId(this.selectedBeneficiaryContactIds);
          const beneficiary = this.contactBeneficiaries.find((row) => row.id === id);
          if (!beneficiary) return;
          applyBeneficiaryToForm(this.form, beneficiary);
          this.persistInvoiceDraft();
          this.activeTab = this.activeTab === 'sorties' ? 'sorties' : 'facturier';
          this.refreshAdminView();
          this.revealInvoiceContact('beneficiary');
          this.showToast('Bénéficiaire chargé dans la facture.', 'info');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-contact-bulk-links]').forEach((button) => {
      button.addEventListener('click', () => {
        const id = onlySelectedId(this.selectedSenderContactIds);
        if (!id) return;
        this.selectedContactSenderId = this.selectedContactSenderId === id ? null : id;
        this.refreshAdminView();
      });
    });

    this.root.querySelector<HTMLButtonElement>('[data-contact-bulk-link]')?.addEventListener('click', () => {
      const senderId = this.root.querySelector<HTMLSelectElement>('#contact-bulk-link-sender')?.value ?? '';
      const ids = [...this.selectedBeneficiaryContactIds];
      if (!senderId || ids.length === 0) {
        this.showToast('Choisissez un expéditeur pour rattacher la sélection.', 'error');
        return;
      }
      void (async () => {
        try {
          for (const beneficiaryId of ids) await linkSenderBeneficiary(senderId, beneficiaryId);
          await this.loadContactDirectory();
          this.showToast(`${ids.length} bénéficiaire(s) rattaché(s).`, 'success');
        } catch (error) {
          this.showToast(directorySetupMessage(error), 'error');
        }
      })();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-contact-bulk-delete]').forEach((button) => {
      button.addEventListener('click', () => {
        const list = button.dataset.contactBulkDelete;
        const ids =
          list === 'contact-senders'
            ? [...this.selectedSenderContactIds]
            : list === 'contact-beneficiaries'
              ? [...this.selectedBeneficiaryContactIds]
              : [];
        if (ids.length === 0) return;
        const label = list === 'contact-senders' ? 'expéditeur' : 'bénéficiaire';
        const prompt =
          ids.length === 1
            ? `Supprimer 1 ${label} ?`
            : `Supprimer ${ids.length} ${label}s ?`;
        if (!window.confirm(prompt)) return;
        void (async () => {
          try {
            for (const id of ids) {
              if (list === 'contact-senders') await deleteSender(id);
              else await deleteBeneficiary(id);
            }
            if (list === 'contact-senders') this.selectedSenderContactIds.clear();
            else this.selectedBeneficiaryContactIds.clear();
            this.saveContactListPrefs();
            await this.loadContactDirectory();
            this.showToast(`${ids.length} contact(s) supprimé(s).`, 'success');
          } catch (error) {
            this.showToast(directorySetupMessage(error), 'error');
          }
        })();
      });
    });

    const searchId = this.activeTab === 'beneficiaries' ? 'contacts-search-beneficiaries' : 'contacts-search-senders';
    const search = this.root.querySelector<HTMLInputElement>(`#${searchId}`);
    search?.addEventListener('input', () => {
      this.contactQuery = search.value;
      const cursor = search.selectionStart;
      this.refreshAdminView();
      const next = this.root.querySelector<HTMLInputElement>(`#${searchId}`);
      next?.focus();
      if (next && cursor != null) next.setSelectionRange(cursor, cursor);
    });

    const readFile = async (file: File | undefined, target: 'senders' | 'beneficiaries', senderId?: string | null) => {
      if (!file) return;
      try {
        const text = await file.text();
        const count = await importVCards({ text, target, senderId });
        this.contactsBackfilled = true;
        await this.loadContactDirectory();
        this.showToast(`${count} contact(s) importé(s).`, 'success');
      } catch (error) {
        this.showToast(directorySetupMessage(error), 'error');
      }
    };

    this.root.querySelector<HTMLInputElement>('#contacts-vcard-senders')?.addEventListener('change', (event) => {
      const input = event.currentTarget as HTMLInputElement;
      void readFile(input.files?.[0], 'senders');
    });
    this.root.querySelector<HTMLInputElement>('#contacts-vcard-beneficiaries')?.addEventListener('change', (event) => {
      const input = event.currentTarget as HTMLInputElement;
      void readFile(input.files?.[0], 'beneficiaries', this.selectedContactSenderId);
    });
    this.root.querySelectorAll<HTMLInputElement>('[data-sender-vcard]').forEach((input) => {
      input.addEventListener('change', () => {
        void readFile(input.files?.[0], 'beneficiaries', input.dataset.senderVcard);
      });
    });

    this.root.querySelector<HTMLFormElement>('#sender-manual-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const data = new FormData(form);
      const payload = {
        fullName: String(data.get('fullName') ?? ''),
        phone: String(data.get('phone') ?? ''),
        email: String(data.get('email') ?? ''),
      };
      void (async () => {
        try {
          await upsertSender({ ...payload, source: 'manual' });
          await this.loadContactDirectory();
          this.showToast('Expéditeur enregistré.', 'success');
        } catch (error) {
          this.showToast(directorySetupMessage(error), 'error');
        }
      })();
    });

    this.root.querySelector<HTMLFormElement>('#sender-edit-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const data = new FormData(form);
      const id = this.editingSenderId;
      if (!id) return;
      const payload = {
        fullName: String(data.get('fullName') ?? ''),
        phone: String(data.get('phone') ?? ''),
        email: String(data.get('email') ?? ''),
      };
      void (async () => {
        try {
          await updateSender(id, payload);
          this.editingSenderId = null;
          await this.loadContactDirectory();
          this.showToast('Expéditeur enregistré.', 'success');
        } catch (error) {
          this.showToast(directorySetupMessage(error), 'error');
        }
      })();
    });

    this.root.querySelector('#sender-edit-cancel')?.addEventListener('click', () => {
      this.closeContactEdit();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-sender-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.editingBeneficiaryId = null;
        this.editingSenderId = btn.dataset.senderEdit ?? null;
        this.refreshAdminView();
        this.root.querySelector<HTMLInputElement>('#sender-edit-form input[name="fullName"]')?.focus();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-sender-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.senderOpen ?? null;
        this.selectedContactSenderId = this.selectedContactSenderId === id ? null : id;
        this.refreshAdminView();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-sender-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.senderDelete;
        const sender = this.contactSenders.find((row) => row.id === id);
        if (!id || !sender || !window.confirm(`Supprimer l’expéditeur ${sender.full_name || sender.phone} ?`)) return;
        void deleteSender(id)
          .then(() => this.loadContactDirectory())
          .then(() => this.showToast('Expéditeur supprimé.', 'success'))
          .catch((error) => this.showToast(directorySetupMessage(error), 'error'));
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-sender-invoice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sender = this.contactSenders.find((row) => row.id === btn.dataset.senderInvoice);
        if (!sender) return;
        applySenderToForm(this.form, sender);
        this.persistInvoiceDraft();
        this.activeTab = this.activeTab === 'sorties' ? 'sorties' : 'facturier';
        this.refreshAdminView();
        this.revealInvoiceContact('sender');
        this.showToast('Expéditeur chargé dans la facture.', 'info');
      });
    });

    this.root.querySelector<HTMLFormElement>('#beneficiary-manual-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const data = new FormData(form);
      const channel = String(data.get('channel') ?? 'mobile_money') as ContactBeneficiary['channel'];
      const paypalValue = String(data.get('paypalValue') ?? '');
      const payload = {
        fullName: String(data.get('fullName') ?? ''),
        channel,
        country: String(data.get('country') ?? ''),
        operatorName: String(data.get('operatorName') ?? ''),
        phone: String(data.get('phone') ?? ''),
        iban: String(data.get('iban') ?? ''),
        bic: String(data.get('bic') ?? ''),
        bankName: String(data.get('bankName') ?? ''),
        paypalValue,
        paypalType: channel === 'paypal' ? 'email' : undefined,
        email: channel === 'paypal' || channel === 'contact' ? paypalValue : '',
      };
      const senderId = String(data.get('senderId') ?? '');
      void (async () => {
        try {
          const saved = await upsertBeneficiary({ ...payload, source: 'manual' });
          if (senderId) await linkSenderBeneficiary(senderId, saved.id);
          await this.loadContactDirectory();
          this.showToast('Bénéficiaire enregistré.', 'success');
        } catch (error) {
          this.showToast(directorySetupMessage(error), 'error');
        }
      })();
    });
    this.root.querySelector<HTMLFormElement>('#beneficiary-edit-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const data = new FormData(form);
      const id = this.editingBeneficiaryId;
      if (!id) return;
      const channel = String(data.get('channel') ?? 'mobile_money') as ContactBeneficiary['channel'];
      const editing = this.contactBeneficiaries.find((row) => row.id === id);
      const paypalValue = String(data.get('paypalValue') ?? '');
      const payload = {
        fullName: String(data.get('fullName') ?? ''),
        channel,
        country: String(data.get('country') ?? ''),
        operatorName: String(data.get('operatorName') ?? ''),
        phone: String(data.get('phone') ?? ''),
        iban: String(data.get('iban') ?? ''),
        bic: String(data.get('bic') ?? ''),
        bankName: String(data.get('bankName') ?? ''),
        paypalValue,
        paypalType: channel === 'paypal' ? editing?.paypal_type || 'email' : editing?.paypal_type,
        email: channel === 'paypal' || channel === 'contact' ? paypalValue : editing?.email ?? '',
      };
      const senderId = String(data.get('senderId') ?? '');
      void (async () => {
        try {
          const saved = await updateBeneficiary(id, payload);
          if (senderId) await linkSenderBeneficiary(senderId, saved.id);
          this.editingBeneficiaryId = null;
          await this.loadContactDirectory();
          this.showToast('Bénéficiaire enregistré.', 'success');
        } catch (error) {
          this.showToast(directorySetupMessage(error), 'error');
        }
      })();
    });
    this.root.querySelector('#beneficiary-edit-cancel')?.addEventListener('click', () => {
      this.closeContactEdit();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-beneficiary-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.editingSenderId = null;
        this.editingBeneficiaryId = btn.dataset.beneficiaryEdit ?? null;
        this.refreshAdminView();
        this.root.querySelector<HTMLInputElement>('#beneficiary-edit-form input[name="fullName"]')?.focus();
      });
    });
    this.root.querySelector('#contact-edit-close')?.addEventListener('click', () => {
      this.closeContactEdit();
    });
    this.root.querySelector('#contact-edit-popup')?.addEventListener('click', (event) => {
      if (event.target !== event.currentTarget) return;
      this.closeContactEdit();
    });
    this.root.querySelector('#contact-edit-popup')?.addEventListener('keydown', (event) => {
      if ((event as KeyboardEvent).key !== 'Escape') return;
      event.preventDefault();
      this.closeContactEdit();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-beneficiary-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.beneficiaryDelete;
        const beneficiary = this.contactBeneficiaries.find((row) => row.id === id);
        if (!id || !beneficiary || !window.confirm(`Supprimer le bénéficiaire ${beneficiary.full_name} ?`)) return;
        void deleteBeneficiary(id)
          .then(() => this.loadContactDirectory())
          .then(() => this.showToast('Bénéficiaire supprimé.', 'success'))
          .catch((error) => this.showToast(directorySetupMessage(error), 'error'));
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-beneficiary-invoice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const beneficiary = this.contactBeneficiaries.find((row) => row.id === btn.dataset.beneficiaryInvoice);
        if (!beneficiary) return;
        applyBeneficiaryToForm(this.form, beneficiary);
        this.persistInvoiceDraft();
        this.activeTab = this.activeTab === 'sorties' ? 'sorties' : 'facturier';
        this.refreshAdminView();
        this.revealInvoiceContact('beneficiary');
        this.showToast('Bénéficiaire chargé dans la facture.', 'info');
      });
    });

    this.root.querySelector<HTMLSelectElement>('#field-sender-pick')?.addEventListener('change', (event) => {
      const id = (event.currentTarget as HTMLSelectElement).value;
      const sender = this.contactSenders.find((row) => row.id === id);
      if (!sender) return;
      applySenderToForm(this.form, sender);
      this.persistInvoiceDraft();
      this.refreshAdminView();
      this.revealInvoiceContact('sender');
    });
    this.root.querySelector<HTMLSelectElement>('#field-beneficiary-pick')?.addEventListener('change', (event) => {
      const id = (event.currentTarget as HTMLSelectElement).value;
      const beneficiary = this.contactBeneficiaries.find((row) => row.id === id);
      if (!beneficiary) return;
      applyBeneficiaryToForm(this.form, beneficiary);
      this.persistInvoiceDraft();
      this.refreshAdminView();
      this.revealInvoiceContact('beneficiary');
    });
  }

  private bindNoticeBubbles(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-notice-open]').forEach((button) => {
      button.addEventListener('click', () => {
        const key = button.dataset.noticeOpen;
        if (key) this.openFreshNotice(key);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-cash-count-link]').forEach((button) => {
      button.addEventListener('click', () => this.openCashCountSection());
    });
  }

  private openCashCountSection(): void {
    this.activeTab = 'caisse';
    this.renderShell();
    this.bindEvents();
    this.updateLiveRegions();
  }

  private openFreshNotice(key: string): void {
    const id = key.slice(key.indexOf(':') + 1);
    this.freshNotices = this.freshNotices.filter((notice) => notice.key !== key);
    if (key.startsWith('order:')) {
      const order = this.clientOrders.find((row) => row.id === id);
      this.ordersFilter = { query: order?.order_number ?? '', status: 'ALL' };
      this.activeTab = 'orders';
    } else if (key.startsWith('baume:')) {
      const order = this.baumeOrders.find((row) => row.id === id);
      this.ordersFilter = { query: order?.order_number ?? '', status: 'ALL' };
      this.activeTab = 'orders';
    } else if (key.startsWith('message:')) {
      const message = this.clientMessages.find((row) => row.id === id);
      this.selectedThreadKey = message ? message.client_id || `phone:${message.sender_phone}` : null;
      this.activeTab = 'messages';
    } else if (key.startsWith('client:')) {
      const profile = this.clientProfiles.find((row) => row.id === id);
      this.clientsFilter = { ...this.clientsFilter, search: profile?.full_name || profile?.phone || '' };
      this.activeTab = 'clients';
    } else if (key.startsWith('receipt:')) {
      const receipt = this.history.find((row) => row.id === id);
      this.historyFilters = { ...this.historyFilters, query: receipt?.receipt_number ?? '' };
      this.activeTab = 'history';
    } else {
      this.activeTab = 'fidelite';
    }
    this.renderShell();
    this.bindEvents();
    this.updateLiveRegions();
    if (key.startsWith('order:')) {
      this.root.querySelector(`[data-order-id="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (key.startsWith('baume:')) {
      this.root.querySelector(`[data-baume-order-id="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (this.activeTab === 'fidelite') void this.refreshLoyaltyAdmin();
  }

  private bindDashboardDayEvents(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-day-queue]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.dayQueue;
        const id = btn.dataset.dayId;
        if (!kind || !id) return;
        if (kind === 'order' || (kind === 'proof' && !id.startsWith('baume:'))) {
          this.openFreshNotice(`order:${id}`);
          return;
        }
        if (kind === 'baume' || id.startsWith('baume:')) {
          const baumeId = id.startsWith('baume:') ? id.slice(6) : id;
          this.openFreshNotice(`baume:${baumeId}`);
          return;
        }
        if (kind === 'proof' && id.startsWith('baume:')) {
          this.openFreshNotice(`baume:${id.slice(6)}`);
          return;
        }
        if (kind === 'message') {
          this.openFreshNotice(`message:${id}`);
          return;
        }
        if (kind === 'receipt') {
          this.openFreshNotice(`receipt:${id}`);
        }
      });
    });

    this.root.querySelector<HTMLFormElement>('#daily-rates-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const sendRate = Number.parseFloat(String(new FormData(form).get('sendRate') ?? ''));
      const withdrawalRate = Number.parseFloat(String(new FormData(form).get('withdrawalRate') ?? ''));
      void saveDailyRates({ sendRateFcfa: sendRate, withdrawalRateFcfa: withdrawalRate })
        .then((result) => {
          this.showToast(result.message, result.persistedRemote ? 'success' : 'info');
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
        })
        .catch((err: unknown) => {
          this.showToast(err instanceof Error ? err.message : 'Enregistrement des taux impossible', 'error');
        });
    });

    this.bindCashModule();
  }

  private bindCashModule(): void {
    const overlay = this.root.querySelector<HTMLElement>('#cash-adjust-overlay');
    if (!overlay || overlay.dataset.cashBound === '1') return;
    overlay.dataset.cashBound = '1';
    const close = () => overlay?.classList.add('hidden');
    this.root.querySelectorAll<HTMLButtonElement>('[data-cash-adjust]').forEach((button) => {
      button.addEventListener('click', () => {
        const cashBox = normalizeCashBoxId(button.dataset.cashAdjust);
        const direction = button.dataset.cashDirection === 'out' ? 'out' : 'in';
        if (!cashBox || !overlay) return;
        const boxInput = overlay.querySelector<HTMLInputElement>('#cash-adjust-box');
        const dirInput = overlay.querySelector<HTMLInputElement>('#cash-adjust-direction');
        const title = overlay.querySelector<HTMLElement>('#cash-adjust-title');
        const help = overlay.querySelector<HTMLElement>('#cash-adjust-help');
        const amount = overlay.querySelector<HTMLInputElement>('#cash-adjust-amount');
        const amountLabel = overlay.querySelector<HTMLElement>('#cash-adjust-amount-label');
        const note = overlay.querySelector<HTMLTextAreaElement>('#cash-adjust-note');
        const error = overlay.querySelector<HTMLElement>('#cash-adjust-error');
        const fcfa = cashBoxCurrency(cashBox) === 'FCFA';
        if (boxInput) boxInput.value = cashBox;
        if (dirInput) dirInput.value = direction;
        if (title) title.textContent = direction === 'in' ? 'Ajouter au solde' : 'Diminuer le solde';
        if (help) {
          help.textContent =
            direction === 'in'
              ? `Le montant sera ajouté au solde de cette caisse, en ${fcfa ? 'FCFA' : 'euros'}.`
              : `Le montant sera retiré du solde de cette caisse, en ${fcfa ? 'FCFA' : 'euros'}.`;
        }
        if (amountLabel) amountLabel.textContent = `Montant (${fcfa ? 'FCFA' : '€'})`;
        if (amount) {
          amount.value = '';
          amount.step = fcfa ? '1' : '0.01';
          amount.min = fcfa ? '1' : '0.01';
        }
        if (note) note.value = '';
        error?.classList.add('hidden');
        overlay.classList.remove('hidden');
        amount?.focus();
      });
    });
    overlay?.querySelector('#cash-adjust-cancel')?.addEventListener('click', close);
    overlay?.addEventListener('click', (event) => {
      if (event.target === overlay) close();
    });
    overlay?.querySelector<HTMLFormElement>('#cash-adjust-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      if (this.cashAdjustSaving) return;
      const cashBox = normalizeCashBoxId(overlay.querySelector<HTMLInputElement>('#cash-adjust-box')?.value);
      const direction = overlay.querySelector<HTMLInputElement>('#cash-adjust-direction')?.value === 'out' ? 'out' : 'in';
      const rawAmount = Number.parseFloat(
        String(overlay.querySelector<HTMLInputElement>('#cash-adjust-amount')?.value ?? '').replace(',', '.')
      );
      const amountEur = cashBox ? roundCashAmount(cashBox, rawAmount) : rawAmount;
      const note = overlay.querySelector<HTMLTextAreaElement>('#cash-adjust-note')?.value ?? '';
      const error = overlay.querySelector<HTMLElement>('#cash-adjust-error');
      if (!cashBox || !Number.isFinite(amountEur) || amountEur <= 0) {
        if (error) {
          error.textContent = 'Indiquez un montant supérieur à 0.';
          error.classList.remove('hidden');
        }
        return;
      }
      this.cashAdjustSaving = true;
      void adjustCashBalance({ cashBox, direction, amountEur, note }, this.settings)
        .then((result) => {
          this.cashCountReminder = null;
          clearCashReminder();
          this.showToast(result.message, result.persistedRemote ? 'success' : 'info');
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
        })
        .catch((err: unknown) => {
          this.showToast(err instanceof Error ? err.message : 'Mise à jour du solde impossible', 'error');
        })
        .finally(() => {
          this.cashAdjustSaving = false;
        });
    });

    const refreshCashView = () => {
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
    };
    const cashSlot = this.root.querySelector<HTMLElement>('#caisse-tab-slot') ?? this.root;
    bindAdminBulkSelection(cashSlot, { 'cash-movements': this.selectedCashMovementIds }, refreshCashView);

    const movementOverlay = this.root.querySelector<HTMLElement>('#cash-movement-overlay');
    const closeMovement = () => movementOverlay?.classList.add('hidden');
    const syncMovementAmountField = () => {
      const cashBox = normalizeCashBoxId(movementOverlay?.querySelector<HTMLSelectElement>('#cash-movement-box')?.value);
      const amount = movementOverlay?.querySelector<HTMLInputElement>('#cash-movement-amount');
      const amountLabel = movementOverlay?.querySelector<HTMLElement>('#cash-movement-amount-label');
      const fcfa = Boolean(cashBox && cashBoxCurrency(cashBox) === 'FCFA');
      if (amountLabel) amountLabel.textContent = `Montant (${fcfa ? 'FCFA' : '€'})`;
      if (amount) {
        amount.step = fcfa ? '1' : '0.01';
        amount.min = fcfa ? '1' : '0.01';
      }
    };
    const openMovementEditor = (id: string, focusAmount: boolean, focusNote = false) => {
      const movement = getCashDaySnapshot().movements.find((row) => row.id === id);
      if (!movement || !movementOverlay) return;
      const title = movementOverlay.querySelector<HTMLElement>('#cash-movement-title');
      const help = movementOverlay.querySelector<HTMLElement>('#cash-movement-help');
      const idInput = movementOverlay.querySelector<HTMLInputElement>('#cash-movement-id');
      const box = movementOverlay.querySelector<HTMLSelectElement>('#cash-movement-box');
      const direction = movementOverlay.querySelector<HTMLSelectElement>('#cash-movement-direction');
      const amount = movementOverlay.querySelector<HTMLInputElement>('#cash-movement-amount');
      const note = movementOverlay.querySelector<HTMLTextAreaElement>('#cash-movement-note');
      const error = movementOverlay.querySelector<HTMLElement>('#cash-movement-error');
      if (title) title.textContent = focusNote ? 'Note du mouvement' : focusAmount ? 'Ajuster le montant' : 'Modifier le mouvement';
      if (help) {
        help.textContent = focusNote
          ? 'Écrivez ou corrigez la note de ce mouvement.'
          : focusAmount
            ? 'Corrigez le montant si la saisie est erronée. Le solde se recalcule tout de suite.'
            : 'Corrigez le montant, la caisse ou le motif. Le solde se recalcule tout de suite.';
      }
      if (idInput) idInput.value = movement.id;
      if (box) box.value = movement.cashBox;
      if (direction) direction.value = movement.direction;
      if (amount) amount.value = String(movement.amountEur);
      if (note) note.value = movement.note;
      error?.classList.add('hidden');
      syncMovementAmountField();
      movementOverlay.classList.remove('hidden');
      if (focusNote) note?.focus();
      else amount?.focus();
    };
    this.root.querySelectorAll<HTMLButtonElement>('[data-cash-movement-edit]').forEach((button) => {
      button.addEventListener('click', () => openMovementEditor(button.dataset.cashMovementEdit ?? '', false));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-cash-movement-adjust]').forEach((button) => {
      button.addEventListener('click', () => openMovementEditor(button.dataset.cashMovementAdjust ?? '', true));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-cash-movement-note]').forEach((button) => {
      button.addEventListener('click', () => openMovementEditor(button.dataset.cashMovementNote ?? '', false, true));
    });
    movementOverlay?.querySelector('#cash-movement-box')?.addEventListener('change', syncMovementAmountField);
    movementOverlay?.querySelector('#cash-movement-cancel')?.addEventListener('click', closeMovement);
    movementOverlay?.addEventListener('click', (event) => {
      if (event.target === movementOverlay) closeMovement();
    });
    movementOverlay?.querySelector<HTMLFormElement>('#cash-movement-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const id = movementOverlay.querySelector<HTMLInputElement>('#cash-movement-id')?.value ?? '';
      const cashBox = normalizeCashBoxId(movementOverlay.querySelector<HTMLSelectElement>('#cash-movement-box')?.value);
      const direction = movementOverlay.querySelector<HTMLSelectElement>('#cash-movement-direction')?.value === 'out' ? 'out' : 'in';
      const rawAmount = Number.parseFloat(
        String(movementOverlay.querySelector<HTMLInputElement>('#cash-movement-amount')?.value ?? '').replace(',', '.')
      );
      const amountEur = cashBox ? roundCashAmount(cashBox, rawAmount) : rawAmount;
      const note = movementOverlay.querySelector<HTMLTextAreaElement>('#cash-movement-note')?.value ?? '';
      const error = movementOverlay.querySelector<HTMLElement>('#cash-movement-error');
      if (!id || !cashBox || !Number.isFinite(amountEur) || amountEur <= 0) {
        if (error) {
          error.textContent = 'Indiquez un montant supérieur à 0.';
          error.classList.remove('hidden');
        }
        return;
      }
      void updateCashMovement(id, { cashBox, direction, amountEur, note }, this.settings)
        .then((result) => {
          this.showToast(result.message, result.persistedRemote ? 'success' : 'info');
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
        })
        .catch((err: unknown) => {
          this.showToast(err instanceof Error ? err.message : 'Modification du mouvement impossible', 'error');
        });
    });

    const applyReview = (ids: string[], status: 'exact' | 'review') => {
      void setCashMovementReview(ids, status, this.settings)
        .then((result) => {
          this.showToast(result.message, result.persistedRemote ? 'success' : 'info');
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
        })
        .catch((err: unknown) => {
          this.showToast(err instanceof Error ? err.message : 'Marquage du mouvement impossible', 'error');
        });
    };
    this.root.querySelectorAll<HTMLButtonElement>('[data-cash-movement-review]').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.dataset.cashMovementReview ?? '';
        const status = button.dataset.cashReview === 'review' ? 'review' : 'exact';
        if (id) applyReview([id], status);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-cash-bulk-review]').forEach((button) => {
      button.addEventListener('click', () => {
        const status = button.dataset.cashBulkReview === 'review' ? 'review' : 'exact';
        applyReview([...this.selectedCashMovementIds], status);
      });
    });

    const deleteMovements = (ids: string[]) => {
      if (ids.length === 0) return;
      const label = ids.length > 1 ? `${ids.length} mouvements` : 'ce mouvement';
      if (!window.confirm(`Supprimer ${label} ? Le solde de caisse sera rétabli.`)) return;
      void Promise.all(ids.map((id) => deleteCashMovement(id, this.settings)))
        .then((results) => {
          this.selectedCashMovementIds.clear();
          const last = results[results.length - 1];
          this.showToast(
            ids.length > 1 ? `${ids.length} mouvements supprimés.` : last?.message ?? 'Mouvement supprimé.',
            results.every((row) => row.persistedRemote) ? 'success' : 'info'
          );
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
        })
        .catch((err: unknown) => {
          this.showToast(err instanceof Error ? err.message : 'Suppression du mouvement impossible', 'error');
        });
    };
    this.root.querySelectorAll<HTMLButtonElement>('[data-cash-movement-delete]').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.dataset.cashMovementDelete ?? '';
        if (id) deleteMovements([id]);
      });
    });
    this.root.querySelector<HTMLButtonElement>('[data-bulk-delete="cash-movements"]')?.addEventListener('click', () => {
      deleteMovements([...this.selectedCashMovementIds]);
    });
  }

  private bindEvents(): void {
    this.bindContactEvents();
    this.bindNoticeBubbles();
    this.bindStatsBarPin();
    this.syncStatsBarPin();
    this.bindDashboardDayEvents();
    this.root.querySelector('#invoice-progress-dock')?.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement | null)?.closest('[data-toggle-invoice-dock]');
      if (!target) return;
      this.invoiceDockOpen = !this.invoiceDockOpen;
      const dock = this.root.querySelector('#invoice-progress-dock');
      if (dock) dock.innerHTML = this.renderInvoiceProgressDock();
    });
    this.root.querySelector('#btn-collapse-sidebar')?.addEventListener('click', () => {
      this.sidebarCollapsed = !this.sidebarCollapsed;
      try {
        localStorage.setItem('chreol_admin_sidebar_collapsed', this.sidebarCollapsed ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
    });
    this.root.querySelectorAll<HTMLDetailsElement>('details.fact-acc').forEach((details) => {
      details.addEventListener('toggle', () => {
        const id = details.dataset.factAcc;
        if (!id) return;
        if (details.open) this.factAccOpen.add(id);
        else this.factAccOpen.delete(id);
      });
    });

    this.root.querySelector('#btn-layout-lock')?.addEventListener('click', () => {
      this.adminLayout = { ...this.adminLayout, locked: !this.adminLayout.locked };
      this.persistAdminLayout();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
    });
    this.root.querySelector('#btn-layout-reset')?.addEventListener('click', () => {
      this.adminLayout = { ...defaultAdminLayout(), locked: false, statsPinned: this.adminLayout.statsPinned };
      this.persistAdminLayout();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (tabClickWasDrag(btn)) return;
        const tab = btn.dataset.adminTab as AdminTab | undefined;
        if (!tab || tab === this.activeTab) return;
        const currentTopBtn = this.root.querySelector<HTMLButtonElement>(
          `#admin-top-tabs [data-admin-tab="${this.activeTab}"]`
        );
        this.prevTopTabRect = currentTopBtn
          ? { left: currentTopBtn.offsetLeft, width: currentTopBtn.offsetWidth }
          : null;
        this.animateTabTransition = true;
        if (this.activeTab === 'fidelite' && tab !== 'fidelite') this.stopLoyaltyCamera();
        if (this.activeTab === 'sorties' && tab !== 'sorties') {
          saveSortiesDraft(this.form);
          this.form = loadDraft();
          this.editingExisting = false;
          this.issuedAt = new Date();
        }
        if (tab === 'sorties' && this.activeTab !== 'sorties') {
          saveDraft(this.form);
          this.form = loadSortiesDraft();
          this.editingExisting = false;
          this.issuedAt = new Date();
        }
        this.activeTab = tab;
        if (tab !== 'senders') this.editingSenderId = null;
        if (tab !== 'beneficiaries') this.editingBeneficiaryId = null;
        if (tab === 'sorties' || tab === 'facturier') this.syncReceiptNumberFromHistory();
        this.renderShell();
        this.bindEvents();
        this.updateLiveRegions();
        void this.loadForTab(tab);
      });
    });

    this.applyTabMotion();

    this.root.querySelectorAll<HTMLButtonElement>('.channel-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ch = btn.dataset.channel as ReceiptChannel | undefined;
        if (!ch || ch === this.form.channel) return;
        if (this.isSortiesMode()) {
          this.form.channel = ch;
          this.showErrors = false;
          this.persistInvoiceDraft();
        } else {
          saveChannelDraft(this.form.channel, this.form);
          this.form = loadChannelDraft(ch);
          this.form.channel = ch;
          this.showErrors = false;
          saveDraft(this.form);
        }
        this.renderShell();
        this.bindEvents();
        this.updateLiveRegions();
      });
    });

    this.root.querySelector('#btn-reset-channel')?.addEventListener('click', () => {
      if (!window.confirm('Réinitialiser les champs de ce canal uniquement ?')) return;
      const currentOp = this.form.operatorName;
      const currentService = this.form.executingService;
      this.form = clearChannelDraft(this.form.channel);
      this.form.operatorName = currentOp;
      this.form.executingService = currentService;
      this.showErrors = false;
      this.hasUnsavedEdits = false;
      this.isCurrentReceiptSaved = false;
      this.persistInvoiceDraft();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast('Canal réinitialisé', 'info');
    });

    const bindInput = (
      selector: string,
      handler: (el: HTMLInputElement | HTMLSelectElement) => void
    ) => {
      const el = this.root.querySelector<HTMLInputElement | HTMLSelectElement>(selector);
      if (!el) return;
      const evt =
        el.tagName === 'SELECT' || (el as HTMLInputElement).type === 'checkbox'
          ? 'change'
          : 'input';
      el.addEventListener(evt, () => {
        handler(el);
        this.hasUnsavedEdits = true;
        this.isCurrentReceiptSaved = false;
        this.persistInvoiceDraft();
        this.updateLiveRegions();
      });
    };

    bindInput('#field-status', (el) => {
      if (!el.value) {
        this.form.statusChosen = false;
        return;
      }
      this.form.status = el.value as ReceiptStatus;
      this.form.statusChosen = true;
    });
    bindInput('#field-executing-service', (el) => {
      this.form.executingService = el.value;
    });
    bindInput('#field-issuing-bank', (el) => {
      this.form.issuingBank = el.value;
    });
    bindInput('#field-cash-box', (el) => {
      const previousBox = normalizeCashBoxId(this.form.cashBox);
      this.form.cashBox = normalizeCashBoxId(el.value) ?? undefined;
      const box = normalizeCashBoxId(this.form.cashBox);
      const fcfa = Boolean(box && cashBoxCurrency(box) === 'FCFA');
      const received = this.root.querySelector<HTMLInputElement>('#field-cash-received');
      const label = this.root.querySelector<HTMLLabelElement>('label[for="field-cash-received"]');
      const rate = this.form.exchangeRate || undefined;
      if (box && this.form.cashReceivedEur && this.form.cashReceivedEur > 0) {
        const eur = previousBox
          ? cashAmountToEur(previousBox, this.form.cashReceivedEur, rate)
          : this.form.cashReceivedEur;
        this.form.cashReceivedEur = eurToCashAmount(box, eur, rate);
      }
      if (received) {
        received.step = fcfa ? '1' : '0.01';
        received.min = fcfa ? '1' : '0.01';
        received.value =
          this.form.cashReceivedEur && this.form.cashReceivedEur > 0
            ? fcfa
              ? String(Math.round(this.form.cashReceivedEur))
              : this.form.cashReceivedEur.toFixed(2)
            : '';
      }
      if (label) {
        label.textContent = `${this.isSortiesMode() ? 'Montant à déduire' : 'Montant reçu'} (${fcfa ? 'FCFA' : '€'}) *`;
      }
    });
    bindInput('#field-cash-received', (el) => {
      const value = Number.parseFloat(el.value.replace(',', '.'));
      const box = normalizeCashBoxId(this.form.cashBox);
      this.form.cashReceivedEur =
        Number.isFinite(value) && value > 0 ? (box ? roundCashAmount(box, value) : Number(value.toFixed(2))) : undefined;
    });
    bindInput('#field-transaction-number', (el) => {
      this.form.transactionNumber = el.value;
    });
    bindInput('#field-operator', (el) => {
      this.form.operatorName = el.value;
    });
    bindInput('#field-sender-name', (el) => {
      this.applyNameCase(el as HTMLInputElement);
      this.form.senderName = el.value;
    });
    bindInput('#field-sender-phone', (el) => {
      this.form.senderPhone = el.value;
    });
    bindInput('#field-input-currency', (el) => {
      const cur = el.value === 'FCFA' ? 'FCFA' : 'EUR';
      this.form.inputCurrency = cur;
      const rate = this.form.exchangeRate || currentExchangeRateFcfa();
      const amountEl = this.root.querySelector<HTMLInputElement>('#field-amount');
      const labelEl = this.root.querySelector<HTMLLabelElement>('label[for="field-amount"]');
      if (labelEl) {
        labelEl.textContent = `${this.isSortiesMode() ? 'Montant de la sortie' : 'Montant total reçu'} (${cur === 'FCFA' ? 'FCFA' : '€'}) *`;
      }
      if (cur === 'FCFA') {
        const fcfa = Math.round(this.form.amountEur * rate);
        this.form.amountInputValue = fcfa;
        if (amountEl) {
          amountEl.step = '100';
          amountEl.value = String(fcfa);
        }
      } else {
        this.form.amountInputValue = this.form.amountEur;
        if (amountEl) {
          amountEl.step = '0.01';
          amountEl.value = String(this.form.amountEur);
        }
      }
    });
    bindInput('#field-amount', (el) => {
      const raw = Number.parseFloat(el.value) || 0;
      this.form.amountInputValue = raw;
      if (this.form.inputCurrency === 'FCFA') {
        const rate = this.form.exchangeRate || currentExchangeRateFcfa();
        this.form.amountEur = Number((raw / rate).toFixed(2));
      } else {
        this.form.amountEur = raw;
      }
    });
    bindInput('#field-fees-included', (el) => {
      this.form.feesIncludedMode = (el as HTMLInputElement).checked;
    });
    bindInput('#field-comm-manual', (el) => {
      this.form.commissionManual = (el as HTMLInputElement).checked;
    });
    bindInput('#field-comm-value', (el) => {
      this.form.manualCommissionEur = Number.parseFloat(el.value) || 0;
    });
    bindInput('#field-comm-reason', (el) => {
      this.form.commissionReason = el.value;
    });

    bindInput('#field-mm-country', (el) => {
      this.form.mmCountry = el.value;
      this.root
        .querySelector('#mm-custom-country-box')
        ?.classList.toggle('hidden', el.value !== 'Autre');
      setPhoneDial(this.root.querySelector('#field-mm-phone'), el.value);
      this.syncMobileMoneyFromPhone(this.form.mmRecipientPhone);
    });
    bindInput('#field-mm-custom-country', (el) => {
      this.form.mmCustomCountry = el.value;
      this.syncMobileMoneyFromPhone(this.form.mmRecipientPhone);
    });
    bindInput('#field-mm-operator', (el) => {
      this.form.mmOperator = el.value as MobileMoneyOperator;
    });
    bindInput('#field-mm-name', (el) => {
      this.applyNameCase(el as HTMLInputElement);
      this.form.mmRecipientName = el.value;
    });
    bindInput('#field-mm-phone', (el) => {
      this.form.mmRecipientPhone = el.value;
      this.syncMobileMoneyFromPhone(el.value);
    });
    bindInput('#field-exchange-rate', (el) => {
      this.form.exchangeRate = Number.parseFloat(el.value) || currentExchangeRateFcfa();
    });

    bindInput('#field-vir-name', (el) => {
      this.applyNameCase(el as HTMLInputElement);
      this.form.virRecipientName = el.value;
    });
    bindInput('#field-vir-iban', (el) => {
      this.form.virIban = el.value;
    });
    bindInput('#field-vir-bic', (el) => {
      this.form.virBic = el.value;
    });
    bindInput('#field-vir-bank', (el) => {
      this.form.virBankName = el.value;
    });

    bindInput('#field-pp-name', (el) => {
      this.applyNameCase(el as HTMLInputElement);
      this.form.ppRecipientName = el.value;
    });
    bindInput('#field-pp-type', (el) => {
      this.form.ppIdentifierType = el.value as PayPalIdentifierType;
    });
    bindInput('#field-pp-value', (el) => {
      this.form.ppIdentifierValue = el.value;
    });
    bindInput('#field-operator-note', (el) => {
      this.form.operatorNote = el.value;
    });
    bindInput('#field-receipt-header-title', (el) => {
      this.form.receiptHeaderTitle = el.value;
    });
    bindInput('#field-actual-cost', (el) => {
      const v = parseFloat(el.value);
      this.form.actualCostEur = Number.isFinite(v) && v >= 0 ? v : undefined;
    });

    bindInput('#field-custom-footer', (el) => {
      this.form.customFooterText = el.value;
      saveActionFooterText(`envoi_${this.form.channel}`, el.value);
    });
    const applySignaturesToggle = (checked: boolean) => {
      this.form.showSignaturesAndStamp = checked;
      const sectionCb = this.root.querySelector<HTMLInputElement>('#field-show-signatures');
      const previewCb = this.root.querySelector<HTMLInputElement>('#field-show-signatures-preview');
      if (sectionCb) sectionCb.checked = checked;
      if (previewCb) previewCb.checked = checked;
    };
    bindInput('#field-show-signatures', (el) => {
      applySignaturesToggle((el as HTMLInputElement).checked);
    });
    bindInput('#field-show-signatures-preview', (el) => {
      applySignaturesToggle((el as HTMLInputElement).checked);
    });
    bindInput('#field-adj-type', (el) => {
      this.form.adjustmentType = el.value as ReceiptFormData['adjustmentType'];
    });
    bindInput('#field-adj-amount', (el) => {
      const v = parseFloat(el.value);
      this.form.adjustmentAmountEur = Number.isFinite(v) && v >= 0 ? v : undefined;
    });
    bindInput('#field-adj-reason', (el) => {
      this.form.adjustmentReason = el.value;
    });

    this.root.querySelector('#btn-new-receipt')?.addEventListener('click', () => {
      if (this.hasUnsavedEdits && !this.isCurrentReceiptSaved) {
        const ok = window.confirm(
          `⚠️ Attention : la facture ${this.receiptNumber} n'a pas encore été sauvegardée en base de données !\n\nVoulez-vous vraiment passer à un nouveau reçu sans sauvegarder celui-ci ?`
        );
        if (!ok) return;
      }
      const currentOp = this.form.operatorName;
      const currentService = this.form.executingService;
      this.issuedAt = new Date();
      this.editingExisting = false;
      this.syncReceiptNumberFromHistory();
      const stayOnSorties = this.isSortiesMode();
      this.form = stayOnSorties ? clearSortiesDraft() : clearDraft();
      this.form.operatorName = currentOp;
      this.form.executingService = currentService;
      this.showErrors = false;
      this.hasUnsavedEdits = false;
      this.isCurrentReceiptSaved = false;
      this.activeTab = stayOnSorties ? 'sorties' : 'facturier';
      this.persistInvoiceDraft();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast(`Nouveau reçu prêt : ${this.receiptNumber}`, 'info');
    });

    this.root.querySelector('#btn-reset-counter')?.addEventListener('click', () => {
      if (!window.confirm('Remettre le compteur journalier des reçus à 0001 ?')) return;
      this.issuedAt = new Date();
      resetDailyCounter(this.issuedAt);
      this.syncReceiptNumberFromHistory();
      this.updateLiveRegions();
      this.showToast(`Compteur recalé sur les factures déjà émises : ${this.receiptNumber}`, 'info');
    });

    const logoutHandler = async () => {
      await logoutAdminSession();
      window.location.reload();
    };
    this.root.querySelector('#btn-admin-logout')?.addEventListener('click', () => void logoutHandler());
    this.root.querySelectorAll('[data-admin-logout]').forEach((btn) => {
      btn.addEventListener('click', () => void logoutHandler());
    });

    this.root
      .querySelector('#btn-save-dispatch')
      ?.addEventListener('click', () => void this.handleSaveAndDispatch(true));
    this.root
      .querySelector('#btn-save-only')
      ?.addEventListener('click', () => void this.handleSaveAndDispatch(false));

    this.root.querySelector('#btn-save-receipt-json')?.addEventListener('click', () => {
      const recipientSeg = sanitizeFilenameSegment(getRecipientDisplayName(this.form));
      const payload = {
        kind: 'chreol_receipt_v1',
        receiptNumber: this.receiptNumber,
        issuedAtIso: this.issuedAt.toISOString(),
        form: this.form,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.receiptNumber}_${recipientSeg}.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      this.showToast(`Facture sauvegardée en JSON : ${this.receiptNumber}_${recipientSeg}.json`);
    });

    this.root.querySelector<HTMLInputElement>('#input-load-receipt-json')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as {
          receiptNumber?: string;
          issuedAtIso?: string;
          form?: Partial<ReceiptFormData>;
        };
        if (!parsed.form) {
          throw new Error('Format JSON facture invalide.');
        }
        this.form = { ...this.form, ...parsed.form };
        if (parsed.receiptNumber) this.receiptNumber = parsed.receiptNumber;
        if (parsed.issuedAtIso) this.issuedAt = new Date(parsed.issuedAtIso);
        if (this.receiptNumber.startsWith('SOR-')) this.activeTab = 'sorties';
        this.showErrors = false;
        this.persistInvoiceDraft();
        this.renderShell();
        this.bindEvents();
        this.updateLiveRegions();
        this.showToast(`Facture ${this.receiptNumber} chargée — prête pour PDF ou PNG !`);
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur lecture JSON', 'error');
      }
    });

    this.root.querySelector('#btn-export-png')?.addEventListener('click', () => void this.handleExport('png'));
    this.root.querySelector('#btn-export-jpg')?.addEventListener('click', () => void this.handleExport('jpg'));
    this.root.querySelector('#btn-export-webp')?.addEventListener('click', () => void this.handleExport('webp'));
    this.root.querySelector('#btn-export-pdf')?.addEventListener('click', () => void this.handleExport('pdf'));
    this.root.querySelector('#btn-copy-img')?.addEventListener('click', () => void this.handleExport('copy'));
    this.root.querySelector('#btn-export-wa')?.addEventListener('click', () => void this.handleExport('whatsapp'));

    this.root.querySelector('#btn-global-refresh')?.addEventListener('click', async () => {
      await this.refreshSupabaseData();
      await this.loadLoyaltyCardCount();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast('Données actualisées depuis Supabase !', 'info');
    });

    this.bindOrdersEvents();
    this.bindClientsEvents();
    this.bindLoyaltyEvents();
    this.bindMessagesEvents();
    this.bindHistoryEvents();
    this.bindPeriodAndReportEvents();
    this.bindSettingsEvents();
    this.bindDatePickers();
    this.bindHeatmapEvents();

    const stdVp = this.root.querySelector<HTMLElement>('#receipt-responsive-viewport');
    if (stdVp && typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => this.applyResponsivePreviewScale()).observe(stdVp);
    }

    const baumeSlot = this.root.querySelector<HTMLElement>('#baume-tab-slot');
    if (baumeSlot && this.assets) {
      this.baumeController = new BaumeSaleController(
        baumeSlot,
        this.assets,
        this.history,
        (msg, variant) => this.showToast(msg, variant),
        async () => {
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
        },
        this.baumeOrders
      );
      this.baumeController.render();
      if (this.pendingBaumeInvoiceOrder) {
        this.baumeController.loadFromPublicOrder(this.pendingBaumeInvoiceOrder);
      }
      if (this.pendingBaumeSaleReload) {
        this.baumeController.loadFromSale(this.pendingBaumeSaleReload);
        this.pendingBaumeSaleReload = null;
      }
    }

    const b2bSlot = this.root.querySelector<HTMLElement>('#b2b-tab-slot');
    if (b2bSlot && this.assets) {
      this.b2bController = new B2BInvoiceController(
        b2bSlot,
        this.assets,
        (msg, variant) => this.showToast(msg, variant)
      );
      this.b2bController.render();
    }

    const wdSlot = this.root.querySelector<HTMLElement>('#withdrawal-tab-slot');
    if (wdSlot && this.assets) {
      this.withdrawalController = new MobileMoneyWithdrawalController(
        wdSlot,
        this.assets,
        (msg, variant) => this.showToast(msg, variant),
        async () => {
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast('Retraits & compteurs Supabase actualisés.', 'info');
        },
        this.history.map((row) => row.receipt_number)
      );
      this.withdrawalController.render();
      if (this.pendingWithdrawalOrder) {
        this.withdrawalController.loadFromClientOrder(this.pendingWithdrawalOrder);
      }
    }

    enhancePhoneInputs(this.root);
    if (this.form.mmRecipientPhone) this.syncMobileMoneyFromPhone(this.form.mmRecipientPhone);
    this.applyAdminLayout();
  }

  private bindOrdersEvents(): void {
    const refreshOrdersView = () => {
      const slot = this.root.querySelector('#orders-tab-slot');
      if (slot) {
        slot.innerHTML = renderAdminOrdersTab(this.clientOrders, this.ordersFilter, this.baumeOrders, this.history, {
          orderId: this.editingOrderId,
          baumeOrderId: this.editingBaumeOrderId,
        }, {
          orderIds: this.selectedOrderIds,
          baumeOrderIds: this.selectedBaumeOrderIds,
        });
        this.bindOrdersEvents();
      }
    };

    const ordersSlot = this.root.querySelector<HTMLElement>('#orders-tab-slot') ?? this.root;
    bindAdminBulkSelection(
      ordersSlot,
      { orders: this.selectedOrderIds, 'baume-orders': this.selectedBaumeOrderIds },
      refreshOrdersView
    );
    this.bindOrderBulkActions();

    this.root.querySelector('#btn-refresh-orders')?.addEventListener('click', async () => {
      await this.refreshSupabaseData();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast('Commandes actualisées !', 'info');
    });

    this.root.querySelector<HTMLInputElement>('#orders-filter-query')?.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      this.ordersFilter.query = input.value;
      const cursor = input.selectionStart;
      refreshOrdersView();
      this.keepSearchFocus('#orders-filter-query', cursor);
    });

    this.root.querySelector<HTMLSelectElement>('#orders-filter-status')?.addEventListener('change', (e) => {
      this.ordersFilter.status = (e.target as HTMLSelectElement).value as ClientOrderStatus | 'ALL';
      refreshOrdersView();
    });

    this.root.querySelectorAll<HTMLSelectElement>('[data-order-status-select]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const orderId = sel.dataset.orderStatusSelect;
        if (!orderId) return;
        try {
          await updateClientOrderStatus(orderId, sel.value as ClientOrderStatus);
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast('Statut de commande mis à jour (client notifié si email présent) !');
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Erreur statut', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLSelectElement>('[data-baume-order-status]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const orderId = sel.dataset.baumeOrderStatus;
        if (!orderId) return;
        try {
          await updateBaumeOrderStatus(orderId, sel.value as BaumeOrderStatus);
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast('Statut de commande baume mis à jour.');
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Erreur statut baume', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-order-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.orderEdit ?? null;
        this.editingOrderId = this.editingOrderId === id ? null : id;
        this.editingBaumeOrderId = null;
        refreshOrdersView();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-order-edit-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.editingOrderId = null;
        refreshOrdersView();
      });
    });

    this.root.querySelectorAll<HTMLFormElement>('[data-order-edit-form]').forEach((form) => {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const orderId = form.dataset.orderEditForm;
        const order = this.clientOrders.find((row) => row.id === orderId);
        if (!order) return;
        const data = new FormData(form);
        try {
          await updateClientOrder(order, {
            client_name: String(data.get('client_name') ?? ''),
            client_phone: String(data.get('client_phone') ?? ''),
            client_email: String(data.get('client_email') ?? '') || null,
            country: String(data.get('country') ?? '') || null,
            operator_name: String(data.get('operator_name') ?? '') || null,
            beneficiary_name: String(data.get('beneficiary_name') ?? '') || null,
            beneficiary_contact: String(data.get('beneficiary_contact') ?? '') || null,
            amount_sent: Number(data.get('amount_sent') ?? order.amount_sent),
            notes: String(data.get('notes') ?? '') || null,
            status: String(data.get('status') ?? order.status) as ClientOrderStatus,
          });
          this.editingOrderId = null;
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast(`Commande ${order.order_number} mise à jour.`);
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Modification impossible', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-order-delete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const order = this.clientOrders.find((row) => row.id === btn.dataset.orderDelete);
        if (!order) return;
        const linked = resolveLinkedReceiptNumber(order.order_number, order.linked_receipt_number, this.history);
        const extra = linked ? ` La facture liée ${linked} sera aussi supprimée.` : '';
        if (!window.confirm(`Supprimer la commande ${order.order_number} ?${extra}`)) return;
        try {
          if (linked) {
            const receipt = this.history.find((row) => row.receipt_number === linked);
            if (receipt) await deleteReceiptFromSupabase(receipt, this.settings);
            await unlinkReceiptFromOrders(linked);
          }
          await deleteClientOrder(order.id);
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast(`Commande ${order.order_number} supprimée.`, 'info');
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Suppression impossible', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-baume-order-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.baumeOrderEdit ?? null;
        this.editingBaumeOrderId = this.editingBaumeOrderId === id ? null : id;
        this.editingOrderId = null;
        refreshOrdersView();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-baume-order-edit-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.editingBaumeOrderId = null;
        refreshOrdersView();
      });
    });

    this.root.querySelectorAll<HTMLFormElement>('[data-baume-order-edit-form]').forEach((form) => {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const orderId = form.dataset.baumeOrderEditForm;
        const order = this.baumeOrders.find((row) => row.id === orderId);
        if (!order) return;
        const data = new FormData(form);
        try {
          await updateBaumeOrder(order.id, {
            client_name: String(data.get('client_name') ?? ''),
            client_phone: String(data.get('client_phone') ?? ''),
            client_email: String(data.get('client_email') ?? '') || null,
            product_id: String(data.get('product_id') ?? order.product_id) as BaumeProductId,
            quantity: Number(data.get('quantity') ?? order.quantity),
            fulfillment: String(data.get('fulfillment') ?? order.fulfillment) as BaumeFulfillment,
            delivery_address: String(data.get('delivery_address') ?? '') || null,
            payment_method: String(data.get('payment_method') ?? order.payment_method) as AcceptedPaymentMethod,
            notes: String(data.get('notes') ?? '') || null,
            status: String(data.get('status') ?? order.status) as BaumeOrderStatus,
          });
          this.editingBaumeOrderId = null;
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast(`Commande ${order.order_number} mise à jour.`);
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Modification baume impossible', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('#orders-tab-slot [data-baume-order-delete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const order = this.baumeOrders.find((row) => row.id === btn.dataset.baumeOrderDelete);
        if (!order) return;
        const linked = resolveLinkedReceiptNumber(order.order_number, order.linked_receipt_number, this.history);
        const extra = linked ? ` La facture liée ${linked} sera aussi supprimée.` : '';
        if (!window.confirm(`Supprimer la commande ${order.order_number} ?${extra}`)) return;
        try {
          if (linked) {
            const receipt = this.history.find((row) => row.receipt_number === linked);
            if (receipt) await deleteReceiptFromSupabase(receipt, this.settings);
            await unlinkReceiptFromOrders(linked);
          }
          await deleteBaumeOrder(order.id);
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast(`Commande ${order.order_number} supprimée.`, 'info');
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Suppression baume impossible', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-order-to-invoice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const orderId = btn.dataset.orderToInvoice;
        const order = this.clientOrders.find((o) => o.id === orderId);
        if (!order) return;

        if (order.service_type === 'MM_RETRAIT') {
          this.pendingWithdrawalOrder = order;
          this.activeTab = 'withdrawal';
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.pendingWithdrawalOrder = null;
          this.showToast(`Commande ${order.order_number} chargée dans Retrait MM pour émettre la facture.`, 'info');
          return;
        }

        this.form.senderName = order.client_name;
        this.form.senderPhone = order.client_phone;
        this.form.amountEur = Number(order.amount_sent) || 100;
        this.form.transactionNumber = order.order_number;
        this.form.operatorNote = order.notes ?? '';
        const orderCashBox = resolveCashBoxForReceipt({
          operatorNote: order.notes,
          serviceType: order.service_type,
        });
        this.form.cashBox = orderCashBox ?? undefined;
        const paidAmount = Number(order.amount_sent) || 0;
        const paidCommission = Number(order.commission_eur) || 0;
        const paidCurrency = (order.currency_sent ?? '').toUpperCase();
        const paidInFcfa =
          paidCurrency === 'FCFA' || paidCurrency === 'XAF' || paidCurrency === 'XOF' || paidCurrency === 'CFA';
        const receivedEur = paidInFcfa
          ? paidAmount
          : Number((paidAmount + (order.direction === 'EUR_TO_CFA' ? paidCommission : 0)).toFixed(2));
        const rate = this.form.exchangeRate || undefined;
        this.form.cashReceivedEur =
          receivedEur > 0
            ? orderCashBox
              ? paidInFcfa
                ? cashBoxCurrency(orderCashBox) === 'FCFA'
                  ? Math.round(receivedEur)
                  : cashAmountToEur(orderCashBox, receivedEur, rate)
                : eurToCashAmount(orderCashBox, receivedEur, rate)
              : receivedEur
            : undefined;
        this.form.actualCostEur =
          typeof order.actual_cost_eur === 'number' && Number.isFinite(order.actual_cost_eur)
            ? order.actual_cost_eur
            : null;

        if (order.service_type === 'PAYPAL') {
          this.form.channel = 'paypal';
          this.form.ppRecipientName = order.beneficiary_name ?? '';
          this.form.ppIdentifierValue = order.beneficiary_contact ?? '';
        } else if (order.service_type === 'VIREMENT') {
          this.form.channel = 'virement';
          this.form.virRecipientName = order.beneficiary_name ?? '';
          this.form.virIban = order.beneficiary_contact ?? '';
        } else {
          this.form.channel = 'mobile_money';
          this.form.mmCountry = order.country || 'Cameroun';
          this.form.mmRecipientName = order.beneficiary_name ?? '';
          this.form.mmRecipientPhone = order.beneficiary_contact ?? '';
        }

        this.activeTab = 'facturier';
        saveDraft(this.form);
        this.renderShell();
        this.bindEvents();
        this.updateLiveRegions();
        this.showToast(`Commande ${order.order_number} chargée dans le facturier !`, 'info');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('#orders-tab-slot [data-baume-order-to-invoice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const orderId = btn.dataset.baumeOrderToInvoice;
        const order = this.baumeOrders.find((row) => row.id === orderId);
        if (!order) return;
        this.pendingBaumeInvoiceOrder = order;
        this.activeTab = 'baume';
        this.renderShell();
        this.bindEvents();
        this.updateLiveRegions();
        this.pendingBaumeInvoiceOrder = null;
        this.showToast(`Commande ${order.order_number} chargée pour émettre la facture baume.`, 'info');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-order-open-proof]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const path = btn.dataset.orderOpenProof;
        if (!path) return;
        try {
          const url = await getOrderProofSignedUrl(path);
          if (!url) {
            this.showToast('Impossible de générer le lien de la preuve.', 'error');
            return;
          }
          window.open(url, '_blank', 'noopener,noreferrer');
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Erreur ouverture preuve', 'error');
        }
      });
    });

    const saveDisbursedForOrder = async (orderId: string) => {
      const order = this.clientOrders.find((o) => o.id === orderId);
      const input = this.root.querySelector<HTMLInputElement>(`[data-order-cost-input="${orderId}"]`);
      if (!order || !input) return;
      const rawVal = input.value.trim();
      const parsed = rawVal === '' ? null : Number(rawVal.replace(',', '.'));
      if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) {
        this.showToast('Montant déboursé invalide.', 'error');
        return;
      }
      try {
        const updated = await updateClientOrderDisbursed(order, parsed);
        this.clientOrders = this.clientOrders.map((o) => (o.id === updated.id ? updated : o));
        this.renderShell();
        this.bindEvents();
        this.updateLiveRegions();
        if (parsed !== null) {
          const { marginEur, totalGainEur } = computeOrderMarginAndGain(updated, parsed);
          this.showToast(
            `Déboursé enregistré : marge ${marginEur >= 0 ? '+' : ''}${marginEur.toFixed(2)} € → Gain total ${totalGainEur.toFixed(2)} € !`
          );
        } else {
          this.showToast('Montant déboursé effacé.');
        }
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur enregistrement déboursé', 'error');
      }
    };

    this.root.querySelectorAll<HTMLButtonElement>('[data-order-save-cost]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const orderId = btn.dataset.orderSaveCost;
        if (orderId) void saveDisbursedForOrder(orderId);
      });
    });

    this.root.querySelectorAll<HTMLInputElement>('[data-order-cost-input]').forEach((input) => {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const orderId = input.dataset.orderCostInput;
          if (orderId) void saveDisbursedForOrder(orderId);
        }
      });
    });
  }

  private bindClientsEvents(): void {
    const refreshClientsView = () => {
      const slot = this.root.querySelector('#clients-tab-slot');
      if (slot) {
        slot.innerHTML = renderAdminClientsTab(
          this.clientProfiles,
          this.clientsFilter,
          this.editingClientId
        );
        this.bindClientsEvents();
        enhancePhoneInputs(this.root);
      }
    };

    this.root.querySelector('#btn-refresh-clients')?.addEventListener('click', async () => {
      await this.refreshSupabaseData();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast('Liste des inscrits actualisée !', 'info');
    });

    this.root.querySelector<HTMLInputElement>('#clients-search-input')?.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      this.clientsFilter.search = input.value;
      const cursor = input.selectionStart;
      refreshClientsView();
      this.keepSearchFocus('#clients-search-input', cursor);
    });

    this.root.querySelector<HTMLSelectElement>('#clients-status-filter')?.addEventListener('change', (e) => {
      this.clientsFilter.status = (e.target as HTMLSelectElement).value as 'ALL' | 'ACTIVE' | 'BLOCKED';
      refreshClientsView();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-client-edit-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.clientEditToggle ?? null;
        this.editingClientId = this.editingClientId === id ? null : id;
        refreshClientsView();
      });
    });

    this.root.querySelectorAll<HTMLFormElement>('[data-client-edit-form]').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = form.dataset.clientEditForm;
        if (!id) return;
        const fd = new FormData(form);
        const fullName = String(fd.get('fullName') ?? '').trim();
        const phone = String(fd.get('phone') ?? '').trim();
        const email = String(fd.get('email') ?? '').trim();
        const newPassword = String(fd.get('newPassword') ?? '').trim();
        const adminNotes = String(fd.get('adminNotes') ?? '').trim();
        const wantsEmailUpdates = fd.get('wantsEmailUpdates') === 'on';

        try {
          await updateClientAccountDetails(id, {
            fullName,
            phone,
            email: email || null,
            wantsEmailUpdates,
            newPassword: newPassword || undefined,
            adminNotes,
          });
          this.editingClientId = null;
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast('Compte client mis à jour !');
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Erreur modification client', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-client-toggle-block]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.clientToggleBlock;
        const currentlyBlocked = btn.dataset.blocked === '1';
        if (!id) return;
        try {
          await updateClientAccountDetails(id, { isBlocked: !currentlyBlocked });
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast(!currentlyBlocked ? 'Compte bloqué.' : 'Compte débloqué !');
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Erreur blocage/déblocage', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-client-delete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.clientDelete;
        const label = btn.dataset.clientLabel ?? id ?? '';
        if (!id) return;
        if (!window.confirm(`Supprimer définitivement le compte ${label} ?`)) return;
        try {
          await deleteClientProfile(id);
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast(`Compte ${label} supprimé.`);
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Erreur suppression compte', 'error');
        }
      });
    });
  }

  private stopLoyaltyCamera(): void {
    this.loyaltyCamera?.getTracks().forEach((track) => track.stop());
    this.loyaltyCamera = null;
    const video = this.root.querySelector<HTMLVideoElement>('#loyalty-admin-camera');
    if (video) {
      video.srcObject = null;
      video.classList.add('hidden');
    }
  }

  private rerenderLoyaltyTab(): void {
    const slot = this.root.querySelector('#loyalty-tab-slot');
    if (!slot) return;
    slot.innerHTML = renderAdminLoyaltyTab({
      query: this.loyaltyQuery,
      cards: this.loyaltyCards,
      accounts: this.loyaltyAccounts,
      accountsWithoutCard: this.loyaltyAccountsWithoutCard,
      selected: this.loyaltySelected,
      loading: this.loyaltyLoading,
      scanMessage: this.loyaltyScanMessage,
      selectedCardNumbers: this.selectedLoyaltyCardNumbers,
      selectedAccountIds: this.selectedLoyaltyAccountIds,
      editingAccountId: this.loyaltyEditingAccountId,
      editingCardNumber: this.loyaltyEditingCardNumber,
    });
    this.bindLoyaltyEvents();
  }

  private async loadLoyaltyCardCount(): Promise<void> {
    try {
      const data = await adminListLoyalty('');
      this.loyaltyCardCount = (data.results ?? []).length;
      if (!this.loyaltyQuery) {
        this.loyaltyCards = data.results ?? [];
        this.loyaltyAccounts = data.accounts ?? [];
        this.loyaltyAccountsWithoutCard = data.accountsWithoutCard ?? [];
      }
    } catch {
      this.loyaltyCardCount = this.loyaltyCards.length;
    }
  }

  private async refreshLoyaltyAdmin(): Promise<void> {
    this.loyaltyLoading = true;
    this.rerenderLoyaltyTab();
    try {
      const data = await adminListLoyalty(this.loyaltyQuery);
      this.loyaltyCards = data.results ?? [];
      this.loyaltyAccounts = data.accounts ?? [];
      this.loyaltyAccountsWithoutCard = data.accountsWithoutCard ?? [];
      if (!this.loyaltyQuery) this.loyaltyCardCount = this.loyaltyCards.length;
      if (this.loyaltySelected) {
        this.loyaltySelected =
          this.loyaltyCards.find((card) => card.cardNumber === this.loyaltySelected?.cardNumber) ?? this.loyaltySelected;
      }
      this.loyaltyScanMessage = this.loyaltyScanMessage || '';
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : 'Chargement fidélité impossible', 'error');
    } finally {
      this.loyaltyLoading = false;
      this.rerenderLoyaltyTab();
      this.root.querySelectorAll<HTMLElement>('[data-admin-tab="fidelite"]').forEach((btn) => {
        const badge = btn.querySelector('span:last-child');
        if (badge && btn.closest('nav')) badge.textContent = String(this.loyaltyCardCount);
        else if (btn.closest('#admin-top-tabs')) btn.textContent = `Fidélité (${this.loyaltyCardCount})`;
      });
    }
  }

  private async openLoyaltyCard(cardNumber: string): Promise<void> {
    this.loyaltySelected = await adminGetLoyaltyCard(cardNumber);
    this.loyaltyScanMessage = `Carte lue : ${cardNumber}`;
    this.rerenderLoyaltyTab();
  }

  private bindLoyaltyEvents(): void {
    const loyaltySlot = this.root.querySelector<HTMLElement>('#loyalty-tab-slot') ?? this.root;
    bindAdminBulkSelection(
      loyaltySlot,
      {
        'loyalty-cards': this.selectedLoyaltyCardNumbers,
        'loyalty-accounts': this.selectedLoyaltyAccountIds,
      },
      () => this.rerenderLoyaltyTab()
    );
    this.bindLoyaltyRowAndBulkActions();

    this.root.querySelector('#loyalty-admin-refresh')?.addEventListener('click', () => {
      void this.refreshLoyaltyAdmin();
    });

    this.root.querySelector('#loyalty-admin-search')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.loyaltyQuery = this.root.querySelector<HTMLInputElement>('#loyalty-admin-query')?.value.trim() ?? '';
      void this.refreshLoyaltyAdmin();
    });

    this.root.querySelector('#loyalty-admin-scan-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = this.root.querySelector<HTMLInputElement>('#loyalty-admin-scan-input')?.value ?? '';
      const cardNumber = parseLoyaltyQr(raw);
      if (!cardNumber) {
        this.showToast('QR ou numéro de carte illisible.', 'error');
        return;
      }
      try {
        await this.openLoyaltyCard(cardNumber);
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Carte introuvable', 'error');
      }
    });

    this.root.querySelector<HTMLInputElement>('#loyalty-admin-scan-file')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      try {
        const cardNumber = await decodeLoyaltyQrFromFile(file);
        if (!cardNumber) throw new Error('QR illisible. Collez le contenu du QR.');
        await this.openLoyaltyCard(cardNumber);
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Scan impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-admin-camera-btn')?.addEventListener('click', async () => {
      const video = this.root.querySelector<HTMLVideoElement>('#loyalty-admin-camera');
      if (!video) return;
      try {
        this.stopLoyaltyCamera();
        this.loyaltyCamera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        video.srcObject = this.loyaltyCamera;
        video.classList.remove('hidden');
        await video.play();
        const tick = async () => {
          if (!this.loyaltyCamera || video.readyState < 2) {
            if (this.loyaltyCamera) window.setTimeout(() => void tick(), 400);
            return;
          }
          const cardNumber = await decodeLoyaltyQrFromVideo(video);
          if (cardNumber) {
            this.stopLoyaltyCamera();
            await this.openLoyaltyCard(cardNumber);
            return;
          }
          if (this.loyaltyCamera) window.setTimeout(() => void tick(), 400);
        };
        void tick();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Caméra indisponible', 'error');
      }
    });

    this.root.querySelector('#loyalty-admin-camera-stop')?.addEventListener('click', () => {
      this.stopLoyaltyCamera();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-loyalty-open]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await this.openLoyaltyCard(btn.dataset.loyaltyOpen ?? '');
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Carte introuvable', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-loyalty-account]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cardNumber = btn.dataset.loyaltyAccount ?? '';
        const query = btn.dataset.loyaltyAccountQuery ?? '';
        try {
          if (cardNumber) {
            await this.openLoyaltyCard(cardNumber);
            return;
          }
          this.loyaltyQuery = query;
          await this.refreshLoyaltyAdmin();
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Compte sans carte lisible', 'error');
        }
      });
    });

    this.root.querySelector('#loyalty-admin-adjust-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!this.loyaltySelected) return;
      try {
        this.loyaltySelected = await adminAdjustLoyaltyPoints({
          cardNumber: this.loyaltySelected.cardNumber,
          points: Number(this.root.querySelector<HTMLInputElement>('#loyalty-admin-adjust-points')?.value ?? 0),
          note: this.root.querySelector<HTMLInputElement>('#loyalty-admin-adjust-note')?.value.trim(),
        });
        this.showToast('Points mis à jour.');
        await this.refreshLoyaltyAdmin();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Ajustement impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-admin-bonus-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!this.loyaltySelected) return;
      try {
        this.loyaltySelected = await adminAdjustLoyaltyPoints({
          cardNumber: this.loyaltySelected.cardNumber,
          points: Number(this.root.querySelector<HTMLInputElement>('#loyalty-admin-bonus-points')?.value ?? 0),
          note: this.root.querySelector<HTMLInputElement>('#loyalty-admin-bonus-note')?.value.trim(),
          bonus: true,
        });
        this.showToast('Bonus attribué.');
        await this.refreshLoyaltyAdmin();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Bonus impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-admin-attach-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!this.loyaltySelected) return;
      try {
        const card = await adminAttachLoyaltyOrder(
          this.loyaltySelected.cardNumber,
          this.root.querySelector<HTMLInputElement>('#loyalty-admin-order')?.value.trim() ?? ''
        );
        if (card) this.loyaltySelected = card;
        this.showToast('Carte rattachée à la transaction.');
        await this.refreshLoyaltyAdmin();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Rattachement impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-admin-edit-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!this.loyaltySelected) return;
      try {
        this.loyaltySelected = await adminUpdateLoyaltyCard({
          cardNumber: this.loyaltySelected.cardNumber,
          fullName: this.root.querySelector<HTMLInputElement>('#loyalty-admin-edit-name')?.value.trim() ?? '',
          phone: this.root.querySelector<HTMLInputElement>('#loyalty-admin-edit-phone')?.value.trim() ?? '',
          email: this.root.querySelector<HTMLInputElement>('#loyalty-admin-edit-email')?.value.trim() ?? '',
        });
        this.showToast('Carte modifiée.');
        await this.refreshLoyaltyAdmin();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Modification impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-admin-toggle-block')?.addEventListener('click', async () => {
      if (!this.loyaltySelected) return;
      const nextBlocked = !this.loyaltySelected.cardBlocked;
      try {
        this.loyaltySelected = await adminSetLoyaltyCardBlocked(this.loyaltySelected.cardNumber, nextBlocked);
        this.showToast(nextBlocked ? 'Carte bloquée.' : 'Carte débloquée.');
        await this.refreshLoyaltyAdmin();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Changement de blocage impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-admin-toggle-active')?.addEventListener('click', async () => {
      if (!this.loyaltySelected) return;
      const nextActive = !this.loyaltySelected.cardActive;
      try {
        this.loyaltySelected = await adminSetLoyaltyCardActive(this.loyaltySelected.cardNumber, nextActive);
        this.showToast(nextActive ? 'Carte réactivée.' : 'Carte désactivée.');
        await this.refreshLoyaltyAdmin();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Changement de statut impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-admin-copy')?.addEventListener('click', async () => {
      if (!this.loyaltySelected) return;
      try {
        await navigator.clipboard.writeText(this.loyaltySelected.cardNumber);
        this.showToast(`Code ${this.loyaltySelected.cardNumber} copié.`);
      } catch {
        this.showToast('Copie impossible.', 'error');
      }
    });

    this.root.querySelector('#loyalty-admin-resend')?.addEventListener('click', async () => {
      if (!this.loyaltySelected) return;
      try {
        await adminResendLoyaltyCard(this.loyaltySelected.cardNumber);
        this.showToast('Carte renvoyée par email.');
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Envoi impossible', 'error');
      }
    });

    this.root.querySelector('#loyalty-admin-delete')?.addEventListener('click', async () => {
      if (!this.loyaltySelected) return;
      if (!window.confirm(`Supprimer définitivement la carte ${this.loyaltySelected.cardNumber} ?`)) return;
      try {
        await adminDeleteLoyaltyCard(this.loyaltySelected.cardNumber);
        this.loyaltySelected = null;
        this.showToast('Carte supprimée de la base.');
        await this.refreshLoyaltyAdmin();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Suppression impossible', 'error');
      }
    });
  }

  private bindOrderBulkActions(): void {
    this.root.querySelector<HTMLButtonElement>('[data-bulk-apply-status="orders"]')?.addEventListener('click', async () => {
      const status = this.root.querySelector<HTMLSelectElement>('[data-bulk-status="orders"]')?.value as ClientOrderStatus | '';
      if (!status) {
        this.showToast('Choisissez un état à appliquer.', 'error');
        return;
      }
      const result = await runBulkMutations([...this.selectedOrderIds], async (id) => {
        await updateClientOrderStatus(id, status);
      });
      this.selectedOrderIds.clear();
      await this.refreshSupabaseData();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast(formatBulkMutationMessage('État des commandes', result), result.failed.length ? 'error' : 'success');
    });

    this.root.querySelector<HTMLButtonElement>('[data-bulk-delete="orders"]')?.addEventListener('click', async () => {
      const count = this.selectedOrderIds.size;
      if (!count || !window.confirm(`Supprimer ${count} commande${count > 1 ? 's' : ''} client ?`)) return;
      const result = await runBulkMutations([...this.selectedOrderIds], async (id) => {
        const order = this.clientOrders.find((row) => row.id === id);
        if (!order) throw new Error('Commande introuvable.');
        const linked = resolveLinkedReceiptNumber(order.order_number, order.linked_receipt_number, this.history);
        if (linked) {
          const receipt = this.history.find((row) => row.receipt_number === linked);
          if (receipt) await deleteReceiptFromSupabase(receipt, this.settings);
          await unlinkReceiptFromOrders(linked);
        }
        await deleteClientOrder(order.id);
      });
      this.selectedOrderIds.clear();
      await this.refreshSupabaseData();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast(formatBulkMutationMessage('Suppression des commandes', result), result.failed.length ? 'error' : 'info');
    });

    this.root.querySelector<HTMLButtonElement>('[data-bulk-apply-status="baume-orders"]')?.addEventListener('click', async () => {
      const status = this.root.querySelector<HTMLSelectElement>('[data-bulk-status="baume-orders"]')?.value as
        | BaumeOrderStatus
        | '';
      if (!status) {
        this.showToast('Choisissez un état à appliquer.', 'error');
        return;
      }
      const result = await runBulkMutations([...this.selectedBaumeOrderIds], async (id) => {
        await updateBaumeOrderStatus(id, status);
      });
      this.selectedBaumeOrderIds.clear();
      await this.refreshSupabaseData();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast(formatBulkMutationMessage('État des commandes baume', result), result.failed.length ? 'error' : 'success');
    });

    this.root.querySelector<HTMLButtonElement>('[data-bulk-delete="baume-orders"]')?.addEventListener('click', async () => {
      const count = this.selectedBaumeOrderIds.size;
      if (!count || !window.confirm(`Supprimer ${count} commande${count > 1 ? 's' : ''} baume ?`)) return;
      const result = await runBulkMutations([...this.selectedBaumeOrderIds], async (id) => {
        const order = this.baumeOrders.find((row) => row.id === id);
        if (!order) throw new Error('Commande baume introuvable.');
        const linked = resolveLinkedReceiptNumber(order.order_number, order.linked_receipt_number, this.history);
        if (linked) {
          const receipt = this.history.find((row) => row.receipt_number === linked);
          if (receipt) await deleteReceiptFromSupabase(receipt, this.settings);
          await unlinkReceiptFromOrders(linked);
        }
        await deleteBaumeOrder(order.id);
      });
      this.selectedBaumeOrderIds.clear();
      await this.refreshSupabaseData();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast(formatBulkMutationMessage('Suppression des commandes baume', result), result.failed.length ? 'error' : 'info');
    });
  }

  private bindHistoryBulkActions(): void {
    this.root.querySelector<HTMLButtonElement>('[data-bulk-apply-status="receipts"]')?.addEventListener('click', async () => {
      const status = this.root.querySelector<HTMLSelectElement>('[data-bulk-status="receipts"]')?.value as
        | SupabaseReceiptRow['status']
        | '';
      if (!status) {
        this.showToast('Choisissez un état à appliquer.', 'error');
        return;
      }
      const result = await runBulkMutations([...this.selectedReceiptIds], async (id) => {
        const row = this.history.find((item) => item.id === id);
        if (!row) throw new Error('Facture introuvable.');
        await updateReceiptStatusInSupabase(row, status, this.settings);
      });
      this.selectedReceiptIds.clear();
      await this.refreshSupabaseData();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast(formatBulkMutationMessage('État des factures', result), result.failed.length ? 'error' : 'success');
    });

    this.root.querySelector<HTMLButtonElement>('[data-bulk-delete="receipts"]')?.addEventListener('click', async () => {
      const count = this.selectedReceiptIds.size;
      if (!count || !window.confirm(`Supprimer ${count} facture${count > 1 ? 's' : ''} / reçu${count > 1 ? 's' : ''} ?`)) return;
      const result = await runBulkMutations([...this.selectedReceiptIds], async (id) => {
        const row = this.history.find((item) => item.id === id);
        if (!row) throw new Error('Facture introuvable.');
        await deleteReceiptFromSupabase(row, this.settings);
        await unlinkReceiptFromOrders(row.receipt_number);
      });
      this.selectedReceiptIds.clear();
      await this.refreshSupabaseData();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast(formatBulkMutationMessage('Suppression des factures', result), result.failed.length ? 'error' : 'info');
    });
  }

  private bindLoyaltyRowAndBulkActions(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-loyalty-card-edit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cardNumber = btn.dataset.loyaltyCardEdit ?? '';
        this.loyaltyEditingCardNumber = this.loyaltyEditingCardNumber === cardNumber ? null : cardNumber;
        try {
          if (this.loyaltyEditingCardNumber) await this.openLoyaltyCard(cardNumber);
          else this.rerenderLoyaltyTab();
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Carte introuvable', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLFormElement>('[data-loyalty-card-edit-form]').forEach((form) => {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const cardNumber = form.dataset.loyaltyCardEditForm ?? '';
        const data = new FormData(form);
        try {
          this.loyaltySelected = await adminUpdateLoyaltyCard({
            cardNumber,
            fullName: String(data.get('fullName') ?? ''),
            phone: String(data.get('phone') ?? ''),
            email: String(data.get('email') ?? ''),
          });
          this.loyaltyEditingCardNumber = null;
          this.showToast('Carte modifiée.');
          await this.refreshLoyaltyAdmin();
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Modification impossible', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLSelectElement>('[data-loyalty-card-status]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const cardNumber = sel.dataset.loyaltyCardStatus ?? '';
        if (!cardNumber || !isLoyaltyAdminStatus(sel.value)) return;
        try {
          this.loyaltySelected = await adminSetLoyaltyCardStatus(cardNumber, sel.value);
          this.showToast('État de la carte mis à jour.');
          await this.refreshLoyaltyAdmin();
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Changement d’état impossible', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-loyalty-card-block]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cardNumber = btn.dataset.loyaltyCardBlock ?? '';
        const nextBlocked = btn.dataset.blocked !== '1';
        try {
          this.loyaltySelected = await adminSetLoyaltyCardBlocked(cardNumber, nextBlocked);
          this.showToast(nextBlocked ? 'Carte bloquée.' : 'Carte débloquée.');
          await this.refreshLoyaltyAdmin();
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Blocage impossible', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-loyalty-card-active]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cardNumber = btn.dataset.loyaltyCardActive ?? '';
        const nextActive = btn.dataset.active !== '1';
        try {
          this.loyaltySelected = await adminSetLoyaltyCardActive(cardNumber, nextActive);
          this.showToast(nextActive ? 'Carte activée.' : 'Carte désactivée.');
          await this.refreshLoyaltyAdmin();
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Activation impossible', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-loyalty-card-copy]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cardNumber = btn.dataset.loyaltyCardCopy ?? '';
        try {
          await navigator.clipboard.writeText(cardNumber);
          this.showToast(`Code ${cardNumber} copié.`);
        } catch {
          this.showToast('Copie impossible.', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-loyalty-card-adjust]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await this.openLoyaltyCard(btn.dataset.loyaltyCardAdjust ?? '');
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Carte introuvable', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-loyalty-card-resend]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await adminResendLoyaltyCard(btn.dataset.loyaltyCardResend ?? '');
          this.showToast('Carte renvoyée par email.');
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Envoi impossible', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-loyalty-card-delete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cardNumber = btn.dataset.loyaltyCardDelete ?? '';
        if (!cardNumber || !window.confirm(`Supprimer définitivement la carte ${cardNumber} ?`)) return;
        try {
          await adminDeleteLoyaltyCard(cardNumber);
          if (this.loyaltySelected?.cardNumber === cardNumber) this.loyaltySelected = null;
          this.selectedLoyaltyCardNumbers.delete(cardNumber);
          this.showToast('Carte supprimée de la base.');
          await this.refreshLoyaltyAdmin();
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Suppression impossible', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-loyalty-account-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.loyaltyAccountEdit ?? null;
        this.loyaltyEditingAccountId = this.loyaltyEditingAccountId === id ? null : id;
        this.rerenderLoyaltyTab();
      });
    });

    this.root.querySelectorAll<HTMLFormElement>('[data-loyalty-account-edit-form]').forEach((form) => {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const accountId = form.dataset.loyaltyAccountEditForm ?? '';
        const data = new FormData(form);
        try {
          await adminUpdateLoyaltyAccount({
            accountId,
            fullName: String(data.get('fullName') ?? ''),
            phone: String(data.get('phone') ?? ''),
            email: String(data.get('email') ?? '') || null,
            adminNotes: String(data.get('adminNotes') ?? '') || null,
          });
          this.loyaltyEditingAccountId = null;
          this.showToast('Compte modifié.');
          await this.refreshLoyaltyAdmin();
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Modification du compte impossible', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLSelectElement>('[data-loyalty-account-status]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const accountId = sel.dataset.loyaltyAccountStatus ?? '';
        if (!accountId || !isLoyaltyAdminStatus(sel.value)) return;
        try {
          await adminSetLoyaltyAccountStatus(accountId, sel.value);
          this.showToast('État du compte mis à jour.');
          await this.refreshLoyaltyAdmin();
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Changement d’état impossible', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-loyalty-account-block]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const accountId = btn.dataset.loyaltyAccountBlock ?? '';
        const nextBlocked = btn.dataset.blocked !== '1';
        try {
          await adminSetLoyaltyAccountBlocked(accountId, nextBlocked);
          this.showToast(nextBlocked ? 'Compte bloqué.' : 'Compte débloqué.');
          await this.refreshLoyaltyAdmin();
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Blocage du compte impossible', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-loyalty-account-active]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const accountId = btn.dataset.loyaltyAccountActive ?? '';
        const nextActive = btn.dataset.active !== '1';
        try {
          await adminSetLoyaltyAccountActive(accountId, nextActive);
          this.showToast(nextActive ? 'Compte activé.' : 'Compte désactivé.');
          await this.refreshLoyaltyAdmin();
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Activation du compte impossible', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-loyalty-account-delete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const accountId = btn.dataset.loyaltyAccountDelete ?? '';
        const label = btn.dataset.accountLabel ?? accountId;
        if (!accountId || !window.confirm(`Supprimer définitivement le compte ${label} ?`)) return;
        try {
          await adminDeleteLoyaltyAccount(accountId);
          this.selectedLoyaltyAccountIds.delete(accountId);
          this.showToast(`Compte ${label} supprimé.`);
          await this.refreshLoyaltyAdmin();
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Suppression du compte impossible', 'error');
        }
      });
    });

    const applyLoyaltyBulkStatus = async (list: 'loyalty-cards' | 'loyalty-accounts') => {
      const status = this.root.querySelector<HTMLSelectElement>(`[data-bulk-status="${list}"]`)?.value ?? '';
      if (!isLoyaltyAdminStatus(status)) {
        this.showToast('Choisissez un état à appliquer.', 'error');
        return;
      }
      const ids = list === 'loyalty-cards' ? [...this.selectedLoyaltyCardNumbers] : [...this.selectedLoyaltyAccountIds];
      const result = await runBulkMutations(ids, async (id) => {
        if (list === 'loyalty-cards') await adminSetLoyaltyCardStatus(id, status);
        else await adminSetLoyaltyAccountStatus(id, status);
      });
      if (list === 'loyalty-cards') this.selectedLoyaltyCardNumbers.clear();
      else this.selectedLoyaltyAccountIds.clear();
      this.showToast(formatBulkMutationMessage('Changement d’état', result), result.failed.length ? 'error' : 'success');
      await this.refreshLoyaltyAdmin();
    };

    this.root.querySelector<HTMLButtonElement>('[data-bulk-apply-status="loyalty-cards"]')?.addEventListener('click', () => {
      void applyLoyaltyBulkStatus('loyalty-cards');
    });
    this.root.querySelector<HTMLButtonElement>('[data-bulk-apply-status="loyalty-accounts"]')?.addEventListener('click', () => {
      void applyLoyaltyBulkStatus('loyalty-accounts');
    });

    const bindLoyaltyBulkFlag = (
      selector: string,
      list: 'loyalty-cards' | 'loyalty-accounts',
      worker: (id: string) => Promise<void>,
      label: string
    ) => {
      this.root.querySelector<HTMLButtonElement>(selector)?.addEventListener('click', async () => {
        const ids = list === 'loyalty-cards' ? [...this.selectedLoyaltyCardNumbers] : [...this.selectedLoyaltyAccountIds];
        const result = await runBulkMutations(ids, worker);
        if (list === 'loyalty-cards') this.selectedLoyaltyCardNumbers.clear();
        else this.selectedLoyaltyAccountIds.clear();
        this.showToast(formatBulkMutationMessage(label, result), result.failed.length ? 'error' : 'success');
        await this.refreshLoyaltyAdmin();
      });
    };

    bindLoyaltyBulkFlag('[data-bulk-block="loyalty-cards"]', 'loyalty-cards', (id) => adminSetLoyaltyCardBlocked(id, true).then(() => undefined), 'Blocage des cartes');
    bindLoyaltyBulkFlag('[data-bulk-unblock="loyalty-cards"]', 'loyalty-cards', (id) => adminSetLoyaltyCardBlocked(id, false).then(() => undefined), 'Déblocage des cartes');
    bindLoyaltyBulkFlag('[data-bulk-activate="loyalty-cards"]', 'loyalty-cards', (id) => adminSetLoyaltyCardActive(id, true).then(() => undefined), 'Activation des cartes');
    bindLoyaltyBulkFlag('[data-bulk-deactivate="loyalty-cards"]', 'loyalty-cards', (id) => adminSetLoyaltyCardActive(id, false).then(() => undefined), 'Désactivation des cartes');
    bindLoyaltyBulkFlag('[data-bulk-block="loyalty-accounts"]', 'loyalty-accounts', (id) => adminSetLoyaltyAccountBlocked(id, true).then(() => undefined), 'Blocage des comptes');
    bindLoyaltyBulkFlag('[data-bulk-unblock="loyalty-accounts"]', 'loyalty-accounts', (id) => adminSetLoyaltyAccountBlocked(id, false).then(() => undefined), 'Déblocage des comptes');
    bindLoyaltyBulkFlag('[data-bulk-activate="loyalty-accounts"]', 'loyalty-accounts', (id) => adminSetLoyaltyAccountActive(id, true).then(() => undefined), 'Activation des comptes');
    bindLoyaltyBulkFlag('[data-bulk-deactivate="loyalty-accounts"]', 'loyalty-accounts', (id) => adminSetLoyaltyAccountActive(id, false).then(() => undefined), 'Désactivation des comptes');

    this.root.querySelector<HTMLButtonElement>('[data-bulk-delete="loyalty-cards"]')?.addEventListener('click', async () => {
      const count = this.selectedLoyaltyCardNumbers.size;
      if (!count || !window.confirm(`Supprimer ${count} carte${count > 1 ? 's' : ''} de fidélité ?`)) return;
      const result = await runBulkMutations([...this.selectedLoyaltyCardNumbers], (id) => adminDeleteLoyaltyCard(id));
      this.selectedLoyaltyCardNumbers.clear();
      this.loyaltySelected = null;
      this.showToast(formatBulkMutationMessage('Suppression des cartes', result), result.failed.length ? 'error' : 'info');
      await this.refreshLoyaltyAdmin();
    });

    this.root.querySelector<HTMLButtonElement>('[data-bulk-delete="loyalty-accounts"]')?.addEventListener('click', async () => {
      const count = this.selectedLoyaltyAccountIds.size;
      if (!count || !window.confirm(`Supprimer ${count} compte${count > 1 ? 's' : ''} client ?`)) return;
      const result = await runBulkMutations([...this.selectedLoyaltyAccountIds], (id) => adminDeleteLoyaltyAccount(id));
      this.selectedLoyaltyAccountIds.clear();
      this.showToast(formatBulkMutationMessage('Suppression des comptes', result), result.failed.length ? 'error' : 'info');
      await this.refreshLoyaltyAdmin();
    });
  }

  private bindMessagesEvents(): void {
    const refreshMessagesView = () => {
      const slot = this.root.querySelector('#messages-tab-slot');
      if (slot) {
        slot.innerHTML = renderAdminMessagingTab(
          this.clientMessages,
          this.clientProfiles,
          this.selectedThreadKey,
          this.messageSearch
        );
        this.bindMessagesEvents();
      }
    };

    this.root.querySelector('#btn-refresh-messages')?.addEventListener('click', async () => {
      await this.refreshSupabaseData();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast('Messagerie actualisée !', 'info');
    });

    this.root.querySelector<HTMLInputElement>('#msg-search-input')?.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      this.messageSearch = input.value;
      const cursor = input.selectionStart;
      refreshMessagesView();
      this.keepSearchFocus('#msg-search-input', cursor);
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-chat-thread]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.chatThread ?? null;
        this.selectedThreadKey = key;
        const threads = buildChatThreads(this.clientMessages, this.clientProfiles);
        const thread = threads.find((t) => t.threadKey === key);
        if (thread && thread.unreadCount > 0) {
          await markThreadReadByAdmin(thread.clientId, thread.phone);
          this.clientMessages = await fetchAllClientMessages();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          return;
        }
        refreshMessagesView();
      });
    });

    this.root.querySelector('#btn-request-proof-1click')?.addEventListener('click', async (e) => {
      const key = (e.currentTarget as HTMLButtonElement).dataset.threadKey;
      const threads = buildChatThreads(this.clientMessages, this.clientProfiles);
      const thread = threads.find((t) => t.threadKey === key);
      if (!thread) return;
      try {
        await sendAdminChatReply({
          clientId: thread.clientId,
          memberNumber: thread.memberNumber,
          recipientName: thread.name,
          recipientPhone: thread.phone,
          recipientEmail: thread.email,
          message:
            'Merci de nous transmettre votre preuve de paiement (capture d’écran ou PDF) directement via le bouton ci-dessous.',
          messageType: 'PROOF_REQUEST',
        });
        this.clientMessages = await fetchAllClientMessages();
        refreshMessagesView();
        this.showToast(`Option d’envoi de preuve accordée à ${thread.name} !`);
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur demande de preuve', 'error');
      }
    });

    this.root.querySelector('#admin-chat-reply-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget as HTMLFormElement;
      const key = form.dataset.threadKey;
      const input = this.root.querySelector<HTMLInputElement>('#admin-chat-reply-input');
      const text = input?.value.trim() ?? '';
      if (!text) return;
      const threads = buildChatThreads(this.clientMessages, this.clientProfiles);
      const thread = threads.find((t) => t.threadKey === key);
      if (!thread) return;
      try {
        await sendAdminChatReply({
          clientId: thread.clientId,
          memberNumber: thread.memberNumber,
          recipientName: thread.name,
          recipientPhone: thread.phone,
          recipientEmail: thread.email,
          message: text,
          messageType: 'TEXT',
        });
        this.clientMessages = await fetchAllClientMessages();
        refreshMessagesView();
        this.showToast('Réponse envoyée !');
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur envoi réponse', 'error');
      }
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-msg-open-proof]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const path = btn.dataset.msgOpenProof;
        if (!path) return;
        const url = await getOrderProofSignedUrl(path);
        if (!url) {
          this.showToast('Preuve expirée (> 7 jours) ou introuvable.', 'error');
          return;
        }
        window.open(url, '_blank', 'noopener,noreferrer');
      });
    });
  }

  private shiftHeatmap(days: number): void {
    const next = Math.max(0, this.heatmapEndOffset + days);
    if (next === this.heatmapEndOffset) return;
    this.heatmapEndOffset = next;
    this.renderShell();
    this.bindEvents();
    this.updateLiveRegions();
  }

  private heatmapIsCompact(): boolean {
    return this.sidebarCollapsed || window.matchMedia('(max-width: 1023px)').matches;
  }

  private bindHeatmapEvents(): void {
    const grid = this.root.querySelector<HTMLElement>('#sidebar-heatmap');
    const activity = this.root.querySelector<HTMLElement>('.admin-side-activity');
    activity?.querySelectorAll<HTMLButtonElement>('[data-heatmap-day]').forEach((button) => {
      button.addEventListener('click', () => {
        if (this.heatmapDragged) return;
        this.heatmapPopupDay = button.dataset.heatmapDay ?? null;
        this.renderShell();
        this.bindEvents();
        this.updateLiveRegions();
      });
    });
    grid?.addEventListener('pointerdown', (event) => {
      if (this.heatmapIsCompact()) return;
      const startX = event.clientX;
      this.heatmapDragged = false;
      const move = (moveEvent: PointerEvent) => {
        if (Math.abs(moveEvent.clientX - startX) > 18) this.heatmapDragged = true;
      };
      const up = (upEvent: PointerEvent) => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        const delta = upEvent.clientX - startX;
        if (Math.abs(delta) < 28) return;
        this.shiftHeatmap(delta > 0 ? 7 : -7);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });
    this.root.querySelector('#heatmap-day-close')?.addEventListener('click', () => {
      this.heatmapPopupDay = null;
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
    });
    this.root.querySelector('#heatmap-day-popup')?.addEventListener('click', (event) => {
      if (event.target !== event.currentTarget) return;
      this.heatmapPopupDay = null;
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
    });
  }

  private bindDatePickers(): void {
    this.root.querySelectorAll<HTMLInputElement>('input[type="date"]').forEach((input) => {
      if (input.dataset.pickerBound === '1') return;
      input.dataset.pickerBound = '1';
      input.addEventListener('click', () => {
        try {
          input.showPicker();
        } catch {
          input.focus();
        }
      });
    });
  }

  private bindPeriodAndReportEvents(): void {
    const rerenderPeriodViews = () => {
      const ovSlot = this.root.querySelector('#overview-tab-slot');
      if (ovSlot) {
        ovSlot.innerHTML = renderDashboardOverviewTab(
          this.history,
          this.stats,
          this.periodFilter,
          this.overviewAcctFilter,
          [...this.overviewOpenDetails],
          this.overviewPeriodOpen,
          this.dashboardDayContext()
        );
      }
      const histSlot = this.root.querySelector('#history-tab-slot');
      if (histSlot) {
        histSlot.innerHTML = renderHistoryTab(
          this.history,
          this.historyFilters,
          true,
          this.periodFilter,
          this.historyPeriodOpen,
          this.editingReceiptId,
          this.selectedReceiptIds
        );
        this.bindHistoryEvents();
      }
      this.bindPeriodAndReportEvents();
      this.bindDashboardDayEvents();
      this.bindDatePickers();
    };

    this.root.querySelectorAll<HTMLButtonElement>('[data-acct-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.acctFilter as
          | 'ALL'
          | 'TRANSACTIONS'
          | 'MARGINS'
          | 'BONUSES'
          | 'LOSSES_ERRORS'
          | undefined;
        if (!key) return;
        this.overviewAcctFilter = key;
        rerenderPeriodViews();
        if (key === 'MARGINS') {
          this.root.querySelector('#margin-graph-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-period-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.dataset.periodToggle;
        if (scope === 'ov') this.overviewPeriodOpen = !this.overviewPeriodOpen;
        if (scope === 'hist') this.historyPeriodOpen = !this.historyPeriodOpen;
        rerenderPeriodViews();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-overview-detail]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.overviewDetail as OverviewDetailKey | undefined;
        if (!key) return;
        if (this.overviewOpenDetails.has(key)) this.overviewOpenDetails.delete(key);
        else this.overviewOpenDetails.add(key);
        rerenderPeriodViews();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-period-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.periodPreset as PeriodPreset | undefined;
        if (!preset) return;
        this.periodFilter.preset = preset;
        rerenderPeriodViews();
      });
    });

    this.root.querySelectorAll<HTMLInputElement>('[data-period-start]').forEach((input) => {
      input.addEventListener('change', () => {
        this.periodFilter.startDate = input.value;
        rerenderPeriodViews();
      });
    });

    this.root.querySelectorAll<HTMLInputElement>('[data-period-end]').forEach((input) => {
      input.addEventListener('change', () => {
        this.periodFilter.endDate = input.value;
        rerenderPeriodViews();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-report-export]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const fmt = btn.dataset.reportExport;
        const rows = filterRowsByPeriod(this.history, this.periodFilter);

        try {
          if (fmt === 'csv') {
            exportReportCsv(rows, this.periodFilter);
            this.showToast(`Rapport CSV exporté (${rows.length} transaction(s)).`);
          } else if (fmt === 'xml') {
            exportReportXml(rows, this.periodFilter);
            this.showToast(`Rapport XML exporté (${rows.length} transaction(s)).`);
          } else if (fmt === 'json') {
            exportReportJson(rows, this.periodFilter);
            this.showToast(`Rapport JSON exporté (${rows.length} transaction(s)).`);
          } else if (fmt === 'pdf') {
            exportReportPdf(rows, this.periodFilter);
            this.showToast(`Rapport PDF exporté (${rows.length} transaction(s)).`);
          } else if (fmt === 'png' || fmt === 'jpg' || fmt === 'webp') {
            const node = this.root.querySelector<HTMLElement>('#dashboard-export-node');
            if (!node) return;
            const imgFmt = fmt === 'jpg' ? 'jpeg' : fmt;
            await exportDashboardAsImage(node, this.periodFilter, imgFmt);
            this.showToast(`Tableau de bord exporté en ${fmt.toUpperCase()} !`);
          }
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Erreur export rapport', 'error');
        }
      });
    });
  }

  private bindHistoryEvents(): void {
    const refreshHistoryView = () => {
      const slot = this.root.querySelector('#history-tab-slot');
      if (slot) {
        slot.innerHTML = renderHistoryTab(
          this.history,
          this.historyFilters,
          true,
          this.periodFilter,
          this.historyPeriodOpen,
          this.editingReceiptId,
          this.selectedReceiptIds
        );
        this.bindHistoryEvents();
        this.bindPeriodAndReportEvents();
        this.bindDatePickers();
      }
    };

    const historySlot = this.root.querySelector<HTMLElement>('#history-tab-slot') ?? this.root;
    bindAdminBulkSelection(historySlot, { receipts: this.selectedReceiptIds }, refreshHistoryView);
    this.bindHistoryBulkActions();

    this.root.querySelector<HTMLInputElement>('#history-filter-query')?.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      this.historyFilters.query = input.value;
      const cursor = input.selectionStart;
      refreshHistoryView();
      this.keepSearchFocus('#history-filter-query', cursor);
    });
    this.root.querySelector<HTMLInputElement>('#history-filter-date')?.addEventListener('change', (e) => {
      this.historyFilters.date = (e.target as HTMLInputElement).value;
      refreshHistoryView();
    });
    this.root.querySelector<HTMLSelectElement>('#history-filter-status')?.addEventListener('change', (e) => {
      this.historyFilters.status = (e.target as HTMLSelectElement).value as ReceiptStatus | 'ALL';
      refreshHistoryView();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-history-service]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const svc = btn.dataset.historyService as ReceiptServiceType | 'ALL' | undefined;
        if (!svc) return;
        this.historyFilters.serviceType = svc;
        refreshHistoryView();
      });
    });

    this.root.querySelector('#btn-refresh-supabase')?.addEventListener('click', async () => {
      await this.refreshSupabaseData();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast('Historique Supabase actualisé.', 'info');
    });

    this.root.querySelector('#btn-export-json')?.addEventListener('click', () => {
      const json = JSON.stringify(
        { exportedAt: new Date().toISOString(), receipts: this.history },
        null,
        2
      );
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chreol-supabase-receipts-${getTodayIsoDate()}.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      this.showToast('Export JSON téléchargé.');
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-supa-reload]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.supaReload;
        if (!id) return;
        const row = await getReceiptByIdFromSupabase(id, this.settings);
        if (!row) {
          this.showToast('Reçu introuvable dans Supabase.', 'error');
          return;
        }
        const serviceType = resolveReceiptServiceType(row);
        if (serviceType === 'BAUME') {
          this.pendingBaumeSaleReload = row;
          this.activeTab = 'baume';
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast(`Vente ${row.receipt_number} rechargée dans Baumes.`, 'info');
          return;
        }
        this.form = { ...row.recipient_data.form, statusChosen: true };
        this.receiptNumber = row.receipt_number;
        this.editingExisting = true;
        this.issuedAt = new Date(row.created_at);
        this.activeTab =
          serviceType === 'SORTIES' || row.receipt_number.startsWith('SOR-') ? 'sorties' : 'facturier';
        this.showErrors = false;
        this.persistInvoiceDraft();
        this.renderShell();
        this.bindEvents();
        this.updateLiveRegions();
        this.showToast(`Reçu ${row.receipt_number} rechargé depuis Supabase.`, 'info');
      });
    });

    const handleResendChannel = async (id: string, channel: 'email' | 'telegram') => {
      try {
        const res = await invokeReceiptNotifications(id, [channel], this.settings);
        await this.refreshSupabaseData();
        this.renderShell();
        this.bindEvents();
        this.updateLiveRegions();
        if (res.errors.length > 0) {
          this.showToast(res.errors.join(' · '), 'error');
        } else {
          this.showToast(
            channel === 'email'
              ? 'Email Brevo renvoyé avec succès !'
              : 'Notification Telegram renvoyée avec succès !'
          );
        }
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Erreur renvoi', 'error');
      }
    };

    this.root.querySelectorAll<HTMLButtonElement>('[data-supa-resend-email]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.supaResendEmail;
        if (id) void handleResendChannel(id, 'email');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-supa-resend-tg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.supaResendTg;
        if (id) void handleResendChannel(id, 'telegram');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-supa-open-png]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const path = btn.dataset.supaOpenPng;
        if (!path) return;
        const url = await createSignedStorageUrl(path, this.settings);
        if (!url) {
          this.showToast('Impossible de générer le lien de visualisation.', 'error');
          return;
        }
        window.open(url, '_blank', 'noopener,noreferrer');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-supa-open-pdf]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const path = btn.dataset.supaOpenPdf;
        if (!path) return;
        const url = await createSignedStorageUrl(path, this.settings);
        if (!url) {
          this.showToast('Impossible de générer le lien signé PDF.', 'error');
          return;
        }
        window.open(url, '_blank', 'noopener,noreferrer');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-receipt-adjust]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.receiptAdjust;
        const row = this.history.find((r) => r.id === id);
        if (!row) return;

        const choice = window.prompt(
          `Écriture comptable liée à ${row.receipt_number} :\n` +
            `1 = 🚨 Erreur de transaction (perte à renvoyer)\n` +
            `2 = 📉 Perte\n` +
            `3 = 🎁 Bonus (+)\n` +
            `4 = 💹 Marge supplémentaire (+)\n\n` +
            `Entrez 1, 2, 3 ou 4 :`,
          '1'
        );
        if (!choice) return;
        const mapType: Record<string, 'ERROR' | 'LOSS' | 'BONUS' | 'MARGIN'> = {
          '1': 'ERROR',
          '2': 'LOSS',
          '3': 'BONUS',
          '4': 'MARGIN',
        };
        const adjustmentType = mapType[choice.trim()];
        if (!adjustmentType) {
          this.showToast('Choix invalide (entrez 1, 2, 3 ou 4).', 'error');
          return;
        }

        const defaultAmt =
          adjustmentType === 'ERROR' || adjustmentType === 'LOSS'
            ? String(row.actual_cost_eur ?? row.net_amount)
            : '0';
        const amtRaw = window.prompt(
          `Montant en EUR (€) pour cette écriture (${adjustmentType}) :`,
          defaultAmt
        );
        if (amtRaw === null) return;
        const adjustmentAmountEur = parseFloat(amtRaw.replace(',', '.'));
        if (!Number.isFinite(adjustmentAmountEur) || adjustmentAmountEur <= 0) {
          this.showToast('Montant invalide (doit être > 0).', 'error');
          return;
        }

        const defaultReason =
          adjustmentType === 'ERROR' ? `Erreur sur ${row.receipt_number} — renvoi effectué` : '';
        const adjustmentReason = window.prompt(
          'Motif obligatoire (min. 3 caractères) :',
          defaultReason
        );
        if (!adjustmentReason || adjustmentReason.trim().length < 3) {
          this.showToast('Motif obligatoire (minimum 3 caractères).', 'error');
          return;
        }

        try {
          const created = await createAccountingEntryInSupabase(
            {
              linkedRow: row,
              adjustmentType,
              adjustmentAmountEur,
              adjustmentReason: adjustmentReason.trim(),
              operatorName: this.form.operatorName || row.operator_name,
            },
            this.settings
          );
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast(
            `Écriture comptable ${created.receipt_number} enregistrée (${adjustmentType} : ${adjustmentAmountEur.toFixed(2)} €).`
          );
        } catch (err) {
          this.showToast(
            err instanceof Error ? err.message : 'Erreur création écriture comptable',
            'error'
          );
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-supa-delete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.supaDelete;
        const row = this.history.find((r) => r.id === id);
        if (!row || !window.confirm(`Supprimer le reçu ${row.receipt_number} de Supabase ?`)) {
          return;
        }
        try {
          await deleteReceiptFromSupabase(row, this.settings);
          await unlinkReceiptFromOrders(row.receipt_number);
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast(`Reçu ${row.receipt_number} supprimé. Les commandes liées ont été déliées.`, 'info');
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Erreur suppression', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLSelectElement>('[data-receipt-status]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const row = this.history.find((item) => item.id === sel.dataset.receiptStatus);
        if (!row) return;
        try {
          await updateReceiptStatusInSupabase(row, sel.value as typeof row.status, this.settings);
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast(`État de ${row.receipt_number} mis à jour. Rechargez pour régénérer le visuel.`);
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Erreur état facture', 'error');
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-receipt-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.receiptEdit ?? null;
        this.editingReceiptId = this.editingReceiptId === id ? null : id;
        const slot = this.root.querySelector('#history-tab-slot');
        if (slot) {
          slot.innerHTML = renderHistoryTab(
            this.history,
            this.historyFilters,
            true,
            this.periodFilter,
            this.historyPeriodOpen,
            this.editingReceiptId,
            this.selectedReceiptIds
          );
          this.bindHistoryEvents();
          this.bindPeriodAndReportEvents();
          this.bindDatePickers();
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-receipt-edit-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.editingReceiptId = null;
        const slot = this.root.querySelector('#history-tab-slot');
        if (slot) {
          slot.innerHTML = renderHistoryTab(
            this.history,
            this.historyFilters,
            true,
            this.periodFilter,
            this.historyPeriodOpen,
            this.editingReceiptId,
            this.selectedReceiptIds
          );
          this.bindHistoryEvents();
          this.bindPeriodAndReportEvents();
          this.bindDatePickers();
        }
      });
    });

    this.root.querySelectorAll<HTMLFormElement>('[data-receipt-edit-form]').forEach((form) => {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const row = this.history.find((item) => item.id === form.dataset.receiptEditForm);
        if (!row) return;
        const data = new FormData(form);
        try {
          await updateReceiptRecordInSupabase(
            row,
            {
              status: String(data.get('status') ?? row.status) as typeof row.status,
              senderName: String(data.get('senderName') ?? ''),
              senderPhone: String(data.get('senderPhone') ?? ''),
              amountEur: Number(data.get('amountEur') ?? row.amount_eur),
              operatorName: String(data.get('operatorName') ?? ''),
              operatorNote: String(data.get('operatorNote') ?? ''),
              recipientName: String(data.get('recipientName') ?? ''),
              recipientContact: String(data.get('recipientContact') ?? ''),
            },
            this.settings
          );
          this.editingReceiptId = null;
          await this.refreshSupabaseData();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast(`Facture ${row.receipt_number} mise à jour. Rechargez pour régénérer le PNG/PDF.`);
        } catch (err) {
          this.showToast(err instanceof Error ? err.message : 'Modification facture impossible', 'error');
        }
      });
    });
  }

  private bindSettingsEvents(): void {
    const bindSetting = (
      selector: string,
      handler: (el: HTMLInputElement) => void
    ) => {
      const el = this.root.querySelector<HTMLInputElement>(selector);
      if (!el) return;
      const evt = el.type === 'checkbox' ? 'change' : 'input';
      el.addEventListener(evt, () => {
        handler(el);
        saveDispatchSettings(this.settings);
      });
    };

    bindSetting('#set-supa-url', (el) => {
      this.settings.supabaseUrl = el.value;
    });
    bindSetting('#set-supa-anon', (el) => {
      this.settings.supabaseAnonKey = el.value;
    });
    bindSetting('#set-email-enabled', (el) => {
      this.settings.emailEnabled = el.checked;
    });
    bindSetting('#set-email-recipient', (el) => {
      this.settings.emailRecipient = el.value;
    });
    bindSetting('#set-tg-enabled', (el) => {
      this.settings.telegramEnabled = el.checked;
    });

    this.root.querySelector('#btn-test-supabase')?.addEventListener('click', async () => {
      try {
        await getChreolApi('/public/health');
        await this.refreshSupabaseData();
        this.refreshStatsBar();
        this.showToast('Connexion chreolempireAPI réussie !');
      } catch (err) {
        this.showToast(`Erreur API : ${err instanceof Error ? err.message : 'connexion impossible'}`, 'error');
      }
    });

    this.root.querySelector<HTMLSelectElement>('#select-project-logo')?.addEventListener('change', async (e) => {
      const key = (e.target as HTMLSelectElement).value as ProjectLogoKey;
      setSelectedProjectLogoKey(key);
      this.assets = await loadReceiptInlineAssets();
      await syncPublicEmailAssetsToSupabase(this.assets).catch(() => undefined);
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast('Logo du projet mis à jour et synchronisé pour les emails !');
    });

    this.root.querySelector('#btn-sync-email-assets')?.addEventListener('click', async () => {
      if (!this.assets) return;
      try {
        const res = await syncPublicEmailAssetsToSupabase(this.assets);
        this.showToast(
          `Images Email synchronisées : ${res.uploaded.join(', ') || 'aucune'}${
            res.skipped.length ? ` (fallback texte pour : ${res.skipped.join(', ')})` : ''
          }`
        );
      } catch (err) {
        this.showToast(
          err instanceof Error ? err.message : 'Erreur synchronisation assets email',
          'error'
        );
      }
    });

    const handleAssetUpload = (selector: string, kind: 'cachet' | 'signature' | 'b2b_logo') => {
      this.root.querySelector<HTMLInputElement>(selector)?.addEventListener('change', (e) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onloadend = async () => {
          if (typeof reader.result === 'string') {
            await saveCustomAssetBase64(kind, reader.result);
            this.assets = await loadReceiptInlineAssets();
            if (kind === 'cachet' || kind === 'signature') {
              await syncPublicEmailAssetsToSupabase(this.assets).catch(() => undefined);
            }
            this.renderShell();
            this.bindEvents();
            this.updateLiveRegions();
            const label =
              kind === 'cachet' ? 'Cachet' : kind === 'signature' ? 'Signature' : 'Logo B2B';
            this.showToast(`${label} mis à jour !`);
          }
        };
        reader.readAsDataURL(file);
      });
    };

    handleAssetUpload('#upload-cachet', 'cachet');
    handleAssetUpload('#upload-signature', 'signature');
    handleAssetUpload('#upload-b2b-logo', 'b2b_logo');

    this.root.querySelector('#reset-cachet')?.addEventListener('click', async () => {
      await saveCustomAssetBase64('cachet', null);
      this.assets = await loadReceiptInlineAssets();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast('Cachet réinitialisé.', 'info');
    });

    this.root.querySelector('#reset-signature')?.addEventListener('click', async () => {
      await saveCustomAssetBase64('signature', null);
      this.assets = await loadReceiptInlineAssets();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast('Signature réinitialisée.', 'info');
    });

    this.root.querySelector('#reset-b2b-logo')?.addEventListener('click', async () => {
      await saveCustomAssetBase64('b2b_logo', null);
      this.assets = await loadReceiptInlineAssets();
      this.renderShell();
      this.bindEvents();
      this.updateLiveRegions();
      this.showToast('Logo B2B réinitialisé.', 'info');
    });
  }

  private async handleSaveAndDispatch(sendNotifications = true): Promise<void> {
    if (this.isSaving) return;
    this.showErrors = true;
    const validation = validateReceiptForm(this.form);
    this.renderValidationErrors(validation.errors);
    if (!validation.valid) {
      this.revealFactAccErrors();
      this.showToast('Veuillez corriger les champs en rouge avant d’enregistrer.', 'error');
      return;
    }

    const node = this.root.querySelector<HTMLElement>('#receipt-export-node');
    if (!node) {
      this.showToast('Aperçu du reçu introuvable.', 'error');
      return;
    }

    this.isSaving = true;
    try {
      const breakdown = this.getBreakdown();
      const recipientDisplayName = getRecipientDisplayName(this.form);
      const controlCode = this.getControlCode();

      let duplicateNote: string | null = this.pendingDuplicateNote;
      const recipientPhoneOrId =
        this.form.channel === 'mobile_money'
          ? this.form.mmRecipientPhone
          : this.form.channel === 'paypal'
            ? this.form.ppIdentifierValue
            : this.form.virIban;

      const dup = !this.editingExisting
        ? await findRecentDuplicate(
            {
              currentReceiptNumber: this.receiptNumber,
              recipientName: recipientDisplayName,
              recipientPhoneOrId,
              senderPhone: this.form.senderPhone,
            },
            this.settings
          )
        : null;
      if (dup) {
        const resolution = await promptDuplicateJustification(dup);
        if (!resolution) {
          this.showToast('Enregistrement annulé.', 'info');
          this.isSaving = false;
          return;
        }
        if (resolution.action === 'proceed') {
          duplicateNote = resolution.note;
        } else if (resolution.action === 'delete') {
          await deleteReceiptFromSupabase(dup.existing, this.settings);
          duplicateNote = `Facture ${dup.existing.receipt_number} supprimée — ${resolution.note}`;
        } else {
          this.form = { ...dup.existing.recipient_data.form, statusChosen: true };
          this.receiptNumber = dup.existing.receipt_number;
          this.editingExisting = true;
          this.pendingDuplicateNote = resolution.note;
          this.issuedAt = new Date(dup.existing.created_at);
          this.isSaving = false;
          this.activeTab =
            dup.existing.service_type === 'SORTIES' || dup.existing.receipt_number.startsWith('SOR-')
              ? 'sorties'
              : 'facturier';
          this.persistInvoiceDraft();
          this.renderShell();
          this.bindEvents();
          this.updateLiveRegions();
          this.showToast(
            `Facture ${dup.existing.receipt_number} ouverte pour modification (note enregistrée).`,
            'info'
          );
          return;
        }
      }

      const { pngDataUrl, pdfDataUrl } = await captureReceiptDataUrls(node);

      // Cache local de secours (IndexedDB)
      const backupRecord: SavedReceiptRecord = {
        receiptNumber: this.receiptNumber,
        issuedAtIso: this.issuedAt.toISOString(),
        controlCode,
        form: { ...this.form },
        breakdown,
        recipientDisplayName,
        pngDataUrl,
        pdfDataUrl,
        emailStatus: 'pending',
        telegramStatus: 'pending',
        updatedAtIso: new Date().toISOString(),
      };
      await saveReceiptRecord(backupRecord).catch(() => undefined);

      // 1. Upload Storage privé + Insertion Supabase
      const savedRow = await saveReceiptToSupabase(
        {
          receiptNumber: this.receiptNumber,
          issuedAt: this.issuedAt,
          controlCode,
          serviceType: this.isSortiesMode() ? 'SORTIES' : undefined,
          duplicateNote,
          form: this.form,
          breakdown,
          recipientDisplayName,
          pngDataUrl,
          pdfDataUrl,
        },
        this.settings
      );

      await rememberInvoiceContacts(this.form).catch(() => undefined);
      if (this.form.transactionNumber?.trim()) {
        await linkPublicOrderToReceipt(this.form.transactionNumber, this.receiptNumber).catch(
          () => undefined
        );
      }

      // 2. Appel Edge Function (Brevo + Telegram) si demandé
      const channels: Array<'email' | 'telegram'> = [];
      if (sendNotifications) {
        if (this.settings.emailEnabled) channels.push('email');
        if (this.settings.telegramEnabled) channels.push('telegram');
      }

      const dispatchRes =
        channels.length > 0
          ? await invokeReceiptNotifications(savedRow.id, channels, this.settings)
          : { emailSent: false, telegramSent: false, errors: [] };

      // 3. Incrémentation automatique du compteur pour la prochaine facture
      const generatedNumber = this.receiptNumber;
      this.pendingDuplicateNote = null;
      this.isCurrentReceiptSaved = true;
      this.hasUnsavedEdits = false;
      this.editingExisting = false;
      this.issuedAt = new Date();

      // 4. Rafraîchissement des compteurs COUNT, historique Supabase & numéro affiché (+1 garanti)
      await this.refreshSupabaseData('history');
      if (!this.history.some((row) => row.receipt_number === savedRow.receipt_number)) {
        this.history = [savedRow, ...this.history];
      } else {
        this.history = [
          savedRow,
          ...this.history.filter(
            (row) => row.id !== savedRow.id && row.receipt_number !== savedRow.receipt_number
          ),
        ];
      }
      this.receiptNumber = this.isSortiesMode()
        ? nextSortieNumberFromSaved(
            this.history.map((row) => row.receipt_number),
            this.issuedAt
          )
        : nextReceiptNumberFromSaved(
            this.history.map((row) => row.receipt_number),
            this.issuedAt
          );
      this.refreshStatsBar();
      const histTabBtn = this.root.querySelector('[data-admin-tab="history"]');
      if (histTabBtn) histTabBtn.textContent = `📚 Historique Supabase (${this.history.length})`;
      this.updateLiveRegions();

      const cashReminder = getLastCashReminder();
      if (cashReminder && !cashReminder.applied) {
        this.cashCountReminder = { receiptNumber: cashReminder.receiptNumber, reason: cashReminder.reason };
        this.renderShell();
        this.bindEvents();
        this.updateLiveRegions();
      } else {
        const cashSnap = getCashDaySnapshot();
        if (!cashSnap.persistedRemote) {
          this.showToast(
            `Facture enregistrée. La caisse n’est pas encore en ligne : appliquez ${'024_cash_ledger.sql'}.`,
            'info'
          );
        }
      }

      if (dispatchRes.errors.length > 0) {
        this.showToast(
          `Reçu ${generatedNumber} enregistré (compteur → ${this.receiptNumber}), erreur d'envoi : ${dispatchRes.errors.join(' · ')}`,
          'error'
        );
      } else {
        this.showToast(
          `Reçu ${generatedNumber} enregistré & notifié (Email + Telegram) ! Prochain : ${this.receiptNumber}`
        );
      }
    } catch (err) {
      this.showToast(
        err instanceof Error ? err.message : 'Erreur lors de la sauvegarde Supabase.',
        'error'
      );
    } finally {
      this.isSaving = false;
    }
  }

  private async handleExport(mode: 'png' | 'jpg' | 'webp' | 'pdf' | 'copy' | 'whatsapp'): Promise<void> {
    this.showErrors = true;
    const validation = validateReceiptForm(this.form);
    this.renderValidationErrors(validation.errors);
    if (!validation.valid) {
      this.revealFactAccErrors();
      this.showToast('Veuillez corriger les champs en rouge avant d’exporter.', 'error');
      return;
    }

    const node = this.root.querySelector<HTMLElement>('#receipt-export-node');
    if (!node) {
      this.showToast('Aperçu du reçu introuvable.', 'error');
      return;
    }

    const recipientSeg = sanitizeFilenameSegment(getRecipientDisplayName(this.form));

    try {
      if (mode === 'png' || mode === 'jpg' || mode === 'webp') {
        const format = mode === 'jpg' ? 'jpeg' : mode;
        const { ext } = await exportReceiptAsImage(node, this.receiptNumber, recipientSeg, format);
        await this.handleSaveAndDispatch(false);
        this.showToast(
          `${ext.toUpperCase()} téléchargé et facture sauvegardée : ${this.receiptNumber}_${recipientSeg}.${ext}`
        );
      } else if (mode === 'pdf') {
        await exportReceiptAsPdf(node, this.receiptNumber, recipientSeg);
        await this.handleSaveAndDispatch(false);
        this.showToast(`PDF téléchargé et facture sauvegardée : ${this.receiptNumber}_${recipientSeg}.pdf`);
      } else if (mode === 'copy') {
        await copyReceiptImageToClipboard(node);
        await this.handleSaveAndDispatch(false);
        this.showToast('Image copiée & facture sauvegardée — collez-la dans WhatsApp !');
      } else if (mode === 'whatsapp') {
        const result = await shareReceiptOnWhatsApp(node, {
          receiptNumber: this.receiptNumber,
          recipientFilenameSegment: recipientSeg,
          senderPhone: this.form.senderPhone,
          controlCode: this.getControlCode(),
        });
        await this.handleSaveAndDispatch(true);
        this.showToast(
          result === 'shared'
            ? 'Reçu partagé, sauvegardé et notifié !'
            : 'PDF téléchargé, WhatsApp ouvert, reçu sauvegardé et notifié !'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur inconnue lors de l’export.';
      this.showToast(msg, 'error');
    }
  }

  private renderValidationErrors(errors: Record<string, string>): void {
    this.root.querySelectorAll<HTMLElement>('[data-error]').forEach((el) => {
      const key = el.dataset.error ?? '';
      const message = this.showErrors ? errors[key] : undefined;
      if (message) {
        el.textContent = message;
        el.classList.remove('hidden');
      } else {
        el.textContent = '';
        el.classList.add('hidden');
      }
    });
  }

  /** Envoi Mobile Money : le numéro fixe le pays et l'opérateur du bénéficiaire. */
  private syncMobileMoneyFromPhone(rawPhone: string): void {
    const country = this.root.querySelector<HTMLSelectElement>('#field-mm-country');
    const operator = this.root.querySelector<HTMLSelectElement>('#field-mm-operator');
    const hint = this.root.querySelector<HTMLElement>('#mm-phone-detect');
    applyNetworkToSelects(rawPhone, country, operator, hint, 'mm');
    if (country?.value) {
      this.form.mmCountry = country.value;
      this.root.querySelector('#mm-custom-country-box')?.classList.toggle('hidden', country.value !== 'Autre');
    }
    if (operator?.value) {
      this.form.mmOperator = operator.value as MobileMoneyOperator;
      const img = this.root.querySelector<HTMLImageElement>('#mm-operator-logo-preview');
      if (img && this.assets) img.src = this.assets.operatorLogos[this.form.mmOperator] ?? this.assets.logoDataUrl;
    }
  }

  private updateLiveRegions(): void {
    const numEl = this.root.querySelector('#header-receipt-num');
    if (numEl) numEl.textContent = this.receiptNumber;
    const sideProgress = this.root.querySelector('#sidebar-progress');
    if (sideProgress) sideProgress.innerHTML = this.renderFillProgress();
    const dock = this.root.querySelector('#invoice-progress-dock');
    if (dock) dock.innerHTML = this.renderInvoiceProgressDock();

    this.root.querySelectorAll<HTMLButtonElement>('.channel-tab').forEach((btn) => {
      const isActive = btn.dataset.channel === this.form.channel;
      btn.className = `channel-tab flex items-center justify-center gap-2 py-2.5 px-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
        isActive
          ? 'bg-[#C4A46A] text-[#100E0B] border-[#C4A46A] shadow'
          : 'bg-[#100E0B] text-[#B5AD9F] border-[#C4A46A]/30 hover:border-[#C4A46A]/70'
      }`;
    });

    const opLogoEl = this.root.querySelector<HTMLImageElement>('#mm-operator-logo-preview');
    if (opLogoEl && this.assets) {
      opLogoEl.src = this.assets.operatorLogos[this.form.mmOperator] ?? this.assets.logoDataUrl;
      opLogoEl.alt = this.form.mmOperator;
    }

    (['mobile_money', 'virement', 'paypal'] as ReceiptChannel[]).forEach((ch) => {
      const box = this.root.querySelector<HTMLElement>(`#fields-${ch}`);
      if (box) box.classList.toggle('hidden', this.form.channel !== ch);
    });

    const commBox = this.root.querySelector<HTMLElement>('#custom-commission-box');
    if (commBox) commBox.classList.toggle('hidden', !this.form.commissionManual);

    if (this.showErrors) {
      this.renderValidationErrors(validateReceiptForm(this.form).errors);
    }

    const breakdown = this.getBreakdown();
    const cardSlot = this.root.querySelector('#commission-card-slot');
    if (cardSlot) {
      cardSlot.innerHTML = renderCommissionCard(breakdown, this.form.channel, this.form.actualCostEur, this.isSortiesMode());
    }

    const previewSlot = this.root.querySelector('#receipt-preview-slot');
    if (previewSlot && this.assets) {
      previewSlot.innerHTML = renderReceiptPreview({
        form: this.form,
        breakdown,
        receiptNumber: this.receiptNumber,
        controlCode: this.getControlCode(),
        issuedAt: this.issuedAt,
        assets: this.assets,
        sortie: this.isSortiesMode(),
      });
      this.applyResponsivePreviewScale();
    }
  }
}
