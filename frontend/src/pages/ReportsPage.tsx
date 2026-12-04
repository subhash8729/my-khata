import React, { useId, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Calendar,
  Check,
  Download,
  FileSpreadsheet,
  Printer,
  Share2,
} from 'lucide-react';
import { DatePickerModal } from '../components/DatePickerModal';
import { useLedger } from '../context/LedgerContext';
import { buildDailyReport, buildPeriodReport } from '../utils/accounting';
import { buildPeriodCsv, downloadCsvFile } from '../utils/csvExport';
import { formatMoney } from '../utils/currency';
import {
  formatDateRange,
  formatDisplayDate,
  formatMonthYear,
  getMonthBounds,
  getYearBounds,
} from '../utils/date';
import {
  createDailyReportPdf,
  createPeriodReportPdf,
  downloadPdfDocument,
  printPdfDocument,
} from '../utils/pdfReports';

type ReportMode = 'daily' | 'monthly' | 'yearly';

interface ReportsPageProps {
  onBack: () => void;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({ onBack }) => {
  const { parties, transactions, settings, updateSettings, showToast } = useLedger();

  const [mode, setMode] = useState<ReportMode>('daily');
  const [dailyDatePickerOpen, setDailyDatePickerOpen] = useState(false);
  const [includeInactive, setIncludeInactive] = useState(false);

  const [selectedMonth, setSelectedMonth] = useState(settings.selectedDate.slice(0, 7));
  const [selectedYear, setSelectedYear] = useState(Number(settings.selectedDate.slice(0, 4)) || 2026);
  const [pdfSuccess, setPdfSuccess] = useState(false);

  const dailyCaptionId = useId();
  const periodCaptionId = useId();
  const txCaptionId = useId();

  const dailyReport = useMemo(
    () => buildDailyReport(parties, transactions, settings.selectedDate, includeInactive),
    [parties, transactions, settings.selectedDate, includeInactive]
  );

  const [monthYear, monthNum] = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    return [y || 2026, m || 12];
  }, [selectedMonth]);

  const periodBounds = useMemo(() => {
    if (mode === 'monthly') return getMonthBounds(monthYear, monthNum);
    return getYearBounds(selectedYear);
  }, [mode, monthYear, monthNum, selectedYear]);

  const periodReport = useMemo(
    () => buildPeriodReport(parties, transactions, periodBounds.fromDate, periodBounds.toDate),
    [parties, transactions, periodBounds]
  );

  const periodTitle =
    mode === 'monthly'
      ? `Monthly Account Report (${formatMonthYear(monthYear, monthNum)})`
      : `Yearly Account Report (${selectedYear})`;

  const triggerPdfSuccess = () => {
    setPdfSuccess(true);
    window.setTimeout(() => setPdfSuccess(false), 1400);
  };

  const handleDownloadDailyPdf = () => {
    const doc = createDailyReportPdf({
      businessName: settings.businessName,
      date: settings.selectedDate,
      currencyCode: settings.currencyCode,
      rows: dailyReport.rows,
      totalCredit: dailyReport.totalCredit,
      totalDebit: dailyReport.totalDebit,
      netDayBalance: dailyReport.netDayBalance,
    });
    downloadPdfDocument(doc, `my-khata-daily-${settings.selectedDate}.pdf`);
    triggerPdfSuccess();
    showToast('Daily PDF downloaded');
  };

  const handlePrintDaily = () => {
    const doc = createDailyReportPdf({
      businessName: settings.businessName,
      date: settings.selectedDate,
      currencyCode: settings.currencyCode,
      rows: dailyReport.rows,
      totalCredit: dailyReport.totalCredit,
      totalDebit: dailyReport.totalDebit,
      netDayBalance: dailyReport.netDayBalance,
    });
    const opened = printPdfDocument(doc);
    if (!opened) {
      window.print();
    }
  };

  const handleShareDaily = async () => {
    const doc = createDailyReportPdf({
      businessName: settings.businessName,
      date: settings.selectedDate,
      currencyCode: settings.currencyCode,
      rows: dailyReport.rows,
      totalCredit: dailyReport.totalCredit,
      totalDebit: dailyReport.totalDebit,
      netDayBalance: dailyReport.netDayBalance,
    });

    const summaryText = `${settings.businessName} — Daily Report (${formatDisplayDate(
      settings.selectedDate
    )})\nCredit: ${formatMoney(dailyReport.totalCredit, settings.currencyCode)}\nDebit: ${formatMoney(
      dailyReport.totalDebit,
      settings.currencyCode
    )}\nNet: ${formatMoney(dailyReport.netDayBalance, settings.currencyCode, { signed: true })}`;

    try {
      const pdfBlob = doc.output('blob');
      const file = new File([pdfBlob], `my-khata-daily-${settings.selectedDate}.pdf`, {
        type: 'application/pdf',
      });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `${settings.businessName} Daily Report`,
          text: summaryText,
          files: [file],
        });
        return;
      }
      if (navigator.share) {
        await navigator.share({
          title: `${settings.businessName} Daily Report`,
          text: summaryText,
        });
        return;
      }
      await navigator.clipboard?.writeText(summaryText);
      showToast('Report summary copied');
    } catch {
      // User cancelled share sheet
    }
  };

  const handleDownloadPeriodPdf = () => {
    const doc = createPeriodReportPdf({
      businessName: settings.businessName,
      title: periodTitle,
      fromDate: periodBounds.fromDate,
      toDate: periodBounds.toDate,
      currencyCode: settings.currencyCode,
      rows: periodReport.rows,
      transactions: periodReport.periodTransactions,
      totalOpeningBalance: periodReport.totalOpeningBalance,
      totalCredit: periodReport.totalCredit,
      totalDebit: periodReport.totalDebit,
      totalClosingBalance: periodReport.totalClosingBalance,
    });
    const suffix = mode === 'monthly' ? selectedMonth : String(selectedYear);
    downloadPdfDocument(doc, `my-khata-${mode}-${suffix}.pdf`);
    triggerPdfSuccess();
    showToast(`${mode === 'monthly' ? 'Monthly' : 'Yearly'} PDF downloaded`);
  };

  const handleExportCsv = () => {
    const csv = buildPeriodCsv({
      businessName: settings.businessName,
      title: periodTitle,
      fromDate: periodBounds.fromDate,
      toDate: periodBounds.toDate,
      currencyCode: settings.currencyCode,
      rows: periodReport.rows,
      transactions: periodReport.periodTransactions,
    });
    const suffix = mode === 'monthly' ? selectedMonth : String(selectedYear);
    downloadCsvFile(csv, `my-khata-${mode}-${suffix}.csv`);
    showToast('CSV exported');
  };

  return (
    <div className="flex flex-col min-h-full bg-[#f6f8f7]">
      <header className="bg-[#087b45] text-white px-4 py-3.5 safe-top-header flex items-center gap-3 sticky top-0 z-20 shadow-sm no-print">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to home"
          className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/15 active:scale-95 transition"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <h1 className="text-lg font-bold tracking-tight">
          {mode === 'daily' ? 'Daily Report' : mode === 'monthly' ? 'Monthly Report' : 'Yearly Report'}
        </h1>
      </header>

      <div className="flex-1 px-4 py-4 space-y-4">
        {/* Report Mode Switcher */}
        <div
          role="tablist"
          aria-label="Report period type"
          className="grid grid-cols-3 rounded-xl bg-white border border-[#e4eae6] p-1 no-print"
        >
          {(['daily', 'monthly', 'yearly'] as const).map((tab) => {
            const active = mode === tab;
            const label = tab === 'daily' ? 'Daily' : tab === 'monthly' ? 'Monthly' : 'Yearly';
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(tab)}
                className={`relative rounded-lg py-2 text-xs font-semibold transition ${
                  active ? 'text-white' : 'text-[#607067] hover:text-[#16221c]'
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId="reportModePill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-[#087b45]"
                  />
                ) : null}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>

        {mode === 'daily' ? (
          <>
            {/* Light Green Date Bar */}
            <button
              type="button"
              onClick={() => setDailyDatePickerOpen(true)}
              className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-[#e6f4ec] border border-[#cde6d7] px-4 py-3 text-sm font-semibold text-[#16221c] hover:bg-[#dcefe4] transition no-print"
            >
              <Calendar className="h-4.5 w-4.5 text-[#087b45]" aria-hidden="true" />
              <span>{formatDisplayDate(settings.selectedDate)}</span>
            </button>

            {/* Daily Accounting Card (Matches Screen 4) */}
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border border-[#e4eae6] bg-white p-4 shadow-[0_1px_4px_rgba(0,0,0,0.04)] space-y-3"
            >
              <div className="text-center">
                <div className="text-base font-bold text-[#16221c]">{settings.businessName}</div>
                <div className="text-xs text-[#607067]">
                  Daily Account Report • {formatDisplayDate(settings.selectedDate)}
                </div>
              </div>

              {dailyReport.rows.length === 0 ? (
                <div className="py-6 text-center space-y-2">
                  <p className="text-sm text-[#607067]">
                    No transactions on {formatDisplayDate(settings.selectedDate)}.
                  </p>
                  {parties.length > 0 && !includeInactive ? (
                    <button
                      type="button"
                      onClick={() => setIncludeInactive(true)}
                      className="text-xs font-semibold text-[#087b45] underline"
                    >
                      Show all parties &amp; closing balances
                    </button>
                  ) : null}
                </div>
              ) : (
                <>
                  <div
                    tabIndex={0}
                    role="region"
                    aria-labelledby={dailyCaptionId}
                    className="table-wrapper rounded-xl border border-[#e4eae6]"
                  >
                    <table className="w-full text-xs sm:text-sm border-collapse">
                      <caption id={dailyCaptionId} className="visually-hidden">
                        Daily Account Report for {formatDisplayDate(settings.selectedDate)}
                      </caption>
                      <thead>
                        <tr className="bg-[#f4f7f5] text-[#3c4d43] border-b border-[#e4eae6]">
                          <th scope="col" className="px-3 py-2.5 text-left font-semibold">
                            Party Name
                          </th>
                          <th scope="col" className="px-2.5 py-2.5 text-right font-semibold">
                            Credit
                          </th>
                          <th scope="col" className="px-2.5 py-2.5 text-right font-semibold">
                            Debit
                          </th>
                          <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                            Closing
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#eef2ef]">
                        {dailyReport.rows.map((row) => (
                          <tr key={row.partyId} className="hover:bg-[#fafcfb]">
                            <th scope="row" className="px-3 py-2.5 text-left font-medium text-[#16221c]">
                              {row.partyName}
                            </th>
                            <td className="px-2.5 py-2.5 text-right font-semibold text-[#087b45] tabular-nums">
                              {row.dailyCredit > 0
                                ? formatMoney(row.dailyCredit, settings.currencyCode)
                                : '–'}
                            </td>
                            <td className="px-2.5 py-2.5 text-right font-semibold text-[#d32f2f] tabular-nums">
                              {row.dailyDebit > 0
                                ? formatMoney(row.dailyDebit, settings.currencyCode)
                                : '–'}
                            </td>
                            <td
                              className={`px-3 py-2.5 text-right font-semibold tabular-nums ${
                                row.closingBalance > 0
                                  ? 'text-[#087b45]'
                                  : row.closingBalance < 0
                                  ? 'text-[#d32f2f]'
                                  : 'text-[#607067]'
                              }`}
                            >
                              {formatMoney(row.closingBalance, settings.currencyCode, {
                                signed: true,
                              })}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-[#e8f6ee] font-bold">
                          <th scope="row" className="px-3 py-2.5 text-left text-[#16221c]">
                            Total
                          </th>
                          <td className="px-2.5 py-2.5 text-right text-[#087b45] tabular-nums">
                            {formatMoney(dailyReport.totalCredit, settings.currencyCode)}
                          </td>
                          <td className="px-2.5 py-2.5 text-right text-[#d32f2f] tabular-nums">
                            {formatMoney(dailyReport.totalDebit, settings.currencyCode)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-[#16221c] tabular-nums">
                            {formatMoney(dailyReport.totalClosingBalance, settings.currencyCode, {
                              signed: true,
                            })}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {parties.length > dailyReport.rows.length ? (
                    <div className="text-right no-print">
                      <button
                        type="button"
                        onClick={() => setIncludeInactive(true)}
                        className="text-xs font-semibold text-[#087b45] hover:underline"
                      >
                        Include inactive parties
                      </button>
                    </div>
                  ) : includeInactive ? (
                    <div className="text-right no-print">
                      <button
                        type="button"
                        onClick={() => setIncludeInactive(false)}
                        className="text-xs font-semibold text-[#607067] hover:underline"
                      >
                        Show active only
                      </button>
                    </div>
                  ) : null}

                  <div className="pt-1 text-center text-sm font-bold text-[#16221c]">
                    Net Balance :{' '}
                    <span
                      className={`tabular-nums ${
                        dailyReport.netDayBalance > 0
                          ? 'text-[#087b45]'
                          : dailyReport.netDayBalance < 0
                          ? 'text-[#d32f2f]'
                          : 'text-[#607067]'
                      }`}
                    >
                      {formatMoney(dailyReport.netDayBalance, settings.currencyCode, { signed: true })}
                    </span>
                  </div>
                </>
              )}
            </motion.div>

            {/* Download / Print / Share Action Bar */}
            <div className="grid grid-cols-3 gap-2.5 no-print">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={handleDownloadDailyPdf}
                className="col-span-2 h-11 rounded-xl bg-[#087b45] text-white text-sm font-semibold shadow-xs hover:bg-[#066337] transition flex items-center justify-center gap-2"
              >
                {pdfSuccess ? (
                  <>
                    <Check className="h-4.5 w-4.5" aria-hidden="true" />
                    <span>Downloaded</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4.5 w-4.5" aria-hidden="true" />
                    <span>Download PDF</span>
                  </>
                )}
              </motion.button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handlePrintDaily}
                  aria-label="Print Daily Report"
                  className="h-11 rounded-xl border border-[#d6dfd9] bg-white text-[#16221c] hover:bg-gray-50 transition flex items-center justify-center"
                >
                  <Printer className="h-4.5 w-4.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleShareDaily}
                  aria-label="Share Daily Report"
                  className="h-11 rounded-xl border border-[#d6dfd9] bg-white text-[#16221c] hover:bg-gray-50 transition flex items-center justify-center"
                >
                  <Share2 className="h-4.5 w-4.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Monthly / Yearly Period Selector */}
            <div className="rounded-2xl bg-[#e6f4ec] border border-[#cde6d7] px-4 py-2.5 flex items-center justify-between gap-3 no-print">
              <span className="text-xs font-semibold text-[#087b45]">
                {mode === 'monthly' ? 'Select Month' : 'Select Year'}
              </span>
              {mode === 'monthly' ? (
                <input
                  type="month"
                  aria-label="Select reporting month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="rounded-xl border border-[#b9dbc7] bg-white px-3 py-1.5 text-sm font-semibold text-[#16221c]"
                />
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedYear((y) => Math.max(2000, y - 1))}
                    aria-label="Previous year"
                    className="h-8 w-8 rounded-lg bg-white border border-[#b9dbc7] text-sm font-bold text-[#16221c]"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min={1900}
                    max={2100}
                    aria-label="Select reporting year"
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value) || 2026)}
                    className="w-20 rounded-xl border border-[#b9dbc7] bg-white px-2.5 py-1 text-center text-sm font-bold text-[#16221c]"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedYear((y) => Math.min(2100, y + 1))}
                    aria-label="Next year"
                    className="h-8 w-8 rounded-lg bg-white border border-[#b9dbc7] text-sm font-bold text-[#16221c]"
                  >
                    +
                  </button>
                </div>
              )}
            </div>

            {/* Party-wise Period Statement */}
            <motion.div
              key={`${mode}-${periodBounds.fromDate}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border border-[#e4eae6] bg-white p-4 shadow-[0_1px_4px_rgba(0,0,0,0.04)] space-y-4"
            >
              <div className="text-center">
                <div className="text-base font-bold text-[#16221c]">{settings.businessName}</div>
                <div className="text-xs text-[#607067]">
                  {periodTitle} • {formatDateRange(periodBounds.fromDate, periodBounds.toDate)}
                </div>
              </div>

              {periodReport.rows.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#607067]">No parties recorded yet.</p>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby={periodCaptionId}
                  className="table-wrapper rounded-xl border border-[#e4eae6]"
                >
                  <table className="w-full text-xs border-collapse">
                    <caption id={periodCaptionId} className="visually-hidden">
                      {periodTitle} Party-wise Statement
                    </caption>
                    <thead>
                      <tr className="bg-[#f4f7f5] text-[#3c4d43] border-b border-[#e4eae6]">
                        <th scope="col" className="px-2.5 py-2 text-left font-semibold">
                          Party
                        </th>
                        <th scope="col" className="px-2 py-2 text-right font-semibold">
                          Opening
                        </th>
                        <th scope="col" className="px-2 py-2 text-right font-semibold">
                          Credit
                        </th>
                        <th scope="col" className="px-2 py-2 text-right font-semibold">
                          Debit
                        </th>
                        <th scope="col" className="px-2.5 py-2 text-right font-semibold">
                          Closing
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef2ef]">
                      {periodReport.rows.map((row) => (
                        <tr key={row.partyId}>
                          <th scope="row" className="px-2.5 py-2 text-left font-medium text-[#16221c]">
                            {row.partyName}
                          </th>
                          <td className="px-2 py-2 text-right text-[#607067] tabular-nums">
                            {formatMoney(row.openingBalance, settings.currencyCode, { signed: true })}
                          </td>
                          <td className="px-2 py-2 text-right font-semibold text-[#087b45] tabular-nums">
                            {row.periodCredit > 0
                              ? formatMoney(row.periodCredit, settings.currencyCode)
                              : '–'}
                          </td>
                          <td className="px-2 py-2 text-right font-semibold text-[#d32f2f] tabular-nums">
                            {row.periodDebit > 0
                              ? formatMoney(row.periodDebit, settings.currencyCode)
                              : '–'}
                          </td>
                          <td
                            className={`px-2.5 py-2 text-right font-bold tabular-nums ${
                              row.closingBalance > 0
                                ? 'text-[#087b45]'
                                : row.closingBalance < 0
                                ? 'text-[#d32f2f]'
                                : 'text-[#607067]'
                            }`}
                          >
                            {formatMoney(row.closingBalance, settings.currencyCode, { signed: true })}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-[#e8f6ee] font-bold">
                        <th scope="row" className="px-2.5 py-2 text-left text-[#16221c]">
                          Total
                        </th>
                        <td className="px-2 py-2 text-right text-[#16221c] tabular-nums">
                          {formatMoney(periodReport.totalOpeningBalance, settings.currencyCode, {
                            signed: true,
                          })}
                        </td>
                        <td className="px-2 py-2 text-right text-[#087b45] tabular-nums">
                          {formatMoney(periodReport.totalCredit, settings.currencyCode)}
                        </td>
                        <td className="px-2 py-2 text-right text-[#d32f2f] tabular-nums">
                          {formatMoney(periodReport.totalDebit, settings.currencyCode)}
                        </td>
                        <td className="px-2.5 py-2 text-right text-[#16221c] tabular-nums">
                          {formatMoney(periodReport.totalClosingBalance, settings.currencyCode, {
                            signed: true,
                          })}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {/* Date-wise Period Transaction History */}
              {periodReport.periodTransactions.length > 0 ? (
                <div className="space-y-2">
                  <h2 className="text-xs font-bold uppercase tracking-wide text-[#607067]">
                    Transactions ({periodReport.periodTransactions.length})
                  </h2>
                  <div
                    tabIndex={0}
                    role="region"
                    aria-labelledby={txCaptionId}
                    className="table-wrapper rounded-xl border border-[#e4eae6] max-h-64"
                  >
                    <table className="w-full text-xs border-collapse">
                      <caption id={txCaptionId} className="visually-hidden">
                        Date-wise transaction history for selected period
                      </caption>
                      <thead className="sticky top-0 bg-[#f4f7f5]">
                        <tr className="text-[#3c4d43] border-b border-[#e4eae6]">
                          <th scope="col" className="px-2.5 py-2 text-left font-semibold">
                            Date
                          </th>
                          <th scope="col" className="px-2 py-2 text-left font-semibold">
                            Party
                          </th>
                          <th scope="col" className="px-2 py-2 text-left font-semibold">
                            Note
                          </th>
                          <th scope="col" className="px-2.5 py-2 text-right font-semibold">
                            Amount
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#eef2ef]">
                        {periodReport.periodTransactions.map((tx) => (
                          <tr key={tx.id}>
                            <td className="px-2.5 py-2 whitespace-nowrap text-[#607067]">
                              {formatDisplayDate(tx.date)}
                            </td>
                            <td className="px-2 py-2 font-medium text-[#16221c]">{tx.partyName}</td>
                            <td className="px-2 py-2 text-[#607067]">{tx.note || '–'}</td>
                            <td
                              className={`px-2.5 py-2 text-right font-bold tabular-nums ${
                                tx.type === 'CREDIT' ? 'text-[#087b45]' : 'text-[#d32f2f]'
                              }`}
                            >
                              {formatMoney(
                                tx.type === 'CREDIT' ? tx.amount : -tx.amount,
                                settings.currencyCode,
                                { signed: true }
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <p className="text-center text-xs text-[#607067]">
                  No transactions in this period.
                </p>
              )}
            </motion.div>

            {/* Export PDF + CSV Buttons */}
            <div className="grid grid-cols-2 gap-3 no-print">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={handleDownloadPeriodPdf}
                className="h-11 rounded-xl bg-[#087b45] text-white text-sm font-semibold shadow-xs hover:bg-[#066337] transition flex items-center justify-center gap-2"
              >
                <Download className="h-4.5 w-4.5" aria-hidden="true" />
                <span>Download PDF</span>
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={handleExportCsv}
                className="h-11 rounded-xl border border-[#d6dfd9] bg-white text-[#16221c] text-sm font-semibold hover:bg-gray-50 transition flex items-center justify-center gap-2"
              >
                <FileSpreadsheet className="h-4.5 w-4.5 text-[#087b45]" aria-hidden="true" />
                <span>Export CSV</span>
              </motion.button>
            </div>
          </>
        )}
      </div>

      <DatePickerModal
        open={dailyDatePickerOpen}
        value={settings.selectedDate}
        title="Report Date"
        onSelect={(date) => updateSettings({ selectedDate: date })}
        onClose={() => setDailyDatePickerOpen(false)}
      />
    </div>
  );
};
