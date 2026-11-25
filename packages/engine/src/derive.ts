// The derivation pipeline (DATA_MODEL §6) for one view: fold each paint layer, grow natural
// outlines, raise the terrain, then build the scene: the surface, land and water, as tiles.
// Every stage keeps tile caches in `EngineCaches`, so a local edit recomputes only what it
// touches.
import {
	type ContentPack,
	type SettingValues,
	type StylePack,
	type SurfaceGenerator,
	surfaceGenerator,
	type WorldConfig,
	worldConfig,
} from '@map/packs';
import type { Bounds, Scene, TerrainLook } from '@map/scene';
import { cosSin, Fingerprint } from '@map/shared';
import { FillRule, intersect, type Paths64 } from 'clipper2-ts';
import { AreaCaches, type AreaLayerId, type AreaOp, areasOnLand } from './areas';
import { ringToPath, type WorldFrame } from './geometry';
import { naturalOutline, OutlineCache } from './outline';
import { type EntitySeed, PlaceCache, type Placement, placesOf } from './places';
import { FoldCache, type SurfaceOp } from './surface';
import {
	ClimateCache,
	CoverCache,
	type CoverClass,
	carved,
	climateField,
	coverTiles,
	HeightCache,
	heightfield,
	heightReachM,
	maxHeightM,
	RiverCache,
	SurfaceCache,
	surfaceItems,
	type TerrainSource,
	WatercourseCache,
	warmthOf,
	watercourses,
} from './terrain';

const METERS_PER_KM = 1000;
const DEGREES_PER_TURN = 360;
const FULL_TURN = Math.PI * 2;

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
	/** What the world has tuned for itself (PLAN D61); everything else is the packs'. */
	settings?: SettingValues;
	/** The seeds of what is named (DATA_MODEL §4.4): each is looked up in what the derive makes. */
	entities?: readonly EntitySeed[];
	generator?: SurfaceGenerator;
}

/** The pipeline's stages, in the order they run. */
export const DERIVE_STAGES = [
	'coast',
	'areas',
	'heights',
	'watercourses',
	'carve',
	'cover',
	'surface',
	'places',
] as const;
export type DeriveStage = (typeof DERIVE_STAGES)[number];

/** Reads the time in milliseconds. The engine reads no clock of its own, only one it is given. */
export type Clock = () => number;

export interface DeriveStats {
	/** Paint strokes folded anew by this derive: the rest came from the fold's checkpoints. */
	opsReplayed: number;
	/** How long each stage took, in milliseconds: only for a derive that was given a clock. */
	stageMs?: Record<DeriveStage, number>;
}

/** Results reused between derives. Keep one per world; the engine worker holds it. */
export interface EngineCaches {
	fold: FoldCache;
	coast: OutlineCache;
	areas: Record<AreaLayerId, AreaCaches>;
	heights: HeightCache;
	watercourses: WatercourseCache;
	rivers: RiverCache;
	cover: CoverCache;
	surface: SurfaceCache;
	climate: ClimateCache;
	places: PlaceCache;
	/** The coastline as last derived, in world units, and what it was derived from. */
	land: Paths64;
	coastInputs?: string;
	/** The ground each stroke covers, by stroke id: strokes never change. */
	sources: Map<string, TerrainSource>;
}

export function createCaches(): EngineCaches {
	return {
		fold: new FoldCache(),
		coast: new OutlineCache(),
		areas: { relief: new AreaCaches(), cover: new AreaCaches() },
		heights: new HeightCache(),
		watercourses: new WatercourseCache(),
		rivers: new RiverCache(),
		cover: new CoverCache(),
		surface: new SurfaceCache(),
		climate: new ClimateCache(),
		places: new PlaceCache(),
		land: [],
		sources: new Map(),
	};
}

export interface Derived {
	scene: Scene;
	/** Where every name stands, in the order its entity was given. */
	places: Placement[];
	stats: DeriveStats;
}

/** Unit vector toward the light, in world axes (x east, y south, z up). */
function lightFrom({ fromDeg, rise }: StylePack['terrain']['light']): TerrainLook['light'] {
	// A bearing is clockwise from north, and north is up the page (toward smaller y).
	const [cos, sin] = cosSin((fromDeg / DEGREES_PER_TURN) * FULL_TURN);
	const length = Math.sqrt(1 + rise * rise);
	return { x: sin / length, y: -cos / length, z: rise / length };
}

