// The paint fold as plain, storable data. Folding is the slow part of opening a big world
// (~7 ms per stroke on a large continent), so the app keeps the last fold in IndexedDB and
// reopening only folds strokes added since.
import type { Paths64 } from 'clipper2-ts';
import type { WorldFrame } from './geometry';
import type { FoldCache, SurfaceOp } from './surface';

/**
 * Bump whenever fold output changes (the fold golden test fails when it does), so snapshots
 * written by older code are ignored instead of restored. 2: a large layer is clipped near each
 * stroke (`near-clip.ts`), which leaves alone the far spikes thinner than a coordinate unit
 * that clipping everything now and then took the tip off. 3: an island in a pocket that a
 * stroke fills is one ground with the land round it, where its shore was left as a ring.
 * 4: the fold is as it was, but the golden's strokes are resolved as a brush now paints them,
 * and the golden cannot tell that from a change to the fold.
 */
export const FOLD_SNAPSHOT_VERSION = 4;

const INT32_MIN = -(2 ** 31);
const INT32_MAX = 2 ** 31 - 1;
/** x, y and the provenance z of each vertex. */
const VALUES_PER_POINT = 3;

export interface EncodedPaths {
	/** Number of points in each path. */
	lengths: Int32Array;
	points: Int32Array;
}

export interface FoldSnapshot {
	version: number;
	quantumM: number;
	seed: number;
	/** The op ids this fold covers, in order. */
	ids: string[];
	land: EncodedPaths;
	water: EncodedPaths;
}

function isInt32(value: number): boolean {
	return Number.isInteger(value) && value >= INT32_MIN && value <= INT32_MAX;
}

function encodePaths(paths: Paths64): EncodedPaths | undefined {
	const lengths = new Int32Array(paths.length);
	const total = paths.reduce((sum, path) => sum + path.length, 0);
	const points = new Int32Array(total * VALUES_PER_POINT);
	let k = 0;
	for (const [index, path] of paths.entries()) {
		lengths[index] = path.length;
		for (const point of path) {
			const z = point.z ?? 0;
			if (!isInt32(point.x) || !isInt32(point.y) || !isInt32(z)) return undefined;
			points[k++] = point.x;
			points[k++] = point.y;
			points[k++] = z;
		}
	}
	return { lengths, points };
}

function decodePaths({ lengths, points }: EncodedPaths): Paths64 | undefined {
	if (!(lengths instanceof Int32Array) || !(points instanceof Int32Array)) return undefined;
	const total = lengths.reduce((sum, length) => sum + length, 0);
	if (lengths.some((length) => length < 0) || total * VALUES_PER_POINT !== points.length)
		return undefined;
	const paths: Paths64 = [];
	let k = 0;
	for (const length of lengths) {
		const path = [];
		for (let i = 0; i < length; i++) {
			path.push({ x: points[k] ?? 0, y: points[k + 1] ?? 0, z: points[k + 2] ?? 0 });
			k += VALUES_PER_POINT;
		}
		paths.push(path);
	}
	return paths;
}

/** A snapshot of the fold of exactly `ops`, or undefined if the cache no longer holds it. */
export function snapshotFold(
	cache: FoldCache,
	ops: readonly SurfaceOp[],
	frame: WorldFrame,
): FoldSnapshot | undefined {
	const checkpoint = cache.checkpointFor(ops, frame);
	if (!checkpoint) return undefined;
	const land = encodePaths(checkpoint.state.land);
	const water = encodePaths(checkpoint.state.water);
	if (!land || !water) return undefined;
	return {
		version: FOLD_SNAPSHOT_VERSION,
		quantumM: frame.quantumM,
		seed: frame.seed,
		ids: checkpoint.ids,
		land,
		water,
	};
}

/**
 * Seeds the cache from a stored snapshot. Returns false, leaving the cache untouched, when the
 * snapshot is from another engine version or frame, or is malformed; the next fold then simply
 * starts from scratch.
 */
export function restoreFold(cache: FoldCache, snapshot: unknown, frame: WorldFrame): boolean {
	if (typeof snapshot !== 'object' || snapshot === null) return false;
	const candidate = snapshot as Partial<FoldSnapshot>;
	if (
		candidate.version !== FOLD_SNAPSHOT_VERSION ||
		candidate.quantumM !== frame.quantumM ||
		candidate.seed !== frame.seed ||
		!Array.isArray(candidate.ids) ||
		!candidate.ids.every((id) => typeof id === 'string') ||
		!candidate.land ||
		!candidate.water
	)
		return false;
	const land = decodePaths(candidate.land);
	const water = decodePaths(candidate.water);
	if (!land || !water) return false;
	cache.seed(candidate.ids, frame, { land, water });
	return true;
}
