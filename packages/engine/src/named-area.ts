// Ground painted for a name: a zone's ground, a polity's territory. Its name stands where the
// ground is roomiest, unless it was put somewhere by hand: it then stands there for as long as
// that point is on the ground.
import type { ClassId } from '@map/packs';
import { area, type Paths64 } from 'clipper2-ts';
import type { WorldFrame } from './geometry';
import { insideBy, poleOf } from './pole';

/** A point on the ground, in world meters. */
export interface GroundPoint {
	x: number;
	y: number;
}

/** The ground a name was painted for, as derived. */
export interface NamedArea {
	/** The entity it is named by: what this was derived from. */
	id: string;
	classId: ClassId;
	/** Its ground in world units; nothing once every part of it is gone. */
	outline: Paths64;
	/** How much ground it covers, in square coordinate units. */
	size: number;
	/**
	 * Where its name stands, in world meters: where it was put, while that is on its ground,
	 * and otherwise where its ground is roomiest.
	 */
	x: number;
	y: number;
}

export const STANDING = {
	/** Left to itself, a name stands within this far, on paper, of the roomiest point of its ground. */
	withinMm: 0.25,
} as const;

const NO_GROUND: Paths64 = [];

/** Ground as a name stands on it: its outline, how much it covers, and where it is roomiest. */
export interface Ground {
	outline: Paths64;
	size: number;
	/** Where the ground is roomiest; without ground, the point given to fall back on. */
	roomiest: GroundPoint;
}

/** What a name has to stand on in an outline; `fallback` is where it is taken to be without any. */
export function groundOf(
	outline: Paths64,
	fallback: GroundPoint,
	{ frame, metersPerMm }: { frame: WorldFrame; metersPerMm: number },
): Ground {
	const { quantumM } = frame;
	// Ground thinner than the precision asked for may be missed: it is looked into again, as
	// finely as coordinates go.
	const pole = poleOf(outline, (STANDING.withinMm * metersPerMm) / quantumM) ?? poleOf(outline, 0);
	// An outline too thin to hold a point holds no name either: it counts as no ground.
	if (!pole) return { outline: NO_GROUND, size: 0, roomiest: fallback };
	return {
		outline,
		size: outline.reduce((sum, ring) => sum + area(ring), 0),
		roomiest: { x: pole.x * quantumM, y: pole.y * quantumM },
	};
}

/** Where a name stands on its ground: where it was put, if that is on the ground. */
function standOn(
	{ outline, roomiest }: Ground,
	stand: GroundPoint | undefined,
	quantumM: number,
): GroundPoint {
	return stand !== undefined && insideBy(outline, stand.x / quantumM, stand.y / quantumM) > 0
		? { x: stand.x, y: stand.y }
		: roomiest;
}

/** The ground a name was painted for, with the name standing on it. */
export function namedArea(
	named: { id: string; classId: ClassId; stand?: GroundPoint },
	ground: Ground,
	quantumM: number,
): NamedArea {
	return {
		id: named.id,
		classId: named.classId,
		outline: ground.outline,
		size: ground.size,
		...standOn(ground, named.stand, quantumM),
	};
}

/** The middle of everything some strokes covered: where a thing was, once it has no ground. */
export function middleOfStrokes(
	strokes: Iterable<{ shape: readonly ArrayLike<number>[] }>,
): GroundPoint {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const { shape } of strokes) {
		for (const ring of shape) {
			for (let i = 0; i + 1 < ring.length; i += 2) {
				const x = ring[i] ?? 0;
				const y = ring[i + 1] ?? 0;
				minX = Math.min(minX, x);
				maxX = Math.max(maxX, x);
				minY = Math.min(minY, y);
				maxY = Math.max(maxY, y);
			}
		}
	}
	const HALF = 0.5;
	return minX <= maxX ? { x: (minX + maxX) * HALF, y: (minY + maxY) * HALF } : { x: 0, y: 0 };
}

export function samePoint(a: GroundPoint | undefined, b: GroundPoint | undefined): boolean {
	return a?.x === b?.x && a?.y === b?.y;
}
