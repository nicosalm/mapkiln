// Zones (DATA_MODEL §4.3): areas people paint over the map. A zone may lie over anything,
// another zone included, and changes nothing under it: it is the ground its strokes took in,
// less what later strokes let go, inside the world. Two things keep its edge from looking like
// the brush's. The corners of the straight pieces a stroke's outline is made of are rounded, and
// where the zone was painted a little past a shore, it ends at the shore. Each zone is folded on
// its own, and its ground is kept while its strokes and the coast around it stand.
import type { ClassId } from '@map/packs';
import type { Bounds, Ring } from '@map/scene';
import {
	ClipType,
	difference,
	FillRule,
	intersect,
	type Path64,
	type Paths64,
	type Rect64,
} from 'clipper2-ts';
import { overlaps } from './areas';
import { PrefixFold } from './fold';
import { distance, ringToPath, sameRings, type WorldFrame } from './geometry';
import {
	type Ground,
	type GroundPoint,
	groundOf,
	middleOfStrokes,
	type NamedArea,
	namedArea,
	samePoint,
} from './named-area';
import { landIn } from './near-land';
import { poleOf } from './pole';
import { type IndexedRing, innermost, ringsOf } from './rings';
import { apply, NO_SOURCE } from './surface';

/** A stroke of a zone, in world meters. */
export interface ZoneOp {
	id: string;
	shape: Ring[];
	/** Whether the stroke takes its ground into the zone; otherwise it lets that ground go. */
	adds: boolean;
}

/** A zone as painted: its strokes, in the order they were made. */
export interface Zone {
	/** The entity the zone is named by. */
	id: string;
	classId: ClassId;
	ops: readonly ZoneOp[];
	/** Where its name was put by hand, if it was. */
	stand?: GroundPoint;
}

/** What a zone's area is worked out in. */
export interface ZoneView {
	frame: WorldFrame;
	/** The world's bounds: a zone has no ground beyond them. */
	extent: Bounds;
	metersPerMm: number;
	/** The coast, in world units. Without one, a zone ends at no shore. */
	land?: Paths64;
}

export const ZONES = {
	/** A corner of a zone's edge is rounded from at most this far before it to this far after, on paper. */
	roundMm: 2,
	/** A rounded corner is drawn through this many points between its ends. */
	roundPoints: 3,
	/** A corner that turns by less than this (the sine of the turn) is left as it is. */
	leastTurn: 0.02,
	/**
	 * A zone painted past a shore ends at the shore where what lies past it is a strip along the
	 * zone's edge: no point of the strip is farther than this from its sides, on paper.
	 */
	pastShoreMm: 2.5,
} as const;

const NO_GROUND: Paths64 = [];
const NO_COAST: Paths64 = [];
const HALF = 0.5;

function applyZoneOp(state: Paths64, op: ZoneOp, _index: number, frame: WorldFrame): Paths64 {
	const paths = op.shape.map((ring) => ringToPath(ring, frame.quantumM, NO_SOURCE));
	return apply(op.adds ? ClipType.Union : ClipType.Difference, state, paths);
}

function boundsRing({ minX, minY, maxX, maxY }: Bounds): Float64Array {
	return Float64Array.from([minX, minY, maxX, minY, maxX, maxY, minX, maxY]);
}

