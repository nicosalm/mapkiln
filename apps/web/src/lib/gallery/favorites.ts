// The landing page's community favorites (PLAN D86, D94): the gallery's most-voted listed worlds,
// read on their own. They stand below the page's first screen, so the page is drawn without
// waiting for them, and stands without them where they cannot be read.
import type { Mark } from '../account/marks';
import type { GalleryCard } from './gallery';

export const FAVORITES_PATH = '/api/gallery/favorites';
/** How many favorites the landing page shows: one row of cards. */
export const FAVORITES = 4;

export interface Favorite {
	card: GalleryCard;
	/** Its owner's mark, which the server alone knows (D91). */
	mark?: Mark;
}

/** The favorites as the person asking sees them; none where they could not be read. */
export async function readFavorites(fetch: typeof globalThis.fetch): Promise<Favorite[]> {
	try {
		const answer = await fetch(FAVORITES_PATH);
		if (!answer.ok) return [];
		const { favorites } = (await answer.json()) as { favorites: Favorite[] };
		return favorites;
	} catch {
		return [];
	}
}
