// Flags, drawn as pixels: a layout of up to three colors, and symbols laid over it. Every layout
// is a rule that says which color a pixel has, in whole numbers, so a flag comes out the same
// everywhere and a new layout is one entry here. Which symbols there are is pack data.

export const FLAG = { width: 96, height: 64 } as const;
const W = FLAG.width;
const H = FLAG.height;

export type FlagRgb = readonly [red: number, green: number, blue: number];

/** Which of a flag's colors a pixel has: its first, its second or its third. */
type FlagColorIndex = 0 | 1 | 2;

/** What kind of division a layout is: what the builder lists it under. */
export const FLAG_LAYOUT_GROUPS = ['horizontal', 'vertical', 'diagonal', 'cross', 'shape'] as const;
export type FlagLayoutGroup = (typeof FLAG_LAYOUT_GROUPS)[number];

export interface FlagLayout {
	id: string;
	label: string;
	group: FlagLayoutGroup;
	/** How many colors it shows. */
	colors: 1 | 2 | 3;
	at(x: number, y: number): FlagColorIndex;
}

/** Which of `count` even bands across `length` a pixel lies in. */
const band = (at: number, length: number, count: number) => Math.floor((at * count) / length);
/** One color, then the other, band by band. */
const turns = (index: number): FlagColorIndex => (index % 2 === 0 ? 0 : 1);
/** The colors in order, one to a band. */
const inOrder = (index: number): FlagColorIndex => (index <= 0 ? 0 : index === 1 ? 1 : 2);
/** Twice the distance of a pixel's middle from the middle of `length`: a whole number. */
const off = (at: number, length: number) => Math.abs(2 * at + 1 - length);
/** Within `half` pixels of the middle, and with `edge` more, the third color beside the second. */
const lined = (twiceOff: number, half: number, edge = 0): FlagColorIndex =>
	twiceOff < 2 * half ? 1 : twiceOff < 2 * (half + edge) ? 2 : 0;

/** How far a pixel lies off the diagonal from the top left to the bottom right: above it, below zero. */
const offFalling = (x: number, y: number) => (2 * y + 1) * W - (2 * x + 1) * H;
/** The same off the diagonal from the bottom left to the top right. */
const offRising = (x: number, y: number) => offFalling(W - 1 - x, y);
/** A step of `offFalling` as wide as a pixel is across a diagonal band. */
const DIAGONAL_PX = 230;
/** A diagonal stripe is this wide along either side of the flag: a whole number of them fits each. */
const STRIPE_PX = 16;
/** The middle of a side cross's upright from the hoist. */
const HOIST_CROSS_X = 34;

