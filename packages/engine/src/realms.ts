// Whose land the surface's tiles are (DATA_MODEL §6 step 6): for every sample of a tile that
// lies near a territory's edge, who holds it, how far that edge is, and how far the nearest
// border is that runs overland. A backend draws a realm's band and a border's line from these
// alone, so both are as crisp as the shore at any magnification. A tile no edge comes near says nothing: deep
// inside a realm nothing of it is drawn.
//
// A tile is worked out from the edges near it and nothing else, and kept while those stand.
import {
	REALMS,
	SURFACE_MARGIN,
	SURFACE_SAMPLES,
	SURFACE_TILE_CELLS,
	type TileRealms,
} from '@map/scene';
import { Fingerprint, hashString } from '@map/shared';
import type { Paths64 } from 'clipper2-ts';
import { regionAt } from './rings';
import { type Heights, tileKey } from './terrain/heightfield';
import type { Polity, Territories } from './territories';

const T = SURFACE_TILE_CELLS;
const S = SURFACE_SAMPLES;
const HALF = 0.5;
const EDGE_VALUES = 4;
/** Holders are numbered in a byte, 0 being no one: a tile tells this many realms apart. */
const MOST_HOLDERS = 255;
/** Bucket indexes fit in 20 bits on any world, so (i, j) packs into one exact number. */
const BUCKET_OFFSET = 2 ** 19;
const BUCKET_STRIDE = 2 ** 20;
const TAG_SEED = 0x51ed270b;

export const REALM_FIELDS = {
	/** Territory edges are sorted into buckets this many cells wide. */
	bucketCells: 32,
} as const;

/** How the realms are shown, as far as it says how much of them a tile must hold. */
export interface RealmView {
	/** The realm colors there are: a polity's color beyond them is none. */
	colors: number;
	/** How far inside its edge a realm's band reaches, in meters. */
	bandM: number;
	/** How wide a border's line is, in meters. */
	lineM: number;
	/** Meters per stored coordinate unit. */
	quantumM: number;
}

/** A tile's realms, with a fingerprint of what they were worked out from. */
export interface RealmTile {
	/** Equal keys mean the same realms. */
	key: string;
	realms: TileRealms;
}

/** The realms of every tile that has any, by the tile's key. */
export type RealmTiles = ReadonlyMap<string, RealmTile>;

const NO_REALMS: RealmTiles = new Map();

/** Results reused between derives. */
export class RealmCache {
	/** Each tile as last looked at, by its key: what it was worked out from, and its realms if it has any. */
	tiles = new Map<string, { inputs: string; tile?: RealmTile }>();
	/** Everything the tiles were last worked out from, and all of them. */
	last?: {
		made: Territories;
		heights: Heights;
		view: string;
		tiles: RealmTiles;
	};
	/** How many tiles were worked out: the rest were kept. */
	worked = 0;
}

function bucketKey(i: number, j: number): number {
	return (i + BUCKET_OFFSET) * BUCKET_STRIDE + j + BUCKET_OFFSET;
}

/**
 * Every territory's edges by place, with a digest of what lies in each bucket: a tile is told
 * from what it was last worked out from by the buckets it reads.
 */
class EdgeBuckets {
	private readonly buckets = new Map<number, number[]>();
	private readonly digests = new Map<number, string>();
	/** The last tile each edge was gathered for: an edge in several buckets is gathered once. */
	private readonly gathered: Int32Array;
	private gathering = 0;

	constructor(
		private readonly made: Territories,
		/** What tells each territory's holder and color from any other's. */
		private readonly tags: Int32Array,
		private readonly bucketM: number,
	) {
		const { edges } = made;
		const count = edges.length / EDGE_VALUES;
		this.gathered = new Int32Array(count);
		for (let e = 0; e < count; e++) {
			const ax = edges[e * EDGE_VALUES] ?? 0;
			const ay = edges[e * EDGE_VALUES + 1] ?? 0;
			const bx = edges[e * EDGE_VALUES + 2] ?? 0;
			const by = edges[e * EDGE_VALUES + 3] ?? 0;
			const fromI = Math.floor(Math.min(ax, bx) / bucketM);
			const toI = Math.floor(Math.max(ax, bx) / bucketM);
			const fromJ = Math.floor(Math.min(ay, by) / bucketM);
			const toJ = Math.floor(Math.max(ay, by) / bucketM);
			for (let j = fromJ; j <= toJ; j++) {
				for (let i = fromI; i <= toI; i++) {
					const key = bucketKey(i, j);
					const held = this.buckets.get(key);
					if (held) held.push(e);
					else this.buckets.set(key, [e]);
				}
			}
		}
	}

