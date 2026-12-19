import { describe, expect, it } from 'vitest';
import { currentPlan, type HeldRow } from './plan';

const NOW = Date.parse('2026-12-03T12:00:00Z');
const row = (
	tier: HeldRow['tier'],
	endsAt: string | null,
	extra: Partial<HeldRow> = {},
): HeldRow => ({
	tier,
	startsAt: '2026-11-01T00:00:00Z',
	endsAt,
	...extra,
});

describe('the plan an account is on', () => {
	it('is free with nothing held, or nothing running', () => {
		expect(currentPlan([], NOW)).toEqual({ tier: 'free' });
		expect(currentPlan([row('supporter', '2026-12-01T00:00:00Z')], NOW)).toEqual({ tier: 'free' });
		expect(
			currentPlan([row('supporter', null, { startsAt: '2027-01-01T00:00:00Z' })], NOW).tier,
		).toBe('free');
	});

	it('is the tier held, until the latest of its rows ends, or for good', () => {
		const rows = [
			row('supporter', '2027-01-01T00:00:00Z'),
			row('supporter', '2027-02-01T00:00:00Z'),
		];
		expect(currentPlan(rows, NOW)).toEqual({
			tier: 'supporter',
			endsAtMs: Date.parse('2027-02-01T00:00:00Z'),
		});
		expect(currentPlan([...rows, row('supporter', null)], NOW).endsAtMs).toBeUndefined();
	});

	it('is not raised by a row of grants of its own, which names no tier', () => {
		expect(currentPlan([row(null, null)], NOW)).toEqual({ tier: 'free' });
	});
});