export const FLAG_LAYOUTS: readonly FlagLayout[] = [
	{ id: 'plain', label: 'Plain', group: 'horizontal', colors: 1, at: () => 0 },
	{
		id: 'two-bars',
		label: 'Two bars',
		group: 'horizontal',
		colors: 2,
		at: (_, y) => inOrder(band(y, H, 2)),
	},
	{
		id: 'three-bars',
		label: 'Three bars',
		group: 'horizontal',
		colors: 3,
		at: (_, y) => inOrder(band(y, H, 3)),
	},
	{
		id: 'middle-bar',
		label: 'Middle bar',
		group: 'horizontal',
		colors: 2,
		at: (_, y) => turns(band(y, H, 3)),
	},
	{
		id: 'wide-bar',
		label: 'Wide bar',
		group: 'horizontal',
		colors: 2,
		at: (_, y) => lined(off(y, H), H / 4),
	},
	{
		id: 'edged-bar',
		label: 'Edged bar',
		group: 'horizontal',
		colors: 3,
		at: (_, y) => lined(off(y, H), 11, 6),
	},
	{
		id: 'two-stripes',
		label: 'Two stripes',
		group: 'horizontal',
		colors: 2,
		at: (_, y) => (Math.abs(off(y, H) - 34) < 10 ? 1 : 0),
	},
	{
		id: 'five-stripes',
		label: 'Five stripes',
		group: 'horizontal',
		colors: 2,
		at: (_, y) => turns(band(y, H, 5)),
	},
	{
		id: 'nine-stripes',
		label: 'Nine stripes',
		group: 'horizontal',
		colors: 2,
		at: (_, y) => turns(band(y, H, 9)),
	},
	{
		id: 'base',
		label: 'Base',
		group: 'horizontal',
		colors: 2,
		at: (_, y) => (y >= (H * 3) / 4 ? 1 : 0),
	},
	{
		id: 'two-columns',
		label: 'Two columns',
		group: 'vertical',
		colors: 2,
		at: (x) => inOrder(band(x, W, 2)),
	},
	{
		id: 'three-columns',
		label: 'Three columns',
		group: 'vertical',
		colors: 3,
		at: (x) => inOrder(band(x, W, 3)),
	},
	{
		id: 'middle-column',
		label: 'Middle column',
		group: 'vertical',
		colors: 2,
		at: (x) => turns(band(x, W, 3)),
	},
	{
		id: 'wide-column',
		label: 'Wide column',
		group: 'vertical',
		colors: 2,
		at: (x) => lined(off(x, W), W / 4),
	},
	{
		id: 'side-column',
		label: 'Side column',
		group: 'vertical',
		colors: 2,
		at: (x) => (x < W / 3 ? 1 : 0),
	},
	{
		id: 'column-stripes',
		label: 'Upright stripes',
		group: 'vertical',
		colors: 2,
		at: (x) => turns(band(x, W, 7)),
	},
	{
		id: 'column-and-bars',
		label: 'Side column and two bars',
		group: 'vertical',
		colors: 3,
		at: (x, y) => (x < W / 3 ? 2 : inOrder(band(y, H, 2))),
	},
	{
		id: 'falling-halves',
		label: 'Falling halves',
		group: 'diagonal',
		colors: 2,
		at: (x, y) => (offFalling(x, y) > 0 ? 1 : 0),
	},
	{
		id: 'rising-halves',
		label: 'Rising halves',
		group: 'diagonal',
		colors: 2,
		at: (x, y) => (offRising(x, y) > 0 ? 1 : 0),
	},
	{
		id: 'falling-band',
		label: 'Falling band',
		group: 'diagonal',
		colors: 2,
		at: (x, y) => lined(Math.abs(offFalling(x, y)) / DIAGONAL_PX, 4.5),
	},
	{
		id: 'rising-band',
		label: 'Rising band',
		group: 'diagonal',
		colors: 2,
		at: (x, y) => lined(Math.abs(offRising(x, y)) / DIAGONAL_PX, 4.5),
	},
	{
		id: 'edged-falling-band',
		label: 'Edged falling band',
		group: 'diagonal',
		colors: 3,
		at: (x, y) => lined(Math.abs(offFalling(x, y)) / DIAGONAL_PX, 3.5, 2),
	},
	{
		id: 'edged-rising-band',
		label: 'Edged rising band',
		group: 'diagonal',
		colors: 3,
		at: (x, y) => lined(Math.abs(offRising(x, y)) / DIAGONAL_PX, 3.5, 2),
	},
	{
		id: 'rising-stripes',
		label: 'Rising stripes',
		group: 'diagonal',
		colors: 2,
		at: (x, y) => turns(Math.floor((x + y) / STRIPE_PX)),
	},
	{
		id: 'falling-stripes',
		label: 'Falling stripes',
		group: 'diagonal',
		colors: 2,
		at: (x, y) => turns(Math.floor((x + H - 1 - y) / STRIPE_PX)),
	},
	{
		id: 'cross',
		label: 'Cross',
		group: 'cross',
		colors: 2,
		at: (x, y) => (off(x, W) < 16 || off(y, H) < 16 ? 1 : 0),
	},
	{
		id: 'side-cross',
		label: 'Side cross',
		group: 'cross',
		colors: 2,
		at: (x, y) => (Math.abs(2 * x + 1 - 2 * HOIST_CROSS_X) < 12 || off(y, H) < 12 ? 1 : 0),
	},
	{
		id: 'edged-side-cross',
		label: 'Edged side cross',
		group: 'cross',
		colors: 3,
		at: (x, y) => lined(Math.min(Math.abs(2 * x + 1 - 2 * HOIST_CROSS_X), off(y, H)), 4, 4),
	},
	{
		id: 'saltire',
		label: 'Saltire',
		group: 'cross',
		colors: 2,
		at: (x, y) =>
			lined(Math.min(Math.abs(offFalling(x, y)), Math.abs(offRising(x, y))) / DIAGONAL_PX, 3),
	},
	{
		id: 'quarters',
		label: 'Quarters',
		group: 'cross',
		colors: 2,
		at: (x, y) => turns(band(x, W, 2) + band(y, H, 2)),
	},
	{
		id: 'four-corners',
		label: 'Divided by diagonals',
		group: 'cross',
		colors: 2,
		at: (x, y) => (offFalling(x, y) > 0 === offRising(x, y) > 0 ? 0 : 1),
	},
	{
		id: 'triangle',
		label: 'Triangle',
		group: 'shape',
		colors: 2,
		at: (x, y) => (2 * x + 1 < ((H - off(y, H)) * 11) / 8 ? 1 : 0),
	},
	{
		id: 'triangle-and-bars',
		label: 'Triangle and two bars',
		group: 'shape',
		colors: 3,
		at: (x, y) => (2 * x + 1 < ((H - off(y, H)) * 11) / 8 ? 2 : inOrder(band(y, H, 2))),
	},
	{
		id: 'chevron',
		label: 'Chevron',
		group: 'shape',
		colors: 2,
		at: (x, y) => {
			const below = 3 * (2 * y + 1) - 2 * off(x, W) - 48;
			return below >= 0 && below < 84 ? 1 : 0;
		},
	},
	{
		id: 'lozenge',
		label: 'Lozenge',
		group: 'shape',
		colors: 2,
		at: (x, y) => (off(x, W) * H + off(y, H) * W < W * H * 0.86 ? 1 : 0),
	},
	{
		id: 'disc',
		label: 'Disc',
		group: 'shape',
		colors: 2,
		at: (x, y) => (off(x, W) ** 2 + off(y, H) ** 2 < 40 ** 2 ? 1 : 0),
	},
	{
		id: 'corner',
		label: 'Corner',
		group: 'shape',
		colors: 2,
		at: (x, y) => (x < 40 && y < 32 ? 1 : 0),
	},
	{
		id: 'corner-and-stripes',
		label: 'Corner and stripes',
		group: 'shape',
		colors: 3,
		at: (x, y) => (x < 40 && y < 35 ? 2 : turns(band(y, H, 9))),
	},
	{
		id: 'checkers',
		label: 'Checkers',
		group: 'shape',
		colors: 2,
		at: (x, y) => turns(band(x, W, 6) + band(y, H, 4)),
	},
	{
		id: 'border',
		label: 'Border',
		group: 'shape',
		colors: 2,
		at: (x, y) => (Math.min(x, y, W - 1 - x, H - 1 - y) < 8 ? 1 : 0),
	},
];

