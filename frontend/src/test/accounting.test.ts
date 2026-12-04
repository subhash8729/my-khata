import { describe, expect, it } from 'vitest';
import type { LedgerTransaction, Party } from '../types/ledger';
import {
  buildDailyReport,
  buildPeriodReport,
  calculateOverallTotals,
  calculatePartySummary,
  previewDateRangeDeletion,
} from '../utils/accounting';
import {
  formatDateRange,
  formatDisplayDate,
  getMonthBounds,
  getYearBounds,
  isValidPlainDate,
  shiftPlainDate,
} from '../utils/date';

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

describe('Date utilities', () => {
  it('validates and formats calendar dates without timezone drift', () => {
    expect(isValidPlainDate('2026-02-29')).toBe(false);
    expect(isValidPlainDate('2024-02-29')).toBe(true);
    expect(formatDisplayDate('2026-12-03')).toBe('03 Dec 2026');
    expect(formatDateRange('2026-01-01', '2026-04-01')).toBe('01 Jan – 01 Apr 2026');
    expect(shiftPlainDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(getMonthBounds(2024, 2)).toEqual({ fromDate: '2024-02-01', toDate: '2024-02-29' });
    expect(getYearBounds(2026)).toEqual({ fromDate: '2026-01-01', toDate: '2026-12-31' });
  });
});

describe('Accounting calculations', () => {
  it('computes Closing Balance = Opening + Total Credit - Total Debit', () => {
    const party = makeParty({ openingBalance: 2500 });
    const txs = [
      makeTx({ id: 't1', type: 'CREDIT', amount: 12000, date: '2026-12-03' }),
      makeTx({ id: 't2', type: 'CREDIT', amount: 5000, date: '2026-12-01' }),
      makeTx({ id: 't3', type: 'DEBIT', amount: 7500, date: '2026-11-25' }),
    ];

    const summary = calculatePartySummary(party, txs);
    expect(summary.totalCredit).toBe(17000);
    expect(summary.totalDebit).toBe(7500);
    expect(summary.closingBalance).toBe(12000);
    expect(summary.lastTransactionDate).toBe('2026-12-03');
  });

  it('computes overall dashboard totals accurately across parties', () => {
    const parties = [
      makeParty({ id: 'p1', openingBalance: 1000 }),
      makeParty({ id: 'p2', name: 'Shyam & Co', openingBalance: -500 }),
    ];
    const txs = [
      makeTx({ id: 't1', partyId: 'p1', type: 'CREDIT', amount: 5000 }),
      makeTx({ id: 't2', partyId: 'p2', type: 'DEBIT', amount: 2000 }),
    ];

    const totals = calculateOverallTotals(parties, txs);
    expect(totals.totalCredit).toBe(5000);
    expect(totals.totalDebit).toBe(2000);
    expect(totals.netBalance).toBe(3500);
  });

  it('builds Daily Report with closing balance as of selected date', () => {
    const parties = [
      makeParty({ id: 'p1', name: 'Ramesh Traders', openingBalance: 1000 }),
      makeParty({ id: 'p2', name: 'Shyam & Co', openingBalance: 0 }),
    ];
    const txs = [
      makeTx({ id: 't1', partyId: 'p1', type: 'CREDIT', amount: 4000, date: '2026-12-01' }),
      makeTx({ id: 't2', partyId: 'p1', type: 'DEBIT', amount: 1500, date: '2026-12-02' }),
      makeTx({ id: 't3', partyId: 'p1', type: 'CREDIT', amount: 9000, date: '2026-12-05' }),
      makeTx({ id: 't4', partyId: 'p2', type: 'DEBIT', amount: 800, date: '2026-12-02' }),
    ];

    const report = buildDailyReport(parties, txs, '2026-12-02');
    expect(report.totalCredit).toBe(0);
    expect(report.totalDebit).toBe(2300);
    expect(report.netDayBalance).toBe(-2300);
    expect(report.rows.find((r) => r.partyId === 'p1')?.closingBalance).toBe(3500);
    expect(report.rows.find((r) => r.partyId === 'p2')?.closingBalance).toBe(-800);
  });

  it('builds Monthly/Yearly Period Report carrying forward prior opening balances', () => {
    const parties = [makeParty({ id: 'p1', openingBalance: 1000 })];
    const txs = [
      makeTx({ id: 't1', type: 'CREDIT', amount: 5000, date: '2026-11-15' }),
      makeTx({ id: 't2', type: 'CREDIT', amount: 3000, date: '2026-12-02' }),
      makeTx({ id: 't3', type: 'DEBIT', amount: 1200, date: '2026-12-10' }),
    ];

    const report = buildPeriodReport(parties, txs, '2026-12-01', '2026-12-31');
    expect(report.rows[0].openingBalance).toBe(6000);
    expect(report.rows[0].periodCredit).toBe(3000);
    expect(report.rows[0].periodDebit).toBe(1200);
    expect(report.rows[0].closingBalance).toBe(7800);
    expect(report.periodTransactions).toHaveLength(2);
  });

  it('previews date-range deletion impact accurately', () => {
    const party = makeParty({ openingBalance: 1000 });
    const txs = [
      makeTx({ id: 't1', type: 'CREDIT', amount: 25000, date: '2026-02-10' }),
      makeTx({ id: 't2', type: 'DEBIT', amount: 10000, date: '2026-03-05' }),
      makeTx({ id: 't3', type: 'CREDIT', amount: 4000, date: '2026-05-01' }),
    ];

    const preview = previewDateRangeDeletion(party, txs, '2026-01-01', '2026-04-01');
    expect(preview.removedCount).toBe(2);
    expect(preview.removedCredit).toBe(25000);
    expect(preview.removedDebit).toBe(10000);
    expect(preview.balanceBefore).toBe(20000);
    expect(preview.balanceAfter).toBe(5000);
    expect(preview.netImpact).toBe(-15000);
  });
});
