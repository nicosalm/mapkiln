// What a search engine may list (PLAN D94): the pages the sitemap names, at the site's own
// address, and nothing else. Those are the site's public pages and the page of a world while it
// is listed in the gallery. Every other answer says it is not to be listed: a world open to its
// link, a private one, a person's own pages, every route, and every answer given at another
// address, as a preview deployment's is.
import { SITE } from '@map/shared';
import { PUBLIC_PAGES } from '../components/site/site';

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

const withoutTrailingSlash = (pathname: string) =>
	pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;

/** Whether the answer given at `url` may be listed; `listedWorld` says its page is that of a world in the gallery. */
export function mayBeListed(url: URL, listedWorld: boolean): boolean {
	if (!onSite(url)) return false;
	return listedWorld || PUBLIC_PAGES.some((page) => page === withoutTrailingSlash(url.pathname));
}
