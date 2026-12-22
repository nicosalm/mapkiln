// Watercourses (DATA_MODEL §6, step 3), inferred after mapgen4. Wind carries humidity in from
// the sea; the land wrings rain out of it; rain runs downhill and gathers; a watercourse is
// drawn wherever enough of it has, and a dry valley leads down to each. Nothing here is drawn
// by hand: shape the land and set the weather, and the rivers follow.
//
// All of it runs on the sea floor's coarse grid over the whole region, one node to a cell. It
// is recomputed whole when the ground or the weather changes.
import type { ClimateGenerator, WatercourseGenerator } from '@map/packs';
import { type Bounds, MOUTH, SURFACE_TILE_CELLS } from '@map/scene';
import { cosSin, Fingerprint, hash2, hashString, noise3, toUnit } from '@map/shared';
import { distance, type WorldFrame } from '../geometry';
import { depthInside } from '../grid';
import { clamp01, smoothstep } from '../math';
import { latitudeAt, rainBeltAt } from './climate';
import { groundReader, type Heights, type HeightTile } from './heightfield';
import { MarshCache, marshWater } from './marsh';
import { type Moisture, moistureField, moisturePatches, PatchCache } from './moisture';

const T = SURFACE_TILE_CELLS;
const HALF = 0.5;
const DEGREES_PER_TURN = 360;
const FULL_TURN = Math.PI * 2;
const NONE = -1;
/** A node's neighbors: the eight cells around its own, as steps across and down, in the order they are visited. */
const NEIGHBOR_DI = Int8Array.of(-1, 0, 1, -1, 1, -1, 0, 1);
const NEIGHBOR_DJ = Int8Array.of(-1, -1, -1, 0, 0, 1, 1, 1);
const NEIGHBOR_COUNT = NEIGHBOR_DI.length;
/**
 * Widths are kept to this many steps a millimeter, and a valley's depth to this many steps in
 * all, so a little more or less rain far upstream does not change every stretch downstream by
 * a hair, and with it every tile the course crosses.
 */
const WIDTH_STEPS_PER_MM = 50;
const VALLEY_STEPS = 16;
/**
 * A course is drawn through its nodes after each is eased toward its neighbors up and down
 * the course, this many times over: its own place counts this much, each neighbor's once.
 */
const OWN_WEIGHT = 2;
const EASINGS = 2;
const MEANDER_Z = 64.9;
/** The two axes of the swing read the noise this far apart, so they are unrelated. */
const MEANDER_AXIS_OFFSET = 23.7;
/** The lie of the land water is routed by swells broadly and, in this share, more finely. */
const LIE_FINER_SHARE = 0.45;
const LIE_FINER_WAVELENGTH = 0.4;
const LIE_Z = 38.2;
const WIDTH_Z = 91.6;
/** What scales `bow` so that it peaks at one. */
const BOW_PEAK = 16;
/** A course leaves a node toward the cell before, beside or after its own, on each axis. */
const WAYS_ACROSS = 3;
/** Looking for the valley floor beside a course, the ground is read at this many places to either side. */
const SEEK_STEPS = 2;
/**
 * A course runs on into the water it reaches until its end lies this many cells clear of
 * where its mouth is drawn, so the end never shows.
 */
const MOUTH_CLEAR_CELLS = 1;
/**
 * Reading the ground at a point takes in the cells around it, and a mouth is found by reading
 * a cell to either side: this many cells beyond a course's farthest reach are read at most.
 */
const READ_MARGIN_CELLS = 3;

/**
 * A watercourse as derived, from the head of its valley to its mouth. Values are per point,
 * in meters.
 */
export interface Watercourse {
	/** x, y pairs. */
	course: Float64Array;
	/** Half the water's width; zero along the dry valley above its source. */
	halves: Float64Array;
	/** The water's level: it never rises downstream. */
	levels: Float64Array;
	/** How far below their tops the banks hold the water. */
	beds: Float64Array;
	/** How far the land falls to the course across its valley. */
	drops: Float64Array;
	/** Water a marsh holds, a pond or a channel of it: a style may draw its banks finer. */
	marsh?: true;
}

/** What the weather makes of the ground: the watercourses its rain feeds, and how wet it leaves the land. */
export interface Watershed {
	/** The rivers: what a name or a settlement may hold on to. */
	courses: Watercourse[];
	/** Every water that is drawn and cut into the ground: the rivers, then what marshes make of them. */
	water: readonly Watercourse[];
	/** Absent while there is no land. */
	moisture?: Moisture;
}

export interface WatercourseInput {
	/** The ground before any watercourse is carved, with the sea floor it stands in. */
	ground: Heights;
	generator: WatercourseGenerator;
	/** Where on its planet the map lies: rain falls in belts by latitude. */
	climate: ClimateGenerator;
	/** The world's bounds: latitude runs from its north edge to its south. */
	extent: Bounds;
	/** The tallest the ground can stand and the deepest the sea: elevations are shares of them. */
	maxHeightM: number;
	seaDepthM: number;
	frame: WorldFrame;
	metersPerMm: number;
}

/**
 * What a tile of the ground gives the nodes standing in it: one node to each coarse cell, row
 * by row. It reads that tile alone, so it is kept while the tile stands.
 */
