import type { Ring } from '@map/scene';
import { ClipType, type Paths64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ringToPath } from './geometry';
import { insideBy, poleOf } from './pole';
import { apply } from './surface';
import { circle } from './test-fixtures';

const PRECISION = 50;
/** A circle drawn through 96 points falls short of its radius by this share at most. */
const CHORD_SHORTFALL = 0.001;
const PROBES_A_SIDE = 40;

const path = (ring: Ring) => ringToPath(ring, 1, 0);

/** Each cell of the search is cut into these four, in this order. */
const QUARTERS = [
	[-1, -1],
	[1, -1],
	[-1, 1],
	[1, 1],
] as const;

/**
 * The search with nothing spared: every cell measured against every edge of the outline, and
 * the most promising cell found by looking through all that wait. What `poleOf` must give.
 */
function poleByEveryEdge(outline: Paths64, precision: number) {
	const xs = outline.flatMap((ring) => ring.map(({ x }) => x));
	const ys = outline.flatMap((ring) => ring.map(({ y }) => y));
	const left = Math.min(...xs);
	const top = Math.min(...ys);
	const right = Math.max(...xs);
	const bottom = Math.max(...ys);
	const side = Math.min(right - left, bottom - top);
	if (!(side > 0)) return undefined;
	const cellAt = (x: number, y: number, half: number) => {
		const inside = insideBy(outline, x, y);
		return { x, y, half, inside, most: inside + half * Math.SQRT2 };
	};
	const half = side / 2;
	const waiting: ReturnType<typeof cellAt>[] = [];
	for (let x = left; x < right; x += side) {
		for (let y = top; y < bottom; y += side) waiting.push(cellAt(x + half, y + half, half));
	}
	let best = cellAt((left + right) / 2, (top + bottom) / 2, 0);
	while (waiting.length > 0) {
		// The most promising first; of equals, the one that has waited longest.
		let first = 0;
		for (let k = 1; k < waiting.length; k++) {
			if ((waiting[k]?.most ?? 0) > (waiting[first]?.most ?? 0)) first = k;
		}
		const [cell] = waiting.splice(first, 1);
		if (!cell) break;
		if (cell.inside > best.inside) best = cell;
		if (cell.most - best.inside <= Math.max(precision, 1)) break;
		const quarter = cell.half / 2;
		for (const [dx, dy] of QUARTERS) {
			waiting.push(cellAt(cell.x + dx * quarter, cell.y + dy * quarter, quarter));
		}
	}
	return best.inside > 0 ? { x: best.x, y: best.y, room: best.inside } : undefined;
}

function union(...rings: Ring[]): Paths64 {
	return apply(ClipType.Union, rings.map(path), []);
}

function less(outline: Paths64, ...rings: Ring[]): Paths64 {
	return apply(ClipType.Difference, outline, rings.map(path));
}

function box(left: number, top: number, right: number, bottom: number): Ring {
	return Float64Array.from([left, top, right, top, right, bottom, left, bottom]);
}