	private digestOf(key: number, members: readonly number[]): string {
		let digest = this.digests.get(key);
		if (digest === undefined) {
			const { edges, overland, holder } = this.made;
			const fingerprint = new Fingerprint();
			for (const e of members) {
				const first = e * EDGE_VALUES;
				fingerprint
					.add(edges[first] ?? 0)
					.add(edges[first + 1] ?? 0)
					.add(edges[first + 2] ?? 0)
					.add(edges[first + 3] ?? 0)
					.add(overland[e] ?? 0)
					.add(this.tags[holder[e] ?? 0] ?? 0);
			}
			digest = fingerprint.digest();
			this.digests.set(key, digest);
		}
		return digest;
	}

	/**
	 * The edges in the buckets a rectangle given in meters touches, each once, and a digest of
	 * them: nothing where there are none.
	 */
	near(
		minX: number,
		minY: number,
		maxX: number,
		maxY: number,
	): { edges: number[]; digest: string } | undefined {
		const fromI = Math.floor(minX / this.bucketM);
		const toI = Math.floor(maxX / this.bucketM);
		const fromJ = Math.floor(minY / this.bucketM);
		const toJ = Math.floor(maxY / this.bucketM);
		let found: number[] | undefined;
		let fingerprint: Fingerprint | undefined;
		this.gathering += 1;
		for (let j = fromJ; j <= toJ; j++) {
			for (let i = fromI; i <= toI; i++) {
				const key = bucketKey(i, j);
				const members = this.buckets.get(key);
				if (!members) continue;
				found ??= [];
				fingerprint ??= new Fingerprint();
				fingerprint.add(i).add(j).addString(this.digestOf(key, members));
				for (const e of members) {
					if (this.gathered[e] === this.gathering) continue;
					this.gathered[e] = this.gathering;
					found.push(e);
				}
			}
		}
		return found && fingerprint ? { edges: found, digest: fingerprint.digest() } : undefined;
	}
}

/** How far a tile holds its realms, in cells. */
interface Reach {
	/** Held ground is measured this far from the nearest edge: a band's reach, and a little on. */
	held: number;
	/**
	 * Ground no one holds is measured this far: as far as a line reaches, and a little on.
	 * Every edge this near a sample is measured from it.
	 */
	unheld: number;
	/** Samples a tile's window holds beyond its own, on every side. */
	pad: number;
}

function reachOf({ bandM, lineM }: RealmView, cellM: number): Reach {
	const unheld = Math.max(REALMS.farCells, (lineM * HALF) / cellM + 1);
	const held = Math.max(unheld, bandM / cellM + REALMS.farCells);
	return { held, unheld, pad: Math.ceil(held) + 1 };
}

/**
 * A tile's window. For every sample of it: how far the nearest edge of any territory lies, as
 * far as ground no one holds is measured; and how far the nearest edge lies whose territory's
 * ground the sample is on the side of, which for held ground is its own territory's edge, as far
 * as a band reaches.
 */
interface Window {
	side: number;
	/** Squared distances, in cells. */
	any: Float64Array;
	own: Float64Array;
	/** To the nearest edge that runs overland, of any territory, as far as ground no one holds is measured. */
	border: Float64Array;
	/** The own edges' places among the tile's edges; none where no edge is near. */
	ownEdge: Int32Array;
}

/** The steps from a sample to the eight around it: across and down, pair by pair. */
const AROUND = Int8Array.of(-1, -1, 0, -1, 1, -1, -1, 0, 1, 0, -1, 1, 0, 1, 1, 1);

