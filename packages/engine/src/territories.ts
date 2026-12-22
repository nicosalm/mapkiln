// Territories (DATA_MODEL §4.2, §6 step 6): the land polities hold. The political layer is
// painted like any area layer, each stroke giving ground to one polity or clearing it, so no
// two hold the same ground. What was painted for each polity is carried onto the watercourses
// it was painted near (see `snap.ts`), then cut to the land. A river the land moves takes the
// border with it, and no sliver is left between them. A territory is carried again only when
// the water its own outline reads has changed.
import type { ClassId } from '@map/packs';
import {
	FillRule,
	getBounds,
	getBoundsPaths,
	intersect,
	type Path64,
	type Paths64,
} from 'clipper2-ts';
import { AreaCaches, type AreaOp, overlaps } from './areas';
import { sameRings, type WorldFrame } from './geometry';
import {
	type Ground,
	type GroundPoint,
	groundOf,
	middleOfStrokes,
	type NamedArea,
	namedArea,
} from './named-area';
import { SegmentIndex } from './segments';
import { type CourseIndex, courseIndex, snapOutline, snapReads } from './snap';
import type { Watercourse } from './terrain/watercourses';
import type { EdgeCarry, WorldEdge } from './world-edge';

/** A polity as named: the entity its territory is painted for. */
export interface Polity {
	id: string;
	classId: ClassId;
	/** The color its land is shown in: its number among the style's realm colors, from 1. */
	color: number;
	/** Where its name was put by hand, if it was. */
	stand?: GroundPoint;
}

/** The land polities hold, as derived. */
export interface Territories {
	/**
	 * Each polity's land in world units, by its entity's id; none for one that holds no land.
	 * What was painted for a polity that is no longer there is held by no one.
	 */
	outlines: ReadonlyMap<string, Paths64>;
	/** Every edge of every territory: ax, ay, bx, by in meters, territory after territory. */
	edges: Float64Array;
	/**
	 * For each edge, whether it runs overland: not along a shore, and not along a watercourse,
	 * which are borders drawn already.
	 */
	overland: Uint8Array;
	/** For each edge, which territory's it is: its place among `outlines`. */
	holder: Uint16Array;
}

export interface TerritoryView {
	frame: WorldFrame;
	metersPerMm: number;
	/** A territory's edge painted within this far of a watercourse runs along it. */
	snapM: number;
	/** One painted within this much farther is drawn toward it, the less the farther it lies. */
	easeM: number;
}

export const TERRITORIES = {
	/** An edge within this many coordinate units of a shore or a watercourse runs along it. */
	alongUnits: 2,
	/** The shore's edges are looked up in buckets this many snap distances wide. */
	shoreBucketOfSnap: 1,
} as const;

const NO_TERRITORIES: Territories = {
	outlines: new Map(),
	edges: new Float64Array(0),
	overland: new Uint8Array(0),
	holder: new Uint16Array(0),
};
const EDGE_VALUES = 4;
const HALF = 0.5;

/** Every edge of every territory, with whether it runs overland. */
function edgesOf(
	outlines: ReadonlyMap<string, Paths64>,
	shore: SegmentIndex,
	water: CourseIndex,
	{ frame }: TerritoryView,
): Pick<Territories, 'edges' | 'overland' | 'holder'> {
	const { quantumM } = frame;
	const alongM = TERRITORIES.alongUnits * quantumM;
	let count = 0;
	for (const outline of outlines.values()) for (const ring of outline) count += ring.length;
	const edges = new Float64Array(count * EDGE_VALUES);
	const overland = new Uint8Array(count);
	const holder = new Uint16Array(count);
	let at = 0;
	let index = 0;
	for (const outline of outlines.values()) {
		for (const ring of outline) {
			let a = ring[ring.length - 1];
			for (const b of ring) {
				if (a) {
					const ax = a.x * quantumM;
					const ay = a.y * quantumM;
					const bx = b.x * quantumM;
					const by = b.y * quantumM;
					const first = at * EDGE_VALUES;
					edges[first] = ax;
					edges[first + 1] = ay;
					edges[first + 2] = bx;
					edges[first + 3] = by;
					const midX = (ax + bx) * HALF;
					const midY = (ay + by) * HALF;
					const along =
						shore.distance(midX, midY, alongM) < alongM ||
						water.distance(midX, midY, alongM) < alongM;
					overland[at] = along ? 0 : 1;
					holder[at] = index;
					at += 1;
				}
				a = b;
			}
		}
		index += 1;
	}
	return { edges, overland, holder };
}

