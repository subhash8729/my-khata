import React, { useId } from 'react';
import { Trash2, AlertTriangle } from 'lucide-react';
import { ModalDialog } from './ModalDialog';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  details?: React.ReactNode;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
  details,
}) => {
  const titleId = useId();

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!busy) onCancel();
      }}
      labelledBy={titleId}
      lightDismiss={!busy}
    >
      <div className="p-6 text-center">
        <div
          className={`mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-full ${
            tone === 'danger' ? 'bg-red-50 text-[#d32f2f]' : 'bg-amber-50 text-amber-600'
          }`}
        >
          {tone === 'danger' ? (
            <Trash2 className="h-6 w-6" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          )}
        </div>

        <h1 id={titleId} className="text-lg font-bold text-[#16221c]">
          {title}
        </h1>
        <p className="mt-1.5 text-sm text-[#607067] leading-relaxed">{description}</p>

        {details ? (
          <div className="mt-3.5 rounded-xl bg-[#f6f8f7] border border-[#e4eae6] p-3 text-left text-xs text-[#16221c]">
            {details}
          </div>
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={onCancel}
            className="h-11 rounded-xl border border-[#d6dfd9] bg-white px-4 text-sm font-semibold text-[#16221c] transition active:scale-[0.98] hover:bg-gray-50 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`h-11 rounded-xl px-4 text-sm font-semibold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-60 ${
              tone === 'danger'
                ? 'bg-[#d32f2f] hover:bg-red-700'
                : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
};