interface NodeBlock {
	x: Float64Array;
	y: Float64Array;
	/** The node's height, or zero where it stands on water. */
	groundM: Float64Array;
	/** The height of the ground around the node as a share of the tallest; unused on water. */
	elevation: Float64Array;
	rugged: Float64Array;
	/** The lie of the land at the node, -1 to 1; unused on water. */
	lie: Float64Array;
	/** How far the node lies into a marsh, 0 to 1. */
	marsh: Float64Array;
}

/** The watershed as last inferred, kept while the ground and the weather are the same. */
export class WatercourseCache {
	last?: { ground: Heights; key: string; watershed: Watershed };
	/** What `blocks` and `courses` were made with: they are dropped when it changes. */
	madeWith = '';
	blocks = new WeakMap<HeightTile, NodeBlock>();
	/**
	 * Each course as last drawn, by a digest of everything its drawing read: most of a map's
	 * courses come out of a change to the ground somewhere else exactly as they were.
	 */
	courses = new Map<string, Watercourse>();
	/** How many courses were drawn: the rest were kept. */
	drawn = 0;
	patches = new PatchCache();
	marsh = new MarshCache();
	/**
	 * How far each node lies from the shore, by the land it was measured on: a change to the
	 * ground that moves no shore (relief painted, a setting of the peaks) leaves it as it was.
	 */
	inland?: {
		width: number;
		height: number;
		cellM: number;
		land: Uint8Array;
		inlandM: Float64Array;
	};
}

/** The nodes: one to a cell of the sea floor's grid. */
interface Nodes {
	width: number;
	height: number;
	x: Float64Array;
	y: Float64Array;
	/** The ground's height in meters where the node stands; zero on water. */
	groundM: Float64Array;
	/**
	 * Elevation as a share: of the tallest ground on land, of the deepest sea (negative) on
	 * water. On land it is the height of the ground around the node, peaks and all, not of the
	 * low spot the node stands at: what the weather meets.
	 */
	elevation: Float64Array;
	/**
	 * The height water is routed by: the ground's, raised with the distance from the shore and
	 * swelling a little from place to place, so that on the flattest plain water still finds
	 * its way to the coast, gathering as it goes.
	 */
	routeM: Float64Array;
	/**
	 * How rugged the ground around the node is, 0 to 1: on rugged ground a course keeps to the
	 * valley floor, on smooth ground it wanders.
	 */
	rugged: Float64Array;
	/** How far the node lies into a marsh, 0 to 1. */
	marsh: Float64Array;
}

/** The nodes of one tile of the ground: each at the lowest of a few spots tried in its cell. */
function nodeBlock(
	tile: HeightTile,
	{ ground, generator, maxHeightM, frame, metersPerMm }: WatercourseInput,
	/** Cells of the ground along each side of a node's cell. */
	fine: number,
): NodeBlock {
	const perTile = T / fine;
	const count = perTile * perTile;
	const block: NodeBlock = {
		x: new Float64Array(count),
		y: new Float64Array(count),
		groundM: new Float64Array(count),
		elevation: new Float64Array(count),
		rugged: new Float64Array(count),
		lie: new Float64Array(count),
		marsh: new Float64Array(count),
	};
	const seedX = hashString('watercourse/node/x', frame.seed);
	const seedY = hashString('watercourse/node/y', frame.seed);
	const lieWavelengthM = generator.lieWavelengthMm * metersPerMm;
	const lieSeed = hashString('watercourse/lie', frame.seed);
	for (let lj = 0; lj < perTile; lj++) {
		for (let li = 0; li < perTile; li++) {
			const k = lj * perTile + li;
			// The node's cell, counted across the world.
			const nodeI = tile.ti * perTile + li;
			const nodeJ = tile.tj * perTile + lj;
			let lowest = Number.POSITIVE_INFINITY;
			let total = 0;
			for (let spot = 0; spot < generator.spotsTried; spot++) {
				const offX = HALF + (toUnit(hash2(nodeI, nodeJ, seedX + spot)) - HALF) * generator.jitter;
				const offY = HALF + (toUnit(hash2(nodeI, nodeJ, seedY + spot)) - HALF) * generator.jitter;
				const ci = nodeI * fine + Math.floor(offX * fine);
				const cj = nodeJ * fine + Math.floor(offY * fine);
				const groundM = tile.heights[(cj - tile.tj * T) * T + ci - tile.ti * T] ?? 0;
				total += groundM;
				if (groundM >= lowest) continue;
				lowest = groundM;
				block.marsh[k] = tile.marsh?.[(cj - tile.tj * T) * T + ci - tile.ti * T] ?? 0;
				block.x[k] = (ci + HALF) * ground.cellM;
				block.y[k] = (cj + HALF) * ground.cellM;
			}
			if (lowest <= 0 || lowest === Number.POSITIVE_INFINITY) continue;
			const typical = total / generator.spotsTried;
			block.groundM[k] = lowest;
			block.elevation[k] = typical / maxHeightM;
			block.rugged[k] = smoothstep(
				(typical - lowest - generator.smoothM) / (generator.ruggedM - generator.smoothM),
			);
			const u = (block.x[k] ?? 0) / lieWavelengthM;
			const v = (block.y[k] ?? 0) / lieWavelengthM;
			block.lie[k] =
				(1 - LIE_FINER_SHARE) * noise3(u, v, LIE_Z, lieSeed) +
				LIE_FINER_SHARE *
					noise3(u / LIE_FINER_WAVELENGTH, v / LIE_FINER_WAVELENGTH, LIE_Z, lieSeed + 1);
		}
	}
	return block;
}

