// What watercourses do to the ground (DATA_MODEL §6, step 4), and how tiles carry them. The
// land falls gently to each course across its valley, then steps down its banks to the water;
// where a course crosses higher ground, the valley is cut through it, so nothing downstream
// stands above the water. The water itself is too fine for the heightfield's cells: each tile
// lists the stretches of course near it, and the backends draw the water from those.

import type { WatercourseGenerator } from '@map/packs';
import { RIVERS, SURFACE_TILE_CELLS, type TileRivers } from '@map/scene';
import { Fingerprint } from '@map/shared';
import { ContentDigest } from '../content-digest';
import { smoothstep } from '../math';
import { sameItems } from '../same-items';
import { type Heights, type HeightTile, tileKey } from './heightfield';
import type { Watercourse } from './watercourses';

const T = SURFACE_TILE_CELLS;
const HALF = 0.5;
/**
 * Numbers per stretch in the index: ax, ay, bx, by, then at a and at b in turn: half the
 * water's width, its level, how deep its banks hold it, how far its valley falls to it, and how
 * many times its usual width the valley is. Then 1 where a marsh holds the water.
 */
const STRETCH = 15;
const HALVES = 4;
const LEVELS = 6;
const BEDS = 8;
const DROPS = 10;
const SPREADS = 12;
const MARSH = 14;
/**
 * The ground is carved along every this-many-th point of a course, fewer still where it is a
 * dry valley: the ground's cells are coarser than a course's bends, a valley is gentler than
 * a bank, and carving costs by the stretch.
 */
const CARVE_EVERY = { wet: 2, dry: 4 } as const;
/** Every point of a course, for the water that is drawn from it. */
const EVERY_POINT = { wet: 1, dry: 1 } as const;

export interface RiverOptions {
	generator: WatercourseGenerator;
	metersPerMm: number;
}

/** Carved tiles from previous runs, reused while what a tile is carved from stands. */
export class RiverCache {
	/** The whole result as last built: returned as is while nothing it reads has changed. */
	last?: { ground: Heights; courses: readonly Watercourse[]; heights: Heights };
	/**
	 * For each tile, what it was last carved from and what came of it. While the ground under
	 * it and every course that could reach it are the very same objects, so is the result, and
	 * nothing about the tile needs looking at.
	 */
	settled = new Map<string, Settled>();
	/** Where each course runs: worked out once for as long as the course stands. */
	spans = new WeakMap<Watercourse, CourseSpan>();
}

interface Settled {
	ground: HeightTile;
	courses: readonly Watercourse[];
	/** How tiles were carved: the generator and the scale, as a digest. */
	key: string;
	/** The tile as carved, or nothing where no course came near and the ground stands as it was. */
	carved: HeightTile | undefined;
	/** A digest of what it was carved from: the ground, and the stretches near it and cut along. */
	reads?: string;
}

interface CourseSpan {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
	widestHalfM: number;
	/** How many times its usual width the valley is at its widest. */
	widestSpread: number;
}

function spanOf({ course, halves, spreads }: Watercourse): CourseSpan {
	const span = {
		minX: Number.POSITIVE_INFINITY,
		minY: Number.POSITIVE_INFINITY,
		maxX: Number.NEGATIVE_INFINITY,
		maxY: Number.NEGATIVE_INFINITY,
		widestHalfM: 0,
		widestSpread: spreads?.reduce((most, spread) => Math.max(most, spread)) ?? 1,
	};
	for (let i = 0; i < halves.length; i++) {
		const x = course[i * 2] ?? 0;
		const y = course[i * 2 + 1] ?? 0;
		span.minX = Math.min(span.minX, x);
		span.maxX = Math.max(span.maxX, x);
		span.minY = Math.min(span.minY, y);
		span.maxY = Math.max(span.maxY, y);
		span.widestHalfM = Math.max(span.widestHalfM, halves[i] ?? 0);
	}
	return span;
}