const LAYOUT_BY_ID = new Map(FLAG_LAYOUTS.map((layout) => [layout.id, layout]));
const PLAIN = FLAG_LAYOUTS[0] as FlagLayout;

/** A layout by its id. One this app does not know, from a newer app, is drawn plain. */
export function flagLayout(id: string): FlagLayout {
	return LAYOUT_BY_ID.get(id) ?? PLAIN;
}

/** A symbol's pixels, row by row: `#` its body, `o` the lines in it, anything else clear. */
export type SymbolRows = readonly string[];

/** A symbol drawn large, to stand alone, and small, to stand in a corner or among others. */
export interface FlagSymbolArt {
	large: SymbolRows;
	small: SymbolRows;
}

export interface FlagArrangement {
	id: string;
	label: string;
	/** Where each symbol stands, by its middle, and which of its two sizes it is drawn in. */
	at: readonly { size: keyof FlagSymbolArt; x: number; y: number }[];
}

export const FLAG_ARRANGEMENTS: readonly FlagArrangement[] = [
	{ id: 'one', label: 'One', at: [{ size: 'large', x: 48, y: 32 }] },
	{ id: 'left', label: 'Left', at: [{ size: 'large', x: 29, y: 32 }] },
	{ id: 'corner', label: 'Corner', at: [{ size: 'small', x: 19, y: 17 }] },
	{
		id: 'pair',
		label: 'Two',
		at: [
			{ size: 'small', x: 30, y: 32 },
			{ size: 'small', x: 66, y: 32 },
		],
	},
	{
		id: 'row',
		label: 'Three in a row',
		at: [
			{ size: 'small', x: 17, y: 32 },
			{ size: 'small', x: 48, y: 32 },
			{ size: 'small', x: 79, y: 32 },
		],
	},
	{
		id: 'three',
		label: 'Three',
		at: [
			{ size: 'small', x: 27, y: 18 },
			{ size: 'small', x: 69, y: 18 },
			{ size: 'small', x: 48, y: 47 },
		],
	},
];

const ARRANGEMENT_BY_ID = new Map(FLAG_ARRANGEMENTS.map((each) => [each.id, each]));
const ALONE = FLAG_ARRANGEMENTS[0] as FlagArrangement;

/** An arrangement by its id: one this app does not know stands its symbol alone. */
export function flagArrangement(id: string | undefined): FlagArrangement {
	return ARRANGEMENT_BY_ID.get(id ?? '') ?? ALONE;
}

/** A flag as it is drawn, its colors looked up. */
export interface FlagDrawing {
	layout: string;
	colors: readonly [FlagRgb, FlagRgb, FlagRgb];
	symbol?: { art: FlagSymbolArt; color: FlagRgb; arrangement?: string };
}

