# My Khata — Permanent Development Rules

## Project Architecture
- React + Vite.
- Offline-first Progressive Web App.
- IndexedDB for all important business data.
- localStorage only for lightweight preferences.
- No backend, remote database, external APIs, or authentication.
- No internet requirement during normal application usage.
- No login or registration screens.
- No cloud backup, import, or restore features.

## UI and Design
- Follow the supplied My Khata reference screenshot closely.
- Classic green and white accounting application design.
- White background, green headers, green Credit, red Debit.
- Minimalistic UI with icons instead of unnecessary text.
- Mobile-first and responsive.
- Smooth, premium animations on every page and interaction.
- Use reusable components and consistent spacing.
- Do not introduce unnecessary features or redesign the reference interface.

## Entry Form Rules
The Credit/Debit entry form must contain exactly three input fields:
1. Amount — required.
2. Date — required.
3. Note — required.

Party is inherited from the currently selected party ledger.
Transaction type is inherited from the selected Credit or Debit action.

Never add party selection or transaction type selection to this form.

Multiple entry mode must also use only these three inputs per entry.

## Accounting Rules
- Closing balance = Opening balance + Total Credit - Total Debit.
- Credit increases the balance.
- Debit decreases the balance.
- All calculations must come from transaction records.
- Editing or deleting transactions must recalculate balances.
- Never silently alter historical balances.
- Preserve deletion audit records.

## Date and Deletion Rules
- Support backdated transactions.
- Handle local dates consistently.
- Support daily, monthly and yearly reports.
- Date-range deletion must preserve a permanent local deletion-history record.
- Show deleted date range, credit, debit, net impact and before/after balances.
- Require explicit confirmation for destructive actions.

## Data Reliability
- Use IndexedDB transactions for related writes.
- Validate data before saving.
- Prevent duplicate submissions.
- Handle application refreshes and restarts.
- Use schema versioning for future updates.
- Never rely on React state as permanent storage.
- Never claim data can be recovered after device loss without an independent copy.

## Development Rules
- Inspect existing code before editing.
- Do not unnecessarily rewrite working files.
- Do not remove existing functionality without permission.
- Avoid unnecessary dependencies.
- Never introduce mock APIs or fake backend integrations.
- Keep components reusable and code maintainable.
- Do not leave placeholder buttons or nonfunctional features.

## Verification Rules
After every meaningful implementation phase:
- Run the production build.
- Run relevant automated tests.
- Fix all errors introduced by the changes.
- Test the actual UI in a browser.
- Verify mobile and desktop layouts.
- Check browser console errors.
- Verify local persistence and offline behaviour.
- Do not report a feature as complete without testing it.