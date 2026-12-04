import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  CalendarDays,
  FileBarChart2,
  Home,
  Settings,
  UserPlus,
  Wallet,
  X,
  Download,
} from 'lucide-react';

export type MainTab = 'home' | 'ledger' | 'reports' | 'settings';

interface NavigationDrawerProps {
  open: boolean;
  businessName: string;
  activeTab: MainTab;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  onNavigate: (tab: MainTab) => void;
  onAddParty: () => void;
  onOpenDatePicker: () => void;
  onClose: () => void;
}

export const NavigationDrawer: React.FC<NavigationDrawerProps> = ({
  open,
  businessName,
  activeTab,
  canInstallPwa,
  onInstallPwa,
  onNavigate,
  onAddParty,
  onOpenDatePicker,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const items: Array<{ id: MainTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home Dashboard', icon: <Home className="h-5 w-5" aria-hidden="true" /> },
    { id: 'ledger', label: 'Party Ledger', icon: <BookOpen className="h-5 w-5" aria-hidden="true" /> },
    { id: 'reports', label: 'PDF & Period Reports', icon: <FileBarChart2 className="h-5 w-5" aria-hidden="true" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="h-5 w-5" aria-hidden="true" /> },
  ];

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50 flex">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            aria-hidden="true"
          />
          <motion.aside
            aria-label="Menu"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col bg-white shadow-2xl"
          >
            <div className="bg-[#087b45] px-5 py-5 text-white flex items-center justify-between safe-top-header">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 shrink-0">
                  <Wallet className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-base truncate">{businessName}</div>
                  <div className="text-xs text-emerald-100">Offline Business Ledger</div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close menu"
                className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/15"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Drawer navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
              {items.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      onClose();
                    }}
                    className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition ${
                      active
                        ? 'bg-[#e6f4ec] text-[#087b45]'
                        : 'text-[#16221c] hover:bg-[#f6f8f7]'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}

              <div className="my-2 border-t border-[#e4eae6]" />

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAddParty();
                }}
                className="w-full flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold text-[#16221c] hover:bg-[#f6f8f7] transition"
              >
                <UserPlus className="h-5 w-5 text-[#087b45]" aria-hidden="true" />
                <span>Add Party</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDatePicker();
                }}
                className="w-full flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold text-[#16221c] hover:bg-[#f6f8f7] transition"
              >
                <CalendarDays className="h-5 w-5 text-[#087b45]" aria-hidden="true" />
                <span>Change Date</span>
              </button>

              {canInstallPwa ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onInstallPwa();
                  }}
                  className="w-full flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold text-[#087b45] bg-[#e6f4ec] hover:bg-[#d5ecdf] transition"
                >
                  <Download className="h-5 w-5" aria-hidden="true" />
                  <span>Install App</span>
                </button>
              ) : null}
            </nav>

            <div className="border-t border-[#e4eae6] p-4 text-xs text-[#607067]">
              100% Offline • Stored locally on device
            </div>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
};
