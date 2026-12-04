import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ANONYMOUS_WORKSPACE,
  adoptAnonymousDataToUser,
  loadWorkspaceRawSnapshot,
} from '../db/khataDb';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabaseClient';
import {
  fetchAndMergeCloudData,
  resolveConflictRecord,
  syncWorkspaceToCloud,
} from '../sync/cloudSync';
import type {
  AuthAccount,
  GlobalSyncState,
  SyncConflictItem,
  SyncProgressState,
} from '../types/ledger';

const CACHED_ACCOUNT_KEY = 'my_khata_cached_account_v1';

function loadCachedAccount(): AuthAccount | null {
  try {
    const raw = window.localStorage.getItem(CACHED_ACCOUNT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthAccount>;
    if (typeof parsed.id === 'string' && typeof parsed.email === 'string') {
      return {
        id: parsed.id,
        email: parsed.email,
        accountName:
          typeof parsed.accountName === 'string' && parsed.accountName.trim()
            ? parsed.accountName
            : parsed.email.split('@')[0],
        emailVerified: Boolean(parsed.emailVerified),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function saveCachedAccount(account: AuthAccount | null): void {
  try {
    if (!account) {
      window.localStorage.removeItem(CACHED_ACCOUNT_KEY);
    } else {
      window.localStorage.setItem(CACHED_ACCOUNT_KEY, JSON.stringify(account));
    }
  } catch {
    // ignore storage restriction
  }
}

interface AuthSyncContextValue {
  supabaseConfigured: boolean;
  authReady: boolean;
  account: AuthAccount | null;
  activeWorkspaceId: string;
  isOnline: boolean;
  syncState: GlobalSyncState;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastFetchedAt: string | null;
  lastSyncError: string | null;
  syncProgress: SyncProgressState | null;
  conflicts: SyncConflictItem[];
  dataRevision: number;
  bumpDataRevision: () => void;
  refreshSyncStats: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<AuthAccount>;
  logoutLocal: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
  syncDataManual: () => Promise<void>;
  fetchDataManual: () => Promise<void>;
  dismissSyncProgress: () => void;
  resolveConflict: (
    conflict: SyncConflictItem,
    resolution: 'keep_local' | 'use_cloud'
  ) => Promise<void>;
}

const AuthSyncContext = createContext<AuthSyncContextValue | null>(null);

export const AuthSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const supabaseConfigured = isSupabaseConfigured();
  const [account, setAccount] = useState<AuthAccount | null>(() =>
    supabaseConfigured ? loadCachedAccount() : null
  );
  const [authReady, setAuthReady] = useState(!supabaseConfigured);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncState, setSyncState] = useState<GlobalSyncState>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'idle'
  );
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [syncProgress, setSyncProgress] = useState<SyncProgressState | null>(null);
  const [conflicts, setConflicts] = useState<SyncConflictItem[]>([]);
  const [dataRevision, setDataRevision] = useState(0);

  const syncInFlightRef = useRef(false);
  const lastAutoFetchAtRef = useRef(0);
  const startupFetchedForUserRef = useRef<string | null>(null);

  const activeWorkspaceId = account?.id ?? ANONYMOUS_WORKSPACE;

  const bumpDataRevision = useCallback(() => {
    setDataRevision((v) => v + 1);
  }, []);

  const refreshSyncStats = useCallback(async () => {
    try {
      const raw = await loadWorkspaceRawSnapshot(activeWorkspaceId);
      const pending =
        raw.parties.filter((p) => (p.syncStatus ?? 'pending') === 'pending').length +
        raw.transactions.filter((t) => (t.syncStatus ?? 'pending') === 'pending').length +
        raw.deletionHistory.filter((d) => (d.syncStatus ?? 'pending') === 'pending').length;

      setPendingCount(pending);
      setLastSyncedAt(raw.syncMeta.lastSyncedAt);
      setLastFetchedAt(raw.syncMeta.lastFetchedAt);
      setLastSyncError(raw.syncMeta.lastError);

      if (!isOnline) {
        setSyncState('offline');
      } else if (!syncInFlightRef.current) {
        if (raw.syncMeta.lastError) setSyncState('error');
        else if (account && pending === 0 && raw.syncMeta.lastSyncedAt) setSyncState('synced');
        else setSyncState('idle');
      }
    } catch {
      // ignore read stats error
    }
  }, [activeWorkspaceId, isOnline, account]);

  useEffect(() => {
    void refreshSyncStats();
  }, [refreshSyncStats, dataRevision]);

  // Network online/offline listeners
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setSyncState((prev) => (prev === 'offline' ? 'idle' : prev));
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncState('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const runBackgroundFetch = useCallback(
    async (userId: string, force = false) => {
      const supabase = getSupabaseClient();
      if (!supabase || !navigator.onLine) return;
      if (syncInFlightRef.current) return;

      const now = Date.now();
      if (!force && now - lastAutoFetchAtRef.current < 25000) return;

      syncInFlightRef.current = true;
      lastAutoFetchAtRef.current = now;
      setSyncState('fetching');

      try {
        const res = await fetchAndMergeCloudData({ supabase, userId });
        setConflicts(res.conflicts);
        setLastFetchedAt(res.fetchedAt);
        setLastSyncError(null);
        bumpDataRevision();
      } catch (err) {
        // Silent background error — never block offline usage
        const msg = err instanceof Error ? err.message : 'Background fetch failed.';
        setLastSyncError(msg);
      } finally {
        syncInFlightRef.current = false;
        setSyncState(navigator.onLine ? 'idle' : 'offline');
        void refreshSyncStats();
      }
    },
    [bumpDataRevision, refreshSyncStats]
  );

  // Restore Supabase session on startup & listen for auth changes
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    let mounted = true;

    const hydrateProfileAndAccount = async (user: {
      id: string;
      email?: string;
      email_confirmed_at?: string | null;
      user_metadata?: Record<string, unknown>;
    }): Promise<AuthAccount | null> => {
      if (!user.email || !user.email_confirmed_at) return null;

      let accountName =
        typeof user.user_metadata?.account_name === 'string' &&
        user.user_metadata.account_name.trim()
          ? user.user_metadata.account_name.trim()
          : user.email.split('@')[0];

      if (navigator.onLine) {
        try {
          const { data: profile } = await supabase
            .from('profiles')
            .select('account_name')
            .eq('id', user.id)
            .maybeSingle();
          if (profile?.account_name) {
            accountName = profile.account_name;
          }
        } catch {
          // ignore offline profile lookup failure
        }
      }

      return {
        id: user.id,
        email: user.email,
        accountName,
        emailVerified: true,
      };
    };

    const initSession = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!mounted) return;
        const sessionUser = data.session?.user;
        if (sessionUser) {
          const acc = await hydrateProfileAndAccount(sessionUser);
          if (!mounted) return;
          setAccount(acc);
          saveCachedAccount(acc);

          if (acc && startupFetchedForUserRef.current !== acc.id) {
            startupFetchedForUserRef.current = acc.id;
            void adoptAnonymousDataToUser(acc.id).then(() => {
              bumpDataRevision();
              void runBackgroundFetch(acc.id, true);
            });
          }
        } else {
          setAccount(null);
          saveCachedAccount(null);
        }
      } catch {
        // Keep cached account if offline and getSession threw
      } finally {
        if (mounted) setAuthReady(true);
      }
    };

    void initSession();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT' || !session?.user) {
        setAccount(null);
        saveCachedAccount(null);
        startupFetchedForUserRef.current = null;
        setConflicts([]);
        bumpDataRevision();
        return;
      }

      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void hydrateProfileAndAccount(session.user).then((acc) => {
          if (!mounted || !acc) return;
          setAccount(acc);
          saveCachedAccount(acc);
        });
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [bumpDataRevision, runBackgroundFetch]);

  // Automatically fetch when connectivity returns or PWA returns to foreground
  useEffect(() => {
    if (!account) return;

    const onOnline = () => {
      void runBackgroundFetch(account.id, false);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void runBackgroundFetch(account.id, false);
      }
    };

    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [account, runBackgroundFetch]);

  const loginWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthAccount> => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        throw new Error('Cloud sync is not configured. Check VITE_SUPABASE_URL and key.');
      }
      if (!navigator.onLine) {
        throw new Error('Internet connection is required to log in.');
      }

      const normalized = email.trim().toLowerCase();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalized,
        password,
      });

      if (error || !data.user) {
        throw new Error(error?.message || 'Invalid email or password.');
      }

      if (!data.user.email_confirmed_at) {
        await supabase.auth.signOut({ scope: 'local' });
        throw new Error('Please verify your email address with the 6-digit OTP before logging in.');
      }

      // Preserve any pre-login anonymous local data into this user's workspace
      await adoptAnonymousDataToUser(data.user.id);

      let accountName =
        typeof data.user.user_metadata?.account_name === 'string' &&
        data.user.user_metadata.account_name.trim()
          ? data.user.user_metadata.account_name.trim()
          : normalized.split('@')[0];

      const { data: profile } = await supabase
        .from('profiles')
        .select('account_name')
        .eq('id', data.user.id)
        .maybeSingle();
      if (profile?.account_name) {
        accountName = profile.account_name;
      }

      const acc: AuthAccount = {
        id: data.user.id,
        email: data.user.email ?? normalized,
        accountName,
        emailVerified: true,
      };

      startupFetchedForUserRef.current = acc.id;
      setAccount(acc);
      saveCachedAccount(acc);
      bumpDataRevision();

      // Immediately fetch cloud data and merge safely
      await runBackgroundFetch(acc.id, true);
      return acc;
    },
    [bumpDataRevision, runBackgroundFetch]
  );

  const logoutLocal = useCallback(async () => {
    const supabase = getSupabaseClient();
    try {
      await supabase?.auth.signOut({ scope: 'local' });
    } catch {
      // Allow local sign-out even offline
    }
    startupFetchedForUserRef.current = null;
    setAccount(null);
    saveCachedAccount(null);
    setConflicts([]);
    setSyncProgress(null);
    bumpDataRevision();
  }, [bumpDataRevision]);

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    const supabase = getSupabaseClient();
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  }, []);

  const syncDataManual = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase || !account) {
      throw new Error('Please log in to sync data.');
    }
    if (!navigator.onLine) {
      throw new Error('You are offline. Local changes are saved and can be synced when online.');
    }
    if (syncInFlightRef.current) return;

    syncInFlightRef.current = true;
    setSyncState('syncing');
    setSyncProgress({
      mode: 'sync',
      phase: 'parties',
      percent: 5,
      partiesDone: 0,
      partiesTotal: 0,
      transactionsDone: 0,
      transactionsTotal: 0,
      deletionsDone: 0,
      deletionsTotal: 0,
      totalSyncedRecords: 0,
      timestamp: null,
      errorMessage: null,
    });

    try {
      const res = await syncWorkspaceToCloud({
        supabase,
        userId: account.id,
        onProgress: (p) => setSyncProgress(p),
      });
      setConflicts(res.conflicts);
      setLastSyncedAt(res.syncedAt);
      setLastSyncError(null);
      setSyncState('synced');
      bumpDataRevision();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed.';
      setLastSyncError(msg);
      setSyncState('error');
      setSyncProgress((prev) =>
        prev ? { ...prev, phase: 'error', errorMessage: msg } : null
      );
      throw err;
    } finally {
      syncInFlightRef.current = false;
      void refreshSyncStats();
    }
  }, [account, bumpDataRevision, refreshSyncStats]);

  const fetchDataManual = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase || !account) {
      throw new Error('Please log in to fetch cloud data.');
    }
    if (!navigator.onLine) {
      throw new Error('You are offline. Connect to the internet to fetch cloud data.');
    }
    if (syncInFlightRef.current) return;

    syncInFlightRef.current = true;
    setSyncState('fetching');
    setSyncProgress({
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
    });

    try {
      const res = await fetchAndMergeCloudData({
        supabase,
        userId: account.id,
        onProgress: (p) => setSyncProgress(p),
      });
      setConflicts(res.conflicts);
      setLastFetchedAt(res.fetchedAt);
      setLastSyncError(null);
      setSyncState('synced');
      bumpDataRevision();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Fetch failed.';
      setLastSyncError(msg);
      setSyncState('error');
      setSyncProgress((prev) =>
        prev ? { ...prev, phase: 'error', errorMessage: msg } : null
      );
      throw err;
    } finally {
      syncInFlightRef.current = false;
      void refreshSyncStats();
    }
  }, [account, bumpDataRevision, refreshSyncStats]);

  const dismissSyncProgress = useCallback(() => {
    setSyncProgress(null);
  }, []);

  const resolveConflict = useCallback(
    async (conflict: SyncConflictItem, resolution: 'keep_local' | 'use_cloud') => {
      if (!account) return;
      await resolveConflictRecord({ userId: account.id, conflict, resolution });
      setConflicts((prev) => prev.filter((c) => c.id !== conflict.id));
      bumpDataRevision();
      await refreshSyncStats();
    },
    [account, bumpDataRevision, refreshSyncStats]
  );

  const value = useMemo<AuthSyncContextValue>(
    () => ({
      supabaseConfigured,
      authReady,
      account,
      activeWorkspaceId,
      isOnline,
      syncState,
      pendingCount,
      lastSyncedAt,
      lastFetchedAt,
      lastSyncError,
      syncProgress,
      conflicts,
      dataRevision,
      bumpDataRevision,
      refreshSyncStats,
      loginWithEmail,
      logoutLocal,
      getAccessToken,
      syncDataManual,
      fetchDataManual,
      dismissSyncProgress,
      resolveConflict,
    }),
    [
      supabaseConfigured,
      authReady,
      account,
      activeWorkspaceId,
      isOnline,
      syncState,
      pendingCount,
      lastSyncedAt,
      lastFetchedAt,
      lastSyncError,
      syncProgress,
      conflicts,
      dataRevision,
      bumpDataRevision,
      refreshSyncStats,
      loginWithEmail,
      logoutLocal,
      getAccessToken,
      syncDataManual,
      fetchDataManual,
      dismissSyncProgress,
      resolveConflict,
    ]
  );

  return <AuthSyncContext.Provider value={value}>{children}</AuthSyncContext.Provider>;
};

export function useAuthSync(): AuthSyncContextValue {
  const ctx = useContext(AuthSyncContext);
  if (!ctx) {
    throw new Error('useAuthSync must be used inside AuthSyncProvider');
  }
  return ctx;
}

export function useOptionalAuthSync(): AuthSyncContextValue | null {
  return useContext(AuthSyncContext);
}
