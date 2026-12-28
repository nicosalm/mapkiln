// The derivation pipeline (DATA_MODEL §6) for one view: fold each paint layer, grow natural
// outlines, raise the terrain, then build the scene: the surface, land and water, as tiles.
// Every stage keeps tile caches in `EngineCaches`, so a local edit recomputes only what it
// touches.
import {
	type ClassId,
	type ContentPack,
	type InkedStyle,
	type SettingValues,
	type StrokeStyle,
	type StylePack,
	type SurfaceGenerator,
	surfaceGenerator,
	type WorldConfig,
	worldConfig,
} from '@map/packs';
import {
	type Bounds,
	FLAG,
	type Heading,
	type InkedLook,
	type LabelItem,
	REALMS,
	type Scene,
	type StrokeLook,
	type TerrainLook,
} from '@map/scene';
import { cosSin, Fingerprint, hashString } from '@map/shared';
import { DEFAULT_TYPEFACE, type FaceSet, type Typeface } from '@map/text';
import { FillRule, intersect, type Paths64 } from 'clipper2-ts';
import { AreaLabelCache, areaClassOf, areaLabels, overviewRules } from './area-labels';
import type { AreaShape } from './area-room';
import { AreaCaches, type AreaLayerId, type AreaOp, areasOnLand, standingOps } from './areas';
import { ringToPath, type WorldFrame } from './geometry';
import { type LabelOverrides, shownNames, sizeScaleOf } from './label-overrides';
import type { NamesBefore } from './label-room';
import {
	courseSource,
	gatherCrossings,
	heldBeside,
	LabelCache,
	lineSource,
	namesBeside,
	placedByThemselves,
	setBeside,
} from './labels';
import { heldAlong, LineLabelCache, lineLabels, riverLines, roadLines } from './line-labels';
import type { GroundPoint } from './named-area';
import { naturalOutline, OutlineCache } from './outline';
import {
	DEFAULT_PIECE_LOOK,
	PieceCache,
	type PieceFeature,
	type PieceLook,
	pieceItems,
} from './pieces';
import {
	areasHeld,
	type EntitySeed,
	heldCourses,
	landAreaM2,
	PlaceCache,
	type Placement,
	paintedGrounds,
	placesOf,
} from './places';
import {
	markShapes,
	PointCache,
	type PointFeature,
	type PointView,
	pointMarks,
	pointStandings,
	type Standing,
	standingAt,
} from './points';
import { insideBy } from './pole';
import { RealmCache, realmTiles } from './realms';
import {
	namedLineId,
	RouteCache,
	type RouteFeature,
	type RouteFound,
	routedItems,
} from './route-items';
import { layOutSheet, legendEntries, type SheetInput, sheetKeptClear } from './sheet';
import { FoldCache, type SurfaceOp } from './surface';
import {
	ClimateCache,
	type Cover,
	CoverCache,
	type CoverClass,
	type CoverKind,
	type CoverOptions,
	carved,
	climateField,
	coverTiles,
	groundReader,
	HeightCache,
	heightfield,
	heightReachM,
	maxHeightM,
	plainFloorM,
	RiverCache,
	SurfaceCache,
	surfaceItems,
	type TerrainSource,
	type TerrainSources,
	tileReadFor,
	WatercourseCache,
	warmthOf,
	watercourses,
} from './terrain';
import type { PeakPatches } from './terrain/peak-patches';
import {
	type Polity,
	TerritoryCache,
	type TerritoryView,
	territories,
	territoryAreas,
} from './territories';
import { carriedPastEdge, EdgeCarry, type WorldEdge } from './world-edge';
import { type Zone, ZoneCache, zoneAreas } from './zones';

const METERS_PER_KM = 1000;
const DEGREES_PER_TURN = 360;
const FULL_TURN = Math.PI * 2;

export interface ViewSpec {
	/** The world's bounds: land is clipped to it. The canvas itself shows no border. */
	extent: Bounds;
	/**
	 * What the climate and the rain are worked out within, where it is not the extent: every
	 * extent the world has had (PLAN D133), so moving its edges in crops the map and leaves its
	 * weather, and the rivers that follow it, as they were.
	 */
	weather?: Bounds;
	metersPerMm: number;
}

