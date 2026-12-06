/**
 * Regions shown in the region picker. Each maps to a currency the server prices in
 * (see SUPPORTED_CURRENCIES in server/src/plans.ts), and the currency decides which
 * local payment methods Stripe Checkout can offer.
 *
 * A region is listed only if it has at least one local payment method that works for
 * Checkout subscriptions on a US-registered Stripe account (this demo's account).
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
  { currency: 'usd', label: 'United States', flag: '🇺🇸', locale: 'en-US', localMethods: ['ACH Direct Debit', 'Cash App Pay', 'Amazon Pay', 'Klarna'] },
  { currency: 'eur', label: 'Europe', flag: '🇪🇺', locale: 'de-DE', localMethods: ['SEPA Direct Debit', 'iDEAL', 'Bancontact'] },
  { currency: 'pln', label: 'Poland', flag: '🇵🇱', locale: 'pl-PL', localMethods: ['BLIK'] },
  { currency: 'brl', label: 'Brazil', flag: '🇧🇷', locale: 'pt-BR', localMethods: ['Pix'] },
  { currency: 'krw', label: 'South Korea', flag: '🇰🇷', locale: 'ko-KR', localMethods: ['Korean cards', 'Kakao Pay', 'Naver Pay'] },
];

/** Country (from the browser language, e.g. "en-GB" → "GB") to region currency. */
const COUNTRY_TO_CURRENCY: Record<string, string> = {
  US: 'usd', PL: 'pln', BR: 'brl', KR: 'krw',
  DE: 'eur', FR: 'eur', ES: 'eur', IT: 'eur', NL: 'eur', BE: 'eur', AT: 'eur', IE: 'eur', PT: 'eur', FI: 'eur',
};

/** Best guess at the visitor's region from their browser language. Falls back to the US. */
export function guessRegion(): Region {
  const country = navigator.language.split('-')[1]?.toUpperCase() ?? '';
  const currency = COUNTRY_TO_CURRENCY[country] ?? 'usd';
  return REGIONS.find((region) => region.currency === currency)!;
}
