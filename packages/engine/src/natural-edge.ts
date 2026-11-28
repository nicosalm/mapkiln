// The natural edge of painted relief and cover (PLAN D59). What was painted bounds an area and
// the brush's outline does not show: the edge of each stroke moves inward by fractal noise
// anchored to the world, by an amount the stroke's corridor sets, as a coast moves about the
// edge of painted land. Nothing moves outward, so nothing stands where nothing was painted.
//
// Classes nest in a given order, the highest first: each class is roughened together with all
// above it, and keeps what those leave. So a range's edge is rough where it rises out of hills
// as much as where it meets the plain, and the hills take the ground it gives up: classes that
// share a boundary meet with no bare gap.
//
// How far a point of an edge moves hangs on that point, on which way the edge runs there and
// on the strokes near it along the edge, never on the rest of its ring: a stroke changes the
// edge only where it lies.
import type { ClassId, EdgeGenerator } from '@map/packs';
import { Fingerprint } from '@map/shared';
import {
	area,
	Clipper64,
	ClipType,
	difference,
	FillRule,
	intersect,
	type Path64,
	type Paths64,
	union,
} from 'clipper2-ts';
import { distance, sameRings } from './geometry';
import { clamp01 } from './math';
import { coastNoise, octaveLadder } from './outline-noise';
import { apply, NO_SOURCE, opForSource } from './surface';

const HALF = 0.5;
/** A ring bounds ground from three points on. */
const MIN_RING_POINTS = 3;
/**
 * A ring smaller than this, in square coordinate units, is what rounding leaves where two
 * edges that should meet differ by a unit: no ground.
 */
const SPECK_UNITS2 = 4;

/** What an edge needs of each painted stroke: its precision and its roughness. */
export interface EdgeOp {
	corridorM: number;
	roughness: number;
}

/** How a layer's edges are made, for a map at one scale. */
export interface NaturalEdges {
	generator: EdgeGenerator;
	/** The layer's classes, the highest first: each rises out of those after it. */
	order: readonly ClassId[];
	metersPerMm: number;
	quantumM: number;
	seed: number;
}

/** Results reused between derives: each is what a fresh computation would give. */
export class EdgeCache {
	/** The natural areas as last made, kept while what was painted and how edges are made stand. */
	last?: {
		painted: ReadonlyMap<ClassId, Paths64>;
		made: string;
		natural: ReadonlyMap<ClassId, Paths64>;
	};
	/**
	 * Each ring as last moved, by a digest of its points and of how far each may move, under
	 * `made`: a stroke moves again only the rings it changed.
	 */
	rings = new Map<string, Path64>();
	made?: string;
	/** How many rings were moved: the rest were kept. */
	moved = 0;
}

/** What moving an edge reads besides the edge itself, worked out once for a layer. */
interface Moving {
	generator: EdgeGenerator;
	quantumM: number;
	seed: number;
	/** How far apart points along an edge are at most, in coordinate units. */
	stepUnits: number;
	capM: number;
	corridorCapM: number;
	fullCorridorM: number;
	ladder: number[];
	/** How many points to either side of a point its direction and its amount are read over. */
	tangentReach: number;
	blendReach: number;
}

function movingOf({ generator, metersPerMm, quantumM, seed }: NaturalEdges): Moving {
	const capM = generator.amplitudeMaxMm * metersPerMm;
	return {
		generator,
		quantumM,
		seed,
		stepUnits: (generator.stepMm * metersPerMm) / quantumM,
		capM,
		corridorCapM: generator.corridorMaxMm * metersPerMm,
		fullCorridorM: generator.fullCorridorMm * metersPerMm,
		ladder: octaveLadder(
			generator,
			generator.finestWavelengthMm * metersPerMm,
			capM * generator.wavelengthOfAmplitude,
		),
		tangentReach: Math.max(1, Math.round(generator.tangentMm / generator.stepMm)),
		blendReach: Math.max(0, Math.round(generator.blendMm / generator.stepMm)),
	};
}

