/** Tests for formatPrice (amounts arrive in the smallest currency unit: cents, or whole won) and formatDate. */
import { describe, expect, it } from 'vitest';
import { formatDate, formatPrice } from './format';

// Intl uses non-breaking spaces in some locales ("9,99 €"); normalize them so the tests read naturally.
const format = (...args: Parameters<typeof formatPrice>) => formatPrice(...args).replace(/\s/g, ' ');

describe('formatPrice', () => {
  it('formats US dollars', () => {
    expect(format(999, 'usd', 'en-US')).toBe('$9.99');
  });

  it("uses the region's own conventions", () => {
    expect(format(999, 'eur', 'de-DE')).toBe('9,99 €');
    expect(format(3999, 'pln', 'pl-PL')).toBe('39,99 zł');
    expect(format(4990, 'brl', 'pt-BR')).toBe('R$ 49,90');
  });

  it('handles currencies without cents, like the Korean won', () => {
    expect(format(12900, 'krw', 'ko-KR')).toBe('₩12,900');
  });

  it('accepts lowercase currency codes, as Stripe returns them', () => {
    expect(format(19999, 'usd', 'en-US')).toBe('$199.99');
  });
});

describe('formatDate', () => {
  // Noon UTC on December 4, 2026: the same calendar day in every US and European time zone.
  const december4 = 1796385600;

  it('turns a Stripe timestamp (seconds) into a readable date', () => {
    expect(formatDate(december4, 'en-US')).toBe('December 4, 2026');
  });

  it("uses the region's own conventions", () => {
    expect(formatDate(december4, 'de-DE')).toBe('4. Dezember 2026');
  });
});
