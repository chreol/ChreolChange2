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
  marginEur: number;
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
  if (row.receipt_number.startsWith('SOR-')) return 'SORTIES';
  if (row.receipt_number.startsWith('BAU-')) return 'BAUME';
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
    color: '#FDE047',
  },
  {
    type: 'MM_RETRAIT',
    label: 'B. Retrait Mobile Money',
    shortLabel: 'Retrait MM',
    color: '#4ADE80',
  },
  {
    type: 'PAYPAL',
    label: 'C. PayPal',
    shortLabel: 'PayPal',
    color: '#7DD3FC',
  },
  {
    type: 'B2B',
    label: 'D. B2B Corporate',
    shortLabel: 'B2B',
    color: '#FFF8E7',
  },
  {
    type: 'VIREMENT',
    label: 'E. Virement Bancaire',
    shortLabel: 'Virement',
    color: '#FFB347',
  },
  {
    type: 'SORTIES',
    label: 'F. Sorties',
    shortLabel: 'Sorties',
    color: '#FF8A80',
  },
  {
    type: 'BAUME',
    label: 'G. Baumes',
    shortLabel: 'Baume',
    color: '#F0ABFC',
  },
];

export function commissionDeltaForRow(row: SupabaseReceiptRow): number {
  const type = resolveReceiptServiceType(row);
  if (type === 'SORTIES') return -(Number(row.amount_eur) || 0);
  if (type === 'BAUME') return Number(row.amount_eur) || 0;
  return Number(row.commission) || 0;
}

export type AccountingFilterKey = 'TRANSACTIONS' | 'MARGINS' | 'BONUSES' | 'LOSSES_ERRORS';

export interface AccountingSummary {
  transactionsCount: number;
  commissionsTotalEur: number;
  marginsCount: number;
  marginsTotalEur: number;
  bonusesCount: number;
  bonusesTotalEur: number;
  lossesCount: number;
  lossesTotalEur: number;
  errorsCount: number;
  errorsTotalEur: number;
  lossesAndErrorsCount: number;
  lossesAndErrorsTotalEur: number;
  netProfitEur: number;
}

export interface AccountingAdjustmentGraphSlice {
  key: 'BONUS' | 'LOSS' | 'ERROR';
  label: string;
  value: number;
  signedEur: number;
  color: string;
}

export interface AccountingAdjustmentGraph {
  slices: AccountingAdjustmentGraphSlice[];
  netEur: number;
}

/** Séries du graphe d’ajustements : bonus, pertes et erreurs, avec le net bonus − pertes − erreurs. */
export function buildAccountingAdjustmentGraph(summary: AccountingSummary): AccountingAdjustmentGraph {
  const slices: AccountingAdjustmentGraphSlice[] = [
    {
      key: 'BONUS',
      label: 'Bonus',
      value: Math.max(0, summary.bonusesTotalEur),
      signedEur: summary.bonusesTotalEur,
      color: '#34D399',
    },
    {
      key: 'LOSS',
      label: 'Pertes',
      value: Math.max(0, summary.lossesTotalEur),
      signedEur: -summary.lossesTotalEur,
      color: '#FB7185',
    },
    {
      key: 'ERROR',
      label: 'Erreurs',
      value: Math.max(0, summary.errorsTotalEur),
      signedEur: -summary.errorsTotalEur,
      color: '#FBBF24',
    },
  ];
  return {
    slices,
    netEur: Number((summary.bonusesTotalEur - summary.lossesAndErrorsTotalEur).toFixed(2)),
  };
}

