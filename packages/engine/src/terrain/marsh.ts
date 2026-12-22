// The water of a marsh (PLAN D146): a net of channels round low islands, over low ground that
// holds water. It is laid on points anchored to the world, so a stroke somewhere else moves none
// of it. Beside a river nearly every channel runs, as the river spills into them; farther off
// fewer do, and points no channel reaches may be ponds. On a coast channels run on into the sea
// or the lake. All of it is watercourses, drawn and carved as rivers are, but none is a river:
// nothing is named by them, and nothing is held to them.
import type { WatercourseGenerator } from '@map/packs';
import { SURFACE_TILE_CELLS } from '@map/scene';
import { cosSin, Fingerprint, hash2, hashString, noise3, toUnit } from '@map/shared';
import type { WorldFrame } from '../geometry';
import { groundReader, type Heights, type MarshReader } from './heightfield';
import type { Watercourse } from './watercourses';

const T = SURFACE_TILE_CELLS;
const HALF = 0.5;
const FULL_TURN = Math.PI * 2;
/** Ground this far into a marsh, 0 to 1, is marsh: what its water keeps to. */
const WITHIN = 0.5;
/** A channel is drawn through this many stretches from one point of the net to the next. */
const CHANNEL_STRETCHES = 6;
/** A channel widens toward each point it meets over this share of its length. */
const WIDENS_OVER = 0.42;
/** Channels run to the points east and south of each, and to one across a corner now and then. */
const WAYS = [
	[1, 0],
	[0, 1],
	[1, 1],
] as const;
const ACROSS = 2;
/**
 * A pond is a run of wide water through this many points, this many times as long as half its
 * width, bending by up to this share of that. Its ends are this share as wide as its middle, and
 * it is up to this share narrower at any point.
 */
const POND_POINTS = 5;
const POND_LENGTH = 2.2;
const POND_BEND = 0.9;
const POND_ENDS = 0.35;
const POND_UNEVEN = 0.45;
const WANDER_Z = 17.7;
const WANDER_AXIS_OFFSET = 31.9;
/** What each point of the net is hashed for: every number it draws has a salt of its own. */
const SALT = {
	x: 0,
	y: 1,
	width: 2,
	pond: 3,
	turn: 4,
	bend: 5,
	way: 6,
	bow: 9,
	shore: 12,
} as const;

/** The marshes' water as last worked out: whatever comes out the same is the very object it was. */
export class MarshCache {
	held = new Map<string, Watercourse>();
}

export interface MarshInput {
	/** The ground before any watercourse is carved. */
	ground: Heights;
	courses: readonly Watercourse[];
	generator: WatercourseGenerator;
	frame: WorldFrame;
	metersPerMm: number;
	/** Runs a line that has reached the sea or a lake on until its end is clear of the shore. */
	runOut(points: number[], halfM: number): void;
}

/** A line of water before it is laid on the ground. */
interface Line {
	points: number[];
	halves: number[];
}

/** The net's points, by their places on its lattice: where each stands and how wide its water is. */
class Net {
	readonly pitchM: number;
	readonly #seed: number;
	readonly #beside = new Set<string>();

	constructor(
		private readonly input: MarshInput,
		private readonly ground: MarshReader,
	) {
		const { generator, metersPerMm, frame, courses } = input;
		this.pitchM = generator.marsh.spacingMm * metersPerMm;
		this.#seed = hashString('marsh/net', frame.seed);
		for (const { course, halves } of courses) {
			for (let k = 0; k < halves.length; k++) {
				if (!((halves[k] ?? 0) > 0)) continue;
				const x = course[k * 2] ?? 0;
				const y = course[k * 2 + 1] ?? 0;
				if (ground.marshAt(x, y) < WITHIN) continue;
				this.#beside.add(`${Math.floor(x / this.pitchM)},${Math.floor(y / this.pitchM)}`);
			}
		}
	}

