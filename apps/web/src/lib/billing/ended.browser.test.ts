import { beforeEach, describe, expect, it } from 'vitest';
import type { HeldRow } from '../account/plan';
import { TELL_WITHIN_DAYS, tellsOfEnd } from './ended';

const NOW_MS = Date.parse('2027-01-10T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW_MS - days * 86_400_000).toISOString();

const row = (endsAt: string | null, running: boolean): HeldRow => ({
	tier: 'supporter',
	startsAt: daysAgo(400),
	endsAt,
	running,
});
const ended = (days: number) => row(daysAgo(days), false);

describe('the word that Supporter has ended', () => {
	beforeEach(() => localStorage.clear());

	it('is given once, and again only for another end', () => {
		expect(tellsOfEnd('acct-1', [ended(3)], NOW_MS)).toBe(true);
		expect(tellsOfEnd('acct-1', [ended(3)], NOW_MS)).toBe(false);
		expect(tellsOfEnd('acct-1', [ended(3), ended(1)], NOW_MS)).toBe(true);
	});

	it('is given to each account in a browser that two share', () => {
		expect(tellsOfEnd('acct-1', [ended(3)], NOW_MS)).toBe(true);
		expect(tellsOfEnd('acct-2', [ended(3)], NOW_MS)).toBe(true);
	});

	it('is not given while Supporter runs, to someone who never had it, or long after', () => {
		expect(tellsOfEnd('acct-1', [ended(3), row(null, true)], NOW_MS)).toBe(false);
		expect(tellsOfEnd('acct-1', [], NOW_MS)).toBe(false);
		expect(tellsOfEnd('acct-1', [ended(TELL_WITHIN_DAYS + 1)], NOW_MS)).toBe(false);
		expect(tellsOfEnd('acct-1', [{ ...ended(3), tier: null }], NOW_MS)).toBe(false);
	});
});
