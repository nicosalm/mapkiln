import type { Bounds, Ring } from '@map/scene';
import { area, ClipType, FillRule, type Paths64, union, xor } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ringToPath } from './geometry';
import { type NamedArea, STANDING } from './named-area';
import { contains } from './ring-edges';
import { apply, NO_SOURCE } from './surface';
import { circle, FRAME, METERS_PER_MM } from './test-fixtures';
import {
	coastRound,
	endedAtShores,
	ZONES,
	type Zone,
	ZoneCache,
	type ZoneOp,
	zoneAreas,
	zoneStanding,
} from './zones';

const EXTENT: Bounds = { minX: -4_000_000, minY: -2_000_000, maxX: 4_000_000, maxY: 2_000_000 };
const VIEW = { frame: FRAME, extent: EXTENT, metersPerMm: METERS_PER_MM };
const FIELD = { x: -500_000, y: 100_000, radius: 200_000 };
const UNITS_PER_M = 1 / FRAME.quantumM;
/** A circle drawn through 96 points, its corners rounded, encloses this share less than a true one, at most. */
const POLYGON_SHORTFALL = 0.002;
const STAND_WITHIN_M = STANDING.withinMm * METERS_PER_MM;

let nextId = 0;

function stroke(shape: Ring, adds = true): ZoneOp {
	nextId += 1;
	return { id: `zop_${nextId}`, shape: [shape], adds };
}

const path = (ring: Ring) => ringToPath(ring, FRAME.quantumM, NO_SOURCE);

function zone(id: string, ...ops: ZoneOp[]): Zone {
	return { id, classId: 'area', ops };
}

function derived(zones: readonly Zone[], cache = new ZoneCache()): NamedArea[] {
	return zoneAreas(zones, VIEW, cache);
}

/** The ground a zone covers, in square meters. */
function groundM2({ outline }: NamedArea): number {
	return outline.reduce((sum, ring) => sum + area(ring), 0) / (UNITS_PER_M * UNITS_PER_M);
}

function insideOutline(outline: Paths64, x: number, y: number): boolean {
	return (
		outline.filter((ring) => contains(ring, x * UNITS_PER_M, y * UNITS_PER_M)).length % 2 === 1
	);
}

const disc = (radius: number) => Math.PI * radius * radius;

const areaOf = (outline: Paths64) => outline.reduce((sum, ring) => sum + area(ring), 0);

const lengthOf = (ring: Paths64[number]) =>
	ring.reduce((sum, { x, y }, k) => {
		const before = ring.at(k - 1);
		return before ? sum + Math.hypot(x - before.x, y - before.y) : sum;
	}, 0);

