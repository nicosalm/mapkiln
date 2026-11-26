// Backend-agnostic display list. The engine produces it; Pixi (screen) and SVG (export)
// draw it. Geometry is in world meters.
import type { ClimateField, SeaField, SurfaceTile } from './ground';

/** A ring or polyline as interleaved x, y pairs in world meters. */
export type Ring = Float64Array;

/** Color roles are resolved to concrete colors by the active style pack and scheme. */
export type ColorRole =
	| 'paper'
	| 'land-wet'
	| 'land-cold'
	| 'land-cold-wet'
	| 'land-hot'
	| 'land-hot-wet'
	| 'snow'
	| 'water-shallow'
	| 'water-deep'
	| 'coast'
	| 'relief-shadow'
	| 'relief-light'
	| 'relief-tint'
	| 'relief-edge'
	| 'cover-canopy'
	| 'cover-canopy-dry'
	| 'cover-canopy-cold'
	| 'cover-canopy-hot'
	| 'relief-low'
	| 'relief-low-dry'
	| 'relief-low-cold'
	| 'relief-low-hot'
	| 'sea-ice'
	| 'realm-1'
	| 'realm-2'
	| 'realm-3'
	| 'realm-4'
	| 'realm-5'
	| 'realm-6'
	| 'realm-7'
	| 'realm-8'
	| 'border';

export type ColorScheme = 'light' | 'dark';

interface ItemBase {
	id: string;
	/** IDs of the intent records this item was derived from. */
	provenance: string[];
	/**
	 * Content fingerprint: two items with the same id and key draw identically, so a backend
	 * may keep what it drew last time. Absent means "always redraw".
	 */
	key?: string;
}

/**
 * One tile of the surface, land and the water near it: the ground as heights, which backends
 * draw lifted up the page by the scene's tilt and toned by its light. Tiles are listed north
 * to south, so drawing them in order puts nearer ground over farther.
 */
export interface SurfaceItem extends ItemBase, SurfaceTile {
	kind: 'surface';
}

/** A color laid over the surface, at this opacity where it applies in full. */
export interface Tone {
	color: ColorRole;
	opacity: number;
}