/** How the scene shows its surface, from the style: the tilt and the light, at the map's scale. */
function terrainLook(
	{ style, terrain: ground, climate }: WorldConfig,
	metersPerMm: number,
): TerrainLook {
	const { terrain } = style;
	const liftPerM = (terrain.liftMmPerKm / METERS_PER_KM) * metersPerMm;
	return {
		liftPerM,
		light: lightFrom(terrain.light),
		// Slopes are lit as steep as the tilt draws them, so shading reads alike at every scale.
		exaggeration: liftPerM * terrain.shading,
		hardness: terrain.hardness,
		shadow: terrain.shadow,
		highlight: terrain.highlight,
		wet: terrain.wet,
		ground: terrain.ground,
		// Slopes are lit steeper than the tilt draws them by the shading's strength.
		snow: { ...terrain.snow, steepest: terrain.snow.steepest * terrain.shading },
		// A world may keep its cold water open: its ice is then no tone at all.
		ice: { ...terrain.ice, opacity: climate.seaIce > 0 ? terrain.ice.opacity : 0 },
		tint: terrain.tint,
		canopy: {
			color: terrain.canopy.color,
			dry: terrain.canopy.dry,
			cold: terrain.canopy.cold,
			hot: terrain.canopy.hot,
			opacity: terrain.canopy.opacity,
			grainM: terrain.canopy.grainMm * metersPerMm,
			relief: terrain.canopy.relief,
		},
		flat: terrain.flat,
		edge: {
			color: terrain.edge.color,
			opacity: terrain.edge.opacity,
			widthM: terrain.edge.widthMm * metersPerMm,
		},
		water: {
			shallow: terrain.water.shallow,
			deep: terrain.water.deep,
			deepAtM: terrain.water.deepAtM,
			bands: terrain.water.bands,
			wander: terrain.water.wander,
			wanderM: terrain.water.wanderMm * metersPerMm,
		},
		coast: {
			color: terrain.coast.color,
			opacity: terrain.coast.opacity,
			// The shore is only measured so far out: the coast cannot be drawn beyond that.
			widthM: Math.min(terrain.coast.widthMm, ground.offshoreMm) * metersPerMm,
			litShare: terrain.coast.litShare,
		},
		grain: { strength: terrain.grain.strength, sizeM: terrain.grain.sizeMm * metersPerMm },
	};
}

/**
 * Strokes as the terrain's provenance: each one's id, and the ground its shape covers. What
 * is known of strokes no longer in the world is forgotten.
 */
function terrainSources(
	{ surface, relief, cover }: WorldLayers,
	known: Map<string, TerrainSource>,
): { ground: TerrainSource[]; cover: TerrainSource[] } {
	const live = new Set<string>();
	const sourcesOf = (ops: readonly (SurfaceOp | AreaOp)[]) =>
		ops.map((op) => {
			live.add(op.id);
			let source = known.get(op.id);
			if (!source) {
				source = terrainSource(op);
				known.set(op.id, source);
			}
			return source;
		});
	const sources = { ground: sourcesOf([...surface, ...relief]), cover: sourcesOf(cover) };
	for (const id of known.keys()) if (!live.has(id)) known.delete(id);
	return sources;
}

function terrainSource({ id, shape }: SurfaceOp | AreaOp): TerrainSource {
	const bounds = {
		minX: Number.POSITIVE_INFINITY,
		minY: Number.POSITIVE_INFINITY,
		maxX: Number.NEGATIVE_INFINITY,
		maxY: Number.NEGATIVE_INFINITY,
	};
	for (const ring of shape) {
		for (let i = 0; i + 1 < ring.length; i += 2) {
			const x = ring[i] ?? 0;
			const y = ring[i + 1] ?? 0;
			bounds.minX = Math.min(bounds.minX, x);
			bounds.maxX = Math.max(bounds.maxX, x);
			bounds.minY = Math.min(bounds.minY, y);
			bounds.maxY = Math.max(bounds.maxY, y);
		}
	}
	return { id, bounds };
}

function boundsRing({ minX, minY, maxX, maxY }: Bounds): Float64Array {
	return Float64Array.from([minX, minY, maxX, minY, maxX, maxY, minX, maxY]);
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
	// Strokes never change, so the same strokes in the same order make the same coast: a
	// stroke on another layer costs the coast nothing.
	const inputs = new Fingerprint().addString(JSON.stringify({ frame, view, generator }));
	for (const op of surface) inputs.addString(op.id);
	const coastInputs = inputs.digest();
	if (caches.coastInputs !== coastInputs) {
		caches.land = naturalOutline(
			clippedLand(surface, frame, view.extent, caches.fold),
			surface,
			{ frame, metersPerMm: view.metersPerMm, generator, extent: view.extent },
			caches.coast,
		);
		caches.coastInputs = coastInputs;
	}
	return caches.land;
}