/** The courses near a tile, and the most times its usual width that a valley of theirs is. */
interface NearCourses {
	courses: Watercourse[];
	widestSpread: number;
}

const NONE_NEAR: NearCourses = { courses: [], widestSpread: 1 };

/**
 * For each tile, the courses that could come near enough to matter to it, in the order given:
 * every course whose span, widened by its water and how far it can matter, takes in the tile's
 * center. More than `nearDigest` finds near, never fewer.
 */
function coursesByTile(
	courses: readonly Watercourse[],
	cellM: number,
	reachOf: (widestSpread: number) => number,
	spans: WeakMap<Watercourse, CourseSpan>,
): Map<string, NearCourses> {
	const tileM = T * cellM;
	const byTile = new Map<string, NearCourses>();
	for (const course of courses) {
		let span = spans.get(course);
		if (!span) {
			span = spanOf(course);
			spans.set(course, span);
		}
		const { widestSpread } = span;
		const widened = tileM * Math.SQRT1_2 + reachOf(widestSpread) + span.widestHalfM;
		const firstTi = Math.ceil((span.minX - widened) / tileM - HALF);
		const lastTi = Math.floor((span.maxX + widened) / tileM - HALF);
		const firstTj = Math.ceil((span.minY - widened) / tileM - HALF);
		const lastTj = Math.floor((span.maxY + widened) / tileM - HALF);
		for (let tj = firstTj; tj <= lastTj; tj++) {
			for (let ti = firstTi; ti <= lastTi; ti++) {
				const id = tileKey(ti, tj);
				const near = byTile.get(id);
				if (near) {
					near.courses.push(course);
					near.widestSpread = Math.max(near.widestSpread, widestSpread);
				} else {
					byTile.set(id, { courses: [course], widestSpread });
				}
			}
		}
	}
	return byTile;
}

/** Every stretch of every course, sorted into square buckets, so a point meets only those near it. */
class Stretches {
	readonly values: Float64Array;
	readonly widestHalfM: number;
	private readonly bucketM: number;
	private readonly i0: number;
	private readonly j0: number;
	private readonly wide: number;
	private readonly high: number;
	private readonly start: Int32Array;
	private readonly members: Int32Array;