	draw(i: number, j: number, salt: number): number {
		return toUnit(hash2(i, j, this.#seed + salt));
	}

	at(i: number, j: number): { x: number; y: number } {
		const { jitter } = this.input.generator.marsh;
		return {
			x: (i + HALF + (this.draw(i, j, SALT.x) - HALF) * jitter) * this.pitchM,
			y: (j + HALF + (this.draw(i, j, SALT.y) - HALF) * jitter) * this.pitchM,
		};
	}

	isPond(i: number, j: number): boolean {
		return this.draw(i, j, SALT.pond) < this.input.generator.marsh.pondShare;
	}

	/** Half the width of the channels that meet at a point. */
	halfAt(i: number, j: number): number {
		const { generator, metersPerMm } = this.input;
		const { channelMm, narrowestMm } = generator.marsh;
		const widthMm = narrowestMm + (channelMm - narrowestMm) * this.draw(i, j, SALT.width);
		return widthMm * metersPerMm * HALF;
	}

	/** Half the width of the pond at a point: most are small. */
	pondHalfAt(i: number, j: number): number {
		const { generator, metersPerMm } = this.input;
		const { smallestPondMm, pondMm } = generator.marsh;
		const size = this.draw(i, j, SALT.width);
		return (smallestPondMm + (pondMm - smallestPondMm) * size * size) * metersPerMm * HALF;
	}

	/** Whether a river runs through a point's square or one beside it. */
	besideRiver(i: number, j: number): boolean {
		for (let dj = -1; dj <= 1; dj++) {
			for (let di = -1; di <= 1; di++) if (this.#beside.has(`${i + di},${j + dj}`)) return true;
		}
		return false;
	}

	inMarsh(x: number, y: number): boolean {
		return this.ground.marshAt(x, y) >= WITHIN;
	}

	/** Whether a channel runs from a point one of the net's ways. */
	runs(i: number, j: number, way: number): boolean {
		const { acrossShare, runShare, runShareBeside } = this.input.generator.marsh;
		const share = way === ACROSS ? acrossShare : this.besideRiver(i, j) ? runShareBeside : runShare;
		return this.draw(i, j, SALT.way + way) < share;
	}
}

/** The channel from a point of the net one of its ways, or nothing where it leaves the marsh. */
function channel(
	net: Net,
	i: number,
	j: number,
	way: number,
	input: MarshInput,
	ground: MarshReader,
) {
	const [di, dj] = WAYS[way] ?? WAYS[0];
	const from = net.at(i, j);
	const to = net.at(i + di, j + dj);
	if (!net.inMarsh(from.x, from.y) || !net.inMarsh(to.x, to.y)) return undefined;
	const fromWet = ground.inlandAt(from.x, from.y) < 0;
	const toWet = ground.inlandAt(to.x, to.y) < 0;
	if (fromWet && toWet) return undefined;
	const { marsh } = input.generator;
	const wanderM = marsh.wanderMm * input.metersPerMm;
	const wavelengthM = marsh.wanderWavelengthMm * input.metersPerMm;
	const seed = hashString('marsh/wander', input.frame.seed);
	const line: Line = { points: [], halves: [] };
	const halfFrom = net.halfAt(i, j);
	const halfTo = net.halfAt(i + di, j + dj);
	const leastM = marsh.narrowestMm * input.metersPerMm * HALF;
	/** What a point's own water adds to the channel's this share of the way from it. */
	const swelling = (halfM: number, t: number) => {
		const left = Math.max(0, 1 - t / WIDENS_OVER);
		return Math.max(0, halfM - leastM) * left * left;
	};
	const bow = (2 * net.draw(i, j, SALT.bow + way) - 1) * marsh.bow;
	for (let p = 0; p <= CHANNEL_STRETCHES; p++) {
		const t = p / CHANNEL_STRETCHES;
		const aside = bow * 4 * t * (1 - t);
		const x = from.x + (to.x - from.x) * t - (to.y - from.y) * aside;
		const y = from.y + (to.y - from.y) * t + (to.x - from.x) * aside;
		// A swing of the whole plane, so channels that meet at a point still meet there.
		const px = x + wanderM * noise3(x / wavelengthM, y / wavelengthM, WANDER_Z, seed);
		const py =
			y + wanderM * noise3(x / wavelengthM, y / wavelengthM, WANDER_Z + WANDER_AXIS_OFFSET, seed);
		if (!net.inMarsh(px, py)) return undefined;
		line.points.push(px, py);
		line.halves.push(leastM + swelling(halfFrom, t) + swelling(halfTo, 1 - t));
	}
	// Channels run down to the water they reach.
	if (fromWet) {
		const turned: number[] = [];
		for (let p = line.halves.length - 1; p >= 0; p--) {
			turned.push(line.points[p * 2] ?? 0, line.points[p * 2 + 1] ?? 0);
		}
		line.points = turned;
		line.halves.reverse();
	}
	if (fromWet || toWet) {
		const halfM = line.halves[line.halves.length - 1] ?? leastM;
		input.runOut(line.points, halfM);
		while (line.halves.length < line.points.length / 2) line.halves.push(halfM);
	}
	return line;
}

/** A pond: a short bent run of wide water, wider here and narrower there, so its shore is uneven. */
function pond(net: Net, i: number, j: number): Line | undefined {
	const { x, y } = net.at(i, j);
	const halfM = net.pondHalfAt(i, j);
	const [cos, sin] = cosSin(net.draw(i, j, SALT.turn) * FULL_TURN);
	const bend = (net.draw(i, j, SALT.bend) * 2 - 1) * halfM * POND_BEND;
	const line: Line = { points: [], halves: [] };
	for (let p = 0; p < POND_POINTS; p++) {
		const t = p / (POND_POINTS - 1);
		const along = (t - HALF) * halfM * POND_LENGTH;
		const hump = 4 * t * (1 - t);
		const px = x + cos * along - sin * bend * hump;
		const py = y + sin * along + cos * bend * hump;
		if (!net.inMarsh(px, py)) return undefined;
		line.points.push(px, py);
		const uneven = 1 - POND_UNEVEN * net.draw(i, j, SALT.shore + p);
		line.halves.push(halfM * (POND_ENDS + (1 - POND_ENDS) * hump) * uneven);
	}
	return line;
}

/** Laid on the ground: its bed as deep as its width calls for, its level never rising along it. */
function laid(
	{ points, halves }: Line,
	{ generator, metersPerMm }: MarshInput,
	ground: MarshReader,
	still: boolean,
): Watercourse {
	const widestM = generator.widestMm * metersPerMm;
	const beds = Float64Array.from(halves, (halfM) =>
		Math.min(generator.depthM, generator.depthM * Math.sqrt((halfM * 2) / widestM)),
	);
	const levels = new Float64Array(halves.length);
	let level = Number.POSITIVE_INFINITY;
	for (let k = 0; k < levels.length; k++) {
		const heightM = ground.heightAt(points[k * 2] ?? 0, points[k * 2 + 1] ?? 0);
		level = Math.min(level, Math.max(0, heightM - (beds[k] ?? 0)));
		levels[k] = level;
	}
	if (still) levels.fill(level);
	return {
		course: Float64Array.from(points),
		halves: Float64Array.from(halves),
		levels,
		beds,
		drops: new Float64Array(halves.length),
		marsh: true,
	};
}

/** Every channel and pond of the marshes, given the rivers that run through them. */
export function marshWater(input: MarshInput, cache: MarshCache): readonly Watercourse[] {
	const marshes = [...input.ground.tiles.values()].filter((tile) => tile.marsh !== undefined);
	if (marshes.length === 0) {
		cache.held = new Map();
		return [];
	}
	const ground = groundReader(input.ground);
	const net = new Net(input, ground);
	const kept = new Map<string, Watercourse>();
	const water: Watercourse[] = [];
	const keep = (line: Line, still: boolean) => {
		const made = laid(line, input, ground, still);
		const print = new Fingerprint();
		for (const values of [made.course, made.halves, made.levels]) {
			print.add(values.length);
			for (const value of values) print.addNumber(value);
		}
		const digest = print.digest();
		const same = cache.held.get(digest) ?? made;
		kept.set(digest, same);
		water.push(same);
	};
	const tileM = input.ground.cellM * T;
	const first = (tile: number) => Math.ceil((tile * tileM) / net.pitchM - HALF);
	for (const { ti, tj } of marshes) {
		for (let j = first(tj); j < first(tj + 1); j++) {
			for (let i = first(ti); i < first(ti + 1); i++) {
				const { x, y } = net.at(i, j);
				if (!net.inMarsh(x, y)) continue;
				WAYS.forEach((_, way) => {
					if (!net.runs(i, j, way)) return;
					const line = channel(net, i, j, way, input, ground);
					if (line) keep(line, false);
				});
				if (!net.isPond(i, j)) continue;
				if (!(ground.inlandAt(x, y) > 0)) continue;
				const still = pond(net, i, j);
				if (still) keep(still, true);
			}
		}
	}
	cache.held = kept;
	return water;
}
