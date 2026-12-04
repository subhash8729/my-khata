import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { BackendEnv } from '../config/env.js';

export interface SupabaseAuthGateway {
  findUserByEmail(email: string): Promise<User | null>;
  getUserFromToken(accessToken: string): Promise<User | null>;
  createUnconfirmedUser(params: {
    email: string;
    password: string;
    accountName: string;
  }): Promise<User>;
  updateUnconfirmedUser(params: {
    userId: string;
    password: string;
    accountName: string;
  }): Promise<User>;
  confirmUserEmailAndUpsertProfile(params: {
    userId: string;
    email: string;
    accountName: string;
  }): Promise<void>;
  verifyPasswordCredentials(email: string, password: string): Promise<boolean>;
  updateUserPasswordAndRevokeSessions(userId: string, newPassword: string): Promise<void>;
  getPasswordChangedAt(userId: string): Promise<string | null>;
}

export function createSupabaseAdminClient(env: BackendEnv): SupabaseClient {
  if (!env.supabaseUrl || !env.supabaseSecretKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must be configured in backend .env');
  }

  return createClient(env.supabaseUrl, env.supabaseSecretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function createSupabaseAuthGateway(
  supabaseAdmin: SupabaseClient,
  env: BackendEnv
): SupabaseAuthGateway {
  return {
    async findUserByEmail(email) {
      const normalized = email.trim().toLowerCase();

      // Fast path via profiles table if user already confirmed
      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .ilike('email', normalized)
        .maybeSingle();

      if (profile?.id) {
        const { data, error } = await supabaseAdmin.auth.admin.getUserById(profile.id);
        if (!error && data.user) {
          return data.user;
        }
      }

      // Paginated fallback to find unconfirmed auth users too
      let page = 1;
      const perPage = 200;
      while (page <= 25) {
        const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
        if (error || !data?.users?.length) break;
        const match = data.users.find((u) => u.email?.toLowerCase() === normalized);
        if (match) return match;
        if (data.users.length < perPage) break;
        page += 1;
      }

      return null;
    },

    async getUserFromToken(accessToken) {
      const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
      if (error || !data.user) return null;
      return data.user;
    },

    async createUnconfirmedUser({ email, password, accountName }) {
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email: email.trim().toLowerCase(),
        password,
        email_confirm: false,
        user_metadata: { account_name: accountName.trim() },
      });

      if (error || !data.user) {
        throw new Error(error?.message || 'Unable to create user account.');
      }

      return data.user;
    },

    async updateUnconfirmedUser({ userId, password, accountName }) {
      const { data, error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        password,
        email_confirm: false,
        user_metadata: { account_name: accountName.trim() },
      });

      if (error || !data.user) {
        throw new Error(error?.message || 'Unable to update pending signup account.');
      }

      return data.user;
    },

    async confirmUserEmailAndUpsertProfile({ userId, email, accountName }) {
      const { error: confirmErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        email_confirm: true,
      });

      if (confirmErr) {
        throw new Error(confirmErr.message || 'Unable to verify email in Supabase Auth.');
      }

      const now = new Date().toISOString();
      const { error: profileErr } = await supabaseAdmin.from('profiles').upsert(
        {
          id: userId,
          email: email.trim().toLowerCase(),
          account_name: accountName.trim() || email.split('@')[0],
          updated_at: now,
        },
        { onConflict: 'id' }
      );

      if (profileErr) {
        throw new Error('Email verified, but failed to initialize user profile.');
      }
    },

    async verifyPasswordCredentials(email, password) {
      // Stateless throwaway client so no session state leaks on server
      const ephemeralClient = createClient(env.supabaseUrl, env.supabaseSecretKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });
      const { data, error } = await ephemeralClient.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      return !error && Boolean(data.user);
    },

    async updateUserPasswordAndRevokeSessions(userId, newPassword) {
      const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        password: newPassword,
      });
      if (updateErr) {
        throw new Error(updateErr.message || 'Unable to update password.');
      }

      // Revoke all refresh sessions globally
      await supabaseAdmin.auth.admin.signOut(userId, 'global');

      // Record timestamp so protected backend routes can also reject pre-change JWTs
      await supabaseAdmin
        .from('profiles')
        .update({ password_changed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', userId);
    },

    async getPasswordChangedAt(userId) {
      const { data } = await supabaseAdmin
        .from('profiles')
        .select('password_changed_at')
        .eq('id', userId)
        .maybeSingle();
      return data?.password_changed_at ?? null;
    },
  };
}
