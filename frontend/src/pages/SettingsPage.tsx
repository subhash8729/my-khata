import React, { useId, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  CloudDownload,
  CloudUpload,
  Info,
  KeyRound,
  LogIn,
  LogOut,
  RefreshCw,
  Share2,
  Star,
  Sun,
  Trash2,
  User,
  UserPlus,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ConflictResolutionModal } from '../components/ConflictResolutionModal';
import { DatePickerModal } from '../components/DatePickerModal';
import { ModalDialog } from '../components/ModalDialog';
import { useAuthSync } from '../context/AuthSyncContext';
import { useLedger } from '../context/LedgerContext';
import type { CurrencyCode } from '../types/ledger';
import { CURRENCIES, getCurrencyConfig } from '../utils/currency';
import { formatDisplayDate } from '../utils/date';

interface SettingsPageProps {
  onBack: () => void;
  onOpenLogin: () => void;
  onOpenSignUp: () => void;
  onOpenChangePassword: () => void;
}

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Never';
  try {
    return new Date(iso).toLocaleString(undefined, {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Unknown';
  }
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  onBack,
  onOpenLogin,
  onOpenSignUp,
  onOpenChangePassword,
}) => {
  const { settings, updateSettings, wipeAllData, showToast } = useLedger();
  const {
    account,
    isOnline,
    syncState,
    pendingCount,
    lastSyncedAt,
    lastFetchedAt,
    conflicts,
    syncDataManual,
    fetchDataManual,
    logoutLocal,
    resolveConflict,
  } = useAuthSync();

  const [dateModalOpen, setDateModalOpen] = useState(false);
  const [businessModalOpen, setBusinessModalOpen] = useState(false);
  const [currencyModalOpen, setCurrencyModalOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [rateModalOpen, setRateModalOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const [businessDraft, setBusinessDraft] = useState(settings.businessName);
  const [rating, setRating] = useState(5);

  const businessTitleId = useId();
  const businessInputId = useId();
  const currencyTitleId = useId();
  const aboutTitleId = useId();
  const rateTitleId = useId();

  const currencyCfg = getCurrencyConfig(settings.currencyCode);

  const handleSaveBusinessName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = businessDraft.trim();
    if (!trimmed) return;
    updateSettings({ businessName: trimmed });
    setBusinessModalOpen(false);
    showToast('Business name updated');
  };

  const handleShareApp = async () => {
    const shareText = `${settings.businessName} — Simple, Fast, Offline Business Ledger (My Khata).`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'My Khata',
          text: shareText,
          url: window.location.origin,
        });
        return;
      }
      await navigator.clipboard?.writeText(`${shareText} ${window.location.origin}`);
      showToast('App link copied');
    } catch {
      // cancelled
    }
  };

  const handleClearAll = async () => {
    if (clearing) return;
    try {
      setClearing(true);
      await wipeAllData();
      setClearConfirmOpen(false);
    } finally {
      setClearing(false);
    }
  };

  const handleSyncNow = async () => {
    try {
      await syncDataManual();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sync failed', 'error');
    }
  };

  const handleFetchNow = async () => {
    try {
      await fetchDataManual();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Fetch failed', 'error');
    }
  };

  const handleLogout = async () => {
    await logoutLocal();
    setLogoutConfirmOpen(false);
    showToast('Logged out. Switched to offline device workspace.', 'info');
  };

  const syncStatusBadge = !isOnline ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
      <WifiOff className="h-3 w-3" aria-hidden="true" />
      Offline
    </span>
  ) : syncState === 'syncing' ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
      <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
      Syncing
    </span>
  ) : syncState === 'fetching' ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
      <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
      Fetching
    </span>
  ) : syncState === 'error' ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-semibold text-[#d32f2f]">
      Failed
    </span>
  ) : pendingCount > 0 ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
      Pending ({pendingCount})
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#d7f0e2] px-2.5 py-0.5 text-[11px] font-semibold text-[#087b45]">
      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      Synced
    </span>
  );

  return (
    <div className="flex flex-col min-h-full bg-[#f6f8f7]">
      <header className="bg-[#087b45] text-white px-4 py-3.5 safe-top-header flex items-center gap-3 sticky top-0 z-20 shadow-sm">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to home"
          className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/15 active:scale-95 transition"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <h1 className="text-lg font-bold tracking-tight">Settings</h1>
      </header>

      <div className="flex-1 px-4 py-4 space-y-4">
        {/* Primary Preferences Card */}
        <div className="rounded-2xl border border-[#e4eae6] bg-white divide-y divide-[#eef2ef] overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          {/* Business Name */}
          <button
            type="button"
            onClick={() => {
              setBusinessDraft(settings.businessName);
              setBusinessModalOpen(true);
            }}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#fafcfb] transition text-left"
          >
            <span className="flex items-center gap-3 min-w-0">
              <Building2 className="h-5 w-5 text-[#087b45] shrink-0" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#16221c]">Business Name</span>
            </span>
            <span className="flex items-center gap-1.5 text-xs font-medium text-[#607067] truncate">
              <span className="truncate max-w-[140px]">{settings.businessName}</span>
              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </span>
          </button>

          {/* Change Date */}
          <button
            type="button"
            onClick={() => setDateModalOpen(true)}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#fafcfb] transition text-left"
          >
            <span className="flex items-center gap-3">
              <Calendar className="h-5 w-5 text-[#087b45] shrink-0" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#16221c]">Change Date</span>
            </span>
            <span className="flex items-center gap-1.5 text-xs font-medium text-[#607067]">
              <span>{formatDisplayDate(settings.selectedDate)}</span>
              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </span>
          </button>

          {/* Currency */}
          <button
            type="button"
            onClick={() => setCurrencyModalOpen(true)}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#fafcfb] transition text-left"
          >
            <span className="flex items-center gap-3">
              <CircleDollarSign className="h-5 w-5 text-[#087b45] shrink-0" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#16221c]">Currency</span>
            </span>
            <span className="flex items-center gap-1.5 text-xs font-medium text-[#607067]">
              <span>{currencyCfg.label}</span>
              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </span>
          </button>

          {/* App Theme */}
          <button
            type="button"
            onClick={() => showToast('Classic Light Mode is active', 'info')}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#fafcfb] transition text-left"
          >
            <span className="flex items-center gap-3">
              <Sun className="h-5 w-5 text-[#087b45] shrink-0" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#16221c]">Theme</span>
            </span>
            <span className="flex items-center gap-1.5 text-xs font-medium text-[#607067]">
              <span>Light</span>
              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </span>
          </button>
        </div>

        {/* Account & Cloud Sync Card (Matches Reference Image 2 & Section 3) */}
        {!account ? (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl bg-[#e6f4ec] border border-[#cde6d7] p-4 space-y-3.5 shadow-[0_1px_3px_rgba(8,123,69,0.06)]"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#087b45] shrink-0 shadow-2xs">
                  <User className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#16221c]">Account</div>
                  <div className="text-xs text-[#3c5949] truncate">
                    Sync &amp; access on multiple devices
                  </div>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-[#087b45] shrink-0" aria-hidden="true" />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={onOpenLogin}
                className="h-10 rounded-xl bg-[#087b45] text-white text-sm font-semibold shadow-2xs hover:bg-[#066337] transition flex items-center justify-center gap-1.5"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>Login</span>
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={onOpenSignUp}
                className="h-10 rounded-xl border border-[#cde6d7] bg-white text-[#16221c] text-sm font-semibold hover:bg-[#f6fbf8] transition flex items-center justify-center gap-1.5"
              >
                <UserPlus className="h-4 w-4 text-[#087b45]" aria-hidden="true" />
                <span>Sign Up</span>
              </motion.button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl border border-[#cde6d7] bg-white overflow-hidden shadow-[0_1px_3px_rgba(8,123,69,0.07)]"
          >
            <div className="bg-[#e6f4ec] px-4 py-3.5 border-b border-[#cde6d7] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#087b45] text-white shrink-0 font-bold text-sm">
                  {account.accountName.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#16221c] truncate">
                    {account.accountName}
                  </div>
                  <div className="text-xs text-[#3c5949] truncate">{account.email}</div>
                </div>
              </div>
              {syncStatusBadge}
            </div>

            <div className="px-4 py-3 space-y-2.5 text-xs border-b border-[#eef2ef]">
              <div className="flex items-center justify-between">
                <span className="text-[#607067]">Account Status</span>
                <span className="font-semibold text-[#087b45]">Verified</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#607067]">Last Sync</span>
                <span className="font-semibold text-[#16221c]">
                  {formatSyncTime(lastSyncedAt ?? lastFetchedAt)}
                </span>
              </div>
              {pendingCount > 0 ? (
                <div className="flex items-center justify-between">
                  <span className="text-[#607067]">Pending Local Changes</span>
                  <span className="font-bold text-amber-700 tabular-nums">{pendingCount}</span>
                </div>
              ) : null}
            </div>

            {conflicts.length > 0 ? (
              <button
                type="button"
                onClick={() => setConflictModalOpen(true)}
                className="w-full px-4 py-3 bg-amber-50 border-b border-amber-200 flex items-center justify-between text-xs font-semibold text-amber-900 hover:bg-amber-100/70 transition"
              >
                <span className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  <span>{conflicts.length} sync conflict(s) need review</span>
                </span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}

            <div className="p-3 grid grid-cols-2 gap-2.5 border-b border-[#eef2ef]">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={syncState === 'syncing' || syncState === 'fetching'}
                onClick={handleSyncNow}
                className="h-10 rounded-xl bg-[#087b45] text-white text-xs font-semibold hover:bg-[#066337] transition flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <CloudUpload className="h-4 w-4" aria-hidden="true" />
                <span>Sync Data</span>
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={syncState === 'syncing' || syncState === 'fetching'}
                onClick={handleFetchNow}
                className="h-10 rounded-xl border border-[#cde6d7] bg-[#f4fbf7] text-[#087b45] text-xs font-semibold hover:bg-[#e6f4ec] transition flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <CloudDownload className="h-4 w-4" aria-hidden="true" />
                <span>Fetch Data</span>
              </motion.button>
            </div>

            <div className="divide-y divide-[#eef2ef]">
              <button
                type="button"
                onClick={onOpenChangePassword}
                className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[#fafcfb] transition"
              >
                <span className="flex items-center gap-3">
                  <KeyRound className="h-4.5 w-4.5 text-[#087b45]" aria-hidden="true" />
                  <span className="text-sm font-semibold text-[#16221c]">Change Password</span>
                </span>
                <ChevronRight className="h-4 w-4 text-[#607067]" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(true)}
                className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-red-50/50 transition"
              >
                <span className="flex items-center gap-3">
                  <LogOut className="h-4.5 w-4.5 text-[#d32f2f]" aria-hidden="true" />
                  <span className="text-sm font-semibold text-[#d32f2f]">Log Out</span>
                </span>
                <ChevronRight className="h-4 w-4 text-[#d32f2f]" aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        )}

        {/* App Info & Danger Actions */}
        <div className="rounded-2xl border border-[#e4eae6] bg-white divide-y divide-[#eef2ef] overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          {/* About App */}
          <button
            type="button"
            onClick={() => setAboutModalOpen(true)}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#fafcfb] transition text-left"
          >
            <span className="flex items-center gap-3">
              <Info className="h-5 w-5 text-[#087b45] shrink-0" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#16221c]">About App</span>
            </span>
            <ChevronRight className="h-4 w-4 text-[#607067]" aria-hidden="true" />
          </button>

          {/* Share App */}
          <button
            type="button"
            onClick={handleShareApp}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#fafcfb] transition text-left"
          >
            <span className="flex items-center gap-3">
              <Share2 className="h-5 w-5 text-[#087b45] shrink-0" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#16221c]">Share App</span>
            </span>
            <ChevronRight className="h-4 w-4 text-[#607067]" aria-hidden="true" />
          </button>

          {/* Rate App */}
          <button
            type="button"
            onClick={() => setRateModalOpen(true)}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#fafcfb] transition text-left"
          >
            <span className="flex items-center gap-3">
              <Star className="h-5 w-5 text-[#087b45] shrink-0" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#16221c]">Rate App</span>
            </span>
            <ChevronRight className="h-4 w-4 text-[#607067]" aria-hidden="true" />
          </button>

          {/* Clear All Data */}
          <button
            type="button"
            onClick={() => setClearConfirmOpen(true)}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-red-50/60 transition text-left"
          >
            <span className="flex items-center gap-3">
              <Trash2 className="h-5 w-5 text-[#d32f2f] shrink-0" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#d32f2f]">Clear All Data</span>
            </span>
            <ChevronRight className="h-4 w-4 text-[#d32f2f]" aria-hidden="true" />
          </button>
        </div>

        {/* Brand Footer Card */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl bg-[#e6f4ec] border border-[#cde6d7] px-5 py-4 flex items-center justify-center gap-3.5"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#087b45] text-white shadow-xs shrink-0">
            <Wallet className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <div className="text-base font-bold text-[#16221c]">My Khata</div>
            <div className="text-xs font-medium text-[#087b45]">Simple • Fast • Offline-First</div>
            <div className="text-[11px] text-[#607067]">Version 2.0</div>
          </div>
        </motion.div>
      </div>

      {/* Edit Business Name Modal */}
      <ModalDialog
        open={businessModalOpen}
        onClose={() => setBusinessModalOpen(false)}
        labelledBy={businessTitleId}
      >
        <div className="bg-[#087b45] px-5 py-4 text-white flex items-center justify-between">
          <h1 id={businessTitleId} className="text-base font-semibold">
            Business Name
          </h1>
          <button
            type="button"
            onClick={() => setBusinessModalOpen(false)}
            aria-label="Close business name modal"
            className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/15"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={handleSaveBusinessName} className="p-5 space-y-4">
          <div className="space-y-1">
            <label htmlFor={businessInputId} className="block text-sm font-medium text-[#16221c]">
              Display Name on Dashboard &amp; PDF Reports
            </label>
            <input
              id={businessInputId}
              type="text"
              required
              autoFocus
              maxLength={60}
              value={businessDraft}
              onChange={(e) => setBusinessDraft(e.target.value)}
              className="w-full rounded-xl border border-[#cfd9d3] bg-white px-3.5 py-2.5 text-[#16221c]"
            />
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setBusinessModalOpen(false)}
              className="flex-1 h-11 rounded-xl border border-[#d6dfd9] bg-white text-sm font-semibold text-[#16221c]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 h-11 rounded-xl bg-[#087b45] text-sm font-semibold text-white hover:bg-[#066337]"
            >
              Save
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Currency Picker Modal */}
      <ModalDialog
        open={currencyModalOpen}
        onClose={() => setCurrencyModalOpen(false)}
        labelledBy={currencyTitleId}
      >
        <div className="bg-[#087b45] px-5 py-4 text-white flex items-center justify-between">
          <h1 id={currencyTitleId} className="text-base font-semibold">
            Select Currency
          </h1>
          <button
            type="button"
            onClick={() => setCurrencyModalOpen(false)}
            aria-label="Close currency picker"
            className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/15"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-3 divide-y divide-[#eef2ef]">
          {(Object.keys(CURRENCIES) as CurrencyCode[]).map((code) => {
            const cfg = CURRENCIES[code];
            const selected = settings.currencyCode === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => {
                  updateSettings({ currencyCode: code });
                  setCurrencyModalOpen(false);
                  showToast(`Currency set to ${cfg.label}`);
                }}
                className="w-full px-3 py-3 flex items-center justify-between rounded-xl hover:bg-[#f6f8f7] transition"
              >
                <span className="text-sm font-semibold text-[#16221c]">{cfg.label}</span>
                {selected ? <Check className="h-4.5 w-4.5 text-[#087b45]" aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
      </ModalDialog>

      {/* About App Modal */}
      <ModalDialog
        open={aboutModalOpen}
        onClose={() => setAboutModalOpen(false)}
        labelledBy={aboutTitleId}
      >
        <div className="bg-[#087b45] px-5 py-4 text-white flex items-center justify-between">
          <h1 id={aboutTitleId} className="text-base font-semibold">
            About My Khata
          </h1>
          <button
            type="button"
            onClick={() => setAboutModalOpen(false)}
            aria-label="Close about dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/15"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5 space-y-3 text-sm text-[#16221c]">
          <p>
            <strong>My Khata</strong> is an offline-first business ledger PWA with optional cloud
            synchronization. All parties, entries, deletion audit records, and PDF reports work
            directly on your device.
          </p>
          <p className="text-xs text-[#607067] rounded-xl bg-[#f6f8f7] border border-[#e4eae6] p-3">
            Note: Without an account, data lives in local IndexedDB storage. Sign up or log in to
            sync records across your devices.
          </p>
          <button
            type="button"
            onClick={() => setAboutModalOpen(false)}
            className="w-full h-11 rounded-xl bg-[#087b45] text-sm font-semibold text-white hover:bg-[#066337]"
          >
            Close
          </button>
        </div>
      </ModalDialog>

      {/* Rate App Modal */}
      <ModalDialog
        open={rateModalOpen}
        onClose={() => setRateModalOpen(false)}
        labelledBy={rateTitleId}
      >
        <div className="bg-[#087b45] px-5 py-4 text-white flex items-center justify-between">
          <h1 id={rateTitleId} className="text-base font-semibold">
            Rate My Khata
          </h1>
          <button
            type="button"
            onClick={() => setRateModalOpen(false)}
            aria-label="Close rating dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/15"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5 text-center space-y-4">
          <p className="text-sm text-[#607067]">How is your experience with My Khata?</p>
          <div className="flex items-center justify-center gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRating(n)}
                aria-label={`Rate ${n} stars`}
                className="p-1.5 rounded-lg hover:scale-110 transition"
              >
                <Star
                  className={`h-7 w-7 ${
                    n <= rating ? 'fill-amber-400 text-amber-400' : 'text-gray-300'
                  }`}
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setRateModalOpen(false);
              showToast(`Thanks for your ${rating}-star rating!`);
            }}
            className="w-full h-11 rounded-xl bg-[#087b45] text-sm font-semibold text-white hover:bg-[#066337]"
          >
            Submit Rating
          </button>
        </div>
      </ModalDialog>

      {/* Date Picker */}
      <DatePickerModal
        open={dateModalOpen}
        value={settings.selectedDate}
        title="Change Selected Date"
        onSelect={(date) => {
          updateSettings({ selectedDate: date });
          showToast(`Selected date: ${formatDisplayDate(date)}`);
        }}
        onClose={() => setDateModalOpen(false)}
      />

      {/* Explicit Confirmation for Clear All Data */}
      <ConfirmDialog
        open={clearConfirmOpen}
        title="Clear All Data?"
        description="This permanently clears all parties, transactions, deletion history, and preferences from the active local workspace on this device. This action cannot be undone."
        confirmLabel="Clear All Data"
        busy={clearing}
        onConfirm={handleClearAll}
        onCancel={() => setClearConfirmOpen(false)}
      />

      {/* Explicit Confirmation for Log Out */}
      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Log Out?"
        description={
          pendingCount > 0
            ? `You have ${pendingCount} unsynchronized local change(s). Logging out switches back to offline mode and keeps your account data cached privately until you log back in.`
            : 'Logging out switches the app back to anonymous offline mode on this device.'
        }
        confirmLabel="Log Out"
        tone="warning"
        onConfirm={handleLogout}
        onCancel={() => setLogoutConfirmOpen(false)}
      />

      {/* Conflict Resolution Modal */}
      <ConflictResolutionModal
        open={conflictModalOpen}
        conflicts={conflicts}
        onResolve={resolveConflict}
        onClose={() => setConflictModalOpen(false)}
      />
    </div>
  );
};
