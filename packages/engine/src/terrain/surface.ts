// The surface as the scene carries it: one item per tile of land and of the water near it,
// each holding its own cells and the margin its neighbors share, so a backend can draw a tile
// on its own.
import {
	type Bounds,
	SURFACE_MARGIN,
	SURFACE_SAMPLES,
	SURFACE_TILE_CELLS,
	type SurfaceItem,
} from '@map/scene';
import { Fingerprint } from '@map/shared';
import type { RealmTiles } from '../realms';
import { COVER_KINDS, type Cover, type CoverKind } from './cover';
import { type Heights, type HeightTile, tileKey } from './heightfield';

const T = SURFACE_TILE_CELLS;
const S = SURFACE_SAMPLES;
/** The ground's cover, by what it is made of. */
export type GroundCover = Readonly<Record<CoverKind, Cover>>;

/** A stroke that shaped the terrain or its cover, and the ground it covers. */
export interface TerrainSource {
	id: string;
	bounds: Bounds;
}

/**
 * The strokes that shaped the ground (land and relief), those that cover it, and those that
 * say who holds it.
 */
export interface TerrainSources {
	ground: readonly TerrainSource[];
	cover: readonly TerrainSource[];
	political: readonly TerrainSource[];
}

/** How far a stroke's effect reaches beyond its own bounds, in meters. */
export interface SurfaceReach {
	/** On the ground: where a stroke's edge is roughened, then where it shapes the heights. */
	groundM: number;
	/** On who holds it: where a border may run from where it was painted, then where its band lies. */
	politicalM: number;
}

/** Surface items as last built, reused while a tile and its neighbors are unchanged. */
export class SurfaceCache {
	items = new Map<string, SurfaceItem>();
	/**
	 * What each item's ground was built from, by tile: while that stands, a change in who
	 * holds the tile keeps the ground it had.
	 */
	grounds = new Map<string, string>();
	/**
	 * Everything the items were last built from, and the list of them: while all of it is the
	 * very same, so is the list, and no tile is looked at. A change to what the surface does
	 * not show (a name, a zone) is such a derive.
	 */
	last?: {
		heights: Heights;
		cover: GroundCover;
		realms: RealmTiles;
		sources: TerrainSources;
		reach: SurfaceReach;
		list: SurfaceItem[];
	};
}

/**
 * Copies a neighboring tile's cells into the samples they fill. Sample (a, b) is the source
 * tile's cell (a - SURFACE_MARGIN - di * T, likewise b).
 */
function fill(target: Float32Array, source: Float32Array, di: number, dj: number): void {
	const firstA = Math.max(0, SURFACE_MARGIN + di * T);
	const lastA = Math.min(S - 1, SURFACE_MARGIN + di * T + T - 1);
	const firstB = Math.max(0, SURFACE_MARGIN + dj * T);
	const lastB = Math.min(S - 1, SURFACE_MARGIN + dj * T + T - 1);
	for (let b = firstB; b <= lastB; b++) {
		const row = (b - SURFACE_MARGIN - dj * T) * T - SURFACE_MARGIN - di * T;
		target.set(source.subarray(row + firstA, row + lastA + 1), b * S + firstA);
	}
}

/** One field less another, cell by cell; the very field where there is no other. */
function less(field: Float32Array | undefined, other: Float32Array | undefined): Float32Array {
	if (!other) return field ?? new Float32Array(T * T);
	return other.map((value, cell) => (field?.[cell] ?? 0) - value);
}

/** Low ground with dunes over it, those as less than none. */
function over(low: Float32Array | undefined, sand: Float32Array | undefined): Float32Array {
	if (!sand) return low ?? new Float32Array(T * T);
	return sand.map((value, cell) => (value > 0 ? -value : (low?.[cell] ?? 0)));
}

