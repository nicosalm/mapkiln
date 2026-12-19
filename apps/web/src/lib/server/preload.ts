// What a page asks the browser for along with its first answer, before the page's script has
// said what it needs: its scripts and styles, as SvelteKit asks for them, and the faces its
// first paint is set in. Every page is set in Kiln Sans, the interface as much as a page of the
// site (PLAN D108), and the stylesheet names a face only once it has loaded: drawn first in
// another, a page's text moved when Kiln Sans came (a layout shift of 0.16 on Pricing).

/**
 * The faces a page's first paint is set in: its text, the bar's links and every button, and its
 * headings. The italic is met only in running text, and waits until it is.
 */
const FIRST_PAINT_FACES = ['KilnSans-Regular', 'KilnSans-Medium', 'KilnSans-SemiBold'];

export interface Preloadable {
	type: 'js' | 'css' | 'font' | 'asset';
	path: string;
}

/** Says whether a file a page will use is asked for with its first answer. */
export function preloaded({ type, path }: Preloadable): boolean {
	return (
		type === 'js' ||
		type === 'css' ||
		(type === 'font' && FIRST_PAINT_FACES.some((face) => path.includes(face)))
	);
}
