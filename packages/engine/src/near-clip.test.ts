import { ClipType, type Path64, type Paths64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FIXTURE_FRAME, heavyContinent } from './fixtures';
import { ringToPath } from './geometry';
import { clipNear, NEAR_CLIP, settledAll } from './near-clip';
import { strokeOutline, strokeShape } from './stroke';
import {
	apply,
	type Clipping,
	FoldCache,
	type FoldState,
	NEAR_CLIPPING,
	type SurfaceOp,
	sourceOf,
	WHOLE_CLIPPING,
} from './surface';
import { circle, FRAME, unsigned } from './test-fixtures';

/** Every subject is taken on, however small: the tests' worlds are. */
const ANY_SIZE = 0;
const PRESSURE = 0.5;
const SPAN_M = 300_000;
/** A round stroke through this many points is a layer large enough to be clipped near. */
const FINE_SEGMENTS = 2_400;

const pointsIn = (rings: Paths64) => rings.reduce((sum, ring) => sum + ring.length, 0);

const sameNumbers = ({ land, water }: FoldState) => ({
	land: unsigned(land),
	water: unsigned(water),
});

const stroke = fc.record({
	x: fc.integer({ min: -SPAN_M, max: SPAN_M }),
	y: fc.integer({ min: -SPAN_M, max: SPAN_M }),
	/** Where the brush goes from there, a step at a time. */
	steps: fc.array(
		fc.record({
			dx: fc.integer({ min: -90_000, max: 90_000 }),
			dy: fc.integer({ min: -90_000, max: 90_000 }),
		}),
		{ minLength: 1, maxLength: 5 },
	),
	widthM: fc.integer({ min: 30_000, max: 140_000 }),
	round: fc.boolean(),
	/** Resolved as a brush paints today, or one raw outline as older strokes and the starter hold. */
	resolved: fc.boolean(),
	water: fc.integer({ min: 0, max: 4 }).map((n) => n === 0),
});

type Stroke = typeof stroke extends fc.Arbitrary<infer T> ? T : never;

/** A stroke as its tool makes it: a round dab, or the outline of a brush drawn along its steps. */
function pathsOf({ x, y, steps, widthM, round, resolved }: Stroke, index: number): Paths64 {
	if (round) return [ringToPath(circle(x, y, widthM), FRAME.quantumM, sourceOf(index))];
	const samples = [{ x, y, pressure: PRESSURE }];
	for (const { dx, dy } of steps) {
		const last = samples[samples.length - 1] ?? { x, y };
		for (let s = 1; s <= 6; s++) {
			samples.push({ x: last.x + (dx * s) / 6, y: last.y + (dy * s) / 6, pressure: PRESSURE });
		}
	}
	const brush = { diameterM: widthM, pressureSensitive: false };
	const shape = resolved
		? strokeShape(samples, { ...brush, closeDistanceM: widthM })
		: [strokeOutline(samples, brush)];
	return shape.map((ring) => ringToPath(ring, FRAME.quantumM, sourceOf(index)));
}

/**
 * Whether two results differ only as a second pass of the clipper makes them differ: run
 * again over rings it made, it now and then takes the tip off a spike thinner than a
 * coordinate unit, or joins a sliver to the ring it touches, and clipping the whole runs it
 * over everything. Such a difference lies away from the stroke, and what clipping near has
 * more of was in the layer before.
 */