/** What users painted, per layer, in world meters. */
export interface WorldLayers {
	surface: readonly SurfaceOp[];
	relief: readonly AreaOp[];
	cover: readonly AreaOp[];
	/**
	 * The land polities hold (DATA_MODEL §4.2): each stroke gives its ground to the polity
	 * whose entity's id is its value, or to no one.
	 */
	political: readonly AreaOp[];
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
	/** The zones painted over the map (DATA_MODEL §4.3), each under the name it was painted for. */
	zones?: readonly Zone[];
	/** The polities there are (DATA_MODEL §4.4): the political layer's strokes are painted for these. */
	polities?: readonly Polity[];
	/** The polities that have a flag, by id: the overview sets each one's name with room for it (PLAN D160). */
	flagged?: readonly string[];
	/** The settlements and sites put on the map (DATA_MODEL §4.3), each under the name it was put for. */
	points?: readonly PointFeature[];
	/** The routes drawn on the map (DATA_MODEL §4.3), each as the stroke it was drawn with. */
	routes?: readonly RouteFeature[];
	/** The pieces that stand on the map (PLAN D161), and how the world has them made. */
	pieces?: readonly PieceFeature[];
	pieceLook?: PieceLook;
	/** What each named thing is called, by its entity's id: the names set on the map are these. */
	names?: Readonly<Record<string, string>>;
	/** What the world says of its names' labels beside their style: hidden, sized, put by hand. */
	labels?: LabelOverrides;
	/** Peaks changed by hand (DATA_MODEL §4.6), by the ids of the scatter points they stand at. */
	peaks?: PeakPatches;
	/** The faces names are set in. Without them no name is set. */
	faces?: FaceSet;
	/** The typeface the world's names are set in: its own choice, or the default. */
	typeface?: Typeface;
	/** The sheet a print is laid on, and what is shown on it (PLAN M6); none where nothing is. */
	sheet?: SheetInput;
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
	'territories',
	'surface',
	'points',
	'routes',
	'zones',
	'places',
	'sheet',
	'labels',
	'pieces',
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
	/** Plateaus as they stand under the other relief painted over them. */
	standing: AreaCaches;
	heights: HeightCache;
	watercourses: WatercourseCache;
	rivers: RiverCache;
	cover: Record<CoverKind, CoverCache>;
	surface: SurfaceCache;
	climate: ClimateCache;
	territories: TerritoryCache;
	realms: RealmCache;
	zones: ZoneCache;
	points: PointCache;
	routes: RouteCache;
	places: PlaceCache;
	labels: LabelCache;
	lineLabels: LineLabelCache;
	/** Names of the largest areas, set before every other name, and the names of the rest, set after. */
	leadingAreaLabels: AreaLabelCache;
	areaLabels: AreaLabelCache;
	/** The names of the largest areas as the overview sets them, each by itself. */
	overviewLabels: AreaLabelCache;
	pieces: PieceCache;
	/** The coastline as last derived, in world units, and what it was derived from. */
	land: Paths64;
	coastInputs?: string;
	/** The ground each stroke covers, by stroke id: strokes never change. */
	sources: Map<string, TerrainSource>;
	/** Painted areas carried past the world's edge, while the sheet's frame cuts the map there. */
	edge: EdgeCarry;
}

export function createCaches(): EngineCaches {
	return {
		fold: new FoldCache(),
		coast: new OutlineCache(),
		areas: { relief: new AreaCaches(), cover: new AreaCaches() },
		standing: new AreaCaches(),
		heights: new HeightCache(),
		watercourses: new WatercourseCache(),
		rivers: new RiverCache(),
		cover: { trees: new CoverCache(), fields: new CoverCache(), sand: new CoverCache() },
		surface: new SurfaceCache(),
		climate: new ClimateCache(),
		territories: new TerritoryCache(),
		realms: new RealmCache(),
		zones: new ZoneCache(),
		points: new PointCache(),
		routes: new RouteCache(),
		places: new PlaceCache(),
		labels: new LabelCache(),
		lineLabels: new LineLabelCache(),
		leadingAreaLabels: new AreaLabelCache(),
		areaLabels: new AreaLabelCache(),
		overviewLabels: new AreaLabelCache(),
		pieces: new PieceCache(),
		land: [],
		sources: new Map(),
		edge: new EdgeCarry(),
	};
}

export interface Derived {
	scene: Scene;
	/**
	 * Where every name stands: seeded names in the order they were given, then the zones in
	 * theirs, then the polities in theirs.
	 */
	places: Placement[];
	/** Each route that has a way, in the order the routes were given: how long that way is. */
	routes: RouteFound[];
	/** How much of the world is land, in square meters. */
	landM2: number;
	/**
	 * The names the map has no room for, by their entities' ids in order: a name shown and with
	 * a label in the style that no place, stretch or ground holds clear. Absent when every name
	 * is set.
	 */
	crowdedOut?: string[];
	/**
	 * The lands an overview names that a realm's name is set on, by their entities' ids in order: seen
	 * closer than that, the map names the realms and not the land under them. Absent when there is none.
	 */
	underRealms?: string[];
	stats: DeriveStats;
}

const LANDMASS = 'landmass';

/** The lands, by id in order, that any of these names stands on. */
function landsUnder(
	names: readonly LabelItem[],
	lands: readonly { id: string; shape: AreaShape }[],
	quantumM: number,
): string[] {
	const isOn = ({ rings, bounds }: AreaShape, { x, y }: LabelItem) =>
		x >= bounds.minX &&
		x <= bounds.maxX &&
		y >= bounds.minY &&
		y <= bounds.maxY &&
		insideBy(rings as Paths64, x / quantumM, y / quantumM) > 0;
	return lands
		.filter(({ shape }) => names.some((name) => isOn(shape, name)))
		.map(({ id }) => id)
		.sort();
}

