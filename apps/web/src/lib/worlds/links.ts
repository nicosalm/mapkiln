// The addresses a world is shared by. Each token rides after `#`, which a browser never sends to
// a server, so it stays out of server logs and Referer headers (DATA_MODEL §7).

export const JOIN_PATH = '/join';
const VIEW_KEY = 'view';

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
