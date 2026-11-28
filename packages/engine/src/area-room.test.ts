import type { Path64 } from 'clipper2-ts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type AreaShape, corridorOf, depthAt, pointOf, type Room, roomOf } from './area-room';
import { ringEdges } from './ring-edges';

const QUANTUM_M = 10;
const CELL_M = 1_000;
const LEVEL = { ux: 1, uy: 0 };

/** A rectangle's ring in world units, from bounds given in meters. */
function rectangle(minX: number, minY: number, maxX: number, maxY: number): Path64 {
	return [
		{ x: minX / QUANTUM_M, y: minY / QUANTUM_M },
		{ x: maxX / QUANTUM_M, y: minY / QUANTUM_M },
		{ x: maxX / QUANTUM_M, y: maxY / QUANTUM_M },
		{ x: minX / QUANTUM_M, y: maxY / QUANTUM_M },
	];
}

function shape(rings: Path64[], extra: Partial<AreaShape> = {}): AreaShape {
	const xs = rings.flatMap((ring) => ring.map(({ x }) => x * QUANTUM_M));
	const ys = rings.flatMap((ring) => ring.map(({ y }) => y * QUANTUM_M));
	return {
		key: 'test',
		rings,
		bounds: {
			minX: Math.min(...xs),
			minY: Math.min(...ys),
			maxX: Math.max(...xs),
			maxY: Math.max(...ys),
		},
		...extra,
	};
}

/** Each cell's squared distance in cells to the nearest cell outside, by looking at every cell. */
function bruteSquared(room: Room): number[] {
	const { columns, rows, depth } = room;
	const outside: [number, number][] = [];
	for (let j = 0; j < rows; j++) {
		for (let i = 0; i < columns; i++)
			if (!((depth[j * columns + i] ?? 0) > 0)) outside.push([i, j]);
	}
	return Array.from({ length: columns * rows }, (_, k) => {
		if (!((depth[k] ?? 0) > 0)) return 0;
		const i = k % columns;
		const j = Math.floor(k / columns);
		return Math.min(...outside.map(([oi, oj]) => (oi - i) ** 2 + (oj - j) ** 2));
	});
}

describe('the room in an area', () => {
	it('knows how far inside a rectangle each cell lies, to within a cell', () => {
		const room = roomOf(shape([rectangle(0, 0, 40_000, 20_000)]), QUANTUM_M, CELL_M);
		// The middle lies half the rectangle's shorter side from its nearest edge.
		expect(Math.abs(depthAt(room, 20_000, 10_000) - 10_000)).toBeLessThanOrEqual(CELL_M);
		expect(Math.abs(room.deepestM - 10_000)).toBeLessThanOrEqual(CELL_M);
		expect(depthAt(room, 60_000, 10_000)).toBe(0);
		expect(depthAt(room, 20_000, -5_000)).toBe(0);
		expect(Math.abs(room.areaM2 - 40_000 * 20_000)).toBeLessThanOrEqual(
			2 * (40_000 + 20_000) * CELL_M,
		);
	});

	it('leaves out a hole, by the even-odd rule', () => {
		const room = roomOf(
			shape([rectangle(0, 0, 40_000, 40_000), rectangle(15_000, 15_000, 25_000, 25_000)]),
			QUANTUM_M,
			CELL_M,
		);
		expect(depthAt(room, 20_000, 20_000)).toBe(0);
		expect(depthAt(room, 5_000, 20_000)).toBeGreaterThan(0);
	});

	it('takes water within a round off the land round it, for a sea', () => {
		const land = rectangle(-50_000, -50_000, 0, 50_000);
		const room = roomOf(
			shape([land], {
				outside: true,
				round: { x: 0, y: 0, radiusM: 30_000 },
				bounds: { minX: -30_000, minY: -30_000, maxX: 30_000, maxY: 30_000 },
			}),
			QUANTUM_M,
			CELL_M,
		);
		expect(depthAt(room, -10_000, 0)).toBe(0);
		expect(depthAt(room, 15_000, 0)).toBeGreaterThan(0);
		expect(depthAt(room, 15_000, 28_000)).toBe(0);
		// About half the round is water.
		const half = (Math.PI * 30_000 * 30_000) / 2;
		expect(Math.abs(room.areaM2 - half) / half).toBeLessThan(0.1);
	});

	it('measures every cell exactly as a look at every cell does', () => {
		const box = fc
			.tuple(
				fc.integer({ min: 0, max: 30 }),
				fc.integer({ min: 0, max: 30 }),
				fc.integer({ min: 2, max: 25 }),
				fc.integer({ min: 2, max: 25 }),
			)
			.map(([x, y, w, h]) =>
				rectangle(x * CELL_M, y * CELL_M, (x + w) * CELL_M + 300, (y + h) * CELL_M + 700),
			);
		fc.assert(
			fc.property(fc.array(box, { minLength: 1, maxLength: 4 }), (rings) => {
				const room = roomOf(shape(rings), QUANTUM_M, CELL_M);
				const brute = bruteSquared(room);
				room.depth.forEach((depth, k) => {
					const expected = Math.max(0, (Math.sqrt(brute[k] ?? 0) - 0.5) * CELL_M);
					expect(depth).toBe(depth > 0 ? expected : 0);
				});
			}),
			{ numRuns: 60 },
		);
	});
});

