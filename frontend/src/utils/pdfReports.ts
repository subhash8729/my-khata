import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  CurrencyCode,
  DailyPartyRow,
  PeriodPartyRow,
  StatementTransaction,
} from '../types/ledger';
import { formatMoney } from './currency';
import { formatDateRange, formatDisplayDate } from './date';

const BRAND_GREEN: [number, number, number] = [8, 123, 69];
const CREDIT_GREEN: [number, number, number] = [8, 123, 69];
const DEBIT_RED: [number, number, number] = [211, 47, 47];
const LIGHT_GREEN_BG: [number, number, number] = [232, 246, 238];
const TEXT_DARK: [number, number, number] = [24, 34, 29];
const TEXT_MUTED: [number, number, number] = [95, 111, 102];

export interface DailyPdfPayload {
  businessName: string;
  date: string;
  currencyCode: CurrencyCode;
  rows: DailyPartyRow[];
  transactions: StatementTransaction[];
  totalCredit: number;
  totalDebit: number;
  netDayBalance: number;
}

export interface PeriodPdfPayload {
  businessName: string;
  title: string;
  fromDate: string;
  toDate: string;
  currencyCode: CurrencyCode;
  rows: PeriodPartyRow[];
  transactions: StatementTransaction[];
  totalOpeningBalance: number;
  totalCredit: number;
  totalDebit: number;
  totalClosingBalance: number;
}

function addPageFooters(doc: jsPDF, businessName: string): void {
  const pageCount = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8.5);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(`${businessName} • Generated offline on device`, 14, pageHeight - 9);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 14, pageHeight - 9, { align: 'right' });
  }
}

function renderTransactionHistoryTable(
  doc: jsPDF,
  heading: string,
  transactions: StatementTransaction[],
  currencyCode: CurrencyCode
): void {
  const money = (v: number, signed = false) => formatMoney(v, currencyCode, { signed, pdfSafe: true });
  const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 60;
  let txStartY = lastY + 10;

  if (txStartY > doc.internal.pageSize.getHeight() - 40) {
    doc.addPage();
    txStartY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...TEXT_DARK);
  doc.text(heading, 14, txStartY);

  if (transactions.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...TEXT_MUTED);
    doc.text('No transactions recorded for this period.', 14, txStartY + 6);
    return;
  }

  const txBody = transactions.map((tx) => [
    formatDisplayDate(tx.date),
    tx.partyName,
    tx.note || '-',
    tx.type === 'CREDIT' ? money(tx.amount) : '-',
    tx.type === 'DEBIT' ? money(tx.amount) : '-',
    money(tx.runningBalance, true),
  ]);

  autoTable(doc, {
    startY: txStartY + 4,
    head: [['Date', 'Party', 'Note', 'Credit', 'Debit', 'Balance']],
    body: txBody,
    theme: 'striped',
    margin: { left: 14, right: 14, bottom: 18 },
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: 2.2,
      textColor: TEXT_DARK,
      lineColor: [222, 229, 224],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: BRAND_GREEN,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 30 },
      2: { cellWidth: 'auto' },
      3: { halign: 'right', cellWidth: 25 },
      4: { halign: 'right', cellWidth: 25 },
      5: { halign: 'right', cellWidth: 26 },
    },
    didParseCell: (data) => {
      if (data.section === 'head' && data.column.index >= 3) {
        data.cell.styles.halign = 'right';
      }
      if (data.section === 'body') {
        if (data.column.index === 3 && data.cell.raw !== '-') {
          data.cell.styles.textColor = CREDIT_GREEN;
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.column.index === 4 && data.cell.raw !== '-') {
          data.cell.styles.textColor = DEBIT_RED;
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.column.index === 5) {
          const bal = transactions[data.row.index]?.runningBalance ?? 0;
          data.cell.styles.fontStyle = 'bold';
          if (bal > 0) data.cell.styles.textColor = CREDIT_GREEN;
          else if (bal < 0) data.cell.styles.textColor = DEBIT_RED;
          else data.cell.styles.textColor = TEXT_DARK;
        }
      }
    },
  });
}