/** The most the edge a stroke painted may move, in meters: nothing for one painted exactly. */
function amplitudeOf(op: EdgeOp | undefined, moving: Moving): number {
	if (!op) return 0;
	const corridorM = Math.min(op.corridorM, moving.corridorCapM);
	const share = moving.fullCorridorM > 0 ? Math.min(1, corridorM / moving.fullCorridorM) : 1;
	return Math.min(
		moving.capM,
		moving.generator.amplitudeOfCorridor * corridorM * share * op.roughness,
	);
}

/** Points along a ring, no farther apart than a step, each with the most it may move. */
interface Sampled {
	count: number;
	x: Float64Array;
	y: Float64Array;
	amplitude: Float64Array;
}

/**
 * A ring cut into steps, each of its edges by itself, so where its points fall hangs on that
 * edge alone. `amplitudes` holds the most each edge may move, by the point it starts at.
 */
function sampled(ring: Path64, amplitudes: Float64Array, stepUnits: number): Sampled {
	const n = ring.length;
	const parts = new Int32Array(n);
	let count = 0;
	for (let i = 0; i < n; i++) {
		const a = ring[i];
		const b = ring[(i + 1) % n];
		if (!a || !b) continue;
		parts[i] = Math.max(1, Math.ceil(distance(b.x - a.x, b.y - a.y) / stepUnits));
		count += parts[i] ?? 0;
	}
	const x = new Float64Array(count);
	const y = new Float64Array(count);
	const amplitude = new Float64Array(count);
	let at = 0;
	for (let i = 0; i < n; i++) {
		const a = ring[i];
		const b = ring[(i + 1) % n];
		const steps = parts[i] ?? 0;
		if (!a || !b) continue;
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		for (let k = 0; k < steps; k++) {
			const t = k / steps;
			x[at] = a.x + dx * t;
			y[at] = a.y + dy * t;
			amplitude[at] = amplitudes[i] ?? 0;
			at++;
		}
	}
	return { count, x, y, amplitude };
}

/**
 * How far each point may move, evened out along the ring where strokes of different corridors
 * meet: the mean over `reach` points to either side.
 */
function blended({ count, amplitude }: Sampled, reach: number): Float64Array {
	if (reach === 0) return amplitude;
	const out = new Float64Array(count);
	// Every index is taken round the ring from far enough on that none is negative.
	const round = count * (reach + 1);
	let sum = 0;
	for (let k = -reach; k <= reach; k++) sum += amplitude[(k + round) % count] ?? 0;
	const span = reach * 2 + 1;
	for (let i = 0; i < count; i++) {
		out[i] = sum / span;
		sum -= amplitude[(i - reach + round) % count] ?? 0;
		sum += amplitude[(i + reach + 1) % count] ?? 0;
	}
	return out;
}

/** A ring with each of its points moved into the ground it bounds, by its share of the most it may. */
function movedRing(ring: Path64, amplitudes: Float64Array, moving: Moving): Path64 {
	const { generator, quantumM, seed, ladder, tangentReach } = moving;
	const points = sampled(ring, amplitudes, moving.stepUnits);
	const { count, x, y } = points;
	const most = blended(points, moving.blendReach);
	const out: Path64 = [];
	for (let i = 0; i < count; i++) {
		const px = x[i] ?? 0;
		const py = y[i] ?? 0;
		const amplitude = most[i] ?? 0;
		const before = (i - tangentReach + count * tangentReach) % count;
		const after = (i + tangentReach) % count;
		const tx = (x[after] ?? 0) - (x[before] ?? 0);
		const ty = (y[after] ?? 0) - (y[before] ?? 0);
		const length = distance(tx, ty);
		if (amplitude <= 0 || length === 0) {
			out.push({ x: Math.round(px), y: Math.round(py), z: NO_SOURCE });
			continue;
		}
		const noise = coastNoise(
			px * quantumM,
			py * quantumM,
			amplitude * generator.wavelengthOfAmplitude,
			ladder,
			generator,
			seed,
		);
		const reach = (amplitude * clamp01(HALF + generator.contrast * HALF * noise)) / quantumM;
		// The ground lies to the left of the way round it, for outer rings and holes alike.
		out.push({
			x: Math.round(px + (-ty / length) * reach),
			y: Math.round(py + (tx / length) * reach),
			z: NO_SOURCE,
		});
	}
	return out;
}

