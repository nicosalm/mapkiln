// Naming is pointing (DATA_MODEL §4.4). A name holds on to the map by a seed: it belongs to
// whatever of its kind stands where the seed lies, so merging, splitting and erasing never
// break it. None of that is stored. On every derive each seed is looked up again in what the
// derive made: the land, the painted areas cut to it, and the watercourses. A seed whose
// thing is gone holds on to the nearest of its kind, if one is near, and is otherwise
// unplaced. A zone and a polity need no seed: each was painted for its name, which stands
// where its ground is roomiest or where it was put by hand. The same lookups say what a
// pointer is over.

import type { ClassId } from '@map/packs';
import type { Bounds, Ring } from '@map/scene';
import { cosSin, Fingerprint } from '@map/shared';
import { ClipType, FillRule, intersect, type Path64, type Paths64, type Rect64 } from 'clipper2-ts';
import type { AreaShape } from './area-room';
import { type AreaFold, overlaps } from './areas';
import { nearestCourse, wetOf } from './course-water';
import { distance, pathToRing, type WorldFrame } from './geometry';
import type { NamedArea } from './named-area';
import { landFills, landIn } from './near-land';
import { PIECE } from './pieces';
import { POINT_KINDS, type PointAnchor, type PointKind, type PointStanding } from './points';
import { poleOf } from './pole';
import {
	edgesOf,
	type IndexedRing,
	inBounds,
	innermost,
	type Nearest,
	nearestEdge,
	regionAt,
	ringsOf,
} from './rings';
import { sameItems } from './same-items';
import { apply } from './surface';
import type { Watercourse } from './terrain/watercourses';

/** The kinds of thing a seed can name: what the land and the weather make of what is painted. */
export const SEEDED_TYPES = [
	'landmass',
	'water-body',
	'watercourse',
	'relief',
	'cover-area',
] as const;
export type SeededType = (typeof SEEDED_TYPES)[number];

/** The kinds of thing painted for their names: a zone's ground, a polity's territory. */
export const PAINTED_TYPES = ['zone', 'polity'] as const;
export type PaintedType = (typeof PAINTED_TYPES)[number];

/** The kinds of line drawn on the map that may be named: a route, by an entity of its own. */
export const LINE_KINDS = ['route'] as const;
export type LineKind = (typeof LINE_KINDS)[number];

/**
 * Every kind of thing that has a name: those a seed names, those painted for theirs, those
 * put on the map at a point for theirs, lines drawn on it, and pieces that stand on it.
 */
export const NAMED_TYPES = [
	...SEEDED_TYPES,
	...PAINTED_TYPES,
	...POINT_KINDS,
	...LINE_KINDS,
	PIECE,
] as const;
export type NamedType = (typeof NAMED_TYPES)[number];

/** A name's hold on the map: the kind of thing it names, and the point that says which. */
export interface EntitySeed {
	/** The entity's id. */
	id: string;
	type: SeededType;
	/** In world meters. */
	x: number;
	y: number;
	/** For a name on open water, how far it was set to reach, in world meters. */
	reachM?: number;
}

/** What stands at a point. */
export type Thing =
	| { type: 'landmass' }
	| { type: 'water-body'; body: 'lake' | 'sea' }
	| { type: 'watercourse' }
	| { type: 'relief' | 'cover-area' | PaintedType | PointKind; classId: ClassId };

/** Where a name stands, as derived. */
export interface Placement {
	/** The entity's id: what this was derived from. */
	id: string;
	/**
	 * Where the name holds on, in world meters: its seed, or a point of the thing found near
	 * it; for a zone or a polity, where its ground is roomiest or where its name was put by
	 * hand; for a point feature, where it stands.
	 */
	x: number;
	y: number;
	/**
	 * What it names; absent when its thing is gone and none of its kind is near, when every
	 * part of its zone was let go, or when its polity holds no land.
	 */
	thing?: Thing;
	/** What a point feature stands on now, where it holds on to anything. */
	on?: PointAnchor;
	/**
	 * The box round all the ground, or the water, that its thing covers, in world meters. On open
	 * water, the box round the water its name reaches over. A point feature has none.
	 */
	covers?: Bounds;
	/** How much ground or water an area holds, in square meters. Open water has no shore to end at, and so no size. */
	areaM2?: number;
	/** How long a watercourse's water runs, in meters. */
	lengthM?: number;
	/** Whether it is the largest land, lake or polity, or the longest watercourse, of all there are, named or not. Left out for the only one. */
	largest?: true;
}

/** Something a pointer is over. */
export interface Found {
	thing: Thing;
	/** Where a name given here would hold on: the point itself, or the nearest of a watercourse. */
	x: number;
	y: number;
	/**
	 * The name it already has: of several, the one whose seed lies nearest. A zone and a polity
	 * always have their own.
	 */
	entityId?: string;
	/** Its outline in world meters: closed rings, and for a watercourse its course. */
	rings: Ring[];
	lines: Ring[];
	/** On open water, the round its name reaches over: about its seed where it has a name. */
	reach?: { x: number; y: number; radiusM: number };
}

/** One class of an area layer, with the ground painted as it, cut to the land, in world units. */
export interface PaintedClass {
	classId: ClassId;
	outline: Paths64;
}

/** What a derive made that names hold on to. */
export interface Nameable {
	/** The coastline, in world units. */
	land: Paths64;
	relief: readonly PaintedClass[];
	cover: readonly PaintedClass[];
	courses: readonly Watercourse[];
	/** Every zone, with or without ground left. */
	zones: readonly NamedArea[];
	/** Every polity, with or without land: no two hold the same ground. */
	polities: readonly NamedArea[];
	/** Every point feature, where it stands. */
	points: readonly PointStanding[];
	frame: WorldFrame;
	metersPerMm: number;
}

