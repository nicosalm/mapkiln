import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contourRings, type UniformBlocks } from './contour';
import type { Grid } from './grid';

const CELL_M = 1_000;
const BLOCK_CELLS = 4;
const MOST_BLOCKS = 6;

/** A field laid out in blocks, each all above zero, all below, or mixed, with the blocks' signs. */
const fields = fc
	.record({
		across: fc.integer({ min: 1, max: MOST_BLOCKS }),
		down: fc.integer({ min: 1, max: MOST_BLOCKS }),
	})
	.chain(({ across, down }) =>
		fc.record({
			across: fc.constant(across),
			down: fc.constant(down),
			kinds: fc.array(fc.constantFrom(-1, 0, 1), {
				minLength: across * down,
				maxLength: across * down,
			}),
			noise: fc.array(fc.double({ min: 0.01, max: 1, noNaN: true }), {
				minLength: across * down * BLOCK_CELLS * BLOCK_CELLS,
				maxLength: across * down * BLOCK_CELLS * BLOCK_CELLS,
			}),
		}),
	)
	.map(({ across, down, kinds, noise }) => {
		const width = across * BLOCK_CELLS;
		const height = down * BLOCK_CELLS;
		const values = new Float64Array(width * height);
		const signs = new Int8Array(across * down);
		for (let j = 0; j < height; j++) {
			for (let i = 0; i < width; i++) {
				const k = j * width + i;
				const kind = kinds[Math.floor(j / BLOCK_CELLS) * across + Math.floor(i / BLOCK_CELLS)] ?? 0;
				const size = noise[k] ?? 1;
				// A mixed block alternates, so it holds both signs whatever its size.
				values[k] = kind === 0 ? ((i + j) % 2 === 0 ? size : -size) : kind * size;
			}
		}
		signs.set(kinds);
		const grid: Grid = { cell: CELL_M, originI: -3, originJ: 5, width, height };
		const uniform: UniformBlocks = { size: BLOCK_CELLS, across, signs };
		return { grid, values, uniform };
	});

describe('contourRings', () => {
	it('finds the same rings whether or not it skips the blocks of one sign', () => {
		fc.assert(
			fc.property(fields, ({ grid, values, uniform }) => {
				expect(contourRings(grid, values, uniform)).toEqual(contourRings(grid, values));
			}),
		);
	});

	it('rings a single cell of land with land on its left', () => {
		const grid: Grid = { cell: CELL_M, originI: 0, originJ: 0, width: 3, height: 3 };
		const values = Float64Array.from([-1, -1, -1, -1, 1, -1, -1, -1, -1]);
		const [ring] = contourRings(grid, values);
		expect(ring?.length).toBe(8);
	});
});
