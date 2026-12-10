/**
 * Which account page the demo opens after login: our own No Bench page, or Stripe's hosted
 * customer portal. Kept in localStorage, so the choice is remembered on later visits.
 */
export type AccountView = 'nobench' | 'portal';

const STORAGE_KEY = 'nobench.accountView';

export function getAccountView(): AccountView {
  return localStorage.getItem(STORAGE_KEY) === 'portal' ? 'portal' : 'nobench';
}

export function saveAccountView(view: AccountView): void {
  localStorage.setItem(STORAGE_KEY, view);
}
