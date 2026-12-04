import React, { useEffect, useId, useState } from 'react';
import { Calendar, X } from 'lucide-react';
import { formatDisplayDate, getTodayLocalDate, isValidPlainDate, shiftPlainDate } from '../utils/date';
import { ModalDialog } from './ModalDialog';

interface DatePickerModalProps {
  open: boolean;
  value: string;
  title?: string;
  onSelect: (date: string) => void;
  onClose: () => void;
}

export const DatePickerModal: React.FC<DatePickerModalProps> = ({
  open,
  value,
  title = 'Select Date',
  onSelect,
  onClose,
}) => {
  const titleId = useId();
  const inputId = useId();
  const [draftDate, setDraftDate] = useState(value);
  const today = getTodayLocalDate();
  const yesterday = shiftPlainDate(today, -1);

  useEffect(() => {
    if (open) setDraftDate(value);
  }, [open, value]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidPlainDate(draftDate)) return;
    onSelect(draftDate);
    onClose();
  };

  return (
    <ModalDialog open={open} onClose={onClose} labelledBy={titleId}>
      <div className="bg-[#087b45] px-5 py-4 text-white flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Calendar className="h-5 w-5" aria-hidden="true" />
          <h1 id={titleId} className="text-base font-semibold">
            {title}
          </h1>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close date selector"
          className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/15 transition"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              onSelect(today);
              onClose();
            }}
            className={`rounded-xl border px-3 py-2.5 text-left transition ${
              value === today
                ? 'border-[#087b45] bg-[#e6f4ec] text-[#087b45]'
                : 'border-[#e4eae6] bg-[#f6f8f7] text-[#16221c] hover:bg-[#edf3ef]'
            }`}
          >
            <div className="text-xs font-medium opacity-75">Today</div>
            <div className="text-sm font-semibold">{formatDisplayDate(today)}</div>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelect(yesterday);
              onClose();
            }}
            className={`rounded-xl border px-3 py-2.5 text-left transition ${
              value === yesterday
                ? 'border-[#087b45] bg-[#e6f4ec] text-[#087b45]'
                : 'border-[#e4eae6] bg-[#f6f8f7] text-[#16221c] hover:bg-[#edf3ef]'
            }`}
          >
            <div className="text-xs font-medium opacity-75">Yesterday</div>
            <div className="text-sm font-semibold">{formatDisplayDate(yesterday)}</div>
          </button>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={inputId} className="block text-sm font-medium text-[#16221c]">
            Custom Date
          </label>
          <input
            id={inputId}
            type="date"
            required
            autoFocus
            value={draftDate}
            onChange={(e) => setDraftDate(e.target.value)}
            className="w-full rounded-xl border border-[#cfd9d3] bg-white px-3.5 py-2.5 text-[#16221c] focus:border-[#087b45]"
          />
        </div>

        <div className="flex gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 h-11 rounded-xl border border-[#d6dfd9] bg-white text-sm font-semibold text-[#16221c] hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="flex-1 h-11 rounded-xl bg-[#087b45] text-sm font-semibold text-white hover:bg-[#066337] active:scale-[0.98] transition"
          >
            Apply Date
          </button>
        </div>
      </form>
    </ModalDialog>
  );
};
