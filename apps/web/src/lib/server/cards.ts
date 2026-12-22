// A public world's card in R2 (PLAN D101): drawn by the render page in Browser Run and kept with
// the token Postgres gave that drawing, which says which world and as it stood when. It is
// written to R2 before Postgres names it, and the card it replaces goes after; anyone is shown
// it while the world is public.
import type { ColorScheme } from '@map/scene';
import { cardObject } from '@map/sync';
import type { Supabase } from '../supabase/types';
import { CARD, CARD_SCHEMES } from '../worlds/cards';
import type { Blobs } from './thumbnails';

async function removeCard(blobs: Blobs, worldId: string, drawnAtMs: number): Promise<void> {
	await blobs.delete(CARD_SCHEMES.map((scheme) => cardObject(worldId, drawnAtMs, scheme)));
}

/** A drawing Postgres asked for: the world, as it stood when, and the token that keeps its card. */
export interface CardAsked {
	worldId: string;
	token: string;
	askedAtMs: number;
}

/** The drawing of a world's card a live token was given for; none for a token spent, run out or another world's. */
export async function cardAsked(
	supabase: Supabase,
	worldId: string,
	token: string,
): Promise<CardAsked | undefined> {
	const { data, error } = await supabase.rpc('card_asked', { p_token: token });
	const row = (data as { world_id: string; asked_at: string }[] | null)?.[0];
	if (error || row?.world_id !== worldId) return undefined;
	return { worldId, token, askedAtMs: Date.parse(row.asked_at) };
}

/** Spends the token on the card; when the card it replaces was asked for, if any. */
async function keep(
	supabase: Supabase,
	token: string,
): Promise<{ replacedAtMs?: number } | undefined> {
	const { data, error } = await supabase.rpc('keep_card', { p_token: token });
	const row = (data as { replaced_at: string | null }[] | null)?.[0];
	if (error || !row) return undefined;
	return { replacedAtMs: row.replaced_at ? Date.parse(row.replaced_at) : undefined };
}

/** Keeps a card the render page drew; false where a later one was kept meanwhile. */
export async function storeCard(
	blobs: Blobs,
	supabase: Supabase,
	{ worldId, token, askedAtMs }: CardAsked,
	pictures: Record<ColorScheme, Uint8Array>,
): Promise<boolean> {
	await Promise.all(
		CARD_SCHEMES.map((scheme) =>
			blobs.put(cardObject(worldId, askedAtMs, scheme), pictures[scheme], {
				httpMetadata: { contentType: CARD.imageType },
			}),
		),
	);
	const kept = await keep(supabase, token);
	if (!kept) {
		await removeCard(blobs, worldId, askedAtMs);
		return false;
	}
	if (kept.replacedAtMs !== undefined) await removeCard(blobs, worldId, kept.replacedAtMs);
	return true;
}

/** A public world's card in one scheme, and when it was drawn; none for a world not public or not yet drawn. */
export async function readCard(
	blobs: Blobs,
	supabase: Supabase,
	worldId: string,
	scheme: ColorScheme,
): Promise<{ drawnAtMs: number; body: R2ObjectBody } | undefined> {
	const { data, error } = await supabase.rpc('public_card', { p_world_id: worldId });
	if (error || typeof data !== 'string') return undefined;
	const drawnAtMs = Date.parse(data);
	const body = await blobs.get(cardObject(worldId, drawnAtMs, scheme));
	return body ? { drawnAtMs, body } : undefined;
}
