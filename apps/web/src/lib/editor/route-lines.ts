// Routes as the scene draws them: what a pointer meets of a road, and where on it another
// road would join. The scene lists a route's line in the stretches of it that are in sight,
// over land and over water apart (DATA_MODEL §6 step 13); here they are one route again, each
// stretch where it is drawn on the page with the ground under it.
import { type Bounds, type LineItem, runOnPage } from '@map/scene';
import type { Point } from './view';

/** A stretch of a route's line that is in sight. */
export interface DrawnRun {
	/** Where it is drawn: x, y pairs on the page, in world meters. */
	page: Float64Array;
	/** The same points on the ground. */
	ground: Float64Array;
	/** How far along the route it begins. */
	fromM: number;
}

/** A route as the scene draws it. */
export interface DrawnRoute {
	/** The route's feature. */
	id: string;
	/** Its stretches in sight, in the order the route runs. */
	runs: DrawnRun[];
	/** How wide its line is, its rim on either side included. */
	widthM: number;
	/** What its line covers of the page. */
	bounds: Bounds;
}

/** A point of a route's line. */
export interface OnRoute {
	/** The route's feature. */
	id: string;
	/** Where the point is drawn on the page, and the ground there. */
	page: Point;
	ground: Point;
	/** How far it lies from the point asked about, on the page. */
	awayM: number;
}

/** The routes a scene draws, in the order they are drawn: the last lies uppermost. */
export function drawnRoutes(lines: readonly LineItem[], liftPerM: number): DrawnRoute[] {
	const routes = new Map<string, DrawnRoute>();
	for (const { provenance, look, runs } of lines) {
		const [id] = provenance;
		if (id === undefined) continue;
		let route = routes.get(id);
		if (!route) {
			route = {
				id,
				runs: [],
				widthM: look.widthM + 2 * (look.rim?.widthM ?? 0),
				bounds: {
					minX: Number.POSITIVE_INFINITY,
					minY: Number.POSITIVE_INFINITY,
					maxX: Number.NEGATIVE_INFINITY,
					maxY: Number.NEGATIVE_INFINITY,
				},
			};
			routes.set(id, route);
		}
		const { bounds } = route;
		for (const run of runs) {
			const page = runOnPage(run, liftPerM);
			route.runs.push({ page, ground: run.points, fromM: run.fromM });
			for (let k = 0; k + 1 < page.length; k += 2) {
				bounds.minX = Math.min(bounds.minX, page[k] ?? 0);
				bounds.maxX = Math.max(bounds.maxX, page[k] ?? 0);
				bounds.minY = Math.min(bounds.minY, page[k + 1] ?? 0);
				bounds.maxY = Math.max(bounds.maxY, page[k + 1] ?? 0);
			}
		}
	}
	// The scene lists every stretch over land before those over water.
	for (const { runs } of routes.values()) runs.sort((a, b) => a.fromM - b.fromM);
	return [...routes.values()];
}

/**
 * The point of any route's line nearest a point of the page, within `reachM` of it. Of routes
 * as near, the one drawn last, which lies uppermost. `except` leaves a route out.
 */
export function nearestOnRoutes(
	routes: readonly DrawnRoute[],
	at: Point,
	reachM: number,
	except?: string,
): OnRoute | undefined {
	let nearest: OnRoute | undefined;
	for (const { id, runs, bounds } of routes) {
		if (id === except) continue;
		const outside =
			at.x < bounds.minX - reachM ||
			at.x > bounds.maxX + reachM ||
			at.y < bounds.minY - reachM ||
			at.y > bounds.maxY + reachM;
		if (outside) continue;
		for (const { page, ground } of runs) {
			for (let k = 0; k + 3 < page.length; k += 2) {
				const ax = page[k] ?? 0;
				const ay = page[k + 1] ?? 0;
				const alongX = (page[k + 2] ?? 0) - ax;
				const alongY = (page[k + 3] ?? 0) - ay;
				const lengthSquared = alongX * alongX + alongY * alongY;
				const along =
					lengthSquared > 0 ? ((at.x - ax) * alongX + (at.y - ay) * alongY) / lengthSquared : 0;
				const t = Math.min(1, Math.max(0, along));
				const x = ax + alongX * t;
				const y = ay + alongY * t;
				const awayM = Math.hypot(at.x - x, at.y - y);
				if (awayM > reachM || (nearest && awayM > nearest.awayM)) continue;
				const groundX = ground[k] ?? 0;
				const groundY = ground[k + 1] ?? 0;
				nearest = {
					id,
					page: { x, y },
					ground: {
						x: groundX + ((ground[k + 2] ?? 0) - groundX) * t,
						y: groundY + ((ground[k + 3] ?? 0) - groundY) * t,
					},
					awayM,
				};
			}
		}
	}
	return nearest;
}

/**
 * The point halfway along a route's line as it is drawn, with the ground there. Nothing for a
 * route with no line in sight.
 */
export function middleOn({ id, runs }: DrawnRoute): OnRoute | undefined {
	const lengths = runs.map(({ page }) => {
		let length = 0;
		for (let k = 0; k + 3 < page.length; k += 2) {
			length += Math.hypot(
				(page[k + 2] ?? 0) - (page[k] ?? 0),
				(page[k + 3] ?? 0) - (page[k + 1] ?? 0),
			);
		}
		return length;
	});
	/** The point a share of the way along one stretch of a run, on the page and on the ground. */
	const along = ({ page, ground }: DrawnRun, k: number, t: number): OnRoute => {
		const between = (points: Float64Array, at: number) =>
			(points[at] ?? 0) + ((points[at + 2] ?? 0) - (points[at] ?? 0)) * t;
		return {
			id,
			page: { x: between(page, k), y: between(page, k + 1) },
			ground: { x: between(ground, k), y: between(ground, k + 1) },
			awayM: 0,
		};
	};
	let left = lengths.reduce((sum, length) => sum + length, 0) / 2;
	for (const [index, run] of runs.entries()) {
		if (left > (lengths[index] ?? 0)) {
			left -= lengths[index] ?? 0;
			continue;
		}
		const { page } = run;
		for (let k = 0; k + 3 < page.length; k += 2) {
			const length = Math.hypot(
				(page[k + 2] ?? 0) - (page[k] ?? 0),
				(page[k + 3] ?? 0) - (page[k + 1] ?? 0),
			);
			if (left <= length) return along(run, k, length > 0 ? left / length : 0);
			left -= length;
		}
	}
	const [first] = runs;
	return first && first.page.length >= 2 ? along(first, 0, 0) : undefined;
}

/** The point halfway along a route's line as it is drawn, on the page: where the view goes to show it. */
export function middleOf(route: DrawnRoute): Point | undefined {
	return middleOn(route)?.page;
}

/** Whether any point a route's line is drawn through lies within some bounds of the page. */
export function showsWithin({ runs, bounds }: DrawnRoute, within: Bounds): boolean {
	const apart =
		bounds.maxX < within.minX ||
		bounds.minX > within.maxX ||
		bounds.maxY < within.minY ||
		bounds.minY > within.maxY;
	if (apart) return false;
	return runs.some(({ page }) => {
		for (let k = 0; k + 1 < page.length; k += 2) {
			const x = page[k] ?? 0;
			const y = page[k + 1] ?? 0;
			if (x >= within.minX && x <= within.maxX && y >= within.minY && y <= within.maxY) return true;
		}
		return false;
	});
}
