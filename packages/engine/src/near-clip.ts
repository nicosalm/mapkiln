// Clipping a large set of rings by a small one. A stroke changes the land only where it
// lies, yet the clipper reads every vertex of everything it is given: on a continent of one
// ring that is the whole coast, for every stroke ever painted. Here only the rings a clip
// comes near are sent, and of those only the stretches near it: each stretch far from the clip
// is stood in for by a few straight chords, and put back once the clipper is done.
//
// What comes out is what clipping everything gives, to the last point and in the same order
// (the sign of a zero aside, which nothing that follows tells apart). That holds because the
// clipper works by place: far from the clip it only passes vertices through. Four things
// about it reach farther, and each is reproduced:
//   - a point is land or not by every ring around it: a ring left out that lies around the
//     clip is stood in for by a box around everything sent;
//   - where two edges cross is worked out within the band between two neighboring heights
//     of vertices, of any ring: every such height the clip spans is given to the clipper by
//     a comb of vertices standing off to one side;
//   - a ring comes out starting after its topmost vertex, and rings come out lowest first:
//     a ring that comes back is turned to start after its own top once it is whole again,
//     and takes its place among those left out by how low it reaches;
//   - a ring the clipper cleaned up may start anywhere, and the next pass starts it after
//     its top: a ring left out is turned the same way, and a ring that comes back cleaned
//     up is not vouched for.
// Whenever any of this cannot be made sure of, nothing is returned and the caller clips
// everything.
//
// One thing is not reproduced, and is better not: run again over rings it made, the clipper
// now and then takes the tip off a spike thinner than a coordinate unit, or joins a sliver it
// left touching a ring to that ring. Clipping everything does that to every ring at every
// stroke, wherever the stroke lies; here what is left out is left as it is, even where it
// touches a ring the stroke comes near elsewhere. Over thousands of strokes of random worlds
// that is one vertex's difference, and the land rasterizes the same either way.
import type { ClipType, Path64, Paths64, Point64 } from 'clipper2-ts';

/** Clips every ring of the subject: what `clipNear` must give, and what it uses on what it sends. */
export type ClipWhole = (clipType: ClipType, subject: Paths64, clip: Paths64) => Paths64;

export const NEAR_CLIP = {
	/** A subject with fewer points than this is clipped whole: sparing it saves nothing. */
	fromPoints: 1024,
	/** Edges within this many coordinate units of the clip's bounds count as near it. */
	reachUnits: 2,
	/** A far stretch is stood in for by a chord when that spares at least this many points. */
	chordSpares: 3,
	/** The box and the comb stand this many units clear of what is sent. */
	clearUnits: 8,
	/** The comb's teeth stand this many units from its back. */
	combUnits: 4,
	/** Chords that cross something sent are cut in two, this many times over at most. */
	refinements: 16,
} as const;

interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

/** What is asked of a ring again and again. */
interface RingFacts extends Box {
	/** Whether it winds the way an outer ring does: a hole winds the other way. */
	outer: boolean;
	/**
	 * The ring as a pass of the clipper that changes nothing of it leaves it: starting after
	 * its topmost vertex. Nothing where its top is level in a way whose outcome is not known.
	 */
	settled: Path64 | undefined;
}

const ringFacts = new WeakMap<Path64, RingFacts>();

function emptyBox(): Box {
	return {
		left: Number.POSITIVE_INFINITY,
		top: Number.POSITIVE_INFINITY,
		right: Number.NEGATIVE_INFINITY,
		bottom: Number.NEGATIVE_INFINITY,
	};
}

function stretch(box: Box, x: number, y: number): void {
	if (x < box.left) box.left = x;
	if (x > box.right) box.right = x;
	if (y < box.top) box.top = y;
	if (y > box.bottom) box.bottom = y;
}

function boxOf(rings: Paths64): Box {
	const box = emptyBox();
	for (const ring of rings) for (const { x, y } of ring) stretch(box, x, y);
	return box;
}

/**
 * Where a ring ends once a pass of the clipper has left it alone: at its topmost vertex. Of a
 * level top edge it ends with the edge's last vertex, going round; of several peaks equally
 * high, with the easternmost. Nothing for any other tie.
 */
function endOf(ring: Path64, top: number): number | undefined {
	const n = ring.length;
	const isTop = (i: number) => ring[i % n]?.y === top;
	let ends = 0;
	let end = -1;
	let tied = 0;
	for (let i = 0; i < n; i++) {
		if (!isTop(i)) continue;
		tied += 1;
		if (isTop(i + 1)) continue;
		ends += 1;
		if (end < 0 || (ring[i]?.x ?? 0) > (ring[end]?.x ?? 0)) end = i;
	}
	return ends === 1 || ends === tied ? end : undefined;
}

