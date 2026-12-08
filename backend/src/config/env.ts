import 'dotenv/config';

export interface BackendEnv {
  port: number;
  corsOrigin: string;
  supabaseUrl: string;
  supabaseSecretKey: string;
  otpSecret: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
}

const DEFAULT_PORT = 4000;
const DEFAULT_SMTP_PORT = 587;
const PLACEHOLDER_OTP_SECRET = 'replace-with-a-strong-random-secret';

function parsePort(raw: string | undefined, defaultPort: number, name: string, errors: string[]): number {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return defaultPort;
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    errors.push(`${name} must be a valid TCP port (1-65535).`);
    return defaultPort;
  }
  return parsed;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): BackendEnv {
  const errors: string[] = [];

  const port = parsePort(source.PORT, DEFAULT_PORT, 'PORT', errors);
  const smtpPort = parsePort(source.SMTP_PORT, DEFAULT_SMTP_PORT, 'SMTP_PORT', errors);

  const corsOrigin = (source.CORS_ORIGIN || 'http://localhost:5173').trim();
  const supabaseUrl = (source.SUPABASE_URL || '').trim();
  const supabaseSecretKey = (source.SUPABASE_SECRET_KEY || '').trim();
  const otpSecret = (source.OTP_SECRET || '').trim();

  if (!supabaseUrl) {
    errors.push('SUPABASE_URL is required.');
  } else if (!isValidHttpUrl(supabaseUrl)) {
    errors.push('SUPABASE_URL must be a valid http(s) URL.');
  }

  if (!supabaseSecretKey) {
    errors.push('SUPABASE_SECRET_KEY is required.');
  }

  const isProdRuntime = source.NODE_ENV === 'production' || source.VERCEL === '1';
  if (!otpSecret) {
    errors.push('OTP_SECRET is required.');
  } else if (isProdRuntime && otpSecret === PLACEHOLDER_OTP_SECRET) {
    errors.push('OTP_SECRET must be replaced with a secure secret in production.');
  }

  if (errors.length > 0) {
    throw new Error(`Invalid backend environment configuration:\n- ${errors.join('\n- ')}`);
  }

  const smtpUser = (source.SMTP_USER || '').trim();
  const smtpFrom = (source.SMTP_FROM || smtpUser || 'no-reply@mykhata.local').trim();

  return {
    port,
    corsOrigin,
    supabaseUrl,
    supabaseSecretKey,
    otpSecret,
    smtpHost: (source.SMTP_HOST || '').trim(),
    smtpPort,
    smtpSecure: source.SMTP_SECURE === 'true',
    smtpUser,
    smtpPass: (source.SMTP_PASS || '').trim(),
    smtpFrom,
  };
}
