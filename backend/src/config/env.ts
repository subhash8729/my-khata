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

export function loadEnv(): BackendEnv {
  return {
    port: Number(process.env.PORT) || 4000,
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
    supabaseSecretKey: (process.env.SUPABASE_SECRET_KEY || '').trim(),
    otpSecret: (process.env.OTP_SECRET || '').trim(),
    smtpHost: (process.env.SMTP_HOST || '').trim(),
    smtpPort: Number(process.env.SMTP_PORT) || 587,
    smtpSecure: process.env.SMTP_SECURE === 'true',
    smtpUser: (process.env.SMTP_USER || '').trim(),
    smtpPass: (process.env.SMTP_PASS || '').trim(),
    smtpFrom: (process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@mykhata.local').trim(),
  };
}