/**
 * How far every sample of a window lies from the nearest of some edges, given in window
 * samples: ax, ay, bx, by each, with its territory's ground on its left. Within the reach of
 * ground no one holds, every edge is measured. Farther in, on the ground's side, a sample is
 * measured from the edge a sample beside it found nearest, nearer samples first (dead
 * reckoning, after Grevera): along a line of short edges that is the nearest edge or the one
 * beside it, which lies as far to within a few hundredths of a cell. Nothing is measured on
 * the far side of an edge beyond the first reach: out at sea, and on ground no one holds,
 * nothing more is drawn.
 */
function nearestEdges(
	local: Float64Array,
	/** For each edge, 1 where it runs overland. */
	overland: Uint8Array,
	side: number,
	{ unheld, held }: Reach,
): Window {
	const any = new Float64Array(side * side).fill(Number.POSITIVE_INFINITY);
	const own = new Float64Array(side * side).fill(Number.POSITIVE_INFINITY);
	const border = new Float64Array(side * side).fill(Number.POSITIVE_INFINITY);
	const ownEdge = new Int32Array(side * side).fill(-1);
	/** Samples by how far their own edge lies, in whole cells: nearer ones pass their edges on first. */
	const farthest = Math.ceil(held) + 1;
	const waiting: number[][] = Array.from({ length: farthest + 1 }, () => []);
	const count = local.length / EDGE_VALUES;
	for (let c = 0; c < count; c++) {
		const ax = local[c * EDGE_VALUES] ?? 0;
		const ay = local[c * EDGE_VALUES + 1] ?? 0;
		const bx = local[c * EDGE_VALUES + 2] ?? 0;
		const by = local[c * EDGE_VALUES + 3] ?? 0;
		const dx = bx - ax;
		const dy = by - ay;
		const lengthSquared = dx * dx + dy * dy;
		const fromI = Math.max(0, Math.ceil(Math.min(ax, bx) - unheld));
		const toI = Math.min(side - 1, Math.floor(Math.max(ax, bx) + unheld));
		const fromJ = Math.max(0, Math.ceil(Math.min(ay, by) - unheld));
		const toJ = Math.min(side - 1, Math.floor(Math.max(ay, by) + unheld));
		for (let j = fromJ; j <= toJ; j++) {
			for (let i = fromI; i <= toI; i++) {
				const along =
					lengthSquared > 0
						? Math.min(1, Math.max(0, ((i - ax) * dx + (j - ay) * dy) / lengthSquared))
						: 0;
				const offX = i - ax - dx * along;
				const offY = j - ay - dy * along;
				const d = offX * offX + offY * offY;
				const k = j * side + i;
				if (d < (any[k] ?? 0)) any[k] = d;
				if (overland[c] === 1 && d < (border[k] ?? 0)) border[k] = d;
				// The ground lies to the edge's left: where the turn from it to the sample is not to the right.
				if (d < (own[k] ?? 0) && dx * (j - ay) - dy * (i - ax) >= 0) {
					if (ownEdge[k] === -1) waiting[0]?.push(k);
					own[k] = d;
					ownEdge[k] = c;
				}
			}
		}
	}
	// Every sample that found an edge waits by how far that edge lies, to pass it on in turn.
	const seeded = waiting[0] ?? [];
	waiting[0] = [];
	for (const k of seeded) waiting[Math.min(farthest, Math.floor(Math.sqrt(own[k] ?? 0)))]?.push(k);
	for (let cells = 0; cells < farthest; cells++) {
		const turn = waiting[cells] ?? [];
		// A sample that takes a nearer edge within this very turn waits at its end.
		for (let at = 0; at < turn.length; at++) {
			const k = turn[at] ?? 0;
			if (Math.floor(Math.sqrt(own[k] ?? 0)) !== cells) continue;
			const c = ownEdge[k] ?? -1;
			const ax = local[c * EDGE_VALUES] ?? 0;
			const ay = local[c * EDGE_VALUES + 1] ?? 0;
			const dx = (local[c * EDGE_VALUES + 2] ?? 0) - ax;
			const dy = (local[c * EDGE_VALUES + 3] ?? 0) - ay;
			const lengthSquared = dx * dx + dy * dy;
			const i0 = k % side;
			const j0 = (k - i0) / side;
			// The edge lies no nearer a sample beside this one than a step less than it lies here:
			// one that has an edge that near already has nothing to gain.
			const least = Math.max(0, Math.sqrt(own[k] ?? 0) - Math.SQRT2);
			const gains = least * least;
			for (let step = 0; step < AROUND.length; step += 2) {
				const i = i0 + (AROUND[step] ?? 0);
				const j = j0 + (AROUND[step + 1] ?? 0);
				if (i < 0 || j < 0 || i >= side || j >= side) continue;
				const to = j * side + i;
				if ((own[to] ?? 0) <= gains || ownEdge[to] === c) continue;
				if (dx * (j - ay) - dy * (i - ax) < 0) continue;
				const along =
					lengthSquared > 0
						? Math.min(1, Math.max(0, ((i - ax) * dx + (j - ay) * dy) / lengthSquared))
						: 0;
				const offX = i - ax - dx * along;
				const offY = j - ay - dy * along;
				const d = offX * offX + offY * offY;
				if (d >= (own[to] ?? 0)) continue;
				own[to] = d;
				ownEdge[to] = c;
				waiting[Math.min(farthest, Math.floor(Math.sqrt(d)))]?.push(to);
			}
		}
	}
	return { side, any, own, border, ownEdge };
}