function differOnlyFarFromStroke(
	subject: Paths64,
	clip: Paths64,
	near: Paths64,
	whole: Paths64,
): boolean {
	const key = ({ x, y, z }: Path64[number]) => `${x + 0},${y + 0},${(z ?? 0) + 0}`;
	const pointsOf = (rings: Paths64) => new Set(rings.flatMap((ring) => ring.map(key)));
	const [inSubject, inNear, inWhole] = [subject, near, whole].map(pointsOf);
	const xs = clip.flatMap((ring) => ring.map(({ x }) => x));
	const ys = clip.flatMap((ring) => ring.map(({ y }) => y));
	const reach = NEAR_CLIP.reachUnits;
	const [left, right] = [Math.min(...xs) - reach, Math.max(...xs) + reach];
	const [top, bottom] = [Math.min(...ys) - reach, Math.max(...ys) + reach];
	const far = ({ x, y }: Path64[number]) => x < left || x > right || y < top || y > bottom;
	const onlyNear = near.flat().filter((p) => !inWhole?.has(key(p)));
	const onlyWhole = whole.flat().filter((p) => !inNear?.has(key(p)));
	if (onlyNear.length + onlyWhole.length > 0) {
		return onlyNear.every((p) => far(p) && inSubject?.has(key(p))) && onlyWhole.every(far);
	}
	// The very same points, joined into rings otherwise: every edge that differs lies wholly to
	// one side of the stroke, though the ring it is part of may reach the stroke elsewhere.
	type Edge = readonly [Path64[number], Path64[number]];
	const edgesOf = (rings: Paths64): Edge[] =>
		rings.flatMap((ring) => ring.map((a, i): Edge => [a, ring[(i + 1) % ring.length] ?? a]));
	const edgeKey = ([a, b]: Edge) => `${key(a)} ${key(b)}`;
	const [edgesNear, edgesWhole] = [near, whole].map(edgesOf);
	const [inNearEdges, inWholeEdges] = [edgesNear, edgesWhole].map(
		(edges) => new Set(edges?.map(edgeKey)),
	);
	const otherwise = [
		...(edgesNear ?? []).filter((edge) => !inWholeEdges?.has(edgeKey(edge))),
		...(edgesWhole ?? []).filter((edge) => !inNearEdges?.has(edgeKey(edge))),
	];
	const away = ([a, b]: Edge) =>
		(a.x < left && b.x < left) ||
		(a.x > right && b.x > right) ||
		(a.y < top && b.y < top) ||
		(a.y > bottom && b.y > bottom);
	return (
		otherwise.length > 0 &&
		otherwise.every((edge) => away(edge) && edge.every((p) => inSubject?.has(key(p))))
	);
}

/**
 * Clips each stroke into the layer both ways, holding clipping near to what clipping the whole
 * gives; how many strokes were clipped near.
 */
function clipBothWays(strokes: readonly Stroke[]): number {
	let near = 0;
	let land: Paths64 = [];
	strokes.forEach((one, index) => {
		const paths = pathsOf(one, index);
		const type = one.water ? ClipType.Difference : ClipType.Union;
		const whole = apply(type, land, paths);
		const made = clipNear(type, land, paths, apply, ANY_SIZE);
		if (made && !differOnlyFarFromStroke(land, paths, made, whole)) {
			near += 1;
			expect(unsigned(made)).toEqual(unsigned(whole));
		}
		land = whole;
	});
	return near;
}

/** A fold that counts how its strokes were clipped. */
function counting(): Clipping & { near: number; whole: number } {
	const counts: Clipping & { near: number; whole: number } = {
		near: 0,
		whole: 0,
		clip: (clipType, subject, clip) => {
			const made = clipNear(clipType, subject, clip, apply);
			if (made) counts.near += 1;
			else counts.whole += 1;
			return made ?? apply(clipType, subject, clip);
		},
		settle: NEAR_CLIPPING.settle,
	};
	return counts;
}

