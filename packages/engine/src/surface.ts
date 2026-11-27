import type { Ring } from '@map/scene';
import {
	area,
	Clipper64,
	ClipType,
	FillRule,
	getBounds,
	getBoundsPaths,
	intersect,
	type Path64,
	type Paths64,
	type Point64,
	PointInPolygonResult,
	pointInPolygon,
	type Rect64,
	reversePath,
} from 'clipper2-ts';
import { PrefixFold } from './fold';
import { ringToPath, type WorldFrame } from './geometry';
import { type ClipWhole, clipNear, settledAll } from './near-clip';

export type SurfaceValue = 'land' | 'water';

/** A paint stroke on the surface layer (DATA_MODEL §4.2), already in world meters. */
export interface SurfaceOp {
	id: string;
	value: SurfaceValue;
	/** Rings painted together (union, nonzero), e.g. a stroke outline plus its enclosed area. */
	shape: Ring[];
	/** Stroke precision in meters: how far the result may stray from what was drawn. */
	corridorM: number;
	/** 0 = exactly as drawn, 1 = default, above 1 = wilder. */
	roughness: number;
}

/** Vertex Z values carry provenance: the 1-based index of the op that produced the vertex. */
export const NO_SOURCE = 0;

export function keepFirstSource(
	bot1: Point64,
	_top1: Point64,
	bot2: Point64,
	_top2: Point64,
	pt: Point64,
) {
	pt.z = bot1.z ?? bot2.z ?? NO_SOURCE;
}

export function sourceOf(index: number): number {
	return index + 1;
}

function opPaths(op: SurfaceOp, index: number, frame: WorldFrame): Paths64 {
	return op.shape.map((ring) => ringToPath(ring, frame.quantumM, sourceOf(index)));
}

export function apply(clipType: ClipType, subject: Paths64, clip: Paths64): Paths64 {
	const clipper = new Clipper64();
	clipper.zCallback = keepFirstSource;
	clipper.addSubject(subject);
	clipper.addClip(clip);
	const result: Paths64 = [];
	clipper.execute(clipType, FillRule.NonZero, result);
	return result;
}

/**
 * How a stroke is clipped into a layer. Both ways give the very same rings: the second spares
 * the clipper what lies far from the stroke, and is what makes a large layer quick to fold.
 */
export interface Clipping {
	clip: ClipWhole;
	/** The rings as one more pass of the clipper would leave them, with nothing to clip. */
	settle(rings: Paths64): Paths64;
}

/** Every stroke against the whole of the layer: what `NEAR_CLIPPING` is held to. */
export const WHOLE_CLIPPING: Clipping = {
	clip: apply,
	settle: (rings) => apply(ClipType.Union, rings, []),
};

/** Every stroke against what lies near it, and against the whole wherever that cannot be vouched for. */
export const NEAR_CLIPPING: Clipping = {
	clip: (clipType, subject, clip) =>
		clipNear(clipType, subject, clip, apply) ?? apply(clipType, subject, clip),
	settle: (rings) => settledAll(rings) ?? WHOLE_CLIPPING.settle(rings),
};

function isHole(path: Path64): boolean {
	return area(path) < 0;
}

function overlaps(a: Rect64, b: Rect64): boolean {
	return a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
}

/**
 * Water pockets that a land stroke encloses fill in, unless water was already painted there:
 * an outline drawn in several strokes becomes land. Water painted afterwards carves lakes.
 * Only a pocket the stroke touches can be newly enclosed, so only those are checked.
 */
function fillEnclosed(land: Paths64, water: Paths64, stroke: Paths64, clipping: Clipping): Paths64 {
	const strokeBounds = getBoundsPaths(stroke);
	const filled: { pocket: Path64; bounds: Rect64 }[] = [];
	const kept = land.filter((path) => {
		if (!isHole(path)) return true;
		const bounds = getBounds(path);
		if (!overlaps(bounds, strokeBounds)) return true;
		const nearbyWater = water.filter((w) => overlaps(getBounds(w), bounds));
		const painted =
			nearbyWater.length > 0 &&
			intersect([reversePath(path)], nearbyWater, FillRule.NonZero).length > 0;
		if (!painted) filled.push({ pocket: path, bounds });
		return painted;
	});
	if (filled.length === 0) return land;
	// What stood in a pocket now stands in land, an island no more: only a pass over everything
	// makes one ground of the two. Rings never cross, so where a ring's first point lies, it lies.
	const island = kept.some(([first]) =>
		filled.some(
			({ pocket, bounds }) =>
				first !== undefined &&
				first.x > bounds.left &&
				first.x < bounds.right &&
				first.y > bounds.top &&
				first.y < bounds.bottom &&
				pointInPolygon(first, pocket) === PointInPolygonResult.IsInside,
		),
	);
	return (island ? WHOLE_CLIPPING : clipping).settle(kept);
}

export interface FoldState {
	land: Paths64;
	water: Paths64;
}

const EMPTY_FOLD: FoldState = { land: [], water: [] };

function applyOp(
	state: FoldState,
	op: SurfaceOp,
	index: number,
	frame: WorldFrame,
	clipping: Clipping,
): FoldState {
	const { clip } = clipping;
	const paths = opPaths(op, index, frame);
	if (op.value === 'land') {
		return {
			land: fillEnclosed(clip(ClipType.Union, state.land, paths), state.water, paths, clipping),
			water: state.water,
		};
	}
	return {
		land: clip(ClipType.Difference, state.land, paths),
		water: clip(ClipType.Union, state.water, paths),
	};
}

/** The surface layer's fold: land, and the water painted explicitly (for the enclosure rule). */
export class FoldCache extends PrefixFold<SurfaceOp, FoldState> {
	constructor(clipping: Clipping = NEAR_CLIPPING) {
		super(EMPTY_FOLD, (state, op, index, frame) => applyOp(state, op, index, frame, clipping));
	}
}

/** Applies paint ops in order (overwrite semantics) and returns land polygons in world units. */
export function foldSurface(
	ops: readonly SurfaceOp[],
	frame: WorldFrame,
	cache = new FoldCache(),
): Paths64 {
	return cache.fold(ops, frame).land;
}

export function opForSource<Op>(ops: readonly Op[], source: number | undefined): Op | undefined {
	return source === undefined || source === NO_SOURCE ? undefined : ops[source - 1];
}
