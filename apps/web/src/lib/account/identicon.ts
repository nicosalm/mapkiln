// An account's identicon (PLAN D54): a grid of five by five cells, mirrored about its middle
// column, filled as the account's id says, in one of the identicon colors. The same id draws the
// same identicon everywhere, from the first frame, with nothing asked of a server.

export const IDENTICON_CELLS = 5;
/** The columns that are drawn from the id; the rest mirror them. */
const DRAWN_COLUMNS = Math.ceil(IDENTICON_CELLS / 2);
/** How many colors an identicon is drawn in: `--identicon-1` to `--identicon-8`. */
export const IDENTICON_COLORS = 8;
/** The ground around the grid, in cells, on each side. */
export const IDENTICON_MARGIN = 1.5;

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
/** The hash's low bits pick the color; the cells take the bits above them. */
const COLOR_BITS = 3;

export interface Identicon {
	/** Which identicon color, from 1. */
	color: number;
	/** The filled cells, as `[column, row]` from the top left. */
	cells: readonly (readonly [number, number])[];
}

/** FNV-1a over the id's characters: stable across browsers and servers. */
function hashOf(id: string): number {
	let hash = FNV_OFFSET;
	for (let at = 0; at < id.length; at += 1) {
		hash ^= id.charCodeAt(at);
		hash = Math.imul(hash, FNV_PRIME) >>> 0;
	}
	return hash;
}

/**
 * The ground an identicon stands on, as CSS: a little of its color laid into the surface. Mixed in
 * OKLab, which keeps the color's hue. OKLCH mixes the hues too, and turned every ground to the
 * surface's own, a tan.
 */
export function identiconGround(hue: string): string {
	return `color-mix(in oklab, ${hue} var(--identicon-ground), var(--surface))`;
}

export function identiconOf(id: string): Identicon {
	const hash = hashOf(id);
	const drawn = DRAWN_COLUMNS * IDENTICON_CELLS;
	const all = (1 << drawn) - 1;
	let bits = (hash >>> COLOR_BITS) & all;
	// A grid with no cell filled would be no picture at all: its opposite stands in.
	if (bits === 0) bits = all;
	const cells: [number, number][] = [];
	for (let row = 0; row < IDENTICON_CELLS; row += 1) {
		for (let column = 0; column < DRAWN_COLUMNS; column += 1) {
			if (!(bits & (1 << (row * DRAWN_COLUMNS + column)))) continue;
			const mirrored = IDENTICON_CELLS - 1 - column;
			cells.push([column, row]);
			if (mirrored !== column) cells.push([mirrored, row]);
		}
	}
	return { color: (hash % IDENTICON_COLORS) + 1, cells };
}
