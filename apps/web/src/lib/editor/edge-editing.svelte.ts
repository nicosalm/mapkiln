// Resizing the world by its edges (PLAN D133): a grip on each side of the world,
// dragged or moved by keys, sets where its edges lie, one undo step each time. While it moves,
// the edges it would set are a draft, drawn over the map with what they would cut off; letting
// go of edges that cut off something drawn first asks, since what lies past them is hidden.
import {
	type CutOff,
	cutOff,
	cutsOff,
	resizeWorld,
	type Session,
	WORLD_SIDE_M,
	type WorldRead,
} from '@map/doc';
import type { Bounds } from '@map/scene';
import type { Point } from './view';

/** Which edges a grip moves: -1 the west or north, 1 the east or south, 0 neither. */
export interface Grip {
	x: -1 | 0 | 1;
	y: -1 | 0 | 1;
}

export const GRIPS: readonly Grip[] = [
	{ x: -1, y: 0 },
	{ x: 1, y: 0 },
	{ x: 0, y: -1 },
	{ x: 0, y: 1 },
];

/** With snapping held off, edges move by whole kilometers. */
export const FREE_STEP_M = 1_000;

/**
 * Where these edges are once the grip's are moved to a point of the page, to the nearest line
 * `stepM` apart, within a world's sides.
 */
export function edgesDragged(edges: Bounds, grip: Grip, to: Point, stepM: number): Bounds {
	const step = stepM;
	const at = (value: number) => Math.round(value / step) * step;
	const next = { ...edges };
	if (grip.x === -1)
		next.minX = clamp(at(to.x), edges.maxX - WORLD_SIDE_M.most, edges.maxX - WORLD_SIDE_M.least);
	if (grip.x === 1)
		next.maxX = clamp(at(to.x), edges.minX + WORLD_SIDE_M.least, edges.minX + WORLD_SIDE_M.most);
	if (grip.y === -1)
		next.minY = clamp(at(to.y), edges.maxY - WORLD_SIDE_M.most, edges.maxY - WORLD_SIDE_M.least);
	if (grip.y === 1)
		next.maxY = clamp(at(to.y), edges.minY + WORLD_SIDE_M.least, edges.minY + WORLD_SIDE_M.most);
	return next;
}

const clamp = (value: number, least: number, most: number) =>
	Math.min(most, Math.max(least, value));

/** A limit of a world's sides: the shortest or the longest. */
export type SideLimit = 'least' | 'most';

/** The limit a grip moved to this point would take a side past, if any. */
export function pastLimit(
	edges: Bounds,
	grip: Grip,
	to: Point,
	stepM: number,
): SideLimit | undefined {
	const at = (value: number) => Math.round(value / stepM) * stepM;
	const side =
		grip.x === -1
			? edges.maxX - at(to.x)
			: grip.x === 1
				? at(to.x) - edges.minX
				: grip.y === -1
					? edges.maxY - at(to.y)
					: at(to.y) - edges.minY;
	return side < WORLD_SIDE_M.least ? 'least' : side > WORLD_SIDE_M.most ? 'most' : undefined;
}

/** Where a grip stands on the page for these edges. */
export function gripAt(edges: Bounds, grip: Grip): Point {
	const along = (least: number, most: number, side: -1 | 0 | 1) =>
		side === -1 ? least : side === 1 ? most : (least + most) / 2;
	return { x: along(edges.minX, edges.maxX, grip.x), y: along(edges.minY, edges.maxY, grip.y) };
}

/** What of the editor resizing reads and acts through. */
export interface EdgeHost {
	readonly session: Session;
	readonly canEdit: boolean;
	/** The world's edges as its document holds them. */
	readonly bounds: Bounds;
	/** What edges snap to: the grid's finest line shown in full at this magnification. */
	readonly stepM: number;
	/** What is drawn, which edges may cut off. */
	readonly drawn: Pick<WorldRead, 'layers' | 'zones' | 'points' | 'routes' | 'entities'>;
}

export class EdgeEditing {
	/** The edges being dragged to, until they are set or given up. */
	draft = $state.raw<Bounds>();
	/** Whether the grip is held past a limit, where the draft stops: let go there, nothing changes. */
	beyond = $state<SideLimit>();
	/** Edges let go of that would cut off something drawn, waiting to be confirmed. */
	asked = $state.raw<{ edges: Bounds; cut: CutOff }>();

	constructor(private readonly host: EdgeHost) {}

	/** The edges to draw: the draft's while there is one. */
	get shown(): Bounds {
		return this.asked?.edges ?? this.draft ?? this.host.bounds;
	}

	/** What the draft would cut off; nothing while there is none. */
	get cut(): CutOff | undefined {
		const edges = this.asked?.edges ?? this.draft;
		return edges && cutOff(this.host.drawn, edges);
	}

	drag(grip: Grip, to: Point, snap: boolean): void {
		if (!this.host.canEdit || this.asked) return;
		const stepM = snap ? this.host.stepM : FREE_STEP_M;
		this.beyond = pastLimit(this.host.bounds, grip, to, stepM);
		this.draft = edgesDragged(this.host.bounds, grip, to, stepM);
	}

	/**
	 * Sets the draft's edges, or asks first where they cut off something drawn. A grip let go
	 * past a limit asked for a world there cannot be: it changes nothing, and says which limit.
	 */
	release(): SideLimit | undefined {
		const edges = this.draft;
		if (!edges) return undefined;
		const refused = this.beyond;
		if (refused) {
			this.cancel();
			return refused;
		}
		const cut = cutOff(this.host.drawn, edges);
		if (cutsOff(cut)) {
			this.asked = { edges, cut };
			return undefined;
		}
		this.set(edges);
		return undefined;
	}

	/** Moves a grip's edges one step outward or inward, as a key does. */
	nudge(grip: Grip, outward: number): SideLimit | undefined {
		if (!this.host.canEdit || this.asked) return undefined;
		const { stepM } = this.host;
		const at = gripAt(this.host.bounds, grip);
		const by = outward * stepM;
		const to = { x: at.x + grip.x * by, y: at.y + grip.y * by };
		this.beyond = pastLimit(this.host.bounds, grip, to, stepM);
		this.draft = edgesDragged(this.host.bounds, grip, to, stepM);
		return this.release();
	}

	confirm(): void {
		if (this.asked) this.set(this.asked.edges);
	}

	cancel(): void {
		this.beyond = undefined;
		this.draft = undefined;
		this.asked = undefined;
	}

	private set(edges: Bounds): void {
		this.draft = undefined;
		this.asked = undefined;
		if (this.host.canEdit) resizeWorld(this.host.session, edges);
	}
}

/** What edges would cut off, said in a sentence: "3 strokes and 1 place". */
export function cutOffWords(cut: CutOff): string {
	const parts = (
		[
			[cut.strokes, 'brush stroke', 'brush strokes'],
			[cut.places, 'place', 'places'],
			[cut.roads, 'route', 'routes'],
			[cut.names, 'name', 'names'],
		] as const
	)
		.filter(([count]) => count > 0)
		.map(([count, one, many]) => `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`);
	if (parts.length <= 1) return parts.join('');
	return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}
