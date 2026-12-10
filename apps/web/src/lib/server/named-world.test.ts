import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { namedWorld } from './named-world';

const ID = '7814eae4-c298-4bfd-8c27-d7aa6067d2c6';
const LISTED = {
	name: 'Holt',
	description: 'Islands in a cold sea.',
	owner_name: 'Ada Lane',
	card_drawn_at: '2026-06-02T12:00:00Z',
	listed: true,
};
const LINKED = {
	name: 'Fen',
	description: null,
	owner_name: null,
	card_drawn_at: null,
	listed: false,
};
const answering = (answer: () => Promise<{ data: unknown; error: { message: string } | null }>) =>
	({ rpc: answer }) as unknown as SupabaseClient;

describe('a world as its page’s head names it', () => {
	it('is read, when listed, with its name, description, owner and card', async () => {
		expect(
			await namedWorld(
				answering(async () => ({ data: [LISTED], error: null })),
				ID,
			),
		).toEqual({
			id: ID,
			name: 'Holt',
			listed: true,
			description: 'Islands in a cold sea.',
			ownerName: 'Ada Lane',
			cardDrawnAtMs: Date.parse('2026-06-02T12:00:00Z'),
		});
	});

	it('is read, when open to its link, by its name alone until its card is drawn', async () => {
		expect(
			await namedWorld(
				answering(async () => ({ data: [LINKED], error: null })),
				ID,
			),
		).toEqual({
			id: ID,
			name: 'Fen',
			listed: false,
			description: undefined,
			ownerName: undefined,
			cardDrawnAtMs: undefined,
		});
	});

	it('is none for a private world, a database that fails, or no project at all', async () => {
		expect(
			await namedWorld(
				answering(async () => ({ data: [], error: null })),
				ID,
			),
		).toBeUndefined();
		expect(
			await namedWorld(
				answering(async () => ({ data: null, error: { message: 'down' } })),
				ID,
			),
		).toBeUndefined();
		expect(await namedWorld(undefined, ID)).toBeUndefined();
	});

	it('is given up on where the database is slow, so the page is not held', async () => {
		const never = answering(() => new Promise(() => undefined));
		const started = performance.now();
		expect(await namedWorld(never, ID, 20)).toBeUndefined();
		expect(performance.now() - started).toBeLessThan(1000);
	});
});
