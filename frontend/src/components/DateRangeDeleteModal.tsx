import React, { useEffect, useId, useMemo, useState } from 'react';
import { AlertCircle, CalendarX2, Trash2, X } from 'lucide-react';
import type { CurrencyCode, LedgerTransaction, Party } from '../types/ledger';
import { previewDateRangeDeletion } from '../utils/accounting';
import { formatMoney } from '../utils/currency';
import { formatDateRange, getTodayLocalDate, isValidPlainDate, shiftPlainDate } from '../utils/date';
import { ModalDialog } from './ModalDialog';

interface DateRangeDeleteModalProps {
  open: boolean;
  party: Party;
  transactions: LedgerTransaction[];
  currencyCode: CurrencyCode;
  onConfirmClear: (fromDate: string, toDate: string) => Promise<void>;
  onClose: () => void;
}

export const DateRangeDeleteModal: React.FC<DateRangeDeleteModalProps> = ({
  open,
  party,
  transactions,
  currencyCode,
  onConfirmClear,
  onClose,
}) => {
  const titleId = useId();
  const fromId = useId();
  const toId = useId();

  const today = getTodayLocalDate();
  const [fromDate, setFromDate] = useState(shiftPlainDate(today, -30));
  const [toDate, setToDate] = useState(today);
  const [confirmStep, setConfirmStep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const partyDates = transactions
      .filter((t) => t.partyId === party.id)
      .map((t) => t.date)
      .sort();
    setFromDate(partyDates[0] ?? shiftPlainDate(today, -30));
    setToDate(partyDates[partyDates.length - 1] ?? today);
    setConfirmStep(false);
    setSubmitting(false);
    setErrorMsg(null);
  }, [open, party.id, transactions, today]);

  const validRange =
    isValidPlainDate(fromDate) && isValidPlainDate(toDate) && fromDate <= toDate;

  const preview = useMemo(() => {
    if (!validRange) return null;
    return previewDateRangeDeletion(party, transactions, fromDate, toDate);
  }, [validRange, party, transactions, fromDate, toDate]);

  const handleReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validRange) {
      setErrorMsg('From date must be on or before To date.');
      return;
    }
    if (!preview || preview.removedCount === 0) {
      setErrorMsg('No entries found in the selected date range.');
      return;
    }
    setErrorMsg(null);
    setConfirmStep(true);
  };

  const handleFinalConfirm = async () => {
    if (submitting || !preview || preview.removedCount === 0) return;
    try {
      setSubmitting(true);
      setErrorMsg(null);
      await onConfirmClear(fromDate, toDate);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to clear entries.');
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog open={open} onClose={() => !submitting && onClose()} labelledBy={titleId} lightDismiss={!submitting}>
      <div className="bg-[#d32f2f] px-5 py-4 text-white flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <CalendarX2 className="h-5 w-5" aria-hidden="true" />
          <h1 id={titleId} className="text-base font-semibold">
            Clear Date Range
          </h1>
        </div>
        <button
          type="button"
          disabled={submitting}
          onClick={onClose}
          aria-label="Close clear date range modal"
          className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/15 transition"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-5 space-y-4">
        {errorMsg ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-[#d32f2f]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        {!confirmStep ? (
          <form onSubmit={handleReview} className="space-y-4">
            <div className="rounded-xl bg-[#f6f8f7] border border-[#e4eae6] px-3.5 py-2.5 text-sm">
              <span className="text-[#607067]">Party: </span>
              <span className="font-bold text-[#16221c]">{party.name}</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor={fromId} className="block text-xs font-semibold text-[#607067]">
                  From
                </label>
                <input
                  id={fromId}
                  type="date"
                  required
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full rounded-xl border border-[#cfd9d3] bg-white px-2.5 py-2 text-sm text-[#16221c]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor={toId} className="block text-xs font-semibold text-[#607067]">
                  To
                </label>
                <input
                  id={toId}
                  type="date"
                  required
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full rounded-xl border border-[#cfd9d3] bg-white px-2.5 py-2 text-sm text-[#16221c]"
                />
              </div>
            </div>

            {preview ? (
              <div className="rounded-xl border border-[#e4eae6] bg-[#fafcfb] p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#607067]">Entries in range</span>
                  <span className="font-bold text-[#16221c]">{preview.removedCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#607067]">Credit to remove</span>
                  <span className="font-semibold text-[#087b45] tabular-nums">
                    {formatMoney(preview.removedCredit, currencyCode)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#607067]">Debit to remove</span>
                  <span className="font-semibold text-[#d32f2f] tabular-nums">
                    {formatMoney(preview.removedDebit, currencyCode)}
                  </span>
                </div>
                <div className="border-t border-[#e4eae6] pt-1.5 flex justify-between">
                  <span className="text-[#607067]">Net balance impact</span>
                  <span className="font-bold text-[#16221c] tabular-nums">
                    {formatMoney(preview.netImpact, currencyCode, { signed: true })}
                  </span>
                </div>
              </div>
            ) : null}

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 h-11 rounded-xl border border-[#d6dfd9] bg-white text-sm font-semibold text-[#16221c] hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!preview || preview.removedCount === 0}
                className="flex-1 h-11 rounded-xl bg-[#d32f2f] text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-45 transition"
              >
                Continue
              </button>
            </div>
          </form>
        ) : preview ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-[#d32f2f] shrink-0">
                <Trash2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#16221c]">Confirm Clear Entries</h2>
                <p className="text-xs text-[#607067]">
                  A permanent deletion record will remain in this party&apos;s ledger.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-red-200 bg-red-50/60 p-3.5 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#607067]">Party</span>
                <span className="font-bold text-[#16221c]">{party.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#607067]">Date range</span>
                <span className="font-semibold text-[#16221c]">
                  {formatDateRange(fromDate, toDate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#607067]">Transactions</span>
                <span className="font-bold text-[#16221c]">{preview.removedCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#607067]">Credit removed</span>
                <span className="font-semibold text-[#087b45] tabular-nums">
                  {formatMoney(preview.removedCredit, currencyCode)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#607067]">Debit removed</span>
                <span className="font-semibold text-[#d32f2f] tabular-nums">
                  {formatMoney(preview.removedDebit, currencyCode)}
                </span>
              </div>
              <div className="border-t border-red-200 pt-1.5 flex justify-between">
                <span className="text-[#607067]">Balance before → after</span>
                <span className="font-bold text-[#16221c] tabular-nums">
                  {formatMoney(preview.balanceBefore, currencyCode, { signed: true })} →{' '}
                  {formatMoney(preview.balanceAfter, currencyCode, { signed: true })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#607067]">Net impact</span>
                <span className="font-bold text-[#d32f2f] tabular-nums">
                  {formatMoney(preview.netImpact, currencyCode, { signed: true })}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                autoFocus
                disabled={submitting}
                onClick={() => setConfirmStep(false)}
                className="h-11 rounded-xl border border-[#d6dfd9] bg-white text-sm font-semibold text-[#16221c] hover:bg-gray-50"
              >
                Back
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleFinalConfirm}
                className="h-11 rounded-xl bg-[#d32f2f] text-sm font-semibold text-white hover:bg-red-700 active:scale-[0.98] transition disabled:opacity-60"
              >
                {submitting ? 'Clearing...' : 'Clear Entries'}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </ModalDialog>
  );
};
