import type { Ring } from '@map/scene';
import {
	area,
	Clipper64,
	ClipType,
	difference,
	FillRule,
	intersect,
	type Path64,
	type Paths64,
	type Point64,
	reversePath,
} from 'clipper2-ts';
import { ringToPath, type WorldFrame } from './geometry';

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

function keepFirstSource(
	bot1: Point64,
	_top1: Point64,
	bot2: Point64,
	_top2: Point64,
	pt: Point64,
) {
	pt.z = bot1.z ?? bot2.z ?? NO_SOURCE;
}

function sourceOf(index: number): number {
	return index + 1;
}

function opPaths(op: SurfaceOp, index: number, frame: WorldFrame): Paths64 {
	return op.shape.map((ring) => ringToPath(ring, frame.quantumM, sourceOf(index)));
}

function apply(clipType: ClipType, subject: Paths64, clip: Paths64): Paths64 {
	const clipper = new Clipper64();
	clipper.zCallback = keepFirstSource;
	clipper.addSubject(subject);
	clipper.addClip(clip);
	const result: Paths64 = [];
	clipper.execute(clipType, FillRule.NonZero, result);
	return result;
}

function isHole(path: Path64): boolean {
	return area(path) < 0;
}

/**
 * Water pockets that a land stroke encloses fill in, unless water was already painted there:
 * an outline drawn in several strokes becomes land. Water painted afterwards carves lakes.
 */
function fillEnclosed(land: Paths64, water: Paths64): Paths64 {
	const kept = land.filter(
		(path) => !isHole(path) || intersect([reversePath(path)], water, FillRule.NonZero).length > 0,
	);
	return kept.length === land.length ? land : apply(ClipType.Union, kept, []);
}

/** Applies paint ops in order (overwrite semantics) and returns land polygons in world units. */
export function foldSurface(ops: readonly SurfaceOp[], frame: WorldFrame): Paths64 {
	let land: Paths64 = [];
	let water: Paths64 = [];
	ops.forEach((op, index) => {
		const paths = opPaths(op, index, frame);
		if (op.value === 'land') {
			land = fillEnclosed(apply(ClipType.Union, land, paths), water);
		} else {
			land = apply(ClipType.Difference, land, paths);
			water = apply(ClipType.Union, water, paths);
		}
	});
	return land;
}

/** What a candidate stroke would change: land it adds, or land it removes. */
export function paintDelta(
	ops: readonly SurfaceOp[],
	candidate: SurfaceOp,
	frame: WorldFrame,
	before: Paths64 = foldSurface(ops, frame),
): Paths64 {
	const after = foldSurface([...ops, candidate], frame);
	return candidate.value === 'land'
		? difference(after, before, FillRule.NonZero)
		: difference(before, after, FillRule.NonZero);
}

export function opForSource(
	ops: readonly SurfaceOp[],
	source: number | undefined,
): SurfaceOp | undefined {
	return source === undefined || source === NO_SOURCE ? undefined : ops[source - 1];
}