export function computeAccountingSummary(rows: SupabaseReceiptRow[]): AccountingSummary {
  let transactionsCount = 0;
  let commissionsTotalEur = 0;
  let marginsCount = 0;
  let marginsTotalEur = 0;
  let bonusesCount = 0;
  let bonusesTotalEur = 0;
  let lossesCount = 0;
  let lossesTotalEur = 0;
  let errorsCount = 0;
  let errorsTotalEur = 0;

  for (const row of rows) {
    if (row.status === 'ANNULE') continue;

    if (!row.is_accounting_only) {
      transactionsCount += 1;
      if (resolveReceiptServiceType(row) === 'SORTIES' || resolveReceiptServiceType(row) === 'BAUME') {
        commissionsTotalEur += commissionDeltaForRow(row);
      } else {
        commissionsTotalEur += Number(row.commission) || 0;
        const m = Number(row.margin_eur) || 0;
        if (m !== 0) {
          marginsCount += 1;
          marginsTotalEur += m;
        }
      }
    }

    const adjType = row.adjustment_type ?? 'NONE';
    const adjAmt = Math.abs(Number(row.adjustment_amount_eur) || 0);
    if (adjType === 'MARGIN' && row.is_accounting_only) {
      marginsCount += 1;
      marginsTotalEur += adjAmt;
    } else if (adjType === 'BONUS') {
      bonusesCount += 1;
      bonusesTotalEur += adjAmt;
    } else if (adjType === 'LOSS') {
      lossesCount += 1;
      lossesTotalEur += adjAmt;
    } else if (adjType === 'ERROR') {
      errorsCount += 1;
      errorsTotalEur += adjAmt;
    }
  }

  const lossesAndErrorsCount = lossesCount + errorsCount;
  const lossesAndErrorsTotalEur = lossesTotalEur + errorsTotalEur;
  const netProfitEur =
    commissionsTotalEur + marginsTotalEur + bonusesTotalEur - lossesAndErrorsTotalEur;

  return {
    transactionsCount,
    commissionsTotalEur: Number(commissionsTotalEur.toFixed(2)),
    marginsCount,
    marginsTotalEur: Number(marginsTotalEur.toFixed(2)),
    bonusesCount,
    bonusesTotalEur: Number(bonusesTotalEur.toFixed(2)),
    lossesCount,
    lossesTotalEur: Number(lossesTotalEur.toFixed(2)),
    errorsCount,
    errorsTotalEur: Number(errorsTotalEur.toFixed(2)),
    lossesAndErrorsCount,
    lossesAndErrorsTotalEur: Number(lossesAndErrorsTotalEur.toFixed(2)),
    netProfitEur: Number(netProfitEur.toFixed(2)),
  };
}

export function filterRowsByAccountingKey(
  rows: SupabaseReceiptRow[],
  key: AccountingFilterKey
): SupabaseReceiptRow[] {
  return rows.filter((row) => {
    if (row.status === 'ANNULE') return false;
    if (key === 'TRANSACTIONS') return !row.is_accounting_only;
    if (key === 'MARGINS') {
      return (
        (!row.is_accounting_only && (Number(row.margin_eur) || 0) !== 0) ||
        (Boolean(row.is_accounting_only) && row.adjustment_type === 'MARGIN')
      );
    }
    if (key === 'BONUSES') return row.adjustment_type === 'BONUS';
    if (key === 'LOSSES_ERRORS') {
      return row.adjustment_type === 'LOSS' || row.adjustment_type === 'ERROR';
    }
    return false;
  });
}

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
      marginEur: 0,
    });
  }

  let totalCount = 0;
  let totalGross = 0;
  let totalCommission = 0;
  let totalNet = 0;

  for (const row of rows) {
    if (row.status === 'ANNULE' || row.is_accounting_only) continue;
    const st = resolveReceiptServiceType(row);
    const bucket = map.get(st);
    if (!bucket) continue;

    const gross = Number(row.amount_eur) || 0;
    if (st === 'SORTIES' || st === 'BAUME') {
      const delta = commissionDeltaForRow(row);
      bucket.count += 1;
      bucket.grossEur = Number((bucket.grossEur + gross).toFixed(2));
      bucket.commissionEur = Number((bucket.commissionEur + delta).toFixed(2));
      bucket.netEur = Number((bucket.netEur + gross).toFixed(2));
      totalCount += 1;
      totalCommission += delta;
      continue;
    }
    const comm = Number(row.commission) || 0;
    const net = Number(row.net_amount) || 0;
    const margin = Number(row.margin_eur) || 0;

    bucket.count += 1;
    bucket.grossEur = Number((bucket.grossEur + gross).toFixed(2));
    bucket.commissionEur = Number((bucket.commissionEur + comm).toFixed(2));
    bucket.netEur = Number((bucket.netEur + net).toFixed(2));
    bucket.marginEur = Number((bucket.marginEur + margin).toFixed(2));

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
