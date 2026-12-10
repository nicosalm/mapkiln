// What the server wrote into the head of the page it served (`server/head.ts`, PLAN D94). The app
// draws every later page itself, so what was true of the first page alone goes when the page
// changes: left in, a world's address would be shared from the gallery's page. Until then the
// title the page was served with stands for a page that has no better one yet, so a world's name
// is not taken down while the world opens.

/** Marks a tag as the server's, true of the page it served alone. */
export const SERVED = 'data-served';

const inBrowser = typeof document !== 'undefined';
const title = inBrowser ? document.title : '';
let onServedPage = inBrowser;

/** The title the page was served with, while it is still that page; none after, or where it had none. */
export function servedTitle(): string | undefined {
	return onServedPage && title ? title : undefined;
}

/** Takes out what the server wrote of the first page, as the page changes. */
export function dropServedHead(): void {
	onServedPage = false;
	for (const tag of document.head.querySelectorAll(`[${SERVED}]`)) tag.remove();
}