/** The lines inside a symbol: dark in a light one, and light in a dark one. */
const DARK_LINE: FlagRgb = [35, 38, 43];
const LIGHT_LINE: FlagRgb = [222, 216, 202];
/** What a symbol's own lines are drawn in, light on a dark one and dark on any other. */
export const symbolLine = (color: FlagRgb): FlagRgb =>
	lightness(color) < DARK_BELOW ? LIGHT_LINE : DARK_LINE;
/** How strongly red, green and blue count toward how light a color looks. */
const LIGHTNESS = [0.2126, 0.7152, 0.0722] as const;
/** A symbol darker than this, of 255, has its lines in the light. */
const DARK_BELOW = 72;

const lightness = (color: FlagRgb) =>
	color.reduce((sum, channel, k) => sum + channel * (LIGHTNESS[k] ?? 0), 0);

/** The four pixels beside a pixel. */
const BESIDE = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1],
] as const;

/** The cloth's folds, shaded by a 4 by 4 dither as the site's pixel scenes are. */
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const DITHER_SIDE = 4;
const DITHER_STEPS = 16;
const CLOTH = {
	/** From one fold to the next, and how many rows it takes a fold to lean one pixel aside. */
	foldPx: 72,
	leanRows: 4,
	/** Where across the cloth the first fold is darkest. */
	fromPx: 18,
	/** Half of a fold's width: past it the cloth is flat. */
	halfPx: 22,
	/** The most of a fold's pixels that are shaded, and how dark each is. */
	most: 0.6,
	shaded: 0.84,
	/** The line round the cloth. */
	edge: 0.3,
} as const;

/** How dark the cloth is at a pixel, as what its color is multiplied by. */
function clothAt(x: number, y: number): number {
	if (x === 0 || y === 0 || x === W - 1 || y === H - 1) return CLOTH.edge;
	const along = x + Math.floor(y / CLOTH.leanRows) - CLOTH.fromPx;
	const { foldPx, halfPx } = CLOTH;
	const within = (((along % foldPx) + foldPx) % foldPx) as number;
	const near = Math.min(within, foldPx - within);
	const depth = near >= halfPx ? 0 : CLOTH.most * (1 - near / halfPx);
	const cell = DITHER[(y % DITHER_SIDE) * DITHER_SIDE + (x % DITHER_SIDE)] ?? 0;
	return depth * DITHER_STEPS > cell ? CLOTH.shaded : 1;
}

const CHANNELS = 4;
const OPAQUE = 255;

/**
 * A flag as red, green, blue and opacity to each pixel, `FLAG.width` across. `cloth` lays folds
 * and an edge over it, for one shown large; a small one reads better flat.
 */
export function flagPixels(
	{ layout, colors, symbol }: FlagDrawing,
	cloth = false,
): Uint8ClampedArray<ArrayBuffer> {
	const pixels = new Uint8ClampedArray(W * H * CHANNELS);
	const put = (x: number, y: number, color: FlagRgb) => {
		const at = (y * W + x) * CHANNELS;
		for (let k = 0; k < color.length; k++) pixels[at + k] = color[k] ?? 0;
		pixels[at + color.length] = OPAQUE;
	};
	const { at: colorAt, colors: shown } = flagLayout(layout);
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, colors[colorAt(x, y)]);
	if (symbol) {
		const line = symbolLine(symbol.color);
		for (const { size, x: midX, y: midY } of flagArrangement(symbol.arrangement).at) {
			const within = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
			// Over more than one color a symbol has a line round it, or its edge is lost where it
			// crosses a bar as light or as dark as itself.
			if (shown > 1) {
				stampSymbol(symbol.art[size], midX, midY, (x, y) => {
					for (const [i, j] of BESIDE) if (within(x + i, y + j)) put(x + i, y + j, line);
				});
			}
			stampSymbol(symbol.art[size], midX, midY, (x, y, isLine) => {
				if (within(x, y)) put(x, y, isLine ? line : symbol.color);
			});
		}
	}
	if (cloth) {
		for (let y = 0; y < H; y++) {
			for (let x = 0; x < W; x++) {
				const shade = clothAt(x, y);
				const at = (y * W + x) * CHANNELS;
				for (let k = 0; k < CHANNELS - 1; k++) pixels[at + k] = (pixels[at + k] ?? 0) * shade;
			}
		}
	}
	return pixels;
}

/** Goes over a symbol's pixels with its middle at a point. */
export function stampSymbol(
	rows: SymbolRows,
	midX: number,
	midY: number,
	put: (x: number, y: number, isLine: boolean) => void,
): void {
	const left = midX - ((rows[0]?.length ?? 0) >> 1);
	const top = midY - (rows.length >> 1);
	rows.forEach((row, j) => {
		for (let i = 0; i < row.length; i++) {
			const pixel = row[i];
			if (pixel === '#' || pixel === 'o') put(left + i, top + j, pixel === 'o');
		}
	});
}
