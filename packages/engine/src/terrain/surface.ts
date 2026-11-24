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
import type { Cover } from './cover';
import { type Heights, type HeightTile, tileKey } from './heightfield';

const T = SURFACE_TILE_CELLS;
const S = SURFACE_SAMPLES;
/** Surface items as last built, reused while a tile and its neighbors are unchanged. */
export class SurfaceCache {
	items = new Map<string, SurfaceItem>();
}

/** A stroke that shaped the terrain or its cover, and the ground it covers. */
export interface TerrainSource {
	id: string;
	bounds: Bounds;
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

function buildItem(
	tile: HeightTile,
	heights: Heights,
	cover: Cover,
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
			const covered = cover.get(id);
			if (covered) {
				canopy ??= new Float32Array(S * S);
				fill(canopy, covered.canopy, di, dj);
			}
			if (ground.low) {
				flat ??= new Float32Array(S * S);
				fill(flat, ground.low, di, dj);
			}
		}
	}
	let maxHeightM = 0;
	for (const height of samples) if (height > maxHeightM) maxHeightM = height;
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
		maxHeightM,
		provenance,
		key,
	};
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** One surface item per tile, north to south: nearer tiles draw over farther ones. */
export function surfaceItems(
	heights: Heights,
	cover: Cover,
	/** The strokes that shaped the ground (land and relief), and those that cover it. */
	sources: { ground: readonly TerrainSource[]; cover: readonly TerrainSource[] },
	/** How far a stroke's effect on the ground reaches beyond its own bounds. */
	reachM: number,
	cache: SurfaceCache,
): SurfaceItem[] {
	const tileM = heights.cellM * T;
	// Cover never spreads beyond what was painted: a tile only carries a margin of its neighbors.
	const coverReachM = SURFACE_MARGIN * heights.cellM;
	const items = new Map<string, SurfaceItem>();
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
		const provenance = [...near(sources.ground, reachM), ...near(sources.cover, coverReachM)];
		// The key is what the tile shows, and nothing else: a stroke that changes nothing here
		// must not make a backend draw the tile again.
		const fingerprint = new Fingerprint();
		for (let dj = -1; dj <= 1; dj++) {
			for (let di = -1; di <= 1; di++) {
				const id = tileKey(tile.ti + di, tile.tj + dj);
				fingerprint.addString(heights.tiles.get(id)?.fingerprint ?? '');
				fingerprint.addString(cover.get(id)?.fingerprint ?? '');
			}
		}
		const key = fingerprint.digest();
		const id = tileKey(tile.ti, tile.tj);
		const previous = cache.items.get(id);
		if (previous?.key !== key) {
			items.set(id, buildItem(tile, heights, cover, key, provenance));
		} else if (sameIds(previous.provenance, provenance)) {
			items.set(id, previous);
		} else {
			// The same picture, from other strokes: one that changed nothing here, or one undone.
			items.set(id, { ...previous, provenance });
		}
	}
	cache.items = items;
	return [...items.values()];
}
