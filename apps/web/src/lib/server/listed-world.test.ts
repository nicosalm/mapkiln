import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { listedWorld } from './listed-world';

const ID = '7814eae4-c298-4bfd-8c27-d7aa6067d2c6';
const ROW = {
	id: ID,
	name: 'Holt',
	description: 'Islands in a cold sea.',
	listed_at: '2026-06-01T12:00:00Z',
	votes: 3,
	owner_id: 'u1',
	owner_name: 'Ada Lane',
	founder: false,
	voted: false,
	member: false,
	card_drawn_at: '2026-06-02T12:00:00Z',
};
const answering = (answer: () => Promise<{ data: unknown; error: { message: string } | null }>) =>
	({ rpc: answer }) as unknown as SupabaseClient;

describe('a world as the gallery lists it, for its page’s head', () => {
	it('is read with its name, description, owner and card', async () => {
		expect(
			await listedWorld(
				answering(async () => ({ data: [ROW], error: null })),
				ID,
			),
		).toEqual({
			id: ID,
			name: 'Holt',
			description: 'Islands in a cold sea.',
			ownerName: 'Ada Lane',
			cardDrawnAtMs: Date.parse('2026-06-02T12:00:00Z'),
		});
	});

	it('is none for a world not listed, a database that fails, or no project at all', async () => {
		expect(
			await listedWorld(
				answering(async () => ({ data: [], error: null })),
				ID,
			),
		).toBeUndefined();
		expect(
			await listedWorld(
				answering(async () => ({ data: null, error: { message: 'down' } })),
				ID,
			),
		).toBeUndefined();
		expect(await listedWorld(undefined, ID)).toBeUndefined();
	});

	it('is given up on where the database is slow, so the page is not held', async () => {
		const never = answering(() => new Promise(() => undefined));
		const started = performance.now();
		expect(await listedWorld(never, ID, 20)).toBeUndefined();
		expect(performance.now() - started).toBeLessThan(1000);
	});
});
