// The addresses a world is shared by. Each token rides after `#`, which a browser never sends to
// a server, so it stays out of server logs and Referer headers (DATA_MODEL §7).

import { SITE } from '@map/shared';

export const JOIN_PATH = '/join';
const VIEW_KEY = 'view';

const WORLD_ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const WORLD_PAGE = new RegExp(`^/w/(${WORLD_ID})/?$`, 'i');
const BARE_ID = new RegExp(`^${WORLD_ID}$`, 'i');

/** The world a page's path is the page of; none for any other path. */
export function worldPageOf(pathname: string): string | undefined {
	return WORLD_PAGE.exec(pathname)?.[1]?.toLowerCase();
}

/** The world an address someone pasted names: a link to it, its page's path, or its id alone. */
export function worldNamedBy(address: string): string | undefined {
	const text = address.trim();
	if (BARE_ID.test(text)) return text.toLowerCase();
	return URL.canParse(text, SITE.url) ? worldPageOf(new URL(text, SITE.url).pathname) : undefined;
}

/** A world's own address: a listed world opens there to view, for anyone (PLAN D86). */
export function worldLink(origin: string, worldId: string): string {
	return `${origin}/w/${worldId}`;
}

/** A world's public link: it opens the world to view, for anyone. */
export function viewLink(origin: string, worldId: string, token: string): string {
	return `${origin}/w/${worldId}#${VIEW_KEY}=${token}`;
}

/** An invite link: whoever signs in with it joins the world in its role. */
export function joinLink(origin: string, token: string): string {
	return `${origin}${JOIN_PATH}#${token}`;
}

/** The public link's token from a world's address, if it was opened by one. */
export function viewTokenOf(hash: string): string | undefined {
	const token = new URLSearchParams(hash.replace(/^#/, '')).get(VIEW_KEY);
	return token || undefined;
}

/** The invite token from the join page's address. */
export function joinTokenOf(hash: string): string | undefined {
	const token = hash.replace(/^#/, '');
	return token || undefined;
}
