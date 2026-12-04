import nodemailer from 'nodemailer';
import type { BackendEnv } from '../config/env.js';

export type OtpPurpose = 'signup' | 'forgot_password' | 'change_password';

export interface MailerService {
  sendOtpEmail(params: { to: string; otp: string; purpose: OtpPurpose }): Promise<void>;
}

const PURPOSE_META: Record<OtpPurpose, { subject: string; heading: string; detail: string }> = {
  signup: {
    subject: 'My Khata — Verify your email address',
    heading: 'Verify Your Email',
    detail: 'Use the 6-digit verification code below to activate your My Khata account.',
  },
  forgot_password: {
    subject: 'My Khata — Password reset code',
    heading: 'Reset Your Password',
    detail: 'Use the 6-digit verification code below to reset your My Khata password.',
  },
  change_password: {
    subject: 'My Khata — Confirm password change',
    heading: 'Confirm Password Change',
    detail: 'Use the 6-digit verification code below to confirm changing your My Khata password.',
  },
};

export function createNodemailerService(env: BackendEnv): MailerService {
  if (!env.smtpHost || !env.smtpUser || !env.smtpPass) {
    return {
      async sendOtpEmail() {
        throw new Error(
          'SMTP email delivery is not configured on the server. Set SMTP_HOST, SMTP_USER, and SMTP_PASS.'
        );
      },
    };
  }

  const transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpSecure,
    auth: {
      user: env.smtpUser,
      pass: env.smtpPass,
    },
  });

  return {
    async sendOtpEmail({ to, otp, purpose }) {
      const meta = PURPOSE_META[purpose];
      const text = [
        `My Khata — ${meta.heading}`,
        '',
        meta.detail,
        '',
        `Verification Code: ${otp}`,
        'This code expires in 10 minutes and can only be used once.',
        '',
        'If you did not request this, you can safely ignore this email.',
      ].join('\n');

      const html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 460px; margin: 0 auto; padding: 24px; background: #f6f8f7;">
          <div style="background: #ffffff; border: 1px solid #e4eae6; border-radius: 16px; overflow: hidden;">
            <div style="background: #087b45; color: #ffffff; padding: 18px 24px; font-size: 18px; font-weight: 700;">
              My Khata
            </div>
            <div style="padding: 24px; color: #16221c;">
              <h2 style="margin: 0 0 8px; font-size: 18px;">${meta.heading}</h2>
              <p style="margin: 0 0 20px; font-size: 14px; color: #607067; line-height: 1.5;">
                ${meta.detail}
              </p>
              <div style="background: #e6f4ec; border: 1px solid #cde6d7; border-radius: 12px; padding: 16px; text-align: center; margin-bottom: 20px;">
                <div style="font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #087b45;">
                  ${otp}
                </div>
              </div>
              <p style="margin: 0; font-size: 12px; color: #607067;">
                Expires in 10 minutes. Valid for one-time use only.
              </p>
            </div>
          </div>
        </div>
      `;

      await transporter.sendMail({
        from: env.smtpFrom,
        to,
        subject: meta.subject,
        text,
        html,
      });
    },
  };
}