/** How a pointer picks. */
export interface Pointing {
	/** How far from a watercourse's water a point still counts as on it. */
	reachM: number;
	/** Outlines come back with their points about this far apart. */
	stepM: number;
	/** Look for this kind of thing alone. */
	only?: NamedType;
}

export const PLACES = {
	/** A seed whose thing is gone holds on to the nearest of its kind within this far on paper. */
	nearMm: 4,
	/**
	 * A name on open water covers the water within this many times its seed's distance from the
	 * shore: a bay to its shores, a sea to about its width...
	 */
	seaReachOfShore: 1.5,
	/** ...and never less, nor more, than this on paper. */
	seaReachLeastMm: 6,
	seaReachMostMm: 60,
	/** A reach set by hand may be as much as this on paper: an ocean's name across a wide map. */
	seaReachHeldMostMm: 160,
	/** The round that bounds a sea's reach is drawn through this many points. */
	seaReachSides: 64,
	/** A point moved onto a thing is set this many coordinate units inside it, clear of its edge. */
	insideUnits: 2,
} as const;

const FULL_TURN = Math.PI * 2;
const MIN_RING_POINTS = 3;

const LANDMASS: Thing = { type: 'landmass' };
const LAKE: Thing = { type: 'water-body', body: 'lake' };
const SEA: Thing = { type: 'water-body', body: 'sea' };
const WATERCOURSE: Thing = { type: 'watercourse' };

/** A point just past an edge, seen from a point: on the other side of that edge. */
function across(edge: Nearest, x: number, y: number): { x: number; y: number } {
	const length = distance(edge.x - x, edge.y - y);
	if (length <= 0) return { x: edge.x, y: edge.y };
	const past = PLACES.insideUnits / length;
	return { x: edge.x + (edge.x - x) * past, y: edge.y + (edge.y - y) * past };
}

/** How a name holds on, with what tells its thing from others of its kind. */
interface Hold {
	thing?: Thing;
	x: number;
	y: number;
	/** The ring a region is told by: a landmass's shore, a lake's, a painted area's edge. */
	ring?: Path64;
	/** The box round that ring, in world meters, and how much it holds, in square meters. */
	ringBox?: Bounds;
	ringM2?: number;
	course?: Watercourse;
	/** On open water: how far the name reaches. */
	reachM?: number;
}

function unplaced({ x, y }: EntitySeed): Hold {
	return { x, y };
}

function boxInMeters({ left, top, right, bottom }: Rect64, quantumM: number): Bounds {
	return {
		minX: left * quantumM,
		minY: top * quantumM,
		maxX: right * quantumM,
		maxY: bottom * quantumM,
	};
}

/** Where a hold's thing lies and how large it is. Nothing for a name that holds on to nothing. */
function extentOf({
	x,
	y,
	ringBox,
	ringM2,
	course,
	reachM,
}: Hold): Pick<Placement, 'covers' | 'areaM2' | 'lengthM'> {
	if (ringBox) return { covers: ringBox, areaM2: ringM2 };
	if (course) return { covers: wetOf(course)?.bounds, lengthM: courseMiddle(course)?.lengthM };
	if (reachM === undefined) return {};
	return { covers: { minX: x - reachM, minY: y - reachM, maxX: x + reachM, maxY: y + reachM } };
}

/** A region's ring as a hold keeps it. What stands inside it, a lake in a land, is not part of it. */
function ringHeld(outline: Paths64, ring: IndexedRing, quantumM: number) {
	const within = ringsWithin(ringsOf(outline), ring).reduce((sum, { size }) => sum + size, 0);
	return {
		ring: ring.path,
		ringBox: boxInMeters(ring.bounds, quantumM),
		ringM2: (ring.size - within) * quantumM * quantumM,
	};
}

function nearUnits({ metersPerMm, frame }: Nameable): number {
	return (PLACES.nearMm * metersPerMm) / frame.quantumM;
}

/** How far a name on open water reaches from a point, by how far the shore lies from it. */
function seaReachM(nameable: Nameable, x: number, y: number): number {
	const { metersPerMm, frame } = nameable;
	const most = PLACES.seaReachMostMm * metersPerMm;
	// A shore farther off than this gives the widest reach there is: no need to find it.
	const farthest = most / PLACES.seaReachOfShore / frame.quantumM;
	const shore = nearestEdge(ringsOf(nameable.land), x, y, farthest);
	if (!shore) return most;
	return Math.min(
		most,
		Math.max(
			PLACES.seaReachLeastMm * metersPerMm,
			PLACES.seaReachOfShore * shore.distance * frame.quantumM,
		),
	);
}

/** The water at a point given in world units, if it is water. */
function waterAt(nameable: Nameable, x: number, y: number): Hold | undefined {
	const { quantumM } = nameable.frame;
	const ring = innermost(ringsOf(nameable.land), x, y);
	const at = { x: x * quantumM, y: y * quantumM };
	if (!ring) return { thing: SEA, ...at, reachM: seaReachM(nameable, x, y) };
	return ring.hole ? { thing: LAKE, ...at, ...ringHeld(nameable.land, ring, quantumM) } : undefined;
}

function landAt(nameable: Nameable, x: number, y: number): Hold | undefined {
	const { quantumM } = nameable.frame;
	const ring = regionAt(nameable.land, x, y);
	return (
		ring && {
			thing: LANDMASS,
			x: x * quantumM,
			y: y * quantumM,
			...ringHeld(nameable.land, ring, quantumM),
		}
	);
}

