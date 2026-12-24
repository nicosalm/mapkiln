// A scalar grid anchored to world coordinates: cell (i, j) is centered at
// ((originI + i + 0.5) * cell, (originJ + j + 0.5) * cell), so the same world point always
// falls on the same cell regardless of the grid's extent. That keeps results local.
export interface Grid {
	cell: number;
	originI: number;
	originJ: number;
	width: number;
	height: number;
}

const HALF = 0.5;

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

/** The rows of a grid that rings can set when rasterized onto it: every other row stays empty. */
export function rowsOf(grid: Grid, rings: readonly Float64Array[]): Rows {
	let top = Number.POSITIVE_INFINITY;
	let bottom = Number.NEGATIVE_INFINITY;
	for (const ring of rings) {
		for (let k = 1; k < ring.length; k += 2) {
			top = Math.min(top, ring[k] ?? 0);
			bottom = Math.max(bottom, ring[k] ?? 0);
		}
	}
	if (top > bottom) return { from: 0, to: 0 };
	const from = Math.max(0, Math.ceil(top / grid.cell - HALF) - grid.originJ);
	const to = Math.min(grid.height, Math.ceil(bottom / grid.cell - HALF) - grid.originJ);
	return { from, to: Math.max(from, to) };
}

/** The part of a region's cell values that a window inside it covers. */
export function cropGrid(region: Grid, values: Uint8Array, window: Grid): Uint8Array {
	const out = new Uint8Array(window.width * window.height);
	for (let j = 0; j < window.height; j++) {
		const from =
			(window.originJ - region.originJ + j) * region.width + (window.originI - region.originI);
		out.set(values.subarray(from, from + window.width), j * window.width);
	}
	return out;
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

/**
 * Distance in meters from each cell of the mask to its edge; zero outside it. Half the work of
 * `signedDistance`, for when only the inside matters.
 */
export function depthInside(grid: Grid, mask: Uint8Array): Float64Array {
	const toOutside = squaredDistance(grid, mask, 0);
	for (let k = 0; k < toOutside.length; k++) {
		toOutside[k] = mask[k] === 1 ? (Math.sqrt(toOutside[k] ?? 0) - HALF) * grid.cell : 0;
	}
	return toOutside;
}

/**
 * The largest value within `radius` places of each place along one line of `count` values,
 * `stride` apart from `start`. One pass: `queue` holds the places still able to be the largest,
 * in falling order of value.
 */
function slidingMax(
	values: Float64Array,
	out: Float64Array,
	start: number,
	stride: number,
	count: number,
	radius: number,
	queue: Int32Array,
): void {
	let head = 0;
	let tail = 0;
	for (let at = 0; at < count + radius; at++) {
		if (at < count) {
			const value = values[start + at * stride] ?? 0;
			while (tail > head && (values[start + (queue[tail - 1] ?? 0) * stride] ?? 0) <= value) tail--;
			queue[tail++] = at;
		}
		const place = at - radius;
		if (place < 0) continue;
		while ((queue[head] ?? 0) < place - radius) head++;
		out[start + place * stride] = values[start + (queue[head] ?? 0) * stride] ?? 0;
	}
}

/** The largest value within `radius` cells of each cell, over a square neighborhood. */
export function localMax(grid: Grid, values: Float64Array, radius: number): Float64Array {
	const { width, height } = grid;
	const queue = new Int32Array(Math.max(width, height));
	const rows = new Float64Array(values.length);
	for (let j = 0; j < height; j++) slidingMax(values, rows, j * width, 1, width, radius, queue);
	const out = new Float64Array(values.length);
	for (let i = 0; i < width; i++) slidingMax(rows, out, i, width, height, radius, queue);
	return out;
}

const CELLS_PER_WORD = 4;

/**
 * Two plain multiply-and-mix streams over 32-bit words, for cache keys read in hot loops:
 * `a = imul(a ^ word, primeA)`, `b = imul(b + word, primeB)`, `b ^= b >>> shift`. Quicker
 * than `Fingerprint`, and only a cache key on this machine. Read its values into locals
 * before a loop: the test runner reads an imported binding through a getter, every time.
 */
export const WORD_DIGEST = {
	seedA: 0x811c9dc5,
	seedB: 0x9747b28c,
	primeA: 0x01000193,
	primeB: 0x9e3779b1,
	shift: 15,
} as const;

/**
 * A mask's cells four to a 32-bit word, for reading many at once: its rows must be whole
 * words (see `wholeWords`).
 */
export function maskWords(mask: Uint8Array): Uint32Array {
	return new Uint32Array(mask.buffer, mask.byteOffset, mask.length / CELLS_PER_WORD);
}

/** A width in cells, rounded up to whole words. */
export function wholeWords(cells: number): number {
	return Math.ceil(cells / CELLS_PER_WORD) * CELLS_PER_WORD;
}

const CELL_BITS = 0xff;

/**
 * The bits of a word that hold its cells from a given cell on, and up to a given cell. Built
 * through a view of the cells themselves, so they are right whatever the machine's byte order.
 */
function wordParts(): { from: Uint32Array; upTo: Uint32Array } {
	const cells = new Uint8Array(CELLS_PER_WORD);
	const word = new Uint32Array(cells.buffer);
	const from = new Uint32Array(CELLS_PER_WORD);
	const upTo = new Uint32Array(CELLS_PER_WORD);
	for (let cell = 0; cell < CELLS_PER_WORD; cell++) {
		cells.fill(0).fill(CELL_BITS, cell);
		from[cell] = word[0] ?? 0;
		cells.fill(0).fill(CELL_BITS, 0, cell + 1);
		upTo[cell] = word[0] ?? 0;
	}
	return { from, upTo };
}

const WORD_PARTS = wordParts();

/**
 * What masks hold inside a window of their region, as two numbers that differ when the cells
 * do, and whether any cell there is set. The masks are read where they lie, a word at a time:
 * every tile is digested on every derive, changed or not. Only a cache key on this machine.
 */
export function windowDigest(
	region: Grid,
	masks: readonly Uint32Array[],
	window: Grid,
): { a: number; b: number; any: boolean } {
	const firstColumn = window.originI - region.originI;
	const firstRow = window.originJ - region.originJ;
	const { seedA, seedB, primeA, primeB, shift } = WORD_DIGEST;
	let a: number = seedA;
	let b: number = seedB;
	let any = false;
	for (const mask of masks) {
		for (let j = 0; j < window.height; j++) {
			const first = (firstRow + j) * region.width + firstColumn;
			const last = first + window.width - 1;
			const firstWord = Math.floor(first / CELLS_PER_WORD);
			const lastWord = Math.floor(last / CELLS_PER_WORD);
			for (let w = firstWord; w <= lastWord; w++) {
				let word = mask[w] ?? 0;
				if (w === firstWord) word &= WORD_PARTS.from[first % CELLS_PER_WORD] ?? 0;
				if (w === lastWord) word &= WORD_PARTS.upTo[last % CELLS_PER_WORD] ?? 0;
				if (word !== 0) any = true;
				a = Math.imul(a ^ word, primeA);
				b = Math.imul(b + word, primeB);
				b ^= b >>> shift;
			}
		}
	}
	return { a, b, any };
}

/** A run of a grid's rows: from the first up to, not including, the last. */
export interface Rows {
	from: number;
	to: number;
}

/**
 * A mask on a grid `factor` times coarser: a coarse cell is set where any of its cells is.
 * The grid must be aligned to the coarse cells, and `factor` a multiple of four: cells are
 * read four at a time. Only `rows` are read, where the mask is known to be empty elsewhere.
 */
export function coarsen(
	grid: Grid,
	mask: Uint8Array,
	factor: number,
	rows: Rows = { from: 0, to: grid.height },
): { grid: Grid; mask: Uint8Array } {
	const width = grid.width / factor;
	const height = grid.height / factor;
	const words = new Uint32Array(mask.buffer, mask.byteOffset, mask.length / CELLS_PER_WORD);
	const wordsPerCell = factor / CELLS_PER_WORD;
	const rowWords = grid.width / CELLS_PER_WORD;
	const coarse = new Uint8Array(width * height);
	for (let j = rows.from; j < rows.to; j++) {
		const into = Math.floor(j / factor) * width;
		const row = j * rowWords;
		for (let i = 0; i < width; i++) {
			for (let w = 0; w < wordsPerCell && coarse[into + i] === 0; w++) {
				if (words[row + i * wordsPerCell + w] !== 0) coarse[into + i] = 1;
			}
		}
	}
	return {
		grid: {
			cell: grid.cell * factor,
			originI: grid.originI / factor,
			originJ: grid.originJ / factor,
			width,
			height,
		},
		mask: coarse,
	};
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

/** More cells than any world has across, so that every pair of indexes packs into its own number. */
const PLACE_SPAN = 2 ** 20;

/** Packs a grid position into one number, for use as a key in a set or a map. */
export function placeOf(i: number, j: number): number {
	return (i + PLACE_SPAN / 2) * PLACE_SPAN + j + PLACE_SPAN / 2;
}
