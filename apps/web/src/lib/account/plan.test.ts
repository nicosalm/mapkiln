import { describe, expect, it } from 'vitest';
import { currentPlan, type HeldRow } from './plan';

const NOW = Date.parse('2026-12-03T12:00:00Z');
const row = (
	tier: HeldRow['tier'],
	endsAt: string | null,
	extra: Partial<HeldRow> = {},
): HeldRow => ({
	tier,
	product: null,
	startsAt: '2026-11-01T00:00:00Z',
	endsAt,
	...extra,
});

describe('the plan an account is on', () => {
	it('is free with nothing held, or nothing running', () => {
		expect(currentPlan([], NOW)).toEqual({ tier: 'free', founder: false });
		expect(currentPlan([row('ultimate', '2026-12-01T00:00:00Z')], NOW)).toEqual({
			tier: 'free',
			founder: false,
		});
		expect(
			currentPlan([row('regular', null, { startsAt: '2027-01-01T00:00:00Z' })], NOW).tier,
		).toBe('free');
	});

	it('is the highest tier held, until the latest of its rows ends, or for good', () => {
		const rows = [
			row('regular', '2027-06-01T00:00:00Z'),
			row('ultimate', '2027-01-01T00:00:00Z'),
			row('ultimate', '2027-02-01T00:00:00Z'),
		];
		expect(currentPlan(rows, NOW)).toEqual({
			tier: 'ultimate',
			founder: false,
			endsAtMs: Date.parse('2027-02-01T00:00:00Z'),
		});
		expect(currentPlan([...rows, row('ultimate', null)], NOW).endsAtMs).toBeUndefined();
	});

	it('says whether the account holds the founder lifetime', () => {
		expect(currentPlan([row('ultimate', null, { product: 'founder_lifetime' })], NOW)).toEqual({
			tier: 'ultimate',
			founder: true,
		});
	});
});
