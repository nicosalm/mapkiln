import { fantasyPack, type ReliefClass, terrainGenerator } from '@map/packs';
import { SURFACE_TILE_CELLS } from '@map/scene';
import type { Paths64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ringToPath } from '../geometry';
import { circle, FRAME, METERS_PER_MM } from '../test-fixtures';
import {
	HeightCache,
	type HeightInput,
	type Heights,
	heightfield,
	peakAt,
	type Summit,
	tileKey,
} from './heightfield';
import { PEAK_SCALE, type PeakPatch, type PeakPatches } from './peak-patches';
import { PEAK_SHAPES } from './peak-shapes';

const ISLAND_RADIUS_M = 300_000;
const RANGE_RADIUS_M = 160_000;
const T = SURFACE_TILE_CELLS;
const classOf = (id: string) => fantasyPack.relief.find((cls) => cls.id === id) as ReliefClass;
const disc = (x: number, y: number, radius: number): Paths64 => [
	ringToPath(circle(x, y, radius), FRAME.quantumM, 0),
];
const land = disc(0, 0, ISLAND_RADIUS_M);
const range = disc(0, 0, RANGE_RADIUS_M);
/** How far a peak's folds may bend where its slopes stand. */
const FOLD_M = terrainGenerator.peakSpacingMm * METERS_PER_MM * terrainGenerator.foldOfSpacing;

function inputOf(peaks: PeakPatches, mountains: Paths64 = range): HeightInput {
	return {
		land,
		relief: [
			{ cls: classOf('mountains'), outline: mountains },
			{ cls: classOf('hills'), outline: [] },
			{ cls: classOf('lowland'), outline: [] },
		],
		generator: terrainGenerator,
		frame: FRAME,
		metersPerMm: METERS_PER_MM,
		peaks,
	};
}

/** Every peak that shows, by id: those standing on their own, and those of the tiles. */
function summitsOf(heights: Heights): Map<string, Summit> {
	const all = new Map<string, Summit>();
	for (const tile of heights.tiles.values()) {
		for (const summit of tile.summits ?? []) all.set(summit.id, summit);
	}
	for (const summit of heights.standalone ?? []) all.set(summit.id, summit);
	return all;
}

/** The height of the cell a point of the ground lies in. */
function heightAt(heights: Heights, x: number, y: number): number {
	const ci = Math.floor(x / heights.cellM);
	const cj = Math.floor(y / heights.cellM);
	const ti = Math.floor(ci / T);
	const tj = Math.floor(cj / T);
	return heights.tiles.get(tileKey(ti, tj))?.heights[(cj - tj * T) * T + (ci - ti * T)] ?? 0;
}

/** The tiles that are not the very same in two heightfields. */
function differing(one: Heights, other: Heights): string[] {
	const ids = new Set([...one.tiles.keys(), ...other.tiles.keys()]);
	const same = (a: ArrayLike<number> | undefined, b: ArrayLike<number> | undefined) =>
		a?.length === b?.length && Array.prototype.every.call(a ?? [], (value, k) => value === b?.[k]);
	return [...ids].filter((id) => {
		const a = one.tiles.get(id);
		const b = other.tiles.get(id);
		return (
			!a ||
			!b ||
			!same(a.heights, b.heights) ||
			JSON.stringify(a.summits) !== JSON.stringify(b.summits)
		);
	});
}

/** Whether a tile lies wholly farther from a point than a distance. */
function tileClear(heights: Heights, id: string, x: number, y: number, byM: number): boolean {
	const [ti = 0, tj = 0] = id.split(',').map(Number);
	const tileM = heights.cellM * T;
	const dx = Math.max(ti * tileM - x, 0, x - (ti + 1) * tileM);
	const dy = Math.max(tj * tileM - y, 0, y - (tj + 1) * tileM);
	return Math.hypot(dx, dy) > byM;
}

