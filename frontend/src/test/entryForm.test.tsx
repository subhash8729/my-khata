import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LedgerProvider } from '../context/LedgerContext';
import { EntryFormPage } from '../pages/EntryFormPage';
import type { Party } from '../types/ledger';

afterEach(() => {
  cleanup();
});

const sampleParty: Party = {
  id: 'p-1',
  name: 'Ramesh Traders',
  openingBalance: 0,
  createdAt: '2026-12-03T00:00:00.000Z',
  updatedAt: '2026-12-03T00:00:00.000Z',
};

describe('EntryFormPage strict 3-field rule', () => {
  it('renders strictly Amount, Date, and Note inputs with no party or type selectors', () => {
    const { container } = render(
      <LedgerProvider>
        <EntryFormPage
          party={sampleParty}
          transactionType="CREDIT"
          onDone={vi.fn()}
          onBack={vi.fn()}
        />
      </LedgerProvider>
    );

    expect(container.querySelectorAll('select')).toHaveLength(0);
    expect(container.querySelectorAll('input')).toHaveLength(3);
    expect(screen.getByLabelText(/amount/i)).toBeTruthy();
    expect(screen.getByLabelText(/date/i)).toBeTruthy();
    const noteInput = screen.getByLabelText(/note/i) as HTMLInputElement;
    expect(noteInput).toBeTruthy();
    expect(noteInput.required).toBe(false);

    // Multi-entry mode adds exactly 3 more inputs per row
    fireEvent.click(screen.getByRole('button', { name: /add another/i }));
    expect(container.querySelectorAll('input')).toHaveLength(6);
    expect(container.querySelectorAll('select')).toHaveLength(0);
  });
});
