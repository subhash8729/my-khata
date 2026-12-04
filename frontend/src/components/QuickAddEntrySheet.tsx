import React, { useId, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Search, UserPlus, X } from 'lucide-react';
import type { CurrencyCode, PartySummary, TransactionType } from '../types/ledger';
import { formatMoney } from '../utils/currency';
import { ModalDialog } from './ModalDialog';

interface QuickAddEntrySheetProps {
  open: boolean;
  partySummaries: PartySummary[];
  currencyCode: CurrencyCode;
  onChoose: (partyId: string, type: TransactionType) => void;
  onAddParty: () => void;
  onClose: () => void;
}

export const QuickAddEntrySheet: React.FC<QuickAddEntrySheetProps> = ({
  open,
  partySummaries,
  currencyCode,
  onChoose,
  onAddParty,
  onClose,
}) => {
  const titleId = useId();
  const [query, setQuery] = useState('');

  const filtered = partySummaries.filter((s) =>
    s.party.name.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <ModalDialog open={open} onClose={onClose} labelledBy={titleId}>
      <div className="bg-[#087b45] px-5 py-4 text-white flex items-center justify-between">
        <h1 id={titleId} className="text-base font-semibold">
          Select Party &amp; Action
        </h1>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close party action picker"
          className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/15 transition"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-4 space-y-3 max-h-[75dvh] flex flex-col">
        {partySummaries.length > 4 ? (
          <search>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#607067]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search party..."
                aria-label="Search party"
                className="w-full rounded-xl border border-[#d6dfd9] bg-[#f6f8f7] py-2 pl-9 pr-3 text-sm text-[#16221c]"
              />
            </div>
          </search>
        ) : null}

        {partySummaries.length === 0 ? (
          <div className="py-8 text-center space-y-3">
            <p className="text-sm text-[#607067]">Add a party first to record Credit or Debit entries.</p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onAddParty();
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#087b45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#066337]"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Add Party
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#607067]">No matching party found.</p>
        ) : (
          <ul className="space-y-2 overflow-y-auto pr-0.5">
            {filtered.map(({ party, closingBalance }) => (
              <li
                key={party.id}
                className="rounded-xl border border-[#e4eae6] bg-[#f8faf9] p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-[#16221c] truncate">{party.name}</div>
                  <div
                    className={`text-xs font-semibold tabular-nums ${
                      closingBalance > 0
                        ? 'text-[#087b45]'
                        : closingBalance < 0
                        ? 'text-[#d32f2f]'
                        : 'text-[#607067]'
                    }`}
                  >
                    {formatMoney(closingBalance, currencyCode, { signed: true })}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onChoose(party.id, 'CREDIT');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#e6f4ec] px-2.5 py-2 text-xs font-semibold text-[#087b45] hover:bg-[#d5ecdf] active:scale-[0.97] transition"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    Credit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onChoose(party.id, 'DEBIT');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#fdecec] px-2.5 py-2 text-xs font-semibold text-[#d32f2f] hover:bg-red-100 active:scale-[0.97] transition"
                  >
                    <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Debit
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </ModalDialog>
  );
};
