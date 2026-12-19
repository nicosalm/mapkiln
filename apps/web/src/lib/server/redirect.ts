// An address of the site that leads elsewhere: the changelog, the Discord. A link printed or posted
// once keeps working when what it leads to moves, since only the site says where it goes.

/** For good: the browser may remember where it leads. */
export const MOVED_PERMANENTLY = 308;
/** For now: asked again each time, so a new destination reaches everyone at once. */
export const MOVED_FOR_NOW = 307;

export function movedTo(location: string, status: number): Response {
	return new Response(null, { status, headers: { location } });
}
