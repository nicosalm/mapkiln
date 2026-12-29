// What the server writes into a page's head (PLAN D116). The pages are drawn in the browser, so
// without this a search engine or a chat that unfurls a link reads a head that says nothing.
// Each of the site's public pages is given its own name and summary. The page of a world that is
// not private is given the world's name and its card, and that of one listed in the gallery its
// description and its one address as well. Every other page is given the site's name and tagline.
// A page that is no world's shows the site's picture where its link is pasted. Every page is
// given the script that sets its theme before anything is drawn.
import { SITE } from '@map/shared';
import { createInitialModeExpression } from 'mode-watcher';
import sitePicturePath from '../assets/site/preview.jpg';
import { PUBLIC_PAGE_WORDS, pageTitle, publicPageOf, tabTitle } from '../components/site/site';
import { SERVED } from '../served-head';
import {
	NOTICE_DISMISSED_KEY,
	NOTICE_META,
	PAUSED,
	SIGNUPS_META,
	type SiteStatus,
	USUAL_STATUS,
} from '../site-status';
import { MODE_OPTIONS } from '../theme/mode-options';
import { CARD, cardPicture } from '../worlds/cards';
import { PICTURE_FORMAT } from '../worlds/picture-format';
import type { NamedWorld } from './named-world';

/**
 * Sets the page's theme on its root, from the choice kept in this browser or the system's, before
 * the body is drawn. The pages are drawn in the browser, so until the app's script ran a page
 * stood in the light theme: a white frame on every load in the dark one (PLAN D124).
 */
export const INITIAL_MODE_SCRIPT = `<script>${createInitialModeExpression(MODE_OPTIONS)}</script>`;

/** The most of a world's description its summary carries: about what a search result or a link's preview shows. */
export const SUMMARY_MAX_LENGTH = 200;
export const ELLIPSIS = '...';
/** The scheme a link's preview shows a world's card in. */
const PREVIEW_SCHEME = 'light';

const ESCAPES: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;',
};

/** Text made safe to stand in HTML, as an element's text or an attribute's value. */
export function escapeHtml(text: string): string {
	return text.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character);
}

/** A description on one line, cut at a word where it runs past what a summary carries. */
export function summaryOf(description: string, maxLength = SUMMARY_MAX_LENGTH): string {
	const line = description.replace(/\s+/g, ' ').trim();
	if (line.length <= maxLength) return line;
	const cut = line.slice(0, maxLength - ELLIPSIS.length);
	const atWord = cut.lastIndexOf(' ');
	return `${(atWord > 0 ? cut.slice(0, atWord) : cut).replace(/[\s.,;:!?]+$/, '')}${ELLIPSIS}`;
}

/** What a world is summed up as where its head gives no description of its own. */
function standInSummary(world: NamedWorld): string {
	return world.ownerName
		? `A world by ${world.ownerName}, made in ${SITE.name}.`
		: `A world made in ${SITE.name}.`;
}

const meta = (key: 'name' | 'property', name: string, content: string, served = false) =>
	`<meta ${key}="${name}" content="${escapeHtml(content)}"${served ? ` ${SERVED}` : ''} />`;

/** A picture a link's preview shows. */
interface Picture {
	url: string;
	type: string;
	widthPx: number;
	heightPx: number;
	alt: string;
}

/**
 * The picture a link to the site shows (PLAN D98): a map made in MapKiln, as wide for its height
 * as a preview is drawn, and a JPEG, which every place that unfurls a link shows.
 */
export const SITE_PICTURE = {
	path: sitePicturePath,
	type: 'image/jpeg',
	widthPx: 1200,
	heightPx: 630,
	alt: 'The MapKiln wordmark centered over a softly blurred map in the Canvas style: Caledor and its lakes beside the Ironspear Mountains.',
} as const;

function sitePicture(origin: string): Picture {
	const { path, ...picture } = SITE_PICTURE;
	return { ...picture, url: `${origin}${path}` };
}

/** A preview drawn round its picture, or a small one of words alone. */
const previewOf = (picture: Picture | undefined) => (picture ? 'summary_large_image' : 'summary');

const pictureTags = (picture: Picture | undefined, served: boolean) =>
	picture
		? [
				meta('property', 'og:image', picture.url, served),
				meta('property', 'og:image:type', picture.type, served),
				meta('property', 'og:image:width', String(picture.widthPx), served),
				meta('property', 'og:image:height', String(picture.heightPx), served),
				meta('property', 'og:image:alt', picture.alt, served),
			]
		: [];

