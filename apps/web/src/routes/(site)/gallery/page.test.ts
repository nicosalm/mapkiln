import { describe, expect, it, vi } from 'vitest';
import { FIRST_SCREEN_CARDS, type GalleryCard } from '#lib/gallery/gallery.js';
import { readAhead } from '#lib/read-ahead.js';
import { cardUrl } from '#lib/worlds/cards.js';
import { load } from './+page';
import type { PageData } from './$types';

vi.mock('#lib/read-ahead.js', () => ({ readAhead: vi.fn(async () => undefined) }));

const card = (at: number, cardDrawnAtMs?: number): GalleryCard => ({
	id: `00000000-0000-4000-8000-${String(at).padStart(12, '0')}`,
	name: `World ${at}`,
	listedAtMs: 0,
	votes: 0,
	owner: { id: 'u1' },
	voted: false,
	member: false,
	cardDrawnAtMs,
});

describe('the gallery’s load', () => {
	it('reads ahead the pictures of its first screen of cards, in the page’s scheme, and gives the cards on', async () => {
		const cards = Array.from({ length: FIRST_SCREEN_CARDS + 2 }, (_, at) =>
			card(at, at === 1 ? undefined : at + 1),
		);
		const data = {
			order: 'latest',
			page: 0,
			more: false,
			cards: cards.map((one) => ({ card: one })),
		};
		const given = await load({ data } as unknown as Parameters<typeof load>[0]);
		expect(given).toBe(data as unknown as PageData);
		const firstScreen = cards
			.slice(0, FIRST_SCREEN_CARDS)
			.filter((one) => one.cardDrawnAtMs !== undefined);
		expect(readAhead).toHaveBeenCalledWith(
			firstScreen.map((one) => ({ src: cardUrl(one.id, one.cardDrawnAtMs ?? 0, 'light') })),
		);
	});
});
