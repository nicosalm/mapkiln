import { describe, expect, it } from 'vitest';
import { planLine, redeemedLine } from './plan-line';

describe('a plan in a line', () => {
	it('names the tier, and until when or for good', () => {
		expect(planLine({ tier: 'free' })).toBe('Free');
		expect(planLine({ tier: 'regular', endsAtMs: Date.parse('2027-01-02T12:00:00Z') })).toBe(
			'Regular until Jan 2, 2027',
		);
		expect(redeemedLine({ tier: 'ultimate' })).toBe('Ultimate for good');
		expect(planLine({ tier: 'ultimate', founder: true })).toBe('Founder lifetime');
	});
});