	/**
	 * Stretches between every `every`-th point of each course: one count where it carries
	 * water, another along its dry valley. Where the water begins is always a point.
	 */
	constructor(
		courses: readonly Watercourse[],
		bucketM: number,
		every: { wet: number; dry: number },
	) {
		const pointsOf = ({ course, halves }: Watercourse) => {
			const last = course.length / 2 - 1;
			const points: number[] = [];
			for (let i = 0; i < last; ) {
				points.push(i);
				if ((halves[i] ?? 0) > 0) {
					i += every.wet;
				} else {
					// Along the dry valley, as far as the last point before the water begins.
					const from = i;
					do i++;
					while (i < last && i - from < every.dry && (halves[i + 1] ?? 0) <= 0);
				}
			}
			if (last >= 0) points.push(last);
			return points;
		};
		let count = 0;
		for (const course of courses) count += Math.max(0, pointsOf(course).length - 1);
		this.values = new Float64Array(count * STRETCH);
		this.bucketM = bucketM;
		let minX = Number.POSITIVE_INFINITY;
		let minY = Number.POSITIVE_INFINITY;
		let maxX = Number.NEGATIVE_INFINITY;
		let maxY = Number.NEGATIVE_INFINITY;
		let widest = 0;
		let s = 0;
		for (const watercourse of courses) {
			const { course, halves, levels, beds, drops, spreads } = watercourse;
			const points = pointsOf(watercourse);
			for (let i = 0; i + 1 < points.length; i++) {
				for (const at of [0, 1]) {
					const end = points[i + at] ?? 0;
					const x = course[end * 2] ?? 0;
					const y = course[end * 2 + 1] ?? 0;
					this.values[s + at * 2] = x;
					this.values[s + at * 2 + 1] = y;
					this.values[s + HALVES + at] = halves[end] ?? 0;
					this.values[s + LEVELS + at] = levels[end] ?? 0;
					this.values[s + BEDS + at] = beds[end] ?? 0;
					this.values[s + DROPS + at] = drops[end] ?? 0;
					this.values[s + SPREADS + at] = spreads?.[end] ?? 1;
					minX = Math.min(minX, x);
					maxX = Math.max(maxX, x);
					minY = Math.min(minY, y);
					maxY = Math.max(maxY, y);
					widest = Math.max(widest, halves[end] ?? 0);
				}
				this.values[s + MARSH] = watercourse.marsh ? 1 : 0;
				s += STRETCH;
			}
		}
		this.widestHalfM = widest;
		this.i0 = count > 0 ? Math.floor(minX / bucketM) : 0;
		this.j0 = count > 0 ? Math.floor(minY / bucketM) : 0;
		this.wide = count > 0 ? Math.floor(maxX / bucketM) - this.i0 + 1 : 0;
		this.high = count > 0 ? Math.floor(maxY / bucketM) - this.j0 + 1 : 0;
		this.start = new Int32Array(this.wide * this.high + 1);
		this.eachBucket((bucket) => {
			this.start[bucket + 1] = (this.start[bucket + 1] ?? 0) + 1;
		});
		for (let b = 1; b < this.start.length; b++) {
			this.start[b] = (this.start[b] ?? 0) + (this.start[b - 1] ?? 0);
		}
		this.members = new Int32Array(this.start.at(-1) ?? 0);
		const filled = Int32Array.from(this.start);
		this.eachBucket((bucket, stretch) => {
			this.members[filled[bucket] ?? 0] = stretch;
			filled[bucket] = (filled[bucket] ?? 0) + 1;
		});
	}

	/** Visits every bucket each stretch's bounds touch. */
	private eachBucket(visit: (bucket: number, stretch: number) => void): void {
		for (let s = 0; s < this.values.length; s += STRETCH) {
			const ax = this.values[s] ?? 0;
			const ay = this.values[s + 1] ?? 0;
			const bx = this.values[s + 2] ?? 0;
			const by = this.values[s + 3] ?? 0;
			const fromI = Math.floor(Math.min(ax, bx) / this.bucketM) - this.i0;
			const toI = Math.floor(Math.max(ax, bx) / this.bucketM) - this.i0;
			const fromJ = Math.floor(Math.min(ay, by) / this.bucketM) - this.j0;
			const toJ = Math.floor(Math.max(ay, by) / this.bucketM) - this.j0;
			for (let j = fromJ; j <= toJ; j++) {
				for (let i = fromI; i <= toI; i++) visit(j * this.wide + i, s);
			}
		}
	}

