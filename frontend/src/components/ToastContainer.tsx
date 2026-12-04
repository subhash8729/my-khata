import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import type { ToastItem } from '../context/LedgerContext';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const SingleToast: React.FC<{
  toast: ToastItem;
  onDismiss: (id: string) => void;
}> = ({ toast, onDismiss }) => {
  const pausedRef = useRef(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!pausedRef.current) {
        onDismiss(toast.id);
      }
    }, 3200);
    return () => window.clearInterval(timer);
  }, [toast.id, onDismiss]);

  const icon =
    toast.tone === 'error' ? (
      <AlertCircle className="h-4 w-4 text-red-400 shrink-0" aria-hidden="true" />
    ) : toast.tone === 'info' ? (
      <Info className="h-4 w-4 text-emerald-300 shrink-0" aria-hidden="true" />
    ) : (
      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
    );

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 18, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 12, scale: 0.96 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      onFocus={() => {
        pausedRef.current = true;
      }}
      onBlur={() => {
        pausedRef.current = false;
      }}
      className="khata-toast flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2.5 text-sm font-medium">
        {icon}
        <span>{toast.message}</span>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Close notification"
        className="flex h-7 w-7 items-center justify-center rounded-lg text-white/75 hover:bg-white/10 hover:text-white"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </motion.div>
  );
};

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  const latestMessage = toasts.length > 0 ? toasts[toasts.length - 1].message : '';

  return (
    <>
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {latestMessage}
      </div>
      <div role="region" aria-label="Notifications" className="khata-toast-region no-print">
        <AnimatePresence mode="popLayout">
          {toasts.map((toast) => (
            <SingleToast key={toast.id} toast={toast} onDismiss={onDismiss} />
          ))}
        </AnimatePresence>
      </div>
    </>
  );
};
