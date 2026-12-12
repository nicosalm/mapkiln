// What a page asks the browser for along with its first answer, before the page's script has
// said what it needs: its scripts and styles, as SvelteKit asks for them, and on the site's
// pages the faces their first paint is set in. A page of the site is set in Kiln Sans, which the
// stylesheet names only once it has loaded: drawn first in another face, the page's text moved
// when Kiln Sans came (a layout shift of 0.16 on Pricing).

/** The group every page of the public site is routed in. */
const SITE_ROUTES = '/(site)';
/** The faces a site page's first paint is set in: its text, and its headings. */
const FIRST_PAINT_FACES = ['KilnSans-Regular', 'KilnSans-SemiBold'];

export interface Preloadable {
	type: 'js' | 'css' | 'font' | 'asset';
	path: string;
}

/** Says, for a page of a route, whether a file it will use is asked for with its first answer. */
export function preloadedFor(routeId: string | null): (file: Preloadable) => boolean {
	const sitePage = routeId?.startsWith(SITE_ROUTES) ?? false;
	return ({ type, path }) =>
		type === 'js' ||
		type === 'css' ||
		(sitePage && type === 'font' && FIRST_PAINT_FACES.some((face) => path.includes(face)));
}
