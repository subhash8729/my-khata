import React, { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Check,
  ClipboardPlus,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { OtpCodeField } from '../components/OtpCodeField';
import { useAuthSync } from '../context/AuthSyncContext';
import { useLedger } from '../context/LedgerContext';
import { authApi } from '../lib/authApi';

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const AuthHeaderBar: React.FC<{ onBack: () => void }> = ({ onBack }) => (
  <div className="px-4 pt-4 pb-1 flex items-center">
    <button
      type="button"
      onClick={onBack}
      aria-label="Go back"
      className="flex h-10 w-10 items-center justify-center rounded-xl text-[#16221c] hover:bg-[#eef3ef] active:scale-95 transition"
    >
      <ArrowLeft className="h-5 w-5" aria-hidden="true" />
    </button>
  </div>
);

interface PasswordInputProps {
  id: string;
  name: string;
  label: string;
  placeholder: string;
  autoComplete: 'current-password' | 'new-password';
  value: string;
  onChange: (val: string) => void;
  minLength?: number;
  enterKeyHint?: 'next' | 'done';
  describedBy?: string;
}

const PasswordField: React.FC<PasswordInputProps> = ({
  id,
  name,
  label,
  placeholder,
  autoComplete,
  value,
  onChange,
  minLength = 8,
  enterKeyHint = 'done',
  describedBy,
}) => {
  const [visible, setVisible] = useState(false);

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="visually-hidden">
        {label}
      </label>
      <div className="relative flex items-center">
        <Lock
          className="pointer-events-none absolute left-3.5 h-4.5 w-4.5 text-[#607067]"
          aria-hidden="true"
        />
        <input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          enterKeyHint={enterKeyHint}
          required
          minLength={minLength}
          maxLength={128}
          placeholder={placeholder}
          aria-describedby={describedBy}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full h-12 rounded-xl border border-[#cfd9d3] bg-white pl-10 pr-11 text-sm text-[#16221c] placeholder:text-[#607067]"
        />
        <button
          type="button"
          aria-pressed={visible}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          onClick={() => setVisible((v) => !v)}
          className="absolute right-2 flex h-9 w-9 items-center justify-center rounded-lg text-[#607067] hover:text-[#16221c]"
        >
          {visible ? (
            <EyeOff className="h-4.5 w-4.5" aria-hidden="true" />
          ) : (
            <Eye className="h-4.5 w-4.5" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
};

/* ============================================================================
 * 1. LOGIN PAGE (Matches Reference Image 2 - Login)
 * ============================================================================ */

interface LoginPageProps {
  initialEmail?: string;
  onBack: () => void;
  onGoToSignUp: () => void;
  onGoToForgot: (email: string) => void;
  onLoginSuccess: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  initialEmail = '',
  onBack,
  onGoToSignUp,
  onGoToForgot,
  onLoginSuccess,
}) => {
  const { loginWithEmail } = useAuthSync();
  const { showToast } = useLedger();

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const headingId = useId();

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    if (!e.currentTarget.checkValidity()) {
      e.currentTarget.reportValidity();
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const acc = await loginWithEmail(email, password);
      showToast(`Welcome back, ${acc.accountName}`);
      onLoginSuccess();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to log in.';
      setErrorMsg(msg);
      emailRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col min-h-full bg-white">
      <AuthHeaderBar onBack={onBack} />

      <div className="flex-1 flex flex-col items-center justify-center px-6 pb-8 max-w-md w-full mx-auto">
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.25 }}
          className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-[#e6f4ec] text-[#087b45]"
        >
          <Lock className="h-10 w-10" aria-hidden="true" />
        </motion.div>

        <h1 id={headingId} className="text-2xl font-bold text-[#16221c] text-center">
          Login
        </h1>
        <p className="mt-1 text-sm text-[#607067] text-center">
          Access your Khata &amp; sync data
        </p>

        <form
          onSubmit={handleSubmit}
          aria-labelledby={headingId}
          className="mt-6 w-full space-y-3.5"
        >
          {errorMsg ? (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#d32f2f]"
            >
              {errorMsg}
            </div>
          ) : null}

          <div className="space-y-1">
            <label htmlFor="login-email" className="visually-hidden">
              Email address
            </label>
            <div className="relative flex items-center">
              <Mail
                className="pointer-events-none absolute left-3.5 h-4.5 w-4.5 text-[#607067]"
                aria-hidden="true"
              />
              <input
                ref={emailRef}
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                required
                placeholder="Email (Gmail)"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-12 rounded-xl border border-[#cfd9d3] bg-white pl-10 pr-4 text-sm text-[#16221c] placeholder:text-[#607067]"
              />
            </div>
          </div>

          <PasswordField
            id="login-password"
            name="password"
            label="Password"
            placeholder="Password"
            autoComplete="current-password"
            minLength={1}
            enterKeyHint="done"
            value={password}
            onChange={setPassword}
          />

          <motion.button
            type="submit"
            whileTap={{ scale: 0.985 }}
            disabled={submitting}
            className="w-full h-12 rounded-xl bg-[#087b45] text-white font-semibold text-sm shadow-sm hover:bg-[#066337] transition disabled:opacity-60"
          >
            {submitting ? 'Logging in...' : 'Login'}
          </motion.button>
        </form>

        <div className="mt-4 w-full text-center space-y-3">
          <button
            type="button"
            onClick={() => onGoToForgot(email)}
            className="text-sm font-semibold text-[#087b45] hover:underline"
          >
            Forgot Password?
          </button>

          <div className="flex items-center gap-3 text-xs text-[#8c9b92]">
            <span className="h-px flex-1 bg-[#e4eae6]" />
            <span>or</span>
            <span className="h-px flex-1 bg-[#e4eae6]" />
          </div>

          <button
            type="button"
            onClick={onGoToSignUp}
            className="text-sm font-semibold text-[#087b45] hover:underline"
          >
            Create New Account
          </button>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. SIGN UP PAGE (Matches Reference Image 2 - Sign Up)
 * ============================================================================ */

interface SignUpPageProps {
  onBack: () => void;
  onGoToLogin: () => void;
  onOtpSent: (email: string, cooldownSeconds: number) => void;
}

export const SignUpPage: React.FC<SignUpPageProps> = ({
  onBack,
  onGoToLogin,
  onOtpSent,
}) => {
  const { showToast } = useLedger();

  const [accountName, setAccountName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const headingId = useId();
  const pwHintId = useId();

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    if (!e.currentTarget.checkValidity()) {
      e.currentTarget.reportValidity();
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await authApi.signup({
        accountName: accountName.trim(),
        email: email.trim().toLowerCase(),
        password,
      });
      showToast('6-digit OTP sent to your email');
      onOtpSent(res.email, res.cooldownSeconds);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col min-h-full bg-white">
      <AuthHeaderBar onBack={onBack} />

      <div className="flex-1 flex flex-col items-center justify-center px-6 pb-8 max-w-md w-full mx-auto">
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.25 }}
          className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-[#e6f4ec] text-[#087b45]"
        >
          <ClipboardPlus className="h-10 w-10" aria-hidden="true" />
        </motion.div>

        <h1 id={headingId} className="text-2xl font-bold text-[#16221c] text-center">
          Create Account
        </h1>
        <p className="mt-1 text-sm text-[#607067] text-center">
          Sync your data &amp; access anywhere
        </p>

        <form
          onSubmit={handleSubmit}
          aria-labelledby={headingId}
          className="mt-6 w-full space-y-3.5"
        >
          {errorMsg ? (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#d32f2f]"
            >
              {errorMsg}
            </div>
          ) : null}

          <div className="space-y-1">
            <label htmlFor="signup-name" className="visually-hidden">
              Account Name
            </label>
            <div className="relative flex items-center">
              <User
                className="pointer-events-none absolute left-3.5 h-4.5 w-4.5 text-[#607067]"
                aria-hidden="true"
              />
              <input
                id="signup-name"
                name="accountName"
                type="text"
                autoComplete="name"
                enterKeyHint="next"
                required
                maxLength={80}
                placeholder="Account Name"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                className="w-full h-12 rounded-xl border border-[#cfd9d3] bg-white pl-10 pr-4 text-sm text-[#16221c] placeholder:text-[#607067]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="signup-email" className="visually-hidden">
              Email (Gmail)
            </label>
            <div className="relative flex items-center">
              <Mail
                className="pointer-events-none absolute left-3.5 h-4.5 w-4.5 text-[#607067]"
                aria-hidden="true"
              />
              <input
                id="signup-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                required
                placeholder="Email (Gmail)"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-12 rounded-xl border border-[#cfd9d3] bg-white pl-10 pr-4 text-sm text-[#16221c] placeholder:text-[#607067]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <span id={pwHintId} className="block text-[11px] text-[#607067] px-1">
              Minimum 8 characters
            </span>
            <PasswordField
              id="signup-password"
              name="newPassword"
              label="Password"
              placeholder="Password"
              autoComplete="new-password"
              minLength={8}
              enterKeyHint="done"
              describedBy={pwHintId}
              value={password}
              onChange={setPassword}
            />
          </div>

          <motion.button
            type="submit"
            whileTap={{ scale: 0.985 }}
            disabled={submitting}
            className="w-full h-12 rounded-xl bg-[#087b45] text-white font-semibold text-sm shadow-sm hover:bg-[#066337] transition disabled:opacity-60"
          >
            {submitting ? 'Creating Account...' : 'Create Account'}
          </motion.button>
        </form>

        <button
          type="button"
          onClick={onGoToLogin}
          className="mt-5 text-sm font-medium text-[#607067]"
        >
          Already have an account?{' '}
          <span className="font-semibold text-[#087b45] hover:underline">Login</span>
        </button>
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. VERIFY EMAIL OTP PAGE (Matches Reference Image 2 - Verify Email)
 * ============================================================================ */

interface VerifyOtpPageProps {
  email: string;
  initialCooldown?: number;
  onBack: () => void;
  onVerified: (email: string) => void;
}

export const VerifyOtpPage: React.FC<VerifyOtpPageProps> = ({
  email,
  initialCooldown = 60,
  onBack,
  onVerified,
}) => {
  const { showToast } = useLedger();

  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(initialCooldown);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [verifiedOk, setVerifiedOk] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const headingId = useId();
  const errorId = useId();

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || verifiedOk) return;
    if (!/^\d{6}$/.test(otp)) {
      setErrorMsg('Please enter the 6-digit OTP.');
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      await authApi.verifySignupOtp({ email, otp });
      setVerifiedOk(true);
      showToast('Email verified! Please log in.');
      window.setTimeout(() => {
        onVerified(email);
      }, 900);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid or expired OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setErrorMsg(null);
    setResending(true);
    try {
      const res = await authApi.resendSignupOtp({ email });
      setCooldown(res.cooldownSeconds);
      setOtp('');
      showToast('New OTP sent to your email');
    } catch (err) {
      const e = err as Error & { retryAfterSeconds?: number };
      if (typeof e.retryAfterSeconds === 'number') {
        setCooldown(e.retryAfterSeconds);
      }
      setErrorMsg(e.message || 'Unable to resend OTP.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="flex flex-col min-h-full bg-white">
      <AuthHeaderBar onBack={onBack} />

      <div className="flex-1 flex flex-col items-center justify-center px-6 pb-8 max-w-md w-full mx-auto">
        {verifiedOk ? (
          <motion.div
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="text-center space-y-3 py-8"
          >
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-[#087b45] text-white shadow-md">
              <Check className="h-10 w-10 stroke-[3]" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-bold text-[#16221c]">Email Verified!</h1>
            <p className="text-sm text-[#607067]">Redirecting to Login...</p>
          </motion.div>
        ) : (
          <>
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-[#e6f4ec] text-[#087b45]"
            >
              <MailCheck className="h-10 w-10" aria-hidden="true" />
            </motion.div>

            <h1 id={headingId} className="text-2xl font-bold text-[#16221c] text-center">
              Verify Your Email
            </h1>
            <p className="mt-1 text-sm text-[#607067] text-center">
              We sent a 6-digit OTP to <strong className="text-[#16221c]">{email}</strong>
            </p>

            <form
              onSubmit={handleVerify}
              aria-labelledby={headingId}
              className="mt-6 w-full space-y-4"
            >
              <div>
                <label htmlFor="verify-otp-input" className="visually-hidden">
                  6-digit verification code
                </label>
                <OtpCodeField
                  id="verify-otp-input"
                  value={otp}
                  onChange={(val) => {
                    setOtp(val);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  invalid={Boolean(errorMsg)}
                  errorId={errorId}
                  disabled={submitting}
                />
                {errorMsg ? (
                  <div
                    id={errorId}
                    role="alert"
                    aria-live="polite"
                    className="mt-2 text-center text-xs font-medium text-[#d32f2f]"
                  >
                    {errorMsg}
                  </div>
                ) : null}
              </div>

              <div className="text-center text-xs text-[#607067] tabular-nums">
                {cooldown > 0
                  ? `Resend OTP in ${formatCountdown(cooldown)}`
                  : 'You can resend a new code now'}
              </div>

              <motion.button
                type="submit"
                whileTap={{ scale: 0.985 }}
                disabled={submitting}
                className="w-full h-12 rounded-xl bg-[#087b45] text-white font-semibold text-sm shadow-sm hover:bg-[#066337] transition disabled:opacity-60"
              >
                {submitting ? 'Verifying...' : 'Verify'}
              </motion.button>
            </form>

            <button
              type="button"
              disabled={cooldown > 0 || resending}
              onClick={handleResend}
              className="mt-4 text-sm font-semibold text-[#087b45] hover:underline disabled:text-[#8c9b92] disabled:no-underline"
            >
              {resending ? 'Sending...' : 'Resend OTP'}
            </button>
          </>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. FORGOT PASSWORD PAGE (Matches Reference Image 2 - Reset Password)
 * ============================================================================ */

interface ForgotPasswordPageProps {
  initialEmail?: string;
  onBack: () => void;
  onOtpSent: (email: string) => void;
}

export const ForgotPasswordPage: React.FC<ForgotPasswordPageProps> = ({
  initialEmail = '',
  onBack,
  onOtpSent,
}) => {
  const { showToast } = useLedger();
  const [email, setEmail] = useState(initialEmail);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const headingId = useId();

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    if (!e.currentTarget.checkValidity()) {
      e.currentTarget.reportValidity();
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const normalized = email.trim().toLowerCase();
      await authApi.forgotPassword({ email: normalized });
      showToast('If registered, a 6-digit OTP was sent');
      onOtpSent(normalized);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col min-h-full bg-white">
      <AuthHeaderBar onBack={onBack} />

      <div className="flex-1 flex flex-col items-center justify-center px-6 pb-8 max-w-md w-full mx-auto">
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-[#e6f4ec] text-[#087b45]"
        >
          <KeyRound className="h-10 w-10" aria-hidden="true" />
        </motion.div>

        <h1 id={headingId} className="text-2xl font-bold text-[#16221c] text-center">
          Reset Password
        </h1>
        <p className="mt-1 text-sm text-[#607067] text-center">
          Enter your registered email to receive an OTP
        </p>

        <form
          onSubmit={handleSubmit}
          aria-labelledby={headingId}
          className="mt-6 w-full space-y-4"
        >
          {errorMsg ? (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#d32f2f]"
            >
              {errorMsg}
            </div>
          ) : null}

          <div>
            <label htmlFor="forgot-email" className="visually-hidden">
              Registered email address
            </label>
            <div className="relative flex items-center">
              <Mail
                className="pointer-events-none absolute left-3.5 h-4.5 w-4.5 text-[#607067]"
                aria-hidden="true"
              />
              <input
                id="forgot-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="done"
                required
                placeholder="Email (Gmail)"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-12 rounded-xl border border-[#cfd9d3] bg-white pl-10 pr-4 text-sm text-[#16221c] placeholder:text-[#607067]"
              />
            </div>
          </div>

          <motion.button
            type="submit"
            whileTap={{ scale: 0.985 }}
            disabled={submitting}
            className="w-full h-12 rounded-xl bg-[#087b45] text-white font-semibold text-sm shadow-sm hover:bg-[#066337] transition disabled:opacity-60"
          >
            {submitting ? 'Sending OTP...' : 'Send OTP'}
          </motion.button>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. SET NEW PASSWORD PAGE (Matches Reference Image 2 - Set New Password)
 * ============================================================================ */

interface SetNewPasswordPageProps {
  email: string;
  onBack: () => void;
  onResetSuccess: (email: string) => void;
}

export const SetNewPasswordPage: React.FC<SetNewPasswordPageProps> = ({
  email,
  onBack,
  onResetSuccess,
}) => {
  const { showToast } = useLedger();

  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const headingId = useId();

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    if (!/^\d{6}$/.test(otp)) {
      setErrorMsg('Please enter the 6-digit OTP sent to your email.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      // First verify OTP cleanly to get short-lived resetToken, then reset password
      const verified = await authApi.verifyForgotOtp({ email, otp });
      await authApi.resetPassword({
        email,
        resetToken: verified.resetToken,
        newPassword,
      });
      showToast('Password updated! Please log in.');
      onResetSuccess(email);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col min-h-full bg-white">
      <AuthHeaderBar onBack={onBack} />

      <div className="flex-1 flex flex-col items-center justify-center px-6 pb-8 max-w-md w-full mx-auto">
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-[#e6f4ec] text-[#087b45]"
        >
          <div className="relative">
            <Lock className="h-9 w-9" aria-hidden="true" />
            <RefreshCw
              className="h-4.5 w-4.5 absolute -right-1.5 -bottom-1 bg-white rounded-full p-0.5 text-[#087b45]"
              aria-hidden="true"
            />
          </div>
        </motion.div>

        <h1 id={headingId} className="text-2xl font-bold text-[#16221c] text-center">
          Set New Password
        </h1>
        <p className="mt-1 text-sm text-[#607067] text-center">
          Enter OTP and your new password for <strong className="text-[#16221c]">{email}</strong>
        </p>

        <form
          onSubmit={handleSubmit}
          aria-labelledby={headingId}
          className="mt-6 w-full space-y-3.5"
        >
          {errorMsg ? (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#d32f2f]"
            >
              {errorMsg}
            </div>
          ) : null}

          <div>
            <label htmlFor="reset-otp" className="visually-hidden">
              6-digit OTP
            </label>
            <div className="relative flex items-center">
              <KeyRound
                className="pointer-events-none absolute left-3.5 h-4.5 w-4.5 text-[#607067]"
                aria-hidden="true"
              />
              <input
                id="reset-otp"
                name="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                enterKeyHint="next"
                pattern="\d{6}"
                maxLength={6}
                required
                placeholder="6-digit OTP"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-full h-12 rounded-xl border border-[#cfd9d3] bg-white pl-10 pr-4 text-sm tracking-widest font-semibold text-[#16221c] placeholder:tracking-normal placeholder:font-normal placeholder:text-[#607067]"
              />
            </div>
          </div>

          <PasswordField
            id="reset-new-password"
            name="newPassword"
            label="New Password"
            placeholder="New Password"
            autoComplete="new-password"
            minLength={8}
            enterKeyHint="next"
            value={newPassword}
            onChange={setNewPassword}
          />

          <PasswordField
            id="reset-confirm-password"
            name="confirmPassword"
            label="Confirm New Password"
            placeholder="Confirm New Password"
            autoComplete="new-password"
            minLength={8}
            enterKeyHint="done"
            value={confirmPassword}
            onChange={setConfirmPassword}
          />

          <motion.button
            type="submit"
            whileTap={{ scale: 0.985 }}
            disabled={submitting}
            className="w-full h-12 rounded-xl bg-[#087b45] text-white font-semibold text-sm shadow-sm hover:bg-[#066337] transition disabled:opacity-60"
          >
            {submitting ? 'Updating Password...' : 'Reset Password'}
          </motion.button>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
 * 6. CHANGE PASSWORD PAGE (Authenticated Settings -> Change Password)
 * ============================================================================ */

interface ChangePasswordPageProps {
  onBack: () => void;
  onPasswordChanged: (email: string) => void;
}

export const ChangePasswordPage: React.FC<ChangePasswordPageProps> = ({
  onBack,
  onPasswordChanged,
}) => {
  const { account, getAccessToken, logoutLocal } = useAuthSync();
  const { showToast } = useLedger();

  const [currentPassword, setCurrentPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const headingId = useId();

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  const handleSendOtp = async () => {
    if (sendingOtp || cooldown > 0) return;
    setErrorMsg(null);
    setSendingOtp(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        throw new Error('Session expired. Please log in again.');
      }
      const res = await authApi.requestChangePasswordOtp(token);
      setOtpSent(true);
      setCooldown(res.cooldownSeconds);
      showToast('OTP sent to your email');
    } catch (err) {
      const e = err as Error & { retryAfterSeconds?: number };
      if (typeof e.retryAfterSeconds === 'number') setCooldown(e.retryAfterSeconds);
      setErrorMsg(e.message || 'Unable to send OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    if (!currentPassword) {
      setErrorMsg('Please enter your current password.');
      return;
    }
    if (!/^\d{6}$/.test(otp)) {
      setErrorMsg('Please enter the 6-digit OTP.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('New passwords do not match.');
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        throw new Error('Session expired. Please log in again.');
      }

      const email = account?.email ?? '';
      await authApi.changePassword(token, {
        currentPassword,
        otp,
        newPassword,
      });

      await logoutLocal();
      showToast('Password changed. All devices signed out.');
      onPasswordChanged(email);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col min-h-full bg-white">
      <header className="bg-[#087b45] text-white px-4 py-3.5 safe-top-header flex items-center gap-3 sticky top-0 z-20 shadow-sm">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to settings"
          className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/15 active:scale-95 transition"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <h1 id={headingId} className="text-lg font-bold tracking-tight">
          Change Password
        </h1>
      </header>

      <div className="flex-1 flex flex-col items-center px-6 py-6 max-w-md w-full mx-auto">
        <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-[#e6f4ec] text-[#087b45]">
          <ShieldCheck className="h-8 w-8" aria-hidden="true" />
        </div>

        <p className="text-xs text-[#607067] text-center">
          Verify with OTP sent to <strong className="text-[#16221c]">{account?.email}</strong>.
          Changing password signs out all devices.
        </p>

        <form
          onSubmit={handleSubmit}
          aria-labelledby={headingId}
          className="mt-5 w-full space-y-3.5"
        >
          {errorMsg ? (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#d32f2f]"
            >
              {errorMsg}
            </div>
          ) : null}

          <PasswordField
            id="change-current-pw"
            name="currentPassword"
            label="Current Password"
            placeholder="Current Password"
            autoComplete="current-password"
            minLength={1}
            enterKeyHint="next"
            value={currentPassword}
            onChange={setCurrentPassword}
          />

          <div className="flex gap-2 items-center">
            <div className="relative flex-1 flex items-center">
              <KeyRound
                className="pointer-events-none absolute left-3.5 h-4.5 w-4.5 text-[#607067]"
                aria-hidden="true"
              />
              <input
                id="change-otp"
                name="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                enterKeyHint="next"
                pattern="\d{6}"
                maxLength={6}
                required
                placeholder="6-digit OTP"
                aria-label="6-digit OTP"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-full h-12 rounded-xl border border-[#cfd9d3] bg-white pl-10 pr-3 text-sm tracking-widest font-semibold text-[#16221c] placeholder:tracking-normal placeholder:font-normal placeholder:text-[#607067]"
              />
            </div>

            <button
              type="button"
              disabled={sendingOtp || cooldown > 0}
              onClick={handleSendOtp}
              className="h-12 px-3.5 rounded-xl border border-[#087b45] bg-[#e6f4ec] text-xs font-semibold text-[#087b45] hover:bg-[#d5ecdf] disabled:opacity-55 shrink-0"
            >
              {sendingOtp
                ? 'Sending...'
                : cooldown > 0
                ? `${cooldown}s`
                : otpSent
                ? 'Resend OTP'
                : 'Send OTP'}
            </button>
          </div>

          <PasswordField
            id="change-new-pw"
            name="newPassword"
            label="New Password"
            placeholder="New Password"
            autoComplete="new-password"
            minLength={8}
            enterKeyHint="next"
            value={newPassword}
            onChange={setNewPassword}
          />

          <PasswordField
            id="change-confirm-pw"
            name="confirmPassword"
            label="Confirm New Password"
            placeholder="Confirm New Password"
            autoComplete="new-password"
            minLength={8}
            enterKeyHint="done"
            value={confirmPassword}
            onChange={setConfirmPassword}
          />

          <motion.button
            type="submit"
            whileTap={{ scale: 0.985 }}
            disabled={submitting}
            className="w-full h-12 rounded-xl bg-[#087b45] text-white font-semibold text-sm shadow-sm hover:bg-[#066337] transition disabled:opacity-60"
          >
            {submitting ? 'Updating Password...' : 'Change Password'}
          </motion.button>
        </form>
      </div>
    </div>
  );
};