describe('clipping near a stroke', () => {
	it('gives the very rings that clipping the whole layer gives, stroke after stroke', () => {
		let near = 0;
		fc.assert(
			fc.property(fc.array(stroke, { minLength: 8, maxLength: 28 }), (strokes) => {
				near += clipBothWays(strokes);
			}),
			{ numRuns: 40 },
		);
		expect(near).toBeGreaterThan(100);
	});

	it('leaves a sliver far from a stroke as it was, where clipping the whole joins it to the ring it touches', () => {
		// A stroke drawn out and back leaves a sliver beside its outline; water dabbed inside
		// the land is clipped near, and the whole clip's pass over the outline takes the sliver in.
		const doubledBack: Stroke = {
			x: 0,
			y: 0,
			steps: [
				{ dx: 68_793, dy: 11_038 },
				{ dx: -47_745, dy: -9_583 },
				{ dx: 0, dy: 0 },
			],
			widthM: 55_668,
			round: false,
			resolved: false,
			water: false,
		};
		const dab: Stroke = {
			x: 0,
			y: 0,
			steps: [{ dx: 0, dy: 0 }],
			widthM: 30_000,
			round: false,
			resolved: false,
			water: true,
		};
		const land = apply(ClipType.Union, [], pathsOf(doubledBack, 0));
		const paths = pathsOf(dab, 1);
		const whole = apply(ClipType.Difference, land, paths);
		const made = clipNear(ClipType.Difference, land, paths, apply, ANY_SIZE);
		expect(made && unsigned(made)).not.toEqual(unsigned(whole));
		expect(made && differOnlyFarFromStroke(land, paths, made, whole)).toBe(true);
	});

	it('leaves a sliver far from a stroke as it was, though the ring it touches comes near the stroke', () => {
		// The stroke drawn back leaves a sliver 6 km from its outline's far end, and the lake
		// dabbed inside the land reaches that outline's other side: the outline is sent, the
		// sliver is not, and clipping the whole joins the two far from the lake (seed 1963510802).
		const drawnBack: Stroke = {
			x: 26_979,
			y: 0,
			steps: [
				{ dx: -57_574, dy: -11_058 },
				{ dx: 76_821, dy: 27_961 },
				{ dx: 55_627, dy: 61_707 },
			],
			widthM: 138_272,
			round: false,
			resolved: false,
			water: false,
		};
		const lake: Stroke = {
			x: 0,
			y: 28_500,
			steps: [{ dx: 0, dy: 0 }],
			widthM: 33_005,
			round: true,
			resolved: false,
			water: true,
		};
		const land = apply(ClipType.Union, [], pathsOf(drawnBack, 0));
		const paths = pathsOf(lake, 1);
		const whole = apply(ClipType.Difference, land, paths);
		const made = clipNear(ClipType.Difference, land, paths, apply, ANY_SIZE);
		const [outline, sliver] = land;
		const [joined, hole] = whole;
		expect([outline, sliver, joined].map((ring) => ring?.length)).toEqual([69, 3, 70]);
		expect(made && unsigned(made)).toEqual(unsigned([outline, hole, sliver] as Paths64));
		expect(made && differOnlyFarFromStroke(land, paths, made, whole)).toBe(true);
	});

	it('folds a continent of many strokes to the very land and water a whole fold gives', () => {
		const ops = heavyContinent(240);
		const counts = counting();
		const near = new FoldCache(counts);
		const whole = new FoldCache(WHOLE_CLIPPING);
		for (const strokes of [60, 120, 180, 240]) {
			const prefix = ops.slice(0, strokes);
			expect(sameNumbers(near.fold(prefix, FIXTURE_FRAME))).toEqual(
				sameNumbers(whole.fold(prefix, FIXTURE_FRAME)),
			);
		}
		// Once the layer is large, nearly every stroke is clipped near.
		expect(counts.near).toBeGreaterThan(counts.whole * 2);
	});

	it('matches a whole fold through appends, undos and redos on a large layer', () => {
		const ops = heavyContinent(150);
		const near = new FoldCache();
		const whole = new FoldCache(WHOLE_CLIPPING);
		for (const length of [100, 140, 139, 150, 97, 150, 149, 60, 150]) {
			const prefix = ops.slice(0, length);
			expect(sameNumbers(near.fold(prefix, FIXTURE_FRAME))).toEqual(
				sameNumbers(whole.fold(prefix, FIXTURE_FRAME)),
			);
		}
	});

	it('sends the clipper a small share of a large layer, and leaves far rings the rings they were', () => {
		const ops = heavyContinent(240);
		const { land } = new FoldCache(WHOLE_CLIPPING).fold(ops, FIXTURE_FRAME);
		const dab = [ringToPath(circle(0, 0, 30_000), FRAME.quantumM, sourceOf(ops.length))];
		let sent = 0;
		const made = clipNear(ClipType.Union, land, dab, (clipType, subject, clip) => {
			sent = pointsIn(subject);
			return apply(clipType, subject, clip);
		});
		expect(made && unsigned(made)).toEqual(unsigned(apply(ClipType.Union, land, dab)));
		expect(sent).toBeGreaterThan(0);
		expect(sent).toBeLessThan(pointsIn(land) / 4);
		const before = new Set(land);
		expect(made?.filter((ring) => before.has(ring)).length).toBeGreaterThan(land.length / 2);
	});

	it('takes a stroke in the middle of wide land for land on land, and water there for a lake', () => {
		const continent = apply(
			ClipType.Union,
			[ringToPath(circle(0, 0, 900_000, FINE_SEGMENTS), FRAME.quantumM, 1)],
			[],
		);
		const lake = [ringToPath(circle(300_000, 0, 60_000), FRAME.quantumM, 2)];
		const withLake = apply(ClipType.Difference, continent, lake);
		const dab = [ringToPath(circle(-200_000, 100_000, 40_000), FRAME.quantumM, 3)];
		for (const subject of [continent, withLake]) {
			for (const type of [ClipType.Union, ClipType.Difference]) {
				const made = clipNear(type, subject, dab, apply);
				expect(made && unsigned(made)).toEqual(unsigned(apply(type, subject, dab)));
			}
		}
		// Land on land changes nothing; water there is one more ring, a hole.
		expect(clipNear(ClipType.Union, continent, dab, apply)).toEqual(continent);
		expect(clipNear(ClipType.Difference, continent, dab, apply)).toHaveLength(2);
	});

	it('takes a stroke in a lake for an island, the lake itself left out', () => {
		const continent = [ringToPath(circle(0, 0, 900_000, FINE_SEGMENTS), FRAME.quantumM, 1)];
		const lake = [ringToPath(circle(0, 0, 500_000, FINE_SEGMENTS), FRAME.quantumM, 2)];
		const ringed = apply(ClipType.Difference, continent, lake);
		const dab = [ringToPath(circle(20_000, -30_000, 40_000), FRAME.quantumM, 3)];
		const made = clipNear(ClipType.Union, ringed, dab, apply);
		expect(made && unsigned(made)).toEqual(unsigned(apply(ClipType.Union, ringed, dab)));
		expect(made).toHaveLength(3);
	});

	it('stands in for far stretches by chords that cross nothing, one ring lying around another', () => {
		// Two rings of land, one around the other, and a stroke that joins them at one place:
		// the far side of each goes round the stroke, and a straight chord across one would
		// cross the other.
		const hoop = (outerM: number, innerM: number, source: number) =>
			apply(
				ClipType.Difference,
				[ringToPath(circle(0, 0, outerM, FINE_SEGMENTS / 4), FRAME.quantumM, source)],
				[ringToPath(circle(0, 0, innerM, FINE_SEGMENTS / 4), FRAME.quantumM, source)],
			);
		const hoops = apply(ClipType.Union, hoop(500_000, 450_000, 1), hoop(300_000, 250_000, 2));
		const bridge = [ringToPath(circle(-375_000, 0, 100_000), FRAME.quantumM, 3)];
		let sent = 0;
		const made = clipNear(ClipType.Union, hoops, bridge, (clipType, subject, clip) => {
			sent = pointsIn(subject);
			return apply(clipType, subject, clip);
		});
		expect(made && unsigned(made)).toEqual(unsigned(apply(ClipType.Union, hoops, bridge)));
		expect(sent).toBeLessThan(pointsIn(hoops) / 2);
	});

	it('leaves a small layer to be clipped whole', () => {
		const land = apply(ClipType.Union, [ringToPath(circle(0, 0, 100_000), FRAME.quantumM, 1)], []);
		const dab = [ringToPath(circle(90_000, 0, 30_000), FRAME.quantumM, 2)];
		expect(pointsIn(land)).toBeLessThan(NEAR_CLIP.fromPoints);
		expect(clipNear(ClipType.Union, land, dab, apply)).toBeUndefined();
		expect(unsigned(clipNear(ClipType.Union, land, dab, apply, ANY_SIZE) ?? [])).toEqual(
			unsigned(apply(ClipType.Union, land, dab)),
		);
	});
});

