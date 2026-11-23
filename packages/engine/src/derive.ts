// The derivation pipeline (DATA_MODEL §6) for one view: fold each paint layer, grow natural
// outlines, raise the terrain and view it tilted, then build the scene with everything on the
// ground draped over it. Every stage keeps tile caches in `EngineCaches`, so a local edit
// recomputes only what it touches.
import {
	areaGenerator,
	type ClassId,
	type ContentPack,
	type StylePack,
	type SurfaceGenerator,
	surfaceGenerator,
	terrainGenerator,
} from '@map/packs';
import type { Bounds, Ring, Scene, SceneItem } from '@map/scene';
import { difference, FillRule, intersect, type Paths64 } from 'clipper2-ts';
import { areaMarks, MarksCache } from './area-marks';
import { AreaCaches, type AreaLayerId, type AreaOp, areaOutlines, opsOfClass } from './areas';
import { EchoCache, echoLines } from './echo';
import { pathsToRings, ringToPath, type WorldFrame } from './geometry';
import { naturalOutline, OutlineCache } from './outline';
import { FoldCache, type SurfaceOp } from './surface';
import {
	drape,
	HeightCache,
	heightfield,
	lift,
	maxHeightM,
	TERRAIN_TILE_CELLS,
	type TerrainView,
	terrainScene,
	terrainView,
	ViewCache,
} from './terrain';

export interface ViewSpec {
	/** The world's bounds: land is clipped to it. The canvas itself shows no border. */
	extent: Bounds;
	metersPerMm: number;
}

/** What users painted, per layer, in world meters. */
export interface WorldLayers {
	surface: readonly SurfaceOp[];
	relief: readonly AreaOp[];
	cover: readonly AreaOp[];
}

export interface DeriveInput {
	layers: WorldLayers;
	frame: WorldFrame;
	view: ViewSpec;
	style: StylePack;
	content: ContentPack;
	generator?: SurfaceGenerator;
}

export interface DeriveStats {
	coastVertices: number;
	echoVertices: number;
	tilesComputed: number;
	tilesReused: number;
	opsReplayed: number;
}

/** Results reused between derives. Keep one per world; the engine worker holds it. */
export interface EngineCaches {
	fold: FoldCache;
	coast: OutlineCache;
	echo: EchoCache;
	areas: Record<AreaLayerId, AreaCaches>;
	marks: MarksCache;
	heights: HeightCache;
	view: ViewCache;
	/** The coastline as last derived, in world units. */
	land: Paths64;
	/** The terrain as last derived: previews are lifted onto it. */
	terrain?: TerrainView;
	/** Coast and water lines as last draped, kept while both they and the terrain are unchanged. */
	draped?: { coast: Paths64; terrain: string; coastLines: Ring[]; waterLines: Ring[][] };
}

export function createCaches(): EngineCaches {
	return {
		fold: new FoldCache(),
		coast: new OutlineCache(),
		echo: new EchoCache(),
		areas: { relief: new AreaCaches(), cover: new AreaCaches() },
		marks: new MarksCache(),
		heights: new HeightCache(),
		view: new ViewCache(),
		land: [],
	};
}

/**
 * Where the ground is on the page: for each page pixel near terrain, the world y of the ground
 * seen there. The editor uses it to put a pointer on the ground it points at.
 */
export interface SurfaceLookup {
	cellM: number;
	tileCells: number;
	tiles: { ti: number; tj: number; seenY: Float32Array }[];
}

export interface Derived {
	scene: Scene;
	surface: SurfaceLookup;
	stats: DeriveStats;
}

/** The world y of the ground seen at a point on the page: where a pointer there really is. */
export function groundY(surface: SurfaceLookup, x: number, pageY: number): number {
	const i = Math.floor(x / surface.cellM);
	const s = Math.floor(pageY / surface.cellM);
	const ti = Math.floor(i / surface.tileCells);
	const tj = Math.floor(s / surface.tileCells);
	const tile = surface.tiles.find((candidate) => candidate.ti === ti && candidate.tj === tj);
	const k = (s - tj * surface.tileCells) * surface.tileCells + (i - ti * surface.tileCells);
	return tile?.seenY[k] ?? pageY;
}

