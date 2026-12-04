const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export interface PlainDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

/**
 * Parse a canonical YYYY-MM-DD calendar date string without using UTC Date parsing.
 * Returns null if invalid.
 */
export function parsePlainDate(value: string): PlainDateParts | null {
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function isValidPlainDate(value: string): boolean {
  return parsePlainDate(value) !== null;
}

export function toPlainDateString(parts: PlainDateParts): string {
  return `${String(parts.year).padStart(4, '0')}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

/**
 * Returns today's calendar date in the user's local timezone as YYYY-MM-DD.
 */
export function getTodayLocalDate(): string {
  const now = new Date();
  return toPlainDateString({
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  });
}

/**
 * Format YYYY-MM-DD as "03 Dec 2026" (matching reference screenshot).
 */
export function formatDisplayDate(dateStr: string): string {
  const parts = parsePlainDate(dateStr);
  if (!parts) return dateStr;
  return `${pad2(parts.day)} ${SHORT_MONTHS[parts.month - 1]} ${parts.year}`;
}

/**
 * Format YYYY-MM-DD as "03 Dec" (compact, matching "Last: 02 Dec" on Home screen).
 */
export function formatShortDate(dateStr: string): string {
  const parts = parsePlainDate(dateStr);
  if (!parts) return dateStr;
  return `${pad2(parts.day)} ${SHORT_MONTHS[parts.month - 1]}`;
}

/**
 * Format a date range concisely, e.g. "01 Jan – 01 Apr 2026" or "01 Dec 2025 – 15 Jan 2026".
 */
export function formatDateRange(fromDate: string, toDate: string): string {
  const from = parsePlainDate(fromDate);
  const to = parsePlainDate(toDate);
  if (!from || !to) return `${fromDate} – ${toDate}`;
  if (from.year === to.year) {
    return `${pad2(from.day)} ${SHORT_MONTHS[from.month - 1]} – ${pad2(to.day)} ${SHORT_MONTHS[to.month - 1]} ${to.year}`;
  }
  return `${formatDisplayDate(fromDate)} – ${formatDisplayDate(toDate)}`;
}

export function formatMonthYear(year: number, month: number): string {
  return `${FULL_MONTHS[month - 1] ?? ''} ${year}`.trim();
}

/**
 * Add or subtract days on a YYYY-MM-DD calendar date without timezone shift.
 */
export function shiftPlainDate(dateStr: string, deltaDays: number): string {
  const parts = parsePlainDate(dateStr);
  if (!parts) return dateStr;
  const local = new Date(parts.year, parts.month - 1, parts.day + deltaDays);
  return toPlainDateString({
    year: local.getFullYear(),
    month: local.getMonth() + 1,
    day: local.getDate(),
  });
}

export function comparePlainDates(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function isDateInRange(dateStr: string, fromDate: string, toDate: string): boolean {
  return dateStr >= fromDate && dateStr <= toDate;
}

export function getMonthBounds(year: number, month: number): { fromDate: string; toDate: string } {
  const lastDay = daysInMonth(year, month);
  return {
    fromDate: toPlainDateString({ year, month, day: 1 }),
    toDate: toPlainDateString({ year, month, day: lastDay }),
  };
}

export function getYearBounds(year: number): { fromDate: string; toDate: string } {
  return {
    fromDate: `${String(year).padStart(4, '0')}-01-01`,
    toDate: `${String(year).padStart(4, '0')}-12-31`,
  };
}

export function getShortMonthNames(): readonly string[] {
  return SHORT_MONTHS;
}

export function getFullMonthNames(): readonly string[] {
  return FULL_MONTHS;
}