const untouched = heightfield(inputOf({}), new HeightCache());
const shown = [...summitsOf(untouched).values()].sort((a, b) => b.share - a.share);
/** The tallest peak there is, which stands above its neighbors wherever it is moved near. */
const tallest = shown[0] as Summit;
const patched = (patch: PeakPatch) =>
	heightfield(inputOf({ [tallest.id]: patch }), new HeightCache());

describe('the peaks a range shows', () => {
	it('are kept by their scatter points’ ids, and a point on a peak’s slopes means that peak', () => {
		expect(shown.length).toBeGreaterThan(1);
		for (const summit of shown)
			expect(peakAt(untouched, summit.x, summit.y, terrainGenerator, METERS_PER_MM)?.id).toBe(
				summit.id,
			);
		const below = { x: tallest.x + tallest.footM / 4, y: tallest.y };
		expect(peakAt(untouched, below.x, below.y, terrainGenerator, METERS_PER_MM)?.id).toBe(
			tallest.id,
		);
		const offRange = RANGE_RADIUS_M + tallest.footM * 2;
		expect(peakAt(untouched, offRange, offRange, terrainGenerator, METERS_PER_MM)).toBeUndefined();
	});
});

describe('a peak patch', () => {
	it('takes a peak off the map: its summit stands lower, and nothing beyond its reach changes', () => {
		const removed = patched({ removed: true });
		expect(heightAt(removed, tallest.x, tallest.y)).toBeLessThan(
			heightAt(untouched, tallest.x, tallest.y),
		);
		expect(summitsOf(removed).has(tallest.id)).toBe(false);
		for (const id of differing(removed, untouched)) {
			expect(tileClear(untouched, id, tallest.x, tallest.y, tallest.footM + FOLD_M)).toBe(false);
		}
	});

	it('moves a peak: its summit stands where it was moved, as large as it was', () => {
		const by = { x: tallest.footM / 2, y: -tallest.footM / 3 };
		const moved = summitsOf(patched({ offsetM: by })).get(tallest.id);
		expect(moved?.x).toBeCloseTo(tallest.x + by.x);
		expect(moved?.y).toBeCloseTo(tallest.y + by.y);
		expect(moved?.footM).toBe(tallest.footM);
		expect(moved?.share).toBe(tallest.share);
	});

	it('sets a peak larger or smaller: its foot reaches as far as it is scaled, and it stands no taller than the tallest', () => {
		const LARGER = 1.5;
		const SMALLER = 0.5;
		const larger = summitsOf(patched({ scale: LARGER })).get(tallest.id);
		expect(larger?.footM).toBeCloseTo(tallest.footM * LARGER);
		expect(larger?.share).toBeLessThanOrEqual(1);
		// Near its summit, where it stands above its neighbors, its slopes stand fuller.
		const outward = { x: tallest.x + tallest.footM / 4, y: tallest.y };
		expect(heightAt(patched({ scale: LARGER }), outward.x, outward.y)).toBeGreaterThan(
			heightAt(untouched, outward.x, outward.y),
		);
		const smaller = summitsOf(patched({ scale: SMALLER })).get(tallest.id);
		expect(smaller?.footM).toBeCloseTo(tallest.footM * SMALLER);
		expect(smaller?.share).toBeCloseTo(tallest.share * SMALLER);
	});

	it('makes a peak a volcano where it stands, and leaves every other peak as it was', () => {
		const volcano = patched({ shape: 'volcano' });
		expect(summitsOf(volcano).get(tallest.id)).toEqual(tallest);
		expect(heightAt(volcano, tallest.x, tallest.y)).not.toBe(
			heightAt(untouched, tallest.x, tallest.y),
		);
		for (const id of differing(volcano, untouched)) {
			expect(tileClear(untouched, id, tallest.x, tallest.y, tallest.footM + FOLD_M)).toBe(false);
		}
	});

	it('grows the peak of a small patch of mountains into a lone mountain, its slopes rising whole beyond what was painted', () => {
		const PATCH_RADIUS_M = 30_000;
		const patch = disc(0, 0, PATCH_RADIUS_M);
		const small = heightfield(inputOf({}, patch), new HeightCache());
		const [middle] = [...summitsOf(small).values()].sort(
			(a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y),
		);
		if (!middle) throw new Error('No peak stands on the patch');
		// Small, it may grow far: past the largest a wide range makes.
		expect(middle.mostScale).toBeGreaterThan(tallest.mostScale);
		const lone = heightfield(
			inputOf({ [middle.id]: { scale: middle.mostScale } }, patch),
			new HeightCache(),
		);
		const summit = summitsOf(lone).get(middle.id);
		expect(summit?.footM).toBeCloseTo(middle.footM * middle.mostScale);
		expect(summit?.share).toBeGreaterThan(middle.share);
		expect(summit?.share).toBeLessThanOrEqual(1);
		// Past the painted edge, where the patch raised nothing, its slopes stand.
		const halfFootM = (summit?.footM ?? 0) / 2;
		expect(halfFootM).toBeGreaterThan(PATCH_RADIUS_M);
		const beyond = { x: middle.x + (PATCH_RADIUS_M + halfFootM) / 2, y: middle.y };
		expect(heightAt(lone, beyond.x, beyond.y)).toBeGreaterThan(heightAt(small, beyond.x, beyond.y));
		expect(heightAt(lone, middle.x, middle.y)).toBeGreaterThan(heightAt(small, middle.x, middle.y));
		// A pointer on its slopes means it.
		expect(peakAt(lone, beyond.x, beyond.y, terrainGenerator, METERS_PER_MM)?.id).toBe(middle.id);
	});

	it('buries the smaller peaks under a peak grown past its size, as far as its foot has grown, and none at its own size', () => {
		const PATCH_RADIUS_M = 30_000;
		const patch = disc(0, 0, PATCH_RADIUS_M);
		const small = heightfield(inputOf({}, patch), new HeightCache());
		const around = [...summitsOf(small).values()];
		const [middle] = [...around].sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
		if (!middle) throw new Error('No peak stands on the patch');
		const lone = summitsOf(
			heightfield(inputOf({ [middle.id]: { scale: middle.mostScale } }, patch), new HeightCache()),
		);
		const grown = lone.get(middle.id);
		const buriesM = (grown?.footM ?? 0) - middle.footM;
		const under = around.filter(
			(each) =>
				each.id !== middle.id &&
				Math.hypot(each.x - middle.x, each.y - middle.y) < buriesM &&
				each.share < (grown?.share ?? 0),
		);
		expect(under.length).toBeGreaterThan(0);
		for (const each of under) expect(lone.has(each.id)).toBe(false);
		// Moved but its own size, it buries nothing.
		const moved = summitsOf(
			heightfield(
				inputOf({ [middle.id]: { offsetM: { x: 1_000, y: 0 } } }, patch),
				new HeightCache(),
			),
		);
		for (const each of around) if (each.id !== middle.id) expect(moved.has(each.id)).toBe(true);
	});

	it('grows no peak past twice the largest a range makes, whatever it is asked', () => {
		expect(tallest.mostScale).toBeLessThan(PEAK_SCALE.most);
		const asked = patched({ scale: PEAK_SCALE.most });
		expect(summitsOf(asked).get(tallest.id)?.footM).toBeCloseTo(tallest.footM * tallest.mostScale);
		expect(differing(asked, patched({ scale: tallest.mostScale }))).toEqual([]);
		for (const summit of shown) {
			expect(summit.mostScale).toBeGreaterThanOrEqual(1);
			expect(summit.mostScale).toBeLessThanOrEqual(PEAK_SCALE.most);
		}
	});

	it('stands a peak moved out of its range on the plain, as large as it was', () => {
		const out = { x: RANGE_RADIUS_M + tallest.footM * 2 - tallest.x, y: 0 };
		const moved = patched({ offsetM: out });
		const summit = summitsOf(moved).get(tallest.id);
		expect(summit?.x).toBeCloseTo(tallest.x + out.x);
		expect(summit?.share).toBe(tallest.share);
		expect(heightAt(moved, tallest.x + out.x, tallest.y)).toBeGreaterThan(
			heightAt(untouched, tallest.x + out.x, tallest.y),
		);
	});

	it('does nothing while its peak is gone, and holds again once the peak is back', () => {
		const patches = { [tallest.id]: { removed: true } as const };
		const cache = new HeightCache();
		const before = heightfield(inputOf(patches), cache);
		const bare = heightfield(inputOf(patches, []), cache);
		expect(differing(bare, heightfield(inputOf({}, []), new HeightCache()))).toEqual([]);
		const back = heightfield(inputOf(patches), cache);
		expect(differing(back, before)).toEqual([]);
	});

	it('recomputes only the tiles its peak reached and now reaches', () => {
		const cache = new HeightCache();
		heightfield(inputOf({}), cache);
		const before = cache.computed;
		const by = { x: tallest.footM, y: 0 };
		heightfield(inputOf({ [tallest.id]: { offsetM: by } }), cache);
		const tileM = untouched.cellM * T;
		const reachTiles = Math.ceil((tallest.footM * 2 + FOLD_M) / tileM) * 2 + 2;
		expect(cache.computed - before).toBeGreaterThan(0);
		expect(cache.computed - before).toBeLessThanOrEqual(reachTiles * (reachTiles + 1));
	});

	/** Of the peaks that show, those a run of edits picks from: the tallest few. */
	const PICKED_FROM = 6;
	const edit = fc.record({
		peak: fc.integer({ min: 0, max: PICKED_FROM - 1 }),
		patch: fc.oneof(
			fc.constant<PeakPatch | undefined>(undefined),
			fc.constant<PeakPatch>({ removed: true }),
			fc
				.record({
					x: fc.integer({ min: -60_000, max: 60_000 }),
					y: fc.integer({ min: -60_000, max: 60_000 }),
				})
				.map<PeakPatch>((offsetM) => ({ offsetM })),
			fc.double({ min: 0.5, max: 2, noNaN: true }).map<PeakPatch>((scale) => ({ scale })),
		),
	});

	it('gives what a fresh derive gives, whatever was patched before', () => {
		fc.assert(
			fc.property(fc.array(edit, { minLength: 2, maxLength: 4 }), (edits) => {
				const cache = new HeightCache();
				heightfield(inputOf({}), cache);
				const patches: Record<string, PeakPatch> = {};
				for (const { peak, patch } of edits) {
					const id = shown[peak]?.id ?? '';
					if (patch) patches[id] = patch;
					else delete patches[id];
					const kept = heightfield(inputOf({ ...patches }), cache);
					expect(differing(kept, heightfield(inputOf({ ...patches }), new HeightCache()))).toEqual(
						[],
					);
				}
			}),
			{ numRuns: 8 },
		);
	});
});