function areaAt(
	type: 'relief' | 'cover-area',
	classes: readonly PaintedClass[],
	{ frame }: Nameable,
	x: number,
	y: number,
): Hold | undefined {
	for (const { classId, outline } of classes) {
		const ring = regionAt(outline, x, y);
		if (ring) {
			return {
				thing: { type, classId },
				x: x * frame.quantumM,
				y: y * frame.quantumM,
				...ringHeld(outline, ring, frame.quantumM),
			};
		}
	}
	return undefined;
}

function courseAt(nameable: Nameable, x: number, y: number, withinM: number): Hold | undefined {
	const near = nearestCourse(nameable.courses, nameable.frame.quantumM, x, y, withinM);
	return near && { thing: WATERCOURSE, x: near.x, y: near.y, course: near.course };
}

/** A kind of thing a seed can name: how its seed is looked up, and what the lookup reads. */
interface NamedKind {
	/** What stands at a point given in world units, of this kind. */
	at(nameable: Nameable, x: number, y: number): Hold | undefined;
	/** The outlines a seed gone astray is brought back to the nearest edge of. */
	edges(nameable: Nameable): readonly Paths64[];
	/** Everything a lookup reads: a hold is kept while each of these is the very same. */
	reads(nameable: Nameable): readonly unknown[];
}

const paintedReads = (classes: readonly PaintedClass[]) =>
	classes.flatMap(({ classId, outline }) => [classId, outline]);

const REGIONS: Record<Exclude<SeededType, 'watercourse'>, NamedKind> = {
	landmass: {
		at: landAt,
		edges: ({ land }) => [land],
		reads: ({ land }) => [land],
	},
	'water-body': {
		at: waterAt,
		edges: ({ land }) => [land],
		reads: ({ land }) => [land],
	},
	relief: {
		at: (nameable, x, y) => areaAt('relief', nameable.relief, nameable, x, y),
		edges: ({ relief }) => relief.map(({ outline }) => outline),
		reads: ({ relief }) => paintedReads(relief),
	},
	'cover-area': {
		at: (nameable, x, y) => areaAt('cover-area', nameable.cover, nameable, x, y),
		edges: ({ cover }) => cover.map(({ outline }) => outline),
		reads: ({ cover }) => paintedReads(cover),
	},
};

function readsOf(type: SeededType, nameable: Nameable): readonly unknown[] {
	const { frame, metersPerMm } = nameable;
	const own = type === 'watercourse' ? [nameable.courses] : REGIONS[type].reads(nameable);
	return [frame.quantumM, metersPerMm, ...own];
}

/**
 * How far a name on open water reaches when it was set to reach `reachM`: no less than a name
 * left to itself may, and no more than a reach set by hand may, on paper.
 */
export function heldSeaReachM(reachM: number, metersPerMm: number): number {
	const least = PLACES.seaReachLeastMm * metersPerMm;
	const most = PLACES.seaReachHeldMostMm * metersPerMm;
	return Math.min(most, Math.max(least, reachM));
}

/** How a seed holds on: to what stands at it, or to the nearest of its kind within reach. */
function holdOf(seed: EntitySeed, nameable: Nameable): Hold {
	const hold = foundHold(seed, nameable);
	// Open water has no shore of its own to bound it: a name there reaches as far as it was set to.
	const open = hold.thing?.type === 'water-body' && hold.ring === undefined;
	if (!open || seed.reachM === undefined) return hold;
	return { ...hold, reachM: heldSeaReachM(seed.reachM, nameable.metersPerMm) };
}

function foundHold(seed: EntitySeed, nameable: Nameable): Hold {
	if (seed.type === 'watercourse') {
		const withinM = PLACES.nearMm * nameable.metersPerMm;
		return courseAt(nameable, seed.x, seed.y, withinM) ?? unplaced(seed);
	}
	const kind = REGIONS[seed.type];
	const x = seed.x / nameable.frame.quantumM;
	const y = seed.y / nameable.frame.quantumM;
	const here = kind.at(nameable, x, y);
	if (here) return here;
	// Of several outlines, the nearest edge wins; equally near, the first listed.
	let nearest: Nearest | undefined;
	for (const outline of kind.edges(nameable)) {
		nearest =
			nearestEdge(ringsOf(outline), x, y, nearUnits(nameable), nearest?.distance) ?? nearest;
	}
	if (!nearest) return unplaced(seed);
	const onto = across(nearest, x, y);
	return kind.at(nameable, onto.x, onto.y) ?? unplaced(seed);
}

interface Kept {
	seed: EntitySeed;
	reads: readonly unknown[];
	hold: Hold;
}

/** A painted region cut to the land: the pieces the names painted there are set across. */
interface PaintedCut {
	onLand: Paths64;
	/** Each piece's shape, by its ring, once asked for. */
	shapes: WeakMap<Path64, AreaShape>;
}

/** What tells a painted ring's cut, as told for one land and one size of coordinate unit. */
interface PaintedTold {
	land: Paths64;
	quantumM: number;
	key: string;
}

/** Results reused between derives. */
export class PlaceCache {
	/** What the last derive made, for saying what a pointer is over between derives. */
	nameable?: Nameable;
	/** Each name's hold as last found, kept while its seed and everything it reads are the same. */
	held = new Map<string, Kept>();
	/** How many holds were looked up: the rest were kept. */
	looked = 0;
	/**
	 * Each area's shape, by the hold or the painted area it is the ground of, kept for as long
	 * as that is the very same object; nothing where it holds no ground.
	 */
	areaShapes = new WeakMap<object, AreaShape | null>();
	/**
	 * What tells each painted ring of relief and cover cut to the land, by the ring, while the
	 * land is the very same object: a ring is never changed.
	 */
	paintedTold = new WeakMap<Path64, PaintedTold>();
	/** Each painted region cut to the land at the last derive, by what tells it. */
	paintedCuts = new Map<string, PaintedCut>();
}

