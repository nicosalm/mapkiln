// The landing page's community favorites (PLAN D86, D94): the gallery's most-voted listed worlds,
// read on the server as the person asking, so each says whether they voted for it, and marked
// with their owners' marks, which the server alone knows (D91).
import { markOf } from '#lib/account/marks.js';
import { galleryPage } from '#lib/gallery/gallery.js';
import { isStaff } from '#lib/server/staff.js';
import { requestSupabase } from '#lib/server/supabase.js';
import type { PageServerLoad } from './$types';

/** How many favorites the landing page shows: one row of cards. */
const FAVORITES = 4;

export const load: PageServerLoad = async ({ cookies }) => {
	const supabase = requestSupabase(cookies);
	const { cards } = supabase ? await galleryPage(supabase, 'score', 0) : { cards: [] };
	return {
		favorites: cards
			.slice(0, FAVORITES)
			.map((card) => ({ card, mark: markOf(isStaff(card.owner.id)) })),
	};
};