	/**
	 * Visits each stretch that may lie within `withinM` of a point: how far the point is from
	 * its axis, and where along it. A stretch crossing several buckets may be visited again.
	 */
	each(
		x: number,
		y: number,
		withinM: number,
		visit: (stretch: number, axisM: number, along: number) => void,
	): void {
		const fromI = Math.max(0, Math.floor((x - withinM) / this.bucketM) - this.i0);
		const toI = Math.min(this.wide - 1, Math.floor((x + withinM) / this.bucketM) - this.i0);
		const fromJ = Math.max(0, Math.floor((y - withinM) / this.bucketM) - this.j0);
		const toJ = Math.min(this.high - 1, Math.floor((y + withinM) / this.bucketM) - this.j0);
		for (let j = fromJ; j <= toJ; j++) {
			for (let i = fromI; i <= toI; i++) {
				const bucket = j * this.wide + i;
				const end = this.start[bucket + 1] ?? 0;
				for (let at = this.start[bucket] ?? 0; at < end; at++) {
					const s = this.members[at] ?? 0;
					const ax = this.values[s] ?? 0;
					const ay = this.values[s + 1] ?? 0;
					const dx = (this.values[s + 2] ?? 0) - ax;
					const dy = (this.values[s + 3] ?? 0) - ay;
					const lengthSquared = dx * dx + dy * dy;
					const along =
						lengthSquared > 0
							? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / lengthSquared))
							: 0;
					const offX = x - ax - dx * along;
					const offY = y - ay - dy * along;
					visit(s, Math.sqrt(offX * offX + offY * offY), along);
				}
			}
		}
	}

	/** Every stretch that may come within the given bounds, once each, in a fixed order. */
	within(minX: number, minY: number, maxX: number, maxY: number): number[] {
		const fromI = Math.max(0, Math.floor(minX / this.bucketM) - this.i0);
		const toI = Math.min(this.wide - 1, Math.floor(maxX / this.bucketM) - this.i0);
		const fromJ = Math.max(0, Math.floor(minY / this.bucketM) - this.j0);
		const toJ = Math.min(this.high - 1, Math.floor(maxY / this.bucketM) - this.j0);
		const found = new Set<number>();
		for (let j = fromJ; j <= toJ; j++) {
			for (let i = fromI; i <= toI; i++) {
				const bucket = j * this.wide + i;
				const end = this.start[bucket + 1] ?? 0;
				for (let at = this.start[bucket] ?? 0; at < end; at++) found.add(this.members[at] ?? 0);
			}
		}
		return [...found].sort((a, b) => a - b);
	}

	/** A value of a stretch part of the way from its first end to its second. */
	at(stretch: number, first: number, along: number): number {
		const from = this.values[stretch + first] ?? 0;
		return from + ((this.values[stretch + first + 1] ?? 0) - from) * along;
	}

	/** Whether any water runs along a stretch. */
	wet(stretch: number): boolean {
		return (this.values[stretch + HALVES] ?? 0) > 0 || (this.values[stretch + HALVES + 1] ?? 0) > 0;
	}
}

/**
 * The water on and near a tile as the scene carries it (see `RIVERS`), or nothing when none
 * runs near.
 */
function tileRivers(tile: HeightTile, cellM: number, stretches: Stretches): TileRivers | undefined {
	const bucketCells = T / RIVERS.buckets;
	// Half a bucket's diagonal, the farthest any of its points lies from its center, and the
	// margin beyond.
	const reachM = (bucketCells * Math.SQRT1_2 + RIVERS.marginCells) * cellM;
	const originX = tile.ti * T * cellM;
	const originY = tile.tj * T * cellM;
	const near = new Int16Array(RIVERS.buckets * RIVERS.buckets * RIVERS.slots).fill(RIVERS.none);
	/** Each stretch listed, by its place in the engine's index, as its place in the tile's own. */
	const listed = new Map<number, number>();
	const found = new Map<number, number>();
	for (let bj = 0; bj < RIVERS.buckets; bj++) {
		for (let bi = 0; bi < RIVERS.buckets; bi++) {
			const x = originX + (bi + HALF) * bucketCells * cellM;
			const y = originY + (bj + HALF) * bucketCells * cellM;
			found.clear();
			stretches.each(x, y, reachM + stretches.widestHalfM, (stretch, axisM, along) => {
				if (!stretches.wet(stretch)) return;
				const bankM = axisM - stretches.at(stretch, HALVES, along);
				if (bankM <= reachM) found.set(stretch, bankM);
			});
			if (found.size === 0) continue;
			const nearest = [...found].sort(([a, bankA], [b, bankB]) => bankA - bankB || a - b);
			const from = (bj * RIVERS.buckets + bi) * RIVERS.slots;
			nearest.slice(0, RIVERS.slots).forEach(([stretch], slot) => {
				let index = listed.get(stretch);
				if (index === undefined) {
					index = listed.size;
					listed.set(stretch, index);
				}
				near[from + slot] = index;
			});
		}
	}
	if (listed.size === 0) return undefined;
	const out = new Float32Array(listed.size * RIVERS.values);
	const { values } = stretches;
	for (const [stretch, index] of listed) {
		const k = index * RIVERS.values;
		out[k] = ((values[stretch] ?? 0) - originX) / cellM;
		out[k + 1] = ((values[stretch + 1] ?? 0) - originY) / cellM;
		out[k + 2] = ((values[stretch + 2] ?? 0) - originX) / cellM;
		out[k + 3] = ((values[stretch + 3] ?? 0) - originY) / cellM;
		out[k + 4] = (values[stretch + HALVES] ?? 0) / cellM;
		out[k + 5] = (values[stretch + HALVES + 1] ?? 0) / cellM;
		out[k + 6] = values[stretch + MARSH] ?? 0;
	}
	return { stretches: out, near };
}

