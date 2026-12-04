import type {
  DeletionHistoryRecord,
  LedgerTransaction,
  Party,
  TransactionType,
  WorkspaceSyncMeta,
} from '../types/ledger';
import { calculatePartySummary } from '../utils/accounting';
import { roundMoney } from '../utils/currency';
import { getTodayLocalDate, isDateInRange, isValidPlainDate } from '../utils/date';

const DB_NAME = 'my-khata-db';
const DB_VERSION = 2;

export const ANONYMOUS_WORKSPACE = 'anonymous';

const STORES = {
  PARTIES: 'parties',
  TRANSACTIONS: 'transactions',
  DELETION_HISTORY: 'deletionHistory',
  SYNC_META: 'syncMeta',
} as const;

export interface PartyInput {
  name: string;
  mobile?: string;
  address?: string;
  openingBalance: number;
  notes?: string;
}

export interface EntryDraftInput {
  amount: number;
  date: string;
  note: string;
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function wrapRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function waitForTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction error'));
  });
}

function formatStorageError(err: unknown): Error {
  if (err instanceof DOMException && err.name === 'QuotaExceededError') {
    return new Error('Device storage is full. Please free up space and try again.');
  }
  if (err instanceof Error) return err;
  return new Error('Local database error occurred.');
}

function normalizeWorkspace(workspaceId?: string | null): string {
  const trimmed = workspaceId?.trim();
  return trimmed ? trimmed : ANONYMOUS_WORKSPACE;
}

function recordWorkspace(record: { workspaceId?: string }): string {
  return normalizeWorkspace(record.workspaceId);
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function resetDbConnection(): void {
  if (dbPromise) {
    dbPromise.then((db) => db.close()).catch(() => {});
    dbPromise = null;
  }
}

export function openKhataDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('Local IndexedDB storage is unavailable in this browser.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      const upgradeTx = request.transaction!;
      const oldVersion = event.oldVersion;

      if (oldVersion < 1) {
        const partyStore = db.createObjectStore(STORES.PARTIES, { keyPath: 'id' });
        partyStore.createIndex('name', 'name', { unique: false });
        partyStore.createIndex('workspaceId', 'workspaceId', { unique: false });

        const txStore = db.createObjectStore(STORES.TRANSACTIONS, { keyPath: 'id' });
        txStore.createIndex('partyId', 'partyId', { unique: false });
        txStore.createIndex('date', 'date', { unique: false });
        txStore.createIndex('partyId_date', ['partyId', 'date'], { unique: false });
        txStore.createIndex('workspaceId', 'workspaceId', { unique: false });

        const historyStore = db.createObjectStore(STORES.DELETION_HISTORY, { keyPath: 'id' });
        historyStore.createIndex('partyId', 'partyId', { unique: false });
        historyStore.createIndex('deletedAt', 'deletedAt', { unique: false });
        historyStore.createIndex('workspaceId', 'workspaceId', { unique: false });
      } else if (oldVersion < 2) {
        const partyStore = upgradeTx.objectStore(STORES.PARTIES);
        if (!partyStore.indexNames.contains('workspaceId')) {
          partyStore.createIndex('workspaceId', 'workspaceId', { unique: false });
        }
        const txStore = upgradeTx.objectStore(STORES.TRANSACTIONS);
        if (!txStore.indexNames.contains('workspaceId')) {
          txStore.createIndex('workspaceId', 'workspaceId', { unique: false });
        }
        const historyStore = upgradeTx.objectStore(STORES.DELETION_HISTORY);
        if (!historyStore.indexNames.contains('workspaceId')) {
          historyStore.createIndex('workspaceId', 'workspaceId', { unique: false });
        }

        // Backfill v1 records into anonymous workspace as pending sync
        const backfill = (store: IDBObjectStore) => {
          const cursorReq = store.openCursor();
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result;
            if (!cursor) return;
            const val = cursor.value as Record<string, unknown>;
            if (!val.workspaceId) {
              cursor.update({
                ...val,
                workspaceId: ANONYMOUS_WORKSPACE,
                userId: null,
                deletedAt: val.deletedAt ?? null,
                revision: typeof val.revision === 'number' ? val.revision : 1,
                syncStatus: val.syncStatus ?? 'pending',
              });
            }
            cursor.continue();
          };
        };

        backfill(partyStore);
        backfill(txStore);
        backfill(historyStore);
      }

      if (!db.objectStoreNames.contains(STORES.SYNC_META)) {
        db.createObjectStore(STORES.SYNC_META, { keyPath: 'workspaceId' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(formatStorageError(request.error));
    };

    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('Database upgrade blocked. Close other My Khata tabs and retry.'));
    };
  });

  return dbPromise;
}

