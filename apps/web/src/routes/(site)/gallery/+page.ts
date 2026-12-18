// The pictures of the gallery's first screen, read ahead with the page (PLAN D124).
import { FIRST_SCREEN_CARDS } from '#lib/gallery/gallery.js';
import { readAhead } from '#lib/read-ahead.js';
import { shownScheme } from '#lib/theme/scheme.js';
import { cardPicture } from '#lib/worlds/cards.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ data }) => {
	const scheme = shownScheme();
	await readAhead(
		data.cards.slice(0, FIRST_SCREEN_CARDS).flatMap(({ card }) => {
			const src = cardPicture(card, scheme);
			return src ? [{ src }] : [];
		}),
	);
	return data;
};
