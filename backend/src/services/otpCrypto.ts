import crypto from 'node:crypto';

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSecretValue(value: string, secret: string): string {
  if (!secret) {
    throw new Error('OTP_SECRET must be configured.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const digest = crypto
    .createHmac('sha256', secret)
    .update(`${salt}:${value}`)
    .digest('hex');
  return `${salt}:${digest}`;
}

export function verifySecretValue(value: string, storedHash: string, secret: string): boolean {
  if (!secret) {
    throw new Error('OTP_SECRET must be configured.');
  }
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const actualHex = crypto
    .createHmac('sha256', secret)
    .update(`${salt}:${value}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = Buffer.from(actualHex, 'hex');
  if (expectedBuf.length !== actualBuf.length) return false;

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
