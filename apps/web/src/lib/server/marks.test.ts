import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { ownMarks, worldMarks } from './marks';

const NOW = Date.parse('2026-12-03T12:00:00Z');

/** An account's founder rows, as its own session reads them. */
const rows = (founder: { starts_at: string; ends_at: string | null }[]) =>
	({
		from: () => ({ select: () => ({ eq: async () => ({ data: founder, error: null }) }) }),
	}) as unknown as SupabaseClient;

describe('the marks on one’s own avatar', () => {
	it('are staff where the config names the account, and founder while its row runs', async () => {
		expect(await ownMarks(rows([]), true, NOW)).toEqual(['staff']);
		expect(
			await ownMarks(rows([{ starts_at: '2026-12-01T00:00:00Z', ends_at: null }]), false, NOW),
		).toEqual(['founder']);
		expect(
			await ownMarks(rows([{ starts_at: '2026-12-01T00:00:00Z', ends_at: null }]), true, NOW),
		).toEqual(['staff', 'founder']);
	});

	it('are none once a founder row has ended, as a refund ends it', async () => {
		expect(
			await ownMarks(
				rows([{ starts_at: '2026-12-01T00:00:00Z', ends_at: '2026-12-02T00:00:00Z' }]),
				false,
				NOW,
			),
		).toEqual([]);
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
