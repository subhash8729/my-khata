import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { BookOpen, FileText, Home, Settings, Wallet } from 'lucide-react';
import { DatePickerModal } from './components/DatePickerModal';
import { type MainTab, NavigationDrawer } from './components/NavigationDrawer';
import { PartyFormModal } from './components/PartyFormModal';
import { QuickAddEntrySheet } from './components/QuickAddEntrySheet';
import { SyncProgressModal } from './components/SyncProgressModal';
import { ToastContainer } from './components/ToastContainer';
import { AuthSyncProvider, useAuthSync } from './context/AuthSyncContext';
import { LedgerProvider, useLedger } from './context/LedgerContext';
import {
  ChangePasswordPage,
  ForgotPasswordPage,
  LoginPage,
  SetNewPasswordPage,
  SignUpPage,
  VerifyOtpPage,
} from './pages/AuthPages';
import { EntryFormPage } from './pages/EntryFormPage';
import { HomePage } from './pages/HomePage';
import { PartyLedgerPage } from './pages/PartyLedgerPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import type { LedgerTransaction, Party, TransactionType } from './types/ledger';
import { getCurrencyConfig } from './utils/currency';
import { formatDisplayDate } from './utils/date';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type ScreenState =
  | { view: 'tab'; tab: MainTab; direction: number }
  | {
      view: 'entry';
      partyId: string;
      transactionType: TransactionType;
      editingTransaction?: LedgerTransaction | null;
    }
  | { view: 'login'; email?: string }
  | { view: 'signup' }
  | { view: 'verify-otp'; email: string; cooldownSeconds?: number }
  | { view: 'forgot-password'; email?: string }
  | { view: 'set-new-password'; email: string }
  | { view: 'change-password' };

const TAB_ORDER: Record<MainTab, number> = {
  home: 0,
  ledger: 1,
  reports: 2,
  settings: 3,
};

