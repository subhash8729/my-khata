import React, { useEffect, useId, useState } from 'react';
import { UserPlus, X, AlertCircle } from 'lucide-react';
import type { Party } from '../types/ledger';
import { ModalDialog } from './ModalDialog';

interface PartyFormModalProps {
  open: boolean;
  initialParty?: Party | null;
  currencySymbol: string;
  onSave: (data: {
    name: string;
    mobile?: string;
    address?: string;
    openingBalance: number;
    notes?: string;
  }) => Promise<void>;
  onClose: () => void;
}

export const PartyFormModal: React.FC<PartyFormModalProps> = ({
  open,
  initialParty,
  currencySymbol,
  onSave,
  onClose,
}) => {
  const titleId = useId();
  const nameId = useId();
  const mobileId = useId();
  const addressId = useId();
  const openingId = useId();
  const notesId = useId();

  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setSubmitting(false);
    if (initialParty) {
      setName(initialParty.name);
      setMobile(initialParty.mobile ?? '');
      setAddress(initialParty.address ?? '');
      setOpeningBalance(String(initialParty.openingBalance));
      setNotes(initialParty.notes ?? '');
    } else {
      setName('');
      setMobile('');
      setAddress('');
      setOpeningBalance('0');
      setNotes('');
    }
  }, [open, initialParty]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('Party name is required.');
      return;
    }

    const parsedOpening = openingBalance.trim() === '' ? 0 : Number(openingBalance);
    if (!Number.isFinite(parsedOpening)) {
      setErrorMsg('Opening balance must be a valid number (e.g. 0, 5000, or -2000).');
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg(null);
      await onSave({
        name: trimmedName,
        mobile: mobile.trim() || undefined,
        address: address.trim() || undefined,
        openingBalance: parsedOpening,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save party.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog open={open} onClose={() => !submitting && onClose()} labelledBy={titleId}>
      <div className="bg-[#087b45] px-5 py-4 text-white flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <UserPlus className="h-5 w-5" aria-hidden="true" />
          <h1 id={titleId} className="text-base font-semibold">
            {initialParty ? 'Edit Party' : 'Add Party'}
          </h1>
        </div>
        <button
          type="button"
          disabled={submitting}
          onClick={onClose}
          aria-label="Close party form"
          className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/15 transition"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 space-y-3.5 max-h-[80dvh] overflow-y-auto">
        {errorMsg ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-[#d32f2f]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        <div className="space-y-1">
          <label htmlFor={nameId} className="block text-sm font-medium text-[#16221c]">
            Party Name <span className="text-[#d32f2f]" aria-hidden="true">*</span>
          </label>
          <input
            id={nameId}
            name="partyName"
            type="text"
            required
            autoFocus
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Ramesh Traders"
            className="w-full rounded-xl border border-[#cfd9d3] bg-white px-3.5 py-2.5 text-[#16221c]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor={mobileId} className="block text-sm font-medium text-[#16221c]">
              Mobile Number
            </label>
            <input
              id={mobileId}
              name="mobile"
              type="tel"
              inputMode="tel"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="Optional"
              className="w-full rounded-xl border border-[#cfd9d3] bg-white px-3.5 py-2.5 text-[#16221c]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor={openingId} className="block text-sm font-medium text-[#16221c]">
              Opening Balance ({currencySymbol})
            </label>
            <input
              id={openingId}
              name="openingBalance"
              type="text"
              inputMode="decimal"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-[#cfd9d3] bg-white px-3.5 py-2.5 text-[#16221c] tabular-nums"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor={addressId} className="block text-sm font-medium text-[#16221c]">
            Address
          </label>
          <input
            id={addressId}
            name="address"
            type="text"
            maxLength={160}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Optional"
            className="w-full rounded-xl border border-[#cfd9d3] bg-white px-3.5 py-2.5 text-[#16221c]"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor={notesId} className="block text-sm font-medium text-[#16221c]">
            Notes
          </label>
          <textarea
            id={notesId}
            name="notes"
            rows={2}
            maxLength={240}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional"
            className="w-full rounded-xl border border-[#cfd9d3] bg-white px-3.5 py-2 text-[#16221c]"
          />
        </div>

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="flex-1 h-11 rounded-xl border border-[#d6dfd9] bg-white text-sm font-semibold text-[#16221c] hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 h-11 rounded-xl bg-[#087b45] text-sm font-semibold text-white hover:bg-[#066337] active:scale-[0.98] transition disabled:opacity-60"
          >
            {submitting ? 'Saving...' : initialParty ? 'Update Party' : 'Save Party'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
};
