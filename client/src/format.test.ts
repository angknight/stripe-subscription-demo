/** Tests for formatPrice: amounts arrive from Stripe in the smallest currency unit (cents, pence...). */
import { describe, expect, it } from 'vitest';
import { formatPrice } from './format';

// Intl uses non-breaking spaces in some locales ("9,99 €"); normalize them so the tests read naturally.
const format = (...args: Parameters<typeof formatPrice>) => formatPrice(...args).replace(/\s/g, ' ');

describe('formatPrice', () => {
  it('formats US dollars', () => {
    expect(format(999, 'usd', 'en-US')).toBe('$9.99');
  });

  it("uses the region's own conventions", () => {
    expect(format(999, 'eur', 'de-DE')).toBe('9,99 €');
    expect(format(899, 'gbp', 'en-GB')).toBe('£8.99');
    expect(format(4990, 'brl', 'pt-BR')).toBe('R$ 49,90');
  });

  it('accepts lowercase currency codes, as Stripe returns them', () => {
    expect(format(19999, 'usd', 'en-US')).toBe('$199.99');
  });
});
