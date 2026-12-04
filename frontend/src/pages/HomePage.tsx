import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowUpRight,
  Calendar,
  ChevronRight,
  Lock,
  Menu,
  Plus,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  WifiOff,
} from 'lucide-react';
import { AnimatedMoney } from '../components/AnimatedNumber';
import { useAuthSync } from '../context/AuthSyncContext';
import { useLedger } from '../context/LedgerContext';
import { formatMoney } from '../utils/currency';
import { formatDisplayDate, formatShortDate } from '../utils/date';

interface HomePageProps {
  onOpenDrawer: () => void;
  onOpenDatePicker: () => void;
  onOpenPartyLedger: (partyId: string) => void;
  onAddParty: () => void;
  onOpenQuickAddEntry: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  onOpenDrawer,
  onOpenDatePicker,
  onOpenPartyLedger,
  onAddParty,
  onOpenQuickAddEntry,
}) => {
  const { settings, partySummaries, overallTotals, loading } = useLedger();
  const { isOnline, syncState, account, pendingCount, syncDataManual } = useAuthSync();
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);

  const filteredParties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? partySummaries.filter(
          (item) =>
            item.party.name.toLowerCase().includes(q) ||
            (item.party.mobile ?? '').toLowerCase().includes(q)
        )
      : partySummaries;

    return [...list].sort((a, b) => {
      if (a.lastTransactionDate && b.lastTransactionDate) {
        if (a.lastTransactionDate !== b.lastTransactionDate) {
          return b.lastTransactionDate.localeCompare(a.lastTransactionDate);
        }
      } else if (a.lastTransactionDate) {
        return -1;
      } else if (b.lastTransactionDate) {
        return 1;
      }
      return a.party.name.localeCompare(b.party.name);
    });
  }, [partySummaries, searchQuery]);

  return (
    <div className="flex flex-col min-h-full">
      {/* Classic Green Header */}
      <header className="bg-[#087b45] text-white px-4 py-3.5 safe-top-header flex items-center justify-between sticky top-0 z-20 shadow-sm">
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label="Open menu"
          className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/15 active:scale-95 transition"
        >
          <Menu className="h-6 w-6" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2 min-w-0 px-2">
          <h1 className="text-lg font-bold tracking-tight truncate">
            {settings.businessName}
          </h1>
          {!isOnline ? (
            <span
              title="Offline mode"
              className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-50 shrink-0"
            >
              <WifiOff className="h-3 w-3" aria-hidden="true" />
              <span>Offline</span>
            </span>
          ) : syncState === 'fetching' || syncState === 'syncing' ? (
            <span
              title={syncState === 'fetching' ? 'Fetching cloud data' : 'Syncing'}
              className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-50 shrink-0"
            >
              <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
            </span>
          ) : account && pendingCount > 0 ? (
            <button
              type="button"
              onClick={() => void syncDataManual().catch(() => {})}
              title={`${pendingCount} pending sync`}
              aria-label={`Sync ${pendingCount} pending records`}
              className="inline-flex items-center gap-1 rounded-full bg-amber-300/25 px-2 py-0.5 text-[10px] font-semibold text-amber-100 hover:bg-amber-300/35 shrink-0"
            >
              <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" />
              <span>{pendingCount}</span>
            </button>
          ) : null}
        </div>

        <button
          type="button"
          onClick={onOpenDatePicker}
          aria-label="Change selected date"
          className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/15 active:scale-95 transition"
        >
          <Calendar className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      <div className="flex-1 px-4 pt-3.5 pb-6 space-y-4">
        {/* Light-green Date Selector Pill */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.99 }}
          onClick={onOpenDatePicker}
          className="w-full flex items-center justify-between rounded-2xl bg-[#e6f4ec] border border-[#cde6d7] px-4 py-3 text-left transition hover:bg-[#dcefe4]"
        >
          <span className="flex items-center gap-2.5 text-[#16221c] font-semibold text-sm">
            <Calendar className="h-4.5 w-4.5 text-[#087b45]" aria-hidden="true" />
            <span>{formatDisplayDate(settings.selectedDate)}</span>
          </span>
          <Lock className="h-4 w-4 text-[#087b45]/80" aria-hidden="true" />
        </motion.button>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 gap-3">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="rounded-2xl bg-[#e8f6ee] border border-[#d2ecdd] p-3.5 text-center shadow-[0_1px_3px_rgba(8,123,69,0.06)]"
          >
            <div className="mx-auto mb-1 flex h-7 w-7 items-center justify-center rounded-full bg-white/80 text-[#087b45]">
              <ArrowUpRight className="h-4.5 w-4.5 stroke-[2.5]" aria-hidden="true" />
            </div>
            <div className="text-xs font-medium text-[#3c5949]">Total Credit</div>
            <div className="mt-0.5 text-lg sm:text-xl font-bold text-[#087b45] truncate">
              <AnimatedMoney value={overallTotals.totalCredit} currencyCode={settings.currencyCode} />
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.04 }}
            className="rounded-2xl bg-[#fdecec] border border-[#f9d6d6] p-3.5 text-center shadow-[0_1px_3px_rgba(211,47,47,0.06)]"
          >
            <div className="mx-auto mb-1 flex h-7 w-7 items-center justify-center rounded-full bg-white/80 text-[#d32f2f]">
              <ArrowDown className="h-4.5 w-4.5 stroke-[2.5]" aria-hidden="true" />
            </div>
            <div className="text-xs font-medium text-[#6e3b3b]">Total Debit</div>
            <div className="mt-0.5 text-lg sm:text-xl font-bold text-[#d32f2f] truncate">
              <AnimatedMoney value={overallTotals.totalDebit} currencyCode={settings.currencyCode} />
            </div>
          </motion.div>
        </div>

        {/* Parties Section Header */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <h2 className="text-base font-bold text-[#16221c]">Parties</h2>
          <div className="flex items-center gap-1.5">
            {partySummaries.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setShowSearch((prev) => !prev);
                  if (showSearch) setSearchQuery('');
                }}
                aria-label="Search parties"
                aria-expanded={showSearch}
                className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                  showSearch
                    ? 'border-[#087b45] bg-[#e6f4ec] text-[#087b45]'
                    : 'border-[#e4eae6] bg-white text-[#607067] hover:text-[#16221c]'
                }`}
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={onAddParty}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#e6f4ec] border border-[#cde6d7] px-3 py-1.5 text-xs font-semibold text-[#087b45] hover:bg-[#d8eee1] active:scale-[0.97] transition"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Party</span>
            </button>
          </div>
        </div>

        {/* Collapsible Search Bar */}
        {showSearch ? (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
          >
            <search>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#607067]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search party name or mobile..."
                  aria-label="Search party name or mobile"
                  className="w-full rounded-xl border border-[#d6dfd9] bg-white py-2.5 pl-10 pr-4 text-sm text-[#16221c]"
                />
              </div>
            </search>
          </motion.div>
        ) : null}

        {/* Party List */}
        {loading ? (
          <div className="space-y-2.5" aria-busy="true">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 rounded-2xl bg-gray-100 animate-pulse" />
            ))}
          </div>
        ) : partySummaries.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            className="rounded-2xl border border-dashed border-[#cde6d7] bg-[#f8fbf9] px-5 py-8 text-center"
          >
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#e6f4ec] text-[#087b45]">
              <Users className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="text-sm font-semibold text-[#16221c]">No parties yet</div>
            <p className="mt-1 text-xs text-[#607067]">
              Add your first customer or supplier to start recording entries offline.
            </p>
            <button
              type="button"
              onClick={onAddParty}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#087b45] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#066337] active:scale-[0.98] transition"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              <span>Add Party</span>
            </button>
          </motion.div>
        ) : filteredParties.length === 0 ? (
          <div className="rounded-2xl border border-[#e4eae6] bg-white px-4 py-6 text-center text-sm text-[#607067]">
            No parties match &ldquo;{searchQuery}&rdquo;.
          </div>
        ) : (
          <ul className="space-y-2.5">
            {filteredParties.map((summary, idx) => {
              const { party, closingBalance, lastTransactionDate } = summary;
              const balColor =
                closingBalance > 0
                  ? 'text-[#087b45]'
                  : closingBalance < 0
                  ? 'text-[#d32f2f]'
                  : 'text-[#607067]';

              return (
                <motion.li
                  key={party.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, delay: Math.min(idx * 0.03, 0.24) }}
                >
                  <button
                    type="button"
                    onClick={() => onOpenPartyLedger(party.id)}
                    className="w-full rounded-2xl border border-[#e4eae6] bg-white px-4 py-3 text-left shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:border-[#b9dbc7] hover:bg-[#fbfdfb] active:scale-[0.99] transition flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[15px] text-[#16221c] truncate">
                        {party.name}
                      </div>
                      <div className="text-xs text-[#607067] mt-0.5">
                        {lastTransactionDate
                          ? `Last: ${formatShortDate(lastTransactionDate)}`
                          : 'No entries yet'}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-[15px] font-bold tabular-nums ${balColor}`}>
                        {formatMoney(closingBalance, settings.currencyCode, { signed: true })}
                      </span>
                      <ChevronRight className="h-4 w-4 text-[#8c9b92]" aria-hidden="true" />
                    </div>
                  </button>
                </motion.li>
              );
            })}
          </ul>
        )}

        {/* Primary Add Entry Action Button */}
        <div className="pt-1">
          <motion.button
            type="button"
            whileTap={{ scale: 0.985 }}
            onClick={onOpenQuickAddEntry}
            className="w-full h-12 rounded-2xl bg-[#087b45] text-white font-semibold text-base shadow-sm hover:bg-[#066337] transition flex items-center justify-center gap-2"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            <span>Add Entry</span>
          </motion.button>
        </div>
      </div>
    </div>
  );
};
