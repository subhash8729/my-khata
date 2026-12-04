import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../App';

afterEach(() => {
  cleanup();
});

describe('My Khata Auth, Settings & Offline-First UI', () => {
  it('opens directly to Home Dashboard without login and shows Login/Sign Up in Settings', async () => {
    render(<App />);

    // Home dashboard opens directly without any login wall
    expect(await screen.findByText('Total Credit')).toBeTruthy();
    expect(screen.getByText('Total Debit')).toBeTruthy();
    expect(screen.getByRole('button', { name: /add entry/i })).toBeTruthy();

    // Navigate to Settings tab (via mobile or desktop nav)
    const settingsBtns = screen.getAllByRole('button', { name: /settings/i });
    fireEvent.click(settingsBtns[0]);

    // Account section displays Login and Sign Up buttons when logged out
    expect(await screen.findByText('Account')).toBeTruthy();
    const loginBtn = screen.getByRole('button', { name: /^login$/i });
    const signUpBtn = screen.getByRole('button', { name: /^sign up$/i });
    expect(loginBtn).toBeTruthy();
    expect(signUpBtn).toBeTruthy();

    // Open Login screen
    fireEvent.click(loginBtn);
    expect(await screen.findByRole('heading', { name: /^login$/i })).toBeTruthy();
    expect(screen.getByPlaceholderText('Email (Gmail)').getAttribute('autocomplete')).toBe('username');
    expect(screen.getByPlaceholderText('Password').getAttribute('autocomplete')).toBe(
      'current-password'
    );

    // Navigate to Forgot Password
    fireEvent.click(screen.getByRole('button', { name: /forgot password\?/i }));
    expect(await screen.findByRole('heading', { name: /reset password/i })).toBeTruthy();

    // Go back -> Login -> Create New Account
    fireEvent.click(screen.getByRole('button', { name: /go back/i }));
    fireEvent.click(await screen.findByRole('button', { name: /create new account/i }));
    expect(await screen.findByRole('heading', { name: /create account/i })).toBeTruthy();
    expect(screen.getByPlaceholderText('Account Name').getAttribute('autocomplete')).toBe('name');
    expect(screen.getByPlaceholderText('Password').getAttribute('autocomplete')).toBe(
      'new-password'
    );
  });
});
