import type { Ring } from '@map/scene';
import {
	area,
	ClipType,
	difference,
	FillRule,
	type Paths64,
	PointInPolygonResult,
	pointInPolygon,
} from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ringToPath, signedArea } from './geometry';
import { type StrokeSample, strokeBand, strokeOutline, strokeShape } from './stroke';
import { apply } from './surface';
import { FRAME } from './test-fixtures';

const RADIUS_M = 200_000;
const BRUSH_M = 30_000;
const SAMPLES_PER_TURN = 90;
const PRESSURE = 0.5;
const OPTIONS = { diameterM: BRUSH_M, pressureSensitive: false, closeDistanceM: BRUSH_M * 1.25 };
/** The loop and half the brush's width beyond it. */
const DISC_M2 = Math.PI * (RADIUS_M + BRUSH_M / 2) ** 2;
/** A stroke's rings are resolved to a grid this fine: a brush's width in 1,024 steps. */
const STEP_M = BRUSH_M / 1_024;
/** Rings are resolved to a fine grid: areas that should agree do so to this share. */
const AREA_TOLERANCE = 1e-3;

/** A loop drawn from angle 0 through this many turns, counter-clockwise or clockwise. */
function loop(turns: number, direction: 1 | -1 = 1): StrokeSample[] {
	const count = Math.round(turns * SAMPLES_PER_TURN);
	return Array.from({ length: count + 1 }, (_, i) => {
		const angle = direction * (i / SAMPLES_PER_TURN) * Math.PI * 2;
		return { x: Math.cos(angle) * RADIUS_M, y: Math.sin(angle) * RADIUS_M, pressure: PRESSURE };
	});
}

/** A figure of eight drawn once round, its lobes west and east of the middle. */
function figureEight(): StrokeSample[] {
	const count = SAMPLES_PER_TURN * 2;
	return Array.from({ length: count + 1 }, (_, i) => {
		const t = (i / count) * Math.PI * 2;
		return { x: Math.sin(t) * RADIUS_M, y: Math.sin(t * 2) * RADIUS_M * 0.5, pressure: PRESSURE };
	});
}

function paths(rings: readonly Ring[]): Paths64 {
	return rings.map((ring) => ringToPath(ring, FRAME.quantumM, 1));
}

/** What rings paint together, as a fold paints a stroke's rings. */
function painted(rings: readonly Ring[]): Paths64 {
	return apply(ClipType.Union, paths(rings), []);
}

function areaM2(region: Paths64): number {
	return region.reduce((sum, path) => sum + area(path), 0) * FRAME.quantumM ** 2;
}

function paints(region: Paths64, x: number, y: number): boolean {
	const point = { x: Math.round(x / FRAME.quantumM), y: Math.round(y / FRAME.quantumM) };
	let winding = 0;
	for (const path of region) {
		if (pointInPolygon(point, path) === PointInPolygonResult.IsInside)
			winding += area(path) > 0 ? 1 : -1;
	}
	return winding > 0;
}

function cross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
	return Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
}

/** How far a point lies from the line through two others. */
function offLine(
	[px, py]: readonly [number, number],
	[ax, ay]: readonly [number, number],
	[bx, by]: readonly [number, number],
): number {
	return Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / Math.hypot(bx - ax, by - ay);
}

/**
 * How far past one another the edges of a ring reach where they cross: nothing for a ring that
 * never crosses itself. Points are rounded to a grid, so two edges that should meet may cross by
 * less than a step of it.
 */
function crossedByM(ring: Ring): number {
	const n = ring.length / 2;
	const at = (i: number): [number, number] => [ring[(i % n) * 2] ?? 0, ring[(i % n) * 2 + 1] ?? 0];
	let deepest = 0;
	for (let i = 0; i < n; i++) {
		const a = at(i);
		const b = at(i + 1);
		const [ax, ay] = a;
		const [bx, by] = b;
		for (let j = i + 2; j < n; j++) {
			if (i === 0 && j === n - 1) continue;
			const c = at(j);
			const d = at(j + 1);
			const [cx, cy] = c;
			const [dx, dy] = d;
			if (Math.max(cx, dx) < Math.min(ax, bx) || Math.min(cx, dx) > Math.max(ax, bx)) continue;
			if (Math.max(cy, dy) < Math.min(ay, by) || Math.min(cy, dy) > Math.max(ay, by)) continue;
			const crosses =
				cross(ax, ay, bx, by, cx, cy) * cross(ax, ay, bx, by, dx, dy) < 0 &&
				cross(cx, cy, dx, dy, ax, ay) * cross(cx, cy, dx, dy, bx, by) < 0;
			if (!crosses) continue;
			const reach = Math.min(
				offLine(a, c, d),
				offLine(b, c, d),
				offLine(c, a, b),
				offLine(d, a, b),
			);
			deepest = Math.max(deepest, reach);
		}
	}
	return deepest;
}

