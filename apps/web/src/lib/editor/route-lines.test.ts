import type { LineItem, LineRun } from '@map/scene';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { drawnRoutes, middleOf, nearestOnRoutes, showsWithin } from './route-lines';

/** Map meters the ground is drawn up the page per meter of height. */
const LIFT = 2;
const LOOK = { widthM: 100, color: 'symbol' } as const;

function run(
	points: number[],
	heightsM: number[] = points.filter((_, k) => k % 2 === 0).map(() => 0),
	fromM = 0,
): LineRun {
	return { points: Float64Array.from(points), heightsM: Float32Array.from(heightsM), fromM };
}

function line(route: string, runs: LineRun[], afloat = false): LineItem {
	return {
		id: afloat ? `route/${route}/afloat` : `route/${route}`,
		provenance: [route],
		key: route,
		look: LOOK,
		runs,
	};
}

/** A road along y = 0 from x = 0 to 1,000, and one across it, drawn after it. */
const ALONG = line('along', [run([0, 0, 1_000, 0])]);
const ACROSS = line('across', [run([500, -400, 500, 400])]);

describe('the routes a scene draws', () => {
	it('are one route each, whatever the scene lists of it: its line over land and its line over water', () => {
		const routes = drawnRoutes(
			[line('a', [run([0, 0, 100, 0])]), line('a', [run([100, 0, 200, 0])], true), ALONG],
			LIFT,
		);
		expect(routes.map(({ id, runs }) => [id, runs.length])).toEqual([
			['a', 2],
			['along', 1],
		]);
	});

	it('are drawn where their ground is: up the page by its height, with the ground kept under each point', () => {
		const [route] = drawnRoutes([line('hill', [run([0, 0, 100, 0, 200, 0], [0, 50, 0])])], LIFT);
		const [drawn] = route?.runs ?? [];
		expect(Array.from(drawn?.page ?? [])).toEqual([0, 0, 100, -100, 200, 0]);
		expect(Array.from(drawn?.ground ?? [])).toEqual([0, 0, 100, 0, 200, 0]);
		expect(route?.bounds).toEqual({ minX: 0, minY: -100, maxX: 200, maxY: 0 });
	});

	it('are none where the scene lists no line', () => {
		expect(drawnRoutes([], LIFT)).toEqual([]);
	});

	// Regression: the stretch over a lake came after both shores', so the route's middle and its
	// bends were worked out along a line the road does not take.
	it('lists a route’s stretches in the order it runs, over land and water alike', () => {
		const [route] = drawnRoutes(
			[
				line('ferry', [run([0, 0, 50, 0]), run([150, 0, 250, 0], undefined, 150)]),
				line('ferry', [run([50, 0, 150, 0], undefined, 50)], true),
			],
			0,
		);
		expect(route?.runs.map(({ fromM }) => fromM)).toEqual([0, 50, 150]);
		expect(route && middleOf(route)).toEqual({ x: 125, y: 0 });
	});
});