export interface LedgerSnapshot {
  parties: Party[];
  transactions: LedgerTransaction[];
  deletionHistory: DeletionHistoryRecord[];
}

export interface WorkspaceRawSnapshot extends LedgerSnapshot {
  syncMeta: WorkspaceSyncMeta;
}

export async function loadAllLedgerData(
  workspaceId: string = ANONYMOUS_WORKSPACE
): Promise<LedgerSnapshot> {
  const ws = normalizeWorkspace(workspaceId);
  const db = await openKhataDb();
  const tx = db.transaction(
    [STORES.PARTIES, STORES.TRANSACTIONS, STORES.DELETION_HISTORY],
    'readonly'
  );

  const [allParties, allTransactions, allDeletionHistory] = await Promise.all([
    wrapRequest<Party[]>(tx.objectStore(STORES.PARTIES).getAll()),
    wrapRequest<LedgerTransaction[]>(tx.objectStore(STORES.TRANSACTIONS).getAll()),
    wrapRequest<DeletionHistoryRecord[]>(tx.objectStore(STORES.DELETION_HISTORY).getAll()),
  ]);

  await waitForTransaction(tx);

  const parties = allParties.filter((p) => recordWorkspace(p) === ws && !p.deletedAt);
  const activePartyIds = new Set(parties.map((p) => p.id));
  const transactions = allTransactions.filter(
    (t) => recordWorkspace(t) === ws && !t.deletedAt && activePartyIds.has(t.partyId)
  );
  const deletionHistory = allDeletionHistory.filter(
    (d) => recordWorkspace(d) === ws && activePartyIds.has(d.partyId)
  );

  parties.sort((a, b) => a.name.localeCompare(b.name));
  transactions.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.createdAt.localeCompare(a.createdAt);
  });
  deletionHistory.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));

  return { parties, transactions, deletionHistory };
}

export async function loadWorkspaceRawSnapshot(
  workspaceId: string = ANONYMOUS_WORKSPACE
): Promise<WorkspaceRawSnapshot> {
  const ws = normalizeWorkspace(workspaceId);
  const db = await openKhataDb();
  const tx = db.transaction(
    [STORES.PARTIES, STORES.TRANSACTIONS, STORES.DELETION_HISTORY, STORES.SYNC_META],
    'readonly'
  );

  const [allParties, allTransactions, allHistory, meta] = await Promise.all([
    wrapRequest<Party[]>(tx.objectStore(STORES.PARTIES).getAll()),
    wrapRequest<LedgerTransaction[]>(tx.objectStore(STORES.TRANSACTIONS).getAll()),
    wrapRequest<DeletionHistoryRecord[]>(tx.objectStore(STORES.DELETION_HISTORY).getAll()),
    wrapRequest<WorkspaceSyncMeta | undefined>(tx.objectStore(STORES.SYNC_META).get(ws)),
  ]);

  await waitForTransaction(tx);

  return {
    parties: allParties.filter((p) => recordWorkspace(p) === ws),
    transactions: allTransactions.filter((t) => recordWorkspace(t) === ws),
    deletionHistory: allHistory.filter((d) => recordWorkspace(d) === ws),
    syncMeta: meta ?? {
      workspaceId: ws,
      lastFetchedAt: null,
      lastSyncedAt: null,
      lastError: null,
      syncedCount: 0,
    },
  };
}