/** One polity's territory as last worked out, with what each step of it was worked out from. */
interface Held {
	/** What was painted for it, and that carried onto the watercourses. */
	painted: Paths64;
	water: CourseIndex;
	/** What carrying it read of the two (`SnapReads.digest`): while that stands, so does `snapped`. */
	reads: string;
	snapped: Paths64;
	/** The rings of the coast near enough to cut it, and what they leave of it. */
	coast: Path64[];
	outline: Paths64;
}

/** Results reused between derives. */
export class TerritoryCache {
	readonly areas = new AreaCaches();
	/** The shore's edges, for telling which of a territory's run along it: kept while the coast stands. */
	shore?: { land: Paths64; snapM: number; index: SegmentIndex };
	/** The watercourses' water by place, kept while the courses stand. */
	water?: { courses: readonly Watercourse[]; view: string; index: CourseIndex };
	/** Each polity's territory as last worked out, by its id. */
	held = new Map<string, Held>();
	/** The territories as last worked out, with what they were worked out from. */
	last?: {
		painted: ReadonlyMap<string, Paths64>;
		/** The polities there were, by id. */
		holders: readonly string[];
		land: Paths64;
		courses: readonly Watercourse[];
		view: string;
		territories: Territories;
	};
	/**
	 * Where a name left to itself stands on each territory, by its outline, with the scale it
	 * was found at: how near the roomiest point it stands is counted on paper.
	 */
	grounds = new WeakMap<Paths64, { scale: string; ground: Ground }>();
	/** How many times the territories were worked out: otherwise they were kept. */
	worked = 0;
	/** How many territories were carried onto the watercourses, and how many cut to the land: the rest were kept. */
	snapped = 0;
	cut = 0;
}

function sameCourses(a: readonly Watercourse[], b: readonly Watercourse[]): boolean {
	return a.length === b.length && a.every((course, index) => course === b[index]);
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((id, index) => id === b[index]);
}

/**
 * The land polities hold: what was painted for each of `holders` (the ids of the polities there
 * are), with its edges on the watercourses they were painted near, cut to the land. A stroke
 * painted for anyone else gives its ground to no one: so does every stroke of a polity that
 * was removed. While what was painted, the polities, the coast and the watercourses stand, so
 * do the territories; and a territory that comes out the same after a change elsewhere is the
 * very outline it was, so nothing that reads it works again.
 */
