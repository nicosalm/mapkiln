// The gallery (PLAN D86): the worlds their owners have listed, as cards, Latest or Popular, for anyone;
// an upvote given or taken back by someone signed in; and the votes on the worlds one lists, which
// are one's karma.

import { photoUrl } from '../account/photo';
import type { Supabase } from '../supabase/types';
import { check, cloudContext } from '../worlds/cloud';

/** By when each world was listed, newest first, or by its votes, most first. */
export const GALLERY_ORDERS = ['latest', 'score'] as const;
export type GalleryOrder = (typeof GALLERY_ORDERS)[number];
export const DEFAULT_GALLERY_ORDER: GalleryOrder = 'latest';

export const GALLERY_ORDER_LABELS: Record<GalleryOrder, string> = {
	latest: 'Latest',
	score: 'Popular',
};

/** Cards to a page: a whole number of rows in two, three and four columns. */
export const GALLERY_PAGE_CARDS = 24;
/**
 * The cards a page's first screen shows, read ahead with it (PLAN D124): three rows of four, as
 * the worlds grid lays them out on a laptop, the third of which its window shows the top of, and
 * more than a phone's or a tablet's holds.
 */
export const FIRST_SCREEN_CARDS = 12;

export interface GalleryCard {
	id: string;
	name: string;
	description?: string;
	listedAtMs: number;
	votes: number;
	/** Its owner, with their username, which their profile is at (D135), and the address of the photo they show, if any (D54). */
	owner: { id: string; name?: string; username?: string; photo?: string };
	/** The person looking has voted for it. */
	voted: boolean;
	/** The person looking is in it, so may not vote for it. */
	member: boolean;
	/** When its card was drawn on the server (PLAN D101); none until it has been. */
	cardDrawnAtMs?: number;
}

export interface CardRow {
	id: string;
	name: string;
	description: string | null;
	listed_at: string;
	votes: number;
	owner_id: string;
	owner_name: string | null;
	owner_photo: string | null;
	voted: boolean;
	member: boolean;
	card_drawn_at: string | null;
	owner_username: string | null;
}

export function toCard(row: CardRow): GalleryCard {
	return {
		id: row.id,
		name: row.name,
		description: row.description || undefined,
		listedAtMs: Date.parse(row.listed_at),
		votes: row.votes,
		owner: {
			id: row.owner_id,
			name: row.owner_name ?? undefined,
			...(row.owner_username ? { username: row.owner_username } : {}),
			...(row.owner_photo ? { photo: photoUrl(row.owner_photo) } : {}),
		},
		voted: row.voted,
		member: row.member,
		cardDrawnAtMs: row.card_drawn_at ? Date.parse(row.card_drawn_at) : undefined,
	};
}

export function isGalleryOrder(value: string | null): value is GalleryOrder {
	return GALLERY_ORDERS.some((order) => order === value);
}

async function galleryCards(
	client: Supabase,
	order: GalleryOrder,
	limit: number,
	offset: number,
): Promise<GalleryCard[]> {
	const rows = check<CardRow[] | null>(
		await client.rpc('gallery', { p_order: order, p_limit: limit, p_offset: offset }),
	);
	return (rows ?? []).map(toCard);
}

/** One page of the gallery, from its first, and whether another follows. */
export async function galleryPage(
	client: Supabase,
	order: GalleryOrder,
	page: number,
): Promise<{ cards: GalleryCard[]; more: boolean }> {
	const cards = await galleryCards(
		client,
		order,
		GALLERY_PAGE_CARDS + 1,
		page * GALLERY_PAGE_CARDS,
	);
	return { cards: cards.slice(0, GALLERY_PAGE_CARDS), more: cards.length > GALLERY_PAGE_CARDS };
}

/** The gallery's most-voted worlds, the first `count` of them. */
export function mostVoted(client: Supabase, count: number): Promise<GalleryCard[]> {
	return galleryCards(client, 'score', count, 0);
}

/** A world of the gallery as its card shows it; none for a world not in it. */
export async function galleryCard(
	client: Supabase,
	worldId: string,
): Promise<GalleryCard | undefined> {
	const rows = check<CardRow[] | null>(await client.rpc('gallery_card', { p_world_id: worldId }));
	const row = rows?.[0];
	return row ? toCard(row) : undefined;
}

/** Gives a vote or takes one back; the world's votes after it. */
export async function voteForWorld(
	client: Supabase,
	worldId: string,
	vote: boolean,
): Promise<number> {
	return check<number>(await client.rpc('vote_for_world', { p_world_id: worldId, p_vote: vote }));
}

/** A card's vote, given or taken back in the page's cloud as the person signed in. */
export function cardVote(worldId: string): (up: boolean) => Promise<number> {
	return async (up) => {
		const client = cloudContext()?.client;
		if (!client) throw new Error('No cloud to vote in');
		return voteForWorld(client, worldId, up);
	};
}

/** The votes on the worlds the person signed in lists. */
export async function myKarma(client: Supabase): Promise<number> {
	return check<number>(await client.rpc('my_karma'));
}
