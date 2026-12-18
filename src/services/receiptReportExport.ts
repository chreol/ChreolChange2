import { jsPDF } from 'jspdf';
import type { SupabaseReceiptRow } from '@/types/receipt';
import { computeFinancialReport, resolveReceiptServiceType } from '@/services/receiptAnalytics';
import { exportReceiptAsImage, type ReceiptImageFormat } from '@/services/receiptExport';

export type PeriodPreset =
  | 'all'
  | 'day'
  | 'week'
  | 'month'
  | 'quarter'
  | 'semester'
  | 'year'
  | 'custom';

export interface PeriodFilter {
  preset: PeriodPreset;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
}

export const PERIOD_LABELS: Record<PeriodPreset, string> = {
  all: 'Toutes périodes',
  day: "Aujourd'hui (Jour)",
  week: 'Cette semaine',
  month: 'Ce mois',
  quarter: 'Ce trimestre',
  semester: 'Ce semestre',
  year: 'Cette année',
  custom: 'Période personnalisée',
};

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getPresetDateRange(preset: PeriodPreset, now: Date = new Date()): {
  startDate: string;
  endDate: string;
} {
  const end = toIsoDate(now);
  const y = now.getFullYear();
  const m = now.getMonth();

  if (preset === 'day') {
    return { startDate: end, endDate: end };
  }
  if (preset === 'week') {
    const dayOfWeek = now.getDay(); // 0 = Dim, 1 = Lun
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const monday = new Date(now);
    monday.setDate(now.getDate() - diffToMonday);
    return { startDate: toIsoDate(monday), endDate: end };
  }
  if (preset === 'month') {
    return { startDate: toIsoDate(new Date(y, m, 1)), endDate: end };
  }
  if (preset === 'quarter') {
    const qStartMonth = Math.floor(m / 3) * 3;
    return { startDate: toIsoDate(new Date(y, qStartMonth, 1)), endDate: end };
  }
  if (preset === 'semester') {
    const sStartMonth = m < 6 ? 0 : 6;
    return { startDate: toIsoDate(new Date(y, sStartMonth, 1)), endDate: end };
  }
  if (preset === 'year') {
    return { startDate: toIsoDate(new Date(y, 0, 1)), endDate: end };
  }
  return { startDate: '', endDate: '' };
}

export function filterRowsByPeriod(
  rows: SupabaseReceiptRow[],
  filter: PeriodFilter
): SupabaseReceiptRow[] {
  if (filter.preset === 'all') return rows;

  const range =
    filter.preset === 'custom'
      ? { startDate: filter.startDate, endDate: filter.endDate }
      : getPresetDateRange(filter.preset);

  return rows.filter((row) => {
    const rowDate = row.created_at.slice(0, 10);
    if (range.startDate && rowDate < range.startDate) return false;
    if (range.endDate && rowDate > range.endDate) return false;
    return true;
  });
}

