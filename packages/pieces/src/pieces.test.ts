import { readFileSync } from 'node:fs';
import { fantasyPack, STYLE_PACKS } from '@map/packs';
import { describe, expect, it } from 'vitest';
import {
	artKey,
	PICTURE,
	PIECE_MATERIALS,
	type PieceArt,
	pieceDrawing,
	piecePicture,
	pieceShadow,
	readPieceArt,
} from './index';

const SIDE = PICTURE.sidePx;
const LOOKS = ['carved', 'token'] as const;
const SCHEMES = ['light', 'dark'] as const;
const FROM_WEST = { x: -0.66, y: 0.18, z: 0.73 };
const FROM_EAST = { ...FROM_WEST, x: 0.66 };
/**
 * The mean colors of two pieces differ by at least this, across their red, green and blue of 255: about
 * what the bands of two realms do (`styles.test.ts`), less what shading takes. A token's is less, half of it being its figure.
 */
const TELLS_APART = 22;
const art = readPieceArt(readFileSync(new URL('../art/pieces.bin', import.meta.url)));
const own = (shape: string, look: (typeof LOOKS)[number]) =>
	art.get(artKey(shape, look)) as PieceArt;

type Rgb = [number, number, number];
/** The mean color of a piece's picture, over what it covers. */
function meanOf(pixels: Uint8ClampedArray, within: (column: number) => boolean = () => true): Rgb {
	const sum: Rgb = [0, 0, 0];
	let count = 0;
	for (let i = 0; i < SIDE * SIDE; i++) {
		if (pixels[i * 4 + 3] !== 255 || !within(i % SIDE)) continue;
		for (let k = 0; k < 3; k++) sum[k as 0 | 1 | 2] += pixels[i * 4 + k] ?? 0;
		count += 1;
	}
	return sum.map((total) => total / count) as Rgb;
}
const apart = (a: Rgb, b: Rgb) => Math.hypot(...a.map((value, k) => value - (b[k] ?? 0)));

describe('the baked pictures', () => {
	it.each(fantasyPack.pieces.classes)('have a figure and a token of a $noun', ({ shape }) => {
		for (const look of LOOKS) expect(own(shape, look), look).toBeDefined();
	});

	it('hold every piece whole, with room at the edge for the line round it', () => {
		const margin = 5;
		for (const [key, { cover }] of art) {
			cover.forEach((covered, i) => {
				if (covered === 0) return;
				const [column, row] = [i % SIDE, Math.floor(i / SIDE)];
				const inside = Math.min(column, row, SIDE - 1 - column, SIDE - 1 - row);
				expect(inside, key).toBeGreaterThanOrEqual(margin);
			});
		}
	});
});

describe('a piece’s picture', () => {
	it.each(STYLE_PACKS)('is of a material there is, in $name', ({ pieces }) => {
		expect(Object.keys(PIECE_MATERIALS)).toContain(pieces.material);
	});

	it.each(
		STYLE_PACKS.flatMap((style) => SCHEMES.map((scheme) => ({ style, scheme, name: style.name }))),
	)(
		'tells every realm’s pieces, and those of none, apart in $name, $scheme',
		({ style, scheme }) => {
			const roles = [...style.terrain.realm.colors, 'piece-light', 'piece-dark'] as const;
			for (const look of LOOKS) {
				const means = roles.map((color) => {
					const drawing = pieceDrawing(
						{ look, color },
						style.pieces,
						style.palette[scheme],
						scheme,
						FROM_WEST,
					);
					return meanOf(piecePicture(own('pawn', look), drawing));
				});
				means.forEach((mean, i) => {
					means.slice(i + 1).forEach((other, j) => {
						expect(apart(mean, other), `${look}: ${roles[i]}, ${roles[i + 1 + j]}`).toBeGreaterThan(
							look === 'carved' ? TELLS_APART : TELLS_APART * 0.6,
						);
					});
				});
			}
		},
	);

	it('is lit from where the map is, and casts its shadow the other way', () => {
		const [style] = STYLE_PACKS;
		if (!style) throw new Error('No style');
		const footColumn = PICTURE.footX * SIDE;
		const west = (column: number) => column < footColumn;
		const east = (column: number) => column >= footColumn;
		const pawn = own('pawn', 'carved');
		const from = (light: typeof FROM_WEST) => ({
			piece: piecePicture(
				pawn,
				pieceDrawing(
					{ look: 'carved', color: 'realm-1' },
					style.pieces,
					style.palette.light,
					'light',
					light,
				),
			),
			shadow: pieceShadow(pawn, 'carved', light),
		});
		const lightness = (mean: Rgb) => mean[0] + mean[1] + mean[2];
		const shade = (pixels: Uint8ClampedArray, within: (column: number) => boolean) => {
			let sum = 0;
			for (let i = 0; i < SIDE * SIDE; i++) if (within(i % SIDE)) sum += pixels[i * 4 + 3] ?? 0;
			return sum;
		};
		const [w, e] = [from(FROM_WEST), from(FROM_EAST)];
		expect(lightness(meanOf(w.piece, west))).toBeGreaterThan(lightness(meanOf(w.piece, east)));
		expect(lightness(meanOf(e.piece, west))).toBeLessThan(lightness(meanOf(e.piece, east)));
		expect(shade(w.shadow, east)).toBeGreaterThan(shade(w.shadow, west));
		expect(shade(e.shadow, west)).toBeGreaterThan(shade(e.shadow, east));
	});

	it('comes out the same each time', () => {
		const [style] = STYLE_PACKS;
		if (!style) throw new Error('No style');
		const drawing = pieceDrawing(
			{ look: 'carved', color: 'realm-3' },
			style.pieces,
			style.palette.dark,
			'dark',
			FROM_WEST,
		);
		const [once, again] = [1, 2].map(() => piecePicture(own('dragon', 'carved'), drawing));
		expect(Buffer.from(once ?? []).equals(Buffer.from(again ?? []))).toBe(true);
	});
});
