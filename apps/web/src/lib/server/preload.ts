// What a page asks the browser for along with its first answer, before the page's script has
// said what it needs: its scripts and styles, as SvelteKit asks for them, and the faces its
// first paint is set in. Every page is set in Kiln Sans, the interface as much as a page of the
// site (PLAN D108), and the stylesheet names a face only once it has loaded: drawn first in
// another, a page's text moved when Kiln Sans came (a layout shift of 0.16 on Pricing). And the
// data of a page drawn from an answer of the server, the landing page's first picture, and a
// connection to where a cloud world is looked up.
import { SUPABASE_URL } from '$app/env/public';
import { FIRST_SCREEN_BY_MEDIA } from '../components/landing/pictures';
import { escapeHtml } from './head';

/**
 * The faces a page's first paint is set in: its text, the bar's links and every button, and its
 * headings. The italic is met only in running text, and waits until it is.
 */
const FIRST_PAINT_FACES = ['KilnSans-Regular', 'KilnSans-Medium', 'KilnSans-SemiBold'];

export interface Preloadable {
	type: 'js' | 'css' | 'font' | 'asset';
	path: string;
}

/** Says whether a file a page will use is asked for with its first answer. */
export function preloaded({ type, path }: Preloadable): boolean {
	return (
		type === 'js' ||
		type === 'css' ||
		(type === 'font' && FIRST_PAINT_FACES.some((face) => path.includes(face)))
	);
}

const LANDING_ROUTE = '/(site)';
const WORLD_ROUTE = '/w/[id]';

/**
 * The site's pages drawn from an answer of the server, by route. They are drawn in the browser,
 * which would ask for that answer only once the page's script had come.
 */
export const DRAWN_FROM_DATA = ['/(site)/gallery', '/(site)/u/[username]'];

/**
 * The address SvelteKit's script reads such a page's data from as it opens: a digit for each of
 * its layouts and one for the page, 1 where data is read on the server. It is SvelteKit's to
 * change, and `first-frame.e2e.ts` fails where the script asks for another.
 */
const DATA_FILE = '/__data.json';
const PARTS_PARAM = 'x-sveltekit-invalidated';
const PAGE_ALONE = '001';

function dataPreload(url: URL): string {
	const data = new URL(url);
	data.pathname += DATA_FILE;
	data.searchParams.append(PARTS_PARAM, PAGE_ALONE);
	const address = escapeHtml(data.pathname + data.search);
	return `<link rel="preload" as="fetch" crossorigin href="${address}">`;
}

/** The landing page's first picture, which its script would ask for only once it had come. */
const STILL_PRELOADS = FIRST_SCREEN_BY_MEDIA.map(
	({ src, media }) => `<link rel="preload" as="image" href="${src}" media="${media}">`,
);

/** Where a world kept in the cloud is looked up, connected to while the page's script comes. */
const CLOUD_PRECONNECT = SUPABASE_URL
	? [`<link rel="preconnect" crossorigin href="${escapeHtml(new URL(SUPABASE_URL).origin)}">`]
	: [];

/**
 * What the page at a route asks for along with itself, besides its scripts, styles and faces.
 * `fromCloud` says that the world a page opens is, or may be, one kept in the cloud.
 */
export function preloadTags(
	routeId: string | null,
	url: URL,
	{ fromCloud = false } = {},
): readonly string[] {
	if (routeId === LANDING_ROUTE) return STILL_PRELOADS;
	if (routeId === WORLD_ROUTE) return fromCloud ? CLOUD_PRECONNECT : [];
	return routeId && DRAWN_FROM_DATA.includes(routeId) ? [dataPreload(url)] : [];
}
