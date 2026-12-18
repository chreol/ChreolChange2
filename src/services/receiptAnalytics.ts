import type { ReceiptServiceType, SupabaseReceiptRow } from '@/types/receipt';

export interface ServiceFinancialSummary {
  serviceType: ReceiptServiceType;
  label: string;
  shortLabel: string;
  color: string;
  count: number;
  grossEur: number;
  commissionEur: number;
  netEur: number;
}

export interface FinancialReport {
  byService: ServiceFinancialSummary[];
  totals: {
    count: number;
    grossEur: number;
    commissionEur: number;
    netEur: number;
  };
}

export function resolveReceiptServiceType(row: SupabaseReceiptRow): ReceiptServiceType {
  if (row.service_type) return row.service_type;
  if (row.receipt_number.startsWith('RET-')) return 'MM_RETRAIT';
  if (row.receipt_number.startsWith('B2B-')) return 'B2B';
  if (row.canal === 'paypal') return 'PAYPAL';
  if (row.canal === 'virement') return 'VIREMENT';
  return 'MM_ENVOI';
}

const SERVICE_META: Array<{
  type: ReceiptServiceType;
  label: string;
  shortLabel: string;
  color: string;
}> = [
  {
    type: 'MM_ENVOI',
    label: 'A. Envoi Mobile Money',
    shortLabel: 'Envoi MM',
    color: '#F59E0B',
  },
  {
    type: 'MM_RETRAIT',
    label: 'B. Retrait Mobile Money',
    shortLabel: 'Retrait MM',
    color: '#10B981',
  },
  {
    type: 'PAYPAL',
    label: 'C. PayPal',
    shortLabel: 'PayPal',
    color: '#A855F7',
  },
  {
    type: 'B2B',
    label: 'D. B2B Corporate',
    shortLabel: 'B2B',
    color: '#E4E4E7',
  },
  {
    type: 'VIREMENT',
    label: 'E. Virement Bancaire',
    shortLabel: 'Virement',
    color: '#3B82F6',
  },
];

export function computeFinancialReport(rows: SupabaseReceiptRow[]): FinancialReport {
  const map = new Map<ReceiptServiceType, ServiceFinancialSummary>();

  for (const meta of SERVICE_META) {
    map.set(meta.type, {
      serviceType: meta.type,
      label: meta.label,
      shortLabel: meta.shortLabel,
      color: meta.color,
      count: 0,
      grossEur: 0,
      commissionEur: 0,
      netEur: 0,
    });
  }

  let totalCount = 0;
  let totalGross = 0;
  let totalCommission = 0;
  let totalNet = 0;

  for (const row of rows) {
    if (row.status === 'ANNULE') continue;
    const st = resolveReceiptServiceType(row);
    const bucket = map.get(st);
    if (!bucket) continue;

    const gross = Number(row.amount_eur) || 0;
    const comm = Number(row.commission) || 0;
    const net = Number(row.net_amount) || 0;

    bucket.count += 1;
    bucket.grossEur = Number((bucket.grossEur + gross).toFixed(2));
    bucket.commissionEur = Number((bucket.commissionEur + comm).toFixed(2));
    bucket.netEur = Number((bucket.netEur + net).toFixed(2));

    totalCount += 1;
    totalGross += gross;
    totalCommission += comm;
    totalNet += net;
  }

  return {
    byService: SERVICE_META.map((m) => map.get(m.type)!),
    totals: {
      count: totalCount,
      grossEur: Number(totalGross.toFixed(2)),
      commissionEur: Number(totalCommission.toFixed(2)),
      netEur: Number(totalNet.toFixed(2)),
    },
  };
}
