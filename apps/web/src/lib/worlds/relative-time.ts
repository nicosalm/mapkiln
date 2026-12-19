import { LOCALE } from '../locale';

const UNITS: readonly [Intl.RelativeTimeFormatUnit, number][] = [
	['year', 365 * 24 * 60 * 60 * 1000],
	['month', 30 * 24 * 60 * 60 * 1000],
	['week', 7 * 24 * 60 * 60 * 1000],
	['day', 24 * 60 * 60 * 1000],
	['hour', 60 * 60 * 1000],
	['minute', 60 * 1000],
];
const JUST_NOW_MS = 60 * 1000;

const formatter = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' });

/** "5 minutes ago", "yesterday", or "just now". */
export function relativeTime(timestamp: number, now: number): string {
	const elapsed = now - timestamp;
	if (elapsed < JUST_NOW_MS) return 'just now';
	for (const [unit, size] of UNITS) {
		if (elapsed >= size) return formatter.format(-Math.floor(elapsed / size), unit);
	}
	return 'just now';
}