/** Whether two masks of one size hold the very same cells. */
function sameMask(one: Uint8Array, other: Uint8Array): boolean {
	if (one.length !== other.length) return false;
	for (let k = 0; k < one.length; k++) if (one[k] !== other[k]) return false;
	return true;
}

function nodesOf(input: WatercourseInput, cache: WatercourseCache): Nodes {
	const { ground, generator, seaDepthM, metersPerMm } = input;
	const sea = ground.sea;
	if (!sea) throw new Error('Watercourses need a sea floor');
	const { width, height, cellM, originI, originJ, depths } = sea;
	const count = width * height;
	const nodes: Nodes = {
		width,
		height,
		x: new Float64Array(count),
		y: new Float64Array(count),
		groundM: new Float64Array(count),
		elevation: new Float64Array(count),
		routeM: new Float64Array(count),
		rugged: new Float64Array(count),
		marsh: new Float64Array(count),
	};
	/** Cells of the ground along each side of a node's cell. */
	const fine = Math.round(cellM / ground.cellM);
	const perTile = T / fine;
	const lie = new Float64Array(count);
	for (let j = 0; j < height; j++) {
		const y = (originJ + j + HALF) * cellM;
		for (let i = 0; i < width; i++) {
			const k = j * width + i;
			nodes.x[k] = (originI + i + HALF) * cellM;
			nodes.y[k] = y;
			nodes.elevation[k] = -(depths[k] ?? 0) / seaDepthM;
		}
	}
	// Each tile of the ground gives the nodes standing in it: a tile at a time, so no node has
	// its tile looked up.
	for (const tile of ground.tiles.values()) {
		let block = cache.blocks.get(tile);
		if (!block) {
			block = nodeBlock(tile, input, fine);
			cache.blocks.set(tile, block);
		}
		const firstI = tile.ti * perTile - originI;
		const firstJ = tile.tj * perTile - originJ;
		for (let lj = Math.max(0, -firstJ); lj < Math.min(perTile, height - firstJ); lj++) {
			const row = (firstJ + lj) * width + firstI;
			for (let li = Math.max(0, -firstI); li < Math.min(perTile, width - firstI); li++) {
				const k = row + li;
				// A cell with any depth is all water; only the others can hold land.
				if ((depths[k] ?? 0) > 0) continue;
				const at = lj * perTile + li;
				nodes.x[k] = block.x[at] ?? 0;
				nodes.y[k] = block.y[at] ?? 0;
				const groundM = block.groundM[at] ?? 0;
				if (groundM <= 0) continue;
				nodes.groundM[k] = groundM;
				nodes.elevation[k] = block.elevation[at] ?? 0;
				nodes.rugged[k] = block.rugged[at] ?? 0;
				nodes.marsh[k] = block.marsh[at] ?? 0;
				lie[k] = block.lie[at] ?? 0;
			}
		}
	}
	const land = new Uint8Array(count);
	for (let k = 0; k < count; k++) if ((nodes.groundM[k] ?? 0) > 0) land[k] = 1;
	const held = cache.inland;
	let inlandM = held?.inlandM;
	if (
		!held ||
		!inlandM ||
		held.width !== width ||
		held.height !== height ||
		held.cellM !== cellM ||
		!sameMask(held.land, land)
	) {
		// The distance does not depend on where the grid lies, only on its cells.
		inlandM = depthInside({ cell: cellM, originI: 0, originJ: 0, width, height }, land);
		cache.inland = { width, height, cellM, land, inlandM };
	}
	const risePerM = generator.tiltMPerMm / metersPerMm;
	for (let k = 0; k < count; k++) {
		const groundM = nodes.groundM[k] ?? 0;
		if (groundM <= 0) continue;
		nodes.routeM[k] = groundM + (inlandM[k] ?? 0) * risePerM + generator.lieM * (lie[k] ?? 0);
	}
	return nodes;
}

/**
 * Rainfall at each node. Humidity comes in at the region's edge and off the water, is passed
 * downwind, and falls as rain: a share of it everywhere, and more where rising ground cannot
 * hold it, which leaves the air beyond drier. `belts` says, row by row, how much rain a
 * latitude gets for the same air. Rain that falls on land is partly lost to the air, so the
 * wind arrives drier the farther it has come over land.
 */
