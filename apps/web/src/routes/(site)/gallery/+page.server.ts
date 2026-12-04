// The gallery's cards, read on the server as the person asking (PLAN D86), so each says whether
// they voted for it, and marked here with their owners' marks: staff is known to the server alone
// (D91).
import { markOf } from '#lib/account/marks.js';
import { DEFAULT_GALLERY_ORDER, galleryPage, isGalleryOrder } from '#lib/gallery/gallery.js';
import { GALLERY_PARAMS } from '#lib/gallery/pages.js';
import { pageIndexOf } from '#lib/paging.js';
import { isStaff } from '#lib/server/staff.js';
import { requestSupabase } from '#lib/server/supabase.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, url }) => {
	const asked = url.searchParams.get(GALLERY_PARAMS.order);
	const order = isGalleryOrder(asked) ? asked : DEFAULT_GALLERY_ORDER;
	const page = pageIndexOf(url.searchParams.get(GALLERY_PARAMS.page));
	const supabase = requestSupabase(cookies);
	const { cards, more } = supabase
		? await galleryPage(supabase, order, page)
		: { cards: [], more: false };
	return {
		order,
		page,
		more,
		cards: cards.map((card) => ({ card, mark: markOf(isStaff(card.owner.id), card.founder) })),
	};
};
