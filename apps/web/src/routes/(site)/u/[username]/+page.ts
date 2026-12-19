// The pictures of a profile's worlds, read ahead with the page (PLAN D124).
import { readAhead } from '#lib/read-ahead.js';
import { shownScheme } from '#lib/theme/scheme.js';
import { cardPicture } from '#lib/worlds/cards.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ data }) => {
	const scheme = shownScheme();
	await readAhead(
		Object.values(data.profile.worlds)
			.flat()
			.flatMap((card) => {
				const src = cardPicture(card, scheme);
				return src ? [{ src }] : [];
			}),
	);
	return data;
};