/** The box round every part of some painted ground, in world meters. */
function boxRound(outline: Paths64, quantumM: number): Bounds {
	const boxes = ringsOf(outline).map(({ bounds }) => bounds);
	return boxInMeters(
		{
			left: Math.min(...boxes.map(({ left }) => left)),
			top: Math.min(...boxes.map(({ top }) => top)),
			right: Math.max(...boxes.map(({ right }) => right)),
			bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
		},
		quantumM,
	);
}

/** Where the name of ground painted for it stands, and what it names, while it has any ground. */
function areaPlace(
	type: PaintedType,
	{ id, classId, outline, size, x, y }: NamedArea,
	quantumM: number,
): Placement {
	if (outline.length === 0) return { id, x, y };
	const areaM2 = size * quantumM * quantumM;
	return { id, x, y, thing: { type, classId }, covers: boxRound(outline, quantumM), areaM2 };
}

/** How much land there is, in square meters: every shore's ground, less the lakes in it. */
export function landAreaM2(land: Paths64, quantumM: number): number {
	const units = ringsOf(land).reduce((sum, { size, hole }) => sum + (hole ? -size : size), 0);
	return units * quantumM * quantumM;
}

/** What a derive made of each kind of thing painted for its name. */
function paintedAreas(nameable: Nameable, type: PaintedType): readonly NamedArea[] {
	return type === 'zone' ? nameable.zones : nameable.polities;
}

/** The largest of some things. Nothing unless there are two or more with any size. */
function largestBy<T>(things: readonly T[], sizeOf: (thing: T) => number): T | undefined {
	const [first, second] = things
		.map((thing) => ({ thing, size: sizeOf(thing) }))
		.filter(({ size }) => size > 0)
		.sort((a, b) => b.size - a.size);
	return first && second && first.thing;
}

/** The shore of the largest land and of the largest lake, the longest watercourse and the largest polity. */
function largestThings({ land, courses, polities }: Nameable): ReadonlySet<unknown> {
	const rings = ringsOf(land);
	const sizeOf = ({ size }: { size: number }) => size;
	const shoreOf = (hole: boolean) =>
		largestBy(
			rings.filter((ring) => ring.hole === hole),
			sizeOf,
		)?.path;
	const longest = largestBy(courses, (course) => courseMiddle(course)?.lengthM ?? 0);
	return new Set(
		[shoreOf(false), shoreOf(true), longest, largestBy(polities, sizeOf)].filter(
			(each) => each !== undefined,
		),
	);
}

/**
 * Where every name stands in what a derive made: those a seed holds, in the order they were
 * given, then the zones in theirs, the polities in theirs and the point features in theirs.
 */
export function placesOf(
	seeds: readonly EntitySeed[],
	nameable: Nameable,
	cache: PlaceCache,
): Placement[] {
	const held = new Map<string, Kept>();
	const largest = largestThings(nameable);
	const places = seeds.map((seed) => {
		const reads = readsOf(seed.type, nameable);
		const last = cache.held.get(seed.id);
		let kept =
			last &&
			last.seed.type === seed.type &&
			last.seed.x === seed.x &&
			last.seed.y === seed.y &&
			last.seed.reachM === seed.reachM &&
			sameItems(last.reads, reads)
				? last
				: undefined;
		if (!kept) {
			kept = { seed, reads, hold: holdOf(seed, nameable) };
			cache.looked += 1;
		}
		held.set(seed.id, kept);
		const { thing, x, y, ring, course } = kept.hold;
		return {
			id: seed.id,
			x,
			y,
			...(thing ? { thing } : {}),
			...extentOf(kept.hold),
			...(largest.has(ring ?? course) ? { largest: true as const } : {}),
		};
	});
	cache.nameable = nameable;
	cache.held = held;
	return [
		...places,
		...PAINTED_TYPES.flatMap((type) =>
			paintedAreas(nameable, type).map((area) => ({
				...areaPlace(type, area, nameable.frame.quantumM),
				...(largest.has(area) ? { largest: true as const } : {}),
			})),
		),
		...nameable.points.map(({ id, kind, classId, x, y, on }) => ({
			id,
			x,
			y,
			thing: { type: kind, classId },
			...(on ? { on } : {}),
		})),
	];
}

/**
 * The watercourse each name of one holds on to as last looked up, with the point of it the name
 * holds on at, in the order the names were given.
 */
export function heldCourses(
	cache: PlaceCache,
): { id: string; course: Watercourse; x: number; y: number }[] {
	const held: { id: string; course: Watercourse; x: number; y: number }[] = [];
	for (const [id, { hold }] of cache.held) {
		if (hold.course) held.push({ id, course: hold.course, x: hold.x, y: hold.y });
	}
	return held;
}

/** The ground a name of an area holds on to, as last looked up: what its label is set across. */
export interface AreaHeld {
	/** The entity's id. */
	id: string;
	thing: Thing;
	/** Where the name holds on, in world meters: its label stands as near there as its ground lets it. */
	x: number;
	y: number;
	shape: AreaShape;
}

/** The outline a region a seed holds was found in: the land, or a painted class cut to it. */
function outlineOfHold(nameable: Nameable, hold: Hold): Paths64 | undefined {
	const type = hold.thing?.type;
	if (type === 'landmass' || type === 'water-body') return nameable.land;
	if (type !== 'relief' && type !== 'cover-area') return undefined;
	const classes = type === 'relief' ? nameable.relief : nameable.cover;
	return classes.find(({ outline }) => ringsOf(outline).some(({ path }) => path === hold.ring))
		?.outline;
}

/** A digest of every point of a ring, kept for as long as the ring is held. */
const ringDigests = new WeakMap<Path64, string>();

