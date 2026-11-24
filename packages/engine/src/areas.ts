// Area paint layers (relief, cover): each op paints a class over an area or clears it, with
// overwrite semantics, so areas of different classes never overlap. They are then cut to the
// land.
import type { ClassId } from '@map/packs';
import type { Ring } from '@map/scene';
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
	/** The areas on land as last cut, kept while what was painted and the coast both stand. */
	onLand?: { painted: AreaFold; land: Paths64; areas: Map<ClassId, Paths64> };
}

/**
 * Every painted class, cut to the land. An area keeps exactly the shape it was painted with:
 * areas are drawn as relief and soft cover, which fade at their edges on their own, so what
 * is painted is what is covered. `land` is the derived coastline in world units.
 */
export function areasOnLand(
	ops: readonly AreaOp[],
	land: Paths64,
	frame: WorldFrame,
	caches: AreaCaches,
): Map<ClassId, Paths64> {
	const painted = caches.fold.fold(ops, frame);
	// The fold and the coast are the very same objects while nothing changed them.
	if (caches.onLand?.painted === painted && caches.onLand.land === land) return caches.onLand.areas;
	const areas = new Map<ClassId, Paths64>();
	if (land.length > 0) {
		for (const [classId, region] of painted) {
			const onLand = intersect(region, land, FillRule.NonZero);
			if (onLand.length > 0) areas.set(classId, onLand);
		}
	}
	caches.onLand = { painted, land, areas };
	return areas;
}