describe('a corridor through a room', () => {
	const NEED_M = 3_000;

	it('runs the length of a rectangle along its middle, short of its ends by the room needed', () => {
		const room = roomOf(shape([rectangle(0, 0, 60_000, 12_000)]), QUANTUM_M, CELL_M);
		const corridor = corridorOf(room, NEED_M, { x: 30_000, y: 6_000 }, LEVEL);
		if (!corridor) throw new Error('no corridor');
		const lengthM = (corridor.lo.length - 1) * corridor.stepM;
		expect(Math.abs(lengthM - (60_000 - 2 * NEED_M))).toBeLessThanOrEqual(2 * CELL_M);
		// Its room runs about the rectangle's middle, as far either side as it leaves.
		const k = Math.floor(corridor.lo.length / 2);
		const middle = pointOf(corridor, corridor.fromU + k * corridor.stepM, 0);
		expect(middle.y).toBe(6_000);
		expect(Math.abs((corridor.lo[k] ?? 0) + (corridor.hi[k] ?? 0))).toBeLessThanOrEqual(CELL_M);
	});

	it('starts from the room nearest the point it is asked from, and keeps to the run it began in', () => {
		// Two strips joined at their west ends, like a U on its side.
		const room = roomOf(
			shape([
				[
					{ x: 0, y: 0 },
					{ x: 6_000, y: 0 },
					{ x: 6_000, y: 1_000 },
					{ x: 1_000, y: 1_000 },
					{ x: 1_000, y: 2_000 },
					{ x: 6_000, y: 2_000 },
					{ x: 6_000, y: 3_000 },
					{ x: 0, y: 3_000 },
				],
			]),
			QUANTUM_M,
			CELL_M,
		);
		const north = corridorOf(room, NEED_M, { x: 40_000, y: 5_000 }, LEVEL);
		const south = corridorOf(room, NEED_M, { x: 40_000, y: 25_000 }, LEVEL);
		if (!north || !south) throw new Error('no corridor');
		const at = (corridor: typeof north, k: number) =>
			pointOf(
				corridor,
				corridor.fromU + k * corridor.stepM,
				(corridor.lo[k] ?? 0) / 2 + (corridor.hi[k] ?? 0) / 2,
			);
		const last = north.lo.length - 1;
		expect(at(north, last).y).toBeLessThan(10_000);
		expect(at(south, south.lo.length - 1).y).toBeGreaterThan(20_000);
	});

	it('is nothing where no cell is deep enough', () => {
		const room = roomOf(shape([rectangle(0, 0, 60_000, 4_000)]), QUANTUM_M, CELL_M);
		expect(corridorOf(room, NEED_M, { x: 30_000, y: 2_000 }, LEVEL)).toBeUndefined();
	});
});

describe('the edges of a ring meeting a box', () => {
	it('are those a read of every edge finds, in the ring’s order, whether the ring keeps a grid or not', () => {
		const point = fc.record({
			x: fc.integer({ min: -2_000, max: 2_000 }),
			y: fc.integer({ min: -2_000, max: 2_000 }),
		});
		fc.assert(
			fc.property(
				fc.array(point, { minLength: 3, maxLength: 200 }),
				fc.tuple(point, point),
				(path, [a, b]) => {
					const box = {
						left: Math.min(a.x, b.x),
						top: Math.min(a.y, b.y),
						right: Math.max(a.x, b.x),
						bottom: Math.max(a.y, b.y),
					};
					const xs = path.map(({ x }) => x);
					const ys = path.map(({ y }) => y);
					const bounds = {
						left: Math.min(...xs),
						top: Math.min(...ys),
						right: Math.max(...xs),
						bottom: Math.max(...ys),
					};
					const met: string[] = [];
					ringEdges(path, bounds).eachMeeting(box, (p, q) =>
						met.push(`${p.x},${p.y}>${q.x},${q.y}`),
					);
					const expected: string[] = [];
					let p = path[path.length - 1];
					for (const q of path) {
						if (
							p &&
							Math.max(p.x, q.x) >= box.left &&
							Math.min(p.x, q.x) <= box.right &&
							Math.max(p.y, q.y) >= box.top &&
							Math.min(p.y, q.y) <= box.bottom
						) {
							expected.push(`${p.x},${p.y}>${q.x},${q.y}`);
						}
						p = q;
					}
					expect(met).toEqual(expected);
				},
			),
			{ numRuns: 300 },
		);
	});
});
