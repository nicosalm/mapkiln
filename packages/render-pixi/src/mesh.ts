// Which corners of a tile's grid its surface is drawn through. Through every corner a tile is
// 8,192 triangles, most of them smaller than a pixel when the map is seen whole, and the GPU
// shades a pixel once for every triangle that touches it. Level ground does not need them. A
// tile is divided into patches, each drawn as coarsely as its own ground allows within a
// leave, and the edge between two patches as finely as the finer of them. Rough ground keeps
// every corner and is cut exactly as a full grid cuts it; what is drawn anywhere else lies
// within the leave of what a full grid would draw there.
//
// An edge on the tile's border is judged by the ground within half a patch on either side of
// it, which the tiles on both sides hold alike in their margins, so the two always draw it
// through the same corners and no gap can open between them.
import { SURFACE_MARGIN, SURFACE_SAMPLES, SURFACE_TILE_CELLS } from '@map/scene';

const T = SURFACE_TILE_CELLS;
const S = SURFACE_SAMPLES;
/** Corners along each side of a tile's grid. */
export const CORNERS = T + 1;
/** Cells along each side of a patch. */
export const PATCH_CELLS = 8;
/** Patches along each side of a tile. */
export const PATCHES = T / PATCH_CELLS;
/** A patch or an edge is drawn through every corner, or every second, fourth or eighth. */
export const STRIDES = [1, 2, 4, 8] as const;
/** The strides above the finest: each has its departure recorded. */
const COARSER = STRIDES.length - 1;
/**
 * Half a patch: as deep as a strip reaches into one, and no farther beyond a tile's border
 * than its margin holds the ground.
 */
const HALF_PATCH = PATCH_CELLS / 2;
const CORNERS_PER_TRIANGLE = 3;
/** With a diagonal across four corners, the ground at their middle lies this share of their twist off. */
const TWIST_SHARE = 1 / 4;
/**
 * Ground held to this share of the leave is drawn within the whole of it: what is drawn and
 * what a full grid draws each lie that far, at most, from the even ground a coarser drawing
 * is measured against.
 */
const HELD_TO = 1 / 2;
/** The sides of a tile, in the order their edges are recorded. */
const NORTH = 0;
const SOUTH = 1;
const WEST = 2;
const EAST = 3;
const SIDES = 4;

/**
 * How far, in meters, a tile's ground departs from coarser drawings of it. Every array holds,
 * for each stride above the finest in turn, the most any corner lies above or below the
 * ground drawn at that stride.
 */
export interface TileRelief {
	/** Per patch, row by row from the north-west. */
	patches: Float32Array;
	/**
	 * Per edge on the tile's border: along its north side from the west, along its south side
	 * likewise, then down its west side and its east side from the north.
	 */
	borders: Float32Array;
}

/**
 * How far a block of ground, a patch long, departs from the block drawn through every
 * `stride`-th corner: from the ground spanned evenly between those corners, and by the twist
 * a diagonal adds to it. `first` is the block's first corner in `heights`; `along` leads from
 * a corner to the next along the block and `across` to the next across it, where it is
 * `depth` cells deep and drawn no coarser than that.
 */
function departure(
	heights: Float32Array,
	first: number,
	along: number,
	across: number,
	depth: number,
	stride: number,
): number {
	const deep = Math.min(stride, depth);
	let most = 0;
	for (let v0 = 0; v0 < depth; v0 += deep) {
		for (let u0 = 0; u0 < PATCH_CELLS; u0 += stride) {
			const at = first + v0 * across + u0 * along;
			const near = heights[at] ?? 0;
			const nearEnd = heights[at + stride * along] ?? 0;
			const far = heights[at + deep * across] ?? 0;
			const farEnd = heights[at + deep * across + stride * along] ?? 0;
			const twist = Math.abs(near - nearEnd - far + farEnd) * TWIST_SHARE;
			for (let v = 0; v <= deep; v++) {
				const share = v / deep;
				const start = near + (far - near) * share;
				const end = nearEnd + (farEnd - nearEnd) * share;
				for (let u = 0; u <= stride; u++) {
					const drawn = start + ((end - start) * u) / stride;
					const off = Math.abs((heights[at + v * across + u * along] ?? 0) - drawn);
					most = Math.max(most, off + twist);
				}
			}
		}
	}
	return most;
}

/**
 * How far the ground beside an edge departs from its drawing at a stride: the rougher of the
 * half patches on either side. `first` is the edge's first corner in `heights`.
 */
function beside(
	heights: Float32Array,
	first: number,
	along: number,
	across: number,
	stride: number,
): number {
	return Math.max(
		departure(heights, first - HALF_PATCH * across, along, across, HALF_PATCH, stride),
		departure(heights, first, along, across, HALF_PATCH, stride),
	);
}

