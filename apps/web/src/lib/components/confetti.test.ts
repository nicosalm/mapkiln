import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { allFallen, PIECE_COUNT, type Piece, patchAt, throwPieces } from './confetti';

const LEFT_PX = 640;
const RIGHT_PX = 200;
const BELOW_PX = 420;
/** Long enough to be seen and short enough not to be waited for. */
const OVER_BY_S = 4;
const share = fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true });

/** Pieces thrown with these shares in turn, over and over. */
const thrownWith = (shares: number[]): Piece[] => {
	let at = 0;
	return throwPieces(LEFT_PX, RIGHT_PX, () => shares[at++ % shares.length] ?? 0);
};
const thrown = fc.array(share, { minLength: 7, maxLength: 60 }).map(thrownWith);

describe('confetti', () => {
	it('starts together at one point and goes up first', () => {
		fc.assert(
			fc.property(thrown, (pieces) => {
				for (const piece of pieces) {
					expect(patchAt(piece, 0)).toMatchObject({ x: expect.closeTo(0), y: expect.closeTo(0) });
					expect(patchAt(piece, 0.1).y).toBeLessThan(0);
				}
			}),
		);
	});

	it('has all fallen past the card’s foot in a few seconds, however it was thrown', () => {
		fc.assert(
			fc.property(thrown, (pieces) => {
				expect(pieces).toHaveLength(PIECE_COUNT);
				expect(allFallen(pieces, 0.5, BELOW_PX)).toBe(false);
				expect(allFallen(pieces, OVER_BY_S, BELOW_PX)).toBe(true);
			}),
		);
	});

	it('keeps to the pixel grid of the site’s scenes', () => {
		fc.assert(
			fc.property(thrown, fc.double({ min: 0, max: OVER_BY_S, noNaN: true }), (pieces, seconds) => {
				for (const piece of pieces) {
					const { x, y, width, height } = patchAt(piece, seconds);
					for (const px of [x, y, width, height]) expect(Math.abs(px % 2)).toBe(0);
					expect(Math.min(width, height)).toBeGreaterThan(0);
				}
			}),
		);
	});

	it('reaches across the whole card, wherever on it it is thrown from', () => {
		let seed = 1;
		const pieces = throwPieces(LEFT_PX, RIGHT_PX, () => {
			seed = (seed * 16807) % 2147483647;
			return seed / 2147483647;
		});
		const landed = pieces.map((piece) => patchAt(piece, OVER_BY_S).x);
		expect(Math.min(...landed)).toBeLessThan(-LEFT_PX * 0.9);
		expect(Math.max(...landed)).toBeGreaterThan(RIGHT_PX * 0.8);
	});
});
