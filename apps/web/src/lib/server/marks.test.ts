import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { ownMarks, worldMarks } from './marks';

/** An account's rows as Postgres gives them to its own session, each running or not by its clock. */
const rows = (held: { product: string | null; running: boolean }[]) =>
	({ rpc: async () => ({ data: held, error: null }) }) as unknown as SupabaseClient;

describe('the marks on one’s own avatar', () => {
	it('are staff where the config names the account, and founder while its row runs', async () => {
		expect(await ownMarks(rows([]), true)).toEqual(['staff']);
		expect(await ownMarks(rows([{ product: 'founder_lifetime', running: true }]), false)).toEqual([
			'founder',
		]);
		expect(await ownMarks(rows([{ product: 'founder_lifetime', running: true }]), true)).toEqual([
			'staff',
			'founder',
		]);
	});

	it('are none once a founder row has stopped running, as a refund ends it', async () => {
		expect(await ownMarks(rows([{ product: 'founder_lifetime', running: false }]), false)).toEqual(
			[],
		);
		expect(await ownMarks(rows([{ product: null, running: true }]), false)).toEqual([]);
	});
});

describe('the marks on the people in a world', () => {
	/** What Postgres gives someone in the world, or its refusal to anyone else. */
	const answering = (rows: { user_id: string; founder: boolean }[] | undefined) =>
		({
			rpc: async () =>
				rows ? { data: rows, error: null } : { data: null, error: { code: '42501' } },
		}) as unknown as SupabaseClient;

	it('show one mark each, staff from the config before founder from Postgres', async () => {
		const staff = (id: string) => id === 'ada';
		const rows = [
			{ user_id: 'ada', founder: true },
			{ user_id: 'bo', founder: true },
			{ user_id: 'cy', founder: false },
		];
		expect(await worldMarks(answering(rows), 'w1', staff)).toEqual([
			{ id: 'ada', mark: 'staff' },
			{ id: 'bo', mark: 'founder' },
			{ id: 'cy' },
		]);
	});

	it('are none for someone Postgres does not let in', async () => {
		expect(await worldMarks(answering(undefined), 'w1', () => true)).toBeUndefined();
	});
});
