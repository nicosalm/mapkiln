// Point features (DATA_MODEL §4.3, §4.5): what people put on the map at a point, a settlement
// or a site. One put on a watercourse or on a shore holds on to it. Nothing of where it
// stands is stored but the point it was put at and what it was put on: on every derive it
// stands on whatever of that lies nearest the point, within reach. A river the land moves
// takes its towns along; one that is gone leaves them where they were put, and takes them
// up again when it is back.
import type { ClassId, StylePack, SymbolShape } from '@map/packs';
import type { MarkItem, MarkShape } from '@map/scene';
import { Fingerprint } from '@map/shared';
import type { Paths64 } from 'clipper2-ts';
import { nearestCourse } from './course-water';
import { distance, type WorldFrame } from './geometry';
import { nearestEdge, regionAt, ringsOf } from './rings';
import type { Watercourse } from './terrain/watercourses';

/** The kinds of point feature there are: where people live, and any other place of note. */
export const POINT_KINDS = ['settlement', 'site'] as const;
export type PointKind = (typeof POINT_KINDS)[number];

/** What a point feature can hold on to: the water of a watercourse, or a shore. */
export const POINT_ANCHORS = ['course', 'coast'] as const;
export type PointAnchor = (typeof POINT_ANCHORS)[number];

/** A point feature as it was put on the map. */
export interface PointFeature {
	/** The entity it is named by. */
	id: string;
	kind: PointKind;
	classId: ClassId;
	/** Where it was put, in world meters. */
	x: number;
	y: number;
	/** What it was put on, if anything: it stands on the nearest of that within reach. */
	anchor?: PointAnchor;
}

/** Where a point stands on the map, as derived. */
export interface Standing {
	x: number;
	y: number;
	/** What it stands on; nothing where it stands at the very point it was put. */
	on?: PointAnchor;
}

/** A point feature where it stands. */
export interface PointStanding extends Standing {
	id: string;
	kind: PointKind;
	classId: ClassId;
}

/** What a derive made that a point feature can stand on. */
export interface Anchorage {
	/** The coastline, in world units. */
	land: Paths64;
	courses: readonly Watercourse[];
}

export interface PointView {
	frame: WorldFrame;
	/** How far from where it was put a point feature still holds on to what it was put on. */
	holdM: number;
	/** How far inland of a shore one that holds on to it stands. */
	shoreInsetM: number;
}

export const POINTS = {
	/** A point set inland of a shore that has no room for it stands this many units inside the shore. */
	insideUnits: 2,
} as const;

/** A point on something, and how far it lay from the point asked about, in whole coordinate units. */
interface Hold extends Standing {
	distance: number;
}

/** The nearest water to a point, within reach of its banks: a point feature stands in mid-stream. */
function onCourse(
	x: number,
	y: number,
	withinM: number,
	{ courses }: Anchorage,
	{ frame }: PointView,
): Hold | undefined {
	const near = nearestCourse(courses, frame.quantumM, x, y, withinM);
	return near && { x: near.x, y: near.y, on: 'course', distance: near.distance };
}

/**
 * The nearest shore to a point, within reach, a little inland of the water's edge: on a spit
 * too narrow for that, just inside the shore.
 */
function onCoast(
	x: number,
	y: number,
	withinM: number,
	{ land }: Anchorage,
	{ frame, shoreInsetM }: PointView,
): Hold | undefined {
	const { quantumM } = frame;
	const px = x / quantumM;
	const py = y / quantumM;
	const shore = nearestEdge(ringsOf(land), px, py, withinM / quantumM);
	if (!shore) return undefined;
	const away = distance(px - shore.x, py - shore.y);
	const hold = (ux: number, uy: number): Hold => ({
		x: ux * quantumM,
		y: uy * quantumM,
		on: 'coast',
		distance: shore.distance,
	});
	// On the shore itself nothing says which way the land lies.
	if (away <= 0) return hold(shore.x, shore.y);
	const inland = regionAt(land, px, py) ? 1 : -1;
	const wayX = (inland * (px - shore.x)) / away;
	const wayY = (inland * (py - shore.y)) / away;
	for (const inset of [shoreInsetM / quantumM, POINTS.insideUnits]) {
		const ux = shore.x + wayX * inset;
		const uy = shore.y + wayY * inset;
		if (regionAt(land, ux, uy)) return hold(ux, uy);
	}
	return hold(shore.x, shore.y);
}

const ANCHORS: Record<PointAnchor, typeof onCourse> = { course: onCourse, coast: onCoast };

function standingOf(
	{ x, y, anchor }: Pick<PointFeature, 'x' | 'y' | 'anchor'>,
	anchorage: Anchorage,
	view: PointView,
): Standing {
	const held = anchor && ANCHORS[anchor](x, y, view.holdM, anchorage, view);
	return held ? { x: held.x, y: held.y, on: anchor } : { x, y };
}

/**
 * Where a point feature put at a point would stand: on the watercourse or the shore within
 * `reachM` of it, whichever is nearer (of two as near, the watercourse), and otherwise at the
 * point itself. What a snap shows before it is taken.
 */
export function standingAt(
	x: number,
	y: number,
	reachM: number,
	anchorage: Anchorage,
	view: PointView,
): Standing {
	let best: Hold | undefined;
	for (const anchor of POINT_ANCHORS) {
		const held = ANCHORS[anchor](x, y, reachM, anchorage, view);
		if (held && (!best || held.distance < best.distance)) best = held;
	}
	return best ? { x: best.x, y: best.y, ...(best.on ? { on: best.on } : {}) } : { x, y };
}

