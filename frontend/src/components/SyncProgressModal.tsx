import React, { useId } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CloudCheck,
  CloudDownload,
  CloudUpload,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import type { SyncProgressState } from '../types/ledger';
import { ModalDialog } from './ModalDialog';

interface SyncProgressModalProps {
  progress: SyncProgressState | null;
  onClose: () => void;
}

function formatSyncTimestamp(iso: string | null): string {
  if (!iso) return 'Just now';
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Just now';
  }
}

export const SyncProgressModal: React.FC<SyncProgressModalProps> = ({ progress, onClose }) => {
  const titleId = useId();
  const open = Boolean(progress);
  const canDismiss =
    !progress || progress.phase === 'complete' || progress.phase === 'error';

  const isComplete = progress?.phase === 'complete';
  const isError = progress?.phase === 'error';
  const isFetch = progress?.mode === 'fetch';

  const partyDone =
    progress &&
    (progress.phase === 'transactions' ||
      progress.phase === 'deletions' ||
      progress.phase === 'complete' ||
      (progress.partiesTotal > 0 && progress.partiesDone >= progress.partiesTotal));

  const txDone =
    progress &&
    (progress.phase === 'deletions' ||
      progress.phase === 'complete' ||
      (progress.transactionsTotal > 0 && progress.transactionsDone >= progress.transactionsTotal));

  const delDone =
    progress &&
    (progress.phase === 'complete' ||
      (progress.deletionsTotal > 0 && progress.deletionsDone >= progress.deletionsTotal));

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (canDismiss) onClose();
      }}
      labelledBy={titleId}
      lightDismiss={canDismiss}
    >
      {progress ? (
        <div className="relative p-6 text-center bg-white">
          {canDismiss ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sync dialog"
              className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-full text-[#607067] hover:bg-[#f1f5f2]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}

          {isComplete ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.25 }}
              className="space-y-4 pt-1"
            >
              <motion.div
                initial={{ scale: 0.5 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 380, damping: 22 }}
                className="mx-auto flex h-18 w-18 items-center justify-center rounded-full bg-[#e6f4ec] ring-8 ring-[#e6f4ec]/60"
              >
                <div className="flex h-13 w-13 items-center justify-center rounded-full bg-[#087b45] text-white shadow-sm">
                  <Check className="h-7 w-7 stroke-[3]" aria-hidden="true" />
                </div>
              </motion.div>

              <div>
                <h1 id={titleId} className="text-xl font-bold text-[#16221c]">
                  {isFetch ? 'Fetch Complete!' : 'Sync Complete!'}
                </h1>
                <p className="mt-1 text-sm text-[#607067]">Your data is up to date.</p>
              </div>

              <div className="rounded-2xl border border-[#e4eae6] bg-[#f8fbf9] divide-y divide-[#eef2ef] text-sm">
                <div className="px-4 py-3 flex items-center justify-between">
                  <span className="flex items-center gap-2 text-[#4c5b53] font-medium">
                    <CloudCheck className="h-4 w-4 text-[#087b45]" aria-hidden="true" />
                    <span>{isFetch ? 'Cloud Records' : 'Synced Records'}</span>
                  </span>
                  <span className="font-bold text-[#16221c] tabular-nums">
                    {progress.totalSyncedRecords}
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between">
                  <span className="flex items-center gap-2 text-[#4c5b53] font-medium">
                    <RefreshCw className="h-4 w-4 text-[#087b45]" aria-hidden="true" />
                    <span>{isFetch ? 'Last Fetch' : 'Last Sync'}</span>
                  </span>
                  <span className="font-semibold text-[#16221c] text-xs">
                    {formatSyncTimestamp(progress.timestamp)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full h-11 rounded-xl bg-[#087b45] text-sm font-semibold text-white hover:bg-[#066337] active:scale-[0.98] transition"
              >
                OK
              </button>
            </motion.div>
          ) : isError ? (
            <div className="space-y-4 pt-1">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-[#d32f2f]">
                <AlertCircle className="h-7 w-7" aria-hidden="true" />
              </div>
              <div>
                <h1 id={titleId} className="text-lg font-bold text-[#16221c]">
                  {isFetch ? 'Fetch Failed' : 'Sync Failed'}
                </h1>
                <p className="mt-1 text-sm text-[#607067]">
                  {progress.errorMessage || 'Unable to connect to cloud.'}
                </p>
              </div>
              <p className="rounded-xl bg-[#f6f8f7] border border-[#e4eae6] px-3 py-2 text-xs text-[#607067]">
                Your local ledger entries are safe on this device and can be synced again anytime.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="w-full h-11 rounded-xl bg-[#087b45] text-sm font-semibold text-white hover:bg-[#066337]"
              >
                Close
              </button>
            </div>
          ) : (
            <div className="space-y-4 pt-1">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                {isFetch ? (
                  <CloudDownload className="h-8 w-8 animate-bounce" aria-hidden="true" />
                ) : (
                  <CloudUpload className="h-8 w-8 animate-bounce" aria-hidden="true" />
                )}
              </div>

              <div>
                <h1 id={titleId} className="text-lg font-bold text-[#16221c]">
                  {isFetch ? 'Fetching Data...' : 'Syncing Data...'}
                </h1>
                <p className="mt-0.5 text-xs text-[#607067]">
                  {isFetch
                    ? 'Downloading latest data'
                    : `Uploading ${progress.partiesTotal + progress.transactionsTotal + progress.deletionsTotal} pending item(s) to cloud`}
                </p>
              </div>

              {/* Progress Bar */}
              <div className="space-y-1">
                <div className="h-3 w-full rounded-full bg-[#e8efea] overflow-hidden">
                  <motion.div
                    className="h-full rounded-full bg-[#087b45]"
                    initial={{ width: '5%' }}
                    animate={{ width: `${Math.max(5, progress.percent)}%` }}
                    transition={{ duration: 0.25 }}
                  />
                </div>
                <div className="text-right text-[11px] font-bold text-[#087b45] tabular-nums">
                  {progress.percent}%
                </div>
              </div>

              {/* Phase Checklist */}
              <div className="space-y-2.5 text-left text-sm pt-1">
                <div className="flex items-center gap-2.5">
                  {partyDone ? (
                    <CheckCircle2 className="h-4.5 w-4.5 text-[#087b45] shrink-0" aria-hidden="true" />
                  ) : progress.phase === 'parties' ? (
                    <Loader2 className="h-4.5 w-4.5 text-[#087b45] animate-spin shrink-0" aria-hidden="true" />
                  ) : (
                    <span className="h-4.5 w-4.5 rounded-full border-2 border-[#cfd9d3] shrink-0" />
                  )}
                  <span className="font-medium text-[#16221c]">
                    Parties{' '}
                    {!isFetch ? (
                      <span className="text-[#607067] tabular-nums">
                        ({progress.partiesDone}/{progress.partiesTotal})
                      </span>
                    ) : null}
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  {txDone ? (
                    <CheckCircle2 className="h-4.5 w-4.5 text-[#087b45] shrink-0" aria-hidden="true" />
                  ) : progress.phase === 'transactions' ? (
                    <Loader2 className="h-4.5 w-4.5 text-[#087b45] animate-spin shrink-0" aria-hidden="true" />
                  ) : (
                    <span className="h-4.5 w-4.5 rounded-full border-2 border-[#cfd9d3] shrink-0" />
                  )}
                  <span className="font-medium text-[#16221c]">
                    Transactions{' '}
                    {!isFetch ? (
                      <span className="text-[#607067] tabular-nums">
                        ({progress.transactionsDone}/{progress.transactionsTotal})
                      </span>
                    ) : null}
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  {delDone ? (
                    <CheckCircle2 className="h-4.5 w-4.5 text-[#087b45] shrink-0" aria-hidden="true" />
                  ) : progress.phase === 'deletions' ? (
                    <Loader2 className="h-4.5 w-4.5 text-[#087b45] animate-spin shrink-0" aria-hidden="true" />
                  ) : (
                    <span className="h-4.5 w-4.5 rounded-full border-2 border-[#cfd9d3] shrink-0" />
                  )}
                  <span className="font-medium text-[#16221c]">
                    Deletion History{' '}
                    {!isFetch ? (
                      <span className="text-[#607067] tabular-nums">
                        ({progress.deletionsDone}/{progress.deletionsTotal})
                      </span>
                    ) : null}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </ModalDialog>
  );
};
