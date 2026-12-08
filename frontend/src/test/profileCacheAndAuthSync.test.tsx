import 'fake-indexeddb/auto';
import React, { StrictMode } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthSyncProvider, useAuthSync } from '../context/AuthSyncContext';
import {
  clearAllProfileCache,
  fetchProfilesBatch,
  fetchUserProfile,
  getCachedUserProfileSnapshot,
  invalidateUserProfile,
} from '../lib/profileCache';

const mockGetSupabaseClient = vi.fn();
const mockIsSupabaseConfigured = vi.fn();

vi.mock('../lib/supabaseClient', () => ({
  getSupabaseClient: () => mockGetSupabaseClient(),
  isSupabaseConfigured: () => mockIsSupabaseConfigured(),
}));

describe('profileCache', () => {
  beforeEach(() => {
    clearAllProfileCache();
  });

  it('deduplicates concurrent requests, caches responses, and handles invalidation and missing profiles', async () => {
    let queryCount = 0;
    let currentName: string | null = 'Ramesh Traders';

    const supabase = {
      from: vi.fn((table: string) => {
        expect(table).toBe('profiles');
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => {
                queryCount += 1;
                await new Promise((r) => setTimeout(r, 15));
                return {
                  data: currentName ? { account_name: currentName } : null,
                  error: null,
                };
              }),
            })),
          })),
        };
      }),
    } as unknown as SupabaseClient;

    // Concurrent calls for the same user should share one network request
    const [p1, p2, p3] = await Promise.all([
      fetchUserProfile(supabase, 'user-1'),
      fetchUserProfile(supabase, 'user-1'),
      fetchUserProfile(supabase, 'user-1'),
    ]);

    expect(queryCount).toBe(1);
    expect(p1.accountName).toBe('Ramesh Traders');
    expect(p2.accountName).toBe('Ramesh Traders');
    expect(p3.accountName).toBe('Ramesh Traders');

    // Subsequent call within staleTime uses cache (0 extra requests)
    const cached = await fetchUserProfile(supabase, 'user-1');
    expect(queryCount).toBe(1);
    expect(cached.accountName).toBe('Ramesh Traders');

    // Invalidation forces fresh fetch on next read
    currentName = 'Ramesh Wholesale';
    invalidateUserProfile('user-1');
    const updated = await fetchUserProfile(supabase, 'user-1');
    expect(queryCount).toBe(2);
    expect(updated.accountName).toBe('Ramesh Wholesale');

    // Clearing cache drops stored profile
    clearAllProfileCache();
    expect(getCachedUserProfileSnapshot('user-1')).toBeNull();

    // Missing profile caches 'missing' status and avoids repeated queries
    currentName = null;
    const missing1 = await fetchUserProfile(supabase, 'user-missing');
    const missing2 = await fetchUserProfile(supabase, 'user-missing');
    expect(queryCount).toBe(3);
    expect(missing1.status).toBe('missing');
    expect(missing2.status).toBe('missing');
  });

  it('batch-fetches multiple uncached profiles in a single .in() query', async () => {
    const inCalls: string[][] = [];
    const supabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          in: vi.fn(async (_col: string, ids: string[]) => {
            inCalls.push(ids);
            return {
              data: ids.map((id) => ({ id, account_name: `Name for ${id}` })),
              error: null,
            };
          }),
        })),
      })),
    } as unknown as SupabaseClient;

    const first = await fetchProfilesBatch(supabase, ['u1', 'u2', 'u1']);
    expect(inCalls).toEqual([['u1', 'u2']]);
    expect(first.get('u1')?.accountName).toBe('Name for u1');
    expect(first.get('u2')?.accountName).toBe('Name for u2');

    // Second batch only queries uncached 'u3'
    const second = await fetchProfilesBatch(supabase, ['u1', 'u2', 'u3']);
    expect(inCalls).toEqual([['u1', 'u2'], ['u3']]);
    expect(second.get('u3')?.accountName).toBe('Name for u3');
  });
});

