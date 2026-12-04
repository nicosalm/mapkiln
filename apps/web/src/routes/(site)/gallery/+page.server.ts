// The gallery's cards, read on the server as the person asking (PLAN D86), so each says whether
// they voted for it, and marked here with their owners' marks: staff is known to the server alone
// (D91).
import { type Mark, shownMark } from '#lib/account/marks.js';
import { DEFAULT_GALLERY_ORDER, galleryPage, isGalleryOrder } from '#lib/gallery/gallery.js';
import { GALLERY_PARAMS, pageIndexOf } from '#lib/gallery/pages.js';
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
		cards: cards.map((card) => {
			const marks: Mark[] = [];
			if (isStaff(card.owner.id)) marks.push('staff');
			if (card.founder) marks.push('founder');
			return { card, mark: shownMark(marks) };
		}),
	};
};
