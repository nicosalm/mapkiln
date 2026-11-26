// Zones (DATA_MODEL §4.3): areas people paint over the map. A zone may lie over anything,
// another zone included, and changes nothing under it: it is exactly the ground its strokes
// took in, less what later strokes let go, inside the world. Each zone is folded on its own,
// and its ground is kept while its strokes stand.
import type { ClassId } from '@map/packs';
import type { Bounds, Ring } from '@map/scene';
import { ClipType, FillRule, intersect, type Paths64 } from 'clipper2-ts';
import { PrefixFold } from './fold';
import { ringToPath, type WorldFrame } from './geometry';
import {
	type Ground,
	type GroundPoint,
	groundOf,
	middleOfStrokes,
	type NamedArea,
	namedArea,
	samePoint,
} from './named-area';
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
}

const NO_GROUND: Paths64 = [];

function applyZoneOp(state: Paths64, op: ZoneOp, _index: number, frame: WorldFrame): Paths64 {
	const paths = op.shape.map((ring) => ringToPath(ring, frame.quantumM, NO_SOURCE));
	return apply(op.adds ? ClipType.Union : ClipType.Difference, state, paths);
}

function boundsRing({ minX, minY, maxX, maxY }: Bounds): Float64Array {
	return Float64Array.from([minX, minY, maxX, minY, maxX, maxY, minX, maxY]);
}

/** What a zone's strokes come to inside the world, and where a name left to itself stands on it. */
function zoneGround(ops: readonly ZoneOp[], painted: Paths64, view: ZoneView): Ground {
	const world = [ringToPath(boundsRing(view.extent), view.frame.quantumM, NO_SOURCE)];
	const outline = painted.length > 0 ? intersect(painted, world, FillRule.NonZero) : NO_GROUND;
	return groundOf(outline, middleOfStrokes(ops), view);
}

interface KeptZone {
	fold: PrefixFold<ZoneOp, Paths64>;
	/** The ground, with the fold and the view it was worked out from. */
	painted?: Paths64;
	view?: string;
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
 * was while its strokes, its class, where its name was put and the view stand: whatever else
 * changed costs it nothing, and a name put elsewhere costs no working out of its ground.
 */
export function zoneAreas(zones: readonly Zone[], view: ZoneView, cache: ZoneCache): NamedArea[] {
	const viewReads = JSON.stringify([view.extent, view.metersPerMm]);
	const kept = new Map<string, KeptZone>();
	const areas = zones.map((zone) => {
		const held = cache.kept.get(zone.id) ?? {
			fold: new PrefixFold<ZoneOp, Paths64>(NO_GROUND, applyZoneOp),
		};
		const painted = held.fold.fold(zone.ops, view.frame);
		let { ground, area: made } = held;
		if (!ground || held.painted !== painted || held.view !== viewReads) {
			ground = zoneGround(zone.ops, painted, view);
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