describe('AuthSyncProvider profile request stability', () => {
  beforeEach(() => {
    clearAllProfileCache();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    clearAllProfileCache();
  });

  it('fetches profile once on startup under StrictMode, stays idle without looping, and clears on logout/switch', async () => {
    let profileQueryCount = 0;
    let profileName = 'Ramesh Traders';
    let authCallback: ((event: string, session: unknown) => void) | null = null;
    let activeUser = {
      id: 'user-1',
      email: 'ramesh@example.com',
      email_confirmed_at: '2026-01-01T00:00:00Z',
      user_metadata: { account_name: 'Fallback Name' },
    };

    const mockSupabase = {
      auth: {
        getSession: vi.fn(async () => ({
          data: { session: { user: activeUser, access_token: 'tok-1' } },
        })),
        onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => void) => {
          authCallback = cb;
          return {
            data: {
              subscription: {
                unsubscribe: vi.fn(),
              },
            },
          };
        }),
        signInWithPassword: vi.fn(async () => ({
          data: {
            user: {
              id: 'user-2',
              email: 'shyam@example.com',
              email_confirmed_at: '2026-01-01T00:00:00Z',
              user_metadata: { account_name: 'Shyam Fallback' },
            },
          },
          error: null,
        })),
        signOut: vi.fn(async () => ({ error: null })),
      },
      from: vi.fn((table: string) => {
        if (table === 'profiles') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn((_col: string, id: string) => ({
                maybeSingle: vi.fn(async () => {
                  profileQueryCount += 1;
                  return {
                    data: { account_name: id === 'user-2' ? 'Shyam Stores' : profileName },
                    error: null,
                  };
                }),
              })),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              order: vi.fn(() => ({
                range: vi.fn(async () => ({ data: [], error: null })),
              })),
            })),
          })),
        };
      }),
    };

    mockIsSupabaseConfigured.mockReturnValue(true);
    mockGetSupabaseClient.mockReturnValue(mockSupabase);

    let exposedAuth: ReturnType<typeof useAuthSync> | null = null;

    const ProfileConsumerA: React.FC = () => {
      const ctx = useAuthSync();
      exposedAuth = ctx;
      return (
        <div>
          <div data-testid="name-a">{ctx.account?.accountName ?? 'anon'}</div>
          <div data-testid="sync-state">{ctx.syncState}</div>
          <div data-testid="last-fetched">{ctx.lastFetchedAt ?? ''}</div>
        </div>
      );
    };

    const ProfileConsumerB: React.FC = () => {
      const ctx = useAuthSync();
      return <div data-testid="name-b">{ctx.account?.accountName ?? 'anon'}</div>;
    };

    render(
      <StrictMode>
        <AuthSyncProvider>
          <ProfileConsumerA />
          <ProfileConsumerB />
        </AuthSyncProvider>
      </StrictMode>
    );

    await waitFor(() => {
      expect(screen.getByTestId('name-a').textContent).toBe('Ramesh Traders');
      expect(screen.getByTestId('name-b').textContent).toBe('Ramesh Traders');
      expect(screen.getByTestId('last-fetched').textContent).not.toBe('');
      expect(screen.getByTestId('sync-state').textContent).toBe('idle');
    });

    // Even under StrictMode double-mount + multiple consumers, only 1 profile query runs
    expect(profileQueryCount).toBe(1);

    // Stay idle for 250ms: zero additional profile queries should occur
    await act(async () => {
      await new Promise((r) => setTimeout(r, 250));
    });
    expect(profileQueryCount).toBe(1);

    // TOKEN_REFRESHED must not re-query profiles
    await act(async () => {
      authCallback?.('TOKEN_REFRESHED', { user: activeUser, access_token: 'tok-2' });
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(profileQueryCount).toBe(1);

    // USER_UPDATED invalidates cache and refreshes profile once
    profileName = 'Ramesh Enterprises';
    await act(async () => {
      authCallback?.('USER_UPDATED', { user: activeUser, access_token: 'tok-2' });
    });
    await waitFor(() => {
      expect(screen.getByTestId('name-a').textContent).toBe('Ramesh Enterprises');
    });
    expect(profileQueryCount).toBe(2);

    // Logout clears account and profile cache
    await act(async () => {
      await exposedAuth?.logoutLocal();
    });
    await waitFor(() => {
      expect(screen.getByTestId('name-a').textContent).toBe('anon');
    });
    expect(getCachedUserProfileSnapshot('user-1')).toBeNull();
    expect(profileQueryCount).toBe(2);

    // Switching to another user loads the new user's profile once without leaking user-1
    await act(async () => {
      await exposedAuth?.loginWithEmail('shyam@example.com', 'Password123!');
    });
    await waitFor(() => {
      expect(screen.getByTestId('name-a').textContent).toBe('Shyam Stores');
    });
    expect(profileQueryCount).toBe(3);
    expect(getCachedUserProfileSnapshot('user-1')).toBeNull();
  });
});
