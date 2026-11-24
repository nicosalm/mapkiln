// Marching squares at level 0 over cell-center values. Every segment is oriented with
// positive values (land) on its left, so outer coasts come out counter-clockwise and lake
// shores clockwise: the winding Clipper expects.
import type { Ring } from '@map/scene';
import { cellX, cellY, type Grid } from './grid';

interface Segment {
	from: number;
	to: number;
}

interface EdgePoint {
	x: number;
	y: number;
}

/** Corners of a square, counter-clockwise starting top-left: (i,j) (i,j+1) (i+1,j+1) (i+1,j). */
const CORNER_OFFSETS: readonly (readonly [number, number])[] = [
	[0, 0],
	[0, 1],
	[1, 1],
	[1, 0],
];

/**
 * Square blocks of a grid whose values are known to share a sign: no contour runs inside one,
 * so their cells need not be looked at. Blocks start at the grid's first cell.
 */
export interface UniformBlocks {
	/** Cells along each side of a block: two at least. */
	size: number;
	/** Blocks across the grid. */
	across: number;
	/** Per block, row by row: 1 where every value is above zero, -1 where none is, 0 otherwise. */
	signs: Int8Array;
}

export function contourRings(grid: Grid, values: Float64Array, uniform?: UniformBlocks): Ring[] {
	const { width, height } = grid;
	const verticalBase = width * height;
	const points = new Map<number, EdgePoint>();
	const next = new Map<number, number>();

	const value = (i: number, j: number) => values[j * width + i] ?? 0;

	// Edge between corner a and corner b gets a stable id; its crossing point is interpolated.
	const edgePoint = (ai: number, aj: number, bi: number, bj: number): number => {
		const horizontal = aj === bj;
		const i = Math.min(ai, bi);
		const j = Math.min(aj, bj);
		const id = horizontal ? j * width + i : verticalBase + j * width + i;
		if (!points.has(id)) {
			const va = value(ai, aj);
			const vb = value(bi, bj);
			const t = va / (va - vb);
			const ax = cellX(grid, ai);
			const ay = cellY(grid, aj);
			points.set(id, { x: ax + (cellX(grid, bi) - ax) * t, y: ay + (cellY(grid, bj) - ay) * t });
		}
		return id;
	};

	const segments: Segment[] = [];
	for (let j = 0; j + 1 < height; j++) {
		for (let i = 0; i + 1 < width; i++) {
			if (uniform && i % uniform.size === 0) {
				// A cell reads this row and the next: where both lie in blocks of one sign, every
				// cell of the block but its last, which reaches into the next block, is skipped.
				const column = i / uniform.size;
				const sign = uniform.signs[Math.floor(j / uniform.size) * uniform.across + column];
				const below = uniform.signs[Math.floor((j + 1) / uniform.size) * uniform.across + column];
				if (sign !== 0 && sign === below) {
					i += uniform.size - 2;
					continue;
				}
			}
			const land = value(i, j) > 0;
			if (
				value(i, j + 1) > 0 === land &&
				value(i + 1, j + 1) > 0 === land &&
				value(i + 1, j) > 0 === land
			) {
				continue;
			}
			const corners = CORNER_OFFSETS.map(([di, dj]) => [i + di, j + dj] as const);
			const inside = corners.map(([ci, cj]) => value(ci, cj) > 0);
			const crossings: number[] = [];
			const landIndex: number[] = [];
			for (let k = 0; k < 4; k++) {
				const a = corners[k];
				const b = corners[(k + 1) % 4];
				if (!a || !b || inside[k] === inside[(k + 1) % 4]) continue;
				crossings.push(edgePoint(a[0], a[1], b[0], b[1]));
				landIndex.push(inside[k] ? k : (k + 1) % 4);
			}
			if (crossings.length === 2) {
				segments.push(
					orient(crossings[0] ?? 0, crossings[1] ?? 0, corners[landIndex[0] ?? 0], grid, points),
				);
			} else if (crossings.length === 4) {
				const centerIsLand = corners.reduce((sum, [ci, cj]) => sum + value(ci, cj), 0) > 0;
				// Saddle: isolate the corners that differ from the cell center. Corner k sits
				// between edges k-1 and k; with all four edges crossed, crossing index = edge index.
				for (let k = 0; k < 4; k++) {
					if (inside[k] === centerIsLand) continue;
					const landCorner = inside[k] ? k : (k + 1) % 4;
					segments.push(
						orient(
							crossings[(k + 3) % 4] ?? 0,
							crossings[k] ?? 0,
							corners[landCorner],
							grid,
							points,
						),
					);
				}
			}
		}
	}
	for (const segment of segments) next.set(segment.from, segment.to);
	return chain(next, points);
}

/** Directs a segment so the land corner lies on its left (positive cross product). */
function orient(
	a: number,
	b: number,
	landCorner: readonly [number, number] | undefined,
	grid: Grid,
	points: Map<number, EdgePoint>,
): Segment {
	const pa = points.get(a);
	const pb = points.get(b);
	if (!pa || !pb || !landCorner) return { from: a, to: b };
	const lx = cellX(grid, landCorner[0]) - pa.x;
	const ly = cellY(grid, landCorner[1]) - pa.y;
	const cross = (pb.x - pa.x) * ly - (pb.y - pa.y) * lx;
	return cross > 0 ? { from: a, to: b } : { from: b, to: a };
}

function chain(next: Map<number, number>, points: Map<number, EdgePoint>): Ring[] {
	const rings: Ring[] = [];
	const visited = new Set<number>();
	for (const start of next.keys()) {
		if (visited.has(start)) continue;
		const coords: number[] = [];
		let current: number | undefined = start;
		while (current !== undefined && !visited.has(current)) {
			visited.add(current);
			const p = points.get(current);
			if (p) coords.push(p.x, p.y);
			current = next.get(current);
		}
		if (coords.length >= 6) rings.push(Float64Array.from(coords));
	}
	return rings;
}