/** A tile with its ground carved by the courses near it, and the water it carries. */
function carveTile(
	tile: HeightTile,
	cellM: number,
	cut: Stretches,
	/** The stretches of `cut` the tile is cut along: what `cutAlong` gives. */
	along: readonly number[],
	drawn: Stretches,
	{ generator, metersPerMm }: RiverOptions,
): HeightTile {
	const bankM = generator.bankMm * metersPerMm;
	const valleyM = generator.valleyMm * metersPerMm;
	const widestM = generator.widestMm * metersPerMm;
	/** How far a valley reaches from the banks of water this wide: wide water lies in a wide valley. */
	const valleyOf = (halfM: number) =>
		valleyM *
		(generator.valleyNarrowest +
			(1 - generator.valleyNarrowest) * Math.sqrt(Math.min(1, (halfM * 2) / widestM)));
	// Ground cover keeps clear of the banks by a share of the valley's width: wide water
	// clears a wide way through a forest, a thread hardly parts the trees.
	const clearOfValley = generator.clearMm / generator.valleyMm;
	const heights = Float32Array.from(tile.heights);
	const clear = new Float32Array(T * T).fill(1);
	const originX = tile.ti * T * cellM;
	const originY = tile.tj * T * cellM;
	const { values } = cut;
	for (const s of along) {
		const ax = values[s] ?? 0;
		const ay = values[s + 1] ?? 0;
		const dx = (values[s + 2] ?? 0) - ax;
		const dy = (values[s + 3] ?? 0) - ay;
		const lengthSquared = dx * dx + dy * dy;
		const wet = cut.wet(s);
		const halfA = values[s + HALVES] ?? 0;
		const halfRun = (values[s + HALVES + 1] ?? 0) - halfA;
		const levelA = values[s + LEVELS] ?? 0;
		const levelRun = (values[s + LEVELS + 1] ?? 0) - levelA;
		const bedA = values[s + BEDS] ?? 0;
		const bedRun = (values[s + BEDS + 1] ?? 0) - bedA;
		const dropA = values[s + DROPS] ?? 0;
		const dropRun = (values[s + DROPS + 1] ?? 0) - dropA;
		const spreadA = values[s + SPREADS] ?? 1;
		const spreadB = values[s + SPREADS + 1] ?? 1;
		const valleyA = valleyOf(halfA) * spreadA;
		const valleyRun = valleyOf(halfA + halfRun) * spreadB - valleyA;
		// Only the cells the stretch's valley can reach are visited.
		const farthestM = Math.max(valleyA, valleyA + valleyRun) + Math.max(halfA, halfA + halfRun);
		const cellOf = (m: number) => Math.floor(m / cellM - HALF);
		const fromI = Math.max(0, cellOf(Math.min(ax, ax + dx) - farthestM - originX) + 1);
		const toI = Math.min(T - 1, cellOf(Math.max(ax, ax + dx) + farthestM - originX));
		const fromJ = Math.max(0, cellOf(Math.min(ay, ay + dy) - farthestM - originY) + 1);
		const toJ = Math.min(T - 1, cellOf(Math.max(ay, ay + dy) + farthestM - originY));
		for (let lj = fromJ; lj <= toJ; lj++) {
			const y = originY + (lj + HALF) * cellM;
			for (let li = fromI; li <= toI; li++) {
				const cell = lj * T + li;
				const height = tile.heights[cell] ?? 0;
				if (height <= 0) continue;
				const x = originX + (li + HALF) * cellM;
				const along =
					lengthSquared > 0
						? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / lengthSquared))
						: 0;
				const offX = x - ax - dx * along;
				const offY = y - ay - dy * along;
				const fromBank = Math.sqrt(offX * offX + offY * offY) - (halfA + halfRun * along);
				const valleyHereM = valleyA + valleyRun * along;
				if (fromBank >= valleyHereM) continue;
				if (wet) {
					const usualM = valleyHereM / (spreadA + (spreadB - spreadA) * along);
					const cover = smoothstep(fromBank / (usualM * clearOfValley));
					if (cover < (clear[cell] ?? 0)) clear[cell] = cover;
				}
				const out = Math.max(0, fromBank);
				const level = levelA + levelRun * along;
				const bed = bedA + bedRun * along;
				const drop = dropA + dropRun * along;
				// Through high ground a valley narrows to a gorge: the higher the ground stands
				// over the banks, the nearer the course it is left as it was.
				const over = Math.max(0, height - level - bed - drop);
				const valleyReachM = valleyHereM / (1 + over / generator.gorgeM);
				if (out >= valleyReachM) continue;
				const across = smoothstep(out / valleyReachM);
				// The land falls to the banks' tops across the valley, then down the banks to the
				// water. Ground standing higher is cut down to that, more gently the farther out.
				const floor = level + bed * smoothstep(out / bankM) + drop * across;
				if (height <= floor) continue;
				const carvedTo = height - (height - floor) * (1 - across);
				if (carvedTo < (heights[cell] ?? 0)) heights[cell] = carvedTo;
			}
		}
	}
	const rivers = tileRivers(tile, cellM, drawn);
	// The ground it was carved from, and what carving made of it.
	const fingerprint = new ContentDigest()
		.addString(tile.fingerprint)
		.addField(heights)
		.addField(clear)
		.addField(rivers?.stretches)
		.addField(rivers?.near)
		.digest();
	return { ...tile, fingerprint, heights, clear, ...(rivers ? { rivers } : {}) };
}

