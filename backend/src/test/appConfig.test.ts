import http from 'node:http';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../config/env.js';
import { createApp } from '../createApp.js';
import type { MailerService } from '../services/mailer.js';
import type { OtpStore } from '../services/otpStore.js';
import type { SupabaseAuthGateway } from '../services/supabaseAdmin.js';

function createMinimalApp(corsOrigin = 'http://localhost:5173, https://my-khata-pi.vercel.app') {
  const authGateway = {
    findUserByEmail: async () => null,
    getUserFromToken: async () => null,
    createUnconfirmedUser: async () => {
      throw new Error('not implemented');
    },
    updateUnconfirmedUser: async () => {
      throw new Error('not implemented');
    },
    confirmUserEmailAndUpsertProfile: async () => undefined,
    verifyPasswordCredentials: async () => false,
    updateUserPasswordAndRevokeSessions: async () => undefined,
    getPasswordChangedAt: async () => null,
  } satisfies SupabaseAuthGateway;

  const otpStore = {
    getCooldownRemainingSeconds: async () => 0,
    issueOtp: async () => {
      throw new Error('not implemented');
    },
    verifyOtp: async () => ({ ok: false, reason: 'not_found' }),
    verifyAndConsumeToken: async () => ({ ok: false }),
    invalidateAll: async () => undefined,
  } satisfies OtpStore;

  const mailer = {
    sendOtpEmail: async () => undefined,
  } satisfies MailerService;

  return createApp({
    corsOrigin,
    authGateway,
    otpStore,
    mailer,
    disableRateLimit: true,
  });
}

describe('App configuration, CORS, environment validation, and entry point', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('serves GET /api/health and returns 404 JSON for unknown routes', async () => {
    const app = createMinimalApp();

    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body).toEqual({ status: 'ok', service: 'my-khata-auth' });

    const notFoundRes = await request(app).get('/api/does-not-exist');
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body).toEqual({ error: 'Route not found.' });
  });

  it('handles CORS origins and OPTIONS preflight requests across nested routes', async () => {
    const app = createMinimalApp('http://localhost:5173, https://my-khata-pi.vercel.app/');

    const allowedGet = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowedGet.status).toBe(200);
    expect(allowedGet.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const preflightForgot = await request(app)
      .options('/api/auth/password/forgot')
      .set('Origin', 'https://my-khata-pi.vercel.app')
      .set('Access-Control-Request-Method', 'POST');
    expect(preflightForgot.status).toBe(204);
    expect(preflightForgot.headers['access-control-allow-origin']).toBe(
      'https://my-khata-pi.vercel.app'
    );
    expect(preflightForgot.headers['access-control-allow-methods']).toContain('OPTIONS');
    expect(preflightForgot.headers['access-control-allow-methods']).toContain('POST');

    const disallowed = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');
    expect(disallowed.status).toBe(403);
    expect(disallowed.body.error).toMatch(/cors/i);
  });

  it('returns 400 JSON on malformed JSON request bodies', async () => {
    const app = createMinimalApp();

    const res = await request(app)
      .post('/api/auth/signup')
      .set('Content-Type', 'application/json')
      .send('{"invalid":');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid JSON request body.' });
  });

  it('validates required environment variables and ports cleanly', () => {
    expect(() =>
      loadEnv({
        SUPABASE_URL: '',
        SUPABASE_SECRET_KEY: '',
        OTP_SECRET: '',
      })
    ).toThrow(/SUPABASE_URL is required.*SUPABASE_SECRET_KEY is required.*OTP_SECRET is required/s);

    expect(() =>
      loadEnv({
        SUPABASE_URL: 'not-a-url',
        SUPABASE_SECRET_KEY: 'secret-key',
        OTP_SECRET: 'strong-secret',
        PORT: '99999',
      })
    ).toThrow(/PORT must be a valid TCP port.*SUPABASE_URL must be a valid http\(s\) URL/s);

    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        SUPABASE_URL: 'https://example.supabase.co',
        SUPABASE_SECRET_KEY: 'secret-key',
        OTP_SECRET: 'replace-with-a-strong-random-secret',
      })
    ).toThrow(/OTP_SECRET must be replaced/i);

    const valid = loadEnv({
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SECRET_KEY: 'secret-key',
      OTP_SECRET: 'super-secret-value',
    });
    expect(valid.port).toBe(4000);
    expect(valid.corsOrigin).toBe('http://localhost:5173');
    expect(valid.smtpPort).toBe(587);
  });

  it('exports a valid Express app from src/index.ts without calling app.listen()', async () => {
    const listenSpy = vi.spyOn(http.Server.prototype, 'listen');
    const prevEnv = { ...process.env };

    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SECRET_KEY = 'test-service-role-key';
    process.env.OTP_SECRET = 'test-otp-secret';
    process.env.CORS_ORIGIN = 'http://localhost:5173';

    try {
      const mod = await import('../index.js');
      const app = mod.default;

      expect(typeof app).toBe('function');
      expect(typeof app.use).toBe('function');
      expect(typeof app.listen).toBe('function');
      expect(listenSpy).not.toHaveBeenCalled();

      const healthRes = await request(app).get('/api/health');
      expect(healthRes.status).toBe(200);
      expect(healthRes.body).toEqual({ status: 'ok', service: 'my-khata-auth' });
    } finally {
      process.env = prevEnv;
    }
  });
});