/** A ring with its corners rounded, each by a curve that leaves its sides where they were. */
function rounded(ring: Path64, reach: number): Path64 {
	const out: Path64 = [];
	const add = (x: number, y: number) => {
		const point = { x: Math.round(x), y: Math.round(y), z: NO_SOURCE };
		const last = out[out.length - 1];
		if (last?.x !== point.x || last.y !== point.y) out.push(point);
	};
	for (let k = 0; k < ring.length; k++) {
		const before = ring[(k + ring.length - 1) % ring.length];
		const corner = ring[k];
		const after = ring[(k + 1) % ring.length];
		if (!before || !corner || !after) continue;
		const inX = corner.x - before.x;
		const inY = corner.y - before.y;
		const outX = after.x - corner.x;
		const outY = after.y - corner.y;
		const inLength = distance(inX, inY);
		const outLength = distance(outX, outY);
		const turn = Math.abs(inX * outY - inY * outX) / (inLength * outLength);
		const goesOn = inX * outX + inY * outY > 0;
		if (goesOn && turn < ZONES.leastTurn) {
			add(corner.x, corner.y);
			continue;
		}
		// Two corners share the side between them, half each.
		const back = Math.min(reach, inLength * HALF) / inLength;
		const on = Math.min(reach, outLength * HALF) / outLength;
		const steps = ZONES.roundPoints + 1;
		for (let step = 0; step <= steps; step++) {
			const t = step / steps;
			const from = (1 - t) * (1 - t) * back;
			const to = t * t * on;
			add(corner.x - inX * from + outX * to, corner.y - inY * from + outY * to);
		}
	}
	return out;
}

function joined(a: Rect64, b: Rect64): Rect64 {
	return {
		left: Math.min(a.left, b.left),
		top: Math.min(a.top, b.top),
		right: Math.max(a.right, b.right),
		bottom: Math.max(a.bottom, b.bottom),
	};
}

/**
 * The bounds of each separate part of an outline. Bounds that overlap are joined into one box, so
 * no two boxes overlap and nothing is looked up twice.
 */
function boxesRound(outline: Paths64): Rect64[] {
	const boxes: Rect64[] = [];
	for (const { bounds, hole } of ringsOf(outline)) {
		if (hole) continue;
		let box = bounds;
		const meets = (other: Rect64) => overlaps(other, box);
		// A box that has grown may overlap one that it did not before.
		for (let met = boxes.findIndex(meets); met >= 0; met = boxes.findIndex(meets)) {
			box = joined(box, boxes[met] ?? box);
			boxes.splice(met, 1);
		}
		boxes.push(box);
	}
	return boxes;
}

/** The land near each part of a zone. What lies between the parts is left out, however much it is. */
export function coastRound(painted: Paths64, land: Paths64): Paths64 {
	return boxesRound(painted).flatMap((box) => landIn(land, box));
}

const sizeOf = (outline: Paths64) =>
	ringsOf(outline).reduce((sum, { size, hole }) => sum + (hole ? -size : size), 0);

/** Tells one ring from another by its size and place. */
const ringKey = ({ size, bounds }: IndexedRing) =>
	`${size}/${bounds.left},${bounds.top},${bounds.right},${bounds.bottom}`;

/**
 * A zone's ground, ended at the shore where it was painted a little past one. Of the land and
 * the water it covers, it is the lesser that was painted by the way: each strip of that along
 * the zone's edge is let go. An island or a lake that lies in the zone whole stays part of it,
 * and so does all that is wider than a strip: a zone may well lie over land and sea alike.
 */
export function endedAtShores(ground: Paths64, coast: Paths64, past: number): Paths64 {
	if (ground.length === 0 || coast.length === 0) return ground;
	// Most areas are painted on land. Their water is the lesser, and their land is never cut out.
	const water = difference(ground, coast, FillRule.NonZero);
	const mostlyWater = sizeOf(water) > sizeOf(ground) * HALF;
	const lesser = mostlyWater ? intersect(ground, coast, FillRule.NonZero) : water;
	const rings = ringsOf(lesser);
	if (rings.length === 0) return ground;
	const whole = new Set(ringsOf(coast).map(ringKey));
	const strips = rings.filter((ring) => {
		if (ring.hole || whole.has(ringKey(ring))) return false;
		return (poleOf([ring.path], past * HALF)?.room ?? 0) <= past;
	});
	if (strips.length === 0) return ground;
	// What lies in a strip and is none of it, an islet or a pool, stays the zone's.
	const gone = new Set(strips);
	const held = rings.filter((ring) => {
		const [corner] = ring.path;
		return ring.hole && corner && gone.has(innermost(rings, corner.x, corner.y, ring) ?? ring);
	});
	return difference(
		ground,
		[...strips, ...held].map(({ path }) => path),
		FillRule.NonZero,
	);
}