function rainfall(
	nodes: Nodes,
	generator: WatercourseGenerator,
	belts: Float64Array,
): Float64Array {
	const { width, height, elevation } = nodes;
	// A bearing is clockwise from north, and north is up the page (toward smaller y): wind
	// from a bearing travels the opposite way.
	const [cos, sin] = cosSin((generator.windFromDeg / DEGREES_PER_TURN) * FULL_TURN);
	const alongI = -sin;
	const alongJ = cos;
	/** The neighbors the wind reaches a node from, in the order their humidity is added up. */
	const upwindDi: number[] = [];
	const upwindDj: number[] = [];
	for (let n = 0; n < NEIGHBOR_COUNT; n++) {
		const di = NEIGHBOR_DI[n] ?? 0;
		const dj = NEIGHBOR_DJ[n] ?? 0;
		if (alongI * di + alongJ * dj < 0) {
			upwindDi.push(di);
			upwindDj.push(dj);
		}
	}
	const upwind = upwindDi.length;
	const { raininess: rains, evaporation, rainShadow, inlandDrying } = generator;
	const humidity = new Float64Array(elevation.length);
	const rain = new Float64Array(elevation.length);
	const visit = (i: number, j: number) => {
		const node = j * width + i;
		let count = 0;
		let carried = 0;
		for (let n = 0; n < upwind; n++) {
			const ni = i + (upwindDi[n] ?? 0);
			const nj = j + (upwindDj[n] ?? 0);
			if (ni < 0 || ni >= width || nj < 0 || nj >= height) continue;
			count++;
			carried += humidity[nj * width + ni] ?? 0;
		}
		let humid = count > 0 ? carried / count : 0;
		const raininess = rains * (belts[j] ?? 1);
		let fallen = raininess * humid;
		if (i === 0 || j === 0 || i === width - 1 || j === height - 1) humid = 1;
		const high = elevation[node] ?? 0;
		if (high < 0) humid += evaporation * -high;
		if (humid > 1 - high) {
			const wrung = rainShadow * (humid - (1 - high));
			fallen += raininess * wrung;
			humid -= wrung;
		}
		if (high >= 0) humid = Math.max(0, humid - inlandDrying * fallen);
		rain[node] = fallen;
		humidity[node] = humid;
	};
	// Every node is visited after the neighbors the wind reaches first: lines across the wind's
	// stronger axis, in the wind's direction, each walked in its direction along the other.
	const firstI = alongI >= 0 ? 0 : width - 1;
	const stepI = alongI >= 0 ? 1 : -1;
	const firstJ = alongJ >= 0 ? 0 : height - 1;
	const stepJ = alongJ >= 0 ? 1 : -1;
	if (Math.abs(alongI) >= Math.abs(alongJ)) {
		for (let a = 0, i = firstI; a < width; a++, i += stepI) {
			for (let b = 0, j = firstJ; b < height; b++, j += stepJ) visit(i, j);
		}
	} else {
		for (let b = 0, j = firstJ; b < height; b++, j += stepJ) {
			for (let a = 0, i = firstI; a < width; a++, i += stepI) visit(i, j);
		}
	}
	return rain;
}

/** Nodes waiting to be visited, lowest first; equal heights by node, so the order is fixed. */
class LowestFirst {
	private readonly heap: number[] = [];

	constructor(private readonly heightM: Float64Array) {}

	private before(a: number, b: number): boolean {
		const ha = this.heightM[a] ?? 0;
		const hb = this.heightM[b] ?? 0;
		return ha < hb || (ha === hb && a < b);
	}

	push(node: number): void {
		const { heap } = this;
		let at = heap.length;
		heap.push(node);
		while (at > 0) {
			const parent = (at - 1) >> 1;
			if (!this.before(node, heap[parent] ?? 0)) break;
			heap[at] = heap[parent] ?? 0;
			at = parent;
		}
		heap[at] = node;
	}

	pop(): number | undefined {
		const { heap } = this;
		const top = heap[0];
		const last = heap.pop();
		if (heap.length === 0 || last === undefined) return top;
		let at = 0;
		for (;;) {
			let child = at * 2 + 1;
			if (child >= heap.length) break;
			if (child + 1 < heap.length && this.before(heap[child + 1] ?? 0, heap[child] ?? 0)) child++;
			if (!this.before(heap[child] ?? 0, last)) break;
			heap[at] = heap[child] ?? 0;
			at = child;
		}
		heap[at] = last;
		return top;
	}
}

/**
 * Where water runs from each land node: the node it flows to, found by climbing from the
 * water upward, lowest ground first, so every node drains to the sea or a lake and a hollow
 * spills over its lowest rim. Also the land nodes in the order they were reached.
 */
function drainage(nodes: Nodes): { down: Int32Array; reached: number[] } {
	const { width, height, groundM } = nodes;
	const down = new Int32Array(groundM.length).fill(NONE);
	const seen = new Uint8Array(groundM.length);
	const waiting = new LowestFirst(nodes.routeM);
	// The climb starts from the water along every shore.
	for (let j = 0; j < height; j++) {
		for (let i = 0; i < width; i++) {
			const node = j * width + i;
			if ((groundM[node] ?? 0) > 0) continue;
			seen[node] = 1;
			let shore = false;
			for (let n = 0; n < NEIGHBOR_COUNT && !shore; n++) {
				const ni = i + (NEIGHBOR_DI[n] ?? 0);
				const nj = j + (NEIGHBOR_DJ[n] ?? 0);
				if (ni < 0 || ni >= width || nj < 0 || nj >= height) continue;
				shore = (groundM[nj * width + ni] ?? 0) > 0;
			}
			if (shore) waiting.push(node);
		}
	}
	const reached: number[] = [];
	for (let node = waiting.pop(); node !== undefined; node = waiting.pop()) {
		const i = node % width;
		const j = (node - i) / width;
		for (let n = 0; n < NEIGHBOR_COUNT; n++) {
			const di = NEIGHBOR_DI[n] ?? 0;
			const dj = NEIGHBOR_DJ[n] ?? 0;
			const ni = i + di;
			const nj = j + dj;
			if (ni < 0 || ni >= width || nj < 0 || nj >= height) continue;
			const neighbor = nj * width + ni;
			if (seen[neighbor] === 1) continue;
			if (di !== 0 && dj !== 0) {
				// Two courses never cross: a diagonal is not taken across one already running
				// between the other two corners. The neighbor is reached another way.
				const beside = node + di;
				const along = node + dj * width;
				if (down[beside] === along || down[along] === beside) continue;
			}
			seen[neighbor] = 1;
			down[neighbor] = node;
			reached.push(neighbor);
			waiting.push(neighbor);
		}
	}
	return { down, reached };
}