/** Unit vector toward the light, in world axes (x east, y south, z up). */
function lightFrom({ fromDeg, rise }: StylePack['terrain']['light']): TerrainLook['light'] {
	// A bearing is clockwise from north, and north is up the page (toward smaller y).
	const [cos, sin] = cosSin((fromDeg / DEGREES_PER_TURN) * FULL_TURN);
	const length = Math.sqrt(1 + rise * rise);
	return { x: sin / length, y: -cos / length, z: rise / length };
}

/** The way toward a compass bearing, on the page or the ground: north is up the page. */
function headingOf(bearingDeg: number): Heading {
	const [cos, sin] = cosSin((bearingDeg / DEGREES_PER_TURN) * FULL_TURN);
	return { x: sin, y: -cos };
}

function strokeLook(
	{ lengthMm, widthMm, bearingDeg, wobble }: StrokeStyle,
	metersPerMm: number,
): StrokeLook {
	return {
		lengthM: lengthMm * metersPerMm,
		widthM: widthMm * metersPerMm,
		along: headingOf(bearingDeg),
		wobble,
	};
}

/** The style's inked surface at the map's scale, its ways as unit vectors. */
function inkedLook(inked: InkedStyle, metersPerMm: number): InkedLook {
	const { outline, forestLine, crown, realmBand, hatch, paint } = inked;
	// Hatching is laid by how far across its lines a point lies: the way a quarter turn from theirs.
	const quarterTurnDeg = DEGREES_PER_TURN / 4;
	return {
		lineOpacity: inked.lineOpacity,
		slopeCells: inked.slopeCells,
		light: inked.light,
		edge: inked.edge,
		outline: {
			widthM: outline.widthMm * metersPerMm,
			window: outline.window,
			fadeM: outline.fadeMm * metersPerMm,
			fadeFrom: outline.fadeFrom,
		},
		forestLine: { at: forestLine.at, widthM: forestLine.widthMm * metersPerMm },
		crown: { widthM: crown.widthMm * metersPerMm, litShare: crown.litShare },
		realmBand: { strength: realmBand.strength, widthM: realmBand.widthMm * metersPerMm },
		hatch: {
			from: hatch.from,
			opacity: hatch.opacity,
			softness: hatch.softness,
			spacingM: hatch.spacingMm * metersPerMm,
			across: headingOf(hatch.bearingDeg + quarterTurnDeg),
			crossAcross: headingOf(hatch.crossBearingDeg + quarterTurnDeg),
			crossFrom: hatch.crossFrom,
			least: hatch.least,
			most: hatch.most,
			wobble: hatch.wobble,
			wobbleSpacings: hatch.wobbleSpacings,
		},
		paint: {
			stroke: strokeLook(paint.stroke, metersPerMm),
			turned: strokeLook(
				{ ...paint.stroke, bearingDeg: paint.stroke.bearingDeg + paint.turnDeg },
				metersPerMm,
			),
			turnPatchM: paint.turnPatchMm * metersPerMm,
			turnSharpness: paint.turnSharpness,
			strength: paint.strength,
			ragged: paint.ragged,
			patchM: paint.patchMm * metersPerMm,
			warm: paint.warm,
			cool: paint.cool,
			water: strokeLook(paint.water, metersPerMm),
			waterRagged: paint.waterRagged,
			waterStrength: paint.waterStrength,
		},
	};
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
		tint: { ...terrain.tint, steepest: terrain.tint.steepest * terrain.shading },
		canopy: {
			color: terrain.canopy.color,
			dry: terrain.canopy.dry,
			cold: terrain.canopy.cold,
			hot: terrain.canopy.hot,
			opacity: terrain.canopy.opacity,
			grainM: terrain.canopy.grainMm * metersPerMm,
			relief: terrain.canopy.relief,
			...(terrain.canopy.foliage ? { foliage: terrain.canopy.foliage } : {}),
		},
		...(terrain.weathering
			? {
					weathering: {
						gullies: terrain.weathering.gullies,
						gullyM: terrain.weathering.gullyMm * metersPerMm,
						bumps: terrain.weathering.bumps,
						bumpM: terrain.weathering.bumpMm * metersPerMm,
					},
				}
			: {}),
		flat: terrain.flat,
		fields: {
			leaf: terrain.fields.leaf,
			grain: terrain.fields.grain,
			plowed: terrain.fields.plowed,
			hedge: terrain.fields.hedge,
			opacity: terrain.fields.opacity,
			coldCast: terrain.fields.coldCast,
			hotCast: terrain.fields.hotCast,
			districtM: terrain.fields.districtMm * metersPerMm,
			longM: terrain.fields.longMm * metersPerMm,
			shortM: terrain.fields.shortMm * metersPerMm,
			hedgeM: terrain.fields.hedgeMm * metersPerMm,
		},
		dunes: {
			color: terrain.dunes.color,
			cold: terrain.dunes.cold,
			hot: terrain.dunes.hot,
			opacity: terrain.dunes.opacity,
			lengthM: terrain.dunes.lengthMm * metersPerMm,
			relief: terrain.dunes.relief,
			wind: headingOf(terrain.dunes.towardDeg),
		},
		edge: {
			color: terrain.edge.color,
			opacity: terrain.edge.opacity,
			widthM: terrain.edge.widthMm * metersPerMm,
		},
		water: {
			shallow: terrain.water.shallow,
			cold: terrain.water.cold,
			hot: terrain.water.hot,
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
			...(terrain.coast.marshShare === undefined ? {} : { marshShare: terrain.coast.marshShare }),
			...(terrain.coast.riverShare === undefined ? {} : { riverShare: terrain.coast.riverShare }),
		},
		grain: { strength: terrain.grain.strength, sizeM: terrain.grain.sizeMm * metersPerMm },
		realm: {
			band: terrain.realm.band,
			bandM: terrain.realm.bandMm * metersPerMm,
			strip: terrain.realm.strip,
			stripM: terrain.realm.stripMm * metersPerMm,
			line: {
				color: terrain.realm.line.color,
				opacity: terrain.realm.line.opacity,
				widthM: terrain.realm.line.widthMm * metersPerMm,
			},
			colors: terrain.realm.colors,
		},
		...(terrain.inked ? { inked: inkedLook(terrain.inked, metersPerMm) } : {}),
	};
}

