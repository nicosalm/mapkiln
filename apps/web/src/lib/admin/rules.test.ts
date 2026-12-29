import { describe, expect, it } from 'vitest';
import {
	FLAG_NOTE_MAX_LENGTH,
	FLAGS_PER_DAY,
	LISTING_ACCOUNT_DAYS,
	NAME_CHANGES_PER_DAY,
	NEW_WORLDS_PER_HOUR,
} from '../account/limits';
import { RULE_COLUMNS } from './rules';

const groups = RULE_COLUMNS.flat();
const textOf = (id: string, name: string) =>
	groups.find((group) => group.id === id)?.rules.find((rule) => rule.name === name)?.text;

describe('the rules staff read', () => {
	it('state the figures Postgres enforces', () => {
		expect(textOf('listing', 'Wait')).toContain(`${LISTING_ACCOUNT_DAYS} days after signing up`);
		expect(textOf('voting', 'Wait')).toContain('1 day after signing up');
		expect(textOf('flags', 'Report limit')).toContain(`${FLAGS_PER_DAY} reports a day`);
		expect(textOf('flags', 'Reports')).toContain(`up to ${FLAG_NOTE_MAX_LENGTH} characters`);
		expect(textOf('accounts', 'New worlds')).toContain(`${NEW_WORLDS_PER_HOUR} worlds an hour`);
		expect(textOf('accounts', 'Name changes')).toContain(`${NAME_CHANGES_PER_DAY} times a day`);
	});

	it('are each looked up by a name of their own', () => {
		for (const { rules } of groups)
			expect(new Set(rules.map(({ name }) => name)).size).toBe(rules.length);
		expect(new Set(groups.map(({ id }) => id)).size).toBe(groups.length);
	});
});