export function territories(
	ops: readonly AreaOp[],
	holders: readonly string[],
	land: Paths64,
	courses: readonly Watercourse[],
	view: TerritoryView,
	cache: TerritoryCache,
	pastEdge?: { edge: WorldEdge; carry: EdgeCarry },
): Territories {
	const own = cache.areas.fold.fold(ops, view.frame);
	const painted = pastEdge ? pastEdge.carry.regions(own, pastEdge.edge) : own;
	const { last } = cache;
	const viewReads = JSON.stringify(view);
	if (
		last &&
		last.painted === painted &&
		last.land === land &&
		last.view === viewReads &&
		sameIds(last.holders, holders) &&
		sameCourses(last.courses, courses)
	) {
		return last.territories;
	}
	const snap = { quantumM: view.frame.quantumM, snapM: view.snapM, easeM: view.easeM };
	if (
		!cache.water ||
		cache.water.view !== viewReads ||
		!sameCourses(cache.water.courses, courses)
	) {
		cache.water = { courses, view: viewReads, index: courseIndex(courses, snap) };
	}
	const water = cache.water.index;
	const known = new Set(holders);
	const coastBounds = land.map((ring) => getBounds(ring));
	const outlines = new Map<string, Paths64>();
	const held = new Map<string, Held>();
	for (const [id, region] of painted) {
		if (!known.has(id)) continue;
		const before = cache.held.get(id);
		let snapped = before?.snapped;
		let reads = before?.reads;
		if (!before || before.painted !== region || before.water !== water) {
			// Other water, or other paint, may be the same where this outline reads it: a river far
			// from it has moved, or one beside it runs wider.
			const read = snapReads(region, water, snap);
			reads = read.digest;
			if (!before || before.reads !== reads) {
				const carried = snapOutline(region, water, snap, read);
				cache.snapped += 1;
				// Carried to where it was, it is the outline it was: nothing that reads it works again.
				snapped = before && sameRings(before.snapped, carried) ? before.snapped : carried;
			}
		}
		if (!snapped || reads === undefined) continue;
		const bounds = getBoundsPaths(snapped);
		const coast = land.filter((_, index) => {
			const ring = coastBounds[index];
			return ring !== undefined && overlaps(ring, bounds);
		});
		let outline = before?.outline;
		if (!before || before.snapped !== snapped || !sameRings(before.coast, coast)) {
			const cut = intersect(snapped, coast, FillRule.NonZero);
			cache.cut += 1;
			outline = before && sameRings(before.outline, cut) ? before.outline : cut;
		}
		if (!outline) continue;
		held.set(id, { painted: region, water, reads, snapped, coast, outline });
		if (outline.length > 0) outlines.set(id, outline);
	}
	cache.held = held;
	let made = NO_TERRITORIES;
	if (outlines.size > 0) {
		cache.worked += 1;
		const before = last?.territories.outlines;
		// The same territories in the same order are the same edges: what was made of them stands.
		const order = before ? [...before.keys()] : [];
		const same =
			before !== undefined &&
			before.size === outlines.size &&
			[...outlines].every(
				([id, outline], index) => id === order[index] && before.get(id) === outline,
			);
		if (same && last) {
			made = last.territories;
		} else {
			if (cache.shore?.land !== land || cache.shore.snapM !== view.snapM) {
				const bucketM = Math.max(view.snapM * TERRITORIES.shoreBucketOfSnap, view.frame.quantumM);
				cache.shore = {
					land,
					snapM: view.snapM,
					index: new SegmentIndex(land, view.frame.quantumM, bucketM),
				};
			}
			made = { outlines, ...edgesOf(outlines, cache.shore.index, water, view) };
		}
	}
	cache.last = { painted, holders, land, courses, view: viewReads, territories: made };
	return made;
}

/**
 * Each polity's territory as a name stands on it, in the order the polities were given. One
 * that holds no land stands where it was put, or else in the middle of what was painted for it.
 */
export function territoryAreas(
	polities: readonly Polity[],
	{ outlines }: Territories,
	ops: readonly AreaOp[],
	view: { frame: WorldFrame; metersPerMm: number },
	cache: TerritoryCache,
): NamedArea[] {
	const scale = JSON.stringify([view.frame.quantumM, view.metersPerMm]);
	return polities.map((polity) => {
		const outline = outlines.get(polity.id);
		const kept = outline && cache.grounds.get(outline);
		let ground = kept?.scale === scale ? kept.ground : undefined;
		if (!ground) {
			const painted = ops.filter(({ value }) => value === polity.id);
			ground = groundOf(outline ?? [], polity.stand ?? middleOfStrokes(painted), view);
			// Land too thin to stand on stands its name where the strokes say, which is not the
			// outline's to keep: only ground that was found is.
			if (outline && ground.outline.length > 0) cache.grounds.set(outline, { scale, ground });
		}
		return namedArea(polity, ground, view.frame.quantumM);
	});
}
