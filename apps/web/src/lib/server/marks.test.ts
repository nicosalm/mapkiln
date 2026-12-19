import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { ownMarks, worldMarks } from './marks';

describe('the marks on one’s own avatar', () => {
	it('are staff where the config names the account, and none otherwise', () => {
		expect(ownMarks(true)).toEqual(['staff']);
		expect(ownMarks(false)).toEqual([]);
	});
});

describe('the marks on the people in a world', () => {
	/** What Postgres gives someone in the world, or its refusal to anyone else. */
	const answering = (rows: { user_id: string }[] | undefined) =>
		({
			rpc: async () =>
				rows ? { data: rows, error: null } : { data: null, error: { code: '42501' } },
		}) as unknown as SupabaseClient;

	it('mark those the config names as staff', async () => {
		const staff = (id: string) => id === 'ada';
		expect(
			await worldMarks(answering([{ user_id: 'ada' }, { user_id: 'bo' }]), 'w1', staff),
		).toEqual([{ id: 'ada', mark: 'staff' }, { id: 'bo' }]);
	});

	it('are none for someone Postgres does not let in', async () => {
		expect(await worldMarks(answering(undefined), 'w1', () => true)).toBeUndefined();
	});
});