/**
 * Who holds each sample of a tile, among the territories whose edges are near it: 0 where no
 * one does, else a territory's place in `near` and one more. One sample is looked up in the
 * outlines themselves; from there every row is walked, a sample at a time, and each edge
 * crossed on the way changes hands.
 */
function holdersOf(
	local: Float64Array,
	/** For each edge, its territory's place in `near`. */
	slots: Int32Array,
	near: readonly Paths64[],
	/** The tile's first sample, in coordinate units. */
	first: { x: number; y: number },
	pad: number,
): Uint8Array {
	const holders = new Uint8Array(S * S);
	const count = local.length / EDGE_VALUES;
	/** For each territory, where a walk along a row changes hands, and where one down the first column does. */
	const alongRows = new Uint8Array(near.length * S * S);
	const downFirst = new Uint8Array(near.length * S);
	for (let c = 0; c < count; c++) {
		const slot = slots[c] ?? 0;
		// Samples of the tile, where the window counts from its own first.
		const ax = (local[c * EDGE_VALUES] ?? 0) - pad;
		const ay = (local[c * EDGE_VALUES + 1] ?? 0) - pad;
		const bx = (local[c * EDGE_VALUES + 2] ?? 0) - pad;
		const by = (local[c * EDGE_VALUES + 3] ?? 0) - pad;
		// An edge counts for the rows from its upper end to just short of its lower, so a row
		// through a corner of an outline is crossed once.
		const fromRow = Math.max(0, Math.ceil(Math.min(ay, by)));
		const toRow = Math.min(S - 1, Math.ceil(Math.max(ay, by)) - 1);
		for (let row = fromRow; row <= toRow; row++) {
			const crossing = ax + ((row - ay) * (bx - ax)) / (by - ay);
			const changes = Math.floor(crossing) + 1;
			const at = (slot * S + row) * S + changes;
			if (crossing >= 0 && changes < S) alongRows[at] = (alongRows[at] ?? 0) ^ 1;
		}
		// Likewise for the first column, from an edge's western end to just short of its eastern.
		if (Math.min(ax, bx) <= 0 && Math.max(ax, bx) > 0) {
			const crossing = ay + ((0 - ax) * (by - ay)) / (bx - ax);
			const changes = Math.floor(crossing) + 1;
			const at = slot * S + changes;
			if (crossing >= 0 && changes < S) downFirst[at] = (downFirst[at] ?? 0) ^ 1;
		}
	}
	for (const [slot, outline] of near.entries()) {
		let atFirst = regionAt(outline, first.x, first.y) !== undefined;
		for (let row = 0; row < S; row++) {
			if (downFirst[slot * S + row]) atFirst = !atFirst;
			let inside = atFirst;
			const from = (slot * S + row) * S;
			for (let column = 0; column < S; column++) {
				if (alongRows[from + column]) inside = !inside;
				if (inside) holders[row * S + column] = slot + 1;
			}
		}
	}
	return holders;
}

