// How high a way runs, and its bridges (DATA_MODEL §6 step 5). A way is graded over bumps and
// level over water. Where it crosses a watercourse wide enough to need a bridge, there is a
// parapet along either edge of the road with a post at each end. The road runs on between them
// as wide as it was, level from bank to bank, and the parapets follow its curve.
import type { BridgeStyle } from '@map/packs';
import type { MarkShape } from '@map/scene';
import { distance } from './geometry';
import type { Way } from './routes';

export const BRIDGES = {
	/** A way is graded over this far to either side of each of its points, on paper: a bump shorter than that does not throw it aside. */
	gradeMm: 1.2,
	/** A way runs level from this far before the water to this far after it, on paper. */
	bankMm: 0.9,
	/** A parapet is drawn through this many stretches. */
	stretches: 8,
	/** A parapet overlaps the road's edge by this much on paper, so no ground shows between them. */
	seamMm: 0.02,
} as const;

const HALF = 0.5;
/** The two sides of a way a parapet stands on, and the two ends of one. */
const SIDES = [-1, 1] as const;

/** A way as it is drawn: how far along the ground each of its points lies, and how high it runs there. */
export interface LaidWay {
	way: Way;
	alongM: Float64Array;
	heightsM: Float32Array;
}

/** A bridge: its middle on the ground, how high the road runs there, and its shapes about where that is drawn. */
export interface Bridge {
	x: number;
	y: number;
	heightM: number;
	shapes: MarkShape[];
}

/** How far along a way each of its points lies, over the ground. */
export function alongOf({ points }: Way): Float64Array {
	const alongM = new Float64Array(points.length / 2);
	for (let k = 1; k < alongM.length; k++) {
		alongM[k] =
			(alongM[k - 1] ?? 0) +
			distance(
				(points[k * 2] ?? 0) - (points[k * 2 - 2] ?? 0),
				(points[k * 2 + 1] ?? 0) - (points[k * 2 - 1] ?? 0),
			);
	}
	return alongM;
}

/** The stretch of a way a point this far along it lies on, by the index of the stretch's first point. */
function stretchAt(alongM: Float64Array, atM: number): number {
	let low = 0;
	let high = alongM.length - 1;
	while (high - low > 1) {
		const middle = (low + high) >> 1;
		if ((alongM[middle] ?? 0) <= atM) low = middle;
		else high = middle;
	}
	return low;
}

/**
 * Heights with the way run level over each watercourse it crosses, from bank to bank: a road
 * goes over the water's bed and not down into it.
 */
function levelled({ way, alongM, heightsM }: LaidWay, metersPerMm: number): Float32Array {
	const heights = Float32Array.from(heightsM);
	const last = alongM.length - 1;
	for (const { alongM: atM, widthM } of way.crossings) {
		const reachM = BRIDGES.bankMm * metersPerMm + widthM * HALF;
		const from = stretchAt(alongM, atM - reachM);
		const to = Math.min(last, stretchAt(alongM, atM + reachM) + 1);
		const fromM = alongM[from] ?? 0;
		const lengthM = (alongM[to] ?? 0) - fromM;
		if (!(lengthM > 0)) continue;
		const start = heights[from] ?? 0;
		const rise = (heights[to] ?? 0) - start;
		for (let k = from + 1; k < to; k++) {
			const level = start + (rise * ((alongM[k] ?? 0) - fromM)) / lengthM;
			heights[k] = Math.max(heights[k] ?? 0, level);
		}
	}
	return heights;
}

/**
 * How high a way runs at each of its points: level over the water it crosses, and graded over
 * the ground between, as a road is cut into a rise and carried over a dip. It meets the ground
 * at both its ends, where towns stand on it.
 */