function ringDigest(path: Path64): string {
	let digest = ringDigests.get(path);
	if (digest === undefined) {
		const print = new Fingerprint().add(path.length);
		for (const { x, y } of path) print.add(x).add(y);
		digest = print.digest();
		ringDigests.set(path, digest);
	}
	return digest;
}

/** A region of an outline as an area: its ring and those directly inside it, by the even-odd rule. */
function regionShape(outline: Paths64, ring: IndexedRing, quantumM: number): AreaShape {
	const rings = [ring, ...ringsWithin(ringsOf(outline), ring)].map(({ path }) => path);
	return {
		key: `region\n${rings.map(ringDigest).join('\n')}`,
		rings,
		bounds: boxInMeters(ring.bounds, quantumM),
	};
}

/**
 * The water a name on open water covers: within its reach, off every shore near it. It is told
 * by the shores inside its reach alone, so land changed elsewhere leaves it as it was: whether a
 * point is land changes only where an edge passes near it.
 */
function seaShape({ land, frame }: Nameable, x: number, y: number, reachM: number): AreaShape {
	const { quantumM } = frame;
	const reach = reachM / quantumM;
	const box = {
		left: Math.floor((x - reachM) / quantumM),
		top: Math.floor((y - reachM) / quantumM),
		right: Math.ceil((x + reachM) / quantumM),
		bottom: Math.ceil((y + reachM) / quantumM),
	};
	const near = ringsOf(land).filter(
		({ bounds }) =>
			bounds.left <= box.right &&
			bounds.right >= box.left &&
			bounds.top <= box.bottom &&
			bounds.bottom >= box.top,
	);
	const print = new Fingerprint().addNumber(x).addNumber(y).addNumber(reachM);
	for (const ring of near) {
		let met = 0;
		edgesOf(ring).eachMeeting(box, (a, b) => {
			print.add(a.x).add(a.y).add(b.x).add(b.y);
			met += 1;
		});
		// A ring with no edge in reach lies wholly outside it or round it: which, it says.
		if (met === 0) print.add(edgesOf(ring).contains(x / quantumM, y / quantumM) ? 1 : 0);
	}
	return {
		key: `sea\n${reach}\n${print.digest()}`,
		rings: near.map(({ path }) => path),
		outside: true,
		round: { x, y, radiusM: reachM },
		bounds: { minX: x - reachM, minY: y - reachM, maxX: x + reachM, maxY: y + reachM },
	};
}

/** A painted ring and the rings standing directly inside it: one region of what was painted. */
function regionOf(outline: Paths64, ring: IndexedRing): Path64[] {
	return [ring, ...ringsWithin(ringsOf(outline), ring)].map(({ path }) => path);
}

/** Each edge of a ring whose own bounds meet a box, as its ends' coordinates, sorted by where it lies. */
function edgesIn(ring: IndexedRing, box: Rect64): number[][] {
	const edges: number[][] = [];
	edgesOf(ring).eachMeeting(box, (a, b) => {
		edges.push([a.x, a.y, b.x, b.y]);
	});
	return edges.sort((p, q) => {
		for (let k = 0; k < p.length; k++) {
			const apart = (p[k] ?? 0) - (q[k] ?? 0);
			if (apart !== 0) return apart;
		}
		return 0;
	});
}

/**
 * What tells a painted region's cut to the land from any other: the rings it is made of, and
 * the land in its bounds. Only an edge of the land there can cut it, and a ring of the land with
 * no edge there lies wholly round its bounds or wholly beside them: which, it says. Edges are
 * listed by where they lie, not from where their ring starts, so land changed elsewhere leaves
 * the cut as it was.
 */
function paintedKey(region: readonly Path64[], box: Rect64, land: Paths64, quantumM: number) {
	const print = new Fingerprint().addNumber(quantumM);
	for (const shore of ringsOf(land)) {
		if (!overlaps(shore.bounds, box)) continue;
		const edges = edgesIn(shore, box);
		print.add(edges.length);
		if (edges.length === 0) print.add(edgesOf(shore).contains(box.left, box.top) ? 1 : 0);
		for (const edge of edges) for (const value of edge) print.add(value);
	}
	return `painted\n${region.map(ringDigest).join('\n')}\n${print.digest()}`;
}

/** A painted region cut to the land: whole where no coast runs through its bounds, else by the coast there. */
function cutToLand(region: Paths64, box: Rect64, land: Paths64): Paths64 {
	const fills = landFills(land, box);
	if (fills !== undefined) return fills ? region : [];
	return intersect(region, landIn(land, box), FillRule.NonZero);
}

/**
 * The ground the name of painted relief or cover is set across: its area as it was painted,
 * cut to the land. An area's natural edge keeps inside what was painted, and its bays pinch
 * the room a line through the area has, enough to take a name from an area that holds it as
 * painted: so a name is laid out in the brush's own shape, and runs through the middle of the
 * area the edge is cut into. Of a painted ring the sea cuts into pieces, a name takes the piece
 * it holds on in. Nothing where the point it holds on at lies on no painted land.
 */
function groundOf(
	outline: Paths64,
	at: { x: number; y: number },
	land: Paths64,
	quantumM: number,
	cache: PlaceCache,
	cuts: Map<string, PaintedCut>,
): AreaShape | undefined {
	const x = at.x / quantumM;
	const y = at.y / quantumM;
	const ring = regionAt(outline, x, y);
	if (!ring) return undefined;
	let told = cache.paintedTold.get(ring.path);
	if (told?.land !== land || told.quantumM !== quantumM) {
		told = {
			land,
			quantumM,
			key: paintedKey(regionOf(outline, ring), ring.bounds, land, quantumM),
		};
		cache.paintedTold.set(ring.path, told);
	}
	const cut = cuts.get(told.key) ??
		cache.paintedCuts.get(told.key) ?? {
			onLand: cutToLand(regionOf(outline, ring), ring.bounds, land),
			shapes: new WeakMap(),
		};
	cuts.set(told.key, cut);
	const piece = regionAt(cut.onLand, x, y);
	if (!piece) return undefined;
	let shape = cut.shapes.get(piece.path);
	if (!shape) {
		shape = regionShape(cut.onLand, piece, quantumM);
		cut.shapes.set(piece.path, shape);
	}
	return shape;
}