export async function saveWorkspaceSyncMeta(meta: WorkspaceSyncMeta): Promise<void> {
  const db = await openKhataDb();
  const tx = db.transaction([STORES.SYNC_META], 'readwrite');
  tx.objectStore(STORES.SYNC_META).put(meta);
  await waitForTransaction(tx).catch((err) => {
    throw formatStorageError(err);
  });
}

function validatePartyInput(input: PartyInput): {
  name: string;
  mobile?: string;
  address?: string;
  openingBalance: number;
  notes?: string;
} {
  const name = input.name.trim();
  if (!name) {
    throw new Error('Party name is required.');
  }
  if (name.length > 80) {
    throw new Error('Party name must be 80 characters or fewer.');
  }
  if (!Number.isFinite(input.openingBalance)) {
    throw new Error('Opening balance must be a valid number.');
  }

  return {
    name,
    mobile: input.mobile?.trim() || undefined,
    address: input.address?.trim() || undefined,
    openingBalance: roundMoney(input.openingBalance),
    notes: input.notes?.trim() || undefined,
  };
}

export async function createParty(
  input: PartyInput,
  workspaceId: string = ANONYMOUS_WORKSPACE
): Promise<Party> {
  const ws = normalizeWorkspace(workspaceId);
  const clean = validatePartyInput(input);
  const db = await openKhataDb();
  const tx = db.transaction([STORES.PARTIES], 'readwrite');
  const store = tx.objectStore(STORES.PARTIES);

  const existing = await wrapRequest<Party[]>(store.getAll());
  const normalized = clean.name.toLowerCase();
  if (
    existing.some(
      (p) =>
        recordWorkspace(p) === ws && !p.deletedAt && p.name.trim().toLowerCase() === normalized
    )
  ) {
    tx.abort();
    throw new Error(`Party "${clean.name}" already exists.`);
  }

  const now = new Date().toISOString();
  const party: Party = {
    id: createId(),
    name: clean.name,
    mobile: clean.mobile,
    address: clean.address,
    openingBalance: clean.openingBalance,
    notes: clean.notes,
    createdAt: now,
    updatedAt: now,
    workspaceId: ws,
    userId: ws === ANONYMOUS_WORKSPACE ? null : ws,
    deletedAt: null,
    revision: 1,
    syncStatus: 'pending',
    syncedAt: null,
  };

  store.add(party);
  await waitForTransaction(tx).catch((err) => {
    throw formatStorageError(err);
  });

  return party;
}

export async function updateParty(
  partyId: string,
  input: PartyInput,
  workspaceId?: string
): Promise<Party> {
  const clean = validatePartyInput(input);
  const db = await openKhataDb();
  const tx = db.transaction([STORES.PARTIES], 'readwrite');
  const store = tx.objectStore(STORES.PARTIES);

  const all = await wrapRequest<Party[]>(store.getAll());
  const current = all.find((p) => p.id === partyId && !p.deletedAt);
  if (!current) {
    tx.abort();
    throw new Error('Party not found.');
  }

  const ws = workspaceId ? normalizeWorkspace(workspaceId) : recordWorkspace(current);
  if (recordWorkspace(current) !== ws) {
    tx.abort();
    throw new Error('Party does not belong to the active workspace.');
  }

  const normalized = clean.name.toLowerCase();
  if (
    all.some(
      (p) =>
        p.id !== partyId &&
        !p.deletedAt &&
        recordWorkspace(p) === ws &&
        p.name.trim().toLowerCase() === normalized
    )
  ) {
    tx.abort();
    throw new Error(`Another party named "${clean.name}" already exists.`);
  }

  const updated: Party = {
    ...current,
    name: clean.name,
    mobile: clean.mobile,
    address: clean.address,
    openingBalance: clean.openingBalance,
    notes: clean.notes,
    updatedAt: new Date().toISOString(),
    workspaceId: ws,
    revision: (current.revision ?? 1) + 1,
    syncStatus: 'pending',
  };

  store.put(updated);
  await waitForTransaction(tx).catch((err) => {
    throw formatStorageError(err);
  });

  return updated;
}

