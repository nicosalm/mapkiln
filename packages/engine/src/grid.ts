// A scalar grid anchored to world coordinates: cell (i, j) is centered at
// ((originI + i + 0.5) * cell, (originJ + j + 0.5) * cell), so the same world point always
// falls on the same cell regardless of the grid's extent. That keeps results local.
import type { Bounds } from '@map/scene';

export interface Grid {
	cell: number;
	originI: number;
	originJ: number;
	width: number;
	height: number;
}

const HALF = 0.5;

export function gridCovering(bounds: Bounds, cell: number, margin: number): Grid {
	const originI = Math.floor((bounds.minX - margin) / cell);
	const originJ = Math.floor((bounds.minY - margin) / cell);
	const endI = Math.ceil((bounds.maxX + margin) / cell);
	const endJ = Math.ceil((bounds.maxY + margin) / cell);
	return { cell, originI, originJ, width: endI - originI, height: endJ - originJ };
}

export function cellX(grid: Grid, i: number): number {
	return (grid.originI + i + HALF) * grid.cell;
}

export function cellY(grid: Grid, j: number): number {
	return (grid.originJ + j + HALF) * grid.cell;
}

/** Scanline rasterization (even-odd) of closed rings, sampled at cell centers. */
export function rasterize(grid: Grid, rings: readonly Float64Array[]): Uint8Array {
	const mask = new Uint8Array(grid.width * grid.height);
	const rows: number[][] = Array.from({ length: grid.height }, () => []);
	for (const ring of rings) {
		const n = ring.length / 2;
		for (let k = 0; k < n; k++) {
			const ax = ring[k * 2] ?? 0;
			const ay = ring[k * 2 + 1] ?? 0;
			const bx = ring[((k + 1) % n) * 2] ?? 0;
			const by = ring[((k + 1) % n) * 2 + 1] ?? 0;
			if (ay === by) continue;
			const top = Math.min(ay, by);
			const bottom = Math.max(ay, by);
			const firstRow = Math.max(0, Math.ceil(top / grid.cell - HALF) - grid.originJ);
			const lastRow = Math.min(
				grid.height - 1,
				Math.ceil(bottom / grid.cell - HALF) - grid.originJ - 1,
			);
			for (let j = firstRow; j <= lastRow; j++) {
				const y = cellY(grid, j);
				rows[j]?.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
			}
		}
	}
	rows.forEach((crossings, j) => {
		crossings.sort((a, b) => a - b);
		for (let k = 0; k + 1 < crossings.length; k += 2) {
			const from = Math.max(0, Math.ceil((crossings[k] ?? 0) / grid.cell - HALF) - grid.originI);
			const to = Math.min(
				grid.width - 1,
				Math.ceil((crossings[k + 1] ?? 0) / grid.cell - HALF) - grid.originI - 1,
			);
			for (let i = from; i <= to; i++) mask[j * grid.width + i] = 1;
		}
	});
	return mask;
}

const INFINITE = 1e20;

/** Felzenszwalb–Huttenlocher 1D squared distance transform, in place on `f` (stride-aware). */
function transform1d(
	f: Float64Array,
	offset: number,
	stride: number,
	n: number,
	buffers: Buffers,
): void {
	const { d, v, z } = buffers;
	for (let q = 0; q < n; q++) d[q] = f[offset + q * stride] ?? INFINITE;
	const intersect = (q: number, r: number) =>
		((d[q] ?? 0) + q * q - ((d[r] ?? 0) + r * r)) / (2 * q - 2 * r);
	let k = 0;
	v[0] = 0;
	z[0] = -INFINITE;
	z[1] = INFINITE;
	for (let q = 1; q < n; q++) {
		let s = intersect(q, v[k] ?? 0);
		while (s <= (z[k] ?? 0)) {
			k--;
			s = intersect(q, v[k] ?? 0);
		}
		k++;
		v[k] = q;
		z[k] = s;
		z[k + 1] = INFINITE;
	}
	k = 0;
	for (let q = 0; q < n; q++) {
		while ((z[k + 1] ?? 0) < q) k++;
		const r = v[k] ?? 0;
		f[offset + q * stride] = (q - r) * (q - r) + (d[r] ?? 0);
	}
}

interface Buffers {
	d: Float64Array;
	v: Int32Array;
	z: Float64Array;
}

/** Squared Euclidean distance (in cells) from every cell to the nearest cell where `isSeed` holds. */
function squaredDistance(grid: Grid, mask: Uint8Array, seedValue: number): Float64Array {
	const { width, height } = grid;
	const f = new Float64Array(width * height);
	for (let k = 0; k < f.length; k++) f[k] = mask[k] === seedValue ? 0 : INFINITE;
	const size = Math.max(width, height);
	const buffers: Buffers = {
		d: new Float64Array(size),
		v: new Int32Array(size),
		z: new Float64Array(size + 1),
	};
	for (let i = 0; i < width; i++) transform1d(f, i, width, height, buffers);
	for (let j = 0; j < height; j++) transform1d(f, j * width, 1, width, buffers);
	return f;
}

/** Signed distance in meters: positive inside the mask, negative outside, about zero on the edge. */
export function signedDistance(grid: Grid, mask: Uint8Array): Float64Array {
	const toOutside = squaredDistance(grid, mask, 0);
	const toInside = squaredDistance(grid, mask, 1);
	const out = new Float64Array(mask.length);
	for (let k = 0; k < out.length; k++) {
		out[k] =
			mask[k] === 1
				? (Math.sqrt(toOutside[k] ?? 0) - HALF) * grid.cell
				: -(Math.sqrt(toInside[k] ?? 0) - HALF) * grid.cell;
	}
	return out;
}

/** Bilinear sample of cell-center values at a world point; edges clamp to the nearest cell. */
export function sampleGrid(grid: Grid, values: Float64Array, x: number, y: number): number {
	const gx = Math.min(grid.width - 1, Math.max(0, x / grid.cell - HALF - grid.originI));
	const gy = Math.min(grid.height - 1, Math.max(0, y / grid.cell - HALF - grid.originJ));
	const i = Math.min(grid.width - 2, Math.floor(gx));
	const j = Math.min(grid.height - 2, Math.floor(gy));
	const fx = gx - i;
	const fy = gy - j;
	const at = (di: number, dj: number) => values[(j + dj) * grid.width + i + di] ?? 0;
	return (
		(at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy
	);
}
