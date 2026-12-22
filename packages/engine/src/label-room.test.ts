import type { Bounds } from '@map/scene';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Changes, Crossings, grown, meetsBox, Near, NearBoxes, type Segment } from './label-room';
import { sameItems } from './same-items';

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

/** A box, now and then one turned inside out: its least x past its most. */
const box = fc
	.tuple(coordinate, coordinate, coordinate, coordinate, fc.boolean())
	.map(([x0, y0, x1, y1, turned]): Bounds => {
		const minX = Math.min(x0, x1);
		const maxX = Math.max(x0, x1);
		return {
			minX: turned ? maxX + 1 : minX,
			minY: Math.min(y0, y1),
			maxX: turned ? minX : maxX,
			maxY: Math.max(y0, y1),
		};
	});
/** Few enough to be looked through one by one, and enough to be sorted into cells. */
const FEW = 8;
const MANY = 80;

describe('changes', () => {
	it('tell a box near a change as cells sorted afresh do, however many changes there are', () => {
		fc.assert(
			fc.property(
				fc.oneof(
					fc.array(box, { maxLength: FEW }),
					fc.array(box, { minLength: FEW, maxLength: MANY }),
				),
				fc.array(box, { minLength: 1, maxLength: FEW }),
				(changed, asked) => {
					const changes = new Changes(CELL, EXTENT);
					const cells = new Near(CELL, EXTENT);
					const inCells = (each: Bounds) => {
						let met = false;
						cells.visit(each, () => {
							met = true;
						});
						return met;
					};
					changed.forEach((each, index) => {
						changes.add(each);
						cells.add(index, each.minX, each.minY, each.maxX, each.maxY);
						// One asked about between two changes is told by those so far.
						const [first] = asked;
						if (first) expect(changes.meets(first)).toBe(inCells(first));
					});
					for (const each of asked) expect(changes.meets(each)).toBe(inCells(each));
				},
			),
			{ numRuns: 500 },
		);
	});

	it('are near nothing while there are none', () => {
		const changes = new Changes(CELL, EXTENT);
		expect(changes.count).toBe(0);
		expect(changes.meets(EXTENT)).toBe(false);
	});
});

describe('boxes near a box', () => {
	it('are all found, asked about seldom or often, and as more are given', () => {
		fc.assert(
			fc.property(
				fc.array(box, { minLength: 1, maxLength: MANY }),
				fc.array(box, { minLength: 1, maxLength: MANY }),
				fc.double({ min: 0, max: 60, noNaN: true }),
				(given, asked, apart) => {
					const boxes = new NearBoxes(CELL, EXTENT);
					const held: Bounds[] = [];
					asked.forEach((each, turn) => {
						// One more is given before each asking, while there are more to give.
						const next = given[turn];
						if (next && next.minX <= next.maxX) {
							boxes.add(next.minX, next.minY, next.maxX, next.maxY);
							held.push(next);
						}
						const found = new Set<number>();
						boxes.visit(grown(each, apart), (index) => {
							const other = held[index];
							if (other && meetsBox(each, other, apart)) found.add(index);
						});
						const meeting = held.flatMap((other, index) =>
							meetsBox(each, other, apart) ? [index] : [],
						);
						expect([...found].sort((a, b) => a - b)).toEqual(meeting);
					});
					expect(boxes.count).toBe(held.length);
				},
			),
			{ numRuns: 500 },
		);
	});
});

describe('lists', () => {
	it('are the same only where they hold the very same things in the same order', () => {
		const [a, b] = [{}, {}];
		expect(sameItems([a, b], [a, b])).toBe(true);
		expect(sameItems([a, b], [b, a])).toBe(false);
		expect(sameItems([a], [a, b])).toBe(false);
		expect(sameItems([a], [{}])).toBe(false);
		expect(sameItems([], [])).toBe(true);
	});
});