/** What a zone's strokes come to inside the world, and where a name left to itself stands on it. */
function zoneGround(
	ops: readonly ZoneOp[],
	painted: Paths64,
	coast: Paths64,
	view: ZoneView,
): Ground {
	const { quantumM } = view.frame;
	const unitsPerMm = view.metersPerMm / quantumM;
	const smooth = painted.map((ring) => rounded(ring, ZONES.roundMm * unitsPerMm));
	const world = [ringToPath(boundsRing(view.extent), quantumM, NO_SOURCE)];
	const inside = painted.length > 0 ? intersect(smooth, world, FillRule.NonZero) : NO_GROUND;
	const outline = endedAtShores(inside, coast, ZONES.pastShoreMm * unitsPerMm);
	return groundOf(outline, middleOfStrokes(ops), view);
}

interface KeptZone {
	fold: PrefixFold<ZoneOp, Paths64>;
	/** The ground, with the fold, the view and the coast round it that it was worked out from. */
	painted?: Paths64;
	view?: string;
	land?: Paths64;
	coast?: Paths64;
	ground?: Ground;
	/** The area, with what besides the ground it was made from. */
	area?: NamedArea;
	classId?: ClassId;
	stand?: GroundPoint;
}

/** Results reused between derives. */
export class ZoneCache {
	kept = new Map<string, KeptZone>();
	/** How many zones' ground was worked out: the rest was kept. */
	worked = 0;
}

/**
 * Every zone's ground, in the order the zones were given. A zone's area is the very object it
 * was while its strokes, its class, where its name was put, the coast round it and the view
 * stand: whatever else changed costs it nothing, and a name put elsewhere costs no working out
 * of its ground.
 */
export function zoneAreas(zones: readonly Zone[], view: ZoneView, cache: ZoneCache): NamedArea[] {
	const viewReads = JSON.stringify([view.extent, view.metersPerMm]);
	const land = view.land ?? NO_COAST;
	const kept = new Map<string, KeptZone>();
	const areas = zones.map((zone) => {
		const held = cache.kept.get(zone.id) ?? {
			fold: new PrefixFold<ZoneOp, Paths64>(NO_GROUND, applyZoneOp),
		};
		const painted = held.fold.fold(zone.ops, view.frame);
		let { ground, area: made } = held;
		const repainted = held.painted !== painted;
		if (!held.coast || repainted || held.land !== land) {
			const coast = coastRound(painted, land);
			// Another coast that is the same round the zone leaves its ground as it was.
			if (!held.coast || repainted || !sameRings(held.coast, coast)) {
				held.coast = coast;
				ground = undefined;
			}
			held.land = land;
		}
		if (!ground || held.view !== viewReads) {
			ground = zoneGround(zone.ops, painted, held.coast, view);
			made = undefined;
			held.ground = ground;
			held.painted = painted;
			held.view = viewReads;
			cache.worked += 1;
		}
		if (!made || held.classId !== zone.classId || !samePoint(held.stand, zone.stand)) {
			made = namedArea(zone, ground, view.frame.quantumM);
			held.area = made;
			held.classId = zone.classId;
			held.stand = zone.stand;
		}
		kept.set(zone.id, held);
		return made;
	});
	cache.kept = kept;
	return areas;
}

/**
 * Where a name would stand on ground painted with these strokes: what a derive says of a zone
 * made of them. Nothing where they take in no ground.
 */
export function zoneStanding(ops: readonly ZoneOp[], view: ZoneView): GroundPoint | undefined {
	const [standing] = zoneAreas([{ id: '', classId: '', ops }], view, new ZoneCache());
	return standing && standing.outline.length > 0 ? { x: standing.x, y: standing.y } : undefined;
}
