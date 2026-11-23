// The terrain's own scene items: soft shading and ink outlines, one of each per view tile so
// unchanged tiles are kept by the renderers, plus the land as seen (the land itself and any
// lifted land overhanging the sea).
import type { StylePack } from '@map/packs';
import type { PathItem, RasterItem, Ring, SceneItem } from '@map/scene';
import { Fingerprint } from '@map/shared';
import {
	EndType,
	FillRule,
	inflatePaths,
	JoinType,
	type Paths64,
	rectClip,
	union,
} from 'clipper2-ts';
import { pathsToRings, ringToPath, type WorldFrame } from '../geometry';
import { TERRAIN_TILE_CELLS } from './heightfield';
import type { TerrainView, ViewCache } from './view';

/** Neighboring tiles' overhangs stop half a cell short of their shared edge; this closes it. */
const SEAM_CLOSE_CELLS = 1;

export interface TerrainScene {
	/** The land as seen in the tilted view, in world units. */
	landSeen: Paths64;
	items: SceneItem[];
}

function fingerprintPaths(fingerprint: Fingerprint, paths: Paths64): Fingerprint {
	for (const path of paths) {
		fingerprint.add(path.length);
		for (const point of path) fingerprint.add(point.x).add(point.y);
	}
	return fingerprint;
}

function landAsSeen(view: TerrainView, land: Paths64, frame: WorldFrame): Paths64 {
	const overhang = [...view.tiles.values()].flatMap((tile) =>
		tile.overhang.map((ring) => ringToPath(ring, frame.quantumM, 0)),
	);
	if (overhang.length === 0) return land;
	const seam = (view.heights.cellM * SEAM_CLOSE_CELLS) / frame.quantumM;
	const closed = inflatePaths(
		inflatePaths(union(overhang, FillRule.NonZero), seam, JoinType.Round, EndType.Polygon),
		-seam,
		JoinType.Round,
		EndType.Polygon,
	);
	return union(land, closed, FillRule.NonZero);
}

export function terrainScene(
	view: TerrainView,
	land: Paths64,
	style: StylePack,
	frame: WorldFrame,
	/** The strokes the terrain was shaped by: the land and every relief stroke. */
	provenance: string[],
	cache: ViewCache,
): TerrainScene {
	const landSeen = landAsSeen(view, land, frame);
	const landKey = fingerprintPaths(new Fingerprint().add(style.terrain.shadowOpacity), landSeen)
		.addString(provenance.join())
		.digest();
	const shading = new Map<string, RasterItem>();
	const cell = view.pixelM;
	const tileM = view.heights.cellM * TERRAIN_TILE_CELLS;
	const pixels = Math.round(tileM / cell);
	const items: SceneItem[] = [];
	for (const tile of view.tiles.values()) {
		const bounds = {
			minX: tile.ti * tileM,
			minY: tile.tj * tileM,
			maxX: (tile.ti + 1) * tileM,
			maxY: (tile.tj + 1) * tileM,
		};
		const shadingId = `terrain/shade/${tile.ti},${tile.tj}`;
		const shadingKey = `${tile.fingerprint}/${landKey}`;
		const previous = cache.shading.get(shadingId);
		if (previous?.key === shadingKey) {
			items.push(previous);
			shading.set(shadingId, previous);
		} else if (tile.shadow.some((value) => value > 0)) {
			const clipPaths = rectClip(
				{
					left: Math.floor((bounds.minX - cell) / frame.quantumM),
					top: Math.floor((bounds.minY - cell) / frame.quantumM),
					right: Math.ceil((bounds.maxX + cell) / frame.quantumM),
					bottom: Math.ceil((bounds.maxY + cell) / frame.quantumM),
				},
				landSeen,
			);
			const raster: RasterItem = {
				kind: 'raster',
				id: shadingId,
				layer: 'terrain',
				bounds,
				width: pixels,
				height: pixels,
				coverage: tile.shadow,
				color: 'ink',
				opacity: style.terrain.shadowOpacity,
				clip: pathsToRings(clipPaths, frame.quantumM),
				provenance,
				key: shadingKey,
			};
			items.push(raster);
			shading.set(shadingId, raster);
		}
		if (tile.outlines.length > 0) {
			const outline: PathItem = {
				kind: 'path',
				id: `terrain/outline/${tile.ti},${tile.tj}`,
				layer: 'terrain',
				rings: tile.outlines as Ring[],
				closed: false,
				stroke: { color: 'ink', widthMm: style.terrain.outlineWidthMm },
				provenance,
				key: tile.fingerprint,
			};
			items.push(outline);
		}
	}
	cache.shading = shading;
	return { landSeen, items };
}
