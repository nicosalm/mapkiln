import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { IDENTICON_CELLS, IDENTICON_COLORS, identiconOf } from './identicon';

const key = (cells: readonly (readonly [number, number])[]) =>
	cells
		.map(([column, row]) => `${column},${row}`)
		.sort()
		.join(' ');

describe('an identicon', () => {
	it('is the same for the same id, and has a color and cells in the grid, mirrored about its middle', () => {
		fc.assert(
			fc.property(fc.uuid(), (id) => {
				const drawn = identiconOf(id);
				expect(identiconOf(id)).toEqual(drawn);
				expect(drawn.color).toBeGreaterThanOrEqual(1);
				expect(drawn.color).toBeLessThanOrEqual(IDENTICON_COLORS);
				expect(drawn.cells.length).toBeGreaterThan(0);
				for (const [column, row] of drawn.cells) {
					expect(column).toBeGreaterThanOrEqual(0);
					expect(column).toBeLessThan(IDENTICON_CELLS);
					expect(row).toBeGreaterThanOrEqual(0);
					expect(row).toBeLessThan(IDENTICON_CELLS);
				}
				const mirrored = drawn.cells.map(
					([column, row]) => [IDENTICON_CELLS - 1 - column, row] as const,
				);
				expect(key(mirrored)).toBe(key(drawn.cells));
			}),
		);
	});

	it('tells accounts apart: nearly every id of many draws a grid of its own, in every color', () => {
		const ids = Array.from(
			{ length: 2000 },
			(_, at) => `00000000-0000-4000-8000-${String(at).padStart(12, '0')}`,
		);
		const drawn = ids.map(identiconOf);
		const grids = new Set(drawn.map((one) => key(one.cells)));
		expect(grids.size / ids.length).toBeGreaterThan(0.9);
		expect(new Set(drawn.map((one) => one.color)).size).toBe(IDENTICON_COLORS);
	});
});