describe('rings as the clipper leaves them', () => {
	const pass = (rings: Paths64) => apply(ClipType.Union, rings, []);
	/** A ring through the points given, wound the way the clipper winds an outer ring. */
	const ring = (...points: [number, number][]): Path64 => {
		const [made] = pass([points.map(([x, y]) => ({ x, y, z: 1 }))]);
		if (!made) throw new Error('the points enclose nothing');
		return made;
	};
	/** Every way round a ring can start. */
	const turns = (path: Path64) => path.map((_, k) => [...path.slice(k), ...path.slice(0, k)]);

	it('start after their topmost vertex, wherever they started before', () => {
		const kite = ring([0, 0], [-40, 60], [0, 200], [50, 70]);
		for (const turned of turns(kite)) {
			expect(settledAll([turned], ANY_SIZE)).toEqual(pass([turned]));
		}
		expect(settledAll([kite], ANY_SIZE)?.[0]?.at(-1)).toEqual({ x: 0, y: 0, z: 1 });
	});

	it('end with the last vertex of a level top edge, and the easternmost of twin peaks', () => {
		const table = ring([0, 0], [80, 0], [100, 90], [-20, 90]);
		const horns = ring([0, 0], [20, 50], [40, 0], [60, 120], [-20, 120]);
		for (const shape of [table, horns]) {
			for (const turned of turns(shape)) {
				expect(settledAll([turned], ANY_SIZE)).toEqual(pass([turned]));
			}
		}
	});

	it('are not vouched for where the top is level in more ways than one', () => {
		const tableAndHorn = ring([0, 0], [30, 0], [40, 40], [50, 0], [70, 100], [-20, 100]);
		expect(settledAll([tableAndHorn], ANY_SIZE)).toBeUndefined();
	});

	it('come lowest first, and are not vouched for in any other order', () => {
		const low = ring([0, 100], [-30, 200], [30, 200]);
		const high = ring([200, 0], [170, 90], [230, 90]);
		expect(settledAll([low, high], ANY_SIZE)).toEqual(pass([low, high]));
		expect(settledAll([high, low], ANY_SIZE)).toBeUndefined();
		expect(pass([high, low])).toEqual(pass([low, high]));
	});

	it('are what one more pass over any painted land gives, whatever ring starts where', () => {
		fc.assert(
			fc.property(
				fc.array(stroke, { minLength: 2, maxLength: 12 }),
				fc.array(fc.nat(), { minLength: 1, maxLength: 8 }),
				(strokes, starts) => {
					const land = strokes.reduce<Paths64>(
						(made, one, index) => apply(ClipType.Union, made, pathsOf(one, index)),
						[],
					);
					const turned = land.map((path, r) => {
						const k = (starts[r % starts.length] ?? 0) % path.length;
						return [...path.slice(k), ...path.slice(0, k)];
					});
					const settled = settledAll(turned, ANY_SIZE);
					const passed = pass(turned);
					// A pass that takes the tip off a thin spike is no pass that changes nothing.
					if (settled && pointsIn(passed) === pointsIn(turned)) {
						expect(unsigned(settled)).toEqual(unsigned(passed));
					}
				},
			),
			{ numRuns: 60 },
		);
	});

	it('are asked for only of a layer large enough to be clipped near', () => {
		const kite = ring([0, 0], [-40, 60], [0, 200], [50, 70]);
		expect(settledAll([kite])).toBeUndefined();
	});
});

