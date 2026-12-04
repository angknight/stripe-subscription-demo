/**
 * Formats an amount in the smallest currency unit, e.g. formatPrice(999, 'eur', 'de-DE') → "9,99 €".
 * (Every currency we sell has 2 decimal places, so dividing by 100 is safe.)
 */
export function formatPrice(amount: number, currency: string, locale?: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: currency.toUpperCase() }).format(amount / 100);
}