function buildItem(
	tile: HeightTile,
	heights: Heights,
	cover: GroundCover,
	realms: RealmTiles,
	key: string,
	provenance: string[],
): SurfaceItem {
	const samples = new Float32Array(S * S);
	// Beyond every kept tile lies open water.
	const inland = new Float32Array(S * S).fill(-heights.offshoreCells);
	let canopy: Float32Array | undefined;
	let flat: Float32Array | undefined;
	for (let dj = -1; dj <= 1; dj++) {
		for (let di = -1; di <= 1; di++) {
			const id = tileKey(tile.ti + di, tile.tj + dj);
			const ground = heights.tiles.get(id);
			if (!ground) continue;
			fill(samples, ground.heights, di, dj);
			fill(inland, ground.inland, di, dj);
			const [trees, fields, sand] = [cover.trees.get(id), cover.fields.get(id), cover.sand.get(id)];
			// Farmland is carried as trees less than none, and dunes as low ground less than none (see `SurfaceTile`).
			if (trees || fields) {
				canopy ??= new Float32Array(S * S);
				fill(canopy, less(trees?.canopy, fields?.canopy), di, dj);
			}
			if (ground.low || sand) {
				flat ??= new Float32Array(S * S);
				fill(flat, over(ground.low, sand?.canopy), di, dj);
			}
		}
	}
	let maxHeightM = 0;
	for (const height of samples) if (height > maxHeightM) maxHeightM = height;
	const held = realms.get(tileKey(tile.ti, tile.tj));
	return {
		kind: 'surface',
		id: `surface/${tile.ti},${tile.tj}`,
		ti: tile.ti,
		tj: tile.tj,
		cellM: heights.cellM,
		heights: samples,
		inland,
		...(canopy ? { canopy } : {}),
		...(flat ? { flat } : {}),
		...(tile.rivers ? { rivers: tile.rivers } : {}),
		...(held ? { realms: held.realms } : {}),
		maxHeightM,
		provenance,
		key,
	};
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** Whether two lists hold the very same strokes in the same order: a stroke never changes. */
function sameSources(a: readonly TerrainSource[], b: readonly TerrainSource[]): boolean {
	return a.length === b.length && a.every((source, index) => source === b[index]);
}

/** One surface item per tile, north to south: nearer tiles draw over farther ones. */
export function surfaceItems(
	heights: Heights,
	cover: GroundCover,
	/** Whose land each tile is, for the tiles near a territory's edge. */
	realms: RealmTiles,
	sources: TerrainSources,
	reach: SurfaceReach,
	cache: SurfaceCache,
): SurfaceItem[] {
	const { last } = cache;
	if (
		last &&
		last.heights === heights &&
		COVER_KINDS.every((kind) => last.cover[kind] === cover[kind]) &&
		last.realms === realms &&
		last.reach.groundM === reach.groundM &&
		last.reach.politicalM === reach.politicalM &&
		sameSources(last.sources.ground, sources.ground) &&
		sameSources(last.sources.cover, sources.cover) &&
		sameSources(last.sources.political, sources.political)
	) {
		return last.list;
	}
	const tileM = heights.cellM * T;
	// Cover never spreads beyond what was painted: a tile only carries a margin of its neighbors.
	const coverReachM = SURFACE_MARGIN * heights.cellM;
	const items = new Map<string, SurfaceItem>();
	const grounds = new Map<string, string>();
	const ordered = [...heights.tiles.values()].sort((a, b) => a.tj - b.tj || a.ti - b.ti);
	for (const tile of ordered) {
		// A tile's provenance is the strokes near enough to have shaped it, so a stroke far
		// away leaves the tile, and everything drawn from it, untouched.
		const near = (strokes: readonly TerrainSource[], reach: number) =>
			strokes
				.filter(
					({ bounds }) =>
						bounds.minX <= (tile.ti + 1) * tileM + reach &&
						bounds.maxX >= tile.ti * tileM - reach &&
						bounds.minY <= (tile.tj + 1) * tileM + reach &&
						bounds.maxY >= tile.tj * tileM - reach,
				)
				.map((source) => source.id);
		const provenance = [
			...near(sources.ground, reach.groundM),
			...near(sources.cover, coverReachM),
			...near(sources.political, reach.politicalM),
		];
		// The key is what the tile shows, and nothing else: a stroke that changes nothing here
		// must not make a backend draw the tile again.
		const fingerprint = new Fingerprint();
		for (let dj = -1; dj <= 1; dj++) {
			for (let di = -1; di <= 1; di++) {
				const id = tileKey(tile.ti + di, tile.tj + dj);
				fingerprint.addString(heights.tiles.get(id)?.fingerprint ?? '');
				for (const kind of COVER_KINDS) {
					fingerprint.addString(cover[kind].get(id)?.fingerprint ?? '');
				}
			}
		}
		const id = tileKey(tile.ti, tile.tj);
		const ground = fingerprint.digest();
		grounds.set(id, ground);
		const held = realms.get(id);
		// A tile no realm's edge comes near is keyed by its ground alone, as it always was.
		const key = held ? fingerprint.addString(held.key).digest() : ground;
		const previous = cache.items.get(id);
		if (previous?.key !== key) {
			if (previous && cache.grounds.get(id) === ground) {
				// The same ground under other realms: its heights and cover are the arrays they were.
				const { realms: _, ...rest } = previous;
				items.set(id, { ...rest, ...(held ? { realms: held.realms } : {}), key, provenance });
			} else {
				items.set(id, buildItem(tile, heights, cover, realms, key, provenance));
			}
		} else if (sameIds(previous.provenance, provenance)) {
			items.set(id, previous);
		} else {
			// The same picture, from other strokes: one that changed nothing here, or one undone.
			items.set(id, { ...previous, provenance });
		}
	}
	const list = [...items.values()];
	cache.items = items;
	cache.grounds = grounds;
	cache.last = { heights, cover, realms, sources, reach, list };
	return list;
}