export function createDailyReportPdf(payload: DailyPdfPayload): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const money = (v: number, signed = false) =>
    formatMoney(v, payload.currencyCode, { signed, pdfSafe: true });

  // Header band
  doc.setFillColor(...BRAND_GREEN);
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(payload.businessName, 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Daily Account Report', 14, 19);
  doc.text(formatDisplayDate(payload.date), pageWidth - 14, 15.5, { align: 'right' });

  // Compact summary strip
  doc.setFillColor(...LIGHT_GREEN_BG);
  doc.roundedRect(14, 32, pageWidth - 28, 16, 2, 2, 'F');

  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_MUTED);
  doc.text('Total Credit', 20, 38);
  doc.text('Total Debit', pageWidth / 2, 38, { align: 'center' });
  doc.text('Net Balance', pageWidth - 20, 38, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...CREDIT_GREEN);
  doc.text(money(payload.totalCredit), 20, 44.5);

  doc.setTextColor(...DEBIT_RED);
  doc.text(money(payload.totalDebit), pageWidth / 2, 44.5, { align: 'center' });

  if (payload.netDayBalance > 0) doc.setTextColor(...CREDIT_GREEN);
  else if (payload.netDayBalance < 0) doc.setTextColor(...DEBIT_RED);
  else doc.setTextColor(...TEXT_DARK);
  doc.text(money(payload.netDayBalance, true), pageWidth - 20, 44.5, { align: 'right' });

  const body = payload.rows.map((row) => [
    row.partyName,
    row.dailyCredit > 0 ? money(row.dailyCredit) : '-',
    row.dailyDebit > 0 ? money(row.dailyDebit) : '-',
    money(row.closingBalance, true),
  ]);

  body.push([
    'Total',
    money(payload.totalCredit),
    money(payload.totalDebit),
    money(payload.netDayBalance, true),
  ]);

  autoTable(doc, {
    startY: 54,
    head: [['Party Name', 'Credit', 'Debit', 'Closing Balance']],
    body,
    theme: 'grid',
    margin: { left: 14, right: 14, bottom: 18 },
    styles: {
      font: 'helvetica',
      fontSize: payload.rows.length > 26 ? 8.5 : 9.5,
      cellPadding: payload.rows.length > 26 ? 2.2 : 3.2,
      textColor: TEXT_DARK,
      lineColor: [222, 229, 224],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: BRAND_GREEN,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'left',
    },
    columnStyles: {
      0: { halign: 'left', cellWidth: 'auto' },
      1: { halign: 'right', cellWidth: 36 },
      2: { halign: 'right', cellWidth: 36 },
      3: { halign: 'right', cellWidth: 42 },
    },
    didParseCell: (data) => {
      if (data.section === 'head' && data.column.index > 0) {
        data.cell.styles.halign = 'right';
      }
      if (data.section === 'body') {
        const isTotalRow = data.row.index === body.length - 1;
        if (isTotalRow) {
          data.cell.styles.fillColor = LIGHT_GREEN_BG;
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.column.index === 1 && data.cell.raw !== '-') {
          data.cell.styles.textColor = CREDIT_GREEN;
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.column.index === 2 && data.cell.raw !== '-') {
          data.cell.styles.textColor = DEBIT_RED;
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.column.index === 3) {
          const val = isTotalRow
            ? payload.netDayBalance
            : payload.rows[data.row.index]?.closingBalance ?? 0;
          if (val > 0) data.cell.styles.textColor = CREDIT_GREEN;
          else if (val < 0) data.cell.styles.textColor = DEBIT_RED;
          else data.cell.styles.textColor = TEXT_DARK;
        }
      }
    },
  });

  renderTransactionHistoryTable(
    doc,
    'Transactions',
    payload.transactions,
    payload.currencyCode
  );

  addPageFooters(doc, payload.businessName);
  return doc;
}

export function createPeriodReportPdf(payload: PeriodPdfPayload): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const money = (v: number, signed = false) =>
    formatMoney(v, payload.currencyCode, { signed, pdfSafe: true });

  doc.setFillColor(...BRAND_GREEN);
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(payload.businessName, 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(payload.title, 14, 19);
  doc.text(formatDateRange(payload.fromDate, payload.toDate), pageWidth - 14, 15.5, {
    align: 'right',
  });

  // Party-wise summary table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...TEXT_DARK);
  doc.text('Party-wise Statement', 14, 34);

  const summaryBody = payload.rows.map((row) => [
    row.partyName,
    money(row.openingBalance, true),
    row.periodCredit > 0 ? money(row.periodCredit) : '-',
    row.periodDebit > 0 ? money(row.periodDebit) : '-',
    money(row.closingBalance, true),
  ]);

  summaryBody.push([
    'Total',
    money(payload.totalOpeningBalance, true),
    money(payload.totalCredit),
    money(payload.totalDebit),
    money(payload.totalClosingBalance, true),
  ]);

  autoTable(doc, {
    startY: 38,
    head: [['Party Name', 'Opening', 'Credit', 'Debit', 'Closing']],
    body: summaryBody,
    theme: 'grid',
    margin: { left: 14, right: 14, bottom: 18 },
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 2.6,
      textColor: TEXT_DARK,
      lineColor: [222, 229, 224],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: BRAND_GREEN,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { halign: 'left' },
      1: { halign: 'right', cellWidth: 30 },
      2: { halign: 'right', cellWidth: 30 },
      3: { halign: 'right', cellWidth: 30 },
      4: { halign: 'right', cellWidth: 32 },
    },
    didParseCell: (data) => {
      if (data.section === 'head' && data.column.index > 0) {
        data.cell.styles.halign = 'right';
      }
      if (data.section === 'body') {
        const isTotal = data.row.index === summaryBody.length - 1;
        if (isTotal) {
          data.cell.styles.fillColor = LIGHT_GREEN_BG;
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.column.index === 2 && data.cell.raw !== '-') {
          data.cell.styles.textColor = CREDIT_GREEN;
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.column.index === 3 && data.cell.raw !== '-') {
          data.cell.styles.textColor = DEBIT_RED;
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  if (payload.transactions.length > 0) {
    renderTransactionHistoryTable(
      doc,
      'Date-wise Transaction History',
      payload.transactions,
      payload.currencyCode
    );
  }

  addPageFooters(doc, payload.businessName);
  return doc;
}

export function downloadPdfDocument(doc: jsPDF, filename: string): void {
  doc.save(filename);
}

export function printPdfDocument(doc: jsPDF): boolean {
  doc.autoPrint();
  const blobUrl = doc.output('bloburl');
  const win = window.open(String(blobUrl), '_blank', 'noopener');
  return Boolean(win);
}
