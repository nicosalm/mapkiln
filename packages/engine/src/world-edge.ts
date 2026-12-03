// Under the sheet's frame the world goes on past its edge (PLAN M6): what reaches the edge is
// carried straight out past it, so the frame's line cuts the map where the world ends and no
// coast, realm band or slope forms along the edge. Without the frame the world ends there.
import type { Bounds } from '@map/scene';
import { ClipType, type Path64, type Paths64 } from 'clipper2-ts';
import { apply } from './surface';

/** Where the world ends, how far past that it goes on, and the quantum its paths are kept in. */
export interface WorldEdge {
	extent: Bounds;
	bleedM: number;
	quantumM: number;
}

/** A box as a path in quanta, its corners from no stroke. */
function boxPath({ minX, minY, maxX, maxY }: Bounds, quantumM: number): Path64 {
	const q = (meters: number) => Math.round(meters / quantumM);
	return [
		{ x: q(minX), y: q(minY), z: 0 },
		{ x: q(maxX), y: q(minY), z: 0 },
		{ x: q(maxX), y: q(maxY), z: 0 },
		{ x: q(minX), y: q(maxY), z: 0 },
	];
}

/** A side of the world: the strip just inside it, and the box past it over a stretch along it. */
interface Side {
	/** Whether the side runs east and west, so a stretch along it is told by x. */
	alongX: boolean;
	strip(extent: Bounds, deepM: number): Bounds;
	past(extent: Bounds, from: number, to: number, bleedM: number): Bounds;
}

const SIDES: readonly Side[] = [
	{
		alongX: true,
		strip: (e, deep) => ({ ...e, maxY: e.minY + deep }),
		past: (e, from, to, bleed) => ({ minX: from, minY: e.minY - bleed, maxX: to, maxY: e.minY }),
	},
	{
		alongX: true,
		strip: (e, deep) => ({ ...e, minY: e.maxY - deep }),
		past: (e, from, to, bleed) => ({ minX: from, minY: e.maxY, maxX: to, maxY: e.maxY + bleed }),
	},
	{
		alongX: false,
		strip: (e, deep) => ({ ...e, maxX: e.minX + deep }),
		past: (e, from, to, bleed) => ({ minX: e.minX - bleed, minY: from, maxX: e.minX, maxY: to }),
	},
	{
		alongX: false,
		strip: (e, deep) => ({ ...e, minX: e.maxX - deep }),
		past: (e, from, to, bleed) => ({ minX: e.maxX, minY: from, maxX: e.maxX + bleed, maxY: to }),
	},
];

/**
 * A region cut to the world, with every stretch of the world's edge it reaches carried straight
 * out `bleedM` past it, and round the corner where the stretch reaches one.
 */
export function carriedPastEdge(region: Paths64, { extent, bleedM, quantumM }: WorldEdge): Paths64 {
	const inside = apply(ClipType.Intersection, region, [boxPath(extent, quantumM)]);
	if (inside.length === 0 || bleedM <= 0) return inside;
	const past: Path64[] = [];
	for (const side of SIDES) {
		const [least, most] = side.alongX ? [extent.minX, extent.maxX] : [extent.minY, extent.maxY];
		const touching = apply(ClipType.Intersection, inside, [
			boxPath(side.strip(extent, quantumM), quantumM),
		]);
		for (const path of touching) {
			let from = Number.POSITIVE_INFINITY;
			let to = Number.NEGATIVE_INFINITY;
			for (const point of path) {
				const along = (side.alongX ? point.x : point.y) * quantumM;
				from = Math.min(from, along);
				to = Math.max(to, along);
			}
			if (from >= to) continue;
			if (from <= least + quantumM) from = least - bleedM;
			if (to >= most - quantumM) to = most + bleedM;
			past.push(boxPath(side.past(extent, from, to, bleedM), quantumM));
		}
	}
	return past.length > 0 ? apply(ClipType.Union, inside, past) : inside;
}

/**
 * Carries regions past the world's edge, each once while it and the edge stay as they are: a
 * region that is the very object it was comes out the very object it did, as does a set of them.
 */
export class EdgeCarry {
	#edge = '';
	#regions = new WeakMap<Paths64, Paths64>();
	#sets = new WeakMap<ReadonlyMap<unknown, Paths64>, ReadonlyMap<unknown, Paths64>>();

	#at(edge: WorldEdge): void {
		const key = JSON.stringify(edge);
		if (key === this.#edge) return;
		this.#edge = key;
		this.#regions = new WeakMap();
		this.#sets = new WeakMap();
	}

	region(region: Paths64, edge: WorldEdge): Paths64 {
		this.#at(edge);
		let carried = this.#regions.get(region);
		if (!carried) {
			carried = carriedPastEdge(region, edge);
			this.#regions.set(region, carried);
		}
		return carried;
	}

	regions<Key>(regions: ReadonlyMap<Key, Paths64>, edge: WorldEdge): ReadonlyMap<Key, Paths64> {
		this.#at(edge);
		const held = this.#sets.get(regions);
		if (held) return held as ReadonlyMap<Key, Paths64>;
		const carried = new Map([...regions].map(([key, region]) => [key, this.region(region, edge)]));
		this.#sets.set(regions, carried);
		return carried;
	}
}
