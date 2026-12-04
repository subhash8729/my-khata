import type { CurrencyCode, LedgerTransaction, PeriodPartyRow } from '../types/ledger';
import { formatDisplayDate } from './date';

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildPeriodCsv(params: {
  businessName: string;
  title: string;
  fromDate: string;
  toDate: string;
  currencyCode: CurrencyCode;
  rows: PeriodPartyRow[];
  transactions: Array<LedgerTransaction & { partyName: string }>;
}): string {
  const lines: string[] = [];
  lines.push([params.businessName, params.title, `${params.fromDate} to ${params.toDate}`, params.currencyCode].map(escapeCsvCell).join(','));
  lines.push('');
  lines.push(['Party Name', 'Opening Balance', 'Total Credit', 'Total Debit', 'Closing Balance'].map(escapeCsvCell).join(','));

  for (const row of params.rows) {
    lines.push(
      [row.partyName, row.openingBalance, row.periodCredit, row.periodDebit, row.closingBalance]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  lines.push('');
  lines.push(['Date', 'Party', 'Type', 'Amount', 'Note'].map(escapeCsvCell).join(','));

  for (const tx of params.transactions) {
    lines.push(
      [formatDisplayDate(tx.date), tx.partyName, tx.type, tx.amount, tx.note]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return lines.join('\r\n');
}

export function downloadCsvFile(csvContent: string, filename: string): void {
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