function factsOf(ring: Path64): RingFacts {
	let facts = ringFacts.get(ring);
	if (!facts) {
		const box = emptyBox();
		let twiceArea = 0;
		let a = ring[ring.length - 1];
		for (const b of ring) {
			stretch(box, b.x, b.y);
			if (a) twiceArea += (a.x + b.x) * (a.y - b.y);
			a = b;
		}
		const end = endOf(ring, box.top);
		const settled =
			end === undefined
				? undefined
				: end === ring.length - 1
					? ring
					: [...ring.slice(end + 1), ...ring.slice(0, end + 1)];
		// The clipper counts a ring as an outer one when its area comes out above nothing.
		facts = { ...box, outer: twiceArea < 0, settled };
		ringFacts.set(ring, facts);
		if (settled && settled !== ring) ringFacts.set(settled, { ...facts, settled });
	}
	return facts;
}

function boxesMeet(a: Box, b: Box): boolean {
	return a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
}

function grown(box: Box, by: number): Box {
	return { left: box.left - by, top: box.top - by, right: box.right + by, bottom: box.bottom + by };
}

function holds(box: Box, { x, y }: Point64): boolean {
	return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
}

/** Which side of the line from a to b a point lies on: positive, negative, or zero on it. */
function side(a: Point64, b: Point64, px: number, py: number): number {
	return (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
}

/** Whether the edge from a to b has any point in a box, its rim included. Exact in whole units. */
function edgeMeetsBox(a: Point64, b: Point64, box: Box): boolean {
	if (a.x < box.left && b.x < box.left) return false;
	if (a.x > box.right && b.x > box.right) return false;
	if (a.y < box.top && b.y < box.top) return false;
	if (a.y > box.bottom && b.y > box.bottom) return false;
	if (holds(box, a) || holds(box, b)) return true;
	// Neither end is inside: the edge meets the box unless all four corners lie to one side.
	const s1 = side(a, b, box.left, box.top);
	const s2 = side(a, b, box.right, box.top);
	const s3 = side(a, b, box.right, box.bottom);
	const s4 = side(a, b, box.left, box.bottom);
	return !((s1 > 0 && s2 > 0 && s3 > 0 && s4 > 0) || (s1 < 0 && s2 < 0 && s3 < 0 && s4 < 0));
}

/** Whether two edges share any point, their ends included. Exact in whole units. */
function edgesMeet(a: Point64, b: Point64, c: Point64, d: Point64): boolean {
	if (Math.max(a.x, b.x) < Math.min(c.x, d.x) || Math.max(c.x, d.x) < Math.min(a.x, b.x)) {
		return false;
	}
	if (Math.max(a.y, b.y) < Math.min(c.y, d.y) || Math.max(c.y, d.y) < Math.min(a.y, b.y)) {
		return false;
	}
	const c1 = side(a, b, c.x, c.y);
	const d1 = side(a, b, d.x, d.y);
	if ((c1 > 0 && d1 > 0) || (c1 < 0 && d1 < 0)) return false;
	const a2 = side(c, d, a.x, a.y);
	const b2 = side(c, d, b.x, b.y);
	return !((a2 > 0 && b2 > 0) || (a2 < 0 && b2 < 0));
}

/** Whether a point lies inside a ring it does not lie on. */
function ringHolds(ring: Path64, x: number, y: number): boolean {
	let inside = false;
	let a = ring[ring.length - 1];
	for (const b of ring) {
		if (a && a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) {
			inside = !inside;
		}
		a = b;
	}
	return inside;
}

/** A ring a clip comes near, and which of its vertices are sent to the clipper. */
interface Near {
	ring: Path64;
	/** For each vertex, whether it is sent; the stretch between two sent vertices is stood in for by the edge between them. */
	sent: Uint8Array;
}

/** An edge as sent: one of a ring's own, or a chord across the vertices left out between its ends. */
interface Sent {
	near: Near;
	/** The vertices of the ring it runs between. */
	from: number;
	to: number;
	a: Point64;
	b: Point64;
	chord: boolean;
}

/**
 * Marks the vertices of a ring that are sent, to start with: the ends of every edge in the
 * box of the near edges, and along each far stretch the ends of the longest runs whose own
 * boxes keep clear of the box of what is kept. Whatever a chord across such a run sweeps over
 * lies in the run's box, so nothing kept as it is can come to lie on the wrong side of it.
 */
function firstSent(ring: Path64, nearBox: Box, keptBox: Box): Uint8Array {
	const n = ring.length;
	const sent = new Uint8Array(n);
	const at = (k: number) => ring[k % n] as Point64;
	for (let i = 0; i < n; i++) {
		if (edgeMeetsBox(at(i), at(i + 1), nearBox)) {
			sent[i] = 1;
			sent[(i + 1) % n] = 1;
		}
	}
	const start = sent.indexOf(1);
	if (start < 0) return sent;
	// Between two vertices already sent, runs are taken greedily from the first.
	const end = start + n;
	for (let k = start; k < end; ) {
		let last = k + 1;
		while (sent[last % n] === 0) last += 1;
		for (let pos = k; pos < last - 1; ) {
			const from = at(pos);
			let to = pos;
			if (!holds(keptBox, from)) {
				const reach: Box = { left: from.x, top: from.y, right: from.x, bottom: from.y };
				while (to < last) {
					const { x, y } = at(to + 1);
					const wider: Box = { ...reach };
					stretch(wider, x, y);
					if (boxesMeet(wider, keptBox)) break;
					stretch(reach, x, y);
					to += 1;
				}
			}
			pos = Math.max(to, pos + 1);
			sent[pos % n] = 1;
		}
		k = last;
	}
	return sent;
}

/** Sends every vertex of a stretch too short for a chord to spare anything worth it. */
function fillShort({ ring, sent }: Near): void {
	const n = ring.length;
	const first = sent.indexOf(1);
	if (first < 0) return;
	for (let start = first; start < first + n; ) {
		let next = start + 1;
		while (sent[next % n] === 0) next += 1;
		if (next - start - 1 < NEAR_CLIP.chordSpares) {
			for (let k = start + 1; k < next; k++) sent[k % n] = 1;
		}
		start = next;
	}
}

/** The edges a ring is sent as, in order. */
function edgesOf(near: Near): Sent[] {
	const { ring, sent } = near;
	const n = ring.length;
	const first = sent.indexOf(1);
	const edges: Sent[] = [];
	if (first < 0) return edges;
	let from = first;
	do {
		let to = from + 1;
		while (sent[to % n] === 0) to += 1;
		edges.push({
			near,
			from: from % n,
			to: to % n,
			a: ring[from % n] as Point64,
			b: ring[to % n] as Point64,
			chord: to - from > 1,
		});
		from = to;
	} while (from % n !== first);
	return edges;
}

/**
 * Whether a chord cannot stand in for its stretch: in line with the edge before or after it,
 * which would lose the vertex between them; or meeting another edge sent, other than at the
 * ends it shares with its neighbors.
 */
function chordFails(
	chord: Sent,
	before: Sent,
	after: Sent,
	all: readonly Sent[],
	keptBox: Box,
): boolean {
	const { a, b } = chord;
	if (side(before.a, a, b.x, b.y) === 0 || side(a, b, after.b.x, after.b.y) === 0) return true;
	if (before !== after && edgesMeet(before.a, a, b, after.b)) return true;
	for (const edge of all) {
		if (edge === chord || edge === before || edge === after) continue;
		// Nothing wholly in the kept box can meet a chord: chords keep clear of it.
		if (!edge.chord && holds(keptBox, edge.a) && holds(keptBox, edge.b)) continue;
		if (edgesMeet(a, b, edge.a, edge.b)) return true;
	}
	return false;
}

/** Cuts a chord in two: its middle vertex is sent as well. */
function split({ near, from, to }: Sent): void {
	const n = near.ring.length;
	const span = (to - from + n) % n || n;
	near.sent[(from + (span >> 1)) % n] = 1;
}

/**
 * Which vertices of each ring near the clip are sent: as few as let every chord stand in for
 * its stretch. A chord that fails is cut in two until none does. Nothing where that does not
 * come about.
 */
function standIns(nears: readonly Near[], keptBox: Box): Sent[][] | undefined {
	for (let round = 0; round <= NEAR_CLIP.refinements; round++) {
		const rings = nears.map((one) => {
			fillShort(one);
			return edgesOf(one);
		});
		const all = rings.flat();
		const failing: Sent[] = [];
		for (const edges of rings) {
			if (edges.length < 3) return undefined;
			for (let i = 0; i < edges.length; i++) {
				const edge = edges[i] as Sent;
				if (!edge.chord) continue;
				const before = edges[(i - 1 + edges.length) % edges.length] as Sent;
				const after = edges[(i + 1) % edges.length] as Sent;
				if (chordFails(edge, before, after, all, keptBox)) failing.push(edge);
			}
		}
		if (failing.length === 0) return rings;
		for (const chord of failing) split(chord);
	}
	return undefined;
}

function chordKey(a: Point64, b: Point64): string {
	return `${a.x},${a.y},${b.x},${b.y}`;
}

/**
 * A comb with a vertex at each of the given heights, standing with its back at `right`: all
 * it does is have the clipper work in the bands between those heights.
 */
function combOf(heights: Float64Array, top: number, right: number): Path64 {
	const levels: number[] = [top];
	for (const y of heights) if (y !== levels[levels.length - 1]) levels.push(y);
	const left = right - NEAR_CLIP.combUnits;
	const comb: Path64 = levels.map((y, i) => ({ x: left + (i % 2), y, z: 0 }));
	comb.push({ x: right, y: levels[levels.length - 1] ?? top, z: 0 });
	comb.push({ x: right, y: top, z: 0 });
	return comb;
}

/**
 * What clipping the whole subject by `clip` gives, found by clipping only what lies near
 * `clip`; or nothing, where that cannot be made sure of and the whole must be clipped. The
 * subject is rings as the clipper left them: none crossing another, lowest first.
 */
export function clipNear(
	clipType: ClipType,
	subject: Paths64,
	clip: Paths64,
	whole: ClipWhole,
	fromPoints: number = NEAR_CLIP.fromPoints,
): Paths64 | undefined {
	let points = 0;
	for (const ring of subject) points += ring.length;
	if (points < fromPoints) return undefined;
	const span = boxOf(clip);
	if (!(span.left <= span.right)) return undefined;
	const near = grown(span, NEAR_CLIP.reachUnits);

	// The rings with an edge near the clip, and the box of every such edge.
	const nearBox: Box = { ...near };
	const active = new Set<Path64>();
	for (const ring of subject) {
		if (!boxesMeet(factsOf(ring), near)) continue;
		let a = ring[ring.length - 1] as Point64;
		for (const b of ring) {
			if (edgeMeetsBox(a, b, near)) {
				active.add(ring);
				stretch(nearBox, a.x, a.y);
				stretch(nearBox, b.x, b.y);
			}
			a = b;
		}
	}

	// Rings come lowest first. One left out that lies around the clip counts toward what is
	// land there; so do its holes around the clip, the other way.
	let around = 0;
	let lowest = Number.POSITIVE_INFINITY;
	for (const ring of subject) {
		const facts = factsOf(ring);
		if (facts.bottom > lowest) return undefined;
		lowest = facts.bottom;
		if (active.has(ring)) continue;
		if (!facts.settled) return undefined;
		if (
			facts.left < near.left &&
			facts.right > near.right &&
			facts.top < near.top &&
			facts.bottom > near.bottom &&
			ringHolds(ring, near.left, near.top)
		) {
			around += facts.outer ? 1 : -1;
		}
	}
	if (around !== 0 && around !== 1) return undefined;

	// What is kept as it is: every edge of an active ring in the box of the near edges.
	const keptBox: Box = { ...nearBox };
	for (const ring of active) {
		let a = ring[ring.length - 1] as Point64;
		for (const b of ring) {
			if (edgeMeetsBox(a, b, nearBox)) {
				stretch(keptBox, a.x, a.y);
				stretch(keptBox, b.x, b.y);
			}
			a = b;
		}
	}

	const nears: Near[] = [];
	for (const ring of subject) {
		if (active.has(ring)) nears.push({ ring, sent: firstSent(ring, nearBox, keptBox) });
	}
	const rings = standIns(nears, keptBox);
	if (!rings) return undefined;
	const sent: Paths64 = [];
	const chords = new Map<string, Sent & { found: number }>();
	for (const edges of rings) {
		sent.push(edges.map(({ a }) => a));
		for (const edge of edges) {
			if (!edge.chord) continue;
			const key = chordKey(edge.a, edge.b);
			if (chords.has(key)) return undefined;
			chords.set(key, { ...edge, found: 0 });
		}
	}

	// Everything sent lies in this box; the land around it and the comb stand clear of it.
	const sentBox = boxOf(sent);
	stretch(sentBox, near.left, near.top);
	stretch(sentBox, near.right, near.bottom);
	const landBox = grown(sentBox, NEAR_CLIP.clearUnits);
	let land: Path64 | undefined;
	if (around === 1) {
		// Wound as an outer ring is: the holes sent lie in it.
		land = [
			{ x: landBox.left, y: landBox.top, z: 0 },
			{ x: landBox.right, y: landBox.top, z: 0 },
			{ x: landBox.right, y: landBox.bottom, z: 0 },
			{ x: landBox.left, y: landBox.bottom, z: 0 },
		];
		if (!factsOf(land).outer) land.reverse();
		sent.push(land);
	}

	// The heights of every vertex within the clip's own: the clipper works in the bands
	// between them.
	let heights = new Float64Array(HEIGHTS_AT_FIRST);
	let count = 0;
	for (const ring of subject) {
		const facts = factsOf(ring);
		if (facts.bottom <= span.top || facts.top >= span.bottom) continue;
		for (const point of ring) {
			const { y } = point;
			if (y <= span.top || y >= span.bottom) continue;
			if (count === heights.length) {
				const more = new Float64Array(heights.length * 2);
				more.set(heights);
				heights = more;
			}
			heights[count++] = y;
		}
	}
	const combRight = landBox.left - NEAR_CLIP.clearUnits;
	const comb =
		count > 0 ? combOf(heights.subarray(0, count).sort(), span.top, combRight) : undefined;
	if (comb) sent.push(comb);

	const clipped = whole(clipType, sent, clip);

	// Put back what the chords stood in for, and leave out what was only sent to stand in.
	const made: Path64[] = [];
	let landFound = 0;
	let combFound = 0;
	let lowestSent = Number.POSITIVE_INFINITY;
	for (const ring of clipped) {
		const [first] = ring;
		if (!first) return undefined;
		if (comb && first.x <= combRight) {
			combFound += 1;
			continue;
		}
		if (
			land &&
			ring.length === land.length &&
			ring.every((p) => land?.some((q) => q.x === p.x && q.y === p.y))
		) {
			landFound += 1;
			continue;
		}
		// A ring that does not end at its top, or is out of its place among the others, was
		// cleaned up by the clipper: where it starts is then not known for the whole of it.
		const asSent = factsOf(ring);
		if (asSent.settled !== ring || asSent.bottom >= lowestSent) return undefined;
		lowestSent = asSent.bottom;
		let full: Path64 = ring;
		if (chords.size > 0) {
			const out: Path64 = [];
			let any = false;
			for (let i = 0; i < ring.length; i++) {
				const a = ring[i] as Point64;
				out.push(a);
				const chord = chords.get(chordKey(a, ring[(i + 1) % ring.length] as Point64));
				if (!chord) continue;
				chord.found += 1;
				any = true;
				const from = chord.near.ring;
				for (let k = (chord.from + 1) % from.length; k !== chord.to; k = (k + 1) % from.length) {
					out.push(from[k] as Point64);
				}
			}
			if (any) {
				const { settled } = factsOf(out);
				if (!settled) return undefined;
				full = settled;
			}
		}
		made.push(full);
	}
	for (const chord of chords.values()) if (chord.found !== 1) return undefined;
	if ((land ? 1 : 0) !== landFound || (comb ? 1 : 0) !== combFound) return undefined;

	// Those made take their places among those left as they were, lowest first. Of two rings
	// as low as each other, which comes first is the clipper's to say.
	const lowestOf = (ring: Path64 | undefined) =>
		ring ? factsOf(ring).bottom : Number.NEGATIVE_INFINITY;
	made.sort((one, other) => lowestOf(other) - lowestOf(one));
	for (let i = 1; i < made.length; i++) {
		if (lowestOf(made[i]) === lowestOf(made[i - 1])) return undefined;
	}
	const result: Paths64 = [];
	let next = 0;
	for (const given of subject) {
		if (active.has(given)) continue;
		const { bottom, settled } = factsOf(given);
		if (!settled) return undefined;
		for (; lowestOf(made[next]) >= bottom; next++) {
			if (lowestOf(made[next]) === bottom) return undefined;
			result.push(made[next] as Path64);
		}
		result.push(settled);
	}
	for (; next < made.length; next++) result.push(made[next] as Path64);
	return result;
}

/** Room for this many heights is made to start with; more is made as they come. */
const HEIGHTS_AT_FIRST = 1024;

/**
 * Rings as a pass of the clipper that changes nothing of them leaves them, or nothing where
 * that cannot be told: each starting after its top, and all of them lowest first. Asked only
 * of what `clipNear` would take on.
 */
export function settledAll(
	rings: Paths64,
	fromPoints: number = NEAR_CLIP.fromPoints,
): Paths64 | undefined {
	let points = 0;
	for (const ring of rings) points += ring.length;
	if (points < fromPoints) return undefined;
	const result: Paths64 = [];
	let lowest = Number.POSITIVE_INFINITY;
	for (const ring of rings) {
		const { bottom, settled } = factsOf(ring);
		if (!settled || bottom > lowest) return undefined;
		lowest = bottom;
		result.push(settled);
	}
	return result;
}