export function describePeriod(filter: PeriodFilter): string {
  if (filter.preset === 'all') return 'Toutes périodes';
  if (filter.preset === 'custom') {
    if (filter.startDate && filter.endDate) return `Du ${filter.startDate} au ${filter.endDate}`;
    if (filter.startDate) return `À partir du ${filter.startDate}`;
    if (filter.endDate) return `Jusqu'au ${filter.endDate}`;
    return 'Période personnalisée';
  }
  const { startDate, endDate } = getPresetDateRange(filter.preset);
  return `${PERIOD_LABELS[filter.preset]} (${startDate} → ${endDate})`;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function fileStamp(filter: PeriodFilter): string {
  return `chreol-rapport-${filter.preset}-${toIsoDate(new Date())}`;
}

function csvCell(val: unknown): string {
  const str = String(val ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

export function exportReportCsv(rows: SupabaseReceiptRow[], filter: PeriodFilter): void {
  const report = computeFinancialReport(rows);
  const headers = [
    'Numero',
    'Date',
    'Service',
    'Statut',
    'Canal',
    'Beneficiaire',
    'Expediteur',
    'Telephone',
    'Brut_EUR',
    'Commission_EUR',
    'Net_EUR',
    'Net_FCFA',
    'Operateur',
    'Code_Controle',
    'Motif_Doublon',
  ];

  const lines: string[] = [
    `# CHREOL EMPIRE TRANSFERT — ${describePeriod(filter)}`,
    headers.join(';'),
  ];

  for (const r of rows) {
    const svc = resolveReceiptServiceType(r);
    const beneficiary = r.recipient_data?.recipientDisplayName ?? '';
    lines.push(
      [
        csvCell(r.receipt_number),
        csvCell(new Date(r.created_at).toLocaleString('fr-FR')),
        csvCell(svc),
        csvCell(r.status),
        csvCell(r.canal),
        csvCell(beneficiary),
        csvCell(r.sender_name ?? ''),
        csvCell(r.sender_phone),
        csvCell(Number(r.amount_eur).toFixed(2)),
        csvCell(Number(r.commission).toFixed(2)),
        csvCell(Number(r.net_amount).toFixed(2)),
        csvCell(r.net_amount_fcfa ?? ''),
        csvCell(r.operator_name),
        csvCell(r.control_code),
        csvCell(r.duplicate_note ?? ''),
      ].join(';')
    );
  }

  lines.push('');
  lines.push('Section;Operations;Brut_EUR;Commission_EUR;Net_EUR');
  for (const s of report.byService) {
    lines.push(
      [csvCell(s.label), s.count, s.grossEur.toFixed(2), s.commissionEur.toFixed(2), s.netEur.toFixed(2)].join(';')
    );
  }
  lines.push(
    [
      csvCell('TOTAL GENERAL'),
      report.totals.count,
      report.totals.grossEur.toFixed(2),
      report.totals.commissionEur.toFixed(2),
      report.totals.netEur.toFixed(2),
    ].join(';')
  );

  // BOM UTF-8 pour ouverture directe dans Excel sans accents cassés
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${fileStamp(filter)}.csv`);
}

function escapeXml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportReportXml(rows: SupabaseReceiptRow[], filter: PeriodFilter): void {
  const report = computeFinancialReport(rows);
  const servicesXml = report.byService
    .map(
      (s) =>
        `    <service type="${escapeXml(s.serviceType)}" label="${escapeXml(s.label)}" count="${s.count}" grossEur="${s.grossEur.toFixed(2)}" commissionEur="${s.commissionEur.toFixed(2)}" netEur="${s.netEur.toFixed(2)}" />`
    )
    .join('\n');

  const txXml = rows
    .map((r) => {
      const svc = resolveReceiptServiceType(r);
      const beneficiary = r.recipient_data?.recipientDisplayName ?? '';
      return [
        `    <transaction id="${escapeXml(r.id)}" number="${escapeXml(r.receipt_number)}">`,
        `      <createdAt>${escapeXml(r.created_at)}</createdAt>`,
        `      <serviceType>${escapeXml(svc)}</serviceType>`,
        `      <status>${escapeXml(r.status)}</status>`,
        `      <canal>${escapeXml(r.canal)}</canal>`,
        `      <beneficiary>${escapeXml(beneficiary)}</beneficiary>`,
        `      <senderName>${escapeXml(r.sender_name ?? '')}</senderName>`,
        `      <senderPhone>${escapeXml(r.sender_phone)}</senderPhone>`,
        `      <amountEur>${Number(r.amount_eur).toFixed(2)}</amountEur>`,
        `      <commissionEur>${Number(r.commission).toFixed(2)}</commissionEur>`,
        `      <netEur>${Number(r.net_amount).toFixed(2)}</netEur>`,
        `      <netFcfa>${escapeXml(r.net_amount_fcfa ?? '')}</netFcfa>`,
        `      <operator>${escapeXml(r.operator_name)}</operator>`,
        `      <controlCode>${escapeXml(r.control_code)}</controlCode>`,
        `      <duplicateNote>${escapeXml(r.duplicate_note ?? '')}</duplicateNote>`,
        `    </transaction>`,
      ].join('\n');
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<chreolReport exportedAt="${escapeXml(new Date().toISOString())}" period="${escapeXml(describePeriod(filter))}">
  <summary totalCount="${report.totals.count}" totalGrossEur="${report.totals.grossEur.toFixed(2)}" totalCommissionEur="${report.totals.commissionEur.toFixed(2)}" totalNetEur="${report.totals.netEur.toFixed(2)}">
${servicesXml}
  </summary>
  <transactions count="${rows.length}">
${txXml}
  </transactions>
</chreolReport>`;

  const blob = new Blob([xml], { type: 'application/xml;charset=utf-8;' });
  downloadBlob(blob, `${fileStamp(filter)}.xml`);
}

export function exportReportJson(rows: SupabaseReceiptRow[], filter: PeriodFilter): void {
  const report = computeFinancialReport(rows);
  const payload = {
    exportedAt: new Date().toISOString(),
    period: describePeriod(filter),
    filter,
    summary: report,
    transactions: rows,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `${fileStamp(filter)}.json`);
}

export function exportReportPdf(rows: SupabaseReceiptRow[], filter: PeriodFilter): void {
  const report = computeFinancialReport(rows);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  let y = 16;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('CHREOL EMPIRE TRANSFERT — RAPPORT FINANCIER', 14, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Période : ${describePeriod(filter)}   |   Généré le : ${new Date().toLocaleString('fr-FR')}`, 14, y);
  y += 8;

  // Tableau récapitulatif par service
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Bilan par service (hors annulés)', 14, y);
  y += 5;

  doc.setFontSize(8.5);
  doc.text('Service', 14, y);
  doc.text('Nb', 95, y, { align: 'right' });
  doc.text('Brut (EUR)', 128, y, { align: 'right' });
  doc.text('Comm. (EUR)', 162, y, { align: 'right' });
  doc.text('Net (EUR)', 196, y, { align: 'right' });
  y += 2;
  doc.line(14, y, 196, y);
  y += 4;

  doc.setFont('helvetica', 'normal');
  for (const s of report.byService) {
    doc.text(s.label, 14, y);
    doc.text(String(s.count), 95, y, { align: 'right' });
    doc.text(s.grossEur.toFixed(2), 128, y, { align: 'right' });
    doc.text(s.commissionEur.toFixed(2), 162, y, { align: 'right' });
    doc.text(s.netEur.toFixed(2), 196, y, { align: 'right' });
    y += 5;
  }

  doc.line(14, y - 2, 196, y - 2);
  doc.setFont('helvetica', 'bold');
  doc.text('TOTAL GENERAL', 14, y + 2);
  doc.text(String(report.totals.count), 95, y + 2, { align: 'right' });
  doc.text(report.totals.grossEur.toFixed(2), 128, y + 2, { align: 'right' });
  doc.text(report.totals.commissionEur.toFixed(2), 162, y + 2, { align: 'right' });
  doc.text(report.totals.netEur.toFixed(2), 196, y + 2, { align: 'right' });
  y += 10;

  // Liste des transactions
  doc.setFontSize(10);
  doc.text(`Liste des transactions (${rows.length})`, 14, y);
  y += 5;

  doc.setFontSize(8);
  doc.text('Numero', 14, y);
  doc.text('Date', 52, y);
  doc.text('Service', 82, y);
  doc.text('Statut', 105, y);
  doc.text('Beneficiaire', 126, y);
  doc.text('Brut', 172, y, { align: 'right' });
  doc.text('Comm.', 196, y, { align: 'right' });
  y += 2;
  doc.line(14, y, 196, y);
  y += 4;

  doc.setFont('helvetica', 'normal');
  for (const r of rows) {
    if (y > 280) {
      doc.addPage();
      y = 16;
    }
    const svc = resolveReceiptServiceType(r);
    const beneficiary = (r.recipient_data?.recipientDisplayName ?? '—').slice(0, 22);
    const dateShort = new Date(r.created_at).toLocaleDateString('fr-FR');
    doc.text(r.receipt_number.slice(0, 20), 14, y);
    doc.text(dateShort, 52, y);
    doc.text(svc, 82, y);
    doc.text(r.status, 105, y);
    doc.text(beneficiary, 126, y);
    doc.text(`${Number(r.amount_eur).toFixed(2)}`, 172, y, { align: 'right' });
    doc.text(`${Number(r.commission).toFixed(2)}`, 196, y, { align: 'right' });
    y += 4.5;
  }

  doc.save(`${fileStamp(filter)}.pdf`);
}

export async function exportDashboardAsImage(
  element: HTMLElement,
  filter: PeriodFilter,
  format: ReceiptImageFormat
): Promise<void> {
  await exportReceiptAsImage(element, fileStamp(filter), 'dashboard', format);
}