/**
 * Strokes as the terrain's provenance: each one's id, and the ground its shape covers. What
 * is known of strokes no longer in the world is forgotten.
 */
function terrainSources(
	{ surface, relief, cover, political }: WorldLayers,
	known: Map<string, TerrainSource>,
): TerrainSources {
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
	const sources = {
		ground: sourcesOf([...surface, ...relief]),
		cover: sourcesOf(cover),
		political: sourcesOf(political),
	};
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

/** How a world's territories are worked out: how near a watercourse a border runs along it. */
function territoryView(
	{ political }: WorldConfig,
	frame: WorldFrame,
	{ metersPerMm }: ViewSpec,
): TerritoryView {
	return {
		frame,
		metersPerMm,
		snapM: political.snapMm * metersPerMm,
		easeM: political.easeMm * metersPerMm,
	};
}

/**
 * Where the name of a new polity would stand if these strokes were painted for it: on the
 * land they would give it, in the world as `caches` last derived it from `input`. Nothing
 * where they would give it no land. A derive of the world with the polity founded says the
 * same point, having worked it out the same way.
 */
export function polityStanding(
	input: DeriveInput,
	strokes: readonly AreaOp[],
	caches: EngineCaches,
): GroundPoint | undefined {
	const id = strokes[0]?.value;
	if (typeof id !== 'string') return undefined;
	const config = worldConfig(input.style, input.settings);
	const view = territoryView(config, input.frame, input.view);
	const ops = [...input.layers.political, ...strokes];
	// The strokes may never be painted: what was painted stays folded beside them.
	caches.territories.areas.fold.hold(input.layers.political.length);
	const edge = worldEdgeOf(input, config);
	const made = territories(
		ops,
		[...(input.polities ?? []).map((polity) => polity.id), id],
		caches.land,
		caches.watercourses.last?.watershed.courses ?? [],
		view,
		caches.territories,
		edge && { edge, carry: caches.edge },
	);
	const [founded] = territoryAreas(
		[{ id, classId: '', color: 0 }],
		made,
		ops,
		view,
		caches.territories,
	);
	return founded && founded.outline.length > 0 ? { x: founded.x, y: founded.y } : undefined;
}

/** How a world's point features hold on: how far a river or a shore may lie from where one was put. */
function pointView(
	{ points }: WorldConfig,
	frame: WorldFrame,
	{ metersPerMm }: ViewSpec,
): PointView {
	return {
		frame,
		holdM: points.holdMm * metersPerMm,
		shoreInsetM: points.shoreInsetMm * metersPerMm,
	};
}

/**
 * Where a point feature put at a point would stand, in the world as `caches` last derived it
 * from `input`: on the watercourse or the shore within `reachM` of the point, and otherwise
 * at the point itself. A derive of the world with it put there says the same, having worked
 * it out the same way, for as long as what it stands on lies within the hold of where it
 * was put.
 */
export function pointStandingAt(
	input: DeriveInput,
	at: GroundPoint,
	reachM: number,
	caches: EngineCaches,
): Standing {
	const view = pointView(worldConfig(input.style, input.settings), input.frame, input.view);
	return standingAt(
		at.x,
		at.y,
		Math.min(reachM, view.holdM),
		{ land: caches.land, courses: caches.watercourses.last?.watershed.courses ?? [] },
		view,
	);
}

function boundsRing({ minX, minY, maxX, maxY }: Bounds): Float64Array {
	return Float64Array.from([minX, minY, maxX, minY, maxX, maxY, minX, maxY]);
}

/** The land painted, cut to the world, or carried past its edge where the frame cuts the map. */
function clippedLand(
	ops: readonly SurfaceOp[],
	frame: WorldFrame,
	extent: Bounds,
	fold: FoldCache,
	edge: WorldEdge | undefined,
): Paths64 {
	const { land } = fold.fold(ops, frame);
	if (edge) return carriedPastEdge(land, edge);
	return intersect(land, [ringToPath(boundsRing(extent), frame.quantumM, 0)], FillRule.NonZero);
}

function grown({ minX, minY, maxX, maxY }: Bounds, byM: number): Bounds {
	return { minX: minX - byM, minY: minY - byM, maxX: maxX + byM, maxY: maxY + byM };
}

/**
 * Where the world ends, while the sheet's frame cuts the map there, and how far past that it
 * goes on: as far as its highest ground is drawn up the page, so ground lifted from beyond the
 * edge fills to the line; as far again as a coast reaches inland, by the land's rise from the
 * shore or a realm's band; and as far as a coast may wander from where it was painted. So the
 * coast out there never shows inside the line.
 */
function worldEdgeOf(
	{ sheet, generator = surfaceGenerator, view, frame }: DeriveInput,
	config: WorldConfig,
): WorldEdge | undefined {
	if (!sheet?.parts.includes('frame')) return undefined;
	const { terrain, style } = config;
	const liftMm = (maxHeightM(terrain) / METERS_PER_KM) * style.terrain.liftMmPerKm;
	const reachMm = Math.max(terrain.landRiseMm, style.terrain.realm.bandMm);
	const wanderMm = generator.corridorMaxMm * generator.amplitudeOfCorridor * generator.roughnessMax;
	return {
		extent: view.extent,
		bleedM: (liftMm + reachMm + wanderMm) * view.metersPerMm,
		quantumM: frame.quantumM,
	};
}

function coastOf(
	{ frame, view, generator = surfaceGenerator }: Omit<DeriveInput, 'style' | 'content'>,
	surface: readonly SurfaceOp[],
	caches: EngineCaches,
	edge: WorldEdge | undefined,
): Paths64 {
	// Strokes never change, so the same strokes in the same order make the same coast: a
	// stroke on another layer costs the coast nothing.
	const inputs = new Fingerprint().addString(JSON.stringify({ frame, view, generator, edge }));
	for (const op of surface) inputs.addString(op.id);
	const coastInputs = inputs.digest();
	if (caches.coastInputs !== coastInputs) {
		const extent = edge ? grown(view.extent, edge.bleedM) : view.extent;
		caches.land = naturalOutline(
			clippedLand(surface, frame, view.extent, caches.fold, edge),
			surface,
			{ frame, metersPerMm: view.metersPerMm, generator, extent },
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

	const edge = worldEdgeOf(input, config);
	const pastEdge = edge && { edge, carry: caches.edge };
	const coastPaths = timed('coast', () => coastOf(input, layers.surface, caches, edge));

	// Relief rises class out of class by level, and cover in the order the pack gives it, the
	// densest first: each layer's edges have a seed of their own, so a forest's edge never
	// echoes a range's.
	const edgesOf = (layer: AreaLayerId, order: readonly ClassId[]) => ({
		generator: config.edges,
		order,
		metersPerMm: view.metersPerMm,
		seed: hashString(`edge/${layer}`, frame.seed),
	});
	const outlines = timed('areas', () => ({
		relief: areasOnLand(
			layers.relief,
			coastPaths,
			frame,
			caches.areas.relief,
			edgesOf(
				'relief',
				[...content.relief].sort((a, b) => b.level - a.level).map(({ id }) => id),
			),
			pastEdge,
		),
		cover: areasOnLand(
			layers.cover,
			coastPaths,
			frame,
			caches.areas.cover,
			edgesOf(
				'cover',
				content.cover.map(({ id }) => id),
			),
			pastEdge,
		),
	}));

	const tables = new Set(
		content.relief.filter(({ tableM }) => tableM !== undefined).map(({ id }) => id),
	);
	const standing = standingOps(layers.relief, tables);
	const under = timed('areas', () =>
		standing.length > 0
			? areasOnLand(
					standing,
					coastPaths,
					frame,
					caches.standing,
					edgesOf('relief', [...tables]),
					pastEdge,
				)
			: undefined,
	);

	const ground = timed('heights', () =>
		heightfield(
			{
				land: coastPaths,
				relief: content.relief.map((cls) => ({
					cls,
					outline: outlines.relief.get(cls.id) ?? [],
					under: under?.get(cls.id) ?? [],
				})),
				generator: config.terrain,
				frame,
				metersPerMm: view.metersPerMm,
				...(input.peaks ? { peaks: input.peaks } : {}),
			},
			caches.heights,
		),
	);
	const { courses, water, moisture } = timed('watercourses', () =>
		watercourses(
			{
				ground,
				generator: config.watercourses,
				climate: config.climate,
				extent: view.weather ?? view.extent,
				plainFloorM: plainFloorM(config.terrain),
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
			water,
			{ generator: config.watercourses, metersPerMm: view.metersPerMm },
			caches.rivers,
		),
	);
	// The climate is no stage of its own: it is the rain's wetness and a kept field of warmth.
	const warmth = warmthOf({
		generator: config.climate,
		extent: view.weather ?? view.extent,
		frame,
		metersPerMm: view.metersPerMm,
	});
	const climate =
		moisture && climateField(moisture, warmth, view.weather ?? view.extent, caches.climate);
	const look = terrainLook(config, view.metersPerMm);
	// Cover is shown in the surface, as its grain. A class is drawn when the style says how and
	// the content pack knows it.
	const coverOptions: CoverOptions = {
		frame,
		edgeM: style.terrain.coverEdgeMm * view.metersPerMm,
		// Steepness is judged as the tilt draws it, so cover thins alike at every scale.
		steepest: style.terrain.coverSteepest / look.liftPerM,
	};
	/** What is painted of one kind of cover: each has a field of its own, as the surface shows each its own way. */
	const coverOf = (kind: CoverKind): Cover => {
		const painted = content.cover.flatMap((cls): CoverClass[] => {
			const outline = outlines.cover.get(cls.id);
			const treatment = style.cover[cls.id];
			return outline && treatment && (cls.of ?? 'trees') === kind
				? [{ amount: treatment.density, maxHeightM: cls.maxHeightM, outline }]
				: [];
		});
		// Sand fades in over a wider edge than trees and fields, so a dune field has no hard outline.
		const options =
			kind === 'sand'
				? { ...coverOptions, edgeM: style.terrain.dunes.edgeMm * view.metersPerMm }
				: coverOptions;
		return coverTiles(heights, painted, options, caches.cover[kind]);
	};
	const cover = timed('cover', () => ({
		trees: coverOf('trees'),
		fields: coverOf('fields'),
		sand: coverOf('sand'),
	}));
	// Who holds the land: what was painted for each polity, with its borders on the rivers they
	// were painted near, and for the tiles near an edge, whose ground each sample is.
	const polities = input.polities ?? [];
	const borders = territoryView(config, frame, view);
	const { made, realms } = timed('territories', () => {
		const held = territories(
			layers.political,
			polities.map(({ id }) => id),
			coastPaths,
			courses,
			borders,
			caches.territories,
			pastEdge,
		);
		const tiles = realmTiles(
			held,
			polities,
			heights,
			{
				colors: look.realm.colors.length,
				bandM: look.realm.bandM,
				lineM: look.realm.line.widthM,
				quantumM: frame.quantumM,
			},
			caches.realms,
		);
		return { made: held, realms: tiles };
	});
	const surface = timed('surface', () =>
		surfaceItems(
			heights,
			cover,
			realms,
			terrainSources(layers, caches.sources),
			{
				// A stroke's edge is roughened within its corridor, then shapes the heights beyond it.
				groundM:
					heightReachM(config.terrain, view.metersPerMm) +
					surfaceGenerator.corridorMaxMm * surfaceGenerator.amplitudeOfCorridor * view.metersPerMm,
				// A border runs along a river within the snap distance of where it was painted, and
				// its band lies inside it.
				politicalM:
					borders.snapM + borders.easeM + look.realm.bandM + REALMS.farCells * heights.cellM,
			},
			caches.surface,
		),
	);
	// Where each settlement and site stands: on the river or the shore it was put on, while
	// one lies near where it was put. Its mark is drawn where the ground there is drawn.
	const { standings, marks } = timed('points', () => {
		const stood = pointStandings(
			input.points ?? [],
			{ land: coastPaths, courses },
			pointView(config, frame, view),
			caches.points,
		);
		const ground = groundReader(heights);
		return {
			standings: stood,
			marks: pointMarks(
				stood,
				markShapes(style.symbols, view.metersPerMm),
				(x, y) => ground.heightAt(x, y),
				caches.points,
				heights,
			),
		};
	});
	// The way each route takes over the ground as the rivers carved it, between where the
	// things it was drawn from and to stand now: its line where it is in sight, and a bridge
	// where it crosses a watercourse.
	const routed = timed('routes', () =>
		routedItems(
			input.routes ?? [],
			new Map(standings.map(({ id, x, y }) => [id, { x, y }])),
			heights,
			cover.trees,
			water,
			{
				generator: config.routes,
				classes: content.routes.classes,
				style,
				seed: frame.seed,
				metersPerMm: view.metersPerMm,
				liftPerM: look.liftPerM,
				maxHeightM: maxHeightM(config.terrain),
				extent: view.extent,
			},
			caches.routes,
		),
	);
	// Zones read their own strokes, the world's edge and the coast round them, and nothing else.
	const zones = timed('zones', () =>
		zoneAreas(
			input.zones ?? [],
			{ frame, extent: view.extent, metersPerMm: view.metersPerMm, land: coastPaths },
			caches.zones,
		),
	);
	// A polity's name stands on the land it holds.
	const realmsNamed = timed('territories', () =>
		territoryAreas(
			polities,
			made,
			layers.political,
			{ frame, metersPerMm: view.metersPerMm },
			caches.territories,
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
				zones,
				polities: realmsNamed,
				points: standings,
				frame,
				metersPerMm: view.metersPerMm,
			},
			caches.places,
		),
	);
	// A bridge lies under the mark of a town that stands at it.
	const allMarks = [...routed.marks, ...marks];
	const sheet = timed('sheet', () =>
		input.sheet
			? layOutSheet(
					view,
					input.sheet,
					style.sheet,
					input.faces,
					input.typeface ?? DEFAULT_TYPEFACE,
					input.sheet.parts.includes('legend')
						? legendEntries(
								style,
								content,
								input.points ?? [],
								input.routes ?? [],
								view.metersPerMm,
								{ pieces: input.pieces ?? [], look: input.pieceLook ?? DEFAULT_PIECE_LOOK },
							)
						: [],
				)
			: undefined,
	);
	// Names keep clear of what the sheet sets over the map, as of the names set before them.
	const keptClear = sheetKeptClear(sheet);
	const clearOfSheet = ({ labels, boxes }: NamesBefore): NamesBefore => ({
		labels: [...labels, ...keptClear.labels],
		boxes,
	});
	// The names set on the map: those put by hand first, then the largest areas', settlements' and
	// sites' beside their marks, rivers' and roads' along their lines, and the other areas'
	// across them, each clear of every mark and every name set before it.
	const labels = timed(
		'labels',
		(): {
			items: LabelItem[];
			overview: LabelItem[];
			crowdedOut: string[];
			underRealms: string[];
		} => {
			const { faces, typeface = DEFAULT_TYPEFACE } = input;
			if (!faces) return { items: [], overview: [], crowdedOut: [], underRealms: [] };
			const overrides = input.labels ?? {};
			// A hidden name is set nowhere, and bars no other.
			const names = shownNames(input.names ?? {}, overrides);
			const labelView = {
				metersPerMm: view.metersPerMm,
				liftPerM: look.liftPerM,
				extent: view.extent,
			};
			const heightsAt = groundReader(heights);
			const areaGround = {
				heightAt: (x: number, y: number) => heightsAt.heightAt(x, y),
				tiles: heights.tiles,
				readFor: (key: string) => tileReadFor(heights, key),
			};
			// A range's or a forest's name is laid out in its area as it was painted: its natural
			// edge is drawn, and pointed at, and takes no name away. The folds are the very ones
			// the areas were roughened from.
			const painted = {
				relief: caches.areas.relief.fold.fold(layers.relief, frame),
				cover: caches.areas.cover.fold.fold(layers.cover, frame),
			};
			const held = areasHeld(caches.places).filter(({ id }) => names[id]);
			const areaNames = paintedGrounds(
				held,
				painted,
				coastPaths,
				frame.quantumM,
				caches.places,
			).flatMap(({ id, thing, x, y, shape }) => {
				const text = names[id];
				const classId = areaClassOf(thing);
				const sizeScale = sizeScaleOf(overrides[id]);
				return text && classId
					? [
							{
								id,
								text,
								classId,
								shape,
								x,
								y,
								water: thing.type === 'water-body',
								...(sizeScale === 1 ? {} : { sizeScale }),
							},
						]
					: [];
			});
			caches.labels.areas = new Map(areaNames.map(({ id, shape }) => [id, shape]));
			const crossings = gatherCrossings({ lines: routed.lines, courses }, labelView, caches.labels);
			const leads = ({ classId }: { classId: string }) =>
				style.labels.areas[classId]?.leads === true;
			// Settlements' and sites' names, with their places round their marks.
			const toSet = namesBeside(
				standings,
				names,
				allMarks,
				style.labels,
				faces,
				labelView,
				caches.labels,
				typeface,
				overrides,
			);
			const ground = { land: coastPaths, quantumM: frame.quantumM, liftPerM: look.liftPerM };
			const rivers = riverLines(
				heldCourses(caches.places),
				names,
				ground,
				(course) => courseSource(caches.labels, course),
				caches.lineLabels,
				overrides,
			);
			const routeNames = new Map(
				(input.routes ?? []).flatMap(({ id, classId, entityId }) => {
					const text = entityId ? names[entityId] : undefined;
					const lineId = namedLineId(id, style.routes[classId]);
					return entityId && text ? [[lineId, { entityId, text, classId }]] : [];
				}),
			);
			const roads = roadLines(
				routed.lines.flatMap((item) => {
					const named = routeNames.get(item.id);
					return named ? [{ ...named, item, own: lineSource(item) }] : [];
				}),
				look.liftPerM,
				caches.lineLabels,
				overrides,
			);
			const lines = [...rivers, ...roads];
			// Names put by hand first, each where it was put, whatever else is there: every other name
			// keeps clear of them, so nudging one moves only the names near it.
			const putBeside = heldBeside(toSet, labelView, caches.labels);
			const putAlong = heldAlong(
				lines,
				style.labels,
				faces,
				labelView,
				caches.lineLabels,
				typeface,
			);
			const put = [...putBeside, ...putAlong.items];
			// The largest areas' names next: from afar they are what the map shows, so they take the
			// middle of their areas, and every smaller name keeps clear of them. Settlements' and
			// sites' names that find their own places come after, and the largest names leave each
			// of them a place.
			const leading = areaLabels(
				areaNames.filter(leads),
				{
					marks: allMarks,
					...clearOfSheet({ labels: put, boxes: putAlong.boxes }),
					beside: placedByThemselves(toSet.named),
				},
				style.labels,
				faces,
				labelView,
				areaGround,
				frame.quantumM,
				caches.leadingAreaLabels,
				crossings,
				typeface,
			);
			const boxes = new Map([...putAlong.boxes, ...leading.boxes]);
			const before = [...put, ...leading.items];
			const beside = setBeside(
				toSet,
				crossings,
				style.labels,
				labelView,
				caches.labels,
				clearOfSheet({ labels: before, boxes }),
			);
			const along = lineLabels(
				lines,
				{ marks: allMarks, ...clearOfSheet({ labels: [...before, ...beside], boxes }) },
				style.labels,
				faces,
				labelView,
				caches.lineLabels,
				crossings,
				typeface,
				putAlong.laid,
			);
			const across = areaLabels(
				areaNames.filter((name) => !leads(name)),
				{ marks: allMarks, ...clearOfSheet({ labels: [...before, ...beside, ...along], boxes }) },
				style.labels,
				faces,
				labelView,
				areaGround,
				frame.quantumM,
				caches.areaLabels,
				crossings,
				typeface,
			);
			// Names put by hand are drawn over the rest.
			const items = [...leading.items, ...beside, ...along, ...across.items, ...put];
			const set = new Set(items.map(({ provenance }) => provenance[0]));
			const toName = [...toSet.named, ...lines, ...areaNames].map(({ id }) => id);
			// What a view from afar shows in place of every name: the largest areas' names alone, each
			// round the middle of its area, clear of one another and of the sheet, a land's first.
			const { heightMm, gapMm } = style.labels.overview.flag;
			const heightM = heightMm * view.metersPerMm;
			const flagged = new Set(input.flagged);
			const crown = {
				widthM: (heightM * FLAG.width) / FLAG.height,
				heightM,
				gapM: gapMm * view.metersPerMm,
			};
			const overview = areaLabels(
				areaNames.map((name) => (flagged.has(name.id) ? { ...name, crown } : name)),
				{ marks: [], ...keptClear },
				overviewRules(style.labels),
				faces,
				labelView,
				areaGround,
				frame.quantumM,
				caches.overviewLabels,
				undefined,
				typeface,
				{ centered: true },
			);
			const realmIds = new Set((input.polities ?? []).map(({ id }) => id));
			const afar = new Set(overview.items.map(({ provenance }) => provenance[0]));
			return {
				items,
				overview: overview.items,
				crowdedOut: toName.filter((id) => !set.has(id)).sort(),
				underRealms: landsUnder(
					items.filter(({ provenance }) => realmIds.has(provenance[0] ?? '')),
					areaNames.filter(({ id, classId }) => classId === LANDMASS && afar.has(id)),
					frame.quantumM,
				),
			};
		},
	);
	const pieces = timed('pieces', () => {
		if (!input.pieces?.length) return [];
		const ground = groundReader(heights);
		return pieceItems(
			{
				pieces: input.pieces,
				classes: content.pieces.classes,
				look: input.pieceLook ?? DEFAULT_PIECE_LOOK,
				style,
				names: input.names ?? {},
				labels: input.labels ?? {},
				typeface: input.typeface ?? DEFAULT_TYPEFACE,
				metersPerMm: view.metersPerMm,
				...(input.faces ? { faces: input.faces } : {}),
			},
			{ heightAt: (x, y) => ground.heightAt(x, y), liftPerM: look.liftPerM },
			caches.pieces,
		);
	});
	const scene: Scene = {
		metersPerMm: view.metersPerMm,
		extent: view.extent,
		terrain: look,
		...(heights.sea ? { sea: heights.sea } : {}),
		...(climate ? { climate } : {}),
		items: surface,
		...(routed.lines.length > 0 ? { lines: routed.lines } : {}),
		...(allMarks.length > 0 ? { marks: allMarks } : {}),
		...(labels.items.length > 0 ? { labels: labels.items } : {}),
		...(labels.overview.length > 0 ? { overview: labels.overview } : {}),
		...(pieces.length > 0 ? { pieces } : {}),
		pieceStyle: {
			material: style.pieces.material,
			ink: style.pieces.ink,
			lit: style.pieces.lit,
		},
	};
	return {
		scene: sheet ? { ...scene, sheet } : scene,
		places,
		routes: routed.found,
		landM2: landAreaM2(coastPaths, frame.quantumM),
		...(labels.crowdedOut.length > 0 ? { crowdedOut: labels.crowdedOut } : {}),
		...(labels.underRealms.length > 0 ? { underRealms: labels.underRealms } : {}),
		stats: {
			opsReplayed: caches.fold.replayed - replayedBefore,
			...(stageMs ? { stageMs } : {}),
		},
	};
}
