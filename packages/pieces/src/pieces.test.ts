import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { fantasyPack, STYLE_PACKS } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { COUNTER, COUNTER_MIDDLE } from './camera';
import { counter } from './counter';
import { emblemOf } from './emblems';
import {
	artKey,
	PICTURE,
	type PieceArt,
	pieceDrawing,
	piecePicture,
	pieceShadow,
	readPieceArt,
	TONE,
} from './index';
import { FIGURES, SHAPES } from './solids';
import { traced } from './trace';

const GRID = PICTURE.gridPx;
const SIDE = PICTURE.sidePx;
const RGBA = 4;
const LOOKS = ['carved', 'token'] as const;
const SCHEMES = ['light', 'dark'] as const;
/** Two colors of a picture are told apart when they differ by this much across red, green and blue of 255. */
const TELLS_APART = 40;
const file = Uint8Array.from(
	inflateSync(readFileSync(new URL('../art/pieces.bin', import.meta.url))),
);
const art = readPieceArt(file);
const own = (shape: string, look: (typeof LOOKS)[number]) =>
	art.get(artKey(shape, look)) as PieceArt;
const every = LOOKS.flatMap((look) => SHAPES.map((shape) => [look, shape] as const));
const NEIGHBORS = [1, -1, GRID, -GRID];

type Rgb = [number, number, number];
/** The color a picture has at one of the piece's own pixels. */
const colorAt = (picture: Uint8ClampedArray, pixel: number): Rgb => {
	const across = SIDE / GRID;
	const at = (Math.floor(pixel / GRID) * across * SIDE + (pixel % GRID) * across) * RGBA;
	return [picture[at] ?? 0, picture[at + 1] ?? 0, picture[at + 2] ?? 0];
};
const apart = (a: Rgb, b: Rgb) => Math.hypot(...a.map((value, k) => value - (b[k] ?? 0)));
const firstOf = ({ tones }: PieceArt, tone: number) => tones.indexOf(tone);

describe('the baked pictures', () => {
	it.each(fantasyPack.pieces.classes)('have a figure and a token of a $noun', ({ shape }) => {
		for (const look of LOOKS) expect(own(shape, look), look).toBeDefined();
	});

	it.each(every)('hold a %s %s whole, clear of the picture’s edge', (look, shape) => {
		const { tones } = own(shape, look);
		expect(tones).toHaveLength(GRID * GRID);
		tones.forEach((tone, pixel) => {
			const [column, row] = [pixel % GRID, Math.floor(pixel / GRID)];
			if (column === 0 || row === 0 || column === GRID - 1 || row === GRID - 1) {
				expect(tone, `${column}, ${row}`).toBe(TONE.clear);
			}
		});
	});

	it.each(every)('draw a line all round a %s %s', (look, shape) => {
		const { tones } = own(shape, look);
		tones.forEach((tone, pixel) => {
			if (tone === TONE.clear || tone === TONE.line) return;
			for (const step of NEIGHBORS) expect(tones[pixel + step]).not.toBe(TONE.clear);
		});
	});

	it.each(SHAPES)('are the tokens the rules draw now: a %s', (shape) => {
		expect(own(shape, 'token').tones).toEqual(counter(emblemOf(shape)));
	});

	it('are the figures the solids give now, by the pawn', () => {
		expect(own('pawn', 'carved').tones).toEqual(traced(FIGURES.pawn as (typeof FIGURES)[string]));
	});
});