describe('the route nearest a point of the page', () => {
	const routes = drawnRoutes([ALONG, ACROSS], 0);

	it('is the one whose line the point is on, at the point of it nearest, with the ground there', () => {
		expect(nearestOnRoutes(routes, { x: 120, y: 30 }, 50)).toEqual({
			id: 'along',
			page: { x: 120, y: 0 },
			ground: { x: 120, y: 0 },
			awayM: 30,
		});
		// Past the end of a line, its end is its nearest point.
		expect(nearestOnRoutes(routes, { x: -30, y: 40 }, 50)?.page).toEqual({ x: 0, y: 0 });
	});

	it('is none farther than the reach from every line', () => {
		expect(nearestOnRoutes(routes, { x: 120, y: 60 }, 50)).toBeUndefined();
		expect(nearestOnRoutes([], { x: 0, y: 0 }, 50)).toBeUndefined();
	});

	it('is the one drawn last where two are as near: it lies uppermost', () => {
		expect(nearestOnRoutes(routes, { x: 500, y: 0 }, 50)?.id).toBe('across');
		expect(nearestOnRoutes(routes, { x: 490, y: 10 }, 50)?.id).toBe('across');
		expect(nearestOnRoutes(routes, { x: 480, y: 5 }, 50)?.id).toBe('along');
	});

	it('leaves out the route it is told to', () => {
		expect(nearestOnRoutes(routes, { x: 500, y: 0 }, 50, 'across')?.id).toBe('along');
		expect(nearestOnRoutes(routes, { x: 500, y: 300 }, 50, 'across')).toBeUndefined();
	});

	it('is met where the line is drawn, not where its ground lies: the ground comes back with it', () => {
		// A road over a hill 50 m high is drawn 100 m up the page there.
		const lifted = drawnRoutes([line('hill', [run([0, 0, 100, 0, 200, 0], [0, 50, 0])])], LIFT);
		const on = nearestOnRoutes(lifted, { x: 100, y: -100 }, 10);
		expect(on).toMatchObject({ page: { x: 100, y: -100 }, ground: { x: 100, y: 0 }, awayM: 0 });
		expect(nearestOnRoutes(lifted, { x: 100, y: 0 }, 10)).toBeUndefined();
	});

	it('is no farther off than any point of any line, whatever the lines and the point', () => {
		const coordinate = fc.integer({ min: -1_000, max: 1_000 });
		const stretch = fc.array(coordinate, { minLength: 4, maxLength: 12 }).map((values) => {
			const even = values.slice(0, values.length - (values.length % 2));
			return run(even);
		});
		const SAMPLES = 20;
		fc.assert(
			fc.property(
				fc.array(stretch, { minLength: 1, maxLength: 4 }),
				coordinate,
				coordinate,
				(runs, x, y) => {
					const drawn = drawnRoutes(
						runs.map((each, k) => line(`r${k}`, [each])),
						0,
					);
					const on = nearestOnRoutes(drawn, { x, y }, Number.POSITIVE_INFINITY);
					expect(on).toBeDefined();
					for (const { points } of runs) {
						for (let k = 0; k + 3 < points.length; k += 2) {
							for (let s = 0; s <= SAMPLES; s++) {
								const t = s / SAMPLES;
								const px = (points[k] ?? 0) + ((points[k + 2] ?? 0) - (points[k] ?? 0)) * t;
								const py = (points[k + 1] ?? 0) + ((points[k + 3] ?? 0) - (points[k + 1] ?? 0)) * t;
								expect(on?.awayM).toBeLessThanOrEqual(Math.hypot(x - px, y - py) + 1e-9);
							}
						}
					}
					// What it gives is the point it says: as far from the point asked as it says.
					expect(Math.hypot(x - (on?.page.x ?? 0), y - (on?.page.y ?? 0))).toBeCloseTo(
						on?.awayM ?? -1,
						9,
					);
				},
			),
		);
	});
});

describe('showing a route', () => {
	const [bent] = drawnRoutes([line('bent', [run([0, 0, 300, 0]), run([300, 0, 300, 400])])], 0);
	if (!bent) throw new Error('the scene draws a route');

	it('has its middle halfway along its line as drawn, across the stretches of it', () => {
		// 700 m in all: halfway is 50 m down the second stretch.
		expect(middleOf(bent)).toEqual({ x: 300, y: 50 });
		const [straight] = drawnRoutes([ALONG], 0);
		expect(straight && middleOf(straight)).toEqual({ x: 500, y: 0 });
		expect(middleOf({ id: 'none', runs: [], widthM: 0, bounds: bent.bounds })).toBeUndefined();
	});

	it('is in view where a point of its line is, and not where only its bounds are', () => {
		expect(showsWithin(bent, { minX: 250, minY: -50, maxX: 350, maxY: 50 })).toBe(true);
		// Inside the bend: within the line's bounds, and no point of the line there.
		expect(showsWithin(bent, { minX: 50, minY: 100, maxX: 250, maxY: 350 })).toBe(false);
		expect(showsWithin(bent, { minX: 900, minY: 900, maxX: 950, maxY: 950 })).toBe(false);
	});
});
