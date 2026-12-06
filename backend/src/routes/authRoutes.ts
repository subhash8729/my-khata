import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';

import type { User } from '@supabase/supabase-js';
import type { MailerService } from '../services/mailer.js';
import type { OtpStore, VerifyOtpResult } from '../services/otpStore.js';
import type { SupabaseAuthGateway } from '../services/supabaseAdmin.js';


const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_RE = /^\d{6}$/;

function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254 || !EMAIL_RE.test(trimmed)) return null;
  return trimmed;
}

function validatePassword(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.length < 8 || raw.length > 128) return null;
  return raw;
}

function validateOtp(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!OTP_RE.test(trimmed)) return null;
  return trimmed;
}

function validateAccountName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 80) return null;
  return trimmed;
}

function decodeJwtIatMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      iat?: number;
    };
    return typeof payload.iat === 'number' ? payload.iat * 1000 : null;
  } catch {
    return null;
  }
}

function mapOtpVerifyFailure(res: Response, result: Extract<VerifyOtpResult, { ok: false }>): void {
  if (result.reason === 'expired') {
    res.status(400).json({ error: 'Verification code has expired. Please request a new OTP.' });
    return;
  }
  if (result.reason === 'locked') {
    res.status(429).json({ error: 'Too many invalid attempts. Please request a new OTP.' });
    return;
  }
  if (result.reason === 'invalid') {
    res.status(400).json({
      error: `Invalid OTP. ${result.attemptsRemaining ?? 0} attempt(s) remaining.`,
      attemptsRemaining: result.attemptsRemaining ?? 0,
    });
    return;
  }
  res.status(400).json({ error: 'No active verification code found. Please request a new OTP.' });
}

interface AuthRouterDeps {
  authGateway: SupabaseAuthGateway;
  otpStore: OtpStore;
  mailer: MailerService;
  disableRateLimit?: boolean;
}

interface AuthedRequest extends Request {
  authUser?: User;
}

