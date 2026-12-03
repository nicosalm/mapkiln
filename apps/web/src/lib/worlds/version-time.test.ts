import { describe, expect, it } from 'vitest';
import { versionTime } from './version-time';

const at = (year: number, month: number, date: number, hours: number, minutes = 0) =>
	new Date(year, month, date, hours, minutes).getTime();
const NOW = at(2026, 11, 2, 15, 30);
const clock = (ms: number) =>
	new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(ms);

describe('versionTime', () => {
	it('names today and yesterday by the day, then the time', () => {
		expect(versionTime(at(2026, 11, 2, 9, 40), NOW)).toBe(
			`Today, ${clock(at(2026, 11, 2, 9, 40))}`,
		);
		expect(versionTime(at(2026, 11, 1, 23), NOW)).toBe(`Yesterday, ${clock(at(2026, 11, 1, 23))}`);
		expect(versionTime(at(2026, 11, 2, 0, 0), NOW)).toMatch(/^Today, /);
	});

	it('names an earlier day by its date, with the year where it is not this one', () => {
		expect(versionTime(at(2026, 10, 28, 23), NOW)).not.toMatch(/^(Today|Yesterday)/);
		expect(versionTime(at(2026, 10, 28, 23), NOW)).not.toContain('2026');
		expect(versionTime(at(2025, 10, 28, 23), NOW)).toContain('2025');
	});
});
