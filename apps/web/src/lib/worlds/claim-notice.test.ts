import { describe, expect, it } from 'vitest';
import { NEW_WORLDS_PER_HOUR } from '../account/limits';
import { claimNotice } from './claim.svelte';

describe('claimNotice', () => {
	it('says nothing when every world moved', () => {
		expect(claimNotice({ failed: 0, atLimit: 0, atRate: 0 }, true)).toBeUndefined();
	});

	// Regression: a claim that failed while signed in went on being told after signing out.
	it('says nothing to someone no longer signed in', () => {
		expect(claimNotice({ failed: 2, atLimit: 0, atRate: 0 }, false)).toBeUndefined();
	});

	it('says the server could not be reached, for one world and for several', () => {
		expect(claimNotice({ failed: 1, atLimit: 0, atRate: 0 }, true)).toBe(
			'A world in this browser is not in your account yet: the server could not be reached.',
		);
		expect(claimNotice({ failed: 3, atLimit: 1, atRate: 1 }, true)).toMatch(
			/^3 worlds in this browser are not in your account yet/,
		);
	});

	it('says the account is full when that is why every world stayed', () => {
		expect(claimNotice({ failed: 2, atLimit: 2, atRate: 0 }, true)).toContain(
			'Move one to the trash to make room.',
		);
	});

	// Regression: past an account's first day a claim is held to the hourly rate, and a refusal
	// there read as a server that could not be reached.
	it('says how many worlds an hour allows when that is why every world stayed', () => {
		expect(claimNotice({ failed: 2, atLimit: 0, atRate: 2 }, true)).toBe(
			`2 worlds in this browser are not in your account yet: an account can make ${NEW_WORLDS_PER_HOUR} worlds an hour. Try again later.`,
		);
	});
});
