import React, { useId, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Check,
  FileText,
  Plus,
  Trash2,
} from 'lucide-react';
import { useLedger } from '../context/LedgerContext';
import type { LedgerTransaction, Party, TransactionType } from '../types/ledger';
import { getCurrencyConfig } from '../utils/currency';
import { isValidPlainDate } from '../utils/date';

interface EntryRowDraft {
  key: string;
  amount: string;
  date: string;
  note: string;
}

interface EntryFormPageProps {
  party: Party;
  transactionType: TransactionType;
  editingTransaction?: LedgerTransaction | null;
  onDone: () => void;
  onBack: () => void;
}

function makeDraftRow(defaultDate: string): EntryRowDraft {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    amount: '',
    date: defaultDate,
    note: '',
  };
}

export const EntryFormPage: React.FC<EntryFormPageProps> = ({
  party,
  transactionType,
  editingTransaction,
  onDone,
  onBack,
}) => {
  const { settings, saveEntries, editTransaction } = useLedger();
  const currency = getCurrencyConfig(settings.currencyCode);
  const isEdit = Boolean(editingTransaction);
  const formHeadingId = useId();

  const [rows, setRows] = useState<EntryRowDraft[]>(() => {
    if (editingTransaction) {
      return [
        {
          key: editingTransaction.id,
          amount: String(editingTransaction.amount),
          date: editingTransaction.date,
          note: editingTransaction.note,
        },
      ];
    }
    return [makeDraftRow(settings.selectedDate)];
  });

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const isCredit = transactionType === 'CREDIT';

  const updateRow = (key: string, field: keyof Omit<EntryRowDraft, 'key'>, value: string) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  };

  const addAnotherRow = () => {
    setRows((prev) => [
      ...prev,
      makeDraftRow(prev[prev.length - 1]?.date || settings.selectedDate),
    ]);
  };

  const removeRow = (key: string) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || savedSuccess) return;

    const parsedDrafts: Array<{ amount: number; date: string; note: string }> = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const prefix = rows.length > 1 ? `Entry #${i + 1}: ` : '';
      const amt = Number(row.amount.trim());
      if (!row.amount.trim() || !Number.isFinite(amt) || amt <= 0) {
        setErrorMsg(`${prefix}Enter a valid amount greater than 0.`);
        return;
      }
      if (!isValidPlainDate(row.date)) {
        setErrorMsg(`${prefix}Select a valid date.`);
        return;
      }
      const trimmedNote = row.note.trim();
      parsedDrafts.push({
        amount: amt,
        date: row.date,
        note: trimmedNote,
      });
    }

    try {
      setSubmitting(true);
      setErrorMsg(null);
      if (isEdit && editingTransaction) {
        await editTransaction(editingTransaction.id, parsedDrafts[0]);
      } else {
        await saveEntries(party.id, transactionType, parsedDrafts);
      }
      setSavedSuccess(true);
      window.setTimeout(() => {
        onDone();
      }, 420);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save entry.');
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col min-h-full bg-[#f6f8f7]">
      <header className="bg-[#087b45] text-white px-4 py-3.5 safe-top-header flex items-center gap-3 sticky top-0 z-20 shadow-sm">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to party ledger"
          className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/15 active:scale-95 transition"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <h1 id={formHeadingId} className="text-lg font-bold tracking-tight">
          {isEdit ? 'Edit Entry' : 'Add Entry'}
        </h1>
      </header>

      <div className="flex-1 p-4 space-y-4">
        {/* Inherited Read-only Context Banner (Party + Type) */}
        <div
          className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 ${
            isCredit
              ? 'bg-[#e8f6ee] border-[#c4e5d2] text-[#087b45]'
              : 'bg-[#fdecec] border-[#f6cdcd] text-[#d32f2f]'
          }`}
        >
          <div className="min-w-0">
            <div className="text-xs font-medium opacity-80">Party</div>
            <div className="text-sm font-bold text-[#16221c] truncate">{party.name}</div>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-white shrink-0 ${
              isCredit ? 'bg-[#087b45]' : 'bg-[#d32f2f]'
            }`}
          >
            {isCredit ? (
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isCredit ? 'Credit (Jama)' : 'Debit (Naam)'}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} aria-labelledby={formHeadingId} className="space-y-3.5">
          {errorMsg ? (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-[#d32f2f]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          ) : null}

          <AnimatePresence initial={false}>
            {rows.map((row, index) => {
              const amountId = `entry-amount-${row.key}`;
              const dateId = `entry-date-${row.key}`;
              const noteId = `entry-note-${row.key}`;

              return (
                <motion.div
                  key={row.key}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8, scale: 0.98 }}
                  transition={{ duration: 0.2 }}
                  className="rounded-2xl border border-[#e4eae6] bg-white p-4 space-y-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                >
                  {rows.length > 1 ? (
                    <div className="flex items-center justify-between pb-1 border-b border-[#f0f3f1]">
                      <span className="text-xs font-bold uppercase tracking-wide text-[#607067]">
                        Entry #{index + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeRow(row.key)}
                        aria-label={`Remove entry ${index + 1}`}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#d32f2f] hover:bg-red-50 transition"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    </div>
                  ) : null}

                  {/* Field 1: Amount */}
                  <div className="space-y-1">
                    <label htmlFor={amountId} className="block text-sm font-medium text-[#16221c]">
                      Amount <span className="text-[#d32f2f]" aria-hidden="true">*</span>
                    </label>
                    <div className="relative flex items-center">
                      <span
                        className="pointer-events-none absolute left-3.5 text-base font-bold text-[#607067]"
                        aria-hidden="true"
                      >
                        {currency.symbol}
                      </span>
                      <input
                        id={amountId}
                        name={`amount-${index}`}
                        type="text"
                        inputMode="decimal"
                        required
                        autoFocus={index === 0}
                        pattern="^\d+(\.\d{1,2})?$"
                        value={row.amount}
                        onChange={(e) => updateRow(row.key, 'amount', e.target.value)}
                        placeholder="0"
                        enterKeyHint="next"
                        className="w-full rounded-xl border border-[#cfd9d3] bg-white py-3 pl-10 pr-4 text-lg font-bold text-[#16221c] tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Field 2: Date */}
                  <div className="space-y-1">
                    <label htmlFor={dateId} className="block text-sm font-medium text-[#16221c]">
                      Date <span className="text-[#d32f2f]" aria-hidden="true">*</span>
                    </label>
                    <div className="relative flex items-center">
                      <Calendar
                        className="pointer-events-none absolute left-3.5 h-4.5 w-4.5 text-[#607067]"
                        aria-hidden="true"
                      />
                      <input
                        id={dateId}
                        name={`date-${index}`}
                        type="date"
                        required
                        value={row.date}
                        onChange={(e) => updateRow(row.key, 'date', e.target.value)}
                        className="w-full rounded-xl border border-[#cfd9d3] bg-white py-2.5 pl-10 pr-3.5 text-sm font-medium text-[#16221c]"
                      />
                    </div>
                  </div>

                  {/* Field 3: Note (Optional) */}
                  <div className="space-y-1">
                    <label htmlFor={noteId} className="block text-sm font-medium text-[#16221c]">
                      Note <span className="text-xs font-normal text-[#607067]">(Optional)</span>
                    </label>
                    <div className="relative flex items-center">
                      <FileText
                        className="pointer-events-none absolute left-3.5 h-4.5 w-4.5 text-[#607067]"
                        aria-hidden="true"
                      />
                      <input
                        id={noteId}
                        name={`note-${index}`}
                        type="text"
                        maxLength={200}
                        value={row.note}
                        onChange={(e) => updateRow(row.key, 'note', e.target.value)}
                        placeholder="Short description (optional)"
                        enterKeyHint="done"
                        className="w-full rounded-xl border border-[#cfd9d3] bg-white py-2.5 pl-10 pr-3.5 text-sm text-[#16221c]"
                      />
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>

          {!isEdit ? (
            <button
              type="button"
              onClick={addAnotherRow}
              disabled={submitting || savedSuccess}
              className="w-full h-11 rounded-xl border border-dashed border-[#087b45] bg-[#e8f6ee] text-sm font-semibold text-[#087b45] hover:bg-[#daf0e3] active:scale-[0.99] transition flex items-center justify-center gap-2"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Another</span>
            </button>
          ) : null}

          {isEdit ? (
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                disabled={submitting || savedSuccess}
                onClick={onBack}
                className="h-12 rounded-2xl border border-[#d6dfd9] bg-white text-sm font-semibold text-[#16221c] hover:bg-gray-50 transition"
              >
                Cancel
              </button>
              <motion.button
                type="submit"
                whileTap={{ scale: 0.985 }}
                disabled={submitting || savedSuccess}
                className="h-12 rounded-2xl bg-[#087b45] text-sm font-semibold text-white hover:bg-[#066337] shadow-sm transition flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {savedSuccess ? (
                  <>
                    <Check className="h-5 w-5" aria-hidden="true" />
                    <span>Updated</span>
                  </>
                ) : submitting ? (
                  <span>Updating...</span>
                ) : (
                  <span>Update</span>
                )}
              </motion.button>
            </div>
          ) : (
            <motion.button
              type="submit"
              whileTap={{ scale: 0.985 }}
              disabled={submitting || savedSuccess}
              className={`w-full h-12 rounded-2xl text-base font-semibold text-white shadow-sm transition flex items-center justify-center gap-2 disabled:opacity-75 ${
                isCredit
                  ? 'bg-[#087b45] hover:bg-[#066337]'
                  : 'bg-[#d32f2f] hover:bg-red-700'
              }`}
            >
              {savedSuccess ? (
                <>
                  <Check className="h-5 w-5" aria-hidden="true" />
                  <span>Saved</span>
                </>
              ) : submitting ? (
                <span>Saving...</span>
              ) : rows.length > 1 ? (
                <span>Save {rows.length} Entries</span>
              ) : (
                <span>Save Entry</span>
              )}
            </motion.button>
          )}
        </form>
      </div>
    </div>
  );
};
