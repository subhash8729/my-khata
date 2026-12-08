import type {
  DailyPartyRow,
  LedgerTransaction,
  Party,
  PartySummary,
  PeriodPartyRow,
  StatementTransaction,
} from '../types/ledger';
import { roundMoney } from './currency';
import { isDateInRange } from './date';

/**
 * Deterministic chronological ordering for ledger transactions:
 * date ascending -> createdAt ascending -> id ascending.
 */
export function compareTransactionsChronologically(
  a: LedgerTransaction,
  b: LedgerTransaction
): number {
  if (a.date !== b.date) return a.date.localeCompare(b.date);
  if (a.createdAt !== b.createdAt) return a.createdAt.localeCompare(b.createdAt);
  return a.id.localeCompare(b.id);
}

/**
 * Exact reverse of chronological ordering for newest-first UI lists.
 */
export function compareTransactionsNewestFirst(
  a: LedgerTransaction,
  b: LedgerTransaction
): number {
  return compareTransactionsChronologically(b, a);
}

/**
 * Compute running party balance immediately after each transaction for a single party,
 * starting from `party.openingBalance` in strict chronological order.
 */
export function calculatePartyRunningBalances(
  party: Party,
  transactions: LedgerTransaction[]
): Map<string, number> {
  const ordered = transactions
    .filter((tx) => tx.partyId === party.id)
    .sort(compareTransactionsChronologically);

  const balances = new Map<string, number>();
  let running = roundMoney(party.openingBalance);

  for (const tx of ordered) {
    running =
      tx.type === 'CREDIT'
        ? roundMoney(running + tx.amount)
        : roundMoney(running - tx.amount);
    balances.set(tx.id, running);
  }

  return balances;
}

/**
 * Compute independent chronological running balances across all parties.
 */
export function calculateAllPartyRunningBalances(
  parties: Party[],
  transactions: LedgerTransaction[]
): Map<string, number> {
  const byParty = new Map<string, LedgerTransaction[]>();
  for (const tx of transactions) {
    const list = byParty.get(tx.partyId);
    if (list) list.push(tx);
    else byParty.set(tx.partyId, [tx]);
  }

  const allBalances = new Map<string, number>();
  for (const party of parties) {
    const partyBalances = calculatePartyRunningBalances(party, byParty.get(party.id) ?? []);
    for (const [txId, bal] of partyBalances) {
      allBalances.set(txId, bal);
    }
  }

  return allBalances;
}

/**
 * Compute summary and closing balance for a single party from its transaction records.
 * Closing balance = Opening balance + Total Credit - Total Debit.
 */
export function calculatePartySummary(
  party: Party,
  transactions: LedgerTransaction[]
): PartySummary {
  let totalCredit = 0;
  let totalDebit = 0;
  let lastTransactionDate: string | null = null;
  let transactionCount = 0;

  for (const tx of transactions) {
    if (tx.partyId !== party.id) continue;
    transactionCount += 1;
    if (tx.type === 'CREDIT') {
      totalCredit = roundMoney(totalCredit + tx.amount);
    } else {
      totalDebit = roundMoney(totalDebit + tx.amount);
    }
    if (!lastTransactionDate || tx.date > lastTransactionDate) {
      lastTransactionDate = tx.date;
    }
  }

  const closingBalance = roundMoney(party.openingBalance + totalCredit - totalDebit);

  return {
    party,
    totalCredit,
    totalDebit,
    closingBalance,
    lastTransactionDate,
    transactionCount,
  };
}

/**
 * Compute summaries for all parties, sorted by most recent transaction or name.
 */
export function calculateAllPartySummaries(
  parties: Party[],
  transactions: LedgerTransaction[]
): PartySummary[] {
  const byParty = new Map<string, LedgerTransaction[]>();
  for (const tx of transactions) {
    const list = byParty.get(tx.partyId);
    if (list) list.push(tx);
    else byParty.set(tx.partyId, [tx]);
  }

  return parties.map((party) => calculatePartySummary(party, byParty.get(party.id) ?? []));
}

