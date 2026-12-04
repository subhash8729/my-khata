import type { AppSettings, CurrencyCode } from '../types/ledger';
import { getTodayLocalDate, isValidPlainDate } from '../utils/date';

const SETTINGS_KEY = 'my_khata_settings_v1';

const VALID_CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'EUR', 'GBP', 'AED'];

export function getDefaultSettings(): AppSettings {
  return {
    businessName: 'My Khata',
    selectedDate: getTodayLocalDate(),
    currencyCode: 'INR',
    theme: 'light',
  };
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      businessName:
        typeof parsed.businessName === 'string' && parsed.businessName.trim()
          ? parsed.businessName.trim().slice(0, 60)
          : defaults.businessName,
      selectedDate:
        typeof parsed.selectedDate === 'string' && isValidPlainDate(parsed.selectedDate)
          ? parsed.selectedDate
          : defaults.selectedDate,
      currencyCode: VALID_CURRENCIES.includes(parsed.currencyCode as CurrencyCode)
        ? (parsed.currencyCode as CurrencyCode)
        : defaults.currencyCode,
      theme: 'light',
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore lightweight preference storage failure if quota/private mode restricts localStorage
  }
}

export function resetSettings(): AppSettings {
  const defaults = getDefaultSettings();
  try {
    window.localStorage.removeItem(SETTINGS_KEY);
  } catch {
    // ignore
  }
  return defaults;
}
