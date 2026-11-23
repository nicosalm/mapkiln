// Area paint layers (relief, cover): each op paints a class over an area or clears it, with
// overwrite semantics, so areas of different classes never overlap. Their edges get the same
// natural roughening as coasts, then are cut to the land.
import type { ClassId } from '@map/packs';
import type { Bounds, Ring } from '@map/scene';
import { hashString } from '@map/shared';
import {
	ClipType,
	FillRule,
	getBoundsPaths,
	intersect,
	type Paths64,
	type Rect64,
} from 'clipper2-ts';
import { PrefixFold } from './fold';
import { ringToPath, type WorldFrame } from './geometry';
import { naturalOutline, OutlineCache, type OutlineOptions } from './outline';
import { apply, sourceOf } from './surface';

export type AreaLayerId = 'relief' | 'cover';

/** A paint stroke on an area layer (DATA_MODEL §4.2), in world meters. */
export interface AreaOp {
	id: string;
	/** The class painted, or null to clear the area. */
	value: ClassId | null;
	shape: Ring[];
	corridorM: number;
	roughness: number;
}

/** Painted area per class, in world units, with each vertex's source op in Z. */
export type AreaFold = ReadonlyMap<ClassId, Paths64>;

function overlaps(a: Rect64, b: Rect64): boolean {
	return a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
}

function applyAreaOp(state: AreaFold, op: AreaOp, index: number, frame: WorldFrame): AreaFold {
	const paths = op.shape.map((ring) => ringToPath(ring, frame.quantumM, sourceOf(index)));
	const bounds = getBoundsPaths(paths);
	const next = new Map<ClassId, Paths64>();
	for (const [classId, region] of state) {
		if (classId === op.value) continue;
		const remaining = overlaps(getBoundsPaths(region), bounds)
			? apply(ClipType.Difference, region, paths)
			: region;
		if (remaining.length > 0) next.set(classId, remaining);
	}
	if (op.value !== null)
		next.set(op.value, apply(ClipType.Union, state.get(op.value) ?? [], paths));
	return next;
}

const EMPTY_AREAS: AreaFold = new Map();

export class AreaFoldCache extends PrefixFold<AreaOp, AreaFold> {
	constructor() {
		super(EMPTY_AREAS, applyAreaOp);
	}
}

/** Results reused between derives, per area layer. */
export class AreaCaches {
	readonly fold = new AreaFoldCache();
	readonly outlines = new Map<ClassId, OutlineCache>();
	/** The outlines as last derived; previews compare against them. */
	drawn: ReadonlyMap<ClassId, Paths64> = new Map();

	outlineCache(classId: ClassId): OutlineCache {
		let cache = this.outlines.get(classId);
		if (!cache) {
			cache = new OutlineCache();
			this.outlines.set(classId, cache);
		}
		return cache;
	}
}

export interface AreaOutlineOptions extends Omit<OutlineOptions, 'frame'> {
	frame: WorldFrame;
	layer: AreaLayerId;
	extent: Bounds;
}

/** Each class's edge noise has its own seed, so forest edges never echo the coast. */
function classFrame(frame: WorldFrame, layer: AreaLayerId, classId: ClassId): WorldFrame {
	return { ...frame, seed: hashString(`${layer}/${classId}`, frame.seed) };
}

/**
 * Natural outlines of every painted class, cut to the land. `land` is the derived coastline
 * in world units. Caches are reused tile by tile; classes no longer painted are forgotten.
 */
export function areaOutlines(
	ops: readonly AreaOp[],
	land: Paths64,
	options: AreaOutlineOptions,
	caches: AreaCaches,
): Map<ClassId, Paths64> {
	const fold = caches.fold.fold(ops, options.frame);
	const result = new Map<ClassId, Paths64>();
	for (const classId of caches.outlines.keys()) {
		if (!fold.has(classId)) caches.outlines.delete(classId);
	}
	for (const [classId, painted] of fold) {
		const outline = naturalOutline(
			painted,
			ops,
			{ ...options, frame: classFrame(options.frame, options.layer, classId) },
			caches.outlineCache(classId),
		);
		// Inward-only roughening keeps the edge inside the stroke; cutting to the painted area
		// as well makes that exact, so marks never appear where nothing was painted.
		const within = intersect(outline, painted, FillRule.NonZero);
		const onLand = land.length > 0 ? intersect(within, land, FillRule.NonZero) : [];
		if (onLand.length > 0) result.set(classId, onLand);
	}
	return result;
}

/** The ids of the ops that painted a class, for provenance. */
export function opsOfClass(ops: readonly AreaOp[], classId: ClassId): string[] {
	return ops.filter((op) => op.value === classId).map((op) => op.id);
}