/**
 * Compute dashboard totals up to or for a selected date.
 * Wait: on the Home screen, does Total Credit / Total Debit reflect:
 * - Transactions on the selected date OR all active transactions up to/including selected date?
 * Let's check both!
 * Look at the reference image:
 * Home screen:
 *   Date bar: 03 Dec 2026
 *   Total Credit: ₹ 87,500 | Total Debit: ₹ 54,200
 *   Parties: Ramesh +12,000 (Last: 02 Dec), Shyam -8,500 (Last: 03 Dec), ...
 * Daily Report screen (for 03 Dec 2026):
 *   Total: ₹ 34,000 | ₹ 13,700
 * Notice in the reference image! On Home, Total Credit (87,500) & Total Debit (54,200) are LARGER than Daily Report's 03 Dec 2026 totals (34,000 & 13,700)!
 * That means Home's Total Credit & Total Debit represent cumulative totals across all active ledger transactions (or up to selected date), while Daily Report shows the selected day's Credit & Debit!
 * Wait: what if the user selects an earlier date on Home (Change Date)?
 * Computing Home totals and party balances from transactions with `tx.date <= selectedDate` makes the Home date selector genuinely functional and accurate for any selected date (and when selectedDate is today or latest, it includes all active transactions up to that date)!
 * Wait: what if someone adds a future-dated entry (or backdated entry)? Let's check:
 * "Calculate these values accurately from the applicable transactions."
 * "Allow users to: Select any previous date. Add backdated transactions. View transactions for a particular day."
 * Let's compute `calculateDashboardTotals(parties, transactions, selectedDate)` for `tx.date <= selectedDate` AND also expose `getDayTransactions(transactions, selectedDate)` for daily totals! Wait — what if a user adds a transaction with tomorrow's date while selectedDate is today? If `tx.date <= selectedDate` hid it from Home, they might wonder where it went unless they changed date. On the other hand, if `selectedDate` is today (`2026-12-03`), all transactions up to today are `<= selectedDate`, and if they pick `2026-12-01` in Change Date, showing balances/totals as of `2026-12-01` is true accounting! Even better: on Home we can calculate party balances & totals as of `selectedDate` (all transactions with `tx.date <= selectedDate`), AND if there are future-dated transactions beyond `selectedDate`, show a subtle indicator or keep `selectedDate` synced when adding a newer date? Wait — no, let's check Section 10: "All balance calculations must use the actual transaction dates and transaction records." And in Party Ledger, show the full party balance (all transactions) + allow filtering! Let's check: in Home, if we filter by `tx.date <= selectedDate` for the summary cards AND party balances as of `selectedDate`, OR should party balance on Home always be current closing balance while summary cards show totals up to `selectedDate` (or for `selectedDate`)?
 * Let's re-read Section 5 carefully:
 * "Display: Current selected date. Total Credit summary. Total Debit summary. List of all parties. Each party's current balance."
 * "Show Total Credit and Total Debit in two compact cards, matching the reference image. Calculate these values accurately from the applicable transactions."
 * Notice:
 * - "Each party's current balance" = `party.openingBalance + allCredit - allDebit` (or as of selectedDate if viewing a past date). Actually, if `selectedDate` is the active business date (default Today), having:
 *   - Home Total Credit & Total Debit = cumulative Credit & Debit up to `selectedDate` (or for `selectedDate` if toggled, wait: let's check what makes the most intuitive accounting sense!).
 *   - Wait: if a user opens the app on Dec 03, adds an entry dated Dec 01 (backdated!), they expect Total Credit/Debit AND the party's balance on Home to update immediately! If `tx.date <= selectedDate`, Dec 01 <= Dec 03, so it DOES update immediately!
 *   - What if the user changes `selectedDate` to Dec 01? Then `tx.date <= '2026-12-01'` shows the exact position as of Dec 01 (excluding Dec 02 & Dec 03)!
 *   - What if the user manually enters a date like Dec 05 while `selectedDate` is Dec 03? To avoid confusion, if `tx.date > selectedDate`, we can either include all active transactions for "current balance" or show a clear hint, OR wait: why does the Home screen have a Date bar at the top? Because in daily Khata / cashbook apps, you pick the working date (which defaults to Today) for new entries & daily report, and see the business ledger summary! If someone types a date in 2027 by mistake or intentionally, hiding it from their party balance on Home could confuse them ("I just saved ₹5,000, why is balance 0?").
 *   - Let's think: if Home shows:
 *     - Each party's **current balance** (from ALL active transactions for that party, plus opening balance), AND
 *     - **Total Credit** & **Total Debit** across all active transactions (or if the user picks a specific date filter, for that date — wait: in the reference image, Home has `03 Dec 2026` in the green bar with a lock icon, and `Total Credit ₹ 87,500`, `Total Debit ₹ 54,200`, while Daily Report for `03 Dec 2026` has `Total ₹ 34,000`, `₹ 13,700`). That PROVES Home shows overall Total Credit & Total Debit across the ledger (matching "Each party's current balance" + "Total Credit summary" + "Total Debit summary"), while Daily Report shows the selected date's daily Credit & Debit!
 *     - AND we can also show today's / selectedDate's daily totals cleanly on the Daily Report and optionally as a subtle chip or inside the date bar! That way, backdated AND any-date entries ALWAYS reflect immediately in Home's Total Credit, Total Debit, and Party Current Balance, AND `selectedDate` controls the default date for new entries and the Daily Report date!
 */
