import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Crossings, type Segment } from './label-room';

const EXTENT = { minX: 0, minY: 0, maxX: 1_000, maxY: 1_000 };
const CELL = 50;

const coordinate = fc.double({ min: 0, max: 1_000, noNaN: true });
const segment = fc.tuple(coordinate, coordinate, coordinate, coordinate);
const sources = fc.array(fc.array(segment, { minLength: 1, maxLength: 8 }), {
	minLength: 2,
	maxLength: 6,
});

function wanted(lists: readonly (readonly Segment[])[], keep: (index: number) => boolean) {
	const map = new Map<string, () => Segment[]>();
	lists.forEach((list, index) => {
		if (keep(index)) map.set(`source ${index}`, () => [...list]);
	});
	return map;
}

describe('crossings', () => {
	// Regression: the length of road and water in a box was a sum of fractions in the order the
	// segments were filed, and a sum of fractions hangs on its order by its last bit. An index
	// kept through edits files what comes later last, so it could count a crossing more or
	// less than one gathered afresh.
	it('measures the road and water in a box the same however its sources were gathered', () => {
		fc.assert(
			fc.property(
				sources,
				fc.tuple(coordinate, coordinate, coordinate, coordinate),
				fc.double({ min: 0.5, max: 40, noNaN: true }),
				(lists, [x0, y0, x1, y1], stepM) => {
					const box = {
						minX: Math.min(x0, x1),
						minY: Math.min(y0, y1),
						maxX: Math.max(x0, x1),
						maxY: Math.max(y0, y1),
					};
					const fresh = new Crossings(CELL, EXTENT, 0);
					fresh.update(wanted(lists, () => true));
					// Every other source first, then the rest: those come last in every cell.
					const kept = new Crossings(CELL, EXTENT, 0);
					kept.update(wanted(lists, (index) => index % 2 === 1));
					kept.update(wanted(lists, () => true));
					// Some let go of and gathered again, often enough to number the segments anew.
					const churned = new Crossings(CELL, EXTENT, 0);
					churned.update(wanted(lists, () => true));
					churned.update(wanted(lists, (index) => index % 2 === 0));
					churned.update(wanted(lists, () => true));
					const measured = fresh.stepsIn(box, stepM);
					expect(Number.isInteger(measured)).toBe(true);
					expect(kept.stepsIn(box, stepM)).toBe(measured);
					expect(churned.stepsIn(box, stepM)).toBe(measured);
				},
			),
			{ numRuns: 500 },
		);
	});

	it('measures a segment by the part of it inside the box, to the nearest step', () => {
		const crossings = new Crossings(CELL, EXTENT, 0);
		crossings.update(
			new Map([
				['across', () => [[100, 500, 900, 500] as Segment]],
				['beside', () => [[100, 700, 900, 700] as Segment]],
			]),
		);
		const box = { minX: 300, minY: 400, maxX: 500, maxY: 600 };
		expect(crossings.stepsIn(box, 1)).toBe(200);
		expect(crossings.stepsIn(box, 3)).toBe(67);
		expect(crossings.stepsIn({ ...box, minY: 520 }, 1)).toBe(0);
	});
});