/** The stretches a tile's ground is cut along: every one whose valley can reach into it. */
function cutAlong(tile: HeightTile, cellM: number, valleyM: number, cut: Stretches): number[] {
	const reachM = valleyM + cut.widestHalfM;
	const originX = tile.ti * T * cellM;
	const originY = tile.tj * T * cellM;
	return cut.within(
		originX - reachM,
		originY - reachM,
		originX + T * cellM + reachM,
		originY + T * cellM + reachM,
	);
}

/**
 * A digest of the stretches a tile's ground is cut along, to the last bit. They are not the
 * stretches its water is drawn from: they join every few points of a course, counted from its
 * head and from where its water begins. A course that begins one point farther off is cut
 * along other points all the way down, where it is drawn exactly as it was.
 */
function cutDigest(along: readonly number[], { values }: Stretches): string {
	const digest = new Fingerprint().add(along.length);
	for (const stretch of along) {
		for (let k = 0; k < STRETCH; k++) digest.addNumber(values[stretch + k] ?? 0);
	}
	return digest.digest();
}

/** A tile's own digest of the courses drawn near it: every stretch whose water can show on the tile. */
function nearDigest(
	tile: HeightTile,
	cellM: number,
	reachM: number,
	stretches: Stretches,
): string | undefined {
	const centerX = (tile.ti + HALF) * T * cellM;
	const centerY = (tile.tj + HALF) * T * cellM;
	// Half a tile's diagonal: the farthest any of its points lies from its center.
	const withinM = T * cellM * Math.SQRT1_2 + reachM;
	const near = new Set<number>();
	stretches.each(centerX, centerY, withinM + stretches.widestHalfM, (stretch, axisM, along) => {
		if (axisM - stretches.at(stretch, HALVES, along) <= withinM) near.add(stretch);
	});
	if (near.size === 0) return undefined;
	const digest = new Fingerprint();
	// Whole numbers of centimeters tell any two stretches apart.
	const CENTIMETERS = 100;
	for (const stretch of [...near].sort((a, b) => a - b)) {
		for (let k = 0; k < STRETCH; k++) {
			digest.add(Math.round((stretches.values[stretch + k] ?? 0) * CENTIMETERS));
		}
	}
	return digest.digest();
}