/**
 * The names of areas, each of painted relief or cover on the ground it was painted on, cut to
 * the land (see `groundOf`); every other on its own. `painted` is what was painted with each
 * class, before its edge was roughened.
 */
export function paintedGrounds(
	held: readonly AreaHeld[],
	painted: { relief: AreaFold; cover: AreaFold },
	land: Paths64,
	quantumM: number,
	cache: PlaceCache,
): AreaHeld[] {
	const cuts = new Map<string, PaintedCut>();
	const grounds = held.map((name) => {
		const { thing } = name;
		const outline =
			thing.type === 'relief'
				? painted.relief.get(thing.classId)
				: thing.type === 'cover-area'
					? painted.cover.get(thing.classId)
					: undefined;
		const shape = outline && groundOf(outline, name, land, quantumM, cache, cuts);
		return shape ? { ...name, shape } : name;
	});
	cache.paintedCuts = cuts;
	return grounds;
}

/**
 * The ground each name of an area holds on to in what the last derive made: those a seed holds,
 * in the order they were given, then the zones and the polities, each on the part of its ground
 * its name stands on. A name whose thing is gone holds on to none.
 */
export function areasHeld(cache: PlaceCache): AreaHeld[] {
	const { nameable } = cache;
	if (!nameable) return [];
	const { quantumM } = nameable.frame;
	const shapes = cache.areaShapes;
	const held: AreaHeld[] = [];
	for (const [id, { hold }] of cache.held) {
		const { thing } = hold;
		if (!thing || thing.type === 'watercourse') continue;
		let shape = shapes.get(hold);
		if (!shape) {
			if (thing.type === 'water-body' && thing.body === 'sea') {
				shape = seaShape(nameable, hold.x, hold.y, hold.reachM ?? 0);
			} else {
				const outline = outlineOfHold(nameable, hold);
				const ring = outline && ringsOf(outline).find(({ path }) => path === hold.ring);
				shape = outline && ring ? regionShape(outline, ring, quantumM) : null;
			}
			shapes.set(hold, shape);
		}
		if (shape) held.push({ id, thing, x: hold.x, y: hold.y, shape });
	}
	for (const type of PAINTED_TYPES) {
		for (const area of paintedAreas(nameable, type)) {
			let shape = shapes.get(area);
			if (shape === undefined) {
				const ring =
					area.outline.length > 0
						? regionAt(area.outline, area.x / quantumM, area.y / quantumM)
						: undefined;
				shape = ring ? regionShape(area.outline, ring, quantumM) : null;
				shapes.set(area, shape);
			}
			if (shape) {
				held.push({
					id: area.id,
					thing: { type, classId: area.classId },
					x: area.x,
					y: area.y,
					shape,
				});
			}
		}
	}
	return held;
}

/** A ring with its points no closer together than a step, for showing. */
function thinned(ring: IndexedRing, stepUnits: number): Path64 {
	if (ring.thin?.stepUnits === stepUnits) return ring.thin.path;
	const path: Path64 = [];
	let last: Path64[number] | undefined;
	for (const point of ring.path) {
		if (!last || distance(point.x - last.x, point.y - last.y) >= stepUnits) {
			path.push(point);
			last = point;
		}
	}
	const thin = path.length >= MIN_RING_POINTS ? path : ring.path;
	ring.thin = { stepUnits, path: thin };
	return thin;
}

/** The rings standing directly inside a ring: a landmass's lakes, a lake's islands. */
function ringsWithin(rings: readonly IndexedRing[], ring: IndexedRing): IndexedRing[] {
	if (!ring.within) {
		ring.within = rings.filter((inner) => {
			const first = inner.path[0];
			return (
				first !== undefined &&
				inner.hole !== ring.hole &&
				inner.size < ring.size &&
				inBounds(ring.bounds, first.x, first.y) &&
				innermost(rings, first.x, first.y, inner) === ring
			);
		});
	}
	return ring.within;
}

/** A region's outline for showing: its own ring and those directly inside it. */
function shownRegion(outline: Paths64, path: Path64, { frame }: Nameable, stepM: number): Ring[] {
	const rings = ringsOf(outline);
	const ring = rings.find((candidate) => candidate.path === path);
	if (!ring) return [];
	const stepUnits = stepM / frame.quantumM;
	return [ring, ...ringsWithin(rings, ring)].map((shown) =>
		pathToRing(thinned(shown, stepUnits), frame.quantumM),
	);
}

/** The water a name on open water covers: what lies within its reach, less the land. */
function shownSea(nameable: Nameable, hold: Hold, stepM: number): Ring[] {
	const { frame } = nameable;
	const reach = (hold.reachM ?? 0) / frame.quantumM;
	const x = hold.x / frame.quantumM;
	const y = hold.y / frame.quantumM;
	const round: Path64 = Array.from({ length: PLACES.seaReachSides }, (_, side) => {
		const [cos, sin] = cosSin((side / PLACES.seaReachSides) * FULL_TURN);
		return { x: Math.round(x + cos * reach), y: Math.round(y + sin * reach) };
	});
	const stepUnits = stepM / frame.quantumM;
	const near = ringsOf(nameable.land)
		.filter(
			({ bounds }) =>
				bounds.left <= x + reach &&
				bounds.right >= x - reach &&
				bounds.top <= y + reach &&
				bounds.bottom >= y - reach,
		)
		.map((ring) => thinned(ring, stepUnits));
	return apply(ClipType.Difference, [round], near).map((path) => pathToRing(path, frame.quantumM));
}

