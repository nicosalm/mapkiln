import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY_NAME } from './limits';
import type { Account } from './session.svelte';
import { needsName, shownName } from './shown-name';

describe('the name other people see', () => {
	it('is asked for while the account has the starting name or none', () => {
		expect(needsName({ displayName: DEFAULT_DISPLAY_NAME })).toBe(true);
		expect(needsName({})).toBe(true);
		expect(needsName({ displayName: 'Ada Lane' })).toBe(false);
		expect(needsName(undefined)).toBe(false);
	});

	// Regression: an account with no display name showed its email address beside its pointer.
	it('is never the email address', () => {
		const account: Account = { id: 'a', name: 'ada@example.com', email: 'ada@example.com' };
		expect(shownName(account)).not.toContain('@');
		expect(shownName({ ...account, displayName: 'Ada Lane' })).toBe('Ada Lane');
	});
});