export async function deletePartyCascade(partyId: string, workspaceId?: string): Promise<void> {
  const db = await openKhataDb();
  const tx = db.transaction([STORES.PARTIES, STORES.TRANSACTIONS], 'readwrite');

  const partyStore = tx.objectStore(STORES.PARTIES);
  const txStore = tx.objectStore(STORES.TRANSACTIONS);

  const existingParty = await wrapRequest<Party | undefined>(partyStore.get(partyId));
  if (!existingParty || existingParty.deletedAt) {
    tx.abort();
    throw new Error('Party not found.');
  }

  const ws = workspaceId ? normalizeWorkspace(workspaceId) : recordWorkspace(existingParty);
  if (recordWorkspace(existingParty) !== ws) {
    tx.abort();
    throw new Error('Party does not belong to the active workspace.');
  }

  const now = new Date().toISOString();
  const partyTxs = await wrapRequest<LedgerTransaction[]>(
    txStore.index('partyId').getAll(partyId)
  );
  for (const item of partyTxs) {
    if (recordWorkspace(item) === ws && !item.deletedAt) {
      txStore.put({
        ...item,
        deletedAt: now,
        updatedAt: now,
        revision: (item.revision ?? 1) + 1,
        syncStatus: 'pending',
      });
    }
  }

  partyStore.put({
    ...existingParty,
    deletedAt: now,
    updatedAt: now,
    revision: (existingParty.revision ?? 1) + 1,
    syncStatus: 'pending',
  });

  await waitForTransaction(tx).catch((err) => {
    throw formatStorageError(err);
  });
}

function validateEntryDraft(entry: EntryDraftInput, index?: number): EntryDraftInput {
  const prefix = index !== undefined ? `Entry #${index + 1}: ` : '';
  const amount = roundMoney(entry.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(`${prefix}Amount must be greater than zero.`);
  }
  const date = entry.date.trim();
  if (!isValidPlainDate(date)) {
    throw new Error(`${prefix}Please select a valid date.`);
  }
  const note = entry.note.trim();
  if (note.length > 200) {
    throw new Error(`${prefix}Note must be 200 characters or fewer.`);
  }
  return { amount, date, note };
}

export async function addEntriesBatch(
  partyId: string,
  type: TransactionType,
  drafts: EntryDraftInput[],
  workspaceId?: string
): Promise<LedgerTransaction[]> {
  if (drafts.length === 0) {
    throw new Error('Add at least one entry to save.');
  }

  const validated = drafts.map((d, idx) => validateEntryDraft(d, drafts.length > 1 ? idx : undefined));

  const db = await openKhataDb();
  const tx = db.transaction([STORES.PARTIES, STORES.TRANSACTIONS], 'readwrite');
  const partyStore = tx.objectStore(STORES.PARTIES);
  const txStore = tx.objectStore(STORES.TRANSACTIONS);

  const party = await wrapRequest<Party | undefined>(partyStore.get(partyId));
  if (!party || party.deletedAt) {
    tx.abort();
    throw new Error('Selected party does not exist.');
  }

  const ws = workspaceId ? normalizeWorkspace(workspaceId) : recordWorkspace(party);
  if (recordWorkspace(party) !== ws) {
    tx.abort();
    throw new Error('Selected party does not belong to the active workspace.');
  }

  const baseTime = Date.now();
  const saved: LedgerTransaction[] = validated.map((item, idx) => {
    const timestamp = new Date(baseTime + idx).toISOString();
    const record: LedgerTransaction = {
      id: createId(),
      partyId,
      type,
      amount: item.amount,
      date: item.date,
      note: item.note,
      createdAt: timestamp,
      updatedAt: timestamp,
      workspaceId: ws,
      userId: ws === ANONYMOUS_WORKSPACE ? null : ws,
      deletedAt: null,
      revision: 1,
      syncStatus: 'pending',
      syncedAt: null,
    };
    txStore.add(record);
    return record;
  });

  await waitForTransaction(tx).catch((err) => {
    throw formatStorageError(err);
  });

  return saved;
}

