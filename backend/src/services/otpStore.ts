import type { SupabaseClient } from '@supabase/supabase-js';
import type { OtpPurpose } from './mailer.js';
import {
  generateOpaqueToken,
  generateOtpCode,
  hashSecretValue,
  verifySecretValue,
} from './otpCrypto.js';

export const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
export const RESET_TOKEN_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
export const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const MAX_OTP_ATTEMPTS = 5;

export interface OtpRecord {
  id: string;
  email: string;
  purpose: OtpPurpose;
  user_id: string | null;
  otp_hash: string;
  attempts: number;
  max_attempts: number;
  expires_at: string;
  consumed_at: string | null;
  reset_token_hash: string | null;
  reset_token_expires_at: string | null;
  last_sent_at: string;
  created_at: string;
}

export interface IssueOtpResult {
  otp: string;
  expiresAt: string;
  cooldownSeconds: number;
}

export type VerifyOtpResult =
  | { ok: true; recordId: string; userId: string | null; token: string; tokenExpiresAt: string }
  | {
      ok: false;
      reason: 'not_found' | 'expired' | 'locked' | 'invalid';
      attemptsRemaining?: number;
    };

export interface OtpStore {
  getCooldownRemainingSeconds(email: string, purpose: OtpPurpose): Promise<number>;
  issueOtp(params: { email: string; purpose: OtpPurpose; userId: string | null }): Promise<IssueOtpResult>;
  verifyOtp(params: { email: string; purpose: OtpPurpose; otp: string }): Promise<VerifyOtpResult>;
  verifyAndConsumeToken(params: {
    email: string;
    purpose: OtpPurpose;
    token: string;
  }): Promise<{ ok: true; userId: string | null } | { ok: false }>;
  invalidateAll(params: { email: string; purpose: OtpPurpose }): Promise<void>;
}

export function createSupabaseOtpStore(supabase: SupabaseClient, otpSecret: string): OtpStore {
  return {
    async getCooldownRemainingSeconds(email, purpose) {
      const normalized = email.trim().toLowerCase();
      const { data, error } = await supabase
        .from('otp_codes')
        .select('last_sent_at')
        .eq('email', normalized)
        .eq('purpose', purpose)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        throw new Error('Unable to check OTP rate limit state.');
      }
      if (!data?.last_sent_at) return 0;

      const elapsed = Date.now() - new Date(data.last_sent_at).getTime();
      if (elapsed >= RESEND_COOLDOWN_MS) return 0;
      return Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
    },

    async issueOtp({ email, purpose, userId }) {
      const normalized = email.trim().toLowerCase();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS).toISOString();
      const otp = generateOtpCode();
      const otpHash = hashSecretValue(otp, otpSecret);

      // Invalidate any previous unconsumed OTPs for the same email & purpose
      await supabase
        .from('otp_codes')
        .update({ consumed_at: now.toISOString(), reset_token_hash: null, reset_token_expires_at: null })
        .eq('email', normalized)
        .eq('purpose', purpose)
        .is('consumed_at', null);

      const { error } = await supabase.from('otp_codes').insert({
        email: normalized,
        purpose,
        user_id: userId,
        otp_hash: otpHash,
        attempts: 0,
        max_attempts: MAX_OTP_ATTEMPTS,
        expires_at: expiresAt,
        last_sent_at: now.toISOString(),
        created_at: now.toISOString(),
      });

      if (error) {
        throw new Error('Failed to store verification code.');
      }

      return {
        otp,
        expiresAt,
        cooldownSeconds: Math.floor(RESEND_COOLDOWN_MS / 1000),
      };
    },

    async verifyOtp({ email, purpose, otp }) {
      const normalized = email.trim().toLowerCase();
      const { data: record, error } = await supabase
        .from('otp_codes')
        .select('*')
        .eq('email', normalized)
        .eq('purpose', purpose)
        .is('consumed_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle<OtpRecord>();

      if (error) {
        throw new Error('Unable to verify code.');
      }
      if (!record) {
        return { ok: false, reason: 'not_found' };
      }

      if (new Date(record.expires_at).getTime() <= Date.now()) {
        await supabase
          .from('otp_codes')
          .update({ consumed_at: new Date().toISOString() })
          .eq('id', record.id);
        return { ok: false, reason: 'expired' };
      }

      if (record.attempts >= record.max_attempts) {
        return { ok: false, reason: 'locked', attemptsRemaining: 0 };
      }

      const matches = verifySecretValue(otp.trim(), record.otp_hash, otpSecret);
      if (!matches) {
        const nextAttempts = record.attempts + 1;
        const locked = nextAttempts >= record.max_attempts;
        await supabase
          .from('otp_codes')
          .update({
            attempts: nextAttempts,
            ...(locked ? { consumed_at: new Date().toISOString() } : {}),
          })
          .eq('id', record.id);

        if (locked) {
          return { ok: false, reason: 'locked', attemptsRemaining: 0 };
        }
        return {
          ok: false,
          reason: 'invalid',
          attemptsRemaining: record.max_attempts - nextAttempts,
        };
      }

      const now = new Date();
      const token = generateOpaqueToken();
      const tokenExpiresAt = new Date(now.getTime() + RESET_TOKEN_EXPIRY_MS).toISOString();
      const tokenHash = hashSecretValue(token, otpSecret);

      const { error: updateErr } = await supabase
        .from('otp_codes')
        .update({
          consumed_at: now.toISOString(),
          reset_token_hash: purpose === 'signup' ? null : tokenHash,
          reset_token_expires_at: purpose === 'signup' ? null : tokenExpiresAt,
        })
        .eq('id', record.id)
        .is('consumed_at', null);

      if (updateErr) {
        throw new Error('Failed to finalize OTP verification.');
      }

      return {
        ok: true,
        recordId: record.id,
        userId: record.user_id,
        token,
        tokenExpiresAt,
      };
    },

    async verifyAndConsumeToken({ email, purpose, token }) {
      const normalized = email.trim().toLowerCase();
      const { data: records, error } = await supabase
        .from('otp_codes')
        .select('*')
        .eq('email', normalized)
        .eq('purpose', purpose)
        .not('reset_token_hash', 'is', null)
        .order('created_at', { ascending: false })
        .limit(3);

      if (error || !records || records.length === 0) {
        return { ok: false };
      }

      const nowMs = Date.now();
      for (const rec of records as OtpRecord[]) {
        if (!rec.reset_token_hash || !rec.reset_token_expires_at) continue;
        if (new Date(rec.reset_token_expires_at).getTime() <= nowMs) continue;
        if (verifySecretValue(token, rec.reset_token_hash, otpSecret)) {
          await supabase
            .from('otp_codes')
            .update({ reset_token_hash: null, reset_token_expires_at: null })
            .eq('id', rec.id);
          return { ok: true, userId: rec.user_id };
        }
      }

      return { ok: false };
    },

    async invalidateAll({ email, purpose }) {
      const normalized = email.trim().toLowerCase();
      await supabase
        .from('otp_codes')
        .update({
          consumed_at: new Date().toISOString(),
          reset_token_hash: null,
          reset_token_expires_at: null,
        })
        .eq('email', normalized)
        .eq('purpose', purpose);
    },
  };
}
