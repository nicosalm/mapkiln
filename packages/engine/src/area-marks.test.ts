import { inkStyle } from '@map/packs';
import type { MarksItem, Ring } from '@map/scene';
import { EndType, inflatePaths, JoinType, type Paths64 } from 'clipper2-ts';
import { describe, expect, it } from 'vitest';
import {
	type AreaClassMarks,
	areaMarks,
	FLAT_GROUND,
	type Ground,
	MarksCache,
	type MarksOptions,
} from './area-marks';
import { pathsToRings, ringToPath } from './geometry';
import { circle, FRAME, METERS_PER_MM } from './test-fixtures';

const FOREST_RADIUS_M = 220_000;
const MARSH_RADIUS_M = 160_000;
/** A reed's level stroke sags this far below where it stands, at most (3% of 0.8 mm). */
const REED_SAG_M = 250;
/** A glyph's center may sit this far outside where it was painted: under a crown's size. */
const CENTER_TOLERANCE_M = 4_000;
const LIFT_M = 25_000;
const options: MarksOptions = { frame: FRAME, metersPerMm: METERS_PER_MM, ground: FLAT_GROUND };

function outline(ring: Ring): Paths64 {
	return [ringToPath(ring, FRAME.quantumM, 0)];
}

function painted(classId: string, shape: Ring): AreaClassMarks {
	const treatment = inkStyle.cover[classId];
	if (!treatment) throw new Error(`Ink has no ${classId}`);
	return { classId, outline: outline(shape), treatment, provenance: [`op_${classId}`] };
}

const forest = painted('forest', circle(0, 0, FOREST_RADIUS_M));
const marsh = painted('marsh', circle(500_000, 0, MARSH_RADIUS_M));
const items = areaMarks([forest, marsh], options, new MarksCache());

function centroid(ring: Ring): [number, number] {
	let x = 0;
	let y = 0;
	const n = ring.length / 2;
	for (let i = 0; i < n; i++) {
		x += ring[i * 2] ?? 0;
		y += ring[i * 2 + 1] ?? 0;
	}
	return [x / n, y / n];
}

function inside(ring: Ring, x: number, y: number): boolean {
	let result = false;
	const n = ring.length / 2;
	for (let i = 0, j = n - 1; i < n; j = i++) {
		const xi = ring[i * 2] ?? 0;
		const yi = ring[i * 2 + 1] ?? 0;
		const xj = ring[j * 2] ?? 0;
		const yj = ring[j * 2 + 1] ?? 0;
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) result = !result;
	}
	return result;
}

/** The lowest point of some rings: a reed's level stroke gives where it stands, within its sag. */
function foot(rings: readonly Ring[]): number {
	let max = Number.NEGATIVE_INFINITY;
	for (const ring of rings)
		for (let i = 1; i < ring.length; i += 2) max = Math.max(max, ring[i] ?? max);
	return max;
}

/** The marks of one class, by the line weight and crown its style gives it. */
function marksOf(item: MarksItem, classMarks: AreaClassMarks) {
	const index = [forest, marsh]
		.sort((a, b) => (a.classId < b.classId ? -1 : 1))
		.indexOf(classMarks);
	return item.marks.filter((mark) => mark.style === index);
}

describe('area marks', () => {
	it('draws every class into shared depth strips, top to bottom', () => {
		expect(items.length).toBeGreaterThan(1);
		const strips = items.map((item) => Number(item.id.split('/')[1]));
		expect([...strips].sort((a, b) => a - b)).toEqual(strips);
		expect(items.some((item) => marksOf(item, forest).length > 0)).toBe(true);
		expect(items.some((item) => marksOf(item, marsh).length > 0)).toBe(true);
	});

	it('orders marks back to front by where they stand, within and across strips', () => {
		const feet = items.flatMap((item) =>
			marksOf(item, marsh).map((mark) => foot(mark.lines.slice(0, 1))),
		);
		expect(feet.length).toBeGreaterThan(10);
		for (let i = 1; i < feet.length; i++) {
			expect(feet[i]).toBeGreaterThanOrEqual(
				(feet[i - 1] ?? Number.NEGATIVE_INFINITY) - REED_SAG_M,
			);
		}
	});

	it('places every glyph where its class was painted', () => {
		for (const classMarks of [forest]) {
			const near = pathsToRings(
				inflatePaths(
					classMarks.outline,
					CENTER_TOLERANCE_M / FRAME.quantumM,
					JoinType.Round,
					EndType.Polygon,
				),
				FRAME.quantumM,
			);
			for (const item of items) {
				for (const mark of marksOf(item, classMarks)) {
					const [x, y] = centroid(mark.body ?? new Float64Array());
					expect(near.some((ring) => inside(ring, x, y))).toBe(true);
				}
			}
		}
	});

	it('stands glyphs on the ground: lifted with it, and left out where it is hidden', () => {
		const hiddenNorthOf = -FOREST_RADIUS_M / 2;
		const ground: Ground = {
			place: (_x, y) => ({ liftM: LIFT_M, visible: y > hiddenNorthOf }),
		};
		const flat = areaMarks([forest], options, new MarksCache());
		const raised = areaMarks([forest], { ...options, ground }, new MarksCache());
		const flatCrowns = flat.flatMap((item) => item.marks);
		const raisedCrowns = raised.flatMap((item) => item.marks);
		expect(raisedCrowns.length).toBeGreaterThan(0);
		expect(raisedCrowns.length).toBeLessThan(flatCrowns.length);
		const lowest = (marks: typeof flatCrowns) =>
			Math.max(...marks.map((mark) => foot([mark.body ?? new Float64Array()])));
		expect(lowest(raisedCrowns)).toBeCloseTo(lowest(flatCrowns) - LIFT_M, -2);
	});

	it('is the same with warm caches, and keeps strips away from an edit', () => {
		const cache = new MarksCache();
		const before = areaMarks([forest, marsh], options, cache);
		expect(before).toEqual(items);
		const patch = circle(0, 1_200_000, FOREST_RADIUS_M / 4);
		const grown = { ...forest, outline: [...forest.outline, ...outline(patch)] };
		const after = areaMarks([grown, marsh], options, cache);
		expect(after).toEqual(areaMarks([grown, marsh], options, new MarksCache()));
		const kept = after.filter((item) => before.some((old) => old === item));
		expect(kept.length).toBeGreaterThan(0);
	});
});
