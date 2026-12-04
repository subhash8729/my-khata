import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addEntriesBatch,
  clearAllLedgerData,
  clearPartyDateRange,
  createParty,
  deleteLedgerTransaction,
  loadAllLedgerData,
  resetDbConnection,
  updateLedgerTransaction,
} from '../db/khataDb';
import { calculatePartySummary } from '../utils/accounting';

describe('IndexedDB persistence & atomic transactions', () => {
  beforeEach(async () => {
    resetDbConnection();
    await clearAllLedgerData();
  });

  it('persists parties, multi-entry batches, edits, deletions, and date-range audit history across restarts', async () => {
    const party = await createParty({ name: 'Ramesh Traders', openingBalance: 1000 });

    await expect(createParty({ name: 'ramesh traders', openingBalance: 0 })).rejects.toThrow(
      /already exists/i
    );

    await addEntriesBatch(party.id, 'CREDIT', [
      { amount: 12000, date: '2026-01-15', note: 'Advance' },
      { amount: 5000, date: '2026-02-20', note: '' },
    ]);
    await addEntriesBatch(party.id, 'DEBIT', [
      { amount: 3000, date: '2026-03-05', note: 'Return' },
      { amount: 2000, date: '2026-05-10', note: 'Goods sent' },
    ]);

    // Reject atomic batch when one entry is invalid
    await expect(
      addEntriesBatch(party.id, 'CREDIT', [
        { amount: 100, date: '2026-06-01', note: 'Valid row' },
        { amount: 0, date: '2026-06-02', note: 'Invalid zero amount' },
      ])
    ).rejects.toThrow();

    // Simulate app restart by closing/resetting connection
    resetDbConnection();
    let snap = await loadAllLedgerData();
    expect(snap.parties).toHaveLength(1);
    expect(snap.transactions).toHaveLength(4);

    // Edit one entry and delete another
    const mayTx = snap.transactions.find((t) => t.date === '2026-05-10')!;
    await updateLedgerTransaction(mayTx.id, {
      amount: 2500,
      date: '2026-05-11',
      note: 'Updated goods sent',
    });

    const febTx = snap.transactions.find((t) => t.date === '2026-02-20')!;
    await deleteLedgerTransaction(febTx.id);

    snap = await loadAllLedgerData();
    expect(snap.transactions).toHaveLength(3);
    expect(calculatePartySummary(party, snap.transactions).closingBalance).toBe(
      1000 + 12000 - 3000 - 2500
    );

    // Clear Jan-Apr date range and verify permanent deletion history record
    const record = await clearPartyDateRange(party.id, '2026-01-01', '2026-04-01');
    expect(record.removedCount).toBe(2);
    expect(record.removedCredit).toBe(12000);
    expect(record.removedDebit).toBe(3000);
    expect(record.balanceBefore).toBe(7500);
    expect(record.balanceAfter).toBe(-1500);
    expect(record.netImpact).toBe(-9000);

    resetDbConnection();
    const afterRestart = await loadAllLedgerData();
    expect(afterRestart.transactions).toHaveLength(1);
    expect(afterRestart.deletionHistory).toHaveLength(1);
    expect(afterRestart.deletionHistory[0].partyName).toBe('Ramesh Traders');
  });
});
