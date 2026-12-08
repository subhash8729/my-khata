import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { User } from '@supabase/supabase-js';
import { createApp } from '../createApp.js';
import type { MailerService, OtpPurpose } from '../services/mailer.js';
import {
  generateOpaqueToken,
  generateOtpCode,
  hashSecretValue,
  verifySecretValue,
} from '../services/otpCrypto.js';
import {
  MAX_OTP_ATTEMPTS,
  OTP_EXPIRY_MS,
  RESEND_COOLDOWN_MS,
  RESET_TOKEN_EXPIRY_MS,
  type OtpRecord,
  type OtpStore,
} from '../services/otpStore.js';
import type { SupabaseAuthGateway } from '../services/supabaseAdmin.js';

function createFakeTestHarness() {
  const secret = 'test-otp-secret';
  const records: OtpRecord[] = [];
  const sentEmails: Array<{ to: string; otp: string; purpose: OtpPurpose }> = [];

  interface FakeUser extends User {
    password: string;
    passwordChangedAt: string | null;
    sessionEpoch: number;
  }

  const users = new Map<string, FakeUser>();

  const makeJwtFor = (user: FakeUser, iatSeconds: number) => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: user.id, iat: iatSeconds, epoch: user.sessionEpoch })
    ).toString('base64url');
    return `${header}.${payload}.sig`;
  };

  let nowOffsetMs = 0;
  const nowMs = () => Date.now() + nowOffsetMs;

  const otpStore: OtpStore = {
    async getCooldownRemainingSeconds(email, purpose) {
      const normalized = email.trim().toLowerCase();
      const latest = [...records]
        .reverse()
        .find((r) => r.email === normalized && r.purpose === purpose);
      if (!latest) return 0;
      const elapsed = nowMs() - new Date(latest.last_sent_at).getTime();
      if (elapsed >= RESEND_COOLDOWN_MS) return 0;
      return Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
    },

    async issueOtp({ email, purpose, userId }) {
      const normalized = email.trim().toLowerCase();
      const now = new Date(nowMs());
      for (const r of records) {
        if (r.email === normalized && r.purpose === purpose && !r.consumed_at) {
          r.consumed_at = now.toISOString();
        }
      }
      const otp = generateOtpCode();
      const otpHash = hashSecretValue(otp, secret);
      // Verify stored hash is never plain OTP
      expect(otpHash).not.toContain(otp);

      const rec: OtpRecord = {
        id: `otp-${records.length + 1}`,
        email: normalized,
        purpose,
        user_id: userId,
        otp_hash: otpHash,
        attempts: 0,
        max_attempts: MAX_OTP_ATTEMPTS,
        expires_at: new Date(nowMs() + OTP_EXPIRY_MS).toISOString(),
        consumed_at: null,
        reset_token_hash: null,
        reset_token_expires_at: null,
        last_sent_at: now.toISOString(),
        created_at: now.toISOString(),
      };
      records.push(rec);
      return {
        otp,
        expiresAt: rec.expires_at,
        cooldownSeconds: 60,
      };
    },

    async verifyOtp({ email, purpose, otp }) {
      const normalized = email.trim().toLowerCase();
      const rec = [...records]
        .reverse()
        .find((r) => r.email === normalized && r.purpose === purpose && !r.consumed_at);
      if (!rec) return { ok: false, reason: 'not_found' };
      if (new Date(rec.expires_at).getTime() <= nowMs()) {
        rec.consumed_at = new Date(nowMs()).toISOString();
        return { ok: false, reason: 'expired' };
      }
      if (rec.attempts >= rec.max_attempts) {
        return { ok: false, reason: 'locked', attemptsRemaining: 0 };
      }
      if (!verifySecretValue(otp.trim(), rec.otp_hash, secret)) {
        rec.attempts += 1;
        if (rec.attempts >= rec.max_attempts) {
          rec.consumed_at = new Date(nowMs()).toISOString();
          return { ok: false, reason: 'locked', attemptsRemaining: 0 };
        }
        return { ok: false, reason: 'invalid', attemptsRemaining: rec.max_attempts - rec.attempts };
      }
      rec.consumed_at = new Date(nowMs()).toISOString();
      const token = generateOpaqueToken();
      const tokenExpiresAt = new Date(nowMs() + RESET_TOKEN_EXPIRY_MS).toISOString();
      if (purpose !== 'signup') {
        rec.reset_token_hash = hashSecretValue(token, secret);
        rec.reset_token_expires_at = tokenExpiresAt;
      }
      return { ok: true, recordId: rec.id, userId: rec.user_id, token, tokenExpiresAt };
    },

    async verifyAndConsumeToken({ email, purpose, token }) {
      const normalized = email.trim().toLowerCase();
      const rec = [...records]
        .reverse()
        .find((r) => r.email === normalized && r.purpose === purpose && r.reset_token_hash);
      if (!rec || !rec.reset_token_hash || !rec.reset_token_expires_at) return { ok: false };
      if (new Date(rec.reset_token_expires_at).getTime() <= nowMs()) return { ok: false };
      if (!verifySecretValue(token, rec.reset_token_hash, secret)) return { ok: false };
      rec.reset_token_hash = null;
      rec.reset_token_expires_at = null;
      return { ok: true, userId: rec.user_id };
    },

    async invalidateAll({ email, purpose }) {
      const normalized = email.trim().toLowerCase();
      for (const r of records) {
        if (r.email === normalized && r.purpose === purpose) {
          r.consumed_at = r.consumed_at ?? new Date(nowMs()).toISOString();
          r.reset_token_hash = null;
          r.reset_token_expires_at = null;
        }
      }
    },
  };

  const authGateway: SupabaseAuthGateway = {
    async findUserByEmail(email) {
      return users.get(email.trim().toLowerCase()) ?? null;
    },
    async getUserFromToken(token) {
      try {
        const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as {
          sub?: string;
          epoch?: number;
        };
        for (const u of users.values()) {
          if (u.id === payload.sub && u.sessionEpoch === payload.epoch) return u;
        }
        return null;
      } catch {
        return null;
      }
    },
    async createUnconfirmedUser({ email, password, accountName }) {
      const normalized = email.trim().toLowerCase();
      const user: FakeUser = {
        id: `user-${users.size + 1}`,
        email: normalized,
        password,
        passwordChangedAt: null,
        sessionEpoch: 1,
        email_confirmed_at: undefined,
        app_metadata: {},
        user_metadata: { account_name: accountName },
        aud: 'authenticated',
        created_at: new Date(nowMs()).toISOString(),
      };
      users.set(normalized, user);
      return user;
    },
    async updateUnconfirmedUser({ userId, password, accountName }) {
      for (const u of users.values()) {
        if (u.id === userId) {
          u.password = password;
          u.user_metadata = { account_name: accountName };
          return u;
        }
      }
      throw new Error('User not found');
    },
    async confirmUserEmailAndUpsertProfile({ userId }) {
      for (const u of users.values()) {
        if (u.id === userId) {
          u.email_confirmed_at = new Date(nowMs()).toISOString();
        }
      }
    },
    async verifyPasswordCredentials(email, password) {
      const u = users.get(email.trim().toLowerCase());
      return Boolean(u && u.email_confirmed_at && u.password === password);
    },
    async updateUserPasswordAndRevokeSessions(userId, newPassword) {
      for (const u of users.values()) {
        if (u.id === userId) {
          u.password = newPassword;
          u.sessionEpoch += 1; // Global sign-out invalidates sessions
          u.passwordChangedAt = new Date(nowMs()).toISOString();
        }
      }
    },
    async getPasswordChangedAt(userId) {
      for (const u of users.values()) {
        if (u.id === userId) return u.passwordChangedAt;
      }
      return null;
    },
  };

  const mailer: MailerService = {
    async sendOtpEmail(params) {
      sentEmails.push(params);
    },
  };

  const app = createApp({
    corsOrigin: 'http://localhost:5173',
    authGateway,
    otpStore,
    mailer,
    disableRateLimit: true,
  });

  return {
    app,
    users,
    sentEmails,
    records,
    makeJwtFor,
    advanceTimeMs: (ms: number) => {
      nowOffsetMs += ms;
    },
  };
}

