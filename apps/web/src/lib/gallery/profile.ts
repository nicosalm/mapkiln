// A person's profile (PLAN D135), open to anyone at their username: who they are, when they
// joined, their karma, whether they are a Supporter, and their listed worlds most voted and most
// recently listed.
import { z } from 'zod';
import { photoUrl } from '../account/photo';
import type { Supabase } from '../supabase/types';
import { check } from '../worlds/cloud';
import { type CardRow, type GalleryCard, type GalleryOrder, toCard } from './gallery';
import { GALLERY_PARAMS } from './pages';

/** Where profiles are, each at its username under it. */
export const PROFILE_PATH = '/u';
/** The most worlds a profile shows: as many as Postgres gives at once (`private.gallery_page_max()`), which is more than a plan holds. */
export const PROFILE_CARDS = 60;
/** A profile opens on its most voted worlds. */
export const DEFAULT_PROFILE_ORDER: GalleryOrder = 'score';

/** The address of a profile, its worlds in the order given, which is left out where it is the usual one. */
export function profileHref(username: string, order: GalleryOrder = DEFAULT_PROFILE_ORDER): string {
	const path = `${PROFILE_PATH}/${username}`;
	return order === DEFAULT_PROFILE_ORDER ? path : `${path}?${GALLERY_PARAMS.order}=${order}`;
}

export interface Profile {
	id: string;
	name?: string;
	username: string;
	photo?: string;
	bio?: string;
	website?: string;
	memberSinceMs: number;
	karma: number;
	/** What earns its badges beside its karma (PLAN D135). */
	listedCount: number;
	bestVotes: number;
	coeditors: number;
	supporter: boolean;
	worlds: Record<GalleryOrder, GalleryCard[]>;
}

const CardRowSchema = z.object({
	id: z.string(),
	name: z.string(),
	description: z.string().nullable(),
	listed_at: z.string(),
	votes: z.number(),
	owner_id: z.string(),
	owner_name: z.string().nullable(),
	owner_photo: z.string().nullable(),
	voted: z.boolean(),
	member: z.boolean(),
	card_drawn_at: z.string().nullable(),
	owner_username: z.string().nullable(),
}) satisfies z.ZodType<CardRow>;

const ProfileSchema = z
	.object({
		id: z.string(),
		displayName: z.string().nullable(),
		username: z.string(),
		photo: z.string().nullable(),
		bio: z.string().nullable(),
		website: z.string().nullable(),
		memberSince: z.string(),
		karma: z.number(),
		listedCount: z.number(),
		bestVotes: z.number(),
		coeditors: z.number(),
		supporter: z.boolean(),
		popular: z.array(CardRowSchema),
		latest: z.array(CardRowSchema),
	})
	.nullable();

/** The profile at a username; none for a username no one holds, or a suspended account's. */
export async function profileOf(client: Supabase, username: string): Promise<Profile | undefined> {
	const row = ProfileSchema.parse(
		check(await client.rpc('profile', { p_username: username, p_cards: PROFILE_CARDS })),
	);
	if (!row) return undefined;
	return {
		id: row.id,
		name: row.displayName ?? undefined,
		username: row.username,
		...(row.photo ? { photo: photoUrl(row.photo) } : {}),
		...(row.bio ? { bio: row.bio } : {}),
		...(row.website ? { website: row.website } : {}),
		memberSinceMs: Date.parse(row.memberSince),
		karma: row.karma,
		listedCount: row.listedCount,
		bestVotes: row.bestVotes,
		coeditors: row.coeditors,
		supporter: row.supporter,
		worlds: { score: row.popular.map(toCard), latest: row.latest.map(toCard) },
	};
}

/** A website as its link reads: its address without the scheme, `www.` or a closing slash. */
export function websiteLabel(website: string): string {
	return website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
}

/** The month and year an account joined. */
export function monthJoined(ms: number): string {
	return new Date(ms).toLocaleDateString('en-US', {
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC',
	});
}
