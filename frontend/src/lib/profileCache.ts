import type { SupabaseClient } from '@supabase/supabase-js';

export const PROFILE_CACHE_STALE_TIME_MS = 5 * 60 * 1000; // 5 minutes

export type ProfileStatus = 'loaded' | 'missing' | 'error';

export interface CachedUserProfile {
  userId: string;
  accountName: string | null;
  status: ProfileStatus;
  error?: string;
  fetchedAt: number;
}

const profileCache = new Map<string, CachedUserProfile>();
const inFlightRequests = new Map<string, Promise<CachedUserProfile>>();

function isEntryFresh(entry: CachedUserProfile, nowMs: number, staleTimeMs: number): boolean {
  if (entry.status === 'error') return false;
  return nowMs - entry.fetchedAt < staleTimeMs;
}

/**
 * Fetches a user's `account_name` from `profiles` with:
 * - per-user in-memory caching
 * - concurrent in-flight request deduplication (including React Strict Mode double-mounts)
 * - minimal column selection (`account_name` only)
 */
export async function fetchUserProfile(
  supabase: SupabaseClient,
  userId: string,
  options: { forceRefresh?: boolean; staleTimeMs?: number } = {}
): Promise<CachedUserProfile> {
  const { forceRefresh = false, staleTimeMs = PROFILE_CACHE_STALE_TIME_MS } = options;
  const nowMs = Date.now();

  if (!forceRefresh) {
    const cached = profileCache.get(userId);
    if (cached && isEntryFresh(cached, nowMs, staleTimeMs)) {
      return cached;
    }
  }

  const existingInFlight = inFlightRequests.get(userId);
  if (existingInFlight) {
    return existingInFlight;
  }

  const requestPromise = (async (): Promise<CachedUserProfile> => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('account_name')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        const previous = profileCache.get(userId);
        return {
          userId,
          accountName: previous?.accountName ?? null,
          status: 'error',
          error: error.message,
          fetchedAt: Date.now(),
        };
      }

      const cleanName =
        typeof data?.account_name === 'string' && data.account_name.trim()
          ? data.account_name.trim()
          : null;

      const entry: CachedUserProfile = {
        userId,
        accountName: cleanName,
        status: data ? 'loaded' : 'missing',
        fetchedAt: Date.now(),
      };
      profileCache.set(userId, entry);
      return entry;
    } catch (err) {
      const previous = profileCache.get(userId);
      return {
        userId,
        accountName: previous?.accountName ?? null,
        status: 'error',
        error: err instanceof Error ? err.message : 'Unable to fetch profile.',
        fetchedAt: Date.now(),
      };
    } finally {
      inFlightRequests.delete(userId);
    }
  })();

  inFlightRequests.set(userId, requestPromise);
  return requestPromise;
}

/**
 * Batch-fetches profiles for multiple user IDs in a single `.in('id', ...)` query,
 * skipping IDs that already have fresh cached entries.
 */
export async function fetchProfilesBatch(
  supabase: SupabaseClient,
  userIds: string[],
  options: { forceRefresh?: boolean; staleTimeMs?: number } = {}
): Promise<Map<string, CachedUserProfile>> {
  const { forceRefresh = false, staleTimeMs = PROFILE_CACHE_STALE_TIME_MS } = options;
  const uniqueIds = Array.from(new Set(userIds.map((id) => id.trim()).filter(Boolean)));
  const result = new Map<string, CachedUserProfile>();
  if (uniqueIds.length === 0) return result;

  const nowMs = Date.now();
  const idsToFetch: string[] = [];

  for (const id of uniqueIds) {
    if (!forceRefresh) {
      const cached = profileCache.get(id);
      if (cached && isEntryFresh(cached, nowMs, staleTimeMs)) {
        result.set(id, cached);
        continue;
      }
    }
    idsToFetch.push(id);
  }

  if (idsToFetch.length === 0) return result;

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, account_name')
      .in('id', idsToFetch);

    if (error) {
      for (const id of idsToFetch) {
        const previous = profileCache.get(id);
        result.set(id, {
          userId: id,
          accountName: previous?.accountName ?? null,
          status: 'error',
          error: error.message,
          fetchedAt: Date.now(),
        });
      }
      return result;
    }

    const byId = new Map<string, string | null>();
    for (const row of (data ?? []) as Array<{ id: string; account_name?: string | null }>) {
      const cleanName =
        typeof row.account_name === 'string' && row.account_name.trim()
          ? row.account_name.trim()
          : null;
      byId.set(row.id, cleanName);
    }

    const fetchedAt = Date.now();
    for (const id of idsToFetch) {
      const hasRow = byId.has(id);
      const entry: CachedUserProfile = {
        userId: id,
        accountName: byId.get(id) ?? null,
        status: hasRow ? 'loaded' : 'missing',
        fetchedAt,
      };
      profileCache.set(id, entry);
      result.set(id, entry);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to fetch profiles.';
    for (const id of idsToFetch) {
      const previous = profileCache.get(id);
      result.set(id, {
        userId: id,
        accountName: previous?.accountName ?? null,
        status: 'error',
        error: msg,
        fetchedAt: Date.now(),
      });
    }
  }

  return result;
}

export function getCachedUserProfileSnapshot(userId: string): CachedUserProfile | null {
  return profileCache.get(userId) ?? null;
}

export function invalidateUserProfile(userId: string): void {
  profileCache.delete(userId);
}

export function clearAllProfileCache(): void {
  profileCache.clear();
  inFlightRequests.clear();
}
