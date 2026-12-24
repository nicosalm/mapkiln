// Area paint layers (relief, cover): each op paints a class over an area or clears it, with
// overwrite semantics, so areas of different classes never overlap. Their edges are roughened
// (`natural-edge.ts`), and they are then cut to the land.
import type { ClassId } from '@map/packs';
import type { Ring } from '@map/scene';
import {
	ClipType,
	FillRule,
	getBounds,
	getBoundsPaths,
	intersect,
	type Path64,
	type Paths64,
	type Rect64,
} from 'clipper2-ts';
import { PrefixFold } from './fold';
import { ringToPath, sameRings, type WorldFrame } from './geometry';
import { EdgeCache, type NaturalEdges, naturalAreas } from './natural-edge';
import { apply, sourceOf } from './surface';
import type { EdgeCarry, WorldEdge } from './world-edge';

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

export function overlaps(a: Rect64, b: Rect64): boolean {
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

/**
 * The strokes that decide where plateaus stand. Any other relief painted over a plateau lies on
 * it, so those strokes are left out, and only erasing takes a plateau away. The result is empty
 * when nothing else was painted after a plateau, because the painted areas already show the
 * whole plateau.
 */
export function standingOps(
	ops: readonly AreaOp[],
	tables: ReadonlySet<ClassId>,
): readonly AreaOp[] {
	const isTable = ({ value }: AreaOp) => value !== null && tables.has(value);
	const first = ops.findIndex(isTable);
	const since = first < 0 ? [] : ops.slice(first);
	const standing = since.filter((op) => op.value === null || isTable(op));
	return standing.length < since.length ? standing : [];
}

/** One class's area on land as last cut, with what it was cut from. */
interface CutArea {
	/** What was painted with the class. */
	painted: Paths64;
	/** The rings of the coast near enough to cut it. */
	coast: Path64[];
	area: Paths64;
}

/** Results reused between derives, per area layer. */
export class AreaCaches {
	readonly fold = new AreaFoldCache();
	readonly edges = new EdgeCache();
	/** The areas on land as last cut, kept while what was painted and the coast both stand. */
	onLand?: { painted: AreaFold; land: Paths64; areas: Map<ClassId, Paths64> };
	/**
	 * Each class's area as last cut. A stroke of another class, or a change to the coast far
	 * from what a class covers, leaves that class's area the very object it was.
	 */
	cut = new Map<ClassId, CutArea>();
	/** How many classes were cut to the land: the rest were kept. */
	cuts = 0;
}

/**
 * Every painted class, cut to the land. What was painted bounds an area: given `edges`, its
 * edge is roughened inward from there, and without them it keeps exactly the shape it was
 * painted with. `land` is the derived coastline in world units.
 *
 * A class is cut by the rings of the coast whose bounds meet its own: no other can touch it.
 * While those rings and what was painted with the class stand, so does its area, whatever
 * else on the map has changed.
 */
export function areasOnLand(
	ops: readonly AreaOp[],
	land: Paths64,
	frame: WorldFrame,
	caches: AreaCaches,
	edges?: Omit<NaturalEdges, 'quantumM'>,
	pastEdge?: { edge: WorldEdge; carry: EdgeCarry },
): Map<ClassId, Paths64> {
	const own = caches.fold.fold(ops, frame);
	const folded = pastEdge ? pastEdge.carry.regions(own, pastEdge.edge) : own;
	const painted = edges
		? naturalAreas(folded, ops, { ...edges, quantumM: frame.quantumM }, caches.edges)
		: folded;
	// The fold and the coast are the very same objects while nothing changed them.
	if (caches.onLand?.painted === painted && caches.onLand.land === land) return caches.onLand.areas;
	const areas = new Map<ClassId, Paths64>();
	const cut = new Map<ClassId, CutArea>();
	if (land.length > 0 && painted.size > 0) {
		const ringBounds = land.map((ring) => getBounds(ring));
		for (const [classId, region] of painted) {
			const bounds = getBoundsPaths(region);
			const coast = land.filter((_, index) => {
				const ring = ringBounds[index];
				return ring !== undefined && overlaps(ring, bounds);
			});
			const held = caches.cut.get(classId);
			let area = held?.area;
			if (!held || held.painted !== region || !sameRings(held.coast, coast)) {
				const onLand = intersect(region, coast, FillRule.NonZero);
				caches.cuts += 1;
				// Cut to where it was, it is the area it was: nothing that reads it works again.
				area = held && sameRings(held.area, onLand) ? held.area : onLand;
			}
			if (!area) continue;
			cut.set(classId, { painted: region, coast, area });
			if (area.length > 0) areas.set(classId, area);
		}
	}
	caches.cut = cut;
	caches.onLand = { painted, land, areas };
	return areas;
}