describe('My Khata Auth & OTP API', () => {
  it('completes signup, rejects invalid/expired OTPs, and verifies account once', async () => {
    const h = createFakeTestHarness();

    const signupRes = await request(h.app).post('/api/auth/signup').send({
      accountName: 'Ramesh Traders',
      email: 'ramesh@example.com',
      password: 'Password123!',
    });
    expect(signupRes.status).toBe(201);
    expect(h.sentEmails).toHaveLength(1);
    const otp = h.sentEmails[0].otp;
    expect(otp).toMatch(/^\d{6}$/);

    // Resend immediately hits 60s cooldown
    const resendCooldown = await request(h.app)
      .post('/api/auth/signup/resend-otp')
      .send({ email: 'ramesh@example.com' });
    expect(resendCooldown.status).toBe(429);

    // Invalid OTP rejected
    const badVerify = await request(h.app)
      .post('/api/auth/signup/verify-otp')
      .send({ email: 'ramesh@example.com', otp: '000000' });
    expect(badVerify.status).toBe(400);
    expect(badVerify.body.attemptsRemaining).toBe(4);

    // Valid OTP verifies account
    const goodVerify = await request(h.app)
      .post('/api/auth/signup/verify-otp')
      .send({ email: 'ramesh@example.com', otp });
    expect(goodVerify.status).toBe(200);
    expect(goodVerify.body.verified).toBe(true);
    expect(h.users.get('ramesh@example.com')?.email_confirmed_at).toBeTruthy();

    // OTP cannot be reused
    const reuse = await request(h.app)
      .post('/api/auth/signup/verify-otp')
      .send({ email: 'ramesh@example.com', otp });
    expect(reuse.status).toBe(400);
  });

  it('rejects expired OTPs and supports forgot/reset password without email enumeration', async () => {
    const h = createFakeTestHarness();
    await request(h.app).post('/api/auth/signup').send({
      accountName: 'Shyam',
      email: 'shyam@example.com',
      password: 'Password123!',
    });
    await request(h.app).post('/api/auth/signup/verify-otp').send({
      email: 'shyam@example.com',
      otp: h.sentEmails[0].otp,
    });

    // Unregistered email returns generic 200 without sending email
    const unknownForgot = await request(h.app)
      .post('/api/auth/password/forgot')
      .send({ email: 'nobody@example.com' });
    expect(unknownForgot.status).toBe(200);
    expect(h.sentEmails).toHaveLength(1);

    // Registered email sends forgot OTP
    const forgot = await request(h.app)
      .post('/api/auth/password/forgot')
      .send({ email: 'shyam@example.com' });
    expect(forgot.status).toBe(200);
    expect(h.sentEmails).toHaveLength(2);
    const firstResetOtp = h.sentEmails[1].otp;

    // Advance 11 minutes -> OTP expires
    h.advanceTimeMs(11 * 60 * 1000);
    const expiredVerify = await request(h.app)
      .post('/api/auth/password/verify-otp')
      .send({ email: 'shyam@example.com', otp: firstResetOtp });
    expect(expiredVerify.status).toBe(400);
    expect(expiredVerify.body.error).toMatch(/expired/i);

    // Request fresh OTP and reset password
    await request(h.app).post('/api/auth/password/forgot').send({ email: 'shyam@example.com' });
    const freshOtp = h.sentEmails[2].otp;

    const resetRes = await request(h.app).post('/api/auth/password/reset').send({
      email: 'shyam@example.com',
      otp: freshOtp,
      newPassword: 'NewPassword456!',
    });
    expect(resetRes.status).toBe(200);
    expect(h.users.get('shyam@example.com')?.password).toBe('NewPassword456!');
    expect(h.users.get('shyam@example.com')?.sessionEpoch).toBe(2);
  });

  it('requires current password + OTP for password change and revokes sessions globally', async () => {
    const h = createFakeTestHarness();
    await request(h.app).post('/api/auth/signup').send({
      accountName: 'Mohan',
      email: 'mohan@example.com',
      password: 'OldPassword1!',
    });
    await request(h.app).post('/api/auth/signup/verify-otp').send({
      email: 'mohan@example.com',
      otp: h.sentEmails[0].otp,
    });

    const user = h.users.get('mohan@example.com')!;
    const jwt = h.makeJwtFor(user, Math.floor(Date.now() / 1000));

    // Unauthenticated request rejected
    const unauth = await request(h.app).post('/api/auth/password/change/request-otp');
    expect(unauth.status).toBe(401);

    // Request change OTP
    const reqOtp = await request(h.app)
      .post('/api/auth/password/change/request-otp')
      .set('Authorization', `Bearer ${jwt}`);
    expect(reqOtp.status).toBe(200);
    const changeOtp = h.sentEmails[1].otp;

    // Wrong current password rejected
    const wrongPw = await request(h.app)
      .post('/api/auth/password/change')
      .set('Authorization', `Bearer ${jwt}`)
      .send({
        currentPassword: 'WrongPassword!',
        otp: changeOtp,
        newPassword: 'BrandNewPassword2!',
      });
    expect(wrongPw.status).toBe(401);

    // Correct current password + OTP succeeds & revokes sessions
    const okChange = await request(h.app)
      .post('/api/auth/password/change')
      .set('Authorization', `Bearer ${jwt}`)
      .send({
        currentPassword: 'OldPassword1!',
        otp: changeOtp,
        newPassword: 'BrandNewPassword2!',
      });
    expect(okChange.status).toBe(200);
    expect(okChange.body.sessionsRevoked).toBe(true);
    expect(user.password).toBe('BrandNewPassword2!');
    expect(user.sessionEpoch).toBe(2);

    // Old JWT is now rejected
    const afterRevoke = await request(h.app)
      .post('/api/auth/password/change/request-otp')
      .set('Authorization', `Bearer ${jwt}`);
    expect(afterRevoke.status).toBe(401);
  });
});