/** Tiles are told apart by one number: no world is this many tiles across. */
const TILE_PLACE_SPAN = 2 ** 20;

/** A tile's place among the tiles as one number, for keeping tiles in a set without naming each. */
function tilePlace(ti: number, tj: number): number {
	return (ti + TILE_PLACE_SPAN / 2) * TILE_PLACE_SPAN + tj + TILE_PLACE_SPAN / 2;
}

/** A point on a smooth curve through four points in turn, between the middle two. */
function through(p0: number, p1: number, p2: number, p3: number, t: number): number {
	return (
		HALF *
		(2 * p1 +
			(p2 - p0) * t +
			(2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
			(3 * p1 - p0 - 3 * p2 + p3) * t * t * t)
	);
}

/** How fast that curve moves at the same place: its heading. */
function heading(p0: number, p1: number, p2: number, p3: number, t: number): number {
	return (
		HALF *
		(p2 - p0 + 2 * (2 * p0 - 5 * p1 + 4 * p2 - p3) * t + 3 * (3 * p1 - p0 - 3 * p2 + p3) * t * t)
	);
}

/**
 * Between two nodes a course is moved to one side. The move is level and still at either
 * node, so the course stays smooth through its nodes and still passes exactly through them.
 * `t` runs from 0 at one node to 1 at the next; the move peaks at 1 midway.
 */
function bow(t: number): number {
	const hump = t * (1 - t);
	return BOW_PEAK * hump * hump;
}

function inputsKey(input: WatercourseInput) {
	const { generator, climate, extent, maxHeightM, seaDepthM, frame, metersPerMm } = input;
	return new Fingerprint()
		.addString(
			JSON.stringify({ generator, climate, extent, maxHeightM, seaDepthM, frame, metersPerMm }),
		)
		.digest();
}

/** The valleys: which nodes lie in one, and how they join. */
interface Valleys {
	/** How much flows through each node. */
	flow: Float64Array;
	/** Whether a node lies in a valley: on land, with enough flow gathered. */
	within(node: number): boolean;
	/** For each node, the valley node upstream whose course goes on through it; the others end there. */
	trunk: Int32Array;
	/** For each node, how many valleys run into it: where more than one does, courses meet. */
	inflows: Uint8Array;
	/** The valley nodes no valley runs into, in a fixed order: where courses begin. */
	heads: number[];
}

function valleysOf(
	nodes: Nodes,
	rain: Float64Array,
	{ down, reached }: { down: Int32Array; reached: number[] },
	generator: WatercourseGenerator,
	cellMm: number,
): Valleys {
	const { groundM } = nodes;
	const flow = new Float64Array(groundM.length);
	for (const node of reached) {
		const fallen = rain[node] ?? 0;
		// High ground sheds more of what falls on it: rivers rise in the mountains.
		// A marsh holds what falls on it and lets it go all year: streams rise in it.
		const shed =
			1 +
			generator.highlandFlow * (nodes.elevation[node] ?? 0) +
			generator.marsh.flow * (nodes.marsh[node] ?? 0);
		flow[node] = generator.flowOfRain * fallen * fallen * cellMm * cellMm * shed;
	}
	// Nodes were reached from the water upward, so working backward gathers flow downhill.
	for (let at = reached.length - 1; at >= 0; at--) {
		const node = reached[at] ?? 0;
		const to = down[node] ?? NONE;
		if (to !== NONE && (groundM[to] ?? 0) > 0) flow[to] = (flow[to] ?? 0) + (flow[node] ?? 0);
	}
	const valleyFlow = generator.sourceFlow * generator.valleyFlowShare;
	const within = (node: number) => (groundM[node] ?? 0) > 0 && (flow[node] ?? 0) >= valleyFlow;
	// Where valleys meet, the one carrying more goes on; the others end there.
	const trunk = new Int32Array(groundM.length).fill(NONE);
	const inflows = new Uint8Array(groundM.length);
	for (const node of reached) {
		const to = down[node] ?? NONE;
		if (!within(node) || to === NONE || !within(to)) continue;
		inflows[to] = (inflows[to] ?? 0) + 1;
		const rival = trunk[to] ?? NONE;
		const more =
			(flow[node] ?? 0) - (rival === NONE ? Number.NEGATIVE_INFINITY : (flow[rival] ?? 0));
		if (more > 0 || (more === 0 && node < rival)) trunk[to] = node;
	}
	const heads = reached.filter((node) => within(node) && inflows[node] === 0).sort((a, b) => a - b);
	return { flow, within, trunk, inflows, heads };
}

/**
 * Where each valley node stands once eased toward its neighbors up and down its valley, so
 * courses run in curves and a course joining another ends exactly on it.
 */
function easedNodes(
	nodes: Nodes,
	down: Int32Array,
	reached: readonly number[],
	{ within, trunk }: Valleys,
): { x: Float64Array; y: Float64Array } {
	let x = nodes.x;
	let y = nodes.y;
	for (let easing = 0; easing < EASINGS; easing++) {
		const nextX = x.slice();
		const nextY = y.slice();
		for (const node of reached) {
			if (!within(node)) continue;
			const up = trunk[node] ?? NONE;
			const to = down[node] ?? NONE;
			const before = up === NONE ? node : up;
			const after = to === NONE ? node : to;
			const total = OWN_WEIGHT + 2;
			nextX[node] = ((x[before] ?? 0) + OWN_WEIGHT * (x[node] ?? 0) + (x[after] ?? 0)) / total;
			nextY[node] = ((y[before] ?? 0) + OWN_WEIGHT * (y[node] ?? 0) + (y[after] ?? 0)) / total;
		}
		x = nextX;
		y = nextY;
	}
	return { x, y };
}

export function watercourses(input: WatercourseInput, cache: WatercourseCache): Watershed {
	const { ground, generator, metersPerMm } = input;
	if (!ground.sea) {
		cache.last = undefined;
		return { courses: [], water: [] };
	}
	const key = inputsKey(input);
	if (cache.last?.ground === ground && cache.last.key === key) return cache.last.watershed;

	// Nodes and courses are kept by what each reads of the ground; all of them go when how
	// they are made changes.
	const madeWith = `${key}:${ground.cellM}:${ground.offshoreCells}:${ground.sea.cellM}`;
	if (cache.madeWith !== madeWith) {
		cache.madeWith = madeWith;
		cache.blocks = new WeakMap();
		cache.courses = new Map();
	}
	const nodes = nodesOf(input, cache);
	const drains = drainage(nodes);
	const { down } = drains;
	const { cellM: nodeM, originJ: firstRow, height: rowCount } = ground.sea;
	const belts = Float64Array.from({ length: rowCount }, (_, j) =>
		rainBeltAt(
			latitudeAt((firstRow + j + HALF) * nodeM, input.climate, input.extent),
			generator.rainBelts,
		),
	);
	const rain = rainfall(nodes, generator, belts);
	const valleys = valleysOf(nodes, rain, drains, generator, ground.sea.cellM / metersPerMm);
	const { flow, within, trunk } = valleys;
	const eased = easedNodes(nodes, down, drains.reached, valleys);
	const { groundM } = nodes;
	const read = groundReader(ground);

	const { sourceFlow } = generator;
	const valleyFlow = sourceFlow * generator.valleyFlowShare;
	const stepM = generator.stepMm * metersPerMm;
	const widestM = generator.widestMm * metersPerMm;
	/** Half the water's width where this much flows. */
	const halfOf = (carried: number) =>
		(Math.round(
			Math.min(
				generator.widestMm,
				generator.widthOfRootFlow * Math.sqrt(Math.max(0, carried - sourceFlow)),
			) * WIDTH_STEPS_PER_MM,
		) /
			WIDTH_STEPS_PER_MM) *
		metersPerMm *
		HALF;
	/** How deep the valley is where this much flows: nothing at its head, all of it from the source down. */
	const dropOf = (carried: number) =>
		(Math.round(clamp01((carried - valleyFlow) / (sourceFlow - valleyFlow)) * VALLEY_STEPS) /
			VALLEY_STEPS) *
		generator.valleyDropM;
	// A world-anchored swing moves every point of the plane a little: bends on bends, each
	// half as long and half as far as the last, so courses are as rough as a coast and still
	// meet where they met. High ground confines a course: there only the finer bends remain.
	const meanderM = generator.meanderMm * metersPerMm;
	const meanderWavelengthM = generator.meanderWavelengthMm * metersPerMm;
	const meanderSeed = hashString('watercourse/meander', input.frame.seed);
	const swing = (x: number, y: number, z: number, open: number) => {
		let total = 0;
		let share = 1;
		for (let bend = 0; bend < generator.meanderBends; bend++) {
			const wavelengthM = meanderWavelengthM * share;
			const kept = bend < generator.meanderConfined ? open : 1;
			total += kept * share * noise3(x / wavelengthM, y / wavelengthM, z, meanderSeed + bend);
			share *= HALF;
		}
		return meanderM * total;
	};
	/** How open the ground is at a height: 1 on the plain, falling to nothing in the highlands. */
	const openAt = (heightM: number) =>
		1 - smoothstep((heightM - generator.plainM) / (generator.highlandM - generator.plainM));
	const widthWavelengthM = generator.widthWavelengthMm * metersPerMm;
	const widthSeed = hashString('watercourse/width', input.frame.seed);
	const wiggleM = generator.wiggleMm * metersPerMm;
	const bowSeed = hashString('watercourse/bow', input.frame.seed);
	const seekM = generator.seekMm * metersPerMm;
	const { originI, originJ, width: nodesWide } = ground.sea;
	/** A node's cell in the world: what its part of a course is hashed by, however the grid lies. */
	const worldCell = (node: number): [number, number] => {
		const i = node % nodesWide;
		return [originI + i, originJ + (node - i) / nodesWide];
	};
	/**
	 * How far to one side the valley floor lies from a point, looking across a course heading
	 * (alongX, alongY): toward the lower ground, the more so the lower it is.
	 */
	const toValleyFloor = (x: number, y: number, alongX: number, alongY: number, pace: number) => {
		let highest = Number.NEGATIVE_INFINITY;
		const heights: number[] = [];
		for (let k = -SEEK_STEPS; k <= SEEK_STEPS; k++) {
			const aside = (k / SEEK_STEPS) * seekM;
			const height = read.heightAt(x - (alongY / pace) * aside, y + (alongX / pace) * aside);
			heights.push(height);
			highest = Math.max(highest, height);
		}
		let pull = 0;
		let weight = 0;
		heights.forEach((height, at) => {
			const lower = highest - height;
			pull += lower * lower * ((at - SEEK_STEPS) / SEEK_STEPS) * seekM;
			weight += lower * lower;
		});
		return weight > 0 ? pull / weight : 0;
	};

	// How far from the curve through its nodes a course's drawing reads the ground: as far as
	// it bows and swings aside and looks for the valley floor, a node's spacing for the curve
	// itself, and as far out to sea as its mouth runs.
	const readReachM =
		wiggleM +
		seekM +
		2 * Math.SQRT2 * meanderM +
		ground.sea.cellM +
		(ground.offshoreCells + READ_MARGIN_CELLS) * ground.cellM +
		stepM;
	const tileM = ground.cellM * T;
	/** What each tile of the ground was computed from, by the tile's place as one number. */
	const tilePrints = new Map<number, string>();
	for (const tile of ground.tiles.values()) {
		tilePrints.set(tilePlace(tile.ti, tile.tj), tile.fingerprint);
	}
	/**
	 * A digest of everything the drawing of a course reads: its nodes, where they stand once
	 * eased and what they carry, and every tile of the ground the course can come near.
	 */
	const digestOf = (chain: readonly number[], carried: readonly number[]): string => {
		const print = new Fingerprint();
		const tiles = new Set<number>();
		chain.forEach((node, at) => {
			const [cellI, cellJ] = worldCell(node);
			const wet = (groundM[node] ?? 0) <= 0 ? 1 : 0;
			const met = (valleys.inflows[node] ?? 0) > 1 ? 1 : 0;
			print
				.add(cellI)
				.add(cellJ)
				.add(wet * 2 + met)
				.addNumber(eased.x[node] ?? 0)
				.addNumber(eased.y[node] ?? 0)
				.addNumber(carried[at] ?? 0)
				.addNumber(nodes.rugged[node] ?? 0);
			const x = eased.x[node] ?? 0;
			const y = eased.y[node] ?? 0;
			for (
				let tj = Math.floor((y - readReachM) / tileM);
				tj <= Math.floor((y + readReachM) / tileM);
				tj++
			) {
				for (
					let ti = Math.floor((x - readReachM) / tileM);
					ti <= Math.floor((x + readReachM) / tileM);
					ti++
				) {
					tiles.add(tilePlace(ti, tj));
				}
			}
		});
		for (const place of [...tiles].sort((a, b) => a - b)) {
			print.addNumber(place).addString(tilePrints.get(place) ?? '');
		}
		return print.digest();
	};

	/**
	 * Runs a line that has reached the sea or a lake on, straight out from the shore, until it is
	 * well clear of it: the two waters are drawn as one, and its end must not show.
	 */
	const runOut = (points: number[], halfM: number): void => {
		let x = points[points.length - 2] ?? 0;
		let y = points[points.length - 1] ?? 0;
		const cell = ground.cellM;
		const clearCells = halfM / cell + MOUTH.roundMostCells + MOUTH_CLEAR_CELLS;
		// Water is tracked only so far from the shore: beyond, there is no way out to follow.
		const farthest = Math.ceil((ground.offshoreCells * cell) / stepM);
		for (let step = 0; step < farthest && read.inlandAt(x, y) > -clearCells; step++) {
			// The distance from the shore falls fastest straight out to open water.
			const outX = read.inlandAt(x - cell, y) - read.inlandAt(x + cell, y);
			const outY = read.inlandAt(x, y - cell) - read.inlandAt(x, y + cell);
			const out = distance(outX, outY);
			if (out <= 0) break;
			x += (outX / out) * stepM;
			y += (outY / out) * stepM;
			points.push(x, y);
		}
	};

	const draw = (chain: readonly number[], carried: readonly number[]): Watercourse => {
		const reachesWater = (groundM[chain.at(-1) ?? 0] ?? 0) <= 0;
		const course: number[] = [];
		const halves: number[] = [];
		const beds: number[] = [];
		const drops: number[] = [];
		const point = (at: number) => chain[Math.min(chain.length - 1, Math.max(0, at))] ?? 0;
		for (let s = 0; s + 1 < chain.length; s++) {
			const [a, b, c, d] = [point(s - 1), point(s), point(s + 1), point(s + 2)];
			const xs = [eased.x[a] ?? 0, eased.x[b] ?? 0, eased.x[c] ?? 0, eased.x[d] ?? 0] as const;
			const ys = [eased.y[a] ?? 0, eased.y[b] ?? 0, eased.y[c] ?? 0, eased.y[d] ?? 0] as const;
			const pieces = Math.max(1, Math.ceil(distance(xs[2] - xs[1], ys[2] - ys[1]) / stepM));
			// How far this stretch bows aside on smooth ground, by the node it leaves and the way
			// it goes. Into the water, and into a meeting of courses, it runs as it lies: courses
			// that meet never cross on their way in.
			const [cellI, cellJ] = worldCell(b);
			const [nextI, nextJ] = worldCell(c);
			const way = (nextI - cellI + 1) * WAYS_ACROSS + nextJ - cellJ + 1;
			const unbowed = (groundM[c] ?? 0) <= 0 || (valleys.inflows[c] ?? 0) > 1;
			const bowM = unbowed ? 0 : wiggleM * (2 * toUnit(hash2(cellI, cellJ, bowSeed + way)) - 1);
			const rugged = unbowed ? 0 : Math.max(nodes.rugged[b] ?? 0, nodes.rugged[c] ?? 0);
			for (let piece = s === 0 ? 0 : 1; piece <= pieces; piece++) {
				const t = piece / pieces;
				// At a node the curve is the node itself, to the last bit: where a course joins
				// another, the two share that very point.
				const atNode = piece === pieces;
				let x = atNode ? xs[2] : through(...xs, t);
				let y = atNode ? ys[2] : through(...ys, t);
				const alongX = heading(...xs, t);
				const alongY = heading(...ys, t);
				const pace = distance(alongX, alongY);
				const moved = bow(t);
				if (pace > 0 && moved > 0) {
					// On rugged ground the course keeps to the valley floor; on smooth ground it bows.
					const floor = rugged > 0 ? toValleyFloor(x, y, alongX, alongY, pace) : 0;
					const aside = (moved * (bowM * (1 - rugged) + floor * rugged)) / pace;
					x -= alongY * aside;
					y += alongX * aside;
				}
				const open = openAt(read.heightAt(x, y));
				course.push(
					x + swing(x, y, MEANDER_Z, open),
					y + swing(x, y, MEANDER_Z + MEANDER_AXIS_OFFSET, open),
				);
				const from = carried[s] ?? 0;
				const here = from + ((carried[s + 1] ?? 0) - from) * t;
				// Banks are never quite parallel: the water is a little wider here, narrower there.
				const half =
					halfOf(here) *
					(1 - (1 - generator.marsh.riverShare) * read.marshAt(x, y)) *
					(1 +
						generator.widthVariation *
							noise3(x / widthWavelengthM, y / widthWavelengthM, WIDTH_Z, widthSeed));
				halves.push(half);
				// Narrow water lies in a shallower bed, by the square root of its width.
				beds.push(generator.depthM * Math.sqrt((half * 2) / widestM));
				drops.push(dropOf(here));
			}
		}
		if (reachesWater) {
			const last = halves.length - 1;
			runOut(course, halves[last] ?? 0);
			while (halves.length < course.length / 2) {
				halves.push(halves[last] ?? 0);
				beds.push(beds[last] ?? 0);
				drops.push(drops[last] ?? 0);
			}
		}
		const levels = new Float64Array(halves.length);
		let level = Number.POSITIVE_INFINITY;
		for (let i = 0; i < levels.length; i++) {
			const height = read.heightAt(course[i * 2] ?? 0, course[i * 2 + 1] ?? 0);
			level = Math.min(level, Math.max(0, height - (beds[i] ?? 0) - (drops[i] ?? 0)));
			levels[i] = level;
		}
		return {
			course: Float64Array.from(course),
			halves: Float64Array.from(halves),
			levels,
			beds: Float64Array.from(beds),
			drops: Float64Array.from(drops),
		};
	};

	const courses: Watercourse[] = [];
	const kept = new Map<string, Watercourse>();
	for (const head of valleys.heads) {
		// From a valley's head downhill: until the water, or a valley that carries more.
		const chain = [head];
		const carried = [flow[head] ?? 0];
		for (let node = head; ; ) {
			const to = down[node] ?? NONE;
			if (to === NONE) break;
			chain.push(to);
			const goesOn = within(to) && trunk[to] === node;
			carried.push(goesOn ? (flow[to] ?? 0) : (flow[node] ?? 0));
			if (!goesOn) break;
			node = to;
		}
		const digest = digestOf(chain, carried);
		let course = cache.courses.get(digest);
		if (!course) {
			course = draw(chain, carried);
			cache.drawn += 1;
		}
		kept.set(digest, course);
		courses.push(course);
	}
	cache.courses = kept;
	const { frame } = input;
	const marsh = marshWater({ ground, courses, generator, frame, metersPerMm, runOut }, cache.marsh);
	const patches = moisturePatches(ground.sea, generator, input.frame, metersPerMm, cache.patches);
	const watershed = {
		courses,
		water: marsh.length > 0 ? [...courses, ...marsh] : courses,
		moisture: moistureField(ground.sea, rain, generator, metersPerMm, patches),
	};
	cache.last = { ground, key, watershed };
	return watershed;
}