describe('the roomiest point of an area', () => {
	it('is the middle of a round area, as far from the edge as its radius', () => {
		const pole = poleOf(union(circle(4_000, -2_000, 10_000)), PRECISION);
		expect(pole?.x).toBeCloseTo(4_000, -2);
		expect(pole?.y).toBeCloseTo(-2_000, -2);
		expect(pole?.room).toBeGreaterThan(10_000 * (1 - CHORD_SHORTFALL) - PRECISION);
		expect(pole?.room).toBeLessThanOrEqual(10_000);
	});

	it('lies along the middle of a long area, half its width from the edge', () => {
		const pole = poleOf(union(box(0, 0, 90_000, 8_000)), PRECISION);
		expect(pole?.y).toBeCloseTo(4_000, -2);
		expect(pole?.room).toBeGreaterThan(4_000 - PRECISION);
		expect(pole?.x).toBeGreaterThanOrEqual(4_000 - PRECISION);
		expect(pole?.x).toBeLessThanOrEqual(86_000 + PRECISION);
	});

	it('is in the roomier of two parts, joined or apart', () => {
		const small = circle(0, 0, 5_000);
		const large = circle(40_000, 0, 9_000);
		for (const outline of [union(small, large), union(small, large, box(0, -500, 40_000, 500))]) {
			const pole = poleOf(outline, PRECISION);
			expect(pole?.x).toBeCloseTo(40_000, -3);
			expect(pole?.room).toBeGreaterThan(9_000 * (1 - CHORD_SHORTFALL) - PRECISION);
		}
	});

	it('keeps clear of a hole, and of the middle a hole has taken', () => {
		const ring = less(union(circle(0, 0, 20_000)), circle(0, 0, 10_000));
		const pole = poleOf(ring, PRECISION);
		const fromMiddle = Math.sqrt((pole?.x ?? 0) ** 2 + (pole?.y ?? 0) ** 2);
		expect(fromMiddle).toBeCloseTo(15_000, -3);
		expect(pole?.room).toBeGreaterThan(5_000 * (1 - 4 * CHORD_SHORTFALL) - PRECISION);
		expect(pole?.room).toBeLessThanOrEqual(5_000);
	});

	it('has none where nothing is enclosed', () => {
		expect(poleOf([], PRECISION)).toBeUndefined();
		expect(poleOf([path(Float64Array.from([0, 0, 10_000, 0]))], PRECISION)).toBeUndefined();
		expect(poleOf([path(box(0, 0, 10_000, 0))], PRECISION)).toBeUndefined();
	});

	it('says how far inside an outline a point lies: beyond it, less than nothing', () => {
		const square = union(box(0, 0, 10_000, 10_000));
		expect(insideBy(square, 5_000, 5_000)).toBe(5_000);
		expect(insideBy(square, 1_000, 5_000)).toBe(1_000);
		expect(insideBy(square, -3_000, 5_000)).toBe(-3_000);
	});

	it('lies inside any area, and no probe of the area has more room by more than the precision', () => {
		const blob = fc.record({
			x: fc.integer({ min: -30_000, max: 30_000 }),
			y: fc.integer({ min: -30_000, max: 30_000 }),
			radius: fc.integer({ min: 2_000, max: 15_000 }),
		});
		fc.assert(
			fc.property(
				fc.array(blob, { minLength: 1, maxLength: 5 }),
				fc.array(blob, { maxLength: 2 }),
				(added, removed) => {
					const outline = less(
						union(...added.map(({ x, y, radius }) => circle(x, y, radius))),
						...removed.map(({ x, y, radius }) => circle(x, y, radius / 2)),
					);
					const pole = poleOf(outline, PRECISION);
					if (!pole) {
						expect(outline).toEqual([]);
						return;
					}
					expect(pole.room).toBeGreaterThan(0);
					expect(insideBy(outline, pole.x, pole.y)).toBe(pole.room);
					const xs = outline.flatMap((ring) => ring.map(({ x }) => x));
					const ys = outline.flatMap((ring) => ring.map(({ y }) => y));
					const left = Math.min(...xs);
					const top = Math.min(...ys);
					const stepX = (Math.max(...xs) - left) / PROBES_A_SIDE;
					const stepY = (Math.max(...ys) - top) / PROBES_A_SIDE;
					for (let j = 0; j <= PROBES_A_SIDE; j++) {
						for (let i = 0; i <= PROBES_A_SIDE; i++) {
							const room = insideBy(outline, left + i * stepX, top + j * stepY);
							expect(room).toBeLessThanOrEqual(pole.room + PRECISION);
						}
					}
				},
			),
			{ numRuns: 40 },
		);
	});

	it('is the very point a search that measures every cell against every edge finds', () => {
		const blob = fc.record({
			x: fc.integer({ min: -30_000, max: 30_000 }),
			y: fc.integer({ min: -30_000, max: 30_000 }),
			radius: fc.integer({ min: 2_000, max: 15_000 }),
		});
		fc.assert(
			fc.property(
				fc.array(blob, { minLength: 1, maxLength: 8 }),
				fc.array(blob, { maxLength: 4 }),
				fc.constantFrom(0, PRECISION, 20 * PRECISION),
				(added, removed, precision) => {
					const outline = less(
						union(...added.map(({ x, y, radius }) => circle(x, y, radius))),
						...removed.map(({ x, y, radius }) => circle(x, y, radius / 2)),
					);
					expect(poleOf(outline, precision)).toEqual(poleByEveryEdge(outline, precision));
				},
			),
			{ numRuns: 60 },
		);
	});

	it('is that very point on an outline of many short edges, in rows a few edges deep', () => {
		// A coast: a ring of thousands of edges, with bays cut into it and islands beside it.
		const bays = Array.from({ length: 40 }, (_, k) => {
			const [cos, sin] = [Math.cos(k * 2.4), Math.sin(k * 2.4)];
			return circle(cos * 190_000, sin * 110_000, 9_000 + (k % 7) * 2_500, 160);
		});
		const coast = less(
			union(circle(0, 0, 200_000, 2_400), circle(260_000, 40_000, 30_000, 400)),
			...bays,
		);
		expect(coast.reduce((sum, ring) => sum + ring.length, 0)).toBeGreaterThan(3_000);
		for (const precision of [0, PRECISION, 2_500]) {
			expect(poleOf(coast, precision)).toEqual(poleByEveryEdge(coast, precision));
		}
	});

	it('is the same point however often it is asked for', () => {
		const outline = union(circle(0, 0, 9_000), circle(12_000, 3_000, 7_000));
		expect(poleOf(outline, PRECISION)).toEqual(poleOf(structuredClone(outline), PRECISION));
	});
});
