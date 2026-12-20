// The landing page's first screen, read ahead with the page (PLAN D124).
import { EDITOR_FITS } from '#lib/components/landing/landing-editor.js';
import { firstScreenPictures } from '#lib/components/landing/pictures.js';
import { playsByItself } from '#lib/components/landing/recording.js';
import { readAhead } from '#lib/read-ahead.js';
import { shownScheme } from '#lib/theme/scheme.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ data }) => {
	await readAhead(
		firstScreenPictures(shownScheme(), playsByItself(), matchMedia(EDITOR_FITS).matches),
	);
	return data;
};