/**
 * A region with its edge moved inward. A moved edge may cross itself at a sharp corner: the
 * loops it makes are dropped, and the result is cut to the region, so it never reaches past
 * what the region covers.
 */
function roughened(
	region: Paths64,
	ops: readonly EdgeOp[],
	moving: Moving,
	cache: EdgeCache,
	used: Map<string, Path64>,
): Paths64 {
	if (region.length === 0) return region;
	const moved: Paths64 = [];
	let moves = false;
	for (const ring of region) {
		if (ring.length < MIN_RING_POINTS) continue;
		const amplitudes = new Float64Array(ring.length);
		const print = new Fingerprint().add(ring.length);
		ring.forEach(({ x, y, z }, index) => {
			const amplitude = amplitudeOf(opForSource(ops, z), moving);
			amplitudes[index] = amplitude;
			if (amplitude > 0) moves = true;
			print.add(x).add(y).addNumber(amplitude);
		});
		const key = print.digest();
		let ringMoved = used.get(key) ?? cache.rings.get(key);
		if (!ringMoved) {
			ringMoved = movedRing(ring, amplitudes, moving);
			cache.moved += 1;
		}
		used.set(key, ringMoved);
		moved.push(ringMoved);
	}
	// Strokes painted exactly keep exactly what they painted.
	if (!moves) return region;
	const clipper = new Clipper64();
	clipper.addSubject(moved);
	const clean: Paths64 = [];
	clipper.execute(ClipType.Union, FillRule.Positive, clean);
	return intersect(clean, region, FillRule.NonZero);
}

/**
 * A region's rings with points of their own. Where two edges cross at a point of either, the
 * clipper writes the crossing's source into the very point it was handed: what was painted is
 * given to it as a copy, so a fold stays what it was and roughens the same every time.
 */
function copied(region: Paths64): Paths64 {
	return region.map((ring) => ring.map(({ x, y, z }) => ({ x, y, z })));
}

/**
 * Every painted class's natural area: what was painted with it, its edge roughened. A class
 * whose area comes out as it last did is the very object it was, whatever else was painted.
 */
export function naturalAreas(
	painted: ReadonlyMap<ClassId, Paths64>,
	ops: readonly EdgeOp[],
	edges: NaturalEdges,
	cache: EdgeCache,
): ReadonlyMap<ClassId, Paths64> {
	const made = JSON.stringify(edges);
	if (cache.last?.painted === painted && cache.last.made === made) return cache.last.natural;
	if (cache.made !== made) {
		cache.rings = new Map();
		cache.made = made;
	}
	const moving = movingOf(edges);
	const ranked = [
		...edges.order.filter((id) => painted.has(id)),
		...[...painted.keys()].filter((id) => !edges.order.includes(id)),
	];
	const used = new Map<string, Path64>();
	const natural = new Map<ClassId, Paths64>();
	let above: Paths64 = [];
	let aboveNatural: Paths64 = [];
	for (const classId of ranked) {
		const paintedAs = painted.get(classId) ?? [];
		const region = copied(paintedAs);
		// Joined with their sources kept: each point of the edge moves by its own stroke's corridor.
		const together = above.length > 0 ? apply(ClipType.Union, above, region) : region;
		const edge = roughened(together, ops, moving, cache, used);
		const own = aboveNatural.length > 0 ? difference(edge, aboveNatural, FillRule.NonZero) : edge;
		const ground =
			own === region ? paintedAs : own.filter((ring) => Math.abs(area(ring)) > SPECK_UNITS2);
		const last = cache.last?.made === made ? cache.last.natural.get(classId) : undefined;
		if (ground.length > 0) natural.set(classId, last && sameRings(last, ground) ? last : ground);
		above = together;
		// Every class above is left out of a class below, not the nearest alone: where two
		// edges that should meet differ by a sliver, no ground is two classes'.
		aboveNatural = aboveNatural.length > 0 ? union(aboveNatural, edge, FillRule.NonZero) : edge;
	}
	cache.rings = used;
	cache.last = { painted, made, natural };
	return natural;
}
