// What a page opens, kept only while the page is there: what arrives after it has gone is closed,
// or it would stay open with no one to close it, its room still showing the person in the world.

export interface PageOpening<T> {
	/** What was opened; nothing where the page went before it arrived. */
	readonly opened: Promise<T | undefined>;
	/** Says the page has gone: what arrives from now on is closed, not given. */
	leave(): void;
}

export function openForPage<T>(opening: Promise<T>, close: (late: T) => void): PageOpening<T> {
	let gone = false;
	return {
		opened: opening.then((arrived) => {
			if (!gone) return arrived;
			close(arrived);
			return undefined;
		}),
		leave: () => {
			gone = true;
		},
	};
}
