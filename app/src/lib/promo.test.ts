import { describe, expect, it } from 'vitest';
import { DEFAULT_PROMO_END, promoActiveAt } from './promo';

describe('free Premium promotion', () => {
    it('ends on January 15, 2027 at 11:59 p.m. New York time', () => {
        expect(promoActiveAt(Date.parse('2027-01-15T23:59:00-05:00'), DEFAULT_PROMO_END)).toBe(true);
        expect(promoActiveAt(Date.parse('2027-01-16T00:00:00-05:00'), DEFAULT_PROMO_END)).toBe(false);
    });
    it('is off with no date', () => {
        expect(promoActiveAt(Date.parse('2026-12-20T10:00:00Z'), null)).toBe(false);
    });
});
