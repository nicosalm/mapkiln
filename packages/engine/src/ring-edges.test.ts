import { getBounds, type Path64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contains, EDGE_GRID, nearestOn, ringEdges } from './ring-edges';

const FULL_TURN = Math.PI * 2;
const SPAN = 12_000;

/** A ring through one point on each of evenly turned rays from a center: it never crosses itself. */
function star(radii: readonly number[], stretch = 1): Path64 {
	return radii.map((radius, k) => {
		const angle = (k / radii.length) * FULL_TURN;
		return {
			x: Math.round(Math.cos(angle) * radius * stretch),
			y: Math.round(Math.sin(angle) * radius),
		};
	});
}

/** Rings with enough edges to be kept in a grid: round or ragged, wide or a sliver. */
const manyEdged = fc
	.record({
		radii: fc.array(fc.integer({ min: 500, max: 10_000 }), {
			minLength: EDGE_GRID.fromEdges,
			maxLength: 320,
		}),
		stretch: fc.constantFrom(1, 0.02, 40),
	})
	.map(({ radii, stretch }) => star(radii, stretch));
const coordinate = fc.integer({ min: -SPAN, max: SPAN });
const points = fc.array(fc.tuple(coordinate, coordinate), { minLength: 1, maxLength: 40 });

describe('a ring’s edges, looked up by place', () => {
	it('reads a ring of few edges whole, and one of many from a grid', () => {
		const square: Path64 = [
			{ x: 0, y: 0 },
			{ x: 10, y: 0 },
			{ x: 10, y: 10 },
			{ x: 0, y: 10 },
		];
		const edges = ringEdges(square, getBounds(square));
		expect(edges.contains(5, 5)).toBe(true);
		expect(edges.contains(15, 5)).toBe(false);
		expect(edges.nearest(15, 5, 100)).toEqual({ x: 10, y: 5, distance: 5 });
		const round = star(Array.from({ length: 200 }, () => 1_000));
		const gridded = ringEdges(round, getBounds(round));
		expect(gridded.contains(0, 0)).toBe(true);
		expect(gridded.contains(2_000, 0)).toBe(false);
		expect(gridded.nearest(2_000, 0, 5_000)).toEqual({ x: 1_000, y: 0, distance: 1_000 });
	});

	it('says a point is inside exactly when reading every edge says so', () => {
		fc.assert(
			fc.property(manyEdged, points, (path, asked) => {
				const edges = ringEdges(path, getBounds(path));
				for (const [x, y] of asked) expect(edges.contains(x, y)).toBe(contains(path, x, y));
				// On the ring itself the two agree too, whichever way they say it.
				for (const { x, y } of path.slice(0, 8)) {
					expect(edges.contains(x, y)).toBe(contains(path, x, y));
				}
			}),
		);
	});

	it('finds an edge exactly as near as reading every edge finds, on the ring', () => {
		fc.assert(
			fc.property(
				manyEdged,
				points,
				fc.integer({ min: 0, max: SPAN * 2 }),
				(path, asked, within) => {
					const edges = ringEdges(path, getBounds(path));
					for (const [x, y] of asked) {
						const whole = nearestOn(path, x, y, within);
						const found = edges.nearest(x, y, within);
						expect(found?.distance).toBe(whole?.distance);
						if (!found) continue;
						expect(found.distance).toBeLessThanOrEqual(within);
						expect(Math.round(Math.hypot(found.x - x, found.y - y))).toBe(found.distance);
						expect(nearestOn(path, found.x, found.y, 1)?.distance).toBe(0);
					}
				},
			),
		);
	});

	it('finds only an edge nearer than one already found, when told how near that is', () => {
		fc.assert(
			fc.property(manyEdged, points, (path, asked) => {
				const edges = ringEdges(path, getBounds(path));
				for (const [x, y] of asked) {
					const nearest = edges.nearest(x, y, SPAN * 4);
					if (!nearest) throw new Error('every point is within reach of the ring');
					expect(edges.nearest(x, y, SPAN * 4, nearest.distance)).toBeUndefined();
					expect(nearestOn(path, x, y, SPAN * 4, nearest.distance)).toBeUndefined();
					expect(edges.nearest(x, y, SPAN * 4, nearest.distance + 1)?.distance).toBe(
						nearest.distance,
					);
				}
			}),
		);
	});

	it('says an edge meets a box exactly when one is found there', () => {
		const side = fc.integer({ min: 0, max: SPAN });
		fc.assert(
			fc.property(manyEdged, coordinate, coordinate, side, side, (path, x, y, width, height) => {
				const box = { left: x, top: y, right: x + width, bottom: y + height };
				const few = path.slice(0, EDGE_GRID.fromEdges - 1);
				for (const ring of [path, few]) {
					const edges = ringEdges(ring, getBounds(ring));
					let found = 0;
					edges.eachMeeting(box, () => {
						found += 1;
					});
					expect(edges.meets(box)).toBe(found > 0);
				}
			}),
		);
	});

	it('finds nothing beyond the distance asked for', () => {
		const round = star(Array.from({ length: 200 }, () => 1_000));
		const edges = ringEdges(round, getBounds(round));
		expect(edges.nearest(3_000, 0, 1_999)).toBeUndefined();
		expect(edges.nearest(3_000, 0, 2_000)?.distance).toBe(2_000);
		expect(edges.nearest(0, 0, 900)).toBeUndefined();
	});
});