/** A course's water as a line for showing, its points no closer together than a step. */
function shownCourse(course: Watercourse, stepM: number): Ring[] {
	const wet = wetOf(course);
	if (!wet) return [];
	const line: number[] = [];
	for (let i = wet.from; i <= wet.to; i++) {
		const x = course.course[i * 2] ?? 0;
		const y = course.course[i * 2 + 1] ?? 0;
		const lastX = line[line.length - 2];
		const lastY = line[line.length - 1];
		const far =
			lastX === undefined || lastY === undefined || distance(x - lastX, y - lastY) >= stepM;
		if (far || i === wet.to) line.push(x, y);
	}
	return [Float64Array.from(line)];
}

/** Whether a name holds on to the very thing a pointer found. */
function sameThing(named: Hold, found: Hold): boolean {
	if (!named.thing || !found.thing || named.thing.type !== found.thing.type) return false;
	if (found.course) return named.course === found.course;
	if (found.ring) return named.ring === found.ring;
	// Open water is one body: a name covers what lies within its reach.
	return (
		named.ring === undefined &&
		distance(named.x - found.x, named.y - found.y) <= (named.reachM ?? 0)
	);
}

/** The name a found thing already has: of several, the one holding on nearest; then by id. */
function nameOf(cache: PlaceCache, found: Hold, quantumM: number): string | undefined {
	let best: { id: string; distance: number } | undefined;
	for (const [id, { hold }] of cache.held) {
		if (!sameThing(hold, found)) continue;
		const away = Math.round(distance(hold.x - found.x, hold.y - found.y) / quantumM);
		if (!best || away < best.distance || (away === best.distance && id < best.id)) {
			best = { id, distance: away };
		}
	}
	return best?.id;
}

function shown(nameable: Nameable, hold: Hold, stepM: number): Pick<Found, 'rings' | 'lines'> {
	if (hold.course) return { rings: [], lines: shownCourse(hold.course, stepM) };
	if (!hold.thing) return { rings: [], lines: [] };
	if (!hold.ring) return { rings: shownSea(nameable, hold, stepM), lines: [] };
	const outlines =
		hold.thing.type === 'relief' || hold.thing.type === 'cover-area'
			? (hold.thing.type === 'relief' ? nameable.relief : nameable.cover).map(
					({ outline }) => outline,
				)
			: [nameable.land];
	for (const outline of outlines) {
		const rings = shownRegion(outline, hold.ring, nameable, stepM);
		if (rings.length > 0) return { rings, lines: [] };
	}
	return { rings: [], lines: [] };
}

/**
 * What a pointer can be over, uppermost first: water running over cover over relief, then
 * the zones painted there, the polity that holds the ground, and the land or the sea under it
 * all. A zone is often wide, and a forest or a range inside it is the more particular thing to
 * mean; a polity is wider yet. A point feature is not among them, nor a route, nor a piece: none is
 * part of the ground, and a pointer is over one where it is drawn, which whoever draws it says.
 */
const UPPERMOST_FIRST: readonly Exclude<NamedType, PointKind | LineKind | typeof PIECE>[] = [
	'watercourse',
	'cover-area',
	'relief',
	'zone',
	'polity',
	'landmass',
	'water-body',
];

function isPainted(type: NamedType): type is PaintedType {
	return PAINTED_TYPES.some((painted) => painted === type);
}

