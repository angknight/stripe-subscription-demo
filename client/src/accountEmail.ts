/**
 * Remembers who's "logged in" for the demo login: just the email, kept in sessionStorage.
 * sessionStorage survives a page refresh but is forgotten when the tab is closed.
 * Logging out simply forgets the email; the server keeps no session to end.
 */
const STORAGE_KEY = 'nobench.accountEmail';

export function getSavedEmail(): string | null {
  return sessionStorage.getItem(STORAGE_KEY);
}

export function saveEmail(email: string): void {
  sessionStorage.setItem(STORAGE_KEY, email);
}

export function forgetEmail(): void {
  sessionStorage.removeItem(STORAGE_KEY);
}
