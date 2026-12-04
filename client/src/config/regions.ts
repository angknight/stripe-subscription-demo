/**
 * Regions shown in the region picker. Each maps to a currency the server prices in
 * (see SUPPORTED_CURRENCIES in server/src/plans.ts), and the currency decides which
 * local payment methods Stripe Checkout can offer.
 */
export interface Region {
  currency: string;
  label: string;
  flag: string;
  /** Used to format prices the way locals expect, e.g. "9,99 €" vs "€9.99". */
  locale: string;
  /** Payment methods this region adds on top of cards and wallets (shown as a hint). */
  localMethods: string[];
}

export const REGIONS: Region[] = [
  { currency: 'usd', label: 'United States', flag: '🇺🇸', locale: 'en-US', localMethods: ['ACH Direct Debit', 'PayPal', 'Cash App Pay', 'Amazon Pay'] },
  { currency: 'eur', label: 'Europe', flag: '🇪🇺', locale: 'de-DE', localMethods: ['SEPA Direct Debit', 'iDEAL', 'PayPal', 'Klarna', 'Revolut Pay'] },
  { currency: 'gbp', label: 'United Kingdom', flag: '🇬🇧', locale: 'en-GB', localMethods: ['Bacs Direct Debit', 'PayPal', 'Revolut Pay', 'Klarna'] },
  { currency: 'aud', label: 'Australia', flag: '🇦🇺', locale: 'en-AU', localMethods: ['BECS Direct Debit', 'PayPal', 'Klarna'] },
  { currency: 'chf', label: 'Switzerland', flag: '🇨🇭', locale: 'de-CH', localMethods: ['TWINT'] },
  { currency: 'pln', label: 'Poland', flag: '🇵🇱', locale: 'pl-PL', localMethods: ['BLIK'] },
  { currency: 'brl', label: 'Brazil', flag: '🇧🇷', locale: 'pt-BR', localMethods: ['Boleto'] },
];

/** Country (from the browser language, e.g. "en-GB" → "GB") to region currency. */
const COUNTRY_TO_CURRENCY: Record<string, string> = {
  US: 'usd', GB: 'gbp', AU: 'aud', CH: 'chf', PL: 'pln', BR: 'brl',
  DE: 'eur', FR: 'eur', ES: 'eur', IT: 'eur', NL: 'eur', BE: 'eur', AT: 'eur', IE: 'eur', PT: 'eur', FI: 'eur',
};

/** Best guess at the visitor's region from their browser language. Falls back to the US. */
export function guessRegion(): Region {
  const country = navigator.language.split('-')[1]?.toUpperCase() ?? '';
  const currency = COUNTRY_TO_CURRENCY[country] ?? 'usd';
  return REGIONS.find((region) => region.currency === currency)!;
}
