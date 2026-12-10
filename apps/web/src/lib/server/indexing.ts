// What a search engine may list (PLAN D116): the pages the sitemap names, at the site's own
// address, and nothing else. Those are the site's public pages and the page of a world while it
// is listed in the gallery. Every other answer says it is not to be listed: a world open to its
// link, though its head names it, a private one, a person's own pages, every route, and every
// answer given at another address, as a preview deployment's is.
import { SITE } from '@map/shared';
import { publicPageOf } from '../components/site/site';
import type { NamedWorld } from './named-world';

/** What an answer kept out of search carries: read by a crawler that was let fetch it. */
export const NOT_LISTED = { 'x-robots-tag': 'noindex' } as const;

const WORLD_PAGE = /^\/w\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;

/** The world a page's address is the page of; none for any other address. */
export function worldPageOf(pathname: string): string | undefined {
	return WORLD_PAGE.exec(pathname)?.[1]?.toLowerCase();
}

/** Whether the address is the site's own, where alone anything is listed. */
export function onSite(url: URL): boolean {
	return url.origin === SITE.url;
}

/** Whether the answer given at `url` may be listed; `world` is the world its page names, if it names one. */
export function mayBeListed(url: URL, world?: Pick<NamedWorld, 'listed'>): boolean {
	if (!onSite(url)) return false;
	return world?.listed === true || publicPageOf(url.pathname) !== undefined;
}