/**
 * The heights with every watercourse carved in. Tiles no course comes near are the very same
 * objects as before.
 */
export function carved(
	ground: Heights,
	courses: readonly Watercourse[],
	options: RiverOptions,
	cache: RiverCache,
): Heights {
	if (courses.length === 0) {
		cache.settled.clear();
		cache.last = undefined;
		return ground;
	}
	if (cache.last?.ground === ground && cache.last.courses === courses) return cache.last.heights;
	const { generator, metersPerMm } = options;
	const { cellM } = ground;
	const valleyM = generator.valleyMm * metersPerMm;
	const listedM = (T / RIVERS.buckets + RIVERS.marginCells) * cellM;
	/** The farthest a stretch can matter to a tile: its valley, or its place in a bucket's list. */
	const reachOf = (widestSpread: number) => Math.max(valleyM * widestSpread, listedM);
	// The stretches of every course are sorted out only if some tile has to be looked at.
	let sorted: { drawn: Stretches; cut: Stretches } | undefined;
	const stretches = () => {
		sorted ??= {
			drawn: new Stretches(courses, reachOf(1), EVERY_POINT),
			cut: new Stretches(courses, reachOf(1), CARVE_EVERY),
		};
		return sorted;
	};
	// Tiles are fingerprinted with a digest of how they are carved, worked out once.
	const key = new Fingerprint().addString(JSON.stringify({ generator, metersPerMm })).digest();
	const near = coursesByTile(courses, cellM, reachOf, cache.spans);
	const tiles = new Map<string, HeightTile>();
	const settled = new Map<string, Settled>();
	for (const [id, tile] of ground.tiles) {
		const { courses: nearby, widestSpread } = near.get(id) ?? NONE_NEAR;
		const held = cache.settled.get(id);
		let carvedTile: HeightTile | undefined;
		let reads: string | undefined;
		if (held && held.ground === tile && held.key === key && sameItems(held.courses, nearby)) {
			carvedTile = held.carved;
			reads = held.reads;
		} else {
			const { drawn, cut } = stretches();
			const digest = nearDigest(tile, cellM, reachOf(widestSpread), drawn);
			if (digest !== undefined) {
				const along = cutAlong(tile, cellM, valleyM * widestSpread, cut);
				reads = new Fingerprint()
					.addString(key)
					.addString(tile.fingerprint)
					.addString(digest)
					.addString(cutDigest(along, cut))
					.digest();
				const known = held?.carved;
				if (known && held?.reads === reads) {
					carvedTile = known;
				} else {
					const made = carveTile(tile, cellM, cut, along, drawn, options);
					// Carved from other stretches to the same ground and water, it is the tile it was.
					carvedTile = known?.fingerprint === made.fingerprint ? known : made;
				}
			}
		}
		settled.set(id, {
			ground: tile,
			courses: nearby,
			key,
			carved: carvedTile,
			...(reads === undefined ? {} : { reads }),
		});
		tiles.set(id, carvedTile ?? tile);
	}
	cache.settled = settled;
	const heights = { ...ground, tiles };
	cache.last = { ground, courses, heights };
	return heights;
}