describe('a volcano', () => {
	const shape = PEAK_SHAPES.volcano;
	const peak = { footM: 10_000, share: 0.8 };
	const at = (out: number) => shape?.at(out * peak.footM, peak, terrainGenerator) ?? 0;
	const rim = terrainGenerator.volcanoCraterOfFoot;
	/** Steps out from its middle to past its foot. */
	const STEPS = 40;

	it('is its own cone with the top blown away: the rim lower than a summit, a crater sunk below it', () => {
		const hollow = terrainGenerator.volcanoHollow;
		const slope = (out: number) => (1 - out) * (1 - hollow + hollow * (1 - out));
		expect(at(rim)).toBeCloseTo(peak.share * slope(rim));
		expect(at(rim)).toBeLessThan(peak.share);
		expect(at(0)).toBeCloseTo(at(rim) * (1 - terrainGenerator.volcanoCraterDepth));
		expect(at(1)).toBe(0);
		expect(at(2)).toBe(0);
		let inside = at(0);
		let outside = at(rim);
		for (let step = 1; step <= STEPS; step++) {
			const out = step / STEPS;
			const now = at(out);
			if (out <= rim) {
				expect(now).toBeGreaterThanOrEqual(inside);
				inside = now;
			} else {
				expect(now).toBeLessThanOrEqual(outside);
				outside = now;
			}
		}
	});
});