describe('a zone’s ground', () => {
	it('is the ground its stroke took in, with its name where that is roomiest', () => {
		const [field] = derived([zone('z_field', stroke(circle(FIELD.x, FIELD.y, FIELD.radius)))]);
		expect(field).toMatchObject({ id: 'z_field', classId: 'area' });
		expect(groundM2(field as NamedArea)).toBeGreaterThan(
			disc(FIELD.radius) * (1 - POLYGON_SHORTFALL),
		);
		expect(groundM2(field as NamedArea)).toBeLessThanOrEqual(disc(FIELD.radius));
		expect(field?.size).toBeCloseTo(groundM2(field as NamedArea) * UNITS_PER_M * UNITS_PER_M, 0);
		expect(Math.abs((field?.x ?? 0) - FIELD.x)).toBeLessThanOrEqual(STAND_WITHIN_M);
		expect(Math.abs((field?.y ?? 0) - FIELD.y)).toBeLessThanOrEqual(STAND_WITHIN_M);
	});

	it('grows by strokes that add to it and shrinks by strokes that let ground go, in their order', () => {
		const first = stroke(circle(0, 0, 100_000));
		const apart = stroke(circle(500_000, 0, 100_000));
		const bite = stroke(circle(0, 0, 60_000), false);
		const back = stroke(circle(0, 0, 30_000));
		const [two] = derived([zone('z', first, apart)]);
		expect(two?.outline).toHaveLength(2);
		const [bitten] = derived([zone('z', first, apart, bite)]);
		expect(insideOutline(bitten?.outline ?? [], 0, 0)).toBe(false);
		expect(insideOutline(bitten?.outline ?? [], 80_000, 0)).toBe(true);
		expect(insideOutline(bitten?.outline ?? [], 500_000, 0)).toBe(true);
		// What a later stroke adds stands, whatever was let go before it.
		const [filled] = derived([zone('z', first, apart, bite, back)]);
		expect(insideOutline(filled?.outline ?? [], 0, 0)).toBe(true);
		expect(insideOutline(filled?.outline ?? [], 45_000, 0)).toBe(false);
		// The same strokes the other way round: the ground let go last stays gone.
		const [emptied] = derived([zone('z', first, back, bite)]);
		expect(insideOutline(emptied?.outline ?? [], 0, 0)).toBe(false);
	});

	it('stands where it is roomiest: in the larger of two parts', () => {
		const [parts] = derived([
			zone('z', stroke(circle(-300_000, 0, 60_000)), stroke(circle(300_000, 0, 150_000))),
		]);
		expect(Math.abs((parts?.x ?? 0) - 300_000)).toBeLessThanOrEqual(STAND_WITHIN_M);
		expect(insideOutline(parts?.outline ?? [], parts?.x ?? 0, parts?.y ?? 0)).toBe(true);
	});

	it('has no ground once all of it was let go, and stands where its strokes were', () => {
		const [gone] = derived([
			zone(
				'z',
				stroke(circle(FIELD.x, FIELD.y, FIELD.radius)),
				stroke(circle(FIELD.x, FIELD.y, FIELD.radius * 2), false),
			),
		]);
		expect(gone?.outline).toEqual([]);
		expect(gone?.size).toBe(0);
		expect(gone?.x).toBeCloseTo(FIELD.x, -2);
		expect(gone?.y).toBeCloseTo(FIELD.y, -2);
		// One never painted stands at the world's middle.
		expect(derived([zone('z_bare')])).toEqual([
			{ id: 'z_bare', classId: 'area', outline: [], size: 0, x: 0, y: 0 },
		]);
	});

	it('ends at the world’s edge', () => {
		const [edge] = derived([zone('z', stroke(circle(EXTENT.maxX, 0, 300_000)))]);
		const xs = (edge?.outline ?? []).flatMap((ring) => ring.map(({ x }) => x));
		expect(Math.max(...xs)).toBe(EXTENT.maxX * UNITS_PER_M);
		expect(groundM2(edge as NamedArea)).toBeCloseTo(disc(300_000) / 2, -9);
		expect(
			derived([zone('z', stroke(circle(EXTENT.maxX + 900_000, 0, 300_000)))])[0]?.outline,
		).toEqual([]);
	});

	it('lies over other zones freely: each is its own ground', () => {
		const wide = zone('z_wide', stroke(circle(0, 0, 400_000)));
		const inner = zone('z_inner', stroke(circle(50_000, 0, 100_000)));
		const [alone] = derived([wide]);
		const [together, within] = derived([wide, inner]);
		expect(together).toEqual(alone);
		expect(groundM2(within as NamedArea)).toBeGreaterThan(disc(100_000) * (1 - POLYGON_SHORTFALL));
	});

	it('stands inside its ground however thin that is', () => {
		for (const widthM of [STAND_WITHIN_M / 4, FRAME.quantumM]) {
			const strip = Float64Array.from([0, 0, 400_000, 0, 400_000, widthM, 0, widthM]);
			const [thin] = derived([zone('z', stroke(strip))]);
			expect(thin?.outline).toHaveLength(1);
			expect(insideOutline(thin?.outline ?? [], thin?.x ?? 0, thin?.y ?? 0)).toBe(true);
		}
	});
});

