import { describe, expect, it } from 'vitest';
import { relativeTime } from './relative-time';

const NOW = Date.UTC(2026, 10, 23, 12);
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

describe('relativeTime', () => {
	it('says just now for the last minute', () => {
		expect(relativeTime(NOW - 30 * 1000, NOW)).toBe('just now');
	});

	it('uses the largest whole unit', () => {
		expect(relativeTime(NOW - 5 * MINUTE, NOW)).toMatch(/5 minutes ago/);
		expect(relativeTime(NOW - 3 * HOUR, NOW)).toMatch(/3 hours ago/);
	});

	it('never says "in the future" for clock skew', () => {
		expect(relativeTime(NOW + MINUTE, NOW)).toBe('just now');
	});
});
