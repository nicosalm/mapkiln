// The landing page's first screen, read ahead with the page (PLAN D124), and its community
// favorites, given as they are being read: the first page drawn waits for neither.
import { EDITOR_FITS } from '#lib/components/landing/landing-editor.js';
import { firstScreenPictures } from '#lib/components/landing/pictures.js';
import { playsByItself } from '#lib/components/landing/recording.js';
import { readFavorites } from '#lib/gallery/favorites.js';
import { readAhead, withinWait } from '#lib/read-ahead.js';
import { shownScheme } from '#lib/theme/scheme.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch }) => {
	const favorites = readFavorites(fetch);
	await Promise.all([
		readAhead(firstScreenPictures(shownScheme(), playsByItself(), matchMedia(EDITOR_FITS).matches)),
		withinWait(favorites),
	]);
	return { favorites };
};
