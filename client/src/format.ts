/**
 * Formats an amount in the smallest currency unit, e.g. formatPrice(999, 'eur', 'de-DE') → "9,99 €".
 * (Every currency we sell has 2 decimal places, so dividing by 100 is safe.)
 */
export function formatPrice(amount: number, currency: string, locale?: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: currency.toUpperCase() }).format(amount / 100);
}

/**
 * Formats a Stripe timestamp (seconds since 1970) as a readable date in the visitor's language,
 * e.g. formatDate(1796385600, 'en-US') → "December 4, 2026".
 */
export function formatDate(unixSeconds: number, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(new Date(unixSeconds * 1000));
}