export function deriveMap(
	input: DeriveInput,
	caches: EngineCaches = createCaches(),
	clock?: Clock,
): Derived {
	const { layers, frame, view, content } = input;
	const config = worldConfig(input.style, input.settings);
	const { style } = config;
	const replayedBefore = caches.fold.replayed;
	const stageMs = clock
		? (Object.fromEntries(DERIVE_STAGES.map((stage) => [stage, 0])) as Record<DeriveStage, number>)
		: undefined;
	const timed = <T>(stage: DeriveStage, run: () => T): T => {
		if (!clock || !stageMs) return run();
		const started = clock();
		const result = run();
		stageMs[stage] += clock() - started;
		return result;
	};

	const coastPaths = timed('coast', () => coastOf(input, layers.surface, caches));

	const outlines = timed('areas', () => ({
		relief: areasOnLand(layers.relief, coastPaths, frame, caches.areas.relief),
		cover: areasOnLand(layers.cover, coastPaths, frame, caches.areas.cover),
	}));

	const ground = timed('heights', () =>
		heightfield(
			{
				land: coastPaths,
				relief: content.relief.map((cls) => ({ cls, outline: outlines.relief.get(cls.id) ?? [] })),
				generator: config.terrain,
				frame,
				metersPerMm: view.metersPerMm,
			},
			caches.heights,
		),
	);
	const { courses, moisture } = timed('watercourses', () =>
		watercourses(
			{
				ground,
				generator: config.watercourses,
				climate: config.climate,
				extent: view.extent,
				maxHeightM: maxHeightM(config.terrain),
				seaDepthM: config.terrain.seaDepthM,
				frame,
				metersPerMm: view.metersPerMm,
			},
			caches.watercourses,
		),
	);
	const heights = timed('carve', () =>
		carved(
			ground,
			courses,
			{ generator: config.watercourses, metersPerMm: view.metersPerMm },
			caches.rivers,
		),
	);
	// The climate is no stage of its own: it is the rain's wetness and a kept field of warmth.
	const warmth = warmthOf({
		generator: config.climate,
		extent: view.extent,
		frame,
		metersPerMm: view.metersPerMm,
	});
	const climate = moisture && climateField(moisture, warmth, view.extent, caches.climate);
	const look = terrainLook(config, view.metersPerMm);
	// Cover is shown in the surface, as its grain. A class is drawn when the style says how and
	// the content pack knows it.
	const painted = content.cover.flatMap((cls): CoverClass[] => {
		const outline = outlines.cover.get(cls.id);
		const treatment = style.cover[cls.id];
		return outline && treatment
			? [{ amount: treatment.density, maxHeightM: cls.maxHeightM, outline }]
			: [];
	});
	const cover = timed('cover', () =>
		coverTiles(
			heights,
			painted,
			{
				frame,
				edgeM: style.terrain.coverEdgeMm * view.metersPerMm,
				// Steepness is judged as the tilt draws it, so cover thins alike at every scale.
				steepest: style.terrain.coverSteepest / look.liftPerM,
				wanderM: style.terrain.coverWanderMm * view.metersPerMm,
				wanderWavelengthM: style.terrain.coverWanderWavelengthMm * view.metersPerMm,
			},
			caches.cover,
		),
	);
	const surface = timed('surface', () =>
		surfaceItems(
			heights,
			cover,
			terrainSources(layers, caches.sources),
			// A stroke's edge is roughened within its corridor, then shapes the heights beyond it.
			heightReachM(config.terrain, view.metersPerMm) +
				surfaceGenerator.corridorMaxMm * surfaceGenerator.amplitudeOfCorridor * view.metersPerMm,
			caches.surface,
		),
	);
	// A name holds on to what is drawn: a class the pack knows, a cover the style shows.
	const places = timed('places', () =>
		placesOf(
			input.entities ?? [],
			{
				land: coastPaths,
				relief: content.relief.flatMap(({ id }) => {
					const outline = outlines.relief.get(id);
					return outline ? [{ classId: id, outline }] : [];
				}),
				cover: content.cover.flatMap(({ id }) => {
					const outline = outlines.cover.get(id);
					return outline && style.cover[id] ? [{ classId: id, outline }] : [];
				}),
				courses,
				frame,
				metersPerMm: view.metersPerMm,
			},
			caches.places,
		),
	);
	return {
		scene: {
			metersPerMm: view.metersPerMm,
			extent: view.extent,
			terrain: look,
			...(heights.sea ? { sea: heights.sea } : {}),
			...(climate ? { climate } : {}),
			items: surface,
		},
		places,
		stats: {
			opsReplayed: caches.fold.replayed - replayedBefore,
			...(stageMs ? { stageMs } : {}),
		},
	};
}