/** How long a ring is, all the way round. */
function perimeterM(ring: Ring): number {
	let total = 0;
	for (let i = 0; i < ring.length; i += 2) {
		const next = (i + 2) % ring.length;
		total += Math.hypot(
			(ring[next] ?? 0) - (ring[i] ?? 0),
			(ring[next + 1] ?? 0) - (ring[i + 1] ?? 0),
		);
	}
	return total;
}

describe('a closed outline', () => {
	it('fills its whole inside whichever way round it is drawn', () => {
		for (const direction of [1, -1] as const) {
			const filled = areaM2(painted(strokeShape(loop(0.99, direction), OPTIONS)));
			expect(filled).toBeGreaterThan(DISC_M2 * 0.97);
			expect(filled).toBeLessThan(DISC_M2 * 1.03);
		}
	});

	it('fills as well when drawn on past its start: it does not open again as the brush goes on', () => {
		for (const direction of [1, -1] as const) {
			const filled = areaM2(painted(strokeShape(loop(1.2, direction), OPTIONS)));
			expect(filled).toBeGreaterThan(DISC_M2 * 0.97);
			expect(filled).toBeLessThan(DISC_M2 * 1.03);
		}
	});

	it('fills from the moment it closes to the end of the stroke, with no frame between left open', () => {
		const samples = loop(1.3);
		const states = samples.map((_, end) =>
			paints(painted(strokeShape(samples.slice(0, end + 1), OPTIONS)), 0, 0),
		);
		const first = states.indexOf(true);
		expect(first).toBeGreaterThan(0);
		expect(states.slice(first).every(Boolean)).toBe(true);
	});

	it('stays a band when it stops short of its start by more than closes it', () => {
		const band = areaM2(painted(strokeShape(loop(0.75), OPTIONS)));
		expect(band).toBeLessThan(DISC_M2 * 0.5);
		expect(paints(painted(strokeShape(loop(0.75), OPTIONS)), 0, 0)).toBe(false);
	});

	it('fills both lobes of a figure of eight, which wind opposite ways', () => {
		const region = painted(strokeShape(figureEight(), OPTIONS));
		expect(paints(region, -RADIUS_M * 0.6, 0)).toBe(true);
		expect(paints(region, RADIUS_M * 0.6, 0)).toBe(true);
		// The band where the stroke crosses itself is painted too: nothing cancels there.
		expect(paints(region, 0, 0)).toBe(true);
	});
});

describe('a stroke', () => {
	it('that encloses nothing paints just what its outline does', () => {
		const wave = Array.from({ length: SAMPLES_PER_TURN + 1 }, (_, i) => ({
			x: i * BRUSH_M * 0.2,
			y: Math.sin(i * 0.15) * BRUSH_M * 2,
			pressure: PRESSURE,
		}));
		const outline = painted([strokeOutline(wave, OPTIONS)]);
		const shape = painted(strokeShape(wave, OPTIONS));
		expect(Math.abs(areaM2(shape) - areaM2(outline))).toBeLessThan(
			areaM2(outline) * AREA_TOLERANCE,
		);
	});

	it('as a band keeps what a loop goes round open, as a hole in the ring round it', () => {
		const band = strokeBand(loop(1.2), OPTIONS);
		expect(band.map((ring) => Math.sign(signedArea(ring)))).toEqual([1, -1]);
		expect(paints(painted(band), 0, 0)).toBe(false);
		expect(paints(painted(band), RADIUS_M, 0)).toBe(true);
	});
});

