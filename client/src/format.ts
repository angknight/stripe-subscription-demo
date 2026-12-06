/**
 * Formats an amount in the smallest currency unit, e.g. formatPrice(999, 'eur', 'de-DE') → "9,99 €".
 * Most currencies have cents (999 = 9.99), but some, like the Korean won, have none (12900 = ₩12,900).
 * Intl knows how many decimals each currency has, which for every currency we sell matches Stripe.
 */
export function formatPrice(amount: number, currency: string, locale?: string): string {
  const formatter = new Intl.NumberFormat(locale, { style: 'currency', currency: currency.toUpperCase() });
  const decimals = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(amount / 10 ** decimals);
}

/**
 * Formats a Stripe timestamp (seconds since 1970) as a readable date in the visitor's language,
 * e.g. formatDate(1796385600, 'en-US') → "December 4, 2026".
 */
export function formatDate(unixSeconds: number, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(new Date(unixSeconds * 1000));
}
