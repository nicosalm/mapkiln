// A world as its page's head names it (PLAN D116): one listed in the gallery, with what its card
// there shows, or one open to its link, with its name and its card alone. It is read as no one,
// since whoever has the address is given it, and given up on quickly, so a slow database never
// holds up the page.
import type { SupabaseClient } from '@supabase/supabase-js';
import { check } from '../worlds/cloud';

export interface NamedWorld {
	id: string;
	name: string;
	/**
	 * In the gallery, where its page has an address of its own that a search engine may list. A
	 * world open to its link has neither: its address opens nothing without the link's token.
	 */
	listed: boolean;
	description?: string;
	ownerName?: string;
	/** When its card was drawn on the server; none until it has been. */
	cardDrawnAtMs?: number;
}

interface HeadRow {
	name: string;
	description: string | null;
	owner_name: string | null;
	card_drawn_at: string | null;
	listed: boolean;
}

/** How long the page waits to learn what its world is named, before it goes out as a private world's. */
export const LOOKUP_TIMEOUT_MS = 1500;

async function headRow(supabase: SupabaseClient, worldId: string): Promise<HeadRow | undefined> {
	const rows = check<HeadRow[] | null>(await supabase.rpc('world_head', { p_world_id: worldId }));
	return rows?.[0];
}

/** The world as its page's head names it; none for a private world, or where that could not be read in time. */
export async function namedWorld(
	supabase: SupabaseClient | undefined,
	worldId: string,
	timeoutMs = LOOKUP_TIMEOUT_MS,
): Promise<NamedWorld | undefined> {
	if (!supabase) return undefined;
	let stopWaiting = () => {};
	const givenUp = new Promise<undefined>((resolve) => {
		const timer = setTimeout(resolve, timeoutMs);
		stopWaiting = () => clearTimeout(timer);
	});
	try {
		const row = await Promise.race([headRow(supabase, worldId), givenUp]);
		if (!row) return undefined;
		return {
			id: worldId,
			name: row.name,
			listed: row.listed,
			description: row.description || undefined,
			ownerName: row.owner_name ?? undefined,
			cardDrawnAtMs: row.card_drawn_at ? Date.parse(row.card_drawn_at) : undefined,
		};
	} catch {
		return undefined;
	} finally {
		stopWaiting();
	}
}
