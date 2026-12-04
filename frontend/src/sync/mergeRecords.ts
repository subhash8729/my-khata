import type {
  DeletionHistoryRecord,
  LedgerTransaction,
  Party,
  SyncConflictItem,
} from '../types/ledger';

export function toEpochMs(iso?: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function sameTimestamp(a?: string | null, b?: string | null): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return Math.abs(toEpochMs(a) - toEpochMs(b)) < 5;
}

function partyPayloadMatches(a: Party, b: Party): boolean {
  return (
    a.name === b.name &&
    (a.mobile ?? '') === (b.mobile ?? '') &&
    (a.address ?? '') === (b.address ?? '') &&
    a.openingBalance === b.openingBalance &&
    (a.notes ?? '') === (b.notes ?? '') &&
    Boolean(a.deletedAt) === Boolean(b.deletedAt)
  );
}

function txPayloadMatches(a: LedgerTransaction, b: LedgerTransaction): boolean {
  return (
    a.partyId === b.partyId &&
    a.type === b.type &&
    a.amount === b.amount &&
    a.date === b.date &&
    a.note === b.note &&
    Boolean(a.deletedAt) === Boolean(b.deletedAt)
  );
}

export interface MergeResult {
  partiesToPut: Party[];
  transactionsToPut: LedgerTransaction[];
  deletionsToPut: DeletionHistoryRecord[];
  conflicts: SyncConflictItem[];
  mergedCount: number;
}

/**
 * Merge remote cloud records into a user's local IndexedDB records without overwriting
 * pending local changes or resurrecting deleted records.
 */
