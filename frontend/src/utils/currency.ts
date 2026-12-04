import type { CurrencyCode } from '../types/ledger';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  label: string;
  locale: string;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  INR: { code: 'INR', symbol: '₹', label: 'INR (₹)', locale: 'en-IN' },
  USD: { code: 'USD', symbol: '$', label: 'USD ($)', locale: 'en-US' },
  EUR: { code: 'EUR', symbol: '€', label: 'EUR (€)', locale: 'en-IE' },
  GBP: { code: 'GBP', symbol: '£', label: 'GBP (£)', locale: 'en-GB' },
  AED: { code: 'AED', symbol: 'AED', label: 'AED (د.إ)', locale: 'en-AE' },
};

export function getCurrencyConfig(code: CurrencyCode): CurrencyConfig {
  return CURRENCIES[code] ?? CURRENCIES.INR;
}

/**
 * Round monetary value cleanly to 2 decimal places avoiding IEEE-754 drift.
 */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatMoney(
  amount: number,
  currencyCode: CurrencyCode = 'INR',
  options?: { signed?: boolean; pdfSafe?: boolean }
): string {
  const cfg = getCurrencyConfig(currencyCode);
  const rounded = roundMoney(amount);
  const abs = Math.abs(rounded);
  const hasDecimals = Math.round(abs * 100) % 100 !== 0;

  const formattedNum = new Intl.NumberFormat(cfg.locale, {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(abs);

  const symbol = options?.pdfSafe && cfg.code === 'INR' ? 'Rs.' : cfg.symbol;
  const separator = options?.pdfSafe && cfg.code === 'INR' ? ' ' : ' ';

  if (options?.signed) {
    if (rounded > 0) return `+${symbol}${separator}${formattedNum}`;
    if (rounded < 0) return `-${symbol}${separator}${formattedNum}`;
    return `${symbol}${separator}${formattedNum}`;
  }

  return rounded < 0
    ? `-${symbol}${separator}${formattedNum}`
    : `${symbol}${separator}${formattedNum}`;
}