interface Kept {
	feature: PointFeature;
	/** What the standing was worked out from: kept while each of these is the very same. */
	reads: readonly unknown[];
	standing: PointStanding;
}

/** Results reused between derives. */
export class PointCache {
	/** Each point feature's standing as last worked out, by its id. */
	held = new Map<string, Kept>();
	/**
	 * Each mark as last made, by its id, with the standing and the shapes it was made of: one
	 * whose key is unchanged is the very mark it was.
	 */
	marks = new Map<string, { mark: MarkItem; standing: PointStanding; shapes: string }>();
	/** The ground the marks' heights were last read from, where the derive said which it was. */
	ground?: object;
	/** How many standings were worked out: the rest were kept. */
	stood = 0;
}

function sameReads(a: readonly unknown[], b: readonly unknown[]): boolean {
	return a.length === b.length && a.every((read, index) => read === b[index]);
}

/**
 * Where every point feature stands, in the order they were given. A standing is kept while
 * its feature and what it holds on to stand: a town on a river is worked out again when the
 * watercourses change, one on a shore when the coast does, and one that holds on to nothing
 * never.
 */
export function pointStandings(
	features: readonly PointFeature[],
	anchorage: Anchorage,
	view: PointView,
	cache: PointCache,
): PointStanding[] {
	const held = new Map<string, Kept>();
	const standings = features.map((feature) => {
		const reads = [
			view.frame.quantumM,
			view.holdM,
			view.shoreInsetM,
			...(feature.anchor === 'course' ? [anchorage.courses] : []),
			...(feature.anchor === 'coast' ? [anchorage.land] : []),
		];
		const last = cache.held.get(feature.id);
		let kept =
			last &&
			last.feature.kind === feature.kind &&
			last.feature.classId === feature.classId &&
			last.feature.x === feature.x &&
			last.feature.y === feature.y &&
			last.feature.anchor === feature.anchor &&
			sameReads(last.reads, reads)
				? last
				: undefined;
		if (!kept) {
			const { id, kind, classId } = feature;
			const standing = { id, kind, classId, ...standingOf(feature, anchorage, view) };
			kept = { feature, reads, standing };
			cache.stood += 1;
		}
		held.set(feature.id, kept);
		return kept.standing;
	});
	cache.held = held;
	return standings;
}

/** The shapes of a class's mark at the map's scale; none for a class the style does not draw. */
export type MarkShapes = (classId: ClassId) => readonly MarkShape[] | undefined;

/** A shape of a style's symbol at the map's scale, by its kind. */
const AT_SCALE: {
	[Kind in SymbolShape['kind']]: (
		shape: Extract<SymbolShape, { kind: Kind }>,
		metersPerMm: number,
	) => MarkShape;
} = {
	disc: ({ radiusMm, color }, metersPerMm) => ({
		kind: 'disc',
		radiusM: radiusMm * metersPerMm,
		color,
	}),
	ring: ({ radiusMm, widthMm, color }, metersPerMm) => ({
		kind: 'ring',
		radiusM: radiusMm * metersPerMm,
		widthM: widthMm * metersPerMm,
		color,
	}),
	polygon: ({ pointsMm, color }, metersPerMm) => ({
		kind: 'polygon',
		points: pointsMm.flatMap(([x, y]) => [x * metersPerMm, y * metersPerMm]),
		color,
	}),
};

/** A style's marks at the map's scale, each class worked out once. */
export function markShapes(symbols: StylePack['symbols'], metersPerMm: number): MarkShapes {
	const made = new Map<ClassId, readonly MarkShape[] | undefined>();
	const atScale = (shape: SymbolShape) =>
		(AT_SCALE[shape.kind] as (shape: SymbolShape, metersPerMm: number) => MarkShape)(
			shape,
			metersPerMm,
		);
	return (classId) => {
		if (!made.has(classId)) made.set(classId, symbols[classId]?.map(atScale));
		return made.get(classId);
	};
}

/**
 * The marks of the point features that the style draws, in the order they were given: each
 * where it stands, with the height of the ground there, which is what lifts it up the page.
 * `ground` is what the heights are read from, where it is the very same object for as long as
 * it stands: on the ground of the last derive, a standing that is the very one it was has the
 * mark it had, and no height is read for it.
 */
export function pointMarks(
	standings: readonly PointStanding[],
	shapesOf: MarkShapes,
	heightAt: (x: number, y: number) => number,
	cache: PointCache,
	ground?: object,
): MarkItem[] {
	const made: PointCache['marks'] = new Map();
	const digests = new Map<ClassId, string>();
	const sameGround = ground !== undefined && cache.ground === ground;
	const marks = standings.flatMap((standing) => {
		const { id, classId, x, y } = standing;
		const shapes = shapesOf(classId);
		if (!shapes) return [];
		let digest = digests.get(classId);
		if (digest === undefined) {
			digest = new Fingerprint().addString(JSON.stringify(shapes)).digest();
			digests.set(classId, digest);
		}
		const markId = `point/${id}`;
		const last = cache.marks.get(markId);
		let mark =
			sameGround && last?.standing === standing && last.shapes === digest ? last.mark : undefined;
		if (!mark) {
			const heightM = heightAt(x, y);
			const key = new Fingerprint()
				.addString(digest)
				.addNumber(x)
				.addNumber(y)
				.addNumber(heightM)
				.digest();
			mark =
				last?.mark.key === key
					? last.mark
					: { id: markId, provenance: [id], key, x, y, heightM, shapes };
		}
		made.set(markId, { mark, standing, shapes: digest });
		return [mark];
	});
	cache.marks = made;
	cache.ground = ground;
	return marks;
}
