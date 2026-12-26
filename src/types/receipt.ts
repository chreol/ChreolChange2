export type ReceiptChannel = 'mobile_money' | 'virement' | 'paypal';

export type ReceiptServiceType =
  | 'MM_ENVOI'
  | 'MM_RETRAIT'
  | 'VIREMENT'
  | 'PAYPAL'
  | 'B2B'
  | 'SORTIES'
  | 'BAUME';

export type AccountingAdjustmentType = 'NONE' | 'MARGIN' | 'BONUS' | 'LOSS' | 'ERROR';

export type ReceiptStatus = 'ENCAISSE' | 'EN_COURS' | 'ENVOYE' | 'PAYE' | 'ANNULE';

export type PayPalIdentifierType = 'email' | 'phone' | 'paypal_me' | 'direct_link';

export type MobileMoneyOperator =
  | 'Orange Money'
  | 'MTN Mobile Money'
  | 'Wave'
  | 'Moov Money'
  | 'Airtel Money'
  | 'Autre';

export type DispatchChannelStatus = 'pending' | 'sent' | 'failed' | 'skipped';

export interface ReceiptFormData {
  // Champs communs
  senderName: string;
  senderPhone: string;
  executingService: string; // Éditable, défaut "Chreol Empire Transfert"
  transactionNumber?: string; // Numéro de transaction / référence externe
  issuingBank?: string; // Banque ou établissement émetteur
  amountEur: number;
  feesIncludedMode?: boolean; // Si true: tranches calculées par pas de (100 + frais), ex: 103€, 515€, 1030€
  inputCurrency?: 'EUR' | 'FCFA';
  amountInputValue?: number;
  status: ReceiptStatus;
  /** false tant que l'opérateur n'a pas choisi l'état du reçu. */
  statusChosen?: boolean;
  operatorName: string;
  channel: ReceiptChannel;

  // Commission
  commissionManual: boolean;
  manualCommissionEur: number;
  commissionReason: string;

  // Mobile Money
  mmCountry: string;
  mmCustomCountry?: string;
  mmRecipientName: string;
  mmRecipientPhone: string;
  mmOperator: MobileMoneyOperator;
  exchangeRate: number;

  // Virement Bancaire
  virRecipientName: string;
  virIban: string;
  virBic: string;
  virBankName: string;

  // PayPal
  ppRecipientName: string;
  ppIdentifierType: PayPalIdentifierType;
  ppIdentifierValue: string;

  // Particularité / Note opérateur & personnalisation texte reçu
  operatorNote?: string;
  receiptHeaderTitle?: string;
  customFooterText?: string;
  /** false : masquer signature opérateur et cachet. Absent / true : affichage actuel. */
  showSignaturesAndStamp?: boolean;

  // Comptabilité interne (jamais affiché sur le reçu client)
  actualCostEur?: number | null;
  adjustmentType?: AccountingAdjustmentType;
  adjustmentAmountEur?: number;
  adjustmentReason?: string;
  linkedReceiptNumber?: string;
  /** Caisse ou canal de la source des fonds. */
  cashBox?: string;
  /** Montant réellement reçu, ou montant déduit pour un retrait / une sortie. */
  cashReceivedEur?: number;
}

export interface CommissionBreakdown {
  amountEur: number;
  tranches: number;
  baseFeePerTranche: number;
  calculatedCommission: number;
  appliedCommission: number;
  commissionManual: boolean;
  commissionReason: string;
  netAmountEur: number;
  exchangeRate: number;
  netAmountFcfa: number | null;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export interface ReceiptStatusMeta {
  code: ReceiptStatus;
  shortLabel: string;
  badgeLabel: string;
  footerMessage: string;
  bgColor: string;
  textColor: string;
  borderColor: string;
}

export interface ReceiptRecipientPayload {
  form: ReceiptFormData;
  breakdown: CommissionBreakdown;
  recipientDisplayName: string;
}

export interface SupabaseReceiptRow {
  id: string;
  receipt_number: string;
  status: ReceiptStatus;
  service_executant: string;
  service_type?: ReceiptServiceType | null;
  duplicate_note?: string | null;
  canal: ReceiptChannel;
  amount_eur: number;
  commission: number;
  net_amount: number;
  net_amount_fcfa: number | null;
  actual_cost_eur?: number | null;
  margin_eur?: number | null;
  adjustment_type?: AccountingAdjustmentType | null;
  adjustment_amount_eur?: number | null;
  adjustment_reason?: string | null;
  linked_receipt_number?: string | null;
  is_accounting_only?: boolean | null;
  recipient_data: ReceiptRecipientPayload;
  sender_name: string | null;
  sender_phone: string;
  operator_name: string;
  control_code: string;
  pdf_url: string | null;
  png_url: string | null;
  email_sent_at: string | null;
  telegram_sent_at: string | null;
  last_error: string | null;
  created_at: string;
}

export interface SavedReceiptRecord {
  id?: string;
  receiptNumber: string;
  issuedAtIso: string;
  controlCode: string;
  form: ReceiptFormData;
  breakdown: CommissionBreakdown;
  recipientDisplayName: string;
  pngDataUrl: string;
  pdfDataUrl: string;
  emailStatus: DispatchChannelStatus;
  telegramStatus: DispatchChannelStatus;
  lastError?: string;
  updatedAtIso: string;
}

export interface DispatchSettings {
  supabaseUrl: string;
  supabaseAnonKey: string;
  emailEnabled: boolean;
  emailRecipient: string;
  telegramEnabled: boolean;
}

export interface ReceiptStats {
  totalFactures: number;
  totalEnvoyees: number;
  totalEmailEnvoyes: number;
  totalTelegramEnvoyes: number;
  todayCount: number;
  parJour: Record<string, number>;
}
