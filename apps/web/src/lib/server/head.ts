// What the server writes into a page's head (PLAN D94). The pages are drawn in the browser, so
// without this a search engine or a chat that unfurls a link reads a head that says nothing.
// Every page is given the site's name and tagline; the page of a world listed in the gallery is
// given the world's own name, summary and picture, and its one address.
import { SITE } from '@map/shared';
import { SERVED } from '../served-head';
import { CARD, cardUrl } from '../worlds/cards';
import { PREVIEW } from '../worlds/preview';
import type { ListedWorld } from './listed-world';

/** The most of a world's description its summary carries: about what a search result or a link's preview shows. */
export const SUMMARY_MAX_LENGTH = 200;
const ELLIPSIS = '…';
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

/** What a listed world with no description of its own is summed up as. */
function standInSummary(world: ListedWorld): string {
	return world.ownerName
		? `A world by ${world.ownerName}, made in ${SITE.name}.`
		: `A world made in ${SITE.name}.`;
}

const meta = (key: 'name' | 'property', name: string, content: string, served = false) =>
	`<meta ${key}="${name}" content="${escapeHtml(content)}"${served ? ` ${SERVED}` : ''} />`;

/** What every page's head says: the site, by its name and tagline. */
function siteHead(): string[] {
	return [
		meta('name', 'description', SITE.tagline),
		meta('property', 'og:site_name', SITE.name),
		meta('property', 'og:type', 'website'),
		meta('property', 'og:title', SITE.name),
		meta('property', 'og:description', SITE.tagline),
		meta('name', 'twitter:card', 'summary'),
	];
}

/**
 * What a listed world's page says: the world. Each tag is marked as the server's, true of this
 * page alone, so the app takes it out when the page changes under it.
 */
function worldHead(origin: string, world: ListedWorld): string[] {
	const address = `${origin}/w/${world.id}`;
	const summary = world.description ? summaryOf(world.description) : standInSummary(world);
	const picture =
		world.cardDrawnAtMs === undefined
			? undefined
			: `${origin}${cardUrl(world.id, world.cardDrawnAtMs, PREVIEW_SCHEME)}`;
	return [
		`<link rel="canonical" href="${escapeHtml(address)}" ${SERVED} />`,
		meta('name', 'description', summary, true),
		meta('property', 'og:site_name', SITE.name, true),
		meta('property', 'og:type', 'website', true),
		meta('property', 'og:url', address, true),
		meta('property', 'og:title', world.name, true),
		meta('property', 'og:description', summary, true),
		...(picture
			? [
					meta('property', 'og:image', picture, true),
					meta('property', 'og:image:type', CARD.imageType, true),
					meta('property', 'og:image:width', String(PREVIEW.widthPx), true),
					meta('property', 'og:image:height', String(PREVIEW.heightPx), true),
					meta('property', 'og:image:alt', `Map of ${world.name}`, true),
				]
			: []),
		meta('name', 'twitter:card', picture ? 'summary_large_image' : 'summary', true),
	];
}

/** The title a listed world's page has, as the page itself names it once the world is open. */
export const worldTitle = (name: string) => `${name} · ${SITE.name}`;

const HEAD_END = '</head>';
const HAS_TITLE = /<title[\s>]/i;

/**
 * The page with its head written: a listed world's, or the site's. A title is written only where
 * the page drew none itself, as one drawn on the server does.
 */
export function withHead(html: string, origin: string, world: ListedWorld | undefined): string {
	const title = HAS_TITLE.test(html)
		? []
		: [`<title>${escapeHtml(world ? worldTitle(world.name) : SITE.name)}</title>`];
	const tags = [...title, ...(world ? worldHead(origin, world) : siteHead())];
	return html.replace(HEAD_END, `${tags.join('\n')}\n${HEAD_END}`);
}