describe('a zone’s edge', () => {
	/** A shore along x = 0, land to its west, with a lake in the land and an island in the sea. */
	const SHORE_WIDE_M = 1_500_000;
	const LAKE = { x: -200_000, y: 0, radius: 15_000 };
	const ISLAND = { x: 200_000, y: 0, radius: 15_000 };
	const square = (left: number, top: number, right: number, bottom: number): Ring =>
		Float64Array.from([left, top, right, top, right, bottom, left, bottom]);
	const coast = (...lakes: Ring[]): Paths64 =>
		apply(
			ClipType.Difference,
			[
				square(-SHORE_WIDE_M, -SHORE_WIDE_M, 0, SHORE_WIDE_M),
				circle(ISLAND.x, ISLAND.y, ISLAND.radius),
			].map(path),
			[circle(LAKE.x, LAKE.y, LAKE.radius), ...lakes].map(path),
		);
	const LAND = coast();
	const onCoast = (zones: readonly Zone[], land = LAND, cache = new ZoneCache()) =>
		zoneAreas(zones, { ...VIEW, land }, cache);
	const covers = ({ outline }: NamedArea, x: number, y = 0) => insideOutline(outline, x, y);
	const STRIP_M = ZONES.pastShoreMm * METERS_PER_MM;

	// Regression: an area's edge was the brush's own outline, a chain of straight pieces.
	it('is rounded where the brush’s outline turns', () => {
		const sides = 12;
		const [round] = derived([zone('z', stroke(circle(0, 0, 100_000, sides)))]);
		const [ring = []] = round?.outline ?? [];
		const sharpest = Math.max(
			...ring.map((corner, k) => {
				const before = ring.at(k - 1) ?? corner;
				const after = ring[(k + 1) % ring.length] ?? corner;
				const way = Math.atan2(corner.y - before.y, corner.x - before.x);
				const next = Math.atan2(after.y - corner.y, after.x - corner.x);
				return Math.abs(Math.atan2(Math.sin(next - way), Math.cos(next - way)));
			}),
		);
		expect(sharpest).toBeLessThan((Math.PI * 2) / sides / 2);
	});

	// Regression: an area painted along a coast was outlined out over the sea.
	it('is the shore where the zone was painted a little past one, over land and over sea alike', () => {
		const wide = 160_000;
		const [ashore] = onCoast([zone('z', stroke(square(-wide, -wide, STRIP_M, wide)))]);
		expect(covers(ashore as NamedArea, -STRIP_M / 2)).toBe(true);
		expect(covers(ashore as NamedArea, STRIP_M / 2)).toBe(false);
		const [atSea] = onCoast([zone('z', stroke(square(-STRIP_M, -wide, wide, wide)))]);
		expect(covers(atSea as NamedArea, STRIP_M / 2)).toBe(true);
		expect(covers(atSea as NamedArea, -STRIP_M / 2)).toBe(false);
	});

	it('is where it was painted where the zone lies over land and sea alike', () => {
		const wide = 160_000;
		const strokes = stroke(square(-wide, -wide, wide / 2, wide));
		const [both] = onCoast([zone('z', strokes)]);
		expect(both?.outline).toEqual(derived([zone('z', strokes)])[0]?.outline);
	});

	it('leaves in the zone the lake and the island that lie in it whole', () => {
		const around = (at: { x: number; y: number }) => stroke(circle(at.x, at.y, 100_000));
		const [land] = onCoast([zone('z', around(LAKE))]);
		expect(covers(land as NamedArea, LAKE.x)).toBe(true);
		expect(land?.outline).toHaveLength(1);
		const [sea] = onCoast([zone('z', around(ISLAND))]);
		expect(covers(sea as NamedArea, ISLAND.x)).toBe(true);
		expect(sea?.outline).toHaveLength(1);
	});

	// Regression: land that crossed a straight side of the zone, where that side lay on the zone's
	// own bounds, was taken for an island inside the zone and kept.
	it('lets go of a cape that crosses a straight side of the zone', () => {
		const wide = 160_000;
		const cape = path(square(wide - STRIP_M, -STRIP_M, SHORE_WIDE_M, STRIP_M));
		const [sea] = onCoast([zone('z', stroke(square(-wide, -wide, wide, wide)))], [cape]);
		expect(covers(sea as NamedArea, 0)).toBe(true);
		expect(covers(sea as NamedArea, wide - STRIP_M / 2)).toBe(false);
	});

	it('is cut by the coast near each part of the zone, and by nothing between the parts', () => {
		const APART_M = 1_000_000;
		const islet = path(circle(-APART_M, 0, 10_000));
		const between = path(circle(0, 0, 300_000));
		const parts = [circle(-APART_M, 0, 50_000), circle(APART_M, 0, 50_000)].map(path);
		expect(coastRound(parts, [between, islet])).toEqual([islet]);
	});

	it('comes out as it does when it is cut by the whole coast', () => {
		const round = (radius: number) =>
			fc.record({
				x: fc.integer({ min: -600_000, max: 600_000 }),
				y: fc.integer({ min: -300_000, max: 300_000 }),
				radius: fc.integer({ min: radius / 4, max: radius }),
			});
		const rings = (discs: readonly { x: number; y: number; radius: number }[]) =>
			discs.map(({ x, y, radius }) => path(circle(x, y, radius)));
		const past = STRIP_M * UNITS_PER_M;
		/** A crossing can move by a unit when the coast is cut off elsewhere. */
		const MOVED_UNITS = 2;
		fc.assert(
			fc.property(
				fc.array(round(200_000), { minLength: 1, maxLength: 5 }),
				fc.array(round(400_000), { minLength: 1, maxLength: 5 }),
				fc.array(round(60_000), { maxLength: 5 }),
				(painted, isles, lakes) => {
					const ground = union(rings(painted), FillRule.NonZero);
					const land = apply(
						ClipType.Difference,
						union(rings(isles), FillRule.NonZero),
						rings(lakes),
					);
					const near = endedAtShores(ground, coastRound(ground, land), past);
					const whole = endedAtShores(ground, land, past);
					const apart = xor(near, whole, FillRule.NonZero);
					const edge = whole.reduce((sum, ring) => sum + lengthOf(ring), 0);
					expect(near).toHaveLength(whole.length);
					expect(Math.abs(areaOf(apart))).toBeLessThanOrEqual(edge * MOVED_UNITS);
				},
			),
		);
	});

	it('is worked out again when the coast round the zone changes, and at no other time', () => {
		const cache = new ZoneCache();
		const field = zone('z', stroke(circle(LAKE.x, LAKE.y, 100_000)));
		const [before] = onCoast([field], LAND, cache);
		expect(onCoast([field], coast(), cache)[0]).toBe(before);
		const farOff = coast(circle(-1_000_000, 900_000, 40_000));
		expect(onCoast([field], farOff, cache)[0]).toBe(before);
		expect(cache.worked).toBe(1);
		const near = coast(circle(LAKE.x - 100_000, LAKE.y, 20_000));
		const [after] = onCoast([field], near, cache);
		expect(cache.worked).toBe(2);
		expect(after).toEqual(onCoast([field], near)[0]);
		expect(after?.outline).not.toEqual(before?.outline);
	});
});

