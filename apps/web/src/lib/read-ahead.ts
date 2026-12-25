// Pictures read and decoded before the page that shows them is drawn (PLAN D124). SvelteKit runs a
// page's `load` while the pointer rests on a link to it, and waits for it once the link is
// followed: a load that reads its first screen's pictures ahead has them decoded by the time the
// page appears, so they are drawn with it rather than after it.

/** A picture as an `<img>` asks for it: its source, or its candidates and the width it is drawn at. */
export interface Picture {
	src: string;
	srcset?: string;
	sizes?: string;
}

/** A picture kept at two widths, the larger its fallback, as an `<img>` drawn at `sizes` asks for it. */
export function twoWidths(
	[half, full]: readonly [string, string],
	{ halfPx, widthPx }: { halfPx: number; widthPx: number },
	sizes: string,
): Picture {
	return { src: full, srcset: `${half} ${halfPx}w, ${full} ${widthPx}w`, sizes };
}

/**
 * The longest a followed link waits for its page's pictures, and for what stands below its first
 * screen, while the page before it stays on screen. Past it the page is drawn, and the rest comes
 * as it arrives.
 */
export const PICTURES_WAIT_MS = 200;
/** How long a picture read ahead is held decoded for the page that will show it. */
const HELD_MS = 10_000;

/** The pictures read lately, by what an `<img>` asks for: a load run again reads none of them twice. */
const reads = new Map<string, { image: HTMLImageElement; read: Promise<void> }>();
/** Whether a page is on screen yet: the first page drawn keeps nothing waiting for its pictures. */
let pageShown = false;

/** Says that a page is on screen, so the pages after it wait a little for their pictures. */
export function notePageShown(): void {
	pageShown = true;
}

/** Reads and decodes a picture as an `<img>` with its attributes would: the same candidate, at the same width. */
function decoded(picture: Picture): Promise<void> {
	const key = [picture.src, picture.srcset, picture.sizes].join(' ');
	const known = reads.get(key);
	if (known) return known.read;
	const image = new Image();
	if (picture.sizes) image.sizes = picture.sizes;
	if (picture.srcset) image.srcset = picture.srcset;
	image.src = picture.src;
	const read = image.decode().catch(() => undefined);
	reads.set(key, { image, read });
	setTimeout(() => reads.delete(key), HELD_MS);
	return read;
}

/**
 * Resolves once `read` is over, however it ended, or the wait has run out. Before any page is on screen it resolves at
 * once, with the read on its way: there is no page to keep showing meanwhile, and the first
 * should come as soon as it can.
 */
export function withinWait(
	read: Promise<unknown>,
	waitMs: number = PICTURES_WAIT_MS,
): Promise<void> {
	if (!pageShown) return Promise.resolve();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const waited = new Promise<void>((resolve) => {
		timer = setTimeout(resolve, waitMs);
	});
	const over = () => undefined;
	return Promise.race([read.then(over, over), waited]).finally(() => clearTimeout(timer));
}

/** Reads pictures ahead of the page that shows them, which waits for them as `withinWait` says. */
export function readAhead(
	pictures: readonly Picture[],
	waitMs: number = PICTURES_WAIT_MS,
): Promise<void> {
	return withinWait(Promise.all(pictures.map(decoded)), waitMs);
}
