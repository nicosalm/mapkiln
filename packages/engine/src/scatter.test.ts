import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cellSize, finestLevel, type ScatterPoint, scatter, siteOf, sitePosition } from './scatter';

const SEED = 11;
const SPACING_M = 3_000;
const LEVEL = finestLevel(SPACING_M);
const BLOCK_M = cellSize(LEVEL) * 32;
/** Requested and achieved density agree within this factor. */
const DENSITY_TOLERANCE = 1.6;

function uniform(spacingM: number) {
	return { finestSpacingM: spacingM, spacingAt: () => spacingM, seed: SEED };
}

function ids(points: readonly ScatterPoint[]): string[] {
	return points.map((point) => point.id).sort();
}

const blockOrigin = fc.integer({ min: -40, max: 40 }).map((k) => k * BLOCK_M);

describe('scatter', () => {
	it('is the same however the area is tiled', () => {
		fc.assert(
			fc.property(blockOrigin, blockOrigin, (x, y) => {
				const whole = scatter(
					{ minX: x, minY: y, maxX: x + BLOCK_M * 2, maxY: y + BLOCK_M },
					uniform(SPACING_M),
				);
				const halves = [
					...scatter(
						{ minX: x, minY: y, maxX: x + BLOCK_M, maxY: y + BLOCK_M },
						uniform(SPACING_M),
					),
					...scatter(
						{ minX: x + BLOCK_M, minY: y, maxX: x + BLOCK_M * 2, maxY: y + BLOCK_M },
						uniform(SPACING_M),
					),
				];
				expect(ids(halves)).toEqual(ids(whole));
			}),
			{ numRuns: 20 },
		);
	});

	it('keeps every point of a coarser map when a finer one adds detail', () => {
		fc.assert(
			fc.property(blockOrigin, blockOrigin, (x, y) => {
				const bounds = { minX: x, minY: y, maxX: x + BLOCK_M, maxY: y + BLOCK_M };
				const spacingAt = () => SPACING_M * 4;
				const coarse = scatter(bounds, { finestSpacingM: SPACING_M * 4, spacingAt, seed: SEED });
				const fine = scatter(bounds, { finestSpacingM: SPACING_M, spacingAt, seed: SEED });
				const fineIds = new Set(ids(fine));
				for (const point of coarse) expect(fineIds.has(point.id)).toBe(true);
				expect(ids(fine)).toEqual(ids(coarse));
			}),
			{ numRuns: 20 },
		);
	});

	it('only thins out, never moves, points where less density is asked for', () => {
		const bounds = { minX: 0, minY: 0, maxX: BLOCK_M, maxY: BLOCK_M };
		const dense = scatter(bounds, uniform(SPACING_M));
		const sparse = scatter(bounds, { ...uniform(SPACING_M), spacingAt: () => SPACING_M * 2 });
		const byId = new Map(dense.map((point) => [point.id, point]));
		expect(sparse.length).toBeLessThan(dense.length);
		for (const point of sparse) expect(byId.get(point.id)).toEqual(point);
	});

	it('produces about the requested density, with unique ids', () => {
		const bounds = { minX: 0, minY: 0, maxX: BLOCK_M, maxY: BLOCK_M };
		const points = scatter(bounds, uniform(SPACING_M));
		const expected = (BLOCK_M * BLOCK_M) / (SPACING_M * SPACING_M);
		expect(points.length).toBeGreaterThan(expected / DENSITY_TOLERANCE);
		expect(points.length).toBeLessThan(expected * DENSITY_TOLERANCE);
		expect(new Set(ids(points)).size).toBe(points.length);
	});

	it('finds a point by its id alone, as the scatter of any bounds holding it gives it, and no point the scatter lacks', () => {
		/** Coarser to the east, so points of several levels are kept and dropped. */
		const spacingAt = (x: number) => SPACING_M * (1 + (((Math.floor(x / SPACING_M) % 4) + 4) % 4));
		const spec = { finestSpacingM: SPACING_M, spacingAt, seed: SEED };
		const LEVELS_ABOVE = 3;
		fc.assert(
			fc.property(blockOrigin, blockOrigin, (x, y) => {
				const bounds = { minX: x, minY: y, maxX: x + BLOCK_M, maxY: y + BLOCK_M };
				const points = scatter(bounds, spec);
				for (const point of points) expect(siteOf(point.id, spec)).toEqual(point);
				const held = new Set(ids(points));
				for (let level = LEVEL; level <= LEVEL + LEVELS_ABOVE; level++) {
					const size = cellSize(level);
					for (let j = Math.floor(y / size); j < Math.ceil((y + BLOCK_M) / size); j++) {
						for (let i = Math.floor(x / size); i < Math.ceil((x + BLOCK_M) / size); i++) {
							const id = `${level}:${i}:${j}`;
							const at = sitePosition(id, SEED);
							const inside =
								at && at.x >= x && at.x < x + BLOCK_M && at.y >= y && at.y < y + BLOCK_M;
							if (inside) expect(siteOf(id, spec) !== undefined).toBe(held.has(id));
						}
					}
				}
			}),
			{ numRuns: 20 },
		);
		expect(siteOf('not an id', spec)).toBeUndefined();
		expect(siteOf(`${LEVEL - 1}:0:0`, spec)).toBeUndefined();
	});

	it('leaves areas with infinite spacing empty', () => {
		const bounds = { minX: 0, minY: 0, maxX: BLOCK_M, maxY: BLOCK_M };
		expect(
			scatter(bounds, { ...uniform(SPACING_M), spacingAt: () => Number.POSITIVE_INFINITY }),
		).toEqual([]);
	});
});