export async function updateLedgerTransaction(
  transactionId: string,
  patch: EntryDraftInput,
  workspaceId?: string
): Promise<LedgerTransaction> {
  const clean = validateEntryDraft(patch);
  const db = await openKhataDb();
  const tx = db.transaction([STORES.TRANSACTIONS], 'readwrite');
  const store = tx.objectStore(STORES.TRANSACTIONS);

  const existing = await wrapRequest<LedgerTransaction | undefined>(store.get(transactionId));
  if (!existing || existing.deletedAt) {
    tx.abort();
    throw new Error('Transaction not found.');
  }

  const ws = workspaceId ? normalizeWorkspace(workspaceId) : recordWorkspace(existing);
  if (recordWorkspace(existing) !== ws) {
    tx.abort();
    throw new Error('Transaction does not belong to the active workspace.');
  }

  const updated: LedgerTransaction = {
    ...existing,
    amount: clean.amount,
    date: clean.date,
    note: clean.note,
    updatedAt: new Date().toISOString(),
    workspaceId: ws,
    revision: (existing.revision ?? 1) + 1,
    syncStatus: 'pending',
  };

  store.put(updated);
  await waitForTransaction(tx).catch((err) => {
    throw formatStorageError(err);
  });

  return updated;
}

export async function deleteLedgerTransaction(
  transactionId: string,
  workspaceId?: string
): Promise<void> {
  const db = await openKhataDb();
  const tx = db.transaction([STORES.TRANSACTIONS], 'readwrite');
  const store = tx.objectStore(STORES.TRANSACTIONS);

  const existing = await wrapRequest<LedgerTransaction | undefined>(store.get(transactionId));
  if (!existing || existing.deletedAt) {
    tx.abort();
    throw new Error('Transaction not found.');
  }

  const ws = workspaceId ? normalizeWorkspace(workspaceId) : recordWorkspace(existing);
  if (recordWorkspace(existing) !== ws) {
    tx.abort();
    throw new Error('Transaction does not belong to the active workspace.');
  }

  const now = new Date().toISOString();
  store.put({
    ...existing,
    deletedAt: now,
    updatedAt: now,
    workspaceId: ws,
    revision: (existing.revision ?? 1) + 1,
    syncStatus: 'pending',
  });

  await waitForTransaction(tx).catch((err) => {
    throw formatStorageError(err);
  });
}