describe('the fold of a large layer', () => {
	const ops: SurfaceOp[] = heavyContinent(120);
	// A ring of land round open water on the continent's east: the last stroke closes it.
	const loop = Array.from({ length: 8 }, (_, k): SurfaceOp => {
		const [cos, sin] = [Math.cos((k / 8) * Math.PI * 2), Math.sin((k / 8) * Math.PI * 2)];
		return {
			id: `loop_${k}`,
			value: 'land',
			shape: [circle(3_200_000 + cos * 260_000, sin * 260_000, 130_000)],
			corridorM: 20_000,
			roughness: 1,
		};
	});

	it('fills a pocket a stroke closes off as a whole fold does', () => {
		const near = new FoldCache();
		const whole = new FoldCache(WHOLE_CLIPPING);
		const painted = [...ops, ...loop];
		const filled = near.fold(painted, FIXTURE_FRAME);
		expect(sameNumbers(filled)).toEqual(sameNumbers(whole.fold(painted, FIXTURE_FRAME)));
		const open = near.fold(painted.slice(0, -1), FIXTURE_FRAME);
		/** Holes wind the other way, so they come off what the rings around them hold. */
		const areaOf = (paths: Paths64) =>
			Math.abs(
				paths.reduce((sum, path) => {
					let twice = 0;
					path.forEach((p, i) => {
						const q = path[(i + 1) % path.length] ?? p;
						twice += p.x * q.y - q.x * p.y;
					});
					return sum + twice / 2;
				}, 0),
			);
		// The pocket is land once the loop is closed: more land than the last stroke covers.
		const dab = Math.PI * 13_000 ** 2;
		expect(areaOf(filled.land) - areaOf(open.land)).toBeGreaterThan(dab);
	});

	it('makes one ground of a filled pocket and the island that stood in it, as a whole fold does', () => {
		// An island in the water the loop will close round: once the pocket is land it is no
		// island, and its shore is no ring of the land.
		const island: SurfaceOp = {
			id: 'island',
			value: 'land',
			shape: [circle(3_200_000, 0, 60_000)],
			corridorM: 20_000,
			roughness: 1,
		};
		const painted = [...ops, island, ...loop];
		const filled = new FoldCache().fold(painted, FIXTURE_FRAME);
		const whole = new FoldCache(WHOLE_CLIPPING).fold(painted, FIXTURE_FRAME);
		expect(filled.land).toHaveLength(whole.land.length);
		expect(sameNumbers(filled)).toEqual(sameNumbers(whole));
	});
});
