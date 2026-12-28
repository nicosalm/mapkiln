import { describe, expect, it, vi } from 'vitest';
import type { Supabase } from '../supabase/types';
import { monthJoined, PROFILE_CARDS, profileHref, profileOf, websiteLabel } from './profile';

const card = (name: string, votes: number) => ({
	id: `id-${name}`,
	name,
	description: null,
	listed_at: '2026-12-10T12:00:00Z',
	votes,
	owner_id: 'u1',
	owner_name: 'Ada Lane',
	owner_photo: null,
	voted: false,
	member: false,
	card_drawn_at: null,
	owner_username: 'ada_lane',
});

const ROW = {
	id: 'u1',
	displayName: 'Ada Lane',
	username: 'ada_lane',
	photo: 'avatars/u1/abcdefghijklmnopqrstuv.webp',
	bio: 'Maps of cold seas.',
	website: 'https://ada.example/maps',
	memberSince: '2026-12-03T23:30:00Z',
	karma: 12,
	listedCount: 2,
	bestVotes: 9,
	coeditors: 1,
	supporter: true,
	popular: [card('Holt', 9), card('Fen', 3)],
	latest: [card('Fen', 3)],
};

function answering(data: unknown, error: unknown = null) {
	const rpc = vi.fn(async () => ({ data, error }));
	return { client: { rpc } as unknown as Supabase, rpc };
}

describe('a profile', () => {
	it('is asked for by username, with as many worlds of each order as it shows', async () => {
		const { client, rpc } = answering(ROW);
		await profileOf(client, 'ada_lane');
		expect(rpc).toHaveBeenCalledWith('profile', { p_username: 'ada_lane', p_cards: PROFILE_CARDS });
	});

	it('reads as the page shows it: the photo at its address, the worlds as gallery cards in each order', async () => {
		const profile = await profileOf(answering(ROW).client, 'ada_lane');
		expect(profile).toMatchObject({
			id: 'u1',
			name: 'Ada Lane',
			username: 'ada_lane',
			photo: '/api/avatars/u1/abcdefghijklmnopqrstuv.webp',
			bio: 'Maps of cold seas.',
			website: 'https://ada.example/maps',
			memberSinceMs: Date.parse('2026-12-03T23:30:00Z'),
			karma: 12,
			listedCount: 2,
			bestVotes: 9,
			coeditors: 1,
			supporter: true,
		});
		expect(profile?.worlds.score.map((world) => [world.name, world.votes])).toEqual([
			['Holt', 9],
			['Fen', 3],
		]);
		expect(profile?.worlds.latest.map((world) => world.name)).toEqual(['Fen']);
	});

	it('has no name, photo, bio or website where the account shows none', async () => {
		const profile = await profileOf(
			answering({ ...ROW, displayName: null, photo: null, bio: null, website: null }).client,
			'ada_lane',
		);
		expect(profile?.name).toBeUndefined();
		for (const part of ['photo', 'bio', 'website']) expect(profile).not.toHaveProperty(part);
	});

	it('is none for a username no one holds', async () => {
		expect(await profileOf(answering(null).client, 'no_one')).toBeUndefined();
	});

	it('fails on an answer of another shape, and on an error', async () => {
		await expect(profileOf(answering({ id: 'u1' }).client, 'ada_lane')).rejects.toThrow();
		await expect(
			profileOf(answering(null, { message: 'down' }).client, 'ada_lane'),
		).rejects.toThrow('down');
	});

	it('shows a website as its address, without the scheme, www. or a closing slash', () => {
		expect(websiteLabel('https://www.ada.example/')).toBe('ada.example');
		expect(websiteLabel('http://ada.example/maps')).toBe('ada.example/maps');
	});

	it('is at its username', () => {
		expect(profileHref('ada_lane')).toBe('/u/ada_lane');
		expect(profileHref('ada_lane', 'score')).toBe('/u/ada_lane');
		expect(profileHref('ada_lane', 'latest')).toBe('/u/ada_lane?order=latest');
	});

	it('gives the month an account joined in UTC, wherever the page is read', () => {
		expect(monthJoined(Date.parse('2026-12-31T23:30:00Z'))).toBe('December 2026');
	});
});