/** The areas a point given in world units lies in, the smallest first; of equals, by id. */
function areasAt(areas: readonly NamedArea[], x: number, y: number): NamedArea[] {
	return areas
		.filter(({ outline }) => outline.length > 0 && regionAt(outline, x, y) !== undefined)
		.sort((a, b) => a.size - b.size || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * Ground painted for its name, as it is found: under that name, with every ring of it. Found
 * under a pointer, its name would hold on at the point pointed at; listed, it is where its
 * name stands.
 */
function foundArea(
	type: PaintedType,
	area: NamedArea,
	{ frame }: Nameable,
	stepM: number,
	at: { x: number; y: number } = area,
): Found {
	const stepUnits = stepM / frame.quantumM;
	return {
		thing: { type, classId: area.classId },
		x: at.x,
		y: at.y,
		entityId: area.id,
		rings: ringsOf(area.outline).map((ring) =>
			pathToRing(thinned(ring, stepUnits), frame.quantumM),
		),
		lines: [],
	};
}

/**
 * Everything at a point of the last derived map, uppermost first, each with the name it has
 * and its outline. Nothing while nothing has been derived.
 */
export function thingsAt(cache: PlaceCache, x: number, y: number, pointing: Pointing): Found[] {
	const { nameable } = cache;
	if (!nameable) return [];
	const { quantumM } = nameable.frame;
	const found: Found[] = [];
	for (const type of UPPERMOST_FIRST) {
		if (pointing.only && pointing.only !== type) continue;
		if (isPainted(type)) {
			for (const area of areasAt(paintedAreas(nameable, type), x / quantumM, y / quantumM)) {
				found.push(foundArea(type, area, nameable, pointing.stepM, { x, y }));
			}
			continue;
		}
		const hold =
			type === 'watercourse'
				? courseAt(nameable, x, y, pointing.reachM)
				: REGIONS[type].at(nameable, x / quantumM, y / quantumM);
		if (!hold?.thing) continue;
		const entityId = nameOf(cache, hold, quantumM);
		// Open water is shown as far as its name reaches, about its seed; unnamed, as far as a
		// name given here would.
		const named = entityId === undefined ? undefined : cache.held.get(entityId)?.hold;
		const reached = hold.ring === undefined && named?.ring === undefined ? (named ?? hold) : hold;
		found.push({
			thing: hold.thing,
			x: hold.x,
			y: hold.y,
			...(entityId ? { entityId } : {}),
			...shown(nameable, reached, pointing.stepM),
			...(reached.ring === undefined && reached.reachM !== undefined
				? { reach: { x: reached.x, y: reached.y, radiusM: reached.reachM } }
				: {}),
		});
	}
	return found;
}

/**
 * Every zone of the last derived map that has ground, in the order the zones were given, each
 * with its outline: zones show nothing on the map, so this is how they are seen.
 */
export function zonesShown(cache: PlaceCache, stepM: number): Found[] {
	const { nameable } = cache;
	if (!nameable) return [];
	return nameable.zones
		.filter(({ outline }) => outline.length > 0)
		.map((zone) => foundArea('zone', zone, nameable, stepM));
}

/** Something on the map that no name holds. */
export interface Unnamed {
	thing: Thing;
	/** A point of it, in world meters: the roomiest of an area, the middle of a watercourse. A name given there holds on to it. */
	x: number;
	y: number;
	/** Its size on paper: an area in square millimeters, a watercourse's length in millimeters. */
	sizeMm: number;
}

export const UNNAMED = {
	/**
	 * A smaller area or a shorter watercourse on paper is not listed: an islet or a brook asks
	 * for no name. Set on three starter continents, which hold 165 to 213 unnamed things of any
	 * size and 22 to 27 of these sizes, 6 to 10 of them rivers.
	 */
	leastAreaMm2: 200,
	leastCourseMm: 40,
	/** How closely an area's roomiest point is found, on paper. */
	poleWithinMm: 1,
} as const;

/** The middle of a watercourse's water along its course, and how long that water is, in meters. */
function courseMiddle(course: Watercourse): { x: number; y: number; lengthM: number } | undefined {
	const wet = wetOf(course);
	if (!wet) return undefined;
	const at = (i: number) => ({ x: course.course[i * 2] ?? 0, y: course.course[i * 2 + 1] ?? 0 });
	let lengthM = 0;
	for (let i = wet.from; i < wet.to; i++) {
		const [a, b] = [at(i), at(i + 1)];
		lengthM += distance(b.x - a.x, b.y - a.y);
	}
	let left = lengthM / 2;
	for (let i = wet.from; i < wet.to; i++) {
		const [a, b] = [at(i), at(i + 1)];
		const step = distance(b.x - a.x, b.y - a.y);
		if (step >= left && step > 0) {
			const share = left / step;
			return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, lengthM };
		}
		left -= step;
	}
	return { ...at(wet.from), lengthM };
}

/**
 * What the last derived map holds that has no name and is large enough to ask for one: lands,
 * lakes, watercourses, then relief and cover by class, each kind the largest first. Open sea is
 * left out, since it has no shore of its own to tell one sea from another. Nothing while nothing
 * has been derived.
 */
export function unnamedThings(cache: PlaceCache): Unnamed[] {
	const { nameable } = cache;
	if (!nameable) return [];
	const { quantumM } = nameable.frame;
	const unitsPerMm = nameable.metersPerMm / quantumM;
	const mm2PerUnit2 = 1 / (unitsPerMm * unitsPerMm);
	const heldRings = new Set<Path64>();
	const heldCourses = new Set<Watercourse>();
	for (const { hold } of cache.held.values()) {
		if (hold.ring) heldRings.add(hold.ring);
		if (hold.course) heldCourses.add(hold.course);
	}
	const largestFirst = (a: Unnamed, b: Unnamed) => b.sizeMm - a.sizeMm || a.x - b.x || a.y - b.y;
	const regions = (
		outline: Paths64,
		thingOf: (ring: IndexedRing) => Thing | undefined,
	): Unnamed[] =>
		ringsOf(outline)
			.flatMap((ring): Unnamed[] => {
				const thing = thingOf(ring);
				const sizeMm = ring.size * mm2PerUnit2;
				if (!thing || sizeMm < UNNAMED.leastAreaMm2 || heldRings.has(ring.path)) return [];
				const { rings } = regionShape(outline, ring, quantumM);
				const pole = poleOf([...rings], UNNAMED.poleWithinMm * unitsPerMm);
				return pole ? [{ thing, x: pole.x * quantumM, y: pole.y * quantumM, sizeMm }] : [];
			})
			.sort(largestFirst);
	const painted = (type: 'relief' | 'cover-area', classes: readonly PaintedClass[]) =>
		classes.flatMap(({ classId, outline }) =>
			regions(outline, (ring) => (ring.hole ? undefined : { type, classId })),
		);
	const land = regions(nameable.land, (ring) => (ring.hole ? undefined : LANDMASS));
	const lakes = regions(nameable.land, (ring) => (ring.hole ? LAKE : undefined));
	const courses = nameable.courses
		.flatMap((course): Unnamed[] => {
			const middle = heldCourses.has(course) ? undefined : courseMiddle(course);
			const sizeMm = (middle?.lengthM ?? 0) / nameable.metersPerMm;
			return middle && sizeMm >= UNNAMED.leastCourseMm
				? [{ thing: WATERCOURSE, x: middle.x, y: middle.y, sizeMm }]
				: [];
		})
		.sort(largestFirst);
	return [
		...land,
		...lakes,
		...courses,
		...painted('relief', nameable.relief),
		...painted('cover-area', nameable.cover),
	];
}