/** What a tile is worked out from: every territory, and the color of each. */
interface Realms {
	made: Territories;
	ids: readonly string[];
	outlines: readonly Paths64[];
	/** Each territory's color, by its place among the outlines; 0 for none. */
	colors: Uint8Array;
	buckets: EdgeBuckets;
}

/**
 * One tile's realms, from the edges near it: nothing when no sample of it lies near enough
 * to an edge for anything to be drawn.
 */
function fieldsOf(
	ti: number,
	tj: number,
	candidates: readonly number[],
	{ made, ids, outlines, colors }: Realms,
	reach: Reach,
	cellM: number,
	quantumM: number,
): TileRealms | undefined {
	const { pad } = reach;
	const side = S + pad * 2;
	/** The cell whose center is the window's first sample. */
	const originI = ti * T - SURFACE_MARGIN - pad;
	const originJ = tj * T - SURFACE_MARGIN - pad;
	const local = new Float64Array(candidates.length * EDGE_VALUES);
	/** The territories with an edge near the tile, by their place among all of them. */
	const near: number[] = [];
	const slots = new Int32Array(candidates.length);
	const overland = new Uint8Array(candidates.length);
	for (const [c, e] of candidates.entries()) {
		overland[c] = made.overland[e] ?? 0;
		local[c * EDGE_VALUES] = (made.edges[e * EDGE_VALUES] ?? 0) / cellM - HALF - originI;
		local[c * EDGE_VALUES + 1] = (made.edges[e * EDGE_VALUES + 1] ?? 0) / cellM - HALF - originJ;
		local[c * EDGE_VALUES + 2] = (made.edges[e * EDGE_VALUES + 2] ?? 0) / cellM - HALF - originI;
		local[c * EDGE_VALUES + 3] = (made.edges[e * EDGE_VALUES + 3] ?? 0) / cellM - HALF - originJ;
		const territory = made.holder[e] ?? 0;
		let slot = near.indexOf(territory);
		if (slot < 0) slot = near.push(territory) - 1;
		slots[c] = slot;
	}
	const { any, own, border } = nearestEdges(local, overland, side, reach);
	const first = {
		x: ((originI + pad + HALF) * cellM) / quantumM,
		y: ((originJ + pad + HALF) * cellM) / quantumM,
	};
	const held = holdersOf(
		local,
		slots,
		near.map((territory) => outlines[territory] ?? []),
		first,
		pad,
	);
	const edges = new Float32Array(S * S);
	const toBorder = new Float32Array(S * S);
	const present = new Uint8Array(near.length);
	let shown = false;
	for (let row = 0; row < S; row++) {
		for (let column = 0; column < S; column++) {
			const k = row * S + column;
			const at = (row + pad) * side + column + pad;
			const slot = held[k] ?? 0;
			// Held ground is measured from its own territory's edge; no one's from the nearest.
			const far = Math.sqrt((slot > 0 ? own[at] : any[at]) ?? Number.POSITIVE_INFINITY);
			const line = Math.sqrt(border[at] ?? Number.POSITIVE_INFINITY);
			const kept = slot > 0 ? reach.held : reach.unheld;
			if (slot > 0) present[slot - 1] = 1;
			if (far < kept) shown = true;
			edges[k] = Math.min(far, kept);
			toBorder[k] = line < reach.unheld ? Math.max(0, line - far) : REALMS.noBorderCells;
		}
	}
	if (!shown) return undefined;
	// The tile numbers the realms on it in the order of their ids, whatever others there are.
	const numbered = near
		.map((territory, slot) => ({ territory, slot, id: ids[territory] ?? '' }))
		.filter(({ slot }) => present[slot])
		.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
		.slice(0, MOST_HOLDERS);
	const numberOf = new Uint8Array(near.length + 1);
	for (const [index, { slot }] of numbered.entries()) numberOf[slot + 1] = index + 1;
	const holders = new Uint8Array(S * S);
	for (let k = 0; k < holders.length; k++) holders[k] = numberOf[held[k] ?? 0] ?? 0;
	return {
		holders,
		colors: Uint8Array.from(numbered, ({ territory }) => colors[territory] ?? 0),
		edges,
		toBorder,
	};
}