/** The relief of a tile, from its height samples as a surface item carries them. */
export function tileRelief(heights: Float32Array): TileRelief {
	const relief: TileRelief = {
		patches: new Float32Array(PATCHES * PATCHES * COARSER),
		borders: new Float32Array(SIDES * PATCHES * COARSER),
	};
	/** The sample holding the grid's corner (c, r). */
	const sample = (c: number, r: number) => (r + SURFACE_MARGIN) * S + c + SURFACE_MARGIN;
	for (let k = 0; k < COARSER; k++) {
		const stride = STRIDES[k + 1] ?? 1;
		for (let pr = 0; pr < PATCHES; pr++) {
			for (let pc = 0; pc < PATCHES; pc++) {
				relief.patches[(pr * PATCHES + pc) * COARSER + k] = departure(
					heights,
					sample(pc * PATCH_CELLS, pr * PATCH_CELLS),
					1,
					S,
					PATCH_CELLS,
					stride,
				);
			}
		}
		for (let edge = 0; edge < PATCHES; edge++) {
			const from = edge * PATCH_CELLS;
			const border = (side: number) => (side * PATCHES + edge) * COARSER + k;
			relief.borders[border(NORTH)] = beside(heights, sample(from, 0), 1, S, stride);
			relief.borders[border(SOUTH)] = beside(heights, sample(from, T), 1, S, stride);
			relief.borders[border(WEST)] = beside(heights, sample(0, from), S, 1, stride);
			relief.borders[border(EAST)] = beside(heights, sample(T, from), S, 1, stride);
		}
	}
	return relief;
}

/** The coarsest stride whose drawing stays within the tolerance, and no finer than `finest`. */
function strideWithin(
	departures: Float32Array,
	at: number,
	toleranceM: number,
	finest: number,
): number {
	let stride = finest;
	for (let k = 0; k < COARSER; k++) {
		const candidate = STRIDES[k + 1] ?? 1;
		if (candidate > stride && (departures[at * COARSER + k] ?? 0) <= toleranceM) stride = candidate;
	}
	return stride;
}

/** Triangles as they are written out: three corners of the tile's grid each. */
class Triangles {
	/** Room for the most a tile can have: every cell as two. */
	readonly corners = new Uint16Array(T * T * 2 * CORNERS_PER_TRIANGLE);
	count = 0;

	add(a: number, b: number, c: number): void {
		this.corners[this.count++] = a;
		this.corners[this.count++] = b;
		this.corners[this.count++] = c;
	}

	/** Puts the triangles written since `from` in the opposite order. */
	reverseFrom(from: number): void {
		let low = from;
		let high = this.count - CORNERS_PER_TRIANGLE;
		for (; low < high; low += CORNERS_PER_TRIANGLE, high -= CORNERS_PER_TRIANGLE) {
			for (let k = 0; k < CORNERS_PER_TRIANGLE; k++) {
				const kept = this.corners[low + k] ?? 0;
				this.corners[low + k] = this.corners[high + k] ?? 0;
				this.corners[high + k] = kept;
			}
		}
	}
}

/** One side of a patch: where its outer edge and the matching side of its inner block lie. */
interface Side {
	/** The corner `t` cells along the patch's edge, from the north or the west. */
	outer(t: number): number;
	/** The corner `t` cells along the patch on the inner block's side. */
	inner(t: number): number;
	/** The stride the edge is drawn at. */
	stride: number;
	/** Where the block's side begins and ends, in cells along the patch. */
	from: number;
	to: number;
	/** Whether the block lies to the left of the edge as `t` grows: every triangle is wound alike. */
	blockOnLeft: boolean;
	/**
	 * Whether, past a line from the edge at `edge` to the block at `inner`, the strip's next
	 * triangle lies north of the one before it.
	 */
	northward(edge: number, inner: number): boolean;
}

const never = () => false;

/**
 * The strip between a patch's edge and its inner block: triangles fanned between the corners
 * the edge is drawn through and those along the block's side, taken in step from one end to
 * the other. Where that leads north they are written in the opposite order, so that along
 * any column they still come north to south.
 */
function strip(out: Triangles, side: Side, own: number): void {
	let edge = 0;
	let inner = side.from;
	let run = out.count;
	while (edge < PATCH_CELLS || inner < side.to) {
		const alongEdge = inner >= side.to || (edge < PATCH_CELLS && edge + side.stride <= inner + own);
		if (alongEdge) {
			const from = side.outer(edge);
			const to = side.outer(edge + side.stride);
			if (side.blockOnLeft) out.add(to, from, side.inner(inner));
			else out.add(from, to, side.inner(inner));
			edge += side.stride;
		} else {
			const from = side.inner(inner);
			const to = side.inner(inner + own);
			if (side.blockOnLeft) out.add(from, to, side.outer(edge));
			else out.add(to, from, side.outer(edge));
			inner += own;
		}
		if (side.northward(edge, inner)) continue;
		out.reverseFrom(run);
		run = out.count;
	}
	out.reverseFrom(run);
}

