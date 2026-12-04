import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  addEntriesBatch,
  clearAllLedgerData,
  clearPartyDateRange,
  createParty,
  loadAllLedgerData,
  loadWorkspaceRawSnapshot,
  resetDbConnection,
} from '../db/khataDb';
import { fetchAndMergeCloudData, syncWorkspaceToCloud } from '../sync/cloudSync';

interface FakeCloudDb {
  parties: Map<string, Record<string, unknown>>;
  transactions: Map<string, Record<string, unknown>>;
  deletion_events: Map<string, Record<string, unknown>>;
  failOnTable?: string;
}

function createFakeSupabaseClient(cloud: FakeCloudDb): SupabaseClient {
  return {
    from(table: string) {
      const store =
        table === 'parties'
          ? cloud.parties
          : table === 'transactions'
          ? cloud.transactions
          : cloud.deletion_events;

      return {
        select() {
          const filters: Record<string, unknown> = {};
          const builder = {
            eq(col: string, val: unknown) {
              filters[col] = val;
              return builder;
            },
            order() {
              return builder;
            },
            async range(from: number, to: number) {
              if (cloud.failOnTable === `select:${table}`) {
                return { data: null, error: { message: 'Network timeout' } };
              }
              const all = [...store.values()].filter((row) =>
                Object.entries(filters).every(([k, v]) => row[k] === v)
              );
              return { data: all.slice(from, to + 1), error: null };
            },
          };
          return builder;
        },
        async upsert(rows: Array<Record<string, unknown>>) {
          if (cloud.failOnTable === `upsert:${table}`) {
            return { error: { message: 'Simulated mid-sync disconnect' } };
          }
          for (const row of rows) {
            store.set(String(row.id), row);
          }
          return { error: null };
        },
      };
    },
  } as unknown as SupabaseClient;
}

describe('Cloud Sync, Partial Failure Recovery & Date-Range Deletion Sync', () => {
  beforeEach(async () => {
    resetDbConnection();
    await clearAllLedgerData();
  });

  it('handles mid-sync failure safely, retries without duplicates, and syncs date-range deletions to another device', async () => {
    const userId = 'user-sync-1';
    const cloud: FakeCloudDb = {
      parties: new Map(),
      transactions: new Map(),
      deletion_events: new Map(),
    };
    const supabase = createFakeSupabaseClient(cloud);

    // Device 1 creates party + 2 entries + clears 1 date range
    const party = await createParty({ name: 'Kisan Store', openingBalance: 1000 }, userId);
    await addEntriesBatch(
      party.id,
      'CREDIT',
      [
        { amount: 4000, date: '2026-12-01', note: 'Advance' },
        { amount: 2500, date: '2026-12-03', note: 'Cash' },
      ],
      userId
    );
    await clearPartyDateRange(party.id, '2026-12-01', '2026-12-01', userId);

    // Simulate network drop during transactions upload after parties succeed
    cloud.failOnTable = 'upsert:transactions';
    await expect(syncWorkspaceToCloud({ supabase, userId })).rejects.toThrow(
      /Simulated mid-sync disconnect/
    );

    // Parties were marked synced; transactions & deletion event remain pending
    const afterPartial = await loadWorkspaceRawSnapshot(userId);
    expect(afterPartial.parties[0].syncStatus).toBe('synced');
    expect(afterPartial.transactions.every((t) => t.syncStatus === 'pending')).toBe(true);
    expect(afterPartial.deletionHistory[0].syncStatus).toBe('pending');

    // Retry when connection recovers -> succeeds with zero duplicates
    cloud.failOnTable = undefined;
    const res = await syncWorkspaceToCloud({ supabase, userId });
    expect(res.uploadedCount).toBe(3); // 2 tx (1 active + 1 tombstone) + 1 deletion event
    expect(cloud.parties.size).toBe(1);
    expect(cloud.transactions.size).toBe(2);
    expect(cloud.deletion_events.size).toBe(1);

    // Simulate Device 2 (fresh IndexedDB) fetching cloud data for the same user
    resetDbConnection();
    await clearAllLedgerData();
    const device2Fetch = await fetchAndMergeCloudData({ supabase, userId });
    expect(device2Fetch.fetchedTotal).toBe(4);

    // Device 2 sees 1 party, 1 active transaction (cleared tx stays deleted!), and 1 deletion history marker
    const device2Active = await loadAllLedgerData(userId);
    expect(device2Active.parties).toHaveLength(1);
    expect(device2Active.transactions).toHaveLength(1);
    expect(device2Active.transactions[0].amount).toBe(2500);
    expect(device2Active.deletionHistory).toHaveLength(1);
    expect(device2Active.deletionHistory[0].removedCredit).toBe(4000);
  });
});