export function createAuthRouter({
  authGateway,
  otpStore,
  mailer,
  disableRateLimit = false,
}: AuthRouterDeps): express.Router {
  const router = express.Router();

  const authLimiter = disableRateLimit
    ? (_req: Request, _res: Response, next: NextFunction) => next()
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 30,
        standardHeaders: true,
        legacyHeaders: false,
        message: { error: 'Too many requests. Please wait a few minutes and try again.' },
      });

  const requireAuth = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const user = await authGateway.getUserFromToken(token);
      if (!user || !user.email) {
        res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
        return;
      }

      const changedAt = await authGateway.getPasswordChangedAt(user.id);
      if (changedAt) {
        const iatMs = decodeJwtIatMs(token);
        const changedMs = new Date(changedAt).getTime();
        if (iatMs !== null && iatMs + 1000 < changedMs) {
          res.status(401).json({ error: 'Session revoked after password change. Please log in again.' });
          return;
        }
      }

      req.authUser = user;
      next();
    } catch (err) {
      next(err);
    }
  };

  // 1. Signup -> create unconfirmed user & send 6-digit OTP
  router.post('/signup', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const accountName = validateAccountName(req.body?.accountName);
      const email = normalizeEmail(req.body?.email);
      const password = validatePassword(req.body?.password);

      if (!accountName) {
        res.status(400).json({ error: 'Account name is required (1–80 characters).' });
        return;
      }
      if (!email) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (!password) {
        res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
        return;
      }

      const existing = await authGateway.findUserByEmail(email);
      if (existing && existing.email_confirmed_at) {
        res.status(409).json({ error: 'An account with this email already exists. Please log in.' });
        return;
      }

      const cooldown = await otpStore.getCooldownRemainingSeconds(email, 'signup');
      if (cooldown > 0) {
        res.status(429).json({
          error: `Please wait ${cooldown}s before requesting another OTP.`,
          retryAfterSeconds: cooldown,
        });
        return;
      }

      const user = existing
        ? await authGateway.updateUnconfirmedUser({
            userId: existing.id,
            password,
            accountName,
          })
        : await authGateway.createUnconfirmedUser({
            email,
            password,
            accountName,
          });

      const issued = await otpStore.issueOtp({
        email,
        purpose: 'signup',
        userId: user.id,
      });

      await mailer.sendOtpEmail({ to: email, otp: issued.otp, purpose: 'signup' });

      res.status(201).json({
        message: 'Verification code sent to your email.',
        email,
        expiresAt: issued.expiresAt,
        cooldownSeconds: issued.cooldownSeconds,
      });
    } catch (err) {
      next(err);
    }
  });

  // 2. Verify Signup OTP -> confirm email in Supabase Auth & initialize profile
  router.post('/signup/verify-otp', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const email = normalizeEmail(req.body?.email);
      const otp = validateOtp(req.body?.otp);

      if (!email || !otp) {
        res.status(400).json({ error: 'Valid email and 6-digit OTP are required.' });
        return;
      }

      const result = await otpStore.verifyOtp({ email, purpose: 'signup', otp });
      if (!result.ok) {
        mapOtpVerifyFailure(res, result);
        return;
      }

      const user =
        (await authGateway.findUserByEmail(email)) ??
        (result.userId ? ({ id: result.userId, email, user_metadata: {} } as User) : null);

      if (!user) {
        res.status(404).json({ error: 'Account not found. Please sign up again.' });
        return;
      }

      const accountName =
        typeof user.user_metadata?.account_name === 'string' && user.user_metadata.account_name.trim()
          ? user.user_metadata.account_name.trim()
          : email.split('@')[0];

      await authGateway.confirmUserEmailAndUpsertProfile({
        userId: user.id,
        email,
        accountName,
      });

      res.json({
        verified: true,
        message: 'Email verified successfully. You can now log in.',
      });
    } catch (err) {
      next(err);
    }
  });

  // 3. Resend Signup OTP
  router.post('/signup/resend-otp', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const email = normalizeEmail(req.body?.email);
      if (!email) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const existing = await authGateway.findUserByEmail(email);
      if (!existing) {
        res.status(404).json({ error: 'No pending signup found for this email.' });
        return;
      }
      if (existing.email_confirmed_at) {
        res.status(409).json({ error: 'Email is already verified. Please log in.' });
        return;
      }

      const cooldown = await otpStore.getCooldownRemainingSeconds(email, 'signup');
      if (cooldown > 0) {
        res.status(429).json({
          error: `Please wait ${cooldown}s before resending OTP.`,
          retryAfterSeconds: cooldown,
        });
        return;
      }

      const issued = await otpStore.issueOtp({
        email,
        purpose: 'signup',
        userId: existing.id,
      });

      await mailer.sendOtpEmail({ to: email, otp: issued.otp, purpose: 'signup' });

      res.json({
        message: 'A new verification code has been sent.',
        expiresAt: issued.expiresAt,
        cooldownSeconds: issued.cooldownSeconds,
      });
    } catch (err) {
      next(err);
    }
  });

  // 4. Forgot Password -> send OTP without revealing registration status
  router.post('/password/forgot', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const email = normalizeEmail(req.body?.email);
      if (!email) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const cooldown = await otpStore.getCooldownRemainingSeconds(email, 'forgot_password');
      if (cooldown > 0) {
        res.status(429).json({
          error: `Please wait ${cooldown}s before requesting another OTP.`,
          retryAfterSeconds: cooldown,
        });
        return;
      }

      const user = await authGateway.findUserByEmail(email);
      if (user && user.email_confirmed_at) {
        const issued = await otpStore.issueOtp({
          email,
          purpose: 'forgot_password',
          userId: user.id,
        });
        await mailer.sendOtpEmail({ to: email, otp: issued.otp, purpose: 'forgot_password' });
      }

      // Generic response regardless of whether account exists
      res.json({
        message: 'If this email is registered, a 6-digit OTP has been sent.',
        cooldownSeconds: 60,
      });
    } catch (err) {
      next(err);
    }
  });

  // 5. Verify Forgot Password OTP -> issues short-lived reset token
  router.post('/password/verify-otp', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const email = normalizeEmail(req.body?.email);
      const otp = validateOtp(req.body?.otp);
      if (!email || !otp) {
        res.status(400).json({ error: 'Valid email and 6-digit OTP are required.' });
        return;
      }

      const result = await otpStore.verifyOtp({ email, purpose: 'forgot_password', otp });
      if (!result.ok) {
        mapOtpVerifyFailure(res, result);
        return;
      }

      res.json({
        verified: true,
        resetToken: result.token,
        expiresAt: result.tokenExpiresAt,
      });
    } catch (err) {
      next(err);
    }
  });

  // 6. Reset Password -> accepts either resetToken (from verify-otp) or OTP directly, updates password & revokes sessions
  router.post('/password/reset', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const email = normalizeEmail(req.body?.email);
      const newPassword = validatePassword(req.body?.newPassword);
      const rawToken = typeof req.body?.resetToken === 'string' ? req.body.resetToken.trim() : '';
      const rawOtp = validateOtp(req.body?.otp);

      if (!email) {
        res.status(400).json({ error: 'Valid email is required.' });
        return;
      }
      if (!newPassword) {
        res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
        return;
      }
      if (!rawToken && !rawOtp) {
        res.status(400).json({ error: '6-digit OTP or reset token is required.' });
        return;
      }

      let verifiedUserId: string | null = null;
      if (rawToken) {
        const tokenCheck = await otpStore.verifyAndConsumeToken({
          email,
          purpose: 'forgot_password',
          token: rawToken,
        });
        if (!tokenCheck.ok) {
          res.status(400).json({ error: 'Invalid or expired reset session. Please request a new OTP.' });
          return;
        }
        verifiedUserId = tokenCheck.userId;
      } else if (rawOtp) {
        const otpCheck = await otpStore.verifyOtp({
          email,
          purpose: 'forgot_password',
          otp: rawOtp,
        });
        if (!otpCheck.ok) {
          mapOtpVerifyFailure(res, otpCheck);
          return;
        }
        verifiedUserId = otpCheck.userId;
      }

      const user = (await authGateway.findUserByEmail(email)) ?? null;
      const targetUserId = user?.id ?? verifiedUserId;
      if (!targetUserId) {
        res.status(400).json({ error: 'Unable to reset password for this email.' });
        return;
      }

      await authGateway.updateUserPasswordAndRevokeSessions(targetUserId, newPassword);
      await otpStore.invalidateAll({ email, purpose: 'forgot_password' });

      res.json({
        reset: true,
        message: 'Password updated successfully. Please log in with your new password.',
      });
    } catch (err) {
      next(err);
    }
  });

  // 7. Request OTP for Change Password (Authenticated)
  router.post(
    '/password/change/request-otp',
    authLimiter,
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const user = req.authUser!;
        const email = user.email!.toLowerCase();

        const cooldown = await otpStore.getCooldownRemainingSeconds(email, 'change_password');
        if (cooldown > 0) {
          res.status(429).json({
            error: `Please wait ${cooldown}s before requesting another OTP.`,
            retryAfterSeconds: cooldown,
          });
          return;
        }

        const issued = await otpStore.issueOtp({
          email,
          purpose: 'change_password',
          userId: user.id,
        });
        await mailer.sendOtpEmail({ to: email, otp: issued.otp, purpose: 'change_password' });

        res.json({
          message: 'Verification code sent to your email.',
          expiresAt: issued.expiresAt,
          cooldownSeconds: issued.cooldownSeconds,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // 8. Verify OTP for Change Password (Authenticated)
  router.post(
    '/password/change/verify-otp',
    authLimiter,
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const user = req.authUser!;
        const email = user.email!.toLowerCase();
        const otp = validateOtp(req.body?.otp);
        if (!otp) {
          res.status(400).json({ error: 'Valid 6-digit OTP is required.' });
          return;
        }

        const result = await otpStore.verifyOtp({ email, purpose: 'change_password', otp });
        if (!result.ok) {
          mapOtpVerifyFailure(res, result);
          return;
        }

        res.json({
          verified: true,
          changeToken: result.token,
          expiresAt: result.tokenExpiresAt,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // 9. Change Password (Authenticated): validates OTP/changeToken + currentPassword, updates password, revokes all sessions globally
  router.post(
    '/password/change',
    authLimiter,
    requireAuth,
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      try {
        const user = req.authUser!;
        const email = user.email!.toLowerCase();
        const currentPassword =
          typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
        const newPassword = validatePassword(req.body?.newPassword);
        const rawToken =
          typeof req.body?.changeToken === 'string' ? req.body.changeToken.trim() : '';
        const rawOtp = validateOtp(req.body?.otp);

        if (!currentPassword) {
          res.status(400).json({ error: 'Current password is required.' });
          return;
        }
        if (!newPassword) {
          res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
          return;
        }
        if (currentPassword === newPassword) {
          res.status(400).json({ error: 'New password must be different from current password.' });
          return;
        }
        if (!rawToken && !rawOtp) {
          res.status(400).json({ error: '6-digit OTP is required.' });
          return;
        }

        // Validate current password first (so wrong password does not consume OTP if user typo'd? Or verify OTP first: let's verify current password before consuming OTP!)
        const passwordValid = await authGateway.verifyPasswordCredentials(email, currentPassword);
        if (!passwordValid) {
          res.status(401).json({ error: 'Current password is incorrect.' });
          return;
        }

        if (rawToken) {
          const tokenCheck = await otpStore.verifyAndConsumeToken({
            email,
            purpose: 'change_password',
            token: rawToken,
          });
          if (!tokenCheck.ok) {
            res.status(400).json({ error: 'Verification session expired. Please request a new OTP.' });
            return;
          }
        } else if (rawOtp) {
          const otpCheck = await otpStore.verifyOtp({
            email,
            purpose: 'change_password',
            otp: rawOtp,
          });
          if (!otpCheck.ok) {
            mapOtpVerifyFailure(res, otpCheck);
            return;
          }
        }

        await authGateway.updateUserPasswordAndRevokeSessions(user.id, newPassword);
        await otpStore.invalidateAll({ email, purpose: 'change_password' });

        res.json({
          changed: true,
          sessionsRevoked: true,
          message: 'Password changed and all sessions signed out. Please log in again.',
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
