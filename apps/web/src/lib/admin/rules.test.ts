import { describe, expect, it } from 'vitest';
import { FLAGS_PER_DAY, LISTING_ACCOUNT_DAYS, NEW_WORLDS_PER_HOUR } from '../account/limits';
import { RULE_GROUPS } from './rules';

const all = RULE_GROUPS.flatMap((group) => group.rules).join('\n');

describe('the rules staff read', () => {
	it('state the figures Postgres enforces', () => {
		expect(all).toContain(`${LISTING_ACCOUNT_DAYS} days after it signs up`);
		expect(all).toContain('can vote a day after it signs up');
		expect(all).toContain(`can send ${FLAGS_PER_DAY} reports a day`);
		expect(all).toContain(`${NEW_WORLDS_PER_HOUR} worlds an hour`);
	});

	it('say what no rule checks, so no one takes the gallery for screened', () => {
		expect(RULE_GROUPS.at(-1)?.title).toBe('Not checked automatically');
	});
});
