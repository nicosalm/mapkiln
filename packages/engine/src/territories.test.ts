import type { Ring } from '@map/scene';
import { area, ClipType, FillRule, intersect, type Paths64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { AreaOp } from './areas';
import { ringToPath } from './geometry';
import { regionAt } from './rings';
import { apply } from './surface';
import type { Watercourse } from './terrain/watercourses';
import {
	type Territories,
	TerritoryCache,
	type TerritoryView,
	territories,
	territoryAreas,
} from './territories';
import { circle, FRAME, METERS_PER_MM } from './test-fixtures';

const SNAP_M = 40_000;
const EASE_M = 40_000;
const VIEW: TerritoryView = {
	frame: FRAME,
	metersPerMm: METERS_PER_MM,
	snapM: SNAP_M,
	easeM: EASE_M,
};
const ISLAND_M = 600_000;
const UNITS_PER_M = 1 / FRAME.quantumM;
const LAND: Paths64 = apply(
	ClipType.Union,
	[ringToPath(circle(0, 0, ISLAND_M), FRAME.quantumM, 0)],
	[],
);
/** A river's points are this far apart. */
const STEP_M = 10_000;

let nextId = 0;

function paint(value: string | null, shape: Ring): AreaOp {
	nextId += 1;
	return { id: `pol_${nextId}`, value, shape: [shape], corridorM: 0, roughness: 0 };
}

function box(left: number, top: number, right: number, bottom: number): Ring {
	return Float64Array.from([left, top, right, top, right, bottom, left, bottom]);
}

/** A river running south along x = `at(y)`, from the island's north shore to its south. */
function river(
	at: (y: number) => number,
	fromY = -ISLAND_M * 1.1,
	toY = ISLAND_M * 1.1,
): Watercourse {
	const count = Math.round((toY - fromY) / STEP_M) + 1;
	const course = new Float64Array(count * 2);
	const halves = new Float64Array(count).fill(1_500);
	for (let i = 0; i < count; i++) {
		const y = fromY + i * STEP_M;
		course[i * 2] = at(y);
		course[i * 2 + 1] = y;
	}
	const level = new Float64Array(count);
	return { course, halves, levels: level, beds: level, drops: level };
}

const STRAIGHT = river(() => 0);

/** Every polity the tests paint for, but for `e_ghost`, which there is not. */
const HOLDERS = ['e_west', 'e_east', 'e_all', 'e_a', 'e_b', 'e_c', 'e_lost'];

function derived(
	ops: readonly AreaOp[],
	courses: readonly Watercourse[],
	cache = new TerritoryCache(),
	view = VIEW,
	holders: readonly string[] = HOLDERS,
): Territories {
	return territories(ops, holders, LAND, courses, view, cache);
}

/** Who holds a point given in meters. */
function holder({ outlines }: Territories, x: number, y: number): string | undefined {
	for (const [id, outline] of outlines) {
		if (regionAt(outline, x * UNITS_PER_M, y * UNITS_PER_M)) return id;
	}
	return undefined;
}

const sizeOf = (paths: Paths64) => paths.reduce((sum, ring) => sum + area(ring), 0);
/**
 * Outlines are in whole coordinate units, so two that share an edge may each round a point of
 * it their own way: ground told twice or not at all by that is less than this share of the land.
 */
const ROUNDING = sizeOf(LAND) * 1e-6;

/**
 * Where two borders part within reach of a watercourse, each outline is drawn toward the water
 * by its own points, and what one cuts off at the corner the other may not. Over 3,000 random
 * paintings the most any two territories held twice was 12 km² of this island's 1.1 million:
 * three times that share is allowed. A border carried by one side and not the other would be
 * thousands of square kilometers.
 */
const PARTING = sizeOf(LAND) * 3e-5;

/** Whether no two territories hold the same ground, to within an allowance. */
function disjoint({ outlines }: Territories, allowance = ROUNDING): boolean {
	const all = [...outlines.values()];
	return all.every((one, i) =>
		all.slice(i + 1).every((other) => sizeOf(intersect(one, other, FillRule.NonZero)) <= allowance),
	);
}

/** How far two territories fall short of holding all the land between them. */
function unheld(made: Territories, ...ids: string[]): number {
	const held = ids.reduce((sum, id) => sum + sizeOf(made.outlines.get(id) ?? []), 0);
	return Math.abs(sizeOf(LAND) - held);
}

/** The west painted a little over the river here and short of it there; the east likewise. */
const WEST = paint('e_west', box(-ISLAND_M * 2, -ISLAND_M * 2, 15_000, ISLAND_M * 2));
const EAST = paint('e_east', box(15_000, -ISLAND_M * 2, ISLAND_M * 2, ISLAND_M * 2));

describe('territories', () => {
	it('are what was painted, cut to the land, where no watercourse is near', () => {
		const made = derived([WEST, EAST], []);
		expect([...made.outlines.keys()]).toEqual(['e_west', 'e_east']);
		expect(holder(made, -200_000, 0)).toBe('e_west');
		expect(holder(made, 10_000, 0)).toBe('e_west');
		expect(holder(made, 20_000, 0)).toBe('e_east');
		expect(holder(made, ISLAND_M + 50_000, 0)).toBeUndefined();
		expect(disjoint(made)).toBe(true);
		expect(unheld(made, 'e_west', 'e_east')).toBeLessThanOrEqual(ROUNDING);
	});

	it('take the watercourse for their border where it was painted near one', () => {
		const made = derived([WEST, EAST], [STRAIGHT]);
		for (const y of [-400_000, -150_000, 0, 220_000, 450_000]) {
			expect(holder(made, -1_000, y)).toBe('e_west');
			expect(holder(made, 1_000, y)).toBe('e_east');
		}
		expect(disjoint(made)).toBe(true);
		expect(unheld(made, 'e_west', 'e_east')).toBeLessThanOrEqual(ROUNDING);
	});

	it('follow the watercourse when the land moves it, and leave no sliver between them', () => {
		const cache = new TerritoryCache();
		// The river swings either side of where the border was painted, never out of its reach.
		const swing = (y: number) => 10_000 + 20_000 * Math.sin(y / 120_000);
		const bent = river(swing);
		for (const course of [STRAIGHT, bent, STRAIGHT]) {
			const made = derived([WEST, EAST], [course], cache);
			for (let y = -500_000; y <= 500_000; y += 50_000) {
				const at = course === bent ? swing(y) : 0;
				expect(holder(made, at - 1_500, y)).toBe('e_west');
				expect(holder(made, at + 1_500, y)).toBe('e_east');
			}
			expect(disjoint(made)).toBe(true);
			expect(unheld(made, 'e_west', 'e_east')).toBeLessThanOrEqual(ROUNDING);
			expect(made).toEqual(derived([WEST, EAST], [course]));
		}
	});

	it('keep the border where it was painted once the watercourse is farther off than a border reaches', () => {
		const far = river(() => 15_000 + SNAP_M * 3);
		const made = derived([WEST, EAST], [far]);
		expect(holder(made, 10_000, 0)).toBe('e_west');
		expect(holder(made, 20_000, 0)).toBe('e_east');
		expect(holder(made, 15_000 + SNAP_M * 3 - 2_000, 0)).toBe('e_east');
	});

	it('leave a watercourse inside one territory alone: the territory is the outline it was', () => {
		const cache = new TerritoryCache();
		const whole = [paint('e_all', box(-ISLAND_M * 2, -ISLAND_M * 2, ISLAND_M * 2, ISLAND_M * 2))];
		const without = derived(whole, [], cache).outlines.get('e_all');
		const inner = river(() => 0, -300_000, 300_000);
		expect(derived(whole, [inner], cache).outlines.get('e_all')).toBe(without);
	});

	it('give a bank to no one where no one holds the ground beyond it', () => {
		const made = derived(
			[paint('e_west', box(-ISLAND_M * 2, -ISLAND_M * 2, 20_000, ISLAND_M * 2))],
			[STRAIGHT],
		);
		expect(holder(made, -1_500, 0)).toBe('e_west');
		expect(holder(made, 1_500, 0)).toBeUndefined();
		expect(holder(made, 18_000, 100_000)).toBeUndefined();
	});

	it('let the border leave the watercourse where it was painted away from it', () => {
		// South of the middle the west was painted far east of the river: beyond a border's reach.
		const south = paint('e_west', box(0, 0, 200_000, ISLAND_M * 2));
		const made = derived([WEST, EAST, south], [STRAIGHT]);
		expect(holder(made, 1_500, -300_000)).toBe('e_east');
		expect(holder(made, 100_000, 300_000)).toBe('e_west');
		expect(holder(made, 205_000, 300_000)).toBe('e_east');
		expect(disjoint(made)).toBe(true);
	});

	it('clear what a later stroke clears, and hold nothing once all of it is cleared', () => {
		const cleared = [WEST, EAST, paint(null, box(-ISLAND_M * 2, -ISLAND_M * 2, ISLAND_M * 2, 0))];
		const made = derived(cleared, [STRAIGHT]);
		expect(holder(made, -100_000, -100_000)).toBeUndefined();
		expect(holder(made, -100_000, 100_000)).toBe('e_west');
		const none = derived([WEST, paint(null, circle(0, 0, ISLAND_M * 2))], [STRAIGHT]);
		expect(none.outlines.size).toBe(0);
		expect(none.edges).toHaveLength(0);
	});

	it('give the ground painted for a polity that is not there to no one, taken from whoever held it', () => {
		const ghost = paint('e_ghost', box(-200_000, -100_000, 200_000, 100_000));
		const made = derived([WEST, EAST, ghost], [STRAIGHT]);
		expect([...made.outlines.keys()]).toEqual(['e_west', 'e_east']);
		expect(holder(made, -100_000, 0)).toBeUndefined();
		expect(holder(made, 100_000, 0)).toBeUndefined();
		expect(holder(made, -100_000, 200_000)).toBe('e_west');
		expect(holder(made, 100_000, -200_000)).toBe('e_east');
		// The same strokes with the polity there: it holds what was painted for it.
		const cache = new TerritoryCache();
		const without = derived([WEST, EAST, ghost], [STRAIGHT], cache);
		const withIt = derived([WEST, EAST, ghost], [STRAIGHT], cache, VIEW, [...HOLDERS, 'e_ghost']);
		expect(holder(withIt, 100_000, 0)).toBe('e_ghost');
		expect(withIt).not.toBe(without);
		// And gone again, the others are the very outlines they were.
		const again = derived([WEST, EAST, ghost], [STRAIGHT], cache);
		expect(again).toEqual(without);
	});

	it('tell which of their edges run overland: not those along a shore or a watercourse', () => {
		// The river carries the border in the north; in the south it was painted away from it.
		const south = paint('e_west', box(0, 0, 200_000, ISLAND_M * 2));
		const made = derived([WEST, EAST, south], [STRAIGHT]);
		const kinds = { shore: 0, river: 0, overland: 0 };
		for (let i = 0; i < made.overland.length; i++) {
			const midX = ((made.edges[i * 4] ?? 0) + (made.edges[i * 4 + 2] ?? 0)) / 2;
			const midY = ((made.edges[i * 4 + 1] ?? 0) + (made.edges[i * 4 + 3] ?? 0)) / 2;
			const fromMiddle = Math.sqrt(midX * midX + midY * midY);
			const onShore = Math.abs(fromMiddle - ISLAND_M) < ISLAND_M * 0.002;
			const onRiver = Math.abs(midX) < 50 && midY < 0;
			if (onShore) kinds.shore += 1;
			if (onRiver) kinds.river += 1;
			if (made.overland[i]) kinds.overland += 1;
			expect(made.overland[i]).toBe(onShore || onRiver ? 0 : 1);
		}
		expect(kinds.shore).toBeGreaterThan(50);
		expect(kinds.river).toBeGreaterThan(20);
		expect(kinds.overland).toBeGreaterThan(4);
		// Each edge is its territory's, and the territories are listed in their order.
		expect(new Set(made.holder)).toEqual(new Set([0, 1]));
	});

	it('are kept while what they are made from stands, and are the outlines they were after a change elsewhere', () => {
		const cache = new TerritoryCache();
		const first = derived([WEST, EAST], [STRAIGHT], cache);
		expect(derived([WEST, EAST], [STRAIGHT], cache)).toBe(first);
		expect(cache.worked).toBe(1);
		// Another river, far from any border: worked out again, and the very same territories.
		const elsewhere = river(() => -400_000, -200_000, 200_000);
		expect(derived([WEST, EAST], [STRAIGHT, elsewhere], cache)).toBe(first);
		expect(cache.worked).toBe(2);
		// A stroke that changes one territory leaves the other the outline it was.
		const more = paint('e_west', box(-ISLAND_M * 2, 200_000, 150_000, 300_000));
		const edited = derived([WEST, EAST, more], [STRAIGHT, elsewhere], cache);
		expect(edited).not.toBe(first);
		expect(holder(edited, 100_000, 250_000)).toBe('e_west');
		expect(edited).toEqual(derived([WEST, EAST, more], [STRAIGHT, elsewhere]));
	});

	it('are carried again only where the water an outline reads has changed', () => {
		// The west and the east meet on the river; the north lies across both, far from any water.
		const north = paint('e_a', box(-ISLAND_M * 2, -ISLAND_M * 2, ISLAND_M * 2, -ISLAND_M * 0.8));
		const south = river(() => 0, -ISLAND_M * 0.5);
		const cache = new TerritoryCache();
		const first = derived([WEST, EAST, north], [south], cache);
		expect(cache.snapped).toBe(3);
		// The river runs wider, and another rises far from every border: nothing is carried again.
		const wider = { ...south, halves: south.halves.map((half) => half * 2) };
		const elsewhere = river(() => -400_000, -100_000, 100_000);
		expect(derived([WEST, EAST, north], [wider, elsewhere], cache)).toBe(first);
		expect(cache.snapped).toBe(3);
		// It bends where the west and the east meet: those two are carried again, the north is not.
		const bent = river((y) => (y > 200_000 ? 30_000 : 0), -ISLAND_M * 0.5);
		const moved = derived([WEST, EAST, north], [bent, elsewhere], cache);
		expect(cache.snapped).toBe(5);
		expect(moved.outlines.get('e_a')).toBe(first.outlines.get('e_a'));
		expect(moved.outlines.get('e_west')).not.toBe(first.outlines.get('e_west'));
		expect(moved).toEqual(derived([WEST, EAST, north], [bent, elsewhere]));
	});

	it('are not carried again when a stroke for another polity only comes near what they hold', () => {
		const round = paint('e_a', circle(-200_000, 0, 150_000));
		const cache = new TerritoryCache();
		const first = derived([round], [STRAIGHT], cache);
		expect(cache.snapped).toBe(1);
		const painted = cache.areas.fold.fold([round], FRAME).get('e_a');
		// In a corner of the box around the round realm, clear of its ground: the fold cuts its
		// paint again, to what it was.
		const corner = paint('e_b', box(-340_000, -140_000, -330_000, -130_000));
		const second = derived([round, corner], [STRAIGHT], cache);
		const cutAgain = cache.areas.fold.fold([round, corner], FRAME).get('e_a');
		expect(cutAgain).not.toBe(painted);
		expect(cutAgain).toEqual(painted);
		expect(cache.snapped).toBe(2);
		expect(second.outlines.get('e_a')).toBe(first.outlines.get('e_a'));
		expect(second).toEqual(derived([round, corner], [STRAIGHT]));
	});

	it('stay a partition of the land, with ground far from any watercourse as it was painted, whatever is painted', () => {
		const stroke = fc.record({
			holder: fc.constantFrom('e_a', 'e_b', 'e_c', null),
			x: fc.integer({ min: -500_000, max: 500_000 }),
			y: fc.integer({ min: -500_000, max: 500_000 }),
			radius: fc.integer({ min: 60_000, max: 400_000 }),
		});
		const bend = fc.record({
			swing: fc.integer({ min: 0, max: 60_000 }),
			length: fc.integer({ min: 80_000, max: 300_000 }),
			at: fc.integer({ min: -200_000, max: 200_000 }),
		});
		fc.assert(
			fc.property(
				fc.array(stroke, { minLength: 1, maxLength: 6 }),
				bend,
				(strokes, { swing, length, at }) => {
					const ops = strokes.map(({ holder: value, x, y, radius }) =>
						paint(value, circle(x, y, radius)),
					);
					const course = river((y) => at + swing * Math.sin(y / length));
					const made = derived(ops, [course]);
					const painted = derived(ops, []);
					expect(disjoint(made, PARTING)).toBe(true);
					const held = [...made.outlines.values()].reduce(
						(sum, outline) => sum + sizeOf(outline),
						0,
					);
					expect(held).toBeLessThanOrEqual(sizeOf(LAND) + PARTING);
					for (let y = -450_000; y <= 450_000; y += 150_000) {
						for (let x = -450_000; x <= 450_000; x += 150_000) {
							const fromRiver = Math.abs(x - (at + swing * Math.sin(y / length)));
							if (fromRiver > SNAP_M * 2 + swing) {
								expect(holder(made, x, y)).toBe(holder(painted, x, y));
							}
						}
					}
				},
			),
			{ numRuns: 40 },
		);
	});
});

describe('where a polity’s name stands', () => {
	const polities = [
		{ id: 'e_west', classId: 'realm', color: 1 },
		{ id: 'e_east', classId: 'realm', color: 2 },
		{ id: 'e_gone', classId: 'realm', color: 3 },
	];
	const view = { frame: FRAME, metersPerMm: METERS_PER_MM };

	it('is where its territory is roomiest, in the order the polities were given', () => {
		const cache = new TerritoryCache();
		const ops = [WEST, EAST];
		const areas = territoryAreas(polities, derived(ops, [STRAIGHT], cache), ops, view, cache);
		expect(areas.map(({ id }) => id)).toEqual(['e_west', 'e_east', 'e_gone']);
		const [west, east, gone] = areas;
		expect(west?.x).toBeLessThan(-100_000);
		expect(east?.x).toBeGreaterThan(100_000);
		expect(west?.size).toBeCloseTo(east?.size ?? 0, -6);
		expect(gone).toMatchObject({ outline: [], size: 0, x: 0, y: 0 });
	});

	it('is found afresh at another scale: what was found at one is not what another would find', () => {
		// Land of no simple shape: where it is roomiest takes looking for.
		const ops = [
			paint('e_west', circle(-250_000, 60_000, 180_000)),
			paint('e_west', circle(-380_000, -150_000, 140_000)),
			paint('e_east', circle(300_000, 0, 150_000)),
		];
		const cache = new TerritoryCache();
		const made = derived(ops, [], cache);
		const spots = (found: ReturnType<typeof territoryAreas>) => found.map(({ x, y }) => ({ x, y }));
		// A name stands within a quarter of a millimeter on paper of the roomiest point: at a
		// scale forty times smaller that is forty times as far on the ground.
		const coarse = { frame: FRAME, metersPerMm: METERS_PER_MM * 40 };
		const coarsely = spots(territoryAreas(polities, made, ops, coarse, cache));
		const kept = spots(territoryAreas(polities, made, ops, view, cache));
		expect(kept).toEqual(spots(territoryAreas(polities, made, ops, view, new TerritoryCache())));
		expect(kept).not.toEqual(coarsely);
	});

	it('is the middle of what was painted where its land is too thin to hold a name, wherever that middle moves', () => {
		const cache = new TerritoryCache();
		// One coordinate unit a side: the only point looked at lies on its edge, not inside it.
		const sliver: Paths64 = [
			[
				{ x: 0, y: 0, z: 0 },
				{ x: 1, y: 0, z: 0 },
				{ x: 0, y: 1, z: 0 },
			],
		];
		const made: Territories = {
			...derived([], [], cache),
			outlines: new Map([['e_west', sliver]]),
		};
		const west = [{ id: 'e_west', classId: 'realm', color: 1 }];
		const first = [paint('e_west', box(-100_000, -100_000, 100_000, 100_000))];
		const [before] = territoryAreas(west, made, first, view, cache);
		expect(before).toMatchObject({ outline: [], x: 0, y: 0 });
		// More is painted for it, all of it at sea: its land is the very outline it was.
		const more = [...first, paint('e_west', box(300_000, 300_000, 500_000, 500_000))];
		const [after] = territoryAreas(west, made, more, view, cache);
		expect(after).toMatchObject({ outline: [], x: 200_000, y: 200_000 });
	});

	it('is where it was put while that is on its territory, and where it was painted once it holds nothing', () => {
		const cache = new TerritoryCache();
		const ops = [WEST, EAST];
		const put = { x: -300_000, y: 200_000 };
		const made = derived(ops, [STRAIGHT], cache);
		const [west] = territoryAreas(
			[{ id: 'e_west', classId: 'realm', color: 1, stand: put }],
			made,
			ops,
			view,
			cache,
		);
		expect(west).toMatchObject(put);
		const [astray] = territoryAreas(
			[{ id: 'e_west', classId: 'realm', color: 1, stand: { x: 300_000, y: 0 } }],
			made,
			ops,
			view,
			cache,
		);
		expect(astray?.x).toBeLessThan(0);
		const lost = [
			paint('e_lost', circle(200_000, 100_000, 50_000)),
			paint(null, circle(0, 0, ISLAND_M)),
		];
		const [nowhere] = territoryAreas(
			[{ id: 'e_lost', classId: 'realm', color: 1 }],
			derived(lost, []),
			lost,
			view,
			cache,
		);
		expect(nowhere).toMatchObject({ outline: [], x: 200_000, y: 100_000 });
	});
});
