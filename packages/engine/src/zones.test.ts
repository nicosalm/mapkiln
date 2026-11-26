import type { Bounds, Ring } from '@map/scene';
import { area, type Paths64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type NamedArea, STANDING } from './named-area';
import { contains } from './ring-edges';
import { circle, FRAME, METERS_PER_MM } from './test-fixtures';
import { type Zone, ZoneCache, type ZoneOp, zoneAreas, zoneStanding } from './zones';

const EXTENT: Bounds = { minX: -4_000_000, minY: -2_000_000, maxX: 4_000_000, maxY: 2_000_000 };
const VIEW = { frame: FRAME, extent: EXTENT, metersPerMm: METERS_PER_MM };
const FIELD = { x: -500_000, y: 100_000, radius: 200_000 };
const UNITS_PER_M = 1 / FRAME.quantumM;
/** A circle drawn through 96 points encloses this share less than a true one, at most. */
const POLYGON_SHORTFALL = 0.001;
const STAND_WITHIN_M = STANDING.withinMm * METERS_PER_MM;

let nextId = 0;

function stroke(shape: Ring, adds = true): ZoneOp {
	nextId += 1;
	return { id: `zop_${nextId}`, shape: [shape], adds };
}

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
		});
		fc.assert(
			fc.property(fc.array(patch, { minLength: 1, maxLength: 10 }), (patches) => {
				const cache = new ZoneCache();
				let zones: Zone[] = [zone('z_0'), zone('z_1'), zone('z_2')];
				for (const { zone: index, x, y, radius, adds, undone } of patches) {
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
					expect(derived(zones, cache)).toEqual(derived(zones));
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
