// The line of a sea lane (PLAN D144): one smooth curve from end to end, as atlases draw the routes
// of ships. The way found for a lane keeps to the water and near its stroke, but runs through a
// lattice of points. Its curve is a spline through as few of those points as keep it off the
// shore. A lane that nothing bends bows gently aside, as a ruled line across a sea looks like a
// border.
import type { SeawayProfile } from '@map/packs';
import { distance, squaredFromStretch } from './geometry';
import { type Spline, splineThrough } from './spline';

export interface Line {
	xs: readonly number[];
	ys: readonly number[];
}

/** The water a lane is drawn over, as its route reads it. */
export interface SeaRead {
	/** How far a point lies out from the shore, in meters: less than nothing ashore. */
	offshoreM(x: number, y: number): number;
	/** Whether a point lies so near an end of the lane that it may be ashore: a harbor is on land. */
	nearHarbor(x: number, y: number): boolean;
	/** Whether a point lies farther from the stroke than its route reads the world. */
	unread(x: number, y: number): boolean;
}

export const SEAWAY = {
	/** What a meter of a curve that runs ashore, or past what the route reads, counts for beside one too near the shore. */
	ashoreOfClose: 4,
	/** A curve nearer the shore than this share of the room it wants there is too near. */
	closeOfClear: 0.5,
	/**
	 * How far aside a lane bows, as shares of its full bow, the first that leaves it off the shore:
	 * less than nothing is to the other side.
	 */
	bows: [1, 0.6, -1, -0.6, 0.3, -0.3],
	/** A stroke that leans to one side by this share of its length on the whole says which side its lane bows to. */
	leansBy: 0.005,
	/** A curve that runs ashore is drawn through more of the way found this many times at most. */
	attempts: 10,
} as const;

const HALF = 0.5;

/** A point the curve is drawn through: one of the way found, by its place there, or the middle of a bow. */
interface Knot {
	x: number;
	y: number;
	at?: number;
}

/**
 * The curve of a lane whose way was found. `eased` is that way with the lattice's zigzags eased
 * out, point for point, and `holds` are the points of it the lane must pass, in order.
 */
