export type TransactionType = 'CREDIT' | 'DEBIT';

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED';

export type SyncStatus = 'pending' | 'synced' | 'conflict';

export type GlobalSyncState =
  | 'idle'
  | 'syncing'
  | 'fetching'
  | 'synced'
  | 'error'
  | 'offline';

export interface Party {
  id: string;
  name: string;
  mobile?: string;
  address?: string;
  openingBalance: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  workspaceId?: string;
  userId?: string | null;
  deletedAt?: string | null;
  revision?: number;
  syncStatus?: SyncStatus;
  syncedAt?: string | null;
  cloudUpdatedAt?: string | null;
}

export interface LedgerTransaction {
  id: string;
  partyId: string;
  type: TransactionType;
  amount: number;
  /** Canonical local calendar date YYYY-MM-DD (no timezone drift) */
  date: string;
  note: string;
  createdAt: string;
  updatedAt: string;
  workspaceId?: string;
  userId?: string | null;
  deletedAt?: string | null;
  revision?: number;
  syncStatus?: SyncStatus;
  syncedAt?: string | null;
  cloudUpdatedAt?: string | null;
}

export interface DeletionHistoryRecord {
  id: string;
  partyId: string;
  partyName: string;
  fromDate: string;
  toDate: string;
  deletedAt: string;
  deletedLocalDate: string;
  removedCount: number;
  removedCredit: number;
  removedDebit: number;
  /** Exact change in party balance: balanceAfter - balanceBefore */
  netImpact: number;
  balanceBefore: number;
  balanceAfter: number;
  workspaceId?: string;
  userId?: string | null;
  updatedAt?: string;
  syncStatus?: SyncStatus;
  syncedAt?: string | null;
}

export interface WorkspaceSyncMeta {
  workspaceId: string;
  lastFetchedAt: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  syncedCount: number;
}

export interface SyncConflictItem {
  entityType: 'party' | 'transaction';
  id: string;
  label: string;
  localSummary: string;
  remoteSummary: string;
  localUpdatedAt: string;
  remoteUpdatedAt: string;
  remoteRecord: Party | LedgerTransaction;
}

export interface SyncProgressState {
  mode: 'sync' | 'fetch';
  phase: 'parties' | 'transactions' | 'deletions' | 'complete' | 'error';
  percent: number;
  partiesDone: number;
  partiesTotal: number;
  transactionsDone: number;
  transactionsTotal: number;
  deletionsDone: number;
  deletionsTotal: number;
  totalSyncedRecords: number;
  timestamp: string | null;
  errorMessage: string | null;
}

export interface AuthAccount {
  id: string;
  email: string;
  accountName: string;
  emailVerified: boolean;
}

export interface AppSettings {
  businessName: string;
  selectedDate: string;
  currencyCode: CurrencyCode;
  theme: 'light';
}

export interface PartySummary {
  party: Party;
  totalCredit: number;
  totalDebit: number;
  closingBalance: number;
  lastTransactionDate: string | null;
  transactionCount: number;
}

export interface DailyPartyRow {
  partyId: string;
  partyName: string;
  dailyCredit: number;
  dailyDebit: number;
  closingBalance: number;
}

export interface PeriodPartyRow {
  partyId: string;
  partyName: string;
  openingBalance: number;
  periodCredit: number;
  periodDebit: number;
  closingBalance: number;
  transactionCount: number;
}

export interface StatementTransaction extends LedgerTransaction {
  partyName: string;
  runningBalance: number;
}
