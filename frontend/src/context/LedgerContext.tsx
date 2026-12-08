import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  addEntriesBatch,
  clearAllLedgerData,
  clearPartyDateRange,
  createParty,
  deleteLedgerTransaction,
  deletePartyCascade,
  type EntryDraftInput,
  loadAllLedgerData,
  type PartyInput,
  updateLedgerTransaction,
  updateParty,
} from '../db/khataDb';
import { loadSettings, resetSettings, saveSettings } from '../db/settingsStorage';
import type {
  AppSettings,
  DeletionHistoryRecord,
  LedgerTransaction,
  Party,
  PartySummary,
  TransactionType,
} from '../types/ledger';
import { calculateAllPartySummaries, calculateOverallTotals } from '../utils/accounting';
import { ANONYMOUS_WORKSPACE } from '../db/khataDb';
import { useOptionalAuthSync } from './AuthSyncContext';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
}

interface LedgerContextValue {
  loading: boolean;
  error: string | null;
  parties: Party[];
  transactions: LedgerTransaction[];
  deletionHistory: DeletionHistoryRecord[];
  partySummaries: PartySummary[];
  overallTotals: { totalCredit: number; totalDebit: number; netBalance: number };
  settings: AppSettings;
  toasts: ToastItem[];
  showToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  reload: () => Promise<void>;
  addParty: (input: PartyInput) => Promise<Party>;
  editParty: (partyId: string, input: PartyInput) => Promise<Party>;
  removeParty: (partyId: string) => Promise<void>;
  saveEntries: (
    partyId: string,
    type: TransactionType,
    drafts: EntryDraftInput[]
  ) => Promise<LedgerTransaction[]>;
  editTransaction: (transactionId: string, patch: EntryDraftInput) => Promise<LedgerTransaction>;
  removeTransaction: (transactionId: string) => Promise<void>;
  clearDateRangeForParty: (
    partyId: string,
    fromDate: string,
    toDate: string
  ) => Promise<DeletionHistoryRecord>;
  wipeAllData: () => Promise<void>;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

export const LedgerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const authSync = useOptionalAuthSync();
  const activeWorkspaceId = authSync?.activeWorkspaceId ?? ANONYMOUS_WORKSPACE;
  const dataRevision = authSync?.dataRevision ?? 0;
  const authRefreshSyncStats = authSync?.refreshSyncStats;
  const refreshSyncStats = useCallback(async () => {
    await authRefreshSyncStats?.();
  }, [authRefreshSyncStats]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [parties, setParties] = useState<Party[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [deletionHistory, setDeletionHistory] = useState<DeletionHistoryRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message: string, tone: ToastItem['tone'] = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
  }, []);

  const reload = useCallback(async () => {
    try {
      setError(null);
      const snapshot = await loadAllLedgerData(activeWorkspaceId);
      setParties(snapshot.parties);
      setTransactions(snapshot.transactions);
      setDeletionHistory(snapshot.deletionHistory);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load local ledger data.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspaceId]);

  useEffect(() => {
    void reload();
  }, [reload, dataRevision]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        ...patch,
        businessName:
          patch.businessName !== undefined
            ? patch.businessName.trim().slice(0, 60) || 'My Khata'
            : prev.businessName,
        theme: 'light',
      };
      saveSettings(next);
      return next;
    });
  }, []);

  const addParty = useCallback(
    async (input: PartyInput) => {
      const created = await createParty(input, activeWorkspaceId);
      await reload();
      await refreshSyncStats();
      showToast(`Added "${created.name}"`);
      return created;
    },
    [activeWorkspaceId, reload, refreshSyncStats, showToast]
  );

  const editParty = useCallback(
    async (partyId: string, input: PartyInput) => {
      const updated = await updateParty(partyId, input, activeWorkspaceId);
      await reload();
      await refreshSyncStats();
      showToast(`Updated "${updated.name}"`);
      return updated;
    },
    [activeWorkspaceId, reload, refreshSyncStats, showToast]
  );

  const removeParty = useCallback(
    async (partyId: string) => {
      await deletePartyCascade(partyId, activeWorkspaceId);
      await reload();
      await refreshSyncStats();
      showToast('Party and its history deleted', 'info');
    },
    [activeWorkspaceId, reload, refreshSyncStats, showToast]
  );

  const saveEntries = useCallback(
    async (partyId: string, type: TransactionType, drafts: EntryDraftInput[]) => {
      const saved = await addEntriesBatch(partyId, type, drafts, activeWorkspaceId);
      await reload();
      await refreshSyncStats();
      showToast(saved.length > 1 ? `Saved ${saved.length} entries` : 'Entry saved');
      return saved;
    },
    [activeWorkspaceId, reload, refreshSyncStats, showToast]
  );

  const editTransaction = useCallback(
    async (transactionId: string, patch: EntryDraftInput) => {
      const updated = await updateLedgerTransaction(transactionId, patch, activeWorkspaceId);
      await reload();
      await refreshSyncStats();
      showToast('Entry updated');
      return updated;
    },
    [activeWorkspaceId, reload, refreshSyncStats, showToast]
  );

  const removeTransaction = useCallback(
    async (transactionId: string) => {
      await deleteLedgerTransaction(transactionId, activeWorkspaceId);
      await reload();
      await refreshSyncStats();
      showToast('Entry deleted', 'info');
    },
    [activeWorkspaceId, reload, refreshSyncStats, showToast]
  );

  const clearDateRangeForParty = useCallback(
    async (partyId: string, fromDate: string, toDate: string) => {
      const record = await clearPartyDateRange(partyId, fromDate, toDate, activeWorkspaceId);
      await reload();
      await refreshSyncStats();
      showToast(`Cleared ${record.removedCount} entries`);
      return record;
    },
    [activeWorkspaceId, reload, refreshSyncStats, showToast]
  );

  const wipeAllData = useCallback(async () => {
    await clearAllLedgerData(activeWorkspaceId);
    const defaults = resetSettings();
    setSettings(defaults);
    await reload();
    await refreshSyncStats();
    showToast('All local data cleared', 'info');
  }, [activeWorkspaceId, reload, refreshSyncStats, showToast]);

  const partySummaries = useMemo(
    () => calculateAllPartySummaries(parties, transactions),
    [parties, transactions]
  );

  const overallTotals = useMemo(
    () => calculateOverallTotals(parties, transactions),
    [parties, transactions]
  );

  const value = useMemo<LedgerContextValue>(
    () => ({
      loading,
      error,
      parties,
      transactions,
      deletionHistory,
      partySummaries,
      overallTotals,
      settings,
      toasts,
      showToast,
      dismissToast,
      updateSettings,
      reload,
      addParty,
      editParty,
      removeParty,
      saveEntries,
      editTransaction,
      removeTransaction,
      clearDateRangeForParty,
      wipeAllData,
    }),
    [
      loading,
      error,
      parties,
      transactions,
      deletionHistory,
      partySummaries,
      overallTotals,
      settings,
      toasts,
      showToast,
      dismissToast,
      updateSettings,
      reload,
      addParty,
      editParty,
      removeParty,
      saveEntries,
      editTransaction,
      removeTransaction,
      clearDateRangeForParty,
      wipeAllData,
    ]
  );

  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
};

export function useLedger(): LedgerContextValue {
  const ctx = useContext(LedgerContext);
  if (!ctx) {
    throw new Error('useLedger must be used inside LedgerProvider');
  }
  return ctx;
}
