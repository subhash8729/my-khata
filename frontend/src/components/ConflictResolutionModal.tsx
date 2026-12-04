import React, { useId, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { SyncConflictItem } from '../types/ledger';
import { ModalDialog } from './ModalDialog';

interface ConflictResolutionModalProps {
  open: boolean;
  conflicts: SyncConflictItem[];
  onResolve: (conflict: SyncConflictItem, resolution: 'keep_local' | 'use_cloud') => Promise<void>;
  onClose: () => void;
}

export const ConflictResolutionModal: React.FC<ConflictResolutionModalProps> = ({
  open,
  conflicts,
  onResolve,
  onClose,
}) => {
  const titleId = useId();
  const [busyId, setBusyId] = useState<string | null>(null);

  const handlePick = async (item: SyncConflictItem, choice: 'keep_local' | 'use_cloud') => {
    if (busyId) return;
    try {
      setBusyId(item.id);
      await onResolve(item, choice);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ModalDialog open={open} onClose={onClose} labelledBy={titleId}>
      <div className="bg-[#087b45] px-5 py-4 text-white flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4.5 w-4.5" aria-hidden="true" />
          <h1 id={titleId} className="text-base font-semibold">
            Sync Conflicts ({conflicts.length})
          </h1>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close conflict resolver"
          className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/15"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-4 space-y-3 max-h-[70vh] overflow-y-auto">
        {conflicts.length === 0 ? (
          <div className="py-6 text-center text-sm text-[#607067]">
            All conflicts resolved.
          </div>
        ) : (
          conflicts.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-2.5 text-xs"
            >
              <div className="flex items-center justify-between font-bold text-[#16221c] text-sm">
                <span className="truncate">{item.label}</span>
                <span className="uppercase text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                  {item.entityType}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-white border border-[#e4eae6] p-2">
                  <div className="font-semibold text-[#087b45]">This Device</div>
                  <div className="mt-0.5 text-[#16221c]">{item.localSummary}</div>
                </div>
                <div className="rounded-lg bg-white border border-[#e4eae6] p-2">
                  <div className="font-semibold text-blue-700">Cloud</div>
                  <div className="mt-0.5 text-[#16221c]">{item.remoteSummary}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => handlePick(item, 'keep_local')}
                  className="h-9 rounded-lg border border-[#087b45] bg-white text-[#087b45] font-semibold hover:bg-[#e6f4ec] disabled:opacity-50"
                >
                  Keep Local
                </button>
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => handlePick(item, 'use_cloud')}
                  className="h-9 rounded-lg bg-[#087b45] text-white font-semibold hover:bg-[#066337] disabled:opacity-50"
                >
                  Use Cloud
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </ModalDialog>
  );
};