describe('zones kept from one derive to the next', () => {
	it('keeps a zone’s area the very object it was while its strokes stand, whatever else changes', () => {
		const cache = new ZoneCache();
		const field = zone('z_field', stroke(circle(FIELD.x, FIELD.y, FIELD.radius)));
		const moor = zone('z_moor', stroke(circle(800_000, 0, 150_000)));
		const [fieldBefore, moorBefore] = derived([field, moor], cache);
		expect(cache.worked).toBe(2);
		const grown = { ...moor, ops: [...moor.ops, stroke(circle(900_000, 0, 150_000))] };
		const [fieldAfter, moorAfter] = derived([field, grown], cache);
		expect(fieldAfter).toBe(fieldBefore);
		expect(moorAfter).not.toBe(moorBefore);
		expect(cache.worked).toBe(3);
		// The same strokes read again from the document are other objects with the same ids.
		expect(derived(structuredClone([field, grown]), cache)[0]).toBe(fieldBefore);
		expect(cache.worked).toBe(3);
	});

	it('forgets a zone that is gone, and works its area out anew when it is back', () => {
		const cache = new ZoneCache();
		const field = zone('z_field', stroke(circle(FIELD.x, FIELD.y, FIELD.radius)));
		const [before] = derived([field], cache);
		expect(derived([], cache)).toEqual([]);
		expect(cache.kept.size).toBe(0);
		const [after] = derived([field], cache);
		expect(after).toEqual(before);
		expect(cache.worked).toBe(2);
	});

	it('works its ground out again at another scale or in other bounds, and not for another class', () => {
		const cache = new ZoneCache();
		const field = zone('z_field', stroke(circle(FIELD.x, FIELD.y, FIELD.radius)));
		const [before] = derived([field], cache);
		const [march] = zoneAreas([{ ...field, classId: 'march' }], VIEW, cache);
		expect(march?.classId).toBe('march');
		expect(march?.outline).toBe(before?.outline);
		expect(cache.worked).toBe(1);
		zoneAreas([field], { ...VIEW, metersPerMm: METERS_PER_MM * 2 }, cache);
		const narrow = { ...EXTENT, minX: FIELD.x };
		const [cut] = zoneAreas([field], { ...VIEW, extent: narrow }, cache);
		expect(cache.worked).toBe(3);
		expect(groundM2(cut as NamedArea)).toBeCloseTo(disc(FIELD.radius) / 2, -9);
	});

	it('gives what a fresh derive gives, whatever was painted and taken back before', () => {
		const patch = fc.record({
			zone: fc.integer({ min: 0, max: 2 }),
			x: fc.integer({ min: -600_000, max: 600_000 }),
			y: fc.integer({ min: -300_000, max: 300_000 }),
			radius: fc.integer({ min: 40_000, max: 250_000 }),
			adds: fc.boolean(),
			/** How many of the zone's latest strokes an undo takes back first. */
			undone: fc.integer({ min: 0, max: 2 }),
			/** Where the shore runs then: the land lies west of it. */
			shoreX: fc.constantFrom(-200_000, 0, 150_000),
		});
		fc.assert(
			fc.property(fc.array(patch, { minLength: 1, maxLength: 10 }), (patches) => {
				const cache = new ZoneCache();
				let zones: Zone[] = [zone('z_0'), zone('z_1'), zone('z_2')];
				for (const { zone: index, x, y, radius, adds, undone, shoreX } of patches) {
					zones = zones.map((painted, k) =>
						k === index
							? {
									...painted,
									ops: [
										...painted.ops.slice(0, painted.ops.length - undone),
										stroke(circle(x, y, radius), adds),
									],
								}
							: painted,
					);
					const shore = [-2_000_000, -1_500_000, shoreX, -1_500_000, shoreX, 1_500_000];
					const land = [path(Float64Array.from([...shore, -2_000_000, 1_500_000]))];
					const view = { ...VIEW, land };
					expect(zoneAreas(zones, view, cache)).toEqual(zoneAreas(zones, view, new ZoneCache()));
				}
			}),
			{ numRuns: 40 },
		);
	});
});