/** A hand's stroke: steps of the brush's size or less, turning by any amount, often sharply. */
const handStroke = fc
	.record({
		steps: fc.array(
			fc.record({
				turnDeg: fc.integer({ min: -175, max: 175 }),
				lengthOfBrush: fc.integer({ min: 1, max: 30 }).map((tenths) => tenths / 10),
			}),
			{ minLength: 2, maxLength: 120 },
		),
		pressures: fc.array(fc.integer({ min: 1, max: 10 }), { minLength: 1, maxLength: 8 }),
		pen: fc.boolean(),
		backToStart: fc.boolean(),
	})
	.map(({ steps, pressures, pen, backToStart }) => {
		let x = 0;
		let y = 0;
		let heading = 0;
		const samples: StrokeSample[] = [{ x, y, pressure: PRESSURE }];
		steps.forEach(({ turnDeg, lengthOfBrush }, i) => {
			heading += (turnDeg * Math.PI) / 180;
			x += Math.cos(heading) * lengthOfBrush * BRUSH_M;
			y += Math.sin(heading) * lengthOfBrush * BRUSH_M;
			samples.push({ x, y, pressure: (pressures[i % pressures.length] ?? 1) / 10 });
		});
		if (backToStart) samples.push({ x: BRUSH_M * 0.3, y: 0, pressure: PRESSURE });
		return { samples, options: { ...OPTIONS, pressureSensitive: pen } };
	});

describe('what a stroke paints, for any stroke a hand draws', () => {
	it('is rings that never cross by a step of their grid, each wound counter-clockwise and apart from the others', () => {
		fc.assert(
			fc.property(handStroke, ({ samples, options }) => {
				const rings = strokeShape(samples, options);
				expect(rings.length).toBeGreaterThan(0);
				for (const ring of rings) {
					expect(signedArea(ring)).toBeGreaterThan(0);
					expect(crossedByM(ring)).toBeLessThan(STEP_M);
				}
				// Apart: together they cover what their areas add up to.
				const total = rings.reduce((sum, ring) => sum + signedArea(ring), 0);
				expect(Math.abs(areaM2(painted(rings)) - total)).toBeLessThanOrEqual(
					total * AREA_TOLERANCE,
				);
			}),
			{ numRuns: 200 },
		);
	});

	// Regression: the union listed a hole of this stroke beside the ring round it, and it came back as ground.
	it('gives back no hole where the stroke folds over itself in a sliver', () => {
		const samples = [
			[0, 0, 0.5],
			[86880.76952364792, 4553.228193136113, 0.2],
			[131797.38247923108, 39645.932286698626, 0.3],
			[129709.7859648301, 54499.95331782218, 0.2],
			[88343.38603640527, 19789.422394749083, 0.3],
			[155495.4294133637, 65084.04757587953, 0.2],
			[219246.53394844217, 48001.99059911311, 0.3],
			[214175.11480755376, 37126.29715467331, 0.2],
			[142080.48761217983, 16453.495468398414, 0.3],
			[193796.05153953517, 82646.39877136302, 0.2],
		].map(([x = 0, y = 0, pressure = 0]) => ({ x, y, pressure }));
		const rings = strokeShape(samples, { ...OPTIONS, pressureSensitive: true });
		expect(rings).toHaveLength(1);
		for (const ring of rings) expect(signedArea(ring)).toBeGreaterThan(0);
	});

	it('covers all the brush’s outline does, and as a band exactly that', () => {
		fc.assert(
			fc.property(handStroke, ({ samples, options }) => {
				const drawn = strokeOutline(samples, options);
				const outline = painted([drawn]);
				const band = strokeBand(samples, options);
				// Rounding moves an edge by less than a step wherever it runs: a fine stroke has long edges
				// round little ground, so what they may move is told by their length and not by its area.
				const tolerance = perimeterM(drawn) * STEP_M;
				for (const ring of band) expect(crossedByM(ring)).toBeLessThan(STEP_M);
				const bandRegion = painted(band);
				expect(areaM2(difference(outline, bandRegion, FillRule.NonZero))).toBeLessThanOrEqual(
					tolerance,
				);
				expect(areaM2(difference(bandRegion, outline, FillRule.NonZero))).toBeLessThanOrEqual(
					tolerance,
				);
				const shape = painted(strokeShape(samples, { ...options, closeDistanceM: 0 }));
				expect(areaM2(difference(outline, shape, FillRule.NonZero))).toBeLessThanOrEqual(tolerance);
			}),
			{ numRuns: 200 },
		);
	});
});