function boundsRing({ minX, minY, maxX, maxY }: Bounds): Float64Array {
	return Float64Array.from([minX, minY, maxX, minY, maxX, maxY, minX, maxY]);
}

function vertexCount(rings: readonly Float64Array[]): number {
	return rings.reduce((sum, ring) => sum + ring.length / 2, 0);
}

function clippedLand(
	ops: readonly SurfaceOp[],
	frame: WorldFrame,
	extent: Bounds,
	fold: FoldCache,
): Paths64 {
	return intersect(
		fold.fold(ops, frame).land,
		[ringToPath(boundsRing(extent), frame.quantumM, 0)],
		FillRule.NonZero,
	);
}

function coastOf(
	{ frame, view, generator = surfaceGenerator }: Omit<DeriveInput, 'style' | 'content'>,
	surface: readonly SurfaceOp[],
	caches: EngineCaches,
): Paths64 {
	return naturalOutline(
		clippedLand(surface, frame, view.extent, caches.fold),
		surface,
		{ frame, metersPerMm: view.metersPerMm, generator, extent: view.extent },
		caches.coast,
	);
}

function outlinesOf(
	layer: AreaLayerId,
	ops: readonly AreaOp[],
	{ frame, view }: Omit<DeriveInput, 'style' | 'content'>,
	caches: EngineCaches,
): Map<ClassId, Paths64> {
	return areaOutlines(
		ops,
		caches.land,
		{ frame, layer, metersPerMm: view.metersPerMm, generator: areaGenerator, extent: view.extent },
		caches.areas[layer],
	);
}

/**
 * Exactly the land a candidate stroke would add or remove once committed: the coastline is
 * recomputed with the stroke (only the tiles it touches), then compared with the coast as
 * currently drawn. The engine is deterministic, so this matches the committed result.
 */
export function previewStroke(
	input: Omit<DeriveInput, 'style' | 'content'>,
	candidate: SurfaceOp,
	caches: EngineCaches,
): Ring[] {
	const next = coastOf(input, [...input.layers.surface, candidate], caches);
	const changed =
		candidate.value === 'land'
			? difference(next, caches.land, FillRule.NonZero)
			: difference(caches.land, next, FillRule.NonZero);
	return onTerrain(pathsToRings(changed, input.frame.quantumM), caches);
}

/** Preview shapes on the ground, lifted to where the ground is drawn. */
function onTerrain(rings: Ring[], caches: EngineCaches): Ring[] {
	return caches.terrain ? lift(caches.terrain, rings) : rings;
}

/** Exactly the area a candidate relief or cover stroke would paint, or clear when its value is null. */
export function previewArea(
	input: Omit<DeriveInput, 'style' | 'content'>,
	layer: AreaLayerId,
	candidate: AreaOp,
	caches: EngineCaches,
): Ring[] {
	const drawn = caches.areas[layer].drawn;
	const next = outlinesOf(layer, [...input.layers[layer], candidate], input, caches);
	const all = (outlines: ReadonlyMap<ClassId, Paths64>) => [...outlines.values()].flat();
	const changed =
		candidate.value === null
			? difference(all(drawn), all(next), FillRule.NonZero)
			: difference(
					next.get(candidate.value) ?? [],
					drawn.get(candidate.value) ?? [],
					FillRule.NonZero,
				);
	return onTerrain(pathsToRings(changed, input.frame.quantumM), caches);
}