/** What a head says of one page alone. */
interface Said {
	title: string;
	/** What heads a link's preview, under the site's name. */
	name: string;
	summary: string;
	/** The page's one address, where a search engine may list it. */
	address?: string;
	picture?: Picture;
}

/** What a page with no words of its own is given: the site, by its name, tagline and picture. */
function siteHead(origin: string): string[] {
	const picture = sitePicture(origin);
	return [
		meta('name', 'description', SITE.tagline),
		meta('property', 'og:site_name', SITE.name),
		meta('property', 'og:type', 'website'),
		meta('property', 'og:title', SITE.name),
		meta('property', 'og:description', SITE.tagline),
		...pictureTags(picture, false),
		meta('name', 'twitter:card', previewOf(picture)),
	];
}

/**
 * What a page says of itself. Each tag is marked as the server's, true of this page alone, so the
 * app takes it out when the page changes under it.
 */
function ownHead({ name, summary, address, picture }: Said): string[] {
	return [
		...(address ? [`<link rel="canonical" href="${escapeHtml(address)}" ${SERVED} />`] : []),
		meta('name', 'description', summary, true),
		meta('property', 'og:site_name', SITE.name, true),
		meta('property', 'og:type', 'website', true),
		...(address ? [meta('property', 'og:url', address, true)] : []),
		meta('property', 'og:title', name, true),
		meta('property', 'og:description', summary, true),
		...pictureTags(picture, true),
		meta('name', 'twitter:card', previewOf(picture), true),
	];
}

/** The title a world's page has, as the page itself names it once the world is open. */
export const worldTitle = (name: string) => tabTitle(name);

/**
 * What a world's page says: the world. One open to its link is given no address of its own,
 * since its page opens nothing without the link's token and is never listed. A world whose card
 * is not drawn yet shows no picture: the site's would pass for its map.
 */
function worldSaid(origin: string, world: NamedWorld): Said {
	const card = cardPicture(world, PREVIEW_SCHEME);
	return {
		title: worldTitle(world.name),
		name: world.name,
		summary: world.description ? summaryOf(world.description) : standInSummary(world),
		address: world.listed ? `${origin}/w/${world.id}` : undefined,
		picture: card
			? {
					url: `${origin}${card}`,
					type: CARD.imageType,
					widthPx: PICTURE_FORMAT.widthPx,
					heightPx: PICTURE_FORMAT.heightPx,
					alt: `Map of ${world.name}`,
				}
			: undefined,
	};
}

/** What one of the site's public pages says; none for any other address. */
function pageSaid(url: URL): Said | undefined {
	const page = publicPageOf(url.pathname);
	return (
		page && {
			title: pageTitle(page),
			...PUBLIC_PAGE_WORDS[page],
			picture: sitePicture(url.origin),
		}
	);
}

/**
 * Marks a page whose notice this browser has put away, before the body is drawn: a page drawn on
 * the server shows the notice, and it would go only as the app woke.
 */
export const NOTICE_DISMISSED_SCRIPT = `<script>try{if(JSON.parse(localStorage.getItem('${NOTICE_DISMISSED_KEY}'))===document.querySelector('meta[name="${NOTICE_META}"]').content)document.documentElement.dataset.noticeDismissed=''}catch{}</script>`;

/** What holds for the whole site, for the app to read (`site-status.ts`). */
const statusTags = ({ notice, signupsPaused }: SiteStatus) => [
	...(notice ? [meta('name', NOTICE_META, notice), NOTICE_DISMISSED_SCRIPT] : []),
	...(signupsPaused ? [meta('name', SIGNUPS_META, PAUSED)] : []),
];

const HEAD_END = '</head>';
const HAS_TITLE = /<title[\s>]/i;

/**
 * The page at `url` with its head written: that of the world it names, its own as a public page,
 * or the site's, what holds for the whole site, what else it asks for (`preloads`), and the
 * script that sets its theme. A title
 * is written only where the page drew none itself, as one drawn on the server does.
 */
export function withHead(
	html: string,
	url: URL,
	world: NamedWorld | undefined,
	preloads: readonly string[] = [],
	status: SiteStatus = USUAL_STATUS,
): string {
	const said = world ? worldSaid(url.origin, world) : pageSaid(url);
	const title = HAS_TITLE.test(html)
		? []
		: [`<title>${escapeHtml(said?.title ?? SITE.name)}</title>`];
	const tags = [
		...title,
		...(said ? ownHead(said) : siteHead(url.origin)),
		...statusTags(status),
		...preloads,
		INITIAL_MODE_SCRIPT,
	];
	// Given as a function, so a `$` in a world's words is not read as a pattern of `replace`.
	return html.replace(HEAD_END, () => `${tags.join('\n')}\n${HEAD_END}`);
}
