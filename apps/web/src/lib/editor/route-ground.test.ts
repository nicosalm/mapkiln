import { describe, expect, it } from 'vitest';
import { strokeCrossesWater } from './route-ground';

const CELL_M = 1_000;
/** The engine records the distance inland for this many cells and no farther. */
const KEPT_CELLS = 4;
const kept = (cells: number) => Math.min(KEPT_CELLS, cells);
/** Land west of a straight shore along x = 0, water east of it. */
const coast = { cellM: CELL_M, inlandAt: (x: number) => kept(-x / CELL_M) };
/** Land all round a lake two cells wide about x = 0. */
const lake = { cellM: CELL_M, inlandAt: (x: number) => kept(Math.abs(x) / CELL_M - 1) };
const stroke = (...values: number[]) => Float64Array.from(values);

describe('strokeCrossesWater', () => {
	it('is true when a point of the stroke is on water, and false when the stroke only comes near it', () => {
		expect(strokeCrossesWater(stroke(-40_000, 0, 2_000, 0), coast)).toBe(true);
		expect(strokeCrossesWater(stroke(-40_000, 0, -500, 0), coast)).toBe(false);
	});

	it('finds a lake between two points that are both on land', () => {
		expect(strokeCrossesWater(stroke(-60_000, 0, 60_000, 0), lake)).toBe(true);
		expect(strokeCrossesWater(stroke(-60_000, 0, -30_000, 0), lake)).toBe(false);
	});

	it('is false for an empty stroke, and checks the single point of a one-point stroke', () => {
		expect(strokeCrossesWater(stroke(), coast)).toBe(false);
		expect(strokeCrossesWater(stroke(3_000, 0), coast)).toBe(true);
	});
});