export async function clearPartyDateRange(
  partyId: string,
  fromDate: string,
  toDate: string,
  workspaceId?: string
): Promise<DeletionHistoryRecord> {
  if (!isValidPlainDate(fromDate) || !isValidPlainDate(toDate)) {
    throw new Error('Please choose valid From and To dates.');
  }
  if (fromDate > toDate) {
    throw new Error('From date must be on or before To date.');
  }

  const db = await openKhataDb();
  const tx = db.transaction(
    [STORES.PARTIES, STORES.TRANSACTIONS, STORES.DELETION_HISTORY],
    'readwrite'
  );

  const partyStore = tx.objectStore(STORES.PARTIES);
  const txStore = tx.objectStore(STORES.TRANSACTIONS);
  const historyStore = tx.objectStore(STORES.DELETION_HISTORY);

  const party = await wrapRequest<Party | undefined>(partyStore.get(partyId));
  if (!party || party.deletedAt) {
    tx.abort();
    throw new Error('Party not found.');
  }

  const ws = workspaceId ? normalizeWorkspace(workspaceId) : recordWorkspace(party);
  if (recordWorkspace(party) !== ws) {
    tx.abort();
    throw new Error('Party does not belong to the active workspace.');
  }

  const allPartyTxs = await wrapRequest<LedgerTransaction[]>(
    txStore.index('partyId').getAll(partyId)
  );
  const partyTxs = allPartyTxs.filter((item) => recordWorkspace(item) === ws && !item.deletedAt);
  const toDelete = partyTxs.filter((item) => isDateInRange(item.date, fromDate, toDate));
  if (toDelete.length === 0) {
    tx.abort();
    throw new Error('No transactions found in the selected date range.');
  }

  const remaining = partyTxs.filter((item) => !isDateInRange(item.date, fromDate, toDate));
  let removedCredit = 0;
  let removedDebit = 0;
  const now = new Date().toISOString();

  for (const item of toDelete) {
    if (item.type === 'CREDIT') removedCredit = roundMoney(removedCredit + item.amount);
    else removedDebit = roundMoney(removedDebit + item.amount);
    txStore.put({
      ...item,
      deletedAt: now,
      updatedAt: now,
      workspaceId: ws,
      revision: (item.revision ?? 1) + 1,
      syncStatus: 'pending',
    });
  }

  const beforeSummary = calculatePartySummary(party, partyTxs);
  const afterSummary = calculatePartySummary(party, remaining);

  const historyRecord: DeletionHistoryRecord = {
    id: createId(),
    partyId: party.id,
    partyName: party.name,
    fromDate,
    toDate,
    deletedAt: now,
    deletedLocalDate: getTodayLocalDate(),
    removedCount: toDelete.length,
    removedCredit,
    removedDebit,
    balanceBefore: beforeSummary.closingBalance,
    balanceAfter: afterSummary.closingBalance,
    netImpact: roundMoney(afterSummary.closingBalance - beforeSummary.closingBalance),
    workspaceId: ws,
    userId: ws === ANONYMOUS_WORKSPACE ? null : ws,
    updatedAt: now,
    syncStatus: 'pending',
    syncedAt: null,
  };

  historyStore.add(historyRecord);

  await waitForTransaction(tx).catch((err) => {
    throw formatStorageError(err);
  });

  return historyRecord;
}

export async function clearAllLedgerData(workspaceId?: string): Promise<void> {
  const db = await openKhataDb();
  const tx = db.transaction(
    [STORES.PARTIES, STORES.TRANSACTIONS, STORES.DELETION_HISTORY, STORES.SYNC_META],
    'readwrite'
  );

  const partyStore = tx.objectStore(STORES.PARTIES);
  const txStore = tx.objectStore(STORES.TRANSACTIONS);
  const historyStore = tx.objectStore(STORES.DELETION_HISTORY);
  const metaStore = tx.objectStore(STORES.SYNC_META);

  if (!workspaceId) {
    partyStore.clear();
    txStore.clear();
    historyStore.clear();
    metaStore.clear();
  } else {
    const ws = normalizeWorkspace(workspaceId);
    const [parties, txs, history] = await Promise.all([
      wrapRequest<Party[]>(partyStore.getAll()),
      wrapRequest<LedgerTransaction[]>(txStore.getAll()),
      wrapRequest<DeletionHistoryRecord[]>(historyStore.getAll()),
    ]);

    for (const p of parties) {
      if (recordWorkspace(p) === ws) partyStore.delete(p.id);
    }
    for (const t of txs) {
      if (recordWorkspace(t) === ws) txStore.delete(t.id);
    }
    for (const h of history) {
      if (recordWorkspace(h) === ws) historyStore.delete(h.id);
    }
    metaStore.delete(ws);
  }

  await waitForTransaction(tx).catch((err) => {
    throw formatStorageError(err);
  });
}