const KhataAppInner: React.FC = () => {
  const {
    parties,
    partySummaries,
    settings,
    toasts,
    dismissToast,
    updateSettings,
    addParty,
    editParty,
    showToast,
    error,
  } = useLedger();

  const { account, isOnline, syncProgress, dismissSyncProgress } = useAuthSync();

  const [screen, setScreen] = useState<ScreenState>({ view: 'tab', tab: 'home', direction: 0 });
  const [selectedPartyId, setSelectedPartyId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const activeTab: MainTab =
    screen.view === 'tab'
      ? screen.tab
      : screen.view === 'entry'
      ? 'ledger'
      : 'settings';

  useEffect(() => {
    const titlePrefix =
      screen.view === 'entry'
        ? screen.editingTransaction
          ? 'Edit Entry'
          : 'Add Entry'
        : screen.view === 'login'
        ? 'Login'
        : screen.view === 'signup'
        ? 'Create Account'
        : screen.view === 'verify-otp'
        ? 'Verify Email'
        : screen.view === 'forgot-password'
        ? 'Reset Password'
        : screen.view === 'set-new-password'
        ? 'Set New Password'
        : screen.view === 'change-password'
        ? 'Change Password'
        : activeTab === 'home'
        ? null
        : activeTab === 'ledger'
        ? 'Party Ledger'
        : activeTab === 'reports'
        ? 'Reports'
        : 'Settings';

    document.title = titlePrefix ? `${titlePrefix} | ${settings.businessName}` : settings.businessName;
  }, [screen, activeTab, settings.businessName]);

  const navigateTab = useCallback((nextTab: MainTab) => {
    setScreen((prev) => {
      const prevIdx = prev.view === 'tab' ? TAB_ORDER[prev.tab] : 1;
      const nextIdx = TAB_ORDER[nextTab];
      return { view: 'tab', tab: nextTab, direction: nextIdx >= prevIdx ? 1 : -1 };
    });
  }, []);

  const openPartyLedger = useCallback((partyId: string) => {
    setSelectedPartyId(partyId);
    setScreen({ view: 'tab', tab: 'ledger', direction: 1 });
  }, []);

  const openEntryForm = useCallback(
    (partyId: string, transactionType: TransactionType, editingTransaction?: LedgerTransaction | null) => {
      setSelectedPartyId(partyId);
      setScreen({
        view: 'entry',
        partyId,
        transactionType,
        editingTransaction: editingTransaction ?? null,
      });
    },
    []
  );

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const currencyCfg = getCurrencyConfig(settings.currencyCode);
  const entryParty =
    screen.view === 'entry' ? parties.find((p) => p.id === screen.partyId) ?? null : null;

  const navItems: Array<{ id: MainTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home className="h-5 w-5" aria-hidden="true" /> },
    { id: 'ledger', label: 'Ledger', icon: <BookOpen className="h-5 w-5" aria-hidden="true" /> },
    { id: 'reports', label: 'PDF', icon: <FileText className="h-5 w-5" aria-hidden="true" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="h-5 w-5" aria-hidden="true" /> },
  ];

  const pageKey =
    screen.view === 'entry'
      ? `entry-${screen.partyId}-${screen.transactionType}-${screen.editingTransaction?.id ?? 'new'}`
      : screen.view === 'tab'
      ? `tab-${screen.tab}`
      : `auth-${screen.view}`;

  const enterOffset =
    screen.view === 'tab' ? (screen.direction >= 0 ? 18 : -18) : 24;
  const exitOffset =
    screen.view === 'tab' ? (screen.direction >= 0 ? -18 : 18) : -18;

  return (
    <div className="min-h-dvh bg-[#e9efeb] flex justify-center">
      <div className="w-full max-w-5xl min-h-dvh flex flex-col md:flex-row bg-white md:my-4 md:min-h-[calc(100dvh-2rem)] md:rounded-3xl md:shadow-[0_14px_45px_rgba(8,40,22,0.12)] md:border md:border-[#dce6df] overflow-hidden">
        {/* Desktop Sidebar Navigation */}
        <aside
          aria-label="Desktop navigation"
          className="hidden md:flex md:w-64 md:flex-col md:border-r md:border-[#e4eae6] md:bg-[#fafcfb] shrink-0 no-print"
        >
          <div className="bg-[#087b45] px-5 py-5 text-white flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 shrink-0">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-base truncate">{settings.businessName}</div>
              <div className="text-xs text-emerald-100 truncate">
                {account ? account.accountName : 'Offline Business Ledger'}
              </div>
            </div>
          </div>

          <nav aria-label="Primary" className="flex-1 p-3 space-y-1.5">
            {navItems.map((item) => {
              const active = activeTab === item.id && screen.view === 'tab';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition ${
                    active
                      ? 'bg-[#e6f4ec] text-[#087b45] shadow-2xs'
                      : 'text-[#4c5b53] hover:bg-[#f0f4f1] hover:text-[#16221c]'
                  }`}
                >
                  {item.icon}
                  <span>{item.id === 'reports' ? 'PDF & Reports' : item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-[#e4eae6] text-xs text-[#607067]">
            {account
              ? isOnline
                ? `Signed in • ${account.email}`
                : 'Offline • Local cache active'
              : '100% Offline • Local IndexedDB'}
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0 relative bg-[#f6f8f7]">
          {error ? (
            <div
              role="alert"
              className="m-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#d32f2f]"
            >
              {error}
            </div>
          ) : null}

          <main className="flex-1 flex flex-col overflow-x-clip">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={pageKey}
                initial={{ opacity: 0, x: enterOffset }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: exitOffset }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="flex-1 flex flex-col"
              >
                {screen.view === 'entry' && entryParty ? (
                  <EntryFormPage
                    party={entryParty}
                    transactionType={screen.transactionType}
                    editingTransaction={screen.editingTransaction}
                    onDone={() => openPartyLedger(entryParty.id)}
                    onBack={() => openPartyLedger(entryParty.id)}
                  />
                ) : screen.view === 'login' ? (
                  <LoginPage
                    initialEmail={screen.email}
                    onBack={() => navigateTab('settings')}
                    onGoToSignUp={() => setScreen({ view: 'signup' })}
                    onGoToForgot={(email) =>
                      setScreen({ view: 'forgot-password', email })
                    }
                    onLoginSuccess={() => navigateTab('home')}
                  />
                ) : screen.view === 'signup' ? (
                  <SignUpPage
                    onBack={() => navigateTab('settings')}
                    onGoToLogin={() => setScreen({ view: 'login' })}
                    onOtpSent={(email, cooldownSeconds) =>
                      setScreen({ view: 'verify-otp', email, cooldownSeconds })
                    }
                  />
                ) : screen.view === 'verify-otp' ? (
                  <VerifyOtpPage
                    email={screen.email}
                    initialCooldown={screen.cooldownSeconds}
                    onBack={() => setScreen({ view: 'signup' })}
                    onVerified={(email) => setScreen({ view: 'login', email })}
                  />
                ) : screen.view === 'forgot-password' ? (
                  <ForgotPasswordPage
                    initialEmail={screen.email}
                    onBack={() => setScreen({ view: 'login', email: screen.email })}
                    onOtpSent={(email) => setScreen({ view: 'set-new-password', email })}
                  />
                ) : screen.view === 'set-new-password' ? (
                  <SetNewPasswordPage
                    email={screen.email}
                    onBack={() =>
                      setScreen({ view: 'forgot-password', email: screen.email })
                    }
                    onResetSuccess={(email) => setScreen({ view: 'login', email })}
                  />
                ) : screen.view === 'change-password' ? (
                  <ChangePasswordPage
                    onBack={() => navigateTab('settings')}
                    onPasswordChanged={(email) => setScreen({ view: 'login', email })}
                  />
                ) : activeTab === 'home' ? (
                  <HomePage
                    onOpenDrawer={() => setDrawerOpen(true)}
                    onOpenDatePicker={() => setDatePickerOpen(true)}
                    onOpenPartyLedger={openPartyLedger}
                    onAddParty={() => {
                      setEditingParty(null);
                      setPartyModalOpen(true);
                    }}
                    onOpenQuickAddEntry={() => setQuickAddOpen(true)}
                  />
                ) : activeTab === 'ledger' ? (
                  <PartyLedgerPage
                    selectedPartyId={selectedPartyId}
                    onSelectParty={(id) => setSelectedPartyId(id)}
                    onBack={() => navigateTab('home')}
                    onAddEntry={(partyId, type) => openEntryForm(partyId, type)}
                    onEditEntry={(tx) => openEntryForm(tx.partyId, tx.type, tx)}
                    onEditParty={(party) => {
                      setEditingParty(party);
                      setPartyModalOpen(true);
                    }}
                    onAddParty={() => {
                      setEditingParty(null);
                      setPartyModalOpen(true);
                    }}
                  />
                ) : activeTab === 'reports' ? (
                  <ReportsPage onBack={() => navigateTab('home')} />
                ) : (
                  <SettingsPage
                    onBack={() => navigateTab('home')}
                    onOpenLogin={() => setScreen({ view: 'login' })}
                    onOpenSignUp={() => setScreen({ view: 'signup' })}
                    onOpenChangePassword={() => setScreen({ view: 'change-password' })}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>

          {/* Mobile Bottom Navigation Bar */}
          {screen.view === 'tab' ? (
            <nav
              aria-label="Mobile bottom navigation"
              className="md:hidden sticky bottom-0 z-30 border-t border-[#e4eae6] bg-white/95 backdrop-blur-sm safe-bottom-nav no-print"
            >
              <div className="grid grid-cols-4 px-2 pt-1.5 pb-1">
                {navItems.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTab(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                        active ? 'text-[#087b45]' : 'text-[#607067] hover:text-[#16221c]'
                      }`}
                    >
                      {active ? (
                        <motion.span
                          layoutId="bottomNavIndicator"
                          transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                          className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-[#087b45]"
                        />
                      ) : null}
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          ) : null}
        </div>
      </div>

      {/* Navigation Drawer */}
      <NavigationDrawer
        open={drawerOpen}
        businessName={settings.businessName}
        activeTab={activeTab}
        canInstallPwa={Boolean(installPrompt)}
        onInstallPwa={handleInstallPwa}
        onNavigate={navigateTab}
        onAddParty={() => {
          setEditingParty(null);
          setPartyModalOpen(true);
        }}
        onOpenDatePicker={() => setDatePickerOpen(true)}
        onClose={() => setDrawerOpen(false)}
      />

      {/* Shared Date Picker Modal */}
      <DatePickerModal
        open={datePickerOpen}
        value={settings.selectedDate}
        title="Change Selected Date"
        onSelect={(date) => {
          updateSettings({ selectedDate: date });
          showToast(`Date: ${formatDisplayDate(date)}`);
        }}
        onClose={() => setDatePickerOpen(false)}
      />

      {/* Add / Edit Party Modal */}
      <PartyFormModal
        open={partyModalOpen}
        initialParty={editingParty}
        currencySymbol={currencyCfg.symbol}
        onSave={async (data) => {
          if (editingParty) {
            await editParty(editingParty.id, data);
          } else {
            const created = await addParty(data);
            setSelectedPartyId(created.id);
          }
        }}
        onClose={() => {
          setPartyModalOpen(false);
          setEditingParty(null);
        }}
      />

      {/* Quick Party + Credit/Debit Chooser from Home "+ Add Entry" */}
      <QuickAddEntrySheet
        open={quickAddOpen}
        partySummaries={partySummaries}
        currencyCode={settings.currencyCode}
        onChoose={(partyId, type) => openEntryForm(partyId, type)}
        onAddParty={() => {
          setEditingParty(null);
          setPartyModalOpen(true);
        }}
        onClose={() => setQuickAddOpen(false)}
      />

      {/* Cloud Sync / Fetch Progress Modal */}
      <SyncProgressModal progress={syncProgress} onClose={dismissSyncProgress} />

      {/* Accessible Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthSyncProvider>
        <LedgerProvider>
          <KhataAppInner />
        </LedgerProvider>
      </AuthSyncProvider>
    </MotionConfig>
  );
}

export default App;