describe('a zone’s name put by hand', () => {
	const PUT = { x: FIELD.x + 120_000, y: FIELD.y - 60_000 };
	const field = zone('z_field', stroke(circle(FIELD.x, FIELD.y, FIELD.radius)));

	it('stands where it was put, while that is on the zone’s ground', () => {
		const [put] = derived([{ ...field, stand: PUT }]);
		expect({ x: put?.x, y: put?.y }).toEqual(PUT);
		const [left] = derived([field]);
		expect(put?.outline).toEqual(left?.outline);
		expect(put?.size).toBe(left?.size);
	});

	it('stands where the ground is roomiest when it was put off the ground, or in a hole of it', () => {
		const [left] = derived([field]);
		const roomiest = { x: left?.x, y: left?.y };
		const off = { x: FIELD.x + FIELD.radius * 2, y: FIELD.y };
		expect(derived([{ ...field, stand: off }])[0]).toMatchObject(roomiest);
		const holed = { ...field, ops: [...field.ops, stroke(circle(PUT.x, PUT.y, 30_000), false)] };
		const [inHole] = derived([{ ...holed, stand: PUT }]);
		expect(insideOutline(inHole?.outline ?? [], inHole?.x ?? 0, inHole?.y ?? 0)).toBe(true);
		expect({ x: inHole?.x, y: inHole?.y }).not.toEqual(PUT);
	});

	it('is back where it was put once the ground is back under it', () => {
		const cache = new ZoneCache();
		const bite = stroke(circle(PUT.x, PUT.y, 30_000), false);
		const put = { ...field, stand: PUT };
		expect(derived([{ ...put, ops: [...put.ops, bite] }], cache)[0]).not.toMatchObject(PUT);
		expect(derived([put], cache)[0]).toMatchObject(PUT);
	});

	it('moves without working the ground out again, and gives what a fresh derive gives', () => {
		const cache = new ZoneCache();
		const [before] = derived([field], cache);
		const [put] = derived([{ ...field, stand: PUT }], cache);
		expect(cache.worked).toBe(1);
		expect(put).not.toBe(before);
		expect(put?.outline).toBe(before?.outline);
		expect(put).toEqual(derived([{ ...field, stand: PUT }])[0]);
		// The same point read again from the document is another object: the area stays the one it was.
		expect(derived([{ ...field, stand: { ...PUT } }], cache)[0]).toBe(put);
		const [back] = derived([field], cache);
		expect(back).toEqual(before);
		expect(cache.worked).toBe(1);
	});
});

describe('where a name would stand on ground just painted', () => {
	it('is where a derive puts the name of a zone made of the same strokes', () => {
		const ops = [stroke(circle(-300_000, 0, 60_000)), stroke(circle(300_000, 0, 150_000))];
		const [made] = derived([zone('z', ...ops)]);
		expect(zoneStanding(ops, VIEW)).toEqual({ x: made?.x, y: made?.y });
	});

	it('is nowhere for strokes that take in no ground', () => {
		expect(zoneStanding([], VIEW)).toBeUndefined();
		expect(zoneStanding([stroke(circle(0, 0, 100_000), false)], VIEW)).toBeUndefined();
		expect(zoneStanding([stroke(circle(EXTENT.maxX + 900_000, 0, 100_000))], VIEW)).toBeUndefined();
	});
});
