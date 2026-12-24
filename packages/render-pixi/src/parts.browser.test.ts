// Parts: what is drawn over the surface, drawn in parts of the map, so that one thing changed
// redraws the part it is in and no other.
import type { Bounds } from '@map/scene';
import fc from 'fast-check';
import { Container, type Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { newGraphics, Parts, type PartsDrawing } from './parts';

const CELL_M = 1_000;
const REACH_M = 40;
/**
 * Listings tried for the order things are drawn in. Two that meet in a part neither begins in
 * come up about once in a few hundred: a hundred listings found them one run in four.
 */
const LISTINGS = 2_000;

interface Thing {
	id: string;
	key: string;
	x: number;
	y: number;
	/** How far it reaches from its point: what of the page it covers. */
	reachM?: number;
	/** Things of one tone cover each other unseen. */
	tone?: string;
}

const thing = (id: string, x: number, y: number, more: Partial<Thing> = {}): Thing => ({
	id,
	key: 'a',
	x,
	y,
	...more,
});
const boundsOf = ({ x, y, reachM = REACH_M }: Thing): Bounds => ({
	minX: x - reachM,
	minY: y - reachM,
	maxX: x + reachM,
	maxY: y + reachM,
});

/** Parts over one layer, with every drawing of a part's items written down. */
function parted(layers = 1) {
	const containers = Array.from({ length: layers }, () => new Container());
	const parts = new Parts<Thing>(containers, newGraphics);
	/** The ids each drawing was last painted with, and how many times anything was painted. */
	const painted = new Map<Graphics, string[]>();
	const paints: string[][] = [];
	const drawing = (
		clashes?: PartsDrawing<Thing>['clashes'],
		common = 'look',
	): PartsDrawing<Thing> => ({
		cellM: CELL_M,
		placed: (item) => ({ x: item.x, y: item.y, bounds: boundsOf(item) }),
		...(clashes ? { clashes } : {}),
		common,
		paint: (drawings, items) => {
			const ids = items.map(({ id }) => id);
			paints.push(ids);
			for (const each of drawings) painted.set(each, ids);
		},
	});
	/** What each layer holds, lowest first: the ids of each of its drawings. */
	const held = () =>
		containers.map((layer) => layer.children.map((child) => painted.get(child as Graphics) ?? []));
	return { parts, containers, paints, drawing, held };
}

/** Two things in the map's first part, one in the part east of it, one in the part south. */
const WEST = [thing('a', 100, 100), thing('b', 300, 200)];
const EAST = thing('c', 1_500, 100);
const SOUTH = thing('d', 100, 1_500);

describe('what is drawn over the surface, in parts of the map', () => {
	it('draws the things that begin in one part of the map as one drawing, in the order given', () => {
		const { parts, paints, drawing, held } = parted();
		parts.draw([...WEST, EAST, SOUTH], drawing());
		expect(paints).toEqual([['a', 'b'], ['c'], ['d']]);
		expect(held()).toEqual([[['a', 'b'], ['c'], ['d']]]);
		expect(parts.painted).toBe(3);
	});

	it('draws nothing again while nothing is another, and only the part of what is', () => {
		const { parts, paints, drawing } = parted();
		const all = [...WEST, EAST, SOUTH];
		parts.draw(all, drawing());
		parts.draw([...all], drawing());
		expect(paints).toHaveLength(3);
		// One thing with another fingerprint: its part is drawn again, with everything in it.
		const changed = [WEST[0] as Thing, { ...(WEST[1] as Thing), key: 'b' }, EAST];
		parts.draw([...changed, SOUTH], drawing());
		expect(paints.slice(3)).toEqual([['a', 'b']]);
		// One more thing, in the part to the east: that part alone.
		const more = thing('e', 1_700, 400);
		parts.draw([...changed, SOUTH, more], drawing());
		expect(paints.slice(4)).toEqual([['c', 'e']]);
		// One taken away, the last of its part: nothing is drawn, and its drawing is gone.
		const drawn = parts.painted;
		parts.draw([...changed, more], drawing());
		expect(parts.painted).toBe(drawn);
	});

	it('draws every part again when what they all depend on is another', () => {
		const { parts, paints, drawing } = parted();
		const all = [...WEST, EAST, SOUTH];
		parts.draw(all, drawing(undefined, 'light'));
		parts.draw(all, drawing(undefined, 'dark'));
		expect(paints).toHaveLength(6);
	});

	it('gives every part a drawing in each layer, and holds them in one order in all', () => {
		const { parts, drawing, held, containers } = parted(2);
		parts.draw([...WEST, EAST], drawing());
		expect(held()).toEqual([
			[['a', 'b'], ['c']],
			[['a', 'b'], ['c']],
		]);
		expect(containers[0]?.children[0]).not.toBe(containers[1]?.children[0]);
		// With nothing to draw the layers hold nothing.
		parts.draw([], drawing());
		expect(held()).toEqual([[], []]);
	});

	it('passes over the parts that do not show, by what their things cover of the page', () => {
		const { parts, drawing, containers } = parted();
		parts.draw([...WEST, EAST, SOUTH], drawing());
		const shown = () => containers[0]?.children.map(({ visible }) => visible);
		parts.cull({ minX: 0, minY: 0, maxX: 500, maxY: 500 });
		expect(shown()).toEqual([true, false, false]);
		// A thing shows as far as it reaches: the view need only touch what it covers.
		parts.cull({ minX: 1_500 + REACH_M - 1, minY: 0, maxX: 3_000, maxY: 90 });
		expect(shown()).toEqual([false, true, false]);
		parts.cull({ minX: -9_000, minY: -9_000, maxX: 9_000, maxY: 9_000 });
		expect(shown()).toEqual([true, true, true]);
	});

	it('draws a thing over one of another part listed before it, where the two overlap and clash', () => {
		const { parts, drawing, held } = parted();
		// Either side of the line between two parts, each reaching over it.
		const west = thing('w', CELL_M - 10, 500);
		const east = thing('e', CELL_M + 10, 500);
		const always = () => true;
		parts.draw([west, east], drawing(always));
		expect(held()).toEqual([[['w'], ['e']]]);
		parts.draw([east, west], drawing(always));
		expect(held()).toEqual([[['e'], ['w']]]);
		// What clashes with nothing stays in its part's first drawing, though listed after a clash.
		const before = thing('early', 1_800, 800);
		const after = thing('late', 1_900, 900);
		parts.draw([before, west, east, after], drawing(always));
		expect(held()).toEqual([[['early', 'late'], ['w'], ['e']]]);
	});

	// Regression: found by the property below. The two were looked for only in each other's
	// own parts, so where they met in a third they were drawn in whichever order their parts
	// came.
	it('draws a thing over one listed before it where the two meet in a part neither begins in', () => {
		const { parts, drawing, held } = parted();
		// One begins south-east of a corner of four parts and reaches north over it; the other
		// begins west of the corner and reaches east over it. They meet north-east of it.
		const fromSouth = thing('s', CELL_M + 153, CELL_M, { reachM: 153 });
		const fromWest = thing('w', 514, 361, { reachM: 486 });
		const always = () => true;
		parts.draw([fromSouth, fromWest], drawing(always));
		expect(held()).toEqual([[['s'], ['w']]]);
		// Listed the other way about, the other lies on top: its part comes after.
		parts.draw([fromWest, fromSouth], drawing(always));
		expect(held()).toEqual([[['w'], ['s']]]);
		// With something of the western part listed first, that part is drawn before the one
		// met and again after it: the order given holds for all three.
		const first = thing('first', 10, 10, { reachM: 1 });
		parts.draw([first, fromSouth, fromWest], drawing(always));
		expect(held()).toEqual([[['first'], ['s'], ['w']]]);
	});

	it('keeps to one level where nothing clashes: apart, or of one tone', () => {
		const { parts, drawing, held } = parted();
		const west = thing('w', CELL_M - 10, 500, { tone: 'ink' });
		const east = thing('e', CELL_M + 10, 500, { tone: 'ink' });
		const tones = (a: Thing, b: Thing) => a.tone !== b.tone;
		parts.draw([west, east, { ...EAST, tone: 'red' }], drawing(tones));
		expect(held()).toEqual([[['w'], ['e', 'c']]]);
		// Far apart, two things of different tones are drawn in either order unseen.
		parts.draw([west, { ...EAST, tone: 'red' }], drawing(tones));
		expect(held()).toEqual([[['w'], ['c']]]);
		// Overlapping within one part they are one drawing, painted in the order given.
		parts.draw(
			[thing('a', 100, 100, { tone: 'ink' }), thing('b', 110, 100, { tone: 'red' })],
			drawing(tones),
		);
		expect(held()).toEqual([[['a', 'b']]]);
	});

	it('draws any two that overlap and clash in the order they were given, whatever is listed', () => {
		const coordinate = fc.integer({ min: 0, max: 3 * CELL_M });
		const listed = fc.array(
			fc.record({ x: coordinate, y: coordinate, reachM: fc.integer({ min: 1, max: 600 }) }),
			{ minLength: 2, maxLength: 24 },
		);
		fc.assert(
			fc.property(listed, (places) => {
				const things = places.map((place, k) => thing(`t${k}`, place.x, place.y, place));
				const { parts, drawing, held } = parted();
				parts.draw(
					things,
					drawing(() => true),
				);
				// Where each thing is painted: which drawing, and after how many in that drawing.
				const drawn = new Map<string, [number, number]>();
				held()[0]?.forEach((ids, at) => {
					ids.forEach((id, within) => {
						drawn.set(id, [at, within]);
					});
				});
				expect(drawn.size).toBe(things.length);
				const overlapping = (a: Thing, b: Thing) => {
					const [p, q] = [boundsOf(a), boundsOf(b)];
					return p.maxX >= q.minX && p.minX <= q.maxX && p.maxY >= q.minY && p.minY <= q.maxY;
				};
				things.forEach((later, k) => {
					for (const earlier of things.slice(0, k)) {
						if (!overlapping(earlier, later)) continue;
						const [under = 0, first = 0] = drawn.get(earlier.id) ?? [];
						const [over = 0, second = 0] = drawn.get(later.id) ?? [];
						expect(under < over || (under === over && first < second)).toBe(true);
					}
				});
			}),
			{ numRuns: LISTINGS },
		);
	});

	it('is rid of every drawing when it is destroyed', () => {
		const { parts, drawing, containers } = parted(2);
		parts.draw([...WEST, EAST], drawing());
		parts.destroy();
		expect(containers.map((layer) => layer.children.length)).toEqual([0, 0]);
	});
});