/**
 * A patch drawn at its own stride inside and at each edge's stride along that edge. Its
 * inner block is a plain grid, cut as a full grid cuts it, and reaches every side whose edge
 * is drawn as the patch is; from any other side it stands a step back (half the patch at
 * most, where it may be no more than a line or the patch's middle corner), joined to the
 * edge by a strip. Triangles come north to south along any column, so nearer ground still
 * draws over farther.
 */
function patch(
	out: Triangles,
	pc: number,
	pr: number,
	own: number,
	edges: { north: number; east: number; south: number; west: number },
): void {
	const c0 = pc * PATCH_CELLS;
	const r0 = pr * PATCH_CELLS;
	const corner = (u: number, v: number) => (r0 + v) * CORNERS + c0 + u;
	const { north, east, south, west } = edges;
	const plain = north === own && east === own && south === own && west === own;
	// A strip beside a side the block reaches ends on that side, at a corner its edge is drawn
	// through. The coarsest patch has no such corner short of its own, so unless it is plain
	// the block stands back from every side of it.
	const reaches = (edge: number) => plain || (edge === own && own <= HALF_PATCH);
	const back = Math.min(own, HALF_PATCH);
	const top = reaches(north) ? 0 : back;
	const left = reaches(west) ? 0 : back;
	const bottom = PATCH_CELLS - (reaches(south) ? 0 : back);
	const right = PATCH_CELLS - (reaches(east) ? 0 : back);
	if (top > 0) {
		strip(
			out,
			{
				outer: (t) => corner(t, 0),
				inner: (t) => corner(t, top),
				stride: north,
				from: left,
				to: right,
				blockOnLeft: false,
				northward: (edge, inner) => edge < inner,
			},
			own,
		);
	}
	if (left > 0) {
		strip(
			out,
			{
				outer: (t) => corner(0, t),
				inner: (t) => corner(left, t),
				stride: west,
				from: top,
				to: bottom,
				blockOnLeft: true,
				northward: never,
			},
			own,
		);
	}
	for (let v = top; v + own <= bottom; v += own) {
		for (let u = left; u + own <= right; u += own) {
			out.add(corner(u, v), corner(u + own, v), corner(u, v + own));
			out.add(corner(u + own, v), corner(u + own, v + own), corner(u, v + own));
		}
	}
	if (right < PATCH_CELLS) {
		strip(
			out,
			{
				outer: (t) => corner(PATCH_CELLS, t),
				inner: (t) => corner(right, t),
				stride: east,
				from: top,
				to: bottom,
				blockOnLeft: false,
				northward: never,
			},
			own,
		);
	}
	if (bottom < PATCH_CELLS) {
		strip(
			out,
			{
				outer: (t) => corner(t, PATCH_CELLS),
				inner: (t) => corner(t, bottom),
				stride: south,
				from: left,
				to: right,
				blockOnLeft: true,
				northward: (edge, inner) => inner < edge,
			},
			own,
		);
	}
}

const scratch = new Triangles();
/** The stride of each patch of the tile being drawn, row by row from the north-west. */
const strides = new Uint8Array(PATCHES * PATCHES);

/**
 * The triangles a tile is drawn with, as corners of its grid (`r * CORNERS + c`): every patch
 * as coarse as keeps the ground within `withinM` meters of where a full grid draws it, and
 * none finer than every `finest`-th corner.
 */
export function meshIndices(relief: TileRelief, withinM: number, finest: number): Uint16Array {
	const toleranceM = withinM * HELD_TO;
	for (let p = 0; p < strides.length; p++) {
		strides[p] = strideWithin(relief.patches, p, toleranceM, finest);
	}
	const own = (pc: number, pr: number) => strides[pr * PATCHES + pc] ?? finest;
	const border = (side: number, edge: number) =>
		strideWithin(relief.borders, side * PATCHES + edge, toleranceM, finest);
	const last = PATCHES - 1;
	scratch.count = 0;
	for (let pr = 0; pr < PATCHES; pr++) {
		for (let pc = 0; pc < PATCHES; pc++) {
			const stride = own(pc, pr);
			patch(scratch, pc, pr, stride, {
				north: pr === 0 ? border(NORTH, pc) : Math.min(stride, own(pc, pr - 1)),
				south: pr === last ? border(SOUTH, pc) : Math.min(stride, own(pc, pr + 1)),
				west: pc === 0 ? border(WEST, pr) : Math.min(stride, own(pc - 1, pr)),
				east: pc === last ? border(EAST, pr) : Math.min(stride, own(pc + 1, pr)),
			});
		}
	}
	return scratch.corners.slice(0, scratch.count);
}