export function graded(laid: LaidWay, metersPerMm: number): Float32Array {
	const { alongM } = laid;
	const level = levelled(laid, metersPerMm);
	const last = alongM.length - 1;
	const totalM = alongM[last] ?? 0;
	const gradeM = BRIDGES.gradeMm * metersPerMm;
	return level.map((heightM, k) => {
		const atM = alongM[k] ?? 0;
		const reachM = Math.min(gradeM, atM, totalM - atM);
		if (!(reachM > 0)) return heightM;
		let sum = 0;
		let weights = 0;
		const add = (j: number): boolean => {
			const near = 1 - Math.abs((alongM[j] ?? 0) - atM) / reachM;
			if (!(near > 0)) return false;
			const lengthM = (alongM[Math.min(last, j + 1)] ?? 0) - (alongM[Math.max(0, j - 1)] ?? 0);
			sum += (level[j] ?? 0) * near * lengthM;
			weights += near * lengthM;
			return true;
		};
		add(k);
		for (let j = k - 1; j >= 0 && add(j); j--);
		for (let j = k + 1; j <= last && add(j); j++);
		return weights > 0 ? sum / weights : heightM;
	});
}

/**
 * The bridges of a way, by the index of the crossing each stands at: none over water too narrow
 * to need one, and none so near an end of the way that a town's mark there would cover it.
 */
export function bridgesOf(
	{ way, alongM, heightsM }: LaidWay,
	/** How far the road's drawn edge lies from its middle, its rim included. */
	roadHalfM: number,
	style: BridgeStyle,
	{ metersPerMm, liftPerM, brookM }: { metersPerMm: number; liftPerM: number; brookM: number },
): Map<number, Bridge> {
	const { points } = way;
	const totalM = alongM[alongM.length - 1] ?? 0;
	const bridges = new Map<number, Bridge>();
	const at = (atM: number) => {
		const k = stretchAt(alongM, atM);
		const lengthM = (alongM[k + 1] ?? 0) - (alongM[k] ?? 0);
		const t = lengthM > 0 ? Math.min(1, Math.max(0, (atM - (alongM[k] ?? 0)) / lengthM)) : 0;
		const between = (a = 0, b = 0) => a + (b - a) * t;
		return {
			x: between(points[k * 2], points[k * 2 + 2]),
			y: between(points[k * 2 + 1], points[k * 2 + 3]),
			heightM: between(heightsM[k], heightsM[k + 1]),
		};
	};
	const onPage = (atM: number) => {
		const { x, y, heightM } = at(atM);
		return { x, y: y - heightM * liftPerM };
	};
	way.crossings.forEach(({ alongM: middleM, widthM }, index) => {
		if (widthM < brookM) return;
		if (Math.min(middleM, totalM - middleM) < style.clearMm * metersPerMm) return;
		const halfM =
			Math.max(style.leastMm * metersPerMm, widthM + 2 * style.pastMm * metersPerMm) * HALF;
		const middle = at(middleM);
		const center = onPage(middleM);
		const headingM = (halfM * 2) / BRIDGES.stretches;
		/** The points this far out from the way's middle on one side, from one place along it to another. */
		const beside = (fromM: number, toM: number, outM: number, stretches: number) =>
			Array.from({ length: stretches + 1 }, (_, k) => {
				const placeM = fromM + ((toM - fromM) * k) / stretches;
				const here = onPage(placeM);
				const before = onPage(placeM - headingM);
				const after = onPage(placeM + headingM);
				const length = distance(after.x - before.x, after.y - before.y) || 1;
				return [
					here.x - center.x - ((after.y - before.y) / length) * outM,
					here.y - center.y + ((after.x - before.x) / length) * outM,
				] as const;
			});
		const strip = (
			side: number,
			fromM: number,
			toM: number,
			thickM: number,
			stretches: number,
		): MarkShape => {
			const innerM = (roadHalfM - BRIDGES.seamMm * metersPerMm) * side;
			const outerM = (roadHalfM + thickM) * side;
			return {
				kind: 'polygon',
				points: [
					...beside(fromM, toM, innerM, stretches),
					...beside(fromM, toM, outerM, stretches).reverse(),
				].flat(),
				color: style.color,
			};
		};
		const postM = style.postMm * metersPerMm;
		const shapes = SIDES.flatMap((side) => [
			strip(
				side,
				middleM - halfM,
				middleM + halfM,
				style.parapetMm * metersPerMm,
				BRIDGES.stretches,
			),
			...SIDES.map((end) => {
				const endM = middleM + end * halfM;
				return strip(side, endM - postM * HALF, endM + postM * HALF, postM, 1);
			}),
		]);
		bridges.set(index, { ...middle, shapes });
	});
	return bridges;
}