/** Whether two grounds hold the very same tiles, in the same order. */
function sameTiles(a: Heights, b: Heights): boolean {
	if (a.tiles.size !== b.tiles.size) return false;
	const others = b.tiles.keys();
	for (const key of a.tiles.keys()) if (others.next().value !== key) return false;
	return true;
}

/**
 * The realms of every tile of the ground near a territory's edge. A tile is worked out from
 * the edges in the buckets it reads and the colors of their holders; while those stand it is
 * the very object it was, whatever else changed, and while nothing at all changed so is the
 * whole answer.
 */
export function realmTiles(
	made: Territories,
	polities: readonly Polity[],
	heights: Heights,
	view: RealmView,
	cache: RealmCache,
): RealmTiles {
	if (made.edges.length === 0) {
		cache.tiles.clear();
		cache.last = undefined;
		return NO_REALMS;
	}
	const ids = [...made.outlines.keys()];
	const colorOf = new Map(polities.map(({ id, color }) => [id, color]));
	const colors = Uint8Array.from(ids, (id) => {
		const color = colorOf.get(id) ?? 0;
		return color >= 1 && color <= view.colors ? color : 0;
	});
	const viewReads = JSON.stringify([view, heights.cellM, ids, [...colors]]);
	const { last } = cache;
	// Of the ground only which tiles there are is read, and their order: heights that changed
	// under the same tiles change nothing here.
	if (
		last &&
		last.made === made &&
		last.view === viewReads &&
		(last.heights === heights || sameTiles(last.heights, heights))
	) {
		cache.last = { ...last, heights };
		return last.tiles;
	}
	const { cellM } = heights;
	const reach = reachOf(view, cellM);
	const tags = Int32Array.from(ids, (id, index) => hashString(id, TAG_SEED) ^ (colors[index] ?? 0));
	const realms: Realms = {
		made,
		ids,
		outlines: [...made.outlines.values()],
		colors,
		buckets: new EdgeBuckets(made, tags, REALM_FIELDS.bucketCells * cellM),
	};
	const viewDigest = new Fingerprint().addString(JSON.stringify([view, cellM])).digest();
	/** A tile's window reaches this far beyond the centers of its first and last samples. */
	const spanM = (S - 1 + reach.pad) * cellM;
	const padM = reach.pad * cellM;
	const kept = new Map<string, { inputs: string; tile?: RealmTile }>();
	const tiles = new Map<string, RealmTile>();
	for (const { ti, tj } of heights.tiles.values()) {
		const west = (ti * T - SURFACE_MARGIN + HALF) * cellM;
		const north = (tj * T - SURFACE_MARGIN + HALF) * cellM;
		const near = realms.buckets.near(west - padM, north - padM, west + spanM, north + spanM);
		if (!near) continue;
		const id = tileKey(ti, tj);
		const inputs = new Fingerprint()
			.addString(viewDigest)
			.add(ti)
			.add(tj)
			.addString(near.digest)
			.digest();
		let held = cache.tiles.get(id);
		if (held?.inputs !== inputs) {
			const fields = fieldsOf(ti, tj, near.edges, realms, reach, cellM, view.quantumM);
			cache.worked += 1;
			held = { inputs, ...(fields ? { tile: { key: inputs, realms: fields } } : {}) };
		}
		kept.set(id, held);
		if (held.tile) tiles.set(id, held.tile);
	}
	cache.tiles = kept;
	cache.last = { made, heights, view: viewReads, tiles };
	return tiles;
}