/** How a scene shows its surface: tilted toward the viewer, lit, and toned. */
export interface TerrainLook {
	/** The tilt: map meters the ground is drawn up the page per meter of height. */
	liftPerM: number;
	/** Unit vector toward the light, in world axes (x east, y south, z up). */
	light: { x: number; y: number; z: number };
	/** How strongly slopes catch the light: their vertical exaggeration. */
	exaggeration: number;
	/**
	 * How hard the shading is. At 0 a slope is shaded in proportion to how far it turns from
	 * the light; toward 1 the half-shades deepen, so faces read as planes and not as a soft
	 * swelling.
	 */
	hardness: number;
	/** Slopes facing away from the light. */
	shadow: Tone;
	/** Slopes facing the light. */
	highlight: Tone;
	/**
	 * Land where rain falls, deepening with how wet the ground is. High ground holds less: the
	 * tone thins as `tint` deepens, so a wet lowland, a dry one and the heights each read apart.
	 */
	wet: Tone;
	/**
	 * The ground by how warm it is. `paper` and the wet tone's color are the ground in a mild
	 * climate, dry and wet; these are the same in a cold one and a hot one. The ground is all
	 * cold where warmth is `coldAt` or less, mild from `coolAt` to `warmAt`, and all hot from
	 * `hotAt` up, easing between.
	 */
	ground: {
		cold: { dry: ColorRole; wet: ColorRole };
		hot: { dry: ColorRole; wet: ColorRole };
		coldAt: number;
		coolAt: number;
		warmAt: number;
		hotAt: number;
	};
	/**
	 * Snow: lies in full where warmth is `band` or more below `below`, and thins out up to
	 * `below`. Warmth falls with height, so it caps high ground first and lies down to the sea
	 * only in the cold. It lies over the ground and under the trees. Steep ground sheds it: by
	 * `shed` of it where the slope, as it is lit, reaches `steepest`, and by less from half that.
	 */
	snow: Tone & { below: number; band: number; steepest: number; shed: number };
	/**
	 * Ice on water, the sea's and a lake's and a river's alike: where warmth by the water is
	 * below `below`, give or take, so its margin is broken: floes stand off it and leads open
	 * in it. Its edges are crisp at any magnification, and drawn as a coast is: a dark line on
	 * the water and a rim lit or shaded by the scene's light.
	 */
	ice: Tone & { below: number };
	/** High ground, deepening up to `fullM`. */
	tint: Tone & { fullM: number };
	/**
	 * Tree cover: a grain of small mounds, each `grainM` apart, toned and lit like the ground
	 * they stand on. `relief` is how strongly a mound catches the light. Its color follows the
	 * climate: `color` where the land is soaked and `dry` where it is parched, in a mild one;
	 * `hot` in place of `color` in a hot one; and `cold` in a cold one, wet or dry.
	 */
	canopy: Tone & {
		dry: ColorRole;
		cold: ColorRole;
		hot: ColorRole;
		grainM: number;
		relief: number;
	};
	/**
	 * Low ground that relief lets down (lowland): a tone, `color` where the land is soaked and
	 * `dry` where it is parched, so a fen and a dry basin do not read alike; `hot` in place of
	 * `color` in a hot climate, and `cold` in a cold one, wet or dry.
	 */
	flat: Tone & { dry: ColorRole; cold: ColorRole; hot: ColorRole };
	/**
	 * The dark edge under a silhouette, where ground stands against whatever lies behind it:
	 * what makes a peak read as sharp. It runs `widthM` down the page from the silhouette.
	 */
	edge: Tone & { widthM: number };
	/**
	 * Water: `shallow` where it has no depth, deepening to `deep` at `deepAtM` and below. With
	 * `bands` it deepens in that many even steps, each a level tone with a crisp edge, and the
	 * edges wander by up to `wander` of a band in swings `wanderM` long. Without, it deepens
	 * evenly.
	 */
	water: {
		shallow: ColorRole;
		deep: ColorRole;
		deepAtM: number;
		bands: number;
		wander: number;
		wanderM: number;
	};
	/**
	 * The dark line on the water along a bank, where land meets it: what draws the coast. It
	 * is full where the bank faces away from the light, reaching `widthM` out; where the bank
	 * faces the light it keeps `litShare` of that, in strength and in reach. Both banks of a
	 * watercourse lay theirs, so a stream narrower than the line is drawn as a line.
	 */
	coast: Tone & { widthM: number; litShare: number };
	/**
	 * The print's grain, over land and water alike: every tone is up to `strength` lighter or
	 * darker from speck to speck. The coarsest specks are `sizeM` across, with finer ones
	 * inside them that show as the map is magnified.
	 */
	grain: { strength: number; sizeM: number };
	/**
	 * The realms that hold the land (PLAN D74). Each lays a band of its color inside its own
	 * edge, along shores and borders alike: `band` strong at the edge and gone `bandM` in, with
	 * a level strip of `strip` more over the first `stripM`. Where a border runs overland a
	 * `line` is drawn on it; along a watercourse or a shore the water is the line. `colors`
	 * are what a realm may take: a tile says which of them each of its realms has.
	 */
	realm: {
		band: number;
		bandM: number;
		strip: number;
		stripM: number;
		line: Tone & { widthM: number };
		colors: readonly ColorRole[];
	};
}

export type SceneItem = SurfaceItem;

export interface Bounds {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
}

export interface Scene {
	/** World meters per paper millimeter at the view's design scale. */
	metersPerMm: number;
	/** World bounds the scene covers. */
	extent: Bounds;
	/** How every surface item is drawn. */
	terrain: TerrainLook;
	/** How deep the water is, everywhere; absent while there is no land. */
	sea?: SeaField;
	/** How wet and how warm the land is, everywhere; absent while there is no land. */
	climate?: ClimateField;
	/** In draw order, back to front. */
	items: SceneItem[];
}

export {
	type ClimateField,
	type CoarseGrid,
	groundSource,
	type HeightSource,
	nearestStretch,
	pageBounds,
	REALMS,
	type RealmReading,
	RIVERS,
	type RiverReading,
	realmBetween,
	type SeaField,
	SURFACE_MARGIN,
	SURFACE_SAMPLES,
	SURFACE_TILE_CELLS,
	type SurfaceTile,
	seenGroundY,
	TEMPERATE,
	type TileRealms,
	type TileRivers,
} from './ground';
export { layerSlope, layerWeights, NOISE, noiseLattice } from './noise';
export { BANDS, EDGE, GRAIN, ICE, MOUTH, type Rgb, surfaceRaster } from './surface';
