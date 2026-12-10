// A world listed in the gallery, as its page's head names it (PLAN D94): read as no one, since
// anyone may read it, and given up on quickly, so a slow database never holds up the page.
import type { SupabaseClient } from '@supabase/supabase-js';
import { galleryCard } from '../gallery/gallery';

export interface ListedWorld {
	id: string;
	name: string;
	description?: string;
	ownerName?: string;
	/** When its card was drawn on the server; none until it has been. */
	cardDrawnAtMs?: number;
}

/** How long the page waits to learn whether its world is listed, before it goes out as any other world's. */
export const LOOKUP_TIMEOUT_MS = 1500;

/** The world as the gallery lists it; none for a world not listed, or where that could not be read in time. */
export async function listedWorld(
	supabase: SupabaseClient | undefined,
	worldId: string,
	timeoutMs = LOOKUP_TIMEOUT_MS,
): Promise<ListedWorld | undefined> {
	if (!supabase) return undefined;
	let stopWaiting = () => {};
	const givenUp = new Promise<undefined>((resolve) => {
		const timer = setTimeout(resolve, timeoutMs);
		stopWaiting = () => clearTimeout(timer);
	});
	try {
		const card = await Promise.race([galleryCard(supabase, worldId), givenUp]);
		if (!card) return undefined;
		return {
			id: card.id,
			name: card.name,
			description: card.description,
			ownerName: card.owner.name,
			cardDrawnAtMs: card.cardDrawnAtMs,
		};
	} catch {
		return undefined;
	} finally {
		stopWaiting();
	}
}
