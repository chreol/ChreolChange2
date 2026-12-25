export type ServiceCategory = 'ENVOI' | 'RETRAIT' | 'PAYPAL' | 'VIREMENT_B2B' | 'AUTRE';

export type ServiceKey =
  | 'MOBILE_MONEY_ORANGE'
  | 'MOBILE_MONEY_MTN'
  | 'RETRAIT_MOBILE_MONEY_MTN'
  | 'RETRAIT_MOBILE_MONEY_ORANGE'
  | 'RETRAIT'
  | 'PAYPAL'
  | 'VIREMENT_B2B'
  | 'AUTRE';

export type AmountCurrency = 'EUR' | 'FCFA' | 'OTHER';

export interface ServiceInfo {
  key: ServiceKey;
  label: string;
  category: ServiceCategory;
  icon: string;
  amountCurrency: AmountCurrency;
}

export interface StatusStyle {
  label: string;
  bg: string;
  text: string;
  border: string;
}

export interface OrderInput {
  order_number: string;
  client_name: string;
  client_phone: string;
  client_email?: string | null;
  direction?: string | null;
  service_type: string;
  country?: string | null;
  operator_name?: string | null;
  beneficiary_name?: string | null;
  beneficiary_contact?: string | null;
  amount_sent: number;
  currency_sent: string;
  commission_eur: number;
  net_receive: number;
  currency_receive: string;
  status: string;
  notes?: string | null;
}

export interface OrderContext {
  numero: string;
  statut_code: string;
  statut_lib: string;
  statut_style: StatusStyle;
  client_nom: string;
  client_tel: string;
  service_key: ServiceKey;
  service_lib: string;
  service_categorie: ServiceCategory;
  service_icone: string;
  beneficiaire_nom: string;
  beneficiaire_tel: string;
  montant_eur: string;
  commission_eur: string;
  net_fcfa: string;
  montant_envoye_lib: string;
  commission_lib: string;
  net_recevoir_lib: string;
  tracking_url: string;
  coherence_warning: string | null;
  notes: string;
}

export const SERVICE_CATALOG: Record<Exclude<ServiceKey, 'AUTRE'>, ServiceInfo> = {
  MOBILE_MONEY_ORANGE: {
    key: 'MOBILE_MONEY_ORANGE',
    label: 'Mobile Money (Orange)',
    category: 'ENVOI',
    icon: '📱',
    amountCurrency: 'EUR',
  },
  MOBILE_MONEY_MTN: {
    key: 'MOBILE_MONEY_MTN',
    label: 'Mobile Money (MTN)',
    category: 'ENVOI',
    icon: '📱',
    amountCurrency: 'EUR',
  },
  RETRAIT_MOBILE_MONEY_MTN: {
    key: 'RETRAIT_MOBILE_MONEY_MTN',
    label: 'Retrait Mobile Money (MTN)',
    category: 'RETRAIT',
    icon: '📲',
    amountCurrency: 'FCFA',
  },
  RETRAIT_MOBILE_MONEY_ORANGE: {
    key: 'RETRAIT_MOBILE_MONEY_ORANGE',
    label: 'Retrait Mobile Money (Orange)',
    category: 'RETRAIT',
    icon: '📲',
    amountCurrency: 'FCFA',
  },
  RETRAIT: {
    key: 'RETRAIT',
    label: 'Retrait',
    category: 'RETRAIT',
    icon: '📲',
    amountCurrency: 'FCFA',
  },
  PAYPAL: {
    key: 'PAYPAL',
    label: 'PayPal',
    category: 'PAYPAL',
    icon: '🅿️',
    amountCurrency: 'EUR',
  },
  VIREMENT_B2B: {
    key: 'VIREMENT_B2B',
    label: 'Virement B2B',
    category: 'VIREMENT_B2B',
    icon: '🏦',
    amountCurrency: 'EUR',
  },
};

