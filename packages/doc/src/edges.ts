// The world's edges (PLAN D29, D133): a rectangle about the middle its surface names, in world
// meters. Resizing the world moves them. What lies past an edge stays in the document, hidden,
// and comes back when the edge moves out again; what is drawn later is cut at the edge.
import type { Bounds, Ring } from '@map/scene';
import type { WorldRead } from './read';
import type { Surface } from './schema';

const HALF = 0.5;

export function worldEdges(surface: Surface): Bounds {
	const { width, height, quantum, originX = 0, originY = 0 } = surface;
	return {
		minX: (originX - width * HALF) * quantum,
		minY: (originY - height * HALF) * quantum,
		maxX: (originX + width * HALF) * quantum,
		maxY: (originY + height * HALF) * quantum,
	};
}

/** The surface whose edges are these, to its quantum: a side is a whole number of quanta. */
export function surfaceWithin(surface: Surface, edges: Bounds): Surface {
	const { quantum } = surface;
	const width = Math.max(1, Math.round((edges.maxX - edges.minX) / quantum));
	const height = Math.max(1, Math.round((edges.maxY - edges.minY) / quantum));
	return {
		...surface,
		width,
		height,
		// The middle in whole quanta, from the near edge, so that edge stays where it was asked.
		originX: Math.round(edges.minX / quantum + width * HALF),
		originY: Math.round(edges.minY / quantum + height * HALF),
	};
}

/** The smallest bounds holding both. */
export function enclosing(a: Bounds, b: Bounds): Bounds {
	return {
		minX: Math.min(a.minX, b.minX),
		minY: Math.min(a.minY, b.minY),
		maxX: Math.max(a.maxX, b.maxX),
		maxY: Math.max(a.maxY, b.maxY),
	};
}

/** What was drawn that lies wholly or partly past the edges: what moving them there would hide. */
export interface CutOff {
	/** Strokes of land, water, relief, cover, realms and zones. */
	strokes: number;
	/** Settlements and sites. */
	places: number;
	roads: number;
	/** Names that hold on to a point of their own: a sea's, a river's, a range's. */
	names: number;
}

const outside = (edges: Bounds, x: number, y: number) =>
	x < edges.minX || x > edges.maxX || y < edges.minY || y > edges.maxY;

function pathOutside(edges: Bounds, path: ArrayLike<number>): boolean {
	for (let i = 0; i + 1 < path.length; i += 2) {
		if (outside(edges, path[i] as number, path[i + 1] as number)) return true;
	}
	return false;
}

const shapeOutside = (edges: Bounds, shape: readonly Ring[]) =>
	shape.some((ring) => pathOutside(edges, ring));

export function cutOff(
	world: Pick<WorldRead, 'layers' | 'zones' | 'points' | 'routes' | 'entities'>,
	edges: Bounds,
): CutOff {
	const ops = [...Object.values(world.layers).flat(), ...world.zones.flatMap((zone) => zone.ops)];
	const placed = new Set(world.points.map((point) => point.id));
	return {
		strokes: ops.filter((op) => shapeOutside(edges, op.shape)).length,
		places: world.points.filter((point) => outside(edges, point.x, point.y)).length,
		roads: world.routes.filter((route) => pathOutside(edges, route.path)).length,
		names: world.entities.filter(
			(entity) => !placed.has(entity.id) && outside(edges, entity.x, entity.y),
		).length,
	};
}

export const cutsOff = (cut: CutOff): boolean =>
	cut.strokes + cut.places + cut.roads + cut.names > 0;