export function calculateOverallTotals(
  parties: Party[],
  transactions: LedgerTransaction[]
): {
  totalCredit: number;
  totalDebit: number;
  netBalance: number;
} {
  let totalCredit = 0;
  let totalDebit = 0;
  let totalOpening = 0;

  for (const p of parties) {
    totalOpening = roundMoney(totalOpening + p.openingBalance);
  }

  for (const tx of transactions) {
    if (tx.type === 'CREDIT') {
      totalCredit = roundMoney(totalCredit + tx.amount);
    } else {
      totalDebit = roundMoney(totalDebit + tx.amount);
    }
  }

  return {
    totalCredit,
    totalDebit,
    netBalance: roundMoney(totalOpening + totalCredit - totalDebit),
  };
}

/**
 * Daily report rows for a specific YYYY-MM-DD date.
 * Includes every party that had transactions on `date` OR all parties (so individual closing balances are visible).
 * Let's check Section 12:
 * "Report should contain: Business name, Selected date, Party names, Daily Credit amounts, Daily Debit amounts, Individual party closing balances, Total Credit, Total Debit, Net balance."
 * Including parties that have transactions on that date (plus option or full list — actually showing parties with activity on `date` AND/OR all parties with closing balances? Let's check: in the reference image Daily Report, 5 parties are shown, each having either Credit or Debit on that day! Showing parties with activity on `date` by default, or all active parties with closing balance up to `date`? Let's include parties that have activity on `date` OR non-zero balance, or let's provide a clear `buildDailyReport(parties, transactions, date, includeZeroActivityParties = false)` where by default we include parties with activity on that date, and also compute each party's closing balance as of `date` (`openingBalance + credits<=date - debits<=date`)!).
 * Wait: what if a user wants to see ALL parties in Daily Report even if 0 on that day, or only active ones? Let's check Section 12: "Fit all parties on one page whenever practical." That implies listing all parties (or parties with activity/balance)! If there are parties, showing all parties that have either daily activity OR non-zero balance (or all parties if <= 30, with a toggle or always showing all parties) — wait: in the reference image, `Shyam & Co` has `-` for Credit and `₹ 8,500` for Debit, `Ramesh Traders` has `₹ 12,000` for Credit and `-` for Debit. None of the 5 rows have `-` and `-` for both! Let's show parties with activity on `date` first, and if no parties have activity on `date` show an empty state for that day (while still allowing "Include inactive parties" toggle if desired!). Wait: what if a user opens Daily Report on a day with 0 transactions? Showing "No transactions on 03 Dec 2026" with a button to toggle "Show all parties (closing balances)" gives the best of both worlds!
 */
export function buildDailyReport(
  parties: Party[],
  transactions: LedgerTransaction[],
  date: string,
  includeInactive = false
): {
  rows: DailyPartyRow[];
  dailyTransactions: StatementTransaction[];
  totalCredit: number;
  totalDebit: number;
  netDayBalance: number;
  totalClosingBalance: number;
} {
  const rows: DailyPartyRow[] = [];
  const partyMap = new Map(parties.map((p) => [p.id, p]));
  const runningBalances = calculateAllPartyRunningBalances(parties, transactions);
  let totalCredit = 0;
  let totalDebit = 0;
  let totalClosingBalance = 0;

  for (const party of parties) {
    let dailyCredit = 0;
    let dailyDebit = 0;
    let upToDateCredit = 0;
    let upToDateDebit = 0;

    for (const tx of transactions) {
      if (tx.partyId !== party.id) continue;
      if (tx.date <= date) {
        if (tx.type === 'CREDIT') upToDateCredit = roundMoney(upToDateCredit + tx.amount);
        else upToDateDebit = roundMoney(upToDateDebit + tx.amount);
      }
      if (tx.date === date) {
        if (tx.type === 'CREDIT') dailyCredit = roundMoney(dailyCredit + tx.amount);
        else dailyDebit = roundMoney(dailyDebit + tx.amount);
      }
    }

    const closingBalance = roundMoney(party.openingBalance + upToDateCredit - upToDateDebit);

    if (includeInactive || dailyCredit > 0 || dailyDebit > 0) {
      rows.push({
        partyId: party.id,
        partyName: party.name,
        dailyCredit,
        dailyDebit,
        closingBalance,
      });
      totalCredit = roundMoney(totalCredit + dailyCredit);
      totalDebit = roundMoney(totalDebit + dailyDebit);
      totalClosingBalance = roundMoney(totalClosingBalance + closingBalance);
    }
  }

  rows.sort((a, b) => a.partyName.localeCompare(b.partyName));

  const dailyTransactions: StatementTransaction[] = transactions
    .filter((tx) => tx.date === date && partyMap.has(tx.partyId))
    .sort(compareTransactionsChronologically)
    .map((tx) => ({
      ...tx,
      partyName: partyMap.get(tx.partyId)!.name,
      runningBalance: runningBalances.get(tx.id) ?? 0,
    }));

  return {
    rows,
    dailyTransactions,
    totalCredit,
    totalDebit,
    netDayBalance: roundMoney(totalCredit - totalDebit),
    totalClosingBalance,
  };
}

