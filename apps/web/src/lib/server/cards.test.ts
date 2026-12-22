import { cardObject } from '@map/sync';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { cardAsked, readCard, storeCard } from './cards';
import type { Blobs } from './thumbnails';

const WORLD = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const ASKED_AT = '2026-12-04T03:10:51.864503+00:00';
const ASKED_MS = Date.parse(ASKED_AT);
const REPLACED_AT = '2026-12-03T10:00:00+00:00';
const webp = (text: string) => new TextEncoder().encode(`RIFF\0\0\0\0WEBP${text}`);
const ASKED = { worldId: WORLD, token: 'token', askedAtMs: ASKED_MS };
const pictures = { light: webp('by day'), dark: webp('by night') };

function memoryBlobs(): Blobs & { data: Map<string, string> } {
	const data = new Map<string, string>();
	return {
		data,
		put: (async (key: string, value: Uint8Array) => {
			data.set(key, new TextDecoder().decode(value));
		}) as unknown as Blobs['put'],
		get: (async (key: string) =>
			data.has(key) ? { body: data.get(key) } : null) as unknown as Blobs['get'],
		delete: (async (keys: string | string[]) => {
			for (const key of [keys].flat()) data.delete(key);
		}) as unknown as Blobs['delete'],
	};
}

/**
 * Postgres as the render page finds it: which world a token asks a card of, and what keeping it
 * answers. `kept` notes what R2 held when the token was spent.
 */
function postgres(
	asked: { world_id: string; asked_at: string } | undefined,
	keep: { replaced_at: string | null } | 'refused',
	blobs: { data: Map<string, string> },
) {
	const kept: string[][] = [];
	const rpc = async (name: string) => {
		if (name === 'card_asked') return { data: asked ? [asked] : [], error: null };
		if (name === 'keep_card') {
			kept.push([...blobs.data.keys()]);
			return keep === 'refused'
				? { data: null, error: { message: 'that world takes no card now' } }
				: {
						data: [{ world_id: asked?.world_id, drawn_at: asked?.asked_at, ...keep }],
						error: null,
					};
		}
		if (name === 'public_card') return { data: asked?.asked_at ?? null, error: null };
		throw new Error(`unexpected ${name}`);
	};
	return { client: { rpc } as unknown as SupabaseClient, kept };
}

describe('a public world’s card', () => {
	it('is in R2 before its token is spent, and the card it replaces goes after', async () => {
		const blobs = memoryBlobs();
		const replaced = cardObject(WORLD, Date.parse(REPLACED_AT), 'light');
		blobs.data.set(replaced, 'the card before');
		const { client, kept } = postgres(
			{ world_id: WORLD, asked_at: ASKED_AT },
			{ replaced_at: REPLACED_AT },
			blobs,
		);
		expect(await storeCard(blobs, client, ASKED, pictures)).toBe(true);
		expect(kept[0]).toContain(cardObject(WORLD, ASKED_MS, 'dark'));
		expect(blobs.data.has(replaced)).toBe(false);
		const shown = await readCard(blobs, client, WORLD, 'dark');
		expect(shown?.drawnAtMs).toBe(ASKED_MS);
		expect(shown?.body.body).toContain('by night');
	});

	it('leaves nothing in R2 when a later card was kept meanwhile', async () => {
		const blobs = memoryBlobs();
		const { client } = postgres({ world_id: WORLD, asked_at: ASKED_AT }, 'refused', blobs);
		expect(await storeCard(blobs, client, ASKED, pictures)).toBe(false);
		expect(blobs.data.size).toBe(0);
	});

	it('is asked for by a live token of that world, and by no token spent, run out or another world’s', async () => {
		const askedFor = (asked: { world_id: string; asked_at: string } | undefined) =>
			cardAsked(postgres(asked, { replaced_at: null }, memoryBlobs()).client, WORLD, 'token');
		expect(await askedFor({ world_id: WORLD, asked_at: ASKED_AT })).toEqual(ASKED);
		expect(await askedFor(undefined)).toBeUndefined();
		expect(await askedFor({ world_id: OTHER, asked_at: ASKED_AT })).toBeUndefined();
	});
});
