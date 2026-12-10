import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addBusinessDays } from './business-days';

const DAY_MS = 24 * 60 * 60 * 1000;
const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

describe('business days', () => {
	it('pass over Saturdays and Sundays', () => {
		// Wednesday 9 December 2026.
		const from = Date.parse('2026-12-09T17:30:00Z');
		expect(addBusinessDays(from, 1)).toBe(day('2026-12-10'));
		expect(addBusinessDays(from, 3)).toBe(day('2026-12-14'));
		expect(addBusinessDays(from, 10)).toBe(day('2026-12-23'));
		expect(addBusinessDays(from, 14)).toBe(day('2026-12-29'));
		expect(addBusinessDays(day('2026-12-12'), 1)).toBe(day('2026-12-14'));
	});

	it('land on a weekday, exactly as many weekdays on, whatever the start', () => {
		fc.assert(
			fc.property(
				fc.integer({ min: 0, max: 40_000 }),
				fc.integer({ min: 1, max: 60 }),
				(startDay, count) => {
					const from = startDay * DAY_MS;
					const end = addBusinessDays(from, count);
					const weekday = new Date(end).getUTCDay();
					expect(weekday === 0 || weekday === 6).toBe(false);
					let weekdays = 0;
					for (let at = from + DAY_MS; at <= end; at += DAY_MS) {
						const on = new Date(at).getUTCDay();
						if (on !== 0 && on !== 6) weekdays++;
					}
					expect(weekdays).toBe(count);
				},
			),
		);
	});
});
