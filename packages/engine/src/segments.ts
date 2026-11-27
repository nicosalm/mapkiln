// Line segments sorted into buckets, for asking how far a point is from the nearest one. A
// raster distance is only good to half a cell; where an edge is drawn from distances (the
// shore), it has to be measured from the outline itself.
import type { Fingerprint } from '@map/shared';
import type { Paths64 } from 'clipper2-ts';
import { WORD_DIGEST } from './grid';

const COORDINATES = 4;
/** A coordinate is a 64-bit number: two 32-bit words. */
const WORDS_PER_COORDINATE = 2;

export class SegmentIndex {
	/** Each segment as ax, ay, bx, by in meters. */
	private readonly segments: Float64Array;
	private readonly bucketM: number;
	private readonly i0: number;
	private readonly j0: number;
	private readonly wide: number;
	private readonly high: number;
	private readonly start: Int32Array;
	private readonly members: Int32Array;
	/**
	 * Each bucket's segments told apart by two words, worked out the first time a bucket is
	 * asked for: only a heightfield asks.
	 */
	private digests?: { words: Int32Array; a: Int32Array; b: Int32Array; done: Uint8Array };

	/** Every edge of closed paths given in units of `quantumM`, in square buckets `bucketM` wide. */
	constructor(paths: Paths64, quantumM: number, bucketM: number) {
		let count = 0;
		for (const path of paths) count += path.length;
		this.segments = new Float64Array(count * COORDINATES);
		this.bucketM = bucketM;
		let minX = Number.POSITIVE_INFINITY;
		let minY = Number.POSITIVE_INFINITY;
		let maxX = Number.NEGATIVE_INFINITY;
		let maxY = Number.NEGATIVE_INFINITY;
		let s = 0;
		for (const path of paths) {
			for (let k = 0; k < path.length; k++) {
				const a = path[k];
				const b = path[(k + 1) % path.length];
				if (!a || !b) continue;
				const ax = a.x * quantumM;
				const ay = a.y * quantumM;
				this.segments[s] = ax;
				this.segments[s + 1] = ay;
				this.segments[s + 2] = b.x * quantumM;
				this.segments[s + 3] = b.y * quantumM;
				s += COORDINATES;
				minX = Math.min(minX, ax);
				maxX = Math.max(maxX, ax);
				minY = Math.min(minY, ay);
				maxY = Math.max(maxY, ay);
			}
		}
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
		this.eachBucket((bucket, segment) => {
			this.members[filled[bucket] ?? 0] = segment;
			filled[bucket] = (filled[bucket] ?? 0) + 1;
		});
	}

	/** Visits every bucket each segment's bounds touch. */
	private eachBucket(visit: (bucket: number, segment: number) => void): void {
		for (let s = 0; s < this.segments.length; s += COORDINATES) {
			const ax = this.segments[s] ?? 0;
			const ay = this.segments[s + 1] ?? 0;
			const bx = this.segments[s + 2] ?? 0;
			const by = this.segments[s + 3] ?? 0;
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
	 * Adds to a fingerprint every segment `distance` can read from anywhere in a rectangle given
	 * in meters: those of the buckets the rectangle touches, each with where it lies. Two
	 * indexes that add the same answer alike everywhere in it.
	 */
	addWithin(print: Fingerprint, minX: number, minY: number, maxX: number, maxY: number): void {
		const fromI = Math.max(0, Math.floor(minX / this.bucketM) - this.i0);
		const toI = Math.min(this.wide - 1, Math.floor(maxX / this.bucketM) - this.i0);
		const fromJ = Math.max(0, Math.floor(minY / this.bucketM) - this.j0);
		const toJ = Math.min(this.high - 1, Math.floor(maxY / this.bucketM) - this.j0);
		for (let j = fromJ; j <= toJ; j++) {
			for (let i = fromI; i <= toI; i++) {
				const bucket = j * this.wide + i;
				if (this.start[bucket] === this.start[bucket + 1]) continue;
				const digests = this.digestOf(bucket);
				print
					.add(i + this.i0)
					.add(j + this.j0)
					.add(digests.a[bucket] ?? 0)
					.add(digests.b[bucket] ?? 0);
			}
		}
	}

	/**
	 * The words that tell a bucket's segments apart: every bit of every coordinate, read as
	 * 32-bit words. A whole coastline is read whenever it changes, and a tile reads a bucket
	 * at a time.
	 */
	private digestOf(bucket: number): { a: Int32Array; b: Int32Array } {
		const buckets = this.wide * this.high;
		this.digests ??= {
			words: new Int32Array(this.segments.buffer),
			a: new Int32Array(buckets),
			b: new Int32Array(buckets),
			done: new Uint8Array(buckets),
		};
		const { digests } = this;
		if (digests.done[bucket] === 1) return digests;
		const { words } = digests;
		const { seedA, seedB, primeA, primeB, shift } = WORD_DIGEST;
		const wordsPerSegment = COORDINATES * WORDS_PER_COORDINATE;
		let a: number = seedA;
		let b: number = seedB;
		const end = this.start[bucket + 1] ?? 0;
		for (let at = this.start[bucket] ?? 0; at < end; at++) {
			const from = (this.members[at] ?? 0) * WORDS_PER_COORDINATE;
			for (let w = from; w < from + wordsPerSegment; w++) {
				const word = words[w] ?? 0;
				a = Math.imul(a ^ word, primeA);
				b = Math.imul(b + word, primeB);
				b ^= b >>> shift;
			}
		}
		digests.a[bucket] = a;
		digests.b[bucket] = b;
		digests.done[bucket] = 1;
		return digests;
	}

	/** Distance from a point to the nearest segment, or `withinM` when none is that near. */
	distance(x: number, y: number, withinM: number): number {
		let best = withinM * withinM;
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
					const ax = this.segments[s] ?? 0;
					const ay = this.segments[s + 1] ?? 0;
					const dx = (this.segments[s + 2] ?? 0) - ax;
					const dy = (this.segments[s + 3] ?? 0) - ay;
					const lengthSquared = dx * dx + dy * dy;
					const along =
						lengthSquared > 0
							? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / lengthSquared))
							: 0;
					const offX = x - ax - dx * along;
					const offY = y - ay - dy * along;
					best = Math.min(best, offX * offX + offY * offY);
				}
			}
		}
		return Math.sqrt(best);
	}
}
