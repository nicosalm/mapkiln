import { describe, expect, it, vi } from 'vitest';
import type { Supabase } from '../supabase/types';
import { FAVORITES, FAVORITES_PATH, readFavorites } from './favorites';
import { mostVoted } from './gallery';

const favorite = { card: { id: 'w1', name: 'Aldria' }, mark: 'staff' };
const answering = (answer: Response) => vi.fn(async () => answer);

describe('the community favorites', () => {
	it('are read from their own address', async () => {
		const fetch = answering(Response.json({ favorites: [favorite] }));
		expect(await readFavorites(fetch)).toEqual([favorite]);
		expect(fetch).toHaveBeenCalledWith(FAVORITES_PATH);
	});

	it('are none where they cannot be read, so the page stands without them', async () => {
		expect(await readFavorites(answering(new Response(null, { status: 500 })))).toEqual([]);
		expect(await readFavorites(answering(new Response('not JSON')))).toEqual([]);
		expect(await readFavorites(() => Promise.reject(new TypeError('offline')))).toEqual([]);
	});

	it('ask the database for as many cards as are shown, by votes', async () => {
		const rpc = vi.fn(async () => ({ data: [], error: null }));
		await mostVoted({ rpc } as unknown as Supabase, FAVORITES);
		expect(rpc).toHaveBeenCalledWith('gallery', {
			p_order: 'score',
			p_limit: FAVORITES,
			p_offset: 0,
		});
	});
});
