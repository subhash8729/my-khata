import type { SupabaseClient } from '@supabase/supabase-js';
import {
  applyWorkspaceSyncUpdates,
  loadWorkspaceRawSnapshot,
  saveWorkspaceSyncMeta,
} from '../db/khataDb';
import type {
  DeletionHistoryRecord,
  LedgerTransaction,
  Party,
  SyncConflictItem,
  SyncProgressState,
} from '../types/ledger';
import { mergeCloudIntoLocal } from './mergeRecords';

const PAGE_SIZE = 500;
const UPSERT_CHUNK_SIZE = 100;

interface RemotePartyRow {
  id: string;
  user_id: string;
  name: string;
  mobile: string | null;
  address: string | null;
  opening_balance: number | string;
  notes: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface RemoteTransactionRow {
  id: string;
  user_id: string;
  party_id: string;
  type: 'CREDIT' | 'DEBIT';
  amount: number | string;
  date: string;
  note: string;
  revision: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface RemoteDeletionRow {
  id: string;
  user_id: string;
  party_id: string;
  party_name: string;
  date_from: string;
  date_to: string;
  deleted_count: number;
  total_credit: number | string;
  total_debit: number | string;
  net_impact: number | string;
  balance_before: number | string;
  balance_after: number | string;
  deleted_local_date: string;
  deleted_at: string;
  updated_at: string;
}

function mapRemoteParty(row: RemotePartyRow): Party {
  return {
    id: row.id,
    name: row.name,
    mobile: row.mobile ?? undefined,
    address: row.address ?? undefined,
    openingBalance: Number(row.opening_balance) || 0,
    notes: row.notes ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    revision: row.revision ?? 1,
    workspaceId: row.user_id,
    userId: row.user_id,
  };
}

function mapRemoteTransaction(row: RemoteTransactionRow): LedgerTransaction {
  return {
    id: row.id,
    partyId: row.party_id,
    type: row.type,
    amount: Number(row.amount) || 0,
    date: row.date,
    note: row.note ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    revision: row.revision ?? 1,
    workspaceId: row.user_id,
    userId: row.user_id,
  };
}

function mapRemoteDeletion(row: RemoteDeletionRow): DeletionHistoryRecord {
  return {
    id: row.id,
    partyId: row.party_id,
    partyName: row.party_name,
    fromDate: row.date_from,
    toDate: row.date_to,
    deletedAt: row.deleted_at,
    deletedLocalDate: row.deleted_local_date,
    removedCount: row.deleted_count,
    removedCredit: Number(row.total_credit) || 0,
    removedDebit: Number(row.total_debit) || 0,
    netImpact: Number(row.net_impact) || 0,
    balanceBefore: Number(row.balance_before) || 0,
    balanceAfter: Number(row.balance_after) || 0,
    updatedAt: row.updated_at,
    workspaceId: row.user_id,
    userId: row.user_id,
  };
}

async function fetchPaginatedTable<T>(
  supabase: SupabaseClient,
  table: string,
  userId: string,
  orderBy: string
): Promise<T[]> {
  const results: T[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('user_id', userId)
      .order(orderBy, { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      throw new Error(`Failed to fetch ${table}: ${error.message}`);
    }

    const batch = (data ?? []) as T[];
    results.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return results;
}

export interface FetchCloudResult {
  fetchedTotal: number;
  mergedCount: number;
  conflicts: SyncConflictItem[];
  fetchedAt: string;
}

export async function fetchAndMergeCloudData(params: {
  supabase: SupabaseClient;
  userId: string;
  onProgress?: (progress: SyncProgressState) => void;
}): Promise<FetchCloudResult> {
  const { supabase, userId, onProgress } = params;
  const emit = (patch: Partial<SyncProgressState>) => {
    onProgress?.({
      mode: 'fetch',
      phase: 'parties',
      percent: 10,
      partiesDone: 0,
      partiesTotal: 1,
      transactionsDone: 0,
      transactionsTotal: 1,
      deletionsDone: 0,
      deletionsTotal: 1,
      totalSyncedRecords: 0,
      timestamp: null,
      errorMessage: null,
      ...patch,
    });
  };

  emit({ phase: 'parties', percent: 15 });
  const partyRows = await fetchPaginatedTable<RemotePartyRow>(
    supabase,
    'parties',
    userId,
    'created_at'
  );

  emit({ phase: 'transactions', percent: 48, partiesDone: 1 });
  const txRows = await fetchPaginatedTable<RemoteTransactionRow>(
    supabase,
    'transactions',
    userId,
    'created_at'
  );

  emit({ phase: 'deletions', percent: 78, partiesDone: 1, transactionsDone: 1 });
  const delRows = await fetchPaginatedTable<RemoteDeletionRow>(
    supabase,
    'deletion_events',
    userId,
    'deleted_at'
  );

  const remoteParties = partyRows.map(mapRemoteParty);
  const remoteTransactions = txRows.map(mapRemoteTransaction);
  const remoteDeletions = delRows.map(mapRemoteDeletion);

  const raw = await loadWorkspaceRawSnapshot(userId);
  const nowIso = new Date().toISOString();

  const merged = mergeCloudIntoLocal({
    workspaceId: userId,
    localParties: raw.parties,
    localTransactions: raw.transactions,
    localDeletions: raw.deletionHistory,
    remoteParties,
    remoteTransactions,
    remoteDeletions,
    nowIso,
  });

  const fetchedTotal = remoteParties.length + remoteTransactions.length + remoteDeletions.length;

  await applyWorkspaceSyncUpdates({
    partiesToPut: merged.partiesToPut,
    transactionsToPut: merged.transactionsToPut,
    deletionsToPut: merged.deletionsToPut,
    syncMeta: {
      ...raw.syncMeta,
      workspaceId: userId,
      lastFetchedAt: nowIso,
      lastError: null,
      syncedCount: fetchedTotal,
    },
  });

  emit({
    phase: 'complete',
    percent: 100,
    partiesDone: 1,
    transactionsDone: 1,
    deletionsDone: 1,
    totalSyncedRecords: fetchedTotal,
    timestamp: nowIso,
  });

  return {
    fetchedTotal,
    mergedCount: merged.mergedCount,
    conflicts: merged.conflicts,
    fetchedAt: nowIso,
  };
}

export interface SyncCloudResult {
  uploadedCount: number;
  fetchedMergedCount: number;
  conflicts: SyncConflictItem[];
  syncedAt: string;
}

export async function syncWorkspaceToCloud(params: {
  supabase: SupabaseClient;
  userId: string;
  onProgress?: (progress: SyncProgressState) => void;
}): Promise<SyncCloudResult> {
  const { supabase, userId, onProgress } = params;
  const raw = await loadWorkspaceRawSnapshot(userId);

  const pendingParties = raw.parties.filter((p) => (p.syncStatus ?? 'pending') === 'pending');
  const pendingTxs = raw.transactions.filter((t) => (t.syncStatus ?? 'pending') === 'pending');
  const pendingDeletions = raw.deletionHistory.filter(
    (d) => (d.syncStatus ?? 'pending') === 'pending'
  );

  const partiesTotal = pendingParties.length;
  const transactionsTotal = pendingTxs.length;
  const deletionsTotal = pendingDeletions.length;
  const grandTotal = Math.max(1, partiesTotal + transactionsTotal + deletionsTotal);

  let partiesDone = 0;
  let transactionsDone = 0;
  let deletionsDone = 0;

  const emitProgress = (
    phase: SyncProgressState['phase'],
    extra?: Partial<SyncProgressState>
  ) => {
    const completed = partiesDone + transactionsDone + deletionsDone;
    const percent =
      phase === 'complete'
        ? 100
        : Math.min(95, Math.max(8, Math.round((completed / grandTotal) * 90) + 5));
    onProgress?.({
      mode: 'sync',
      phase,
      percent,
      partiesDone,
      partiesTotal,
      transactionsDone,
      transactionsTotal,
      deletionsDone,
      deletionsTotal,
      totalSyncedRecords: completed,
      timestamp: null,
      errorMessage: null,
      ...extra,
    });
  };

  try {
    emitProgress('parties');

    // 1. Upload pending parties first (parent rows for FK constraints)
    for (let i = 0; i < pendingParties.length; i += UPSERT_CHUNK_SIZE) {
      const chunk = pendingParties.slice(i, i + UPSERT_CHUNK_SIZE);
      const payload = chunk.map((p) => ({
        id: p.id,
        user_id: userId,
        name: p.name,
        mobile: p.mobile ?? null,
        address: p.address ?? null,
        opening_balance: p.openingBalance,
        notes: p.notes ?? null,
        revision: p.revision ?? 1,
        created_at: p.createdAt,
        updated_at: p.updatedAt,
        deleted_at: p.deletedAt ?? null,
      }));

      const { error } = await supabase.from('parties').upsert(payload, { onConflict: 'id' });
      if (error) {
        throw new Error(`Failed to upload parties: ${error.message}`);
      }

      const nowIso = new Date().toISOString();
      await applyWorkspaceSyncUpdates({
        partiesToPut: chunk.map((p) => ({
          ...p,
          workspaceId: userId,
          userId,
          syncStatus: 'synced',
          syncedAt: nowIso,
          cloudUpdatedAt: p.updatedAt,
        })),
      });

      partiesDone += chunk.length;
      emitProgress('parties');
    }

    emitProgress('transactions');

    // 2. Upload pending transactions (including date-range / single tombstones)
    for (let i = 0; i < pendingTxs.length; i += UPSERT_CHUNK_SIZE) {
      const chunk = pendingTxs.slice(i, i + UPSERT_CHUNK_SIZE);
      const payload = chunk.map((t) => ({
        id: t.id,
        user_id: userId,
        party_id: t.partyId,
        type: t.type,
        amount: t.amount,
        date: t.date,
        note: t.note ?? '',
        revision: t.revision ?? 1,
        created_at: t.createdAt,
        updated_at: t.updatedAt,
        deleted_at: t.deletedAt ?? null,
      }));

      const { error } = await supabase.from('transactions').upsert(payload, { onConflict: 'id' });
      if (error) {
        throw new Error(`Failed to upload transactions: ${error.message}`);
      }

      const nowIso = new Date().toISOString();
      await applyWorkspaceSyncUpdates({
        transactionsToPut: chunk.map((t) => ({
          ...t,
          workspaceId: userId,
          userId,
          syncStatus: 'synced',
          syncedAt: nowIso,
          cloudUpdatedAt: t.updatedAt,
        })),
      });

      transactionsDone += chunk.length;
      emitProgress('transactions');
    }

    emitProgress('deletions');

    // 3. Upload pending deletion-history audit records
    for (let i = 0; i < pendingDeletions.length; i += UPSERT_CHUNK_SIZE) {
      const chunk = pendingDeletions.slice(i, i + UPSERT_CHUNK_SIZE);
      const payload = chunk.map((d) => ({
        id: d.id,
        user_id: userId,
        party_id: d.partyId,
        party_name: d.partyName,
        date_from: d.fromDate,
        date_to: d.toDate,
        deleted_count: d.removedCount,
        total_credit: d.removedCredit,
        total_debit: d.removedDebit,
        net_impact: d.netImpact,
        balance_before: d.balanceBefore,
        balance_after: d.balanceAfter,
        deleted_local_date: d.deletedLocalDate,
        deleted_at: d.deletedAt,
        updated_at: d.updatedAt ?? d.deletedAt,
      }));

      const { error } = await supabase
        .from('deletion_events')
        .upsert(payload, { onConflict: 'id' });
      if (error) {
        throw new Error(`Failed to upload deletion history: ${error.message}`);
      }

      const nowIso = new Date().toISOString();
      await applyWorkspaceSyncUpdates({
        deletionsToPut: chunk.map((d) => ({
          ...d,
          workspaceId: userId,
          userId,
          syncStatus: 'synced',
          syncedAt: nowIso,
        })),
      });

      deletionsDone += chunk.length;
      emitProgress('deletions');
    }

    // 4. Pull any newer cloud changes and merge safely
    const fetched = await fetchAndMergeCloudData({ supabase, userId });
    const syncedAt = new Date().toISOString();
    const afterRaw = await loadWorkspaceRawSnapshot(userId);
    const totalSyncedRecords =
      afterRaw.parties.filter((p) => !p.deletedAt).length +
      afterRaw.transactions.filter((t) => !t.deletedAt).length +
      afterRaw.deletionHistory.length;

    await saveWorkspaceSyncMeta({
      workspaceId: userId,
      lastFetchedAt: fetched.fetchedAt,
      lastSyncedAt: syncedAt,
      lastError: null,
      syncedCount: totalSyncedRecords,
    });

    emitProgress('complete', {
      totalSyncedRecords,
      timestamp: syncedAt,
    });

    return {
      uploadedCount: partiesDone + transactionsDone + deletionsDone,
      fetchedMergedCount: fetched.mergedCount,
      conflicts: fetched.conflicts,
      syncedAt,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Synchronization failed.';
    const latestMeta = (await loadWorkspaceRawSnapshot(userId)).syncMeta;
    await saveWorkspaceSyncMeta({
      ...latestMeta,
      workspaceId: userId,
      lastError: message,
    });
    throw err;
  }
}

export async function resolveConflictRecord(params: {
  userId: string;
  conflict: SyncConflictItem;
  resolution: 'keep_local' | 'use_cloud';
}): Promise<void> {
  const raw = await loadWorkspaceRawSnapshot(params.userId);
  const nowIso = new Date().toISOString();

  if (params.conflict.entityType === 'party') {
    const local = raw.parties.find((p) => p.id === params.conflict.id);
    const remote = params.conflict.remoteRecord as Party;
    if (!local) return;

    const updated: Party =
      params.resolution === 'use_cloud'
        ? {
            ...remote,
            workspaceId: params.userId,
            userId: params.userId,
            syncStatus: 'synced',
            syncedAt: nowIso,
            cloudUpdatedAt: remote.updatedAt,
          }
        : {
            ...local,
            updatedAt: nowIso,
            revision: (local.revision ?? 1) + 1,
            syncStatus: 'pending',
            cloudUpdatedAt: remote.updatedAt,
          };

    await applyWorkspaceSyncUpdates({ partiesToPut: [updated] });
    return;
  }

  const local = raw.transactions.find((t) => t.id === params.conflict.id);
  const remote = params.conflict.remoteRecord as LedgerTransaction;
  if (!local) return;

  const updated: LedgerTransaction =
    params.resolution === 'use_cloud'
      ? {
          ...remote,
          workspaceId: params.userId,
          userId: params.userId,
          syncStatus: 'synced',
          syncedAt: nowIso,
          cloudUpdatedAt: remote.updatedAt,
        }
      : {
          ...local,
          updatedAt: nowIso,
          revision: (local.revision ?? 1) + 1,
          syncStatus: 'pending',
          cloudUpdatedAt: remote.updatedAt,
        };

  await applyWorkspaceSyncUpdates({ transactionsToPut: [updated] });
}