export const STATUS_MAP: Record<string, StatusStyle> = {
  EN_ATTENTE: {
    label: 'EN ATTENTE DE VALIDATION',
    bg: '#EEF2F6',
    text: '#333F48',
    border: '#B8C4CE',
  },
  VALIDE: {
    label: 'VALIDÉE',
    bg: '#D1FAE5',
    text: '#065F46',
    border: '#10B981',
  },
  REJETE: {
    label: 'REJETÉE',
    bg: '#FEE2E2',
    text: '#991B1B',
    border: '#EF4444',
  },
  TERMINE: {
    label: 'TERMINÉE',
    bg: '#D1FAE5',
    text: '#065F46',
    border: '#10B981',
  },
  // Statuts historiques présents en base Supabase
  ENCAISSE: {
    label: 'ENCAISSÉ — EN ATTENTE D’ENVOI',
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#C59A4A',
  },
  EN_COURS: {
    label: 'EN COURS DE TRAITEMENT',
    bg: '#DBEAFE',
    text: '#1E40AF',
    border: '#3B82F6',
  },
  ENVOYE: {
    label: 'ENVOYÉ AU BÉNÉFICIAIRE',
    bg: '#D1FAE5',
    text: '#065F46',
    border: '#10B981',
  },
  PAYE: {
    label: 'PAYÉ — DÉCAISSÉ AU CLIENT',
    bg: '#D1FAE5',
    text: '#065F46',
    border: '#10B981',
  },
  ANNULE: {
    label: 'ANNULÉE',
    bg: '#FEE2E2',
    text: '#991B1B',
    border: '#EF4444',
  },
};