export function mergeCloudIntoLocal(params: {
  workspaceId: string;
  localParties: Party[];
  localTransactions: LedgerTransaction[];
  localDeletions: DeletionHistoryRecord[];
  remoteParties: Party[];
  remoteTransactions: LedgerTransaction[];
  remoteDeletions: DeletionHistoryRecord[];
  nowIso?: string;
}): MergeResult {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const localPartyMap = new Map(params.localParties.map((p) => [p.id, p]));
  const localTxMap = new Map(params.localTransactions.map((t) => [t.id, t]));
  const localDelMap = new Map(params.localDeletions.map((d) => [d.id, d]));

  const partiesToPut: Party[] = [];
  const transactionsToPut: LedgerTransaction[] = [];
  const deletionsToPut: DeletionHistoryRecord[] = [];
  const conflicts: SyncConflictItem[] = [];
  let mergedCount = 0;

  for (const remote of params.remoteParties) {
    const local = localPartyMap.get(remote.id);

    if (!local) {
      partiesToPut.push({
        ...remote,
        workspaceId: params.workspaceId,
        userId: params.workspaceId,
        syncStatus: 'synced',
        syncedAt: nowIso,
        cloudUpdatedAt: remote.updatedAt,
      });
      mergedCount += 1;
      continue;
    }

    const localStatus = local.syncStatus ?? 'pending';

    if (localStatus === 'synced') {
      const remoteNewer = toEpochMs(remote.updatedAt) > toEpochMs(local.cloudUpdatedAt ?? local.updatedAt);
      const tombstoneChanged = Boolean(remote.deletedAt) !== Boolean(local.deletedAt);
      if (remoteNewer || tombstoneChanged || !partyPayloadMatches(local, remote)) {
        partiesToPut.push({
          ...remote,
          workspaceId: params.workspaceId,
          userId: params.workspaceId,
          syncStatus: 'synced',
          syncedAt: nowIso,
          cloudUpdatedAt: remote.updatedAt,
        });
        mergedCount += 1;
      }
      continue;
    }

    if (localStatus === 'pending') {
      if (!local.cloudUpdatedAt) {
        if (partyPayloadMatches(local, remote)) {
          partiesToPut.push({
            ...local,
            syncStatus: 'synced',
            syncedAt: nowIso,
            cloudUpdatedAt: remote.updatedAt,
          });
          mergedCount += 1;
        } else {
          partiesToPut.push({ ...local, syncStatus: 'conflict' });
          conflicts.push({
            entityType: 'party',
            id: local.id,
            label: local.name,
            localSummary: local.deletedAt ? 'Deleted locally' : `Opening: ${local.openingBalance}`,
            remoteSummary: remote.deletedAt ? 'Deleted in cloud' : `Opening: ${remote.openingBalance}`,
            localUpdatedAt: local.updatedAt,
            remoteUpdatedAt: remote.updatedAt,
            remoteRecord: remote,
          });
        }
        continue;
      }

      // Cloud unchanged since local base -> keep local pending without overwrite
      if (sameTimestamp(remote.updatedAt, local.cloudUpdatedAt)) {
        continue;
      }

      if (toEpochMs(remote.updatedAt) > toEpochMs(local.cloudUpdatedAt)) {
        if (partyPayloadMatches(local, remote)) {
          partiesToPut.push({
            ...local,
            syncStatus: 'synced',
            syncedAt: nowIso,
            cloudUpdatedAt: remote.updatedAt,
          });
        } else {
          partiesToPut.push({ ...local, syncStatus: 'conflict' });
          conflicts.push({
            entityType: 'party',
            id: local.id,
            label: local.name,
            localSummary: local.deletedAt ? 'Deleted locally' : `${local.name} (Opening: ${local.openingBalance})`,
            remoteSummary: remote.deletedAt ? 'Deleted in cloud' : `${remote.name} (Opening: ${remote.openingBalance})`,
            localUpdatedAt: local.updatedAt,
            remoteUpdatedAt: remote.updatedAt,
            remoteRecord: remote,
          });
        }
      }
      continue;
    }

    // Already in conflict
    if (localStatus === 'conflict') {
      conflicts.push({
        entityType: 'party',
        id: local.id,
        label: local.name,
        localSummary: local.deletedAt ? 'Deleted locally' : `${local.name} (Opening: ${local.openingBalance})`,
        remoteSummary: remote.deletedAt ? 'Deleted in cloud' : `${remote.name} (Opening: ${remote.openingBalance})`,
        localUpdatedAt: local.updatedAt,
        remoteUpdatedAt: remote.updatedAt,
        remoteRecord: remote,
      });
    }
  }

  for (const remote of params.remoteTransactions) {
    const local = localTxMap.get(remote.id);

    if (!local) {
      transactionsToPut.push({
        ...remote,
        workspaceId: params.workspaceId,
        userId: params.workspaceId,
        syncStatus: 'synced',
        syncedAt: nowIso,
        cloudUpdatedAt: remote.updatedAt,
      });
      mergedCount += 1;
      continue;
    }

    const localStatus = local.syncStatus ?? 'pending';

    if (localStatus === 'synced') {
      const remoteNewer = toEpochMs(remote.updatedAt) > toEpochMs(local.cloudUpdatedAt ?? local.updatedAt);
      const tombstoneChanged = Boolean(remote.deletedAt) !== Boolean(local.deletedAt);
      if (remoteNewer || tombstoneChanged || !txPayloadMatches(local, remote)) {
        transactionsToPut.push({
          ...remote,
          workspaceId: params.workspaceId,
          userId: params.workspaceId,
          syncStatus: 'synced',
          syncedAt: nowIso,
          cloudUpdatedAt: remote.updatedAt,
        });
        mergedCount += 1;
      }
      continue;
    }

    if (localStatus === 'pending') {
      if (!local.cloudUpdatedAt) {
        if (txPayloadMatches(local, remote)) {
          transactionsToPut.push({
            ...local,
            syncStatus: 'synced',
            syncedAt: nowIso,
            cloudUpdatedAt: remote.updatedAt,
          });
          mergedCount += 1;
        } else {
          transactionsToPut.push({ ...local, syncStatus: 'conflict' });
          conflicts.push({
            entityType: 'transaction',
            id: local.id,
            label: local.note || local.date,
            localSummary: local.deletedAt
              ? 'Deleted locally'
              : `${local.type} ${local.amount} on ${local.date}`,
            remoteSummary: remote.deletedAt
              ? 'Deleted in cloud'
              : `${remote.type} ${remote.amount} on ${remote.date}`,
            localUpdatedAt: local.updatedAt,
            remoteUpdatedAt: remote.updatedAt,
            remoteRecord: remote,
          });
        }
        continue;
      }

      if (sameTimestamp(remote.updatedAt, local.cloudUpdatedAt)) {
        continue;
      }

      if (toEpochMs(remote.updatedAt) > toEpochMs(local.cloudUpdatedAt)) {
        if (txPayloadMatches(local, remote)) {
          transactionsToPut.push({
            ...local,
            syncStatus: 'synced',
            syncedAt: nowIso,
            cloudUpdatedAt: remote.updatedAt,
          });
        } else {
          transactionsToPut.push({ ...local, syncStatus: 'conflict' });
          conflicts.push({
            entityType: 'transaction',
            id: local.id,
            label: local.note || local.date,
            localSummary: local.deletedAt
              ? 'Deleted locally'
              : `${local.type} ${local.amount} on ${local.date}`,
            remoteSummary: remote.deletedAt
              ? 'Deleted in cloud'
              : `${remote.type} ${remote.amount} on ${remote.date}`,
            localUpdatedAt: local.updatedAt,
            remoteUpdatedAt: remote.updatedAt,
            remoteRecord: remote,
          });
        }
      }
      continue;
    }

    if (localStatus === 'conflict') {
      conflicts.push({
        entityType: 'transaction',
        id: local.id,
        label: local.note || local.date,
        localSummary: local.deletedAt
          ? 'Deleted locally'
          : `${local.type} ${local.amount} on ${local.date}`,
        remoteSummary: remote.deletedAt
          ? 'Deleted in cloud'
          : `${remote.type} ${remote.amount} on ${remote.date}`,
        localUpdatedAt: local.updatedAt,
        remoteUpdatedAt: remote.updatedAt,
        remoteRecord: remote,
      });
    }
  }

  for (const remote of params.remoteDeletions) {
    const local = localDelMap.get(remote.id);
    if (!local) {
      deletionsToPut.push({
        ...remote,
        workspaceId: params.workspaceId,
        userId: params.workspaceId,
        syncStatus: 'synced',
        syncedAt: nowIso,
      });
      mergedCount += 1;
    } else if (local.syncStatus !== 'synced') {
      deletionsToPut.push({
        ...local,
        syncStatus: 'synced',
        syncedAt: nowIso,
      });
    }
  }

  return {
    partiesToPut,
    transactionsToPut,
    deletionsToPut,
    conflicts,
    mergedCount,
  };
}
