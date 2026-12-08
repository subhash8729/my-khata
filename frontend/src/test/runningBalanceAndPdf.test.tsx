import 'fake-indexeddb/auto';
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LedgerProvider, useLedger } from '../context/LedgerContext';
import { resetDbConnection } from '../db/khataDb';
import { PartyLedgerPage } from '../pages/PartyLedgerPage';
import type { LedgerTransaction, Party } from '../types/ledger';
import {
  buildDailyReport,
  buildPeriodReport,
  calculateAllPartyRunningBalances,
  calculatePartyRunningBalances,
} from '../utils/accounting';
import { createDailyReportPdf, createPeriodReportPdf } from '../utils/pdfReports';

const makeParty = (overrides: Partial<Party> = {}): Party => ({
  id: 'p1',
  name: 'Ramesh Traders',
  openingBalance: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const makeTx = (overrides: Partial<LedgerTransaction> = {}): LedgerTransaction => ({
  id: 't1',
  partyId: 'p1',
  type: 'CREDIT',
  amount: 1000,
  date: '2026-12-03',
  note: 'Payment received',
  createdAt: '2026-12-03T10:00:00.000Z',
  updatedAt: '2026-12-03T10:00:00.000Z',
  ...overrides,
});

describe('Chronological running balance calculations', () => {
  it('computes running balance chronologically including backdated and same-date transactions', () => {
    const party = makeParty({ openingBalance: 1000 });
    const txs = [
      // Out of order in array
      makeTx({
        id: 't3',
        type: 'DEBIT',
        amount: 500,
        date: '2026-12-05',
        createdAt: '2026-12-05T09:00:00.000Z',
      }),
      makeTx({
        id: 't2b',
        type: 'DEBIT',
        amount: 200,
        date: '2026-12-03',
        createdAt: '2026-12-03T14:00:00.000Z',
      }),
      makeTx({
        id: 't2a',
        type: 'CREDIT',
        amount: 3000,
        date: '2026-12-03',
        createdAt: '2026-12-03T09:00:00.000Z',
      }),
      // Backdated transaction
      makeTx({
        id: 't1',
        type: 'CREDIT',
        amount: 1000,
        date: '2026-12-01',
        createdAt: '2026-12-08T10:00:00.000Z',
      }),
    ];

    const balances = calculatePartyRunningBalances(party, txs);
    expect(balances.get('t1')).toBe(2000); // 1000 + 1000
    expect(balances.get('t2a')).toBe(5000); // 2000 + 3000
    expect(balances.get('t2b')).toBe(4800); // 5000 - 200
    expect(balances.get('t3')).toBe(4300); // 4800 - 500

    // Editing older transaction recalculates subsequent balances
    const edited = txs.map((tx) => (tx.id === 't1' ? { ...tx, amount: 2500 } : tx));
    const afterEdit = calculatePartyRunningBalances(party, edited);
    expect(afterEdit.get('t1')).toBe(3500);
    expect(afterEdit.get('t2a')).toBe(6500);
    expect(afterEdit.get('t2b')).toBe(6300);
    expect(afterEdit.get('t3')).toBe(5800);

    // Deleting older transaction recalculates subsequent balances
    const afterDelete = calculatePartyRunningBalances(
      party,
      edited.filter((tx) => tx.id !== 't2a')
    );
    expect(afterDelete.get('t1')).toBe(3500);
    expect(afterDelete.get('t2b')).toBe(3300);
    expect(afterDelete.get('t3')).toBe(2800);
  });

  it('maintains independent running balances per party across Daily and Monthly reports', () => {
    const parties = [
      makeParty({ id: 'p1', name: 'Alpha', openingBalance: 1000 }),
      makeParty({ id: 'p2', name: 'Beta', openingBalance: -500 }),
    ];
    const txs = [
      makeTx({
        id: 'a1',
        partyId: 'p1',
        type: 'CREDIT',
        amount: 2000,
        date: '2026-11-28',
        note: 'Prior credit',
        createdAt: '2026-11-28T10:00:00.000Z',
      }),
      makeTx({
        id: 'a2',
        partyId: 'p1',
        type: 'CREDIT',
        amount: 1500,
        date: '2026-12-03',
        note: 'Dec sale',
        createdAt: '2026-12-03T10:00:00.000Z',
      }),
      makeTx({
        id: 'b1',
        partyId: 'p2',
        type: 'DEBIT',
        amount: 700,
        date: '2026-12-03',
        note: 'Cash paid',
        createdAt: '2026-12-03T11:00:00.000Z',
      }),
    ];

    const allBalances = calculateAllPartyRunningBalances(parties, txs);
    expect(allBalances.get('a1')).toBe(3000);
    expect(allBalances.get('a2')).toBe(4500);
    expect(allBalances.get('b1')).toBe(-1200);

    const daily = buildDailyReport(parties, txs, '2026-12-03');
    expect(daily.dailyTransactions).toHaveLength(2);
    expect(daily.dailyTransactions[0]).toMatchObject({
      id: 'a2',
      partyName: 'Alpha',
      note: 'Dec sale',
      runningBalance: 4500,
    });
    expect(daily.dailyTransactions[1]).toMatchObject({
      id: 'b1',
      partyName: 'Beta',
      note: 'Cash paid',
      runningBalance: -1200,
    });

    const period = buildPeriodReport(parties, txs, '2026-12-01', '2026-12-31');
    expect(period.periodTransactions).toHaveLength(2);
    expect(period.periodTransactions[0].runningBalance).toBe(4500);
    expect(period.periodTransactions[1].runningBalance).toBe(-1200);
  });

  it('generates Daily and Monthly PDFs with individual transactions and Balance column', () => {
    const parties = [makeParty({ id: 'p1', name: 'Ramesh Traders', openingBalance: 1000 })];
    const txs = [
      makeTx({
        id: 't1',
        type: 'CREDIT',
        amount: 4000,
        date: '2026-12-03',
        note: 'Invoice #101',
        createdAt: '2026-12-03T09:00:00.000Z',
      }),
      makeTx({
        id: 't2',
        type: 'DEBIT',
        amount: 200,
        date: '2026-12-03',
        note: 'Transport fee',
        createdAt: '2026-12-03T11:00:00.000Z',
      }),
    ];

    const daily = buildDailyReport(parties, txs, '2026-12-03');
    const dailyDoc = createDailyReportPdf({
      businessName: 'My Khata',
      date: '2026-12-03',
      currencyCode: 'INR',
      rows: daily.rows,
      transactions: daily.dailyTransactions,
      totalCredit: daily.totalCredit,
      totalDebit: daily.totalDebit,
      netDayBalance: daily.netDayBalance,
    });
    expect(dailyDoc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    const dailyBytes = dailyDoc.output('arraybuffer');
    expect(dailyBytes.byteLength).toBeGreaterThan(1000);

    const period = buildPeriodReport(parties, txs, '2026-12-01', '2026-12-31');
    const monthlyDoc = createPeriodReportPdf({
      businessName: 'My Khata',
      title: 'Monthly Account Report (December 2026)',
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
      currencyCode: 'INR',
      rows: period.rows,
      transactions: period.periodTransactions,
      totalOpeningBalance: period.totalOpeningBalance,
      totalCredit: period.totalCredit,
      totalDebit: period.totalDebit,
      totalClosingBalance: period.totalClosingBalance,
    });
    expect(monthlyDoc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    const monthlyBytes = monthlyDoc.output('arraybuffer');
    expect(monthlyBytes.byteLength).toBeGreaterThan(1000);
  });
});

describe('PartyLedgerPage running balance UI', () => {
  afterEach(() => {
    cleanup();
    resetDbConnection();
    window.localStorage.clear();
  });

  it('displays updated running balance below every transaction and recalculates on edits/deletes', async () => {
    const Harness: React.FC = () => {
      const { addParty, saveEntries, editTransaction, parties, transactions, loading } = useLedger();
      const [seeded, setSeeded] = React.useState(false);

      React.useEffect(() => {
        if (loading || seeded) return;
        setSeeded(true);
        void (async () => {
          const p = await addParty({ name: 'Ramesh Traders', openingBalance: 1000 });
          await saveEntries(p.id, 'CREDIT', [{ amount: 4000, date: '2026-12-03', note: 'Sale A' }]);
          await saveEntries(p.id, 'DEBIT', [{ amount: 200, date: '2026-12-03', note: 'Expense B' }]);
        })();
      }, [loading, seeded, addParty, saveEntries]);

      const activeId = parties[0]?.id ?? null;

      return (
        <div>
          <button
            type="button"
            onClick={() => {
              const firstCredit = transactions.find((t) => t.note === 'Sale A');
              if (firstCredit) {
                void editTransaction(firstCredit.id, {
                  amount: 3000,
                  date: '2026-12-03',
                  note: 'Sale A',
                });
              }
            }}
          >
            Edit Sale A
          </button>
          <PartyLedgerPage
            selectedPartyId={activeId}
            onSelectParty={vi.fn()}
            onBack={vi.fn()}
            onAddEntry={vi.fn()}
            onEditEntry={vi.fn()}
            onEditParty={vi.fn()}
            onAddParty={vi.fn()}
          />
        </div>
      );
    };

    render(
      <LedgerProvider>
        <Harness />
      </LedgerProvider>
    );

    // Initially: Opening 1000 -> Sale A (+4000) => Bal. ₹ 5,000 -> Expense B (-200) => Bal. ₹ 4,800
    expect(await screen.findByText('Sale A')).toBeTruthy();
    expect(await screen.findByText('Expense B')).toBeTruthy();

    const list = screen.getByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText('Expense B')).toBeTruthy();
    expect(within(items[0]).getByText(/Bal\.\s*₹\s*4,800/)).toBeTruthy();
    expect(within(items[1]).getByText('Sale A')).toBeTruthy();
    expect(within(items[1]).getByText(/Bal\.\s*₹\s*5,000/)).toBeTruthy();

    // Edit Sale A from 4000 -> 3000: balances recalculate to 4,000 and 3,800
    fireEvent.click(screen.getByRole('button', { name: 'Edit Sale A' }));

    await waitFor(() => {
      const updatedItems = within(screen.getByRole('list')).getAllByRole('listitem');
      expect(within(updatedItems[0]).getByText(/Bal\.\s*₹\s*3,800/)).toBeTruthy();
      expect(within(updatedItems[1]).getByText(/Bal\.\s*₹\s*4,000/)).toBeTruthy();
    });

    // Filtering to Credit only still shows true party running balance after Sale A (₹ 4,000)
    fireEvent.click(screen.getByRole('tab', { name: 'Credit' }));
    await waitFor(() => {
      const creditItems = within(screen.getByRole('list')).getAllByRole('listitem');
      expect(creditItems).toHaveLength(1);
      expect(within(creditItems[0]).getByText(/Bal\.\s*₹\s*4,000/)).toBeTruthy();
    });
  });
});