describe('a token', () => {
	it.each(SHAPES)('of a %s bears its emblem inside the ring of its face', (shape) => {
		const { tones } = own(shape, 'token');
		const { column, row } = COUNTER_MIDDLE;
		let emblem = 0;
		tones.forEach((tone, pixel) => {
			if (tone !== TONE.emblem) return;
			emblem += 1;
			const away = Math.hypot((pixel % GRID) - column, Math.floor(pixel / GRID) - row);
			expect(away).toBeLessThan(COUNTER.acrossPx / 2);
		});
		expect(emblem).toBeGreaterThan(0);
	});

	it('has a face as wide as it is said to be, on a foot', () => {
		const { tones } = own('pawn', 'token');
		const { column, row } = COUNTER_MIDDLE;
		const half = (COUNTER.acrossPx - 1) / 2;
		const across = (at: number) => tones[row * GRID + column + at];
		expect(across(-half)).not.toBe(TONE.line);
		expect(across(half)).not.toBe(TONE.line);
		expect(across(-half - COUNTER.linePx)).toBe(TONE.line);
		expect(across(half + COUNTER.linePx)).toBe(TONE.line);
		const under = (down: number) => tones[(row + down) * GRID + column];
		expect(under(half + COUNTER.footPx)).toBe(TONE.shade);
		expect(under(half + COUNTER.footPx + COUNTER.linePx)).toBe(TONE.line);
	});
});

describe('a piece’s picture', () => {
	const colors = STYLE_PACKS.flatMap(({ name, palette }) =>
		SCHEMES.flatMap((scheme) =>
			(['piece-light', 'piece-dark', 'realm-1', 'realm-2'] as const).map(
				(color) => [name, scheme, color, palette[scheme]] as const,
			),
		),
	);

	it.each(colors)(
		'in %s by %s shows a %s piece apart from its line, and its emblem on its face',
		(_, __, color, palette) => {
			for (const look of LOOKS) {
				const piece = own('king', look);
				const picture = piecePicture(piece, pieceDrawing({ look, color }, palette));
				const line = colorAt(picture, firstOf(piece, TONE.line));
				const body = colorAt(picture, firstOf(piece, TONE.light));
				expect(apart(line, body), `${look} line`).toBeGreaterThan(TELLS_APART);
				if (look === 'carved') continue;
				const emblem = colorAt(picture, firstOf(piece, TONE.emblem));
				expect(apart(emblem, body), 'emblem').toBeGreaterThan(TELLS_APART);
			}
		},
	);

	it.each(STYLE_PACKS)('is white or black as a flag is, never tinted, in $name', ({ palette }) => {
		for (const scheme of SCHEMES) {
			expect(palette[scheme]['piece-light']).toBe('#f6f4ee');
			expect(palette[scheme]['piece-dark']).toBe('#23262b');
		}
	});

	it('fills each of the piece’s pixels with one color, and nothing else', () => {
		const [pack] = STYLE_PACKS;
		if (!pack) throw new Error('No style');
		const piece = own('knight', 'carved');
		const drawing = pieceDrawing({ look: 'carved', color: 'realm-1' }, pack.palette.light);
		const picture = piecePicture(piece, drawing);
		const across = SIDE / GRID;
		for (let y = 0; y < SIDE; y++) {
			for (let x = 0; x < SIDE; x++) {
				const pixel = Math.floor(y / across) * GRID + Math.floor(x / across);
				const at = (y * SIDE + x) * RGBA;
				const clear = piece.tones[pixel] === TONE.clear;
				expect(picture[at + 3]).toBe(clear ? 0 : 255);
				if (!clear)
					expect([picture[at], picture[at + 1], picture[at + 2]]).toEqual(colorAt(picture, pixel));
			}
		}
	});
});

describe('a piece’s shadow', () => {
	it.each(LOOKS)('of a %s lies within its picture and under the piece', (look) => {
		const shadow = piecePictureEdgeless(pieceShadow(look));
		expect(shadow.dark).toBeGreaterThan(0);
		expect(shadow.atEdge).toBe(0);
	});
});

/** How many pixels of a picture hold anything, and how many of those lie along its edge. */
function piecePictureEdgeless(picture: Uint8ClampedArray): { dark: number; atEdge: number } {
	let [dark, atEdge] = [0, 0];
	for (let pixel = 0; pixel < SIDE * SIDE; pixel++) {
		if (picture[pixel * RGBA + 3] === 0) continue;
		dark += 1;
		const [x, y] = [pixel % SIDE, Math.floor(pixel / SIDE)];
		if (x === 0 || y === 0 || x === SIDE - 1 || y === SIDE - 1) atEdge += 1;
	}
	return { dark, atEdge };
}