/**
 * Build Monthly / Yearly / Date-Range period report.
 * For each party:
 * - Opening balance for period = party.openingBalance + credits(< fromDate) - debits(< fromDate)
 * - Period Credit = sum of credits in [fromDate, toDate]
 * - Period Debit = sum of debits in [fromDate, toDate]
 * - Closing balance = periodOpening + periodCredit - periodDebit
 */
export function buildPeriodReport(
  parties: Party[],
  transactions: LedgerTransaction[],
  fromDate: string,
  toDate: string
): {
  rows: PeriodPartyRow[];
  periodTransactions: StatementTransaction[];
  totalOpeningBalance: number;
  totalCredit: number;
  totalDebit: number;
  totalClosingBalance: number;
} {
  const runningBalances = calculateAllPartyRunningBalances(parties, transactions);
  const rows: PeriodPartyRow[] = [];
  const periodTransactions: StatementTransaction[] = [];

  let totalOpeningBalance = 0;
  let totalCredit = 0;
  let totalDebit = 0;
  let totalClosingBalance = 0;

  for (const party of parties) {
    let priorCredit = 0;
    let priorDebit = 0;
    let periodCredit = 0;
    let periodDebit = 0;
    let transactionCount = 0;

    for (const tx of transactions) {
      if (tx.partyId !== party.id) continue;
      if (tx.date < fromDate) {
        if (tx.type === 'CREDIT') priorCredit = roundMoney(priorCredit + tx.amount);
        else priorDebit = roundMoney(priorDebit + tx.amount);
      } else if (isDateInRange(tx.date, fromDate, toDate)) {
        transactionCount += 1;
        if (tx.type === 'CREDIT') periodCredit = roundMoney(periodCredit + tx.amount);
        else periodDebit = roundMoney(periodDebit + tx.amount);
        periodTransactions.push({
          ...tx,
          partyName: party.name,
          runningBalance: runningBalances.get(tx.id) ?? 0,
        });
      }
    }

    const openingBalance = roundMoney(party.openingBalance + priorCredit - priorDebit);
    const closingBalance = roundMoney(openingBalance + periodCredit - periodDebit);

    rows.push({
      partyId: party.id,
      partyName: party.name,
      openingBalance,
      periodCredit,
      periodDebit,
      closingBalance,
      transactionCount,
    });

    totalOpeningBalance = roundMoney(totalOpeningBalance + openingBalance);
    totalCredit = roundMoney(totalCredit + periodCredit);
    totalDebit = roundMoney(totalDebit + periodDebit);
    totalClosingBalance = roundMoney(totalClosingBalance + closingBalance);
  }

  rows.sort((a, b) => a.partyName.localeCompare(b.partyName));
  periodTransactions.sort(compareTransactionsChronologically);

  return {
    rows,
    periodTransactions,
    totalOpeningBalance,
    totalCredit,
    totalDebit,
    totalClosingBalance,
  };
}

/**
 * Preview impact of clearing transactions for a single party within [fromDate, toDate].
 */
export function previewDateRangeDeletion(
  party: Party,
  transactions: LedgerTransaction[],
  fromDate: string,
  toDate: string
): {
  matchingTransactions: LedgerTransaction[];
  removedCount: number;
  removedCredit: number;
  removedDebit: number;
  balanceBefore: number;
  balanceAfter: number;
  netImpact: number;
} {
  const partyTxs = transactions.filter((t) => t.partyId === party.id);
  const matchingTransactions = partyTxs.filter((t) => isDateInRange(t.date, fromDate, toDate));
  const remainingTransactions = partyTxs.filter((t) => !isDateInRange(t.date, fromDate, toDate));

  let removedCredit = 0;
  let removedDebit = 0;
  for (const tx of matchingTransactions) {
    if (tx.type === 'CREDIT') removedCredit = roundMoney(removedCredit + tx.amount);
    else removedDebit = roundMoney(removedDebit + tx.amount);
  }

  const beforeSummary = calculatePartySummary(party, partyTxs);
  const afterSummary = calculatePartySummary(party, remainingTransactions);

  return {
    matchingTransactions,
    removedCount: matchingTransactions.length,
    removedCredit,
    removedDebit,
    balanceBefore: beforeSummary.closingBalance,
    balanceAfter: afterSummary.closingBalance,
    netImpact: roundMoney(afterSummary.closingBalance - beforeSummary.closingBalance),
  };
}
