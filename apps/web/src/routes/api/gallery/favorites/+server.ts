// The landing page's community favorites, read as the person asking, so each says whether they
// voted for it, and marked with their owners' marks, which the server alone knows (PLAN D91).
import { json } from '@sveltejs/kit';
import { markOf } from '#lib/account/marks.js';
import { FAVORITES, type Favorite } from '#lib/gallery/favorites.js';
import { mostVoted } from '#lib/gallery/gallery.js';
import { isStaff } from '#lib/server/staff.js';
import { requestSupabase } from '#lib/server/supabase.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ cookies }) => {
	const supabase = requestSupabase(cookies);
	const cards = supabase ? await mostVoted(supabase, FAVORITES) : [];
	const favorites: Favorite[] = cards.map((card) => ({
		card,
		mark: markOf(isStaff(card.owner.id)),
	}));
	return json({ favorites }, { headers: { 'cache-control': 'private, no-store' } });
};