export function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeToken(value: string): string {
  return value
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Normalise une clé de service brute (et un opérateur éventuel) vers la taxonomie métier.
 * Ne lève jamais d'exception : retourne AUTRE avec warning si la clé est inconnue.
 */
export function formatService(raw: string, operatorName?: string | null): ServiceInfo {
  const rawTrimmed = (raw ?? '').trim();
  const opNorm = normalizeToken(operatorName ?? '');
  const combined = opNorm && !normalizeToken(rawTrimmed).includes(opNorm)
    ? `${rawTrimmed} ${operatorName}`
    : rawTrimmed;
  const norm = normalizeToken(combined);
  const baseNorm = normalizeToken(rawTrimmed);

  // Cas Mobile Money Orange / MTN (y compris les anciens libellés erronés "VIREMENT (Orange)" / "VIREMENT (MTN)")
  if (
    norm === 'MOBILE_MONEY_ORANGE' ||
    norm === 'VIREMENT_ORANGE' ||
    norm === 'MM_ENVOI_ORANGE' ||
    (baseNorm === 'VIREMENT' && opNorm.includes('ORANGE')) ||
    (baseNorm === 'MM_ENVOI' && opNorm.includes('ORANGE'))
  ) {
    return SERVICE_CATALOG.MOBILE_MONEY_ORANGE;
  }

  if (
    norm === 'MOBILE_MONEY_MTN' ||
    norm === 'VIREMENT_MTN' ||
    norm === 'MM_ENVOI_MTN' ||
    (baseNorm === 'VIREMENT' && opNorm.includes('MTN')) ||
    (baseNorm === 'MM_ENVOI' && opNorm.includes('MTN'))
  ) {
    return SERVICE_CATALOG.MOBILE_MONEY_MTN;
  }

  if (
    norm === 'RETRAIT_MOBILE_MONEY_MTN' ||
    norm === 'RETRAIT_MTN' ||
    (baseNorm === 'MM_RETRAIT' && opNorm.includes('MTN'))
  ) {
    return SERVICE_CATALOG.RETRAIT_MOBILE_MONEY_MTN;
  }

  if (
    norm === 'RETRAIT_MOBILE_MONEY_ORANGE' ||
    norm === 'RETRAIT_ORANGE' ||
    (baseNorm === 'MM_RETRAIT' && opNorm.includes('ORANGE'))
  ) {
    return SERVICE_CATALOG.RETRAIT_MOBILE_MONEY_ORANGE;
  }

  if (baseNorm === 'RETRAIT' || baseNorm === 'MM_RETRAIT') {
    return SERVICE_CATALOG.RETRAIT;
  }

  if (baseNorm === 'PAYPAL') {
    return SERVICE_CATALOG.PAYPAL;
  }

  if (
    baseNorm === 'VIREMENT_B2B' ||
    baseNorm === 'B2B' ||
    (baseNorm === 'VIREMENT' && (opNorm.includes('B2B') || !opNorm))
  ) {
    return SERVICE_CATALOG.VIREMENT_B2B;
  }

  if (baseNorm === 'MM_ENVOI') {
    const label = operatorName?.trim()
      ? `Mobile Money (${operatorName.trim()})`
      : 'Mobile Money';
    return {
      key: 'MOBILE_MONEY_ORANGE',
      label,
      category: 'ENVOI',
      icon: '📱',
      amountCurrency: 'EUR',
    };
  }

  console.warn(`[taxonomy] Service inconnu "${rawTrimmed}" (operator="${operatorName ?? ''}") -> fallback AUTRE`);
  return {
    key: 'AUTRE',
    label: rawTrimmed || 'Autre service',
    category: 'AUTRE',
    icon: '🔹',
    amountCurrency: 'OTHER',
  };
}

export function formatStatus(raw: string): StatusStyle {
  const key = normalizeToken(raw ?? '');
  return STATUS_MAP[key] ?? STATUS_MAP.EN_ATTENTE;
}

export function formatSpaceThousands(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '-' : '';
  const digits = Math.abs(rounded).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${digits}`;
}

export function formatEur(amount: number): string {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '0 EUR';
  if (Number.isInteger(num)) {
    return `${formatSpaceThousands(num)} EUR`;
  }
  const fixed = num.toFixed(2).replace(/\.00$/, '');
  const [intPart, decPart] = fixed.split('.');
  const formattedInt = formatSpaceThousands(Number(intPart));
  return decPart ? `${formattedInt}.${decPart} EUR` : `${formattedInt} EUR`;
}

export function formatCommissionEur(amount: number): string {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '0.00 €';
  return `${num.toFixed(2)} €`;
}

export function formatFcfa(amount: number): string {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '0 FCFA';
  return `${formatSpaceThousands(num)} FCFA`;
}

export function formatAmountByCurrency(amount: number, currency: string): string {
  const cur = (currency ?? '').trim().toUpperCase();
  if (cur === 'FCFA' || cur === 'XAF' || cur === 'XOF') {
    return formatFcfa(amount);
  }
  if (cur === 'EUR' || cur === '€') {
    return formatEur(amount);
  }
  return `${formatSpaceThousands(Number(amount) || 0)} ${cur || ''}`.trim();
}

export function buildTrackingUrl(orderNumber: string): string {
  return `https://send.chreolempire.com/client?order=${encodeURIComponent(orderNumber)}`;
}

/**
 * Construit le contexte normalisé unique utilisé par les deux canaux (Email HTML & Telegram).
 */
export function buildOrderContext(order: OrderInput): OrderContext {
  const service = formatService(order.service_type, order.operator_name);
  const statusStyle = formatStatus(order.status);

  const amountSent = Number(order.amount_sent) || 0;
  const commissionEur = Number(order.commission_eur) || 0;
  const netReceive = Number(order.net_receive) || 0;

  let coherenceWarning: string | null = null;
  if (
    order.currency_sent?.toUpperCase() === 'EUR' &&
    (order.currency_receive?.toUpperCase() === 'FCFA' || order.currency_receive?.toUpperCase() === 'XAF') &&
    amountSent > 0
  ) {
    const expectedAfterCommission = Math.round((amountSent - commissionEur) * 650);
    const expectedGross = Math.round(amountSent * 650);
    if (
      Math.abs(netReceive - expectedAfterCommission) > 650 &&
      Math.abs(netReceive - expectedGross) > 650
    ) {
      coherenceWarning = `Incohérence détectée sur ${order.order_number}: net_receive=${netReceive} FCFA pour amount_sent=${amountSent} EUR, commission=${commissionEur} EUR`;
      console.warn(`[taxonomy] ${coherenceWarning}`);
    }
  }

  const montantEnvoyeLib = formatAmountByCurrency(amountSent, order.currency_sent);
  const commissionLib =
    service.category === 'RETRAIT' && order.currency_sent?.toUpperCase() === 'FCFA'
      ? formatFcfa(commissionEur)
      : formatCommissionEur(commissionEur);
  const netRecevoirLib = formatAmountByCurrency(netReceive, order.currency_receive);

  return {
    numero: order.order_number,
    statut_code: normalizeToken(order.status),
    statut_lib: statusStyle.label,
    statut_style: statusStyle,
    client_nom: order.client_name,
    client_tel: order.client_phone,
    service_key: service.key,
    service_lib: service.label,
    service_categorie: service.category,
    service_icone: service.icon,
    beneficiaire_nom: order.beneficiary_name?.trim() || '—',
    beneficiaire_tel: order.beneficiary_contact?.trim() || '',
    montant_eur: formatEur(amountSent),
    commission_eur: formatCommissionEur(commissionEur),
    net_fcfa: formatFcfa(netReceive),
    montant_envoye_lib: montantEnvoyeLib,
    commission_lib: commissionLib,
    net_recevoir_lib: netRecevoirLib,
    tracking_url: buildTrackingUrl(order.order_number),
    coherence_warning: coherenceWarning,
    notes: order.notes?.trim() || '',
  };
}