/**
 * Migrate any pre-login anonymous local records into the newly connected user's workspace
 * without losing records or changing UUIDs.
 */
export async function adoptAnonymousDataToUser(userId: string): Promise<{
  adoptedParties: number;
  adoptedTransactions: number;
  adoptedDeletions: number;
}> {
  const targetWs = normalizeWorkspace(userId);
  if (targetWs === ANONYMOUS_WORKSPACE) {
    return { adoptedParties: 0, adoptedTransactions: 0, adoptedDeletions: 0 };
  }

  const db = await openKhataDb();
  const tx = db.transaction(
    [STORES.PARTIES, STORES.TRANSACTIONS, STORES.DELETION_HISTORY],
    'readwrite'
  );

  const partyStore = tx.objectStore(STORES.PARTIES);
  const txStore = tx.objectStore(STORES.TRANSACTIONS);
  const historyStore = tx.objectStore(STORES.DELETION_HISTORY);

  const [allParties, allTxs, allHistory] = await Promise.all([
    wrapRequest<Party[]>(partyStore.getAll()),
    wrapRequest<LedgerTransaction[]>(txStore.getAll()),
    wrapRequest<DeletionHistoryRecord[]>(historyStore.getAll()),
  ]);

  let adoptedParties = 0;
  let adoptedTransactions = 0;
  let adoptedDeletions = 0;

  for (const p of allParties) {
    if (recordWorkspace(p) === ANONYMOUS_WORKSPACE) {
      partyStore.put({
        ...p,
        workspaceId: targetWs,
        userId: targetWs,
        syncStatus: 'pending',
      });
      adoptedParties += 1;
    }
  }

  for (const t of allTxs) {
    if (recordWorkspace(t) === ANONYMOUS_WORKSPACE) {
      txStore.put({
        ...t,
        workspaceId: targetWs,
        userId: targetWs,
        syncStatus: 'pending',
      });
      adoptedTransactions += 1;
    }
  }

  for (const h of allHistory) {
    if (recordWorkspace(h) === ANONYMOUS_WORKSPACE) {
      historyStore.put({
        ...h,
        workspaceId: targetWs,
        userId: targetWs,
        syncStatus: 'pending',
      });
      adoptedDeletions += 1;
    }
  }

  await waitForTransaction(tx).catch((err) => {
    throw formatStorageError(err);
  });

  return { adoptedParties, adoptedTransactions, adoptedDeletions };
}

/**
 * Persist merged or updated sync records atomically into IndexedDB.
 */
export async function applyWorkspaceSyncUpdates(params: {
  partiesToPut?: Party[];
  transactionsToPut?: LedgerTransaction[];
  deletionsToPut?: DeletionHistoryRecord[];
  syncMeta?: WorkspaceSyncMeta;
}): Promise<void> {
  const db = await openKhataDb();
  const tx = db.transaction(
    [STORES.PARTIES, STORES.TRANSACTIONS, STORES.DELETION_HISTORY, STORES.SYNC_META],
    'readwrite'
  );

  const partyStore = tx.objectStore(STORES.PARTIES);
  const txStore = tx.objectStore(STORES.TRANSACTIONS);
  const historyStore = tx.objectStore(STORES.DELETION_HISTORY);
  const metaStore = tx.objectStore(STORES.SYNC_META);

  for (const p of params.partiesToPut ?? []) {
    partyStore.put(p);
  }
  for (const t of params.transactionsToPut ?? []) {
    txStore.put(t);
  }
  for (const d of params.deletionsToPut ?? []) {
    historyStore.put(d);
  }
  if (params.syncMeta) {
    metaStore.put(params.syncMeta);
  }

  await waitForTransaction(tx).catch((err) => {
    throw formatStorageError(err);
  });
}
