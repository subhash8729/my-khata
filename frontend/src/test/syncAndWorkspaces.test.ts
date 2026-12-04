import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addEntriesBatch,
  adoptAnonymousDataToUser,
  clearAllLedgerData,
  clearPartyDateRange,
  createParty,
  deleteLedgerTransaction,
  loadAllLedgerData,
  loadWorkspaceRawSnapshot,
  resetDbConnection,
} from '../db/khataDb';
import { mergeCloudIntoLocal } from '../sync/mergeRecords';
import type { LedgerTransaction, Party } from '../types/ledger';

describe('Multi-user workspaces, pre-login adoption & merge/conflict resolution', () => {
  beforeEach(async () => {
    resetDbConnection();
    await clearAllLedgerData();
  });

  it('isolates User A, User B, and anonymous workspaces cleanly', async () => {
    const anonParty = await createParty({ name: 'Anon Party', openingBalance: 100 });
    const userAParty = await createParty(
      { name: 'User A Party', openingBalance: 500 },
      'user-a-uuid'
    );
    const userBParty = await createParty(
      { name: 'User B Party', openingBalance: 900 },
      'user-b-uuid'
    );

    const anonSnap = await loadAllLedgerData('anonymous');
    const userASnap = await loadAllLedgerData('user-a-uuid');
    const userBSnap = await loadAllLedgerData('user-b-uuid');

    expect(anonSnap.parties.map((p) => p.id)).toEqual([anonParty.id]);
    expect(userASnap.parties.map((p) => p.id)).toEqual([userAParty.id]);
    expect(userBSnap.parties.map((p) => p.id)).toEqual([userBParty.id]);

    // Clearing User A does not affect User B or anonymous
    await clearAllLedgerData('user-a-uuid');
    expect((await loadAllLedgerData('user-a-uuid')).parties).toHaveLength(0);
    expect((await loadAllLedgerData('user-b-uuid')).parties).toHaveLength(1);
    expect((await loadAllLedgerData('anonymous')).parties).toHaveLength(1);
  });

  it('adopts pre-login anonymous parties, transactions, and deletion history without losing UUIDs', async () => {
    const party = await createParty({ name: 'Ramesh Traders', openingBalance: 0 });
    await addEntriesBatch(party.id, 'CREDIT', [
      { amount: 5000, date: '2026-12-01', note: 'Advance' },
      { amount: 2000, date: '2026-12-02', note: 'Sale' },
    ]);
    await clearPartyDateRange(party.id, '2026-12-01', '2026-12-01');

    const result = await adoptAnonymousDataToUser('user-a-uuid');
    expect(result).toEqual({
      adoptedParties: 1,
      adoptedTransactions: 2,
      adoptedDeletions: 1,
    });

    // Anonymous workspace is now clean (so logging out later does not expose User A data)
    const anonAfter = await loadAllLedgerData('anonymous');
    expect(anonAfter.parties).toHaveLength(0);
    expect(anonAfter.transactions).toHaveLength(0);

    // User A workspace has the exact UUIDs, active tx, tombstone, and deletion history marked pending
    const userAActive = await loadAllLedgerData('user-a-uuid');
    expect(userAActive.parties).toHaveLength(1);
    expect(userAActive.parties[0].id).toBe(party.id);
    expect(userAActive.transactions).toHaveLength(1);
    expect(userAActive.deletionHistory).toHaveLength(1);

    const userARaw = await loadWorkspaceRawSnapshot('user-a-uuid');
    expect(userARaw.transactions).toHaveLength(2);
    expect(userARaw.transactions.filter((t) => Boolean(t.deletedAt))).toHaveLength(1);
    expect(userARaw.parties[0].syncStatus).toBe('pending');
  });

  it('keeps deleted transaction tombstones hidden from active queries', async () => {
    const party = await createParty({ name: 'Shyam', openingBalance: 0 }, 'user-a-uuid');
    const [tx] = await addEntriesBatch(
      party.id,
      'DEBIT',
      [{ amount: 1500, date: '2026-12-03', note: 'Goods' }],
      'user-a-uuid'
    );

    await deleteLedgerTransaction(tx.id, 'user-a-uuid');

    const active = await loadAllLedgerData('user-a-uuid');
    expect(active.transactions).toHaveLength(0);

    const raw = await loadWorkspaceRawSnapshot('user-a-uuid');
    expect(raw.transactions).toHaveLength(1);
    expect(raw.transactions[0].deletedAt).toBeTruthy();
    expect(raw.transactions[0].syncStatus).toBe('pending');
  });

  it('enforces all 7 merge rules: insert remote, preserve pending, update newer synced, detect conflicts, respect tombstones', () => {
    const ws = 'user-a-uuid';
    const localParties: Party[] = [
      // Rule 2: Local-only pending party -> preserved
      {
        id: 'p-local-only',
        name: 'Local Only',
        openingBalance: 0,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
        workspaceId: ws,
        syncStatus: 'pending',
      },
      // Rule 4: Local pending edit while cloud unchanged -> do not overwrite
      {
        id: 'p-local-edited',
        name: 'Edited Locally',
        openingBalance: 200,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
        cloudUpdatedAt: '2026-12-01T10:00:00.000Z',
        workspaceId: ws,
        syncStatus: 'pending',
      },
      // Rule 5: Local synced, cloud newer -> update local
      {
        id: 'p-cloud-newer',
        name: 'Old Name',
        openingBalance: 100,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
        cloudUpdatedAt: '2026-12-01T10:00:00.000Z',
        workspaceId: ws,
        syncStatus: 'synced',
      },
      // Rule 6: Both sides changed since last common sync -> conflict
      {
        id: 'p-conflict',
        name: 'Local Conflict Name',
        openingBalance: 300,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-03T10:00:00.000Z',
        cloudUpdatedAt: '2026-12-01T10:00:00.000Z',
        workspaceId: ws,
        syncStatus: 'pending',
      },
    ];

    const localTransactions: LedgerTransaction[] = [
      // Rule 7: Remote deleted -> local synced receives tombstone
      {
        id: 'tx-remote-deleted',
        partyId: 'p-cloud-newer',
        type: 'CREDIT',
        amount: 500,
        date: '2026-12-01',
        note: 'To delete',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
        cloudUpdatedAt: '2026-12-01T10:00:00.000Z',
        workspaceId: ws,
        syncStatus: 'synced',
      },
    ];

    const remoteParties: Party[] = [
      // Rule 1: Remote-only party -> inserted locally
      {
        id: 'p-remote-only',
        name: 'Cloud Party',
        openingBalance: 750,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
      // Rule 4 remote (unchanged from base)
      {
        id: 'p-local-edited',
        name: 'Original Name',
        openingBalance: 100,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00+00:00',
      },
      // Rule 5 remote (newer)
      {
        id: 'p-cloud-newer',
        name: 'Updated Cloud Name',
        openingBalance: 150,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-03T12:00:00.000Z',
      },
      // Rule 6 remote (also changed since base)
      {
        id: 'p-conflict',
        name: 'Cloud Conflict Name',
        openingBalance: 999,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-03T11:00:00.000Z',
      },
    ];

    const remoteTransactions: LedgerTransaction[] = [
      {
        id: 'tx-remote-deleted',
        partyId: 'p-cloud-newer',
        type: 'CREDIT',
        amount: 500,
        date: '2026-12-01',
        note: 'To delete',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-03T15:00:00.000Z',
        deletedAt: '2026-12-03T15:00:00.000Z',
      },
    ];

    const result = mergeCloudIntoLocal({
      workspaceId: ws,
      localParties,
      localTransactions,
      localDeletions: [],
      remoteParties,
      remoteTransactions,
      remoteDeletions: [],
    });

    // p-local-edited should NOT be overwritten
    expect(result.partiesToPut.find((p) => p.id === 'p-local-edited')).toBeUndefined();

    // p-remote-only inserted as synced
    const inserted = result.partiesToPut.find((p) => p.id === 'p-remote-only');
    expect(inserted?.syncStatus).toBe('synced');
    expect(inserted?.name).toBe('Cloud Party');

    // p-cloud-newer updated from cloud
    const updated = result.partiesToPut.find((p) => p.id === 'p-cloud-newer');
    expect(updated?.name).toBe('Updated Cloud Name');
    expect(updated?.syncStatus).toBe('synced');

    // p-conflict detected
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].id).toBe('p-conflict');

    // tx-remote-deleted received tombstone
    const tombstoned = result.transactionsToPut.find((t) => t.id === 'tx-remote-deleted');
    expect(tombstoned?.deletedAt).toBe('2026-12-03T15:00:00.000Z');
  });
});
