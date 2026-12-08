import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  CalendarX2,
  History,
  Pencil,
  Search,
  Trash2,
  User,
  UserPlus,
} from 'lucide-react';
import { AnimatedMoney } from '../components/AnimatedNumber';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DateRangeDeleteModal } from '../components/DateRangeDeleteModal';
import { useLedger } from '../context/LedgerContext';
import type { LedgerTransaction, Party, TransactionType } from '../types/ledger';
import {
  calculatePartyRunningBalances,
  calculatePartySummary,
  compareTransactionsNewestFirst,
} from '../utils/accounting';
import { formatMoney } from '../utils/currency';
import { formatDateRange, formatDisplayDate, getMonthBounds, getYearBounds } from '../utils/date';

type FilterTab = 'ALL' | 'CREDIT' | 'DEBIT';
type PeriodFilter = 'ALL' | 'DAY' | 'MONTH' | 'YEAR';

interface PartyLedgerPageProps {
  selectedPartyId: string | null;
  onSelectParty: (partyId: string) => void;
  onBack: () => void;
  onAddEntry: (partyId: string, type: TransactionType) => void;
  onEditEntry: (tx: LedgerTransaction) => void;
  onEditParty: (party: Party) => void;
  onAddParty: () => void;
}

export const PartyLedgerPage: React.FC<PartyLedgerPageProps> = ({
  selectedPartyId,
  onSelectParty,
  onBack,
  onAddEntry,
  onEditEntry,
  onEditParty,
  onAddParty,
}) => {
  const {
    parties,
    transactions,
    deletionHistory,
    settings,
    removeTransaction,
    removeParty,
    clearDateRangeForParty,
  } = useLedger();

  const activeParty = useMemo(
    () => parties.find((p) => p.id === selectedPartyId) ?? parties[0] ?? null,
    [parties, selectedPartyId]
  );

  const [typeFilter, setTypeFilter] = useState<FilterTab>('ALL');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('ALL');
  const [filterDate, setFilterDate] = useState(settings.selectedDate);
  const [filterMonth, setFilterMonth] = useState(settings.selectedDate.slice(0, 7));
  const [filterYear, setFilterYear] = useState(settings.selectedDate.slice(0, 4));
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);

  const [deletingTx, setDeletingTx] = useState<LedgerTransaction | null>(null);
  const [deletingPartyConfirm, setDeletingPartyConfirm] = useState(false);
  const [rangeDeleteOpen, setRangeDeleteOpen] = useState(false);
  const [busyDelete, setBusyDelete] = useState(false);

  const partyTransactions = useMemo(
    () =>
      activeParty
        ? transactions
            .filter((t) => t.partyId === activeParty.id)
            .sort(compareTransactionsNewestFirst)
        : [],
    [activeParty, transactions]
  );

  const runningBalanceByTxId = useMemo(
    () =>
      activeParty
        ? calculatePartyRunningBalances(activeParty, partyTransactions)
        : new Map<string, number>(),
    [activeParty, partyTransactions]
  );

  const partyDeletionHistory = useMemo(
    () => (activeParty ? deletionHistory.filter((d) => d.partyId === activeParty.id) : []),
    [activeParty, deletionHistory]
  );

  const summary = useMemo(
    () => (activeParty ? calculatePartySummary(activeParty, partyTransactions) : null),
    [activeParty, partyTransactions]
  );

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return partyTransactions.filter((tx) => {
      if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;
      if (periodFilter === 'DAY' && tx.date !== filterDate) return false;
      if (periodFilter === 'MONTH') {
        const [y, m] = filterMonth.split('-').map(Number);
        if (y && m) {
          const { fromDate, toDate } = getMonthBounds(y, m);
          if (tx.date < fromDate || tx.date > toDate) return false;
        }
      }
      if (periodFilter === 'YEAR') {
        const y = Number(filterYear);
        if (y) {
          const { fromDate, toDate } = getYearBounds(y);
          if (tx.date < fromDate || tx.date > toDate) return false;
        }
      }
      if (q && !tx.note.toLowerCase().includes(q) && !formatDisplayDate(tx.date).toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [partyTransactions, typeFilter, periodFilter, filterDate, filterMonth, filterYear, searchQuery]);

  const handleDeleteTx = async () => {
    if (!deletingTx || busyDelete) return;
    try {
      setBusyDelete(true);
      await removeTransaction(deletingTx.id);
      setDeletingTx(null);
    } finally {
      setBusyDelete(false);
    }
  };

  const handleDeleteParty = async () => {
    if (!activeParty || busyDelete) return;
    try {
      setBusyDelete(true);
      await removeParty(activeParty.id);
      setDeletingPartyConfirm(false);
      onBack();
    } finally {
      setBusyDelete(false);
    }
  };

  const balance = summary?.closingBalance ?? 0;
  const balanceClass =
    balance > 0 ? 'text-[#087b45]' : balance < 0 ? 'text-[#d32f2f]' : 'text-[#607067]';

  return (
    <div className="flex flex-col min-h-full bg-[#f6f8f7]">
      {/* Green Header */}
      <header className="bg-[#087b45] text-white px-4 py-3.5 safe-top-header flex items-center justify-between sticky top-0 z-20 shadow-sm">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to home"
            className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/15 active:scale-95 transition"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <h1 className="text-lg font-bold tracking-tight">Party Ledger</h1>
        </div>

        {activeParty ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowSearch((v) => !v)}
              aria-label="Search entries"
              aria-expanded={showSearch}
              className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/15 transition"
            >
              <Search className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onEditParty(activeParty)}
              aria-label="Edit party details"
              className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/15 transition"
            >
              <Pencil className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setRangeDeleteOpen(true)}
              aria-label="Clear date range entries"
              className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/15 transition"
            >
              <CalendarX2 className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setDeletingPartyConfirm(true)}
              aria-label="Delete party"
              className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/15 transition"
            >
              <Trash2 className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </header>

      {!activeParty ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[#e6f4ec] text-[#087b45]">
            <User className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-[#16221c]">No party selected</h2>
          <p className="mt-1 text-sm text-[#607067]">Add a party to view and manage its ledger.</p>
          <button
            type="button"
            onClick={onAddParty}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#087b45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#066337]"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>Add Party</span>
          </button>
        </div>
      ) : (
        <div className="flex-1 px-4 py-4 space-y-3.5">
          {/* Quick Party Switcher when multiple parties exist */}
          {parties.length > 1 ? (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
              {parties.map((p) => {
                const selected = p.id === activeParty.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectParty(p.id)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? 'bg-[#087b45] text-white shadow-xs'
                        : 'bg-white border border-[#e4eae6] text-[#607067] hover:text-[#16221c]'
                    }`}
                  >
                    {p.name}
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Party Balance Card (Matches Screen 3) */}
          <motion.div
            key={activeParty.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl border border-[#e4eae6] bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)]"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#e6f4ec] text-[#087b45] shrink-0">
                <User className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-bold text-[#16221c] truncate">{activeParty.name}</h2>
                {(activeParty.mobile || activeParty.openingBalance !== 0) && (
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#607067]">
                    {activeParty.mobile ? <span>{activeParty.mobile}</span> : null}
                    {activeParty.openingBalance !== 0 ? (
                      <span>
                        Opening:{' '}
                        {formatMoney(activeParty.openingBalance, settings.currencyCode, {
                          signed: true,
                        })}
                      </span>
                    ) : null}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-3 border-t border-[#f0f3f1] pt-3 flex items-baseline justify-between">
              <span className="text-xs font-medium text-[#607067]">Balance</span>
              <div className={`text-2xl font-bold ${balanceClass}`}>
                <AnimatedMoney value={balance} currencyCode={settings.currencyCode} signed />
              </div>
            </div>
          </motion.div>

          {/* Separate Credit & Debit Action Buttons */}
          <div className="grid grid-cols-2 gap-3">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => onAddEntry(activeParty.id, 'CREDIT')}
              className="h-11 rounded-xl bg-[#087b45] text-white text-sm font-semibold shadow-xs hover:bg-[#066337] transition flex items-center justify-center gap-1.5"
            >
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              <span>Credit (Jama)</span>
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => onAddEntry(activeParty.id, 'DEBIT')}
              className="h-11 rounded-xl bg-[#d32f2f] text-white text-sm font-semibold shadow-xs hover:bg-red-700 transition flex items-center justify-center gap-1.5"
            >
              <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
              <span>Debit (Naam)</span>
            </motion.button>
          </div>

          {/* Filter Pill Tabs (All Entries / Credit / Debit) */}
          <div
            role="tablist"
            aria-label="Filter entries by type"
            className="grid grid-cols-3 rounded-xl bg-white border border-[#e4eae6] p-1"
          >
            {(['ALL', 'CREDIT', 'DEBIT'] as const).map((tab) => {
              const active = typeFilter === tab;
              const label = tab === 'ALL' ? 'All Entries' : tab === 'CREDIT' ? 'Credit' : 'Debit';
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTypeFilter(tab)}
                  className={`relative rounded-lg py-2 text-xs font-semibold transition ${
                    active ? 'text-white' : 'text-[#607067] hover:text-[#16221c]'
                  }`}
                >
                  {active ? (
                    <motion.span
                      layoutId="ledgerTypePill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-[#087b45]"
                    />
                  ) : null}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Search & Period Filters */}
          <AnimatePresence>
            {showSearch ? (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="space-y-2 overflow-hidden"
              >
                <search>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#607067]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search note or date..."
                      aria-label="Search party transactions"
                      className="w-full rounded-xl border border-[#d6dfd9] bg-white py-2 pl-9 pr-3 text-sm"
                    />
                  </div>
                </search>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(['ALL', 'DAY', 'MONTH', 'YEAR'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPeriodFilter(mode)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold border transition ${
                        periodFilter === mode
                          ? 'bg-[#e6f4ec] border-[#087b45] text-[#087b45]'
                          : 'bg-white border-[#e4eae6] text-[#607067]'
                      }`}
                    >
                      {mode === 'ALL'
                        ? 'All Dates'
                        : mode === 'DAY'
                        ? 'Daily'
                        : mode === 'MONTH'
                        ? 'Monthly'
                        : 'Yearly'}
                    </button>
                  ))}

                  {periodFilter === 'DAY' ? (
                    <input
                      type="date"
                      value={filterDate}
                      onChange={(e) => setFilterDate(e.target.value)}
                      aria-label="Filter day"
                      className="rounded-lg border border-[#d6dfd9] bg-white px-2 py-1 text-xs"
                    />
                  ) : periodFilter === 'MONTH' ? (
                    <input
                      type="month"
                      value={filterMonth}
                      onChange={(e) => setFilterMonth(e.target.value)}
                      aria-label="Filter month"
                      className="rounded-lg border border-[#d6dfd9] bg-white px-2 py-1 text-xs"
                    />
                  ) : periodFilter === 'YEAR' ? (
                    <input
                      type="number"
                      min={1900}
                      max={2100}
                      value={filterYear}
                      onChange={(e) => setFilterYear(e.target.value)}
                      aria-label="Filter year"
                      className="w-20 rounded-lg border border-[#d6dfd9] bg-white px-2 py-1 text-xs"
                    />
                  ) : null}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>

          {/* Deletion History Markers (Permanent Local Audit Trail) */}
          {partyDeletionHistory.length > 0 ? (
            <div className="space-y-2">
              {partyDeletionHistory.map((record) => (
                <div
                  key={record.id}
                  className="rounded-2xl border border-amber-200 bg-amber-50/75 px-3.5 py-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between font-bold text-amber-900">
                    <span className="flex items-center gap-1.5">
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Entries cleared</span>
                    </span>
                    <span>{formatDateRange(record.fromDate, record.toDate)}</span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[#5c4b23] tabular-nums">
                    <span>
                      Credit removed:{' '}
                      <strong className="text-[#087b45]">
                        {formatMoney(record.removedCredit, settings.currencyCode)}
                      </strong>
                    </span>
                    <span>
                      Debit removed:{' '}
                      <strong className="text-[#d32f2f]">
                        {formatMoney(record.removedDebit, settings.currencyCode)}
                      </strong>
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-1 text-[#5c4b23] tabular-nums pt-0.5 border-t border-amber-200/70">
                    <span>
                      Balance:{' '}
                      {formatMoney(record.balanceBefore, settings.currencyCode, { signed: true })} →{' '}
                      {formatMoney(record.balanceAfter, settings.currencyCode, { signed: true })}
                    </span>
                    <span className="font-bold">
                      Net impact: {formatMoney(record.netImpact, settings.currencyCode, { signed: true })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {/* Transactions List */}
          {filteredTransactions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#d6dfd9] bg-white px-4 py-8 text-center text-sm text-[#607067]">
              {partyTransactions.length === 0
                ? 'No entries yet. Tap Credit or Debit above to add the first entry.'
                : 'No entries match the current filter.'}
            </div>
          ) : (
            <ul className="space-y-2">
              <AnimatePresence initial={false}>
                {filteredTransactions.map((tx) => {
                  const isCredit = tx.type === 'CREDIT';
                  const runningBalance = runningBalanceByTxId.get(tx.id) ?? 0;
                  const runningBalanceClass =
                    runningBalance > 0
                      ? 'text-[#087b45]'
                      : runningBalance < 0
                      ? 'text-[#d32f2f]'
                      : 'text-[#607067]';
                  return (
                    <motion.li
                      key={tx.id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      transition={{ duration: 0.18 }}
                      className="rounded-2xl border border-[#e4eae6] bg-white px-3.5 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-[#607067]">
                            {formatDisplayDate(tx.date)}
                          </div>
                          <div className="text-sm font-semibold text-[#16221c] truncate mt-0.5">
                            {tx.note ? (
                              tx.note
                            ) : (
                              <span className="text-[#8c9b92] font-normal">No note</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-sm font-bold tabular-nums mr-1 ${
                              isCredit ? 'text-[#087b45]' : 'text-[#d32f2f]'
                            }`}
                          >
                            {formatMoney(isCredit ? tx.amount : -tx.amount, settings.currencyCode, {
                              signed: true,
                            })}
                          </span>

                          <button
                            type="button"
                            onClick={() => onEditEntry(tx)}
                            aria-label={`Edit entry ${tx.note || formatDisplayDate(tx.date)}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#607067] hover:bg-[#f1f5f2] hover:text-[#087b45] transition"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingTx(tx)}
                            aria-label={`Delete entry ${tx.note || formatDisplayDate(tx.date)}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#607067] hover:bg-red-50 hover:text-[#d32f2f] transition"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-1.5 pt-1.5 border-t border-[#f2f5f3] flex justify-end">
                        <span className={`text-[11px] font-semibold tabular-nums ${runningBalanceClass}`}>
                          Bal. {formatMoney(runningBalance, settings.currencyCode)}
                        </span>
                      </div>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          )}
        </div>
      )}

      {/* Delete Entry Confirmation Dialog (Screen 6) */}
      <ConfirmDialog
        open={Boolean(deletingTx)}
        title="Delete Entry?"
        description="Are you sure you want to delete this entry? Party balance will be recalculated automatically."
        busy={busyDelete}
        details={
          deletingTx ? (
            <div className="flex items-center justify-between">
              <span>
                {formatDisplayDate(deletingTx.date)}
                {deletingTx.note ? ` • ${deletingTx.note}` : ''}
              </span>
              <span
                className={`font-bold tabular-nums ${
                  deletingTx.type === 'CREDIT' ? 'text-[#087b45]' : 'text-[#d32f2f]'
                }`}
              >
                {formatMoney(
                  deletingTx.type === 'CREDIT' ? deletingTx.amount : -deletingTx.amount,
                  settings.currencyCode,
                  { signed: true }
                )}
              </span>
            </div>
          ) : null
        }
        onConfirm={handleDeleteTx}
        onCancel={() => setDeletingTx(null)}
      />

      {/* Delete Party Confirmation Dialog */}
      <ConfirmDialog
        open={deletingPartyConfirm}
        title="Delete Party?"
        description={
          activeParty
            ? `Deleting "${activeParty.name}" permanently removes this party, all ${partyTransactions.length} transaction(s), and its deletion history from this device.`
            : ''
        }
        confirmLabel="Delete Party"
        busy={busyDelete}
        onConfirm={handleDeleteParty}
        onCancel={() => setDeletingPartyConfirm(false)}
      />

      {/* Date-Range Deletion Modal */}
      {activeParty ? (
        <DateRangeDeleteModal
          open={rangeDeleteOpen}
          party={activeParty}
          transactions={transactions}
          currencyCode={settings.currencyCode}
          onConfirmClear={async (from, to) => {
            await clearDateRangeForParty(activeParty.id, from, to);
          }}
          onClose={() => setRangeDeleteOpen(false)}
        />
      ) : null}
    </div>
  );
};