export function deriveMap(input: DeriveInput, caches: EngineCaches = createCaches()): Derived {
	const { layers, frame, view, style, content } = input;
	const stages = () => [caches.coast, caches.echo, caches.marks, caches.heights, caches.view];
	const tileCount = () => stages().reduce((sum, stage) => sum + stage.computed, 0);
	const reusedCount = () => stages().reduce((sum, stage) => sum + stage.reused, 0);
	const tilesComputedBefore = tileCount();
	const tilesReusedBefore = reusedCount();
	const replayedBefore = caches.fold.replayed;

	const coastPaths = coastOf(input, layers.surface, caches);
	caches.land = coastPaths;
	const coast = pathsToRings(coastPaths, frame.quantumM);
	const echoes = echoLines(
		coastPaths,
		style.echoLines,
		{
			frame,
			metersPerMm: view.metersPerMm,
			wobbleMm: style.echoWobbleMm,
			wobbleWavelengthMm: style.echoWobbleWavelengthMm,
			simplifyMm: style.echoSimplifyMm,
		},
		caches.echo,
	);
	const surfaceProvenance = layers.surface.map((op) => op.id);

	const outlines = {
		relief: outlinesOf('relief', layers.relief, input, caches),
		cover: outlinesOf('cover', layers.cover, input, caches),
	};
	caches.areas.relief.drawn = outlines.relief;
	caches.areas.cover.drawn = outlines.cover;

	const heights = heightfield(
		{
			land: coastPaths,
			relief: content.relief.flatMap((cls) => {
				const outline = outlines.relief.get(cls.id);
				return outline ? [{ cls, outline }] : [];
			}),
			generator: terrainGenerator,
			frame,
			metersPerMm: view.metersPerMm,
		},
		caches.heights,
	);
	const ground = terrainView(
		heights,
		heights.tileIndexes(),
		{
			style: style.terrain,
			metersPerMm: view.metersPerMm,
			maxHeightM: maxHeightM(terrainGenerator, content.relief),
		},
		caches.view,
	);
	caches.terrain = ground;
	const terrain = terrainScene(
		ground,
		coastPaths,
		style,
		frame,
		[...surfaceProvenance, ...layers.relief.map((op) => op.id)],
		caches.view,
	);

	const coverMarks = areaMarks(
		Object.entries(style.cover).flatMap(([classId, treatment]) => {
			const outline = outlines.cover.get(classId);
			return outline
				? [{ classId, outline, treatment, provenance: opsOfClass(layers.cover, classId) }]
				: [];
		}),
		{ frame, metersPerMm: view.metersPerMm, ground },
		caches.marks,
	);
	const draped = (rings: readonly Ring[], closed: boolean) =>
		rings.flatMap((ring) => drape(ground, ring, closed));
	if (caches.draped?.coast !== coastPaths || caches.draped.terrain !== ground.key) {
		caches.draped = {
			coast: coastPaths,
			terrain: ground.key,
			coastLines: draped(coast, true),
			waterLines: echoes.map((rings) => draped(rings, false)),
		};
	}
	const { coastLines, waterLines } = caches.draped;

	const items: SceneItem[] = [
		...waterLines.map(
			(rings, index): SceneItem => ({
				kind: 'path',
				id: `echo-${index}`,
				layer: 'water',
				rings,
				closed: false,
				stroke: { color: 'ink-soft', widthMm: style.echoLines[index]?.widthMm ?? 0 },
				provenance: surfaceProvenance,
			}),
		),
		{
			kind: 'path',
			id: 'land',
			layer: 'land',
			rings: pathsToRings(terrain.landSeen, frame.quantumM),
			closed: true,
			fill: 'paper',
			provenance: surfaceProvenance,
		},
		...terrain.items,
		...coverMarks,
		{
			kind: 'path',
			id: 'coast',
			layer: 'coast',
			rings: coastLines,
			closed: false,
			stroke: { color: 'ink', widthMm: style.coastWidthMm },
			provenance: surfaceProvenance,
		},
	];

	return {
		scene: { metersPerMm: view.metersPerMm, extent: view.extent, items },
		surface: {
			cellM: ground.pixelM,
			tileCells: Math.round((heights.cellM * TERRAIN_TILE_CELLS) / ground.pixelM),
			tiles: [...ground.tiles.values()].map(({ ti, tj, seenY }) => ({ ti, tj, seenY })),
		},
		stats: {
			coastVertices: vertexCount(coast),
			echoVertices: echoes.reduce((sum, rings) => sum + vertexCount(rings), 0),
			tilesComputed: tileCount() - tilesComputedBefore,
			tilesReused: reusedCount() - tilesReusedBefore,
			opsReplayed: caches.fold.replayed - replayedBefore,
		},
	};
}