export function seaCurve(
	found: Line,
	eased: Line,
	holds: readonly number[],
	sea: SeaRead,
	profile: SeawayProfile,
	{ stepM, metersPerMm }: { stepM: number; metersPerMm: number },
): Line {
	const closeM = profile.clearMm * metersPerMm * SEAWAY.closeOfClear;
	const strainAt = (x: number, y: number): number => {
		if (sea.unread(x, y)) return SEAWAY.ashoreOfClose;
		if (sea.nearHarbor(x, y)) return 0;
		const offshoreM = sea.offshoreM(x, y);
		return offshoreM < 0 ? SEAWAY.ashoreOfClose : offshoreM < closeM ? 1 : 0;
	};
	/** How badly a line lies between two of its points: the length of it that is ashore or too near one. */
	const strain = ({ xs, ys }: Line, from: number, to: number): number => {
		let sum = 0;
		for (let k = from; k < to; k++) {
			const x = xs[k] ?? 0;
			const y = ys[k] ?? 0;
			const dx = (xs[k + 1] ?? 0) - x;
			const dy = (ys[k + 1] ?? 0) - y;
			const length = distance(dx, dy);
			const parts = Math.max(1, Math.ceil(length / (stepM * HALF)));
			for (let part = 0; part < parts; part++) {
				const t = (part + HALF) / parts;
				sum += (strainAt(x + dx * t, y + dy * t) * length) / parts;
			}
		}
		return sum;
	};
	const last = found.xs.length - 1;
	// What rounding to the lattice's own steps can add is no worse.
	const noWorse = (line: Line, from: number, to: number, than: number) =>
		strain(line, from, to) <= than + stepM;
	const way = noWorse(eased, 0, last, strain(found, 0, last)) ? eased : found;
	const wayStrain = (from: number, to: number) => strain(way, from, to);
	const knotAt = (at: number): Knot => ({ x: way.xs[at] ?? 0, y: way.ys[at] ?? 0, at });
	const curveThrough = (knots: readonly Knot[]): Spline =>
		splineThrough(
			knots.map(({ x }) => x),
			knots.map(({ y }) => y),
			stepM,
		);

	/** The points of the way between two it passes that lines through them need, to lie near it and off the shore. */
	const needed = (from: number, to: number): number[] => {
		if (to - from < 2) return [];
		const a = knotAt(from);
		const b = knotAt(to);
		const fitM = profile.fitMm * metersPerMm;
		let most = 0;
		let farthest = (from + to) >> 1;
		for (let k = from + 1; k < to; k++) {
			const away = squaredFromStretch(way.xs[k] ?? 0, way.ys[k] ?? 0, a.x, a.y, b.x, b.y);
			if (away > most) {
				most = away;
				farthest = k;
			}
		}
		const direct = { xs: [a.x, b.x], ys: [a.y, b.y] };
		if (most <= fitM * fitM && noWorse(direct, 0, 1, wayStrain(from, to))) return [];
		return [...needed(from, farthest), farthest, ...needed(farthest, to)];
	};

	/** The middle of a bow between two points with nothing between them to bend the curve: none where no bow lies off the shore. */
	const bowBetween = (from: number, to: number): Knot | undefined => {
		const a = knotAt(from);
		const b = knotAt(to);
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const length = distance(dx, dy);
		if (!(length > 0)) return undefined;
		// To the side its stroke leans, or else up the page, as a great circle does on most maps.
		let leaning = 0;
		for (let k = from; k < to; k++) {
			leaning += dx * ((way.ys[k] ?? 0) - a.y) - dy * ((way.xs[k] ?? 0) - a.x);
		}
		const leansM = leaning / length / (to - from);
		const upward = dx > 0 || (dx === 0 && dy < 0) ? -1 : 1;
		const side = Math.abs(leansM) > length * SEAWAY.leansBy ? Math.sign(leansM) : upward;
		const bowM = Math.min(length * profile.bowOf, profile.bowMostMm * metersPerMm);
		const straight = wayStrain(from, to);
		for (const share of SEAWAY.bows) {
			const off = (side * share * bowM) / length;
			const middle = { x: (a.x + b.x) * HALF - dy * off, y: (a.y + b.y) * HALF + dx * off };
			const curve = curveThrough([a, middle, b]);
			if (noWorse(curve, 0, curve.xs.length - 1, straight)) return middle;
		}
		return undefined;
	};

	const passed = [...new Set([0, ...holds, last])];
	let knots: Knot[] = passed.flatMap((at, k) => {
		const next = passed[k + 1];
		return [knotAt(at), ...(next === undefined ? [] : needed(at, next).map(knotAt))];
	});
	const [first, only] = knots;
	const bow = knots.length === 2 ? bowBetween(0, last) : undefined;
	if (first && only && bow) knots = [first, bow, only];
	for (let attempt = 0; attempt < SEAWAY.attempts; attempt++) {
		const curve = curveThrough(knots);
		// Between two knots of the way, whatever bow lies between them, the curve is held to the way.
		const ofWay = knots.flatMap(({ at }, k) => (at === undefined ? [] : [{ at, k }]));
		const added: Knot[] = [];
		const kept = new Set(knots);
		for (let n = 0; n + 1 < ofWay.length; n++) {
			const a = ofWay[n];
			const b = ofWay[n + 1];
			if (!a || !b || b.at - a.at < 2) continue;
			const [from = 0, to = 0] = [curve.knots[a.k], curve.knots[b.k]];
			if (noWorse(curve, from, to, wayStrain(a.at, b.at))) continue;
			for (const bow of knots.slice(a.k + 1, b.k)) kept.delete(bow);
			added.push(knotAt((a.at + b.at) >> 1));
		}
		if (added.length === 0) return curve;
		const stays = knots.filter((knot) => kept.has(knot));
		knots = withAdded(stays, added);
	}
	return way;
}

/** Knots with more of the way's among them, each in its place along it. */
function withAdded(knots: readonly Knot[], added: readonly Knot[]): Knot[] {
	const out: Knot[] = [];
	let next = 0;
	for (const knot of knots) {
		for (
			;
			knot.at !== undefined && (added[next]?.at ?? Number.POSITIVE_INFINITY) < knot.at;
			next++
		) {
			out.push(added[next] as Knot);
		}
		out.push(knot);
	}
	return out;
}
