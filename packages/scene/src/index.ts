// Backend-agnostic display list. The engine produces it; Pixi (screen) and SVG (export)
// draw it. Geometry is in world meters.

import type { ClimateField, SeaField, SurfaceTile } from './ground';
import type { FieldsLayout } from './worked-ground';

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
	| 'water-shallow-cold'
	| 'water-shallow-hot'
	| 'water-deep'
	| 'coast'
	| 'relief-shadow'
	| 'relief-light'
	| 'relief-tint'
	| 'relief-tint-cold'
	| 'relief-tint-hot'
	| 'relief-edge'
	| 'cover-canopy'
	| 'cover-canopy-dry'
	| 'cover-canopy-cold'
	| 'cover-canopy-hot'
	| 'field-leaf'
	| 'field-grain'
	| 'field-plowed'
	| 'field-hedge'
	| 'sand'
	| 'sand-cold'
	| 'sand-hot'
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
	| 'border'
	| 'symbol'
	| 'symbol-halo'
	| 'water-ink'
	| 'river-ink'
	| 'area-ink'
	| 'paint-warm'
	| 'paint-cool'
	| 'piece-light'
	| 'piece-dark';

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

/** What a tone's color is in a cold climate and in a hot one, in place of its own. */
export interface ByClimate {
	cold: ColorRole;
	hot: ColorRole;
}

/** How a scene shows its surface: tilted toward the viewer, lit, and toned. */
/** The leaves of a tree's crown, in its outline, its light and its color. */
export interface Foliage {
	/** How far a crown's outline strays from round, as a share of the mounds' grain. */
	ragged: number;
	/** How steep the clumps of leaves on a crown are. */
	clumps: number;
	/** How much lighter or darker than its neighbors a crown may be, as a share of its color. */
	toneSpread: number;
	/** The share of the light on lit slopes that leaves give back. */
	lit: number;
}

/** Worn ground. It changes how slopes are lit and not how high the ground is. */
export interface Weathering {
	/** How steep the sides of the gullies on steep ground are. The widest gullies are about `gullyM` apart. */
	gullies: number;
	gullyM: number;
	/** How steep the bumps on sloping ground are, each about `bumpM` across. */
	bumps: number;
	bumpM: number;
}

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
	 * only in the cold. It lies over the ground and under the trees, which hold `onTrees` of it,
	 * so a forest under snow reads as dusted. Steep ground sheds it: by `shed` of it where the
	 * slope, as it is lit, reaches `steepest`, and by less from half that.
	 */
	snow: Tone & { below: number; band: number; steepest: number; shed: number; onTrees: number };
	/**
	 * Ice on water, the sea's and a lake's and a river's alike: where warmth by the water is
	 * below `below`, give or take, so its margin is broken: floes stand off it and leads open
	 * in it. Its edges are crisp at any magnification, and drawn as a coast is: a dark line on
	 * the water and a rim lit or shaded by the scene's light.
	 */
	ice: Tone & { below: number };
	/**
	 * Bare rock, `cold` in place of `color` in a cold climate and `hot` in a hot one. High ground
	 * is rock, deepening up to `fullM`, and so is steep ground, however low: `onSteep` of the way
	 * where the slope, as it is lit, reaches `steepest`, and less from half that.
	 */
	tint: Tone & ByClimate & { fullM: number; steepest: number; onSteep: number };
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
		/** What makes a mound read as leaves. Absent, a mound is smooth. */
		foliage?: Foliage;
	};
	/** How weather has worn the slopes. Absent, they are smooth. */
	weathering?: Weathering;
	/**
	 * Low ground that relief lets down (lowland): a tone, `color` where the land is soaked and
	 * `dry` where it is parched, so a fen and a dry basin do not read alike; `hot` in place of
	 * `color` in a hot climate, and `cold` in a cold one, wet or dry.
	 */
	flat: Tone & { dry: ColorRole; cold: ColorRole; hot: ColorRole };
	/**
	 * Farmland: fields `longM` by `shortM`, laid out one way a district at a time, each in leaf,
	 * in grain or plowed, with hedges `hedgeM` wide between them. `opacity` is the fields' and the
	 * hedges' alike. In a cold climate the fields take on the ground's color by `coldCast`, and in
	 * a hot one by `hotCast`.
	 */
	fields: FieldsLayout & {
		leaf: ColorRole;
		grain: ColorRole;
		plowed: ColorRole;
		hedge: ColorRole;
		opacity: number;
		coldCast: number;
		hotCast: number;
	};
	/**
	 * Sand in dunes `lengthM` from crest to crest, toned and lit like the ground they stand on:
	 * `relief` is how strongly a dune catches the light, and `wind` the way they climb. The sand is
	 * `cold` in place of `color` in a cold climate and `hot` in a hot one.
	 */
	dunes: Tone & ByClimate & { lengthM: number; relief: number; wind: { x: number; y: number } };
	/**
	 * The dark edge under a silhouette, where ground stands against whatever lies behind it:
	 * what makes a peak read as sharp. It runs `widthM` down the page from the silhouette.
	 */
	edge: Tone & { widthM: number };
	/**
	 * Water: `shallow` where it has no depth, deepening to `deep` at `deepAtM` and below. With
	 * `bands` it deepens in that many even steps, each a level tone with a crisp edge, and the
	 * edges wander by up to `wander` of a band in swings `wanderM` long. Without, it deepens
	 * evenly. The shallows are `cold` in place of `shallow` in a cold climate and `hot` in a hot
	 * one; the deep is one color everywhere.
	 */
	water: ByClimate & {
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
	 * watercourse lay theirs, so a stream narrower than the line is drawn as a line. On the
	 * water a marsh holds the line reaches `marshShare` as far, and on a river's `riverShare`; as
	 * far as anywhere without.
	 */
	coast: Tone & { widthM: number; litShare: number; marshShare?: number; riverShare?: number };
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
	/** The surface drawn as an inked and painted illustration (PLAN D129); a print's smooth shading without. */
	inked?: InkedLook;
}

/** A way across the page or the ground, as a unit vector: x east, y south. */
export interface Heading {
	x: number;
	y: number;
}

/**
 * Brush strokes as a texture: noise drawn out `lengthM` along `along` and `widthM` across it,
 * each stroke swaying across its way by up to `wobble` of its width.
 */
export interface StrokeLook {
	lengthM: number;
	widthM: number;
	along: Heading;
	wobble: number;
}

/**
 * The surface as an illustration in ink and paint: light in flat steps, the shapes of shadow
 * and the forests' edges drawn in ink, deep shadow hatched, and the ground and water laid in
 * brush strokes of mixed color. Coasts, the edge under a silhouette and a realm's band are
 * drawn crisp, and lines are in the edge's color.
 */
export interface InkedLook {
	/** How strongly ink lines are laid. */
	lineOpacity: number;
	/** The light reads the ground's slope this many cells either way: small bumps do not catch it. */
	slopeCells: number;
	/**
	 * The light in steps. Shadow steps up to each of `tones` where shade (as a print would
	 * draw it) passes each of `steps`, and the highlight to `lit` from `litFrom`, each step
	 * eased over `softness` of shade (`litSoftness` for the highlight): steep ground crosses a
	 * step within a pixel, gentle ground over a long way, so hills stay molded while peaks read
	 * as planes.
	 */
	light: {
		steps: readonly [number, number];
		tones: readonly [number, number, number];
		litFrom: number;
		lit: number;
		softness: number;
		litSoftness: number;
	};
	/** The edge under a silhouette: at least `least` of its width where its fold is shallow, faded out below `fadeShare` of a full fold. */
	edge: { least: number; fadeShare: number };
	/**
	 * An ink line `widthM` wide where shade crosses the first step, on ground where it does so
	 * at least `fadeFrom` over `fadeM`: the outline of a shadow's shape, which gentle ground
	 * lacks. Looked for within `window` of the step.
	 */
	outline: { widthM: number; window: number; fadeM: number; fadeFrom: number };
	/** An ink line along a forest's edge, where its cover is `at`, `widthM` wide. */
	forestLine: { at: number; widthM: number };
	/** An ink line round each tree's crown: `widthM` on its shadowed side, `litShare` of that on its lit side. */
	crown: { widthM: number; litShare: number };
	/** A realm's band as a level band of `strength`, `widthM` wide, in place of one that fades. */
	realmBand: { strength: number; widthM: number };
	/**
	 * Hatching in shadow: lines `spacingM` apart across `across` on the page, from where shadow
	 * passes `from`, thickening from `least` to `most` of their spacing as it deepens over
	 * `softness`; a second set across `crossAcross` from `crossFrom`. Lines sway by up to
	 * `wobble` of their spacing over `wobbleSpacings` of it.
	 */
	hatch: {
		from: number;
		opacity: number;
		softness: number;
		spacingM: number;
		across: Heading;
		crossAcross: Heading;
		crossFrom: number;
		least: number;
		most: number;
		wobble: number;
		wobbleSpacings: number;
	};
	/**
	 * Paint: strokes on the land laid one way or `turned`, as broad patches `turnPatchM` across
	 * choose with `turnSharpness`, lightening and darkening it by up to `strength` and making the
	 * light's steps ragged by `ragged`; patches `patchM` across mixing up to `warm` of
	 * `paint-warm` and `cool` of `paint-cool` into the ground; and strokes on the water, which
	 * make its bands ragged by `waterRagged` and tone it by `waterStrength` of `strength`.
	 */
	paint: {
		stroke: StrokeLook;
		turned: StrokeLook;
		turnPatchM: number;
		turnSharpness: number;
		strength: number;
		ragged: number;
		patchM: number;
		warm: number;
		cool: number;
		water: StrokeLook;
		waterRagged: number;
		waterStrength: number;
	};
}

export type SceneItem = SurfaceItem;

/**
 * One shape of a mark, about the mark's own point: sizes in world meters at the map's scale,
 * x to the east and y down the page. A backend draws each kind of shape by what it has
 * registered for the kind.
 */
export type MarkShape =
	| { kind: 'disc'; radiusM: number; color: ColorRole }
	| { kind: 'ring'; radiusM: number; widthM: number; color: ColorRole }
	/** A filled outline through points given as x, y pairs. It is solid unless told how strongly it is laid, from 0 to 1. */
	| { kind: 'polygon'; points: readonly number[]; color: ColorRole; opacity?: number };

/**
 * A mark at a point of the map: what people put there (a settlement, a site), drawn over the
 * surface and never hidden by it. It stands on the ground at (x, y) and is drawn where that
 * ground is drawn: up the page by the scene's tilt, in proportion to `heightM`.
 */
export interface MarkItem {
	id: string;
	/** IDs of the intent records this mark was derived from. */
	provenance: string[];
	/** Content fingerprint: two marks with the same id and key draw identically. */
	key: string;
	/** Where it stands on the ground, in world meters. */
	x: number;
	y: number;
	/** How high the ground stands there. */
	heightM: number;
	/** Its shapes, the first lowest. */
	shapes: readonly MarkShape[];
}

/** How far a mark reaches from its point: the farthest any of its shapes does. */
export function markReachM({ shapes }: Pick<MarkItem, 'shapes'>): number {
	let reach = 0;
	for (const shape of shapes) {
		if (shape.kind === 'disc') reach = Math.max(reach, shape.radiusM);
		else if (shape.kind === 'ring') reach = Math.max(reach, shape.radiusM + shape.widthM / 2);
		else {
			for (let i = 0; i + 1 < shape.points.length; i += 2) {
				const x = shape.points[i] ?? 0;
				const y = shape.points[i + 1] ?? 0;
				reach = Math.max(reach, Math.sqrt(x * x + y * y));
			}
		}
	}
	return reach;
}

/** How a line is drawn: sizes in world meters at the map's scale. */
export interface LineLook {
	widthM: number;
	color: ColorRole;
	/** How strongly the line is drawn over what lies under it, from 0 to 1. Solid without. */
	opacity?: number;
	/** A rim of this color, this wide on either side, laid under the line: it reads on any ground. */
	rim?: { widthM: number; color: ColorRole };
	/** Drawn in dashes: how long each is, and the gap after it. A solid line without. */
	dashM?: readonly [number, number];
	/** Ties across the line, as a railroad has: a stroke this long and this wide, every so far along it. */
	ties?: { everyM: number; lengthM: number; widthM: number };
}

/** A stretch of a line that is in sight. */
export interface LineRun {
	/** x, y pairs on the ground, in world meters. */
	points: Float64Array;
	/** How high the ground stands at each point: what lifts it up the page. */
	heightsM: Float32Array;
	/**
	 * How far along the whole line the stretch begins, as the line is drawn on the page: its
	 * dashes keep the step of the dashes before whatever hides the line between.
	 */
	fromM: number;
	hidden?: HiddenEnds;
}

/**
 * The ends of a stretch where the line continues out of sight behind nearer ground. The line is
 * cut there along the outline of that ground instead of getting a round end. Each value is the
 * slant of the cut: how many meters farther the line runs per meter to the right of its middle,
 * facing the way it disappears. 0 is a square cut.
 */
export interface HiddenEnds {
	start?: number;
	end?: number;
}

/** A stroke on the page, as x, y pairs. */
export interface Stroke {
	points: Float64Array;
	hidden?: HiddenEnds;
}

/**
 * A line people put on the map (a route), drawn over the surface where the ground it runs on
 * is drawn: up the page by the scene's tilt. Nearer ground hides it as it hides the ground
 * behind it, so only the stretches in sight are listed.
 */
export interface LineItem {
	id: string;
	/** IDs of the intent records this line was derived from. */
	provenance: string[];
	/** Content fingerprint: two lines with the same id and key draw identically. */
	key: string;
	look: LineLook;
	runs: readonly LineRun[];
}

/** How many numbers each glyph of a label takes: its index in the face, its origin, its baseline's direction. */
export const GLYPH_STRIDE = 5;

/** A halo round a label's glyphs: its color, and how far out from their outline it reaches. It is solid. */
export interface Halo {
	color: ColorRole;
	widthM: number;
}

/**
 * How far past the ink a halo may reach, as a share of the label's em: as far as the screen's
 * glyph fields reach. Both backends draw a halo to `haloReachM`, so a name set small has the
 * same halo on screen and in export.
 */
export const HALO_REACH_OF_EM = 0.1875;

/** How far past its ink a label's halo is drawn. */
export function haloReachM(label: Pick<LabelItem, 'emM' | 'halo'>): number {
	return Math.min(label.halo?.widthM ?? 0, label.emM * HALO_REACH_OF_EM);
}

/**
 * A name set on the map: glyphs of a face, each along its baseline, about a point. It stands
 * on the ground at (x, y) and is drawn where that ground is drawn, up the page by the scene's
 * tilt in proportion to `heightM`, and whole: no ground is drawn over it.
 */
export interface LabelItem {
	id: string;
	/** IDs of the intent records this label was derived from: the entity whose name it is first. */
	provenance: string[];
	/** Content fingerprint: two labels with the same id and key draw identically. */
	key: string;
	/** The name it sets. */
	text: string;
	/** The ground it stands on, in world meters, and how high that ground stands. */
	x: number;
	y: number;
	heightM: number;
	/** The face its glyphs are of, by id, and the size of the face's em in world meters at the map's scale. */
	face: string;
	emM: number;
	color: ColorRole;
	halo?: Halo;
	/**
	 * `GLYPH_STRIDE` numbers to each glyph: its index in the face; where its origin lies from the
	 * point the label is drawn about, x to the east and y down the page, in meters; and the
	 * direction its baseline runs, as a unit vector x and y.
	 */
	glyphs: Float64Array;
	/** What of the page its glyphs and their halo may cover, from the point it is drawn about. */
	bounds: Bounds;
}

/** How a scene's pieces are made: the material's id, and the light on it in each scheme, colors as `#rrggbb`. */
export interface PieceLookStyle {
	material: string;
	ink: ColorRole;
	lit: Record<ColorScheme, { sun: string; sky: string; stain: { color: string; share: number } }>;
}

/**
 * A piece that stands on the map (PLAN D161): a figure, or a token with one raised on it. It
 * stands on the ground at (x, y) and is drawn where that ground is drawn. A backend draws its
 * picture `sizeM` across, with the piece's foot at `pieceFoot`, and its name with it.
 */
export interface PieceItem {
	id: string;
	/** IDs of the intent records this piece was derived from: the entity it is named by. */
	provenance: string[];
	/** Content fingerprint: two pieces with the same id and key draw identically. */
	key: string;
	/** Where it was put, in world meters, and how high its ground lies. */
	x: number;
	y: number;
	heightM: number;
	/** How far from there it is drawn on the page, to stand clear of the pieces beside it (`pieceFoot`). */
	aside: { x: number; y: number };
	/** The figure it is, by the id its art is kept under. */
	shape: string;
	look: 'carved' | 'token';
	color: ColorRole;
	/** How wide its picture is at the map's scale, in world meters. */
	sizeM: number;
	/** Its name, drawn straight under its foot, over the names of the pieces behind it; none where it is hidden. */
	label?: LabelItem;
}

/** The shapes that make up a stroke. A backend draws all of them in the stroke's color. */
export interface StrokeParts {
	line: Float64Array;
	cap: 'round' | 'butt';
	/** Centers of discs as wide as the line, as x, y pairs. They round the one end of a line whose other end is cut. */
	rounds: Float64Array;
	/** Quadrilaterals that extend a cut end to the slant it is cut at. */
	wedges: Float64Array[];
}

/** A wedge overlaps its line by this share of the line's width. Without the overlap a seam shows between them. */
const WEDGE_OVERLAP = 0.25;
/**
 * The ink of a cut line runs past its rim by this share of the rim's width. If both were cut at
 * the same place, a thin line of the rim would show along the cut.
 */
const INK_PAST_RIM = 0.3;

/** The `pastM` of a line's ink in `partsOf`. */
export function inkPastRimM({ rim }: LineLook): number {
	return (rim?.widthM ?? 0) * INK_PAST_RIM;
}

/** A line with these lengths taken off its start and its end. */
function shortened(points: Float64Array, startM: number, endM: number): Float64Array {
	const cut = (line: Float64Array, byM: number): Float64Array => {
		let left = byM;
		for (let k = 0; k + 3 < line.length && left > 0; k += 2) {
			const [ax = 0, ay = 0, bx = 0, by = 0] = line.subarray(k, k + 4);
			const length = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
			if (length <= left) {
				left -= length;
				continue;
			}
			const rest = line.slice(k);
			rest[0] = ax + ((bx - ax) * left) / length;
			rest[1] = ay + ((by - ay) * left) / length;
			return rest;
		}
		return left > 0 ? new Float64Array() : line;
	};
	return backward(cut(backward(cut(points, startM)), endM));
}

/** A line's points in reverse order. */
function backward(points: Float64Array): Float64Array {
	const turned = new Float64Array(points.length);
	for (let k = 0; k + 1 < points.length; k += 2) {
		turned[k] = points[points.length - 2 - k] ?? 0;
		turned[k + 1] = points[points.length - 1 - k] ?? 0;
	}
	return turned;
}

/**
 * Splits a stroke into the shapes to draw at a width. A hidden end is cut `pastM` beyond the
 * ground that hides it. All backends use this, so the screen and exports cut a line the same way.
 */
export function partsOf({ points, hidden = {} }: Stroke, widthM: number, pastM = 0): StrokeParts {
	const { start, end } = hidden;
	const none = new Float64Array();
	if (start === undefined && end === undefined) {
		return { line: points, cap: 'round', rounds: none, wedges: [] };
	}
	const halfM = widthM / 2;
	const rounds: number[] = [];
	const wedges: Float64Array[] = [];
	/** Adds the round end or the wedge at the last point of a line. */
	const finish = (line: Float64Array, slant: number | undefined) => {
		const [x = 0, y = 0] = line.subarray(-2);
		if (slant === undefined) {
			rounds.push(x, y);
			return;
		}
		const base = Math.abs(slant) * halfM + widthM * WEDGE_OVERLAP;
		// A line shorter than its wedge takes its direction from its first point.
		const behind = shortened(line, 0, base);
		const [fromX = x, fromY = y] = behind.length > 0 ? behind.subarray(-2) : line;
		const length = Math.sqrt((x - fromX) * (x - fromX) + (y - fromY) * (y - fromY));
		if (!(length > 0)) return;
		const alongX = (x - fromX) / length;
		const alongY = (y - fromY) / length;
		const corner = (onM: number, rightM: number) => [
			x + alongX * onM - alongY * rightM,
			y + alongY * onM + alongX * rightM,
		];
		wedges.push(
			Float64Array.from([
				...corner(-base, -halfM),
				...corner(pastM - slant * halfM, -halfM),
				...corner(pastM + slant * halfM, halfM),
				...corner(-base, halfM),
			]),
		);
	};
	finish(backward(points), start);
	finish(points, end);
	return {
		line: shortened(points, Math.abs(start ?? 0) * halfM, Math.abs(end ?? 0) * halfM),
		cap: 'butt',
		rounds: Float64Array.from(rounds),
		wedges,
	};
}

/** A stretch as one stroke without dashes, as its rim is drawn. */
export function wholeOf(run: LineRun, liftPerM: number): Stroke {
	return { points: runOnPage(run, liftPerM), ...(run.hidden ? { hidden: run.hidden } : {}) };
}

/** A stretch of a line as it is drawn on the page: x, y pairs, each lifted by the height of its ground. */
export function runOnPage({ points, heightsM }: LineRun, liftPerM: number): Float64Array {
	const drawn = new Float64Array(points.length);
	for (let k = 0; k + 1 < points.length; k += 2) {
		drawn[k] = points[k] ?? 0;
		drawn[k + 1] = (points[k + 1] ?? 0) - (heightsM[k / 2] ?? 0) * liftPerM;
	}
	return drawn;
}

/**
 * The ties across a stretch of a line, on the page: each a stroke of two points square to the
 * line, in step with the ties of the stretches before it. Every backend draws these, so a tie
 * falls in the same place on screen and in export.
 */
export function tiesOf(run: LineRun, { ties }: LineLook, liftPerM: number): Float64Array[] {
	if (!ties || !(ties.everyM > 0)) return [];
	const drawn = runOnPage(run, liftPerM);
	const half = ties.lengthM / 2;
	const strokes: Float64Array[] = [];
	// How far the stretch runs before its first tie.
	let next = Math.ceil(run.fromM / ties.everyM) * ties.everyM - run.fromM;
	for (let k = 0; k + 3 < drawn.length; k += 2) {
		const ax = drawn[k] ?? 0;
		const ay = drawn[k + 1] ?? 0;
		const alongX = (drawn[k + 2] ?? 0) - ax;
		const alongY = (drawn[k + 3] ?? 0) - ay;
		const length = Math.sqrt(alongX * alongX + alongY * alongY);
		if (!(length > 0)) continue;
		const acrossX = (-alongY / length) * half;
		const acrossY = (alongX / length) * half;
		for (; next <= length; next += ties.everyM) {
			const x = ax + (alongX * next) / length;
			const y = ay + (alongY * next) / length;
			strokes.push(Float64Array.of(x - acrossX, y - acrossY, x + acrossX, y + acrossY));
		}
		next -= length;
	}
	return strokes;
}

/**
 * What to draw of a stretch of a line, on the page: the stretch itself for a solid line, and
 * for a dashed one each dash, in step with the dashes of the stretches before it. Every
 * backend draws these, so a dash falls in the same place on screen and in export.
 */
export function strokesOf(run: LineRun, { dashM }: LineLook, liftPerM: number): Stroke[] {
	const whole = wholeOf(run, liftPerM);
	if (!dashM) return [whole];
	const [dash, gap] = dashM;
	const period = dash + gap;
	if (!(dash > 0) || !(period > 0)) return [whole];
	const drawn = whole.points;
	const strokes: Stroke[] = [];
	const { start, end } = run.hidden ?? {};
	/** Adds a dash. It is cut if it touches a hidden end of the stretch. */
	const add = (dashed: number[], reachesEnd: boolean) => {
		const reachesStart = dashed[0] === drawn[0] && dashed[1] === drawn[1];
		const hidden = {
			...(reachesStart && start !== undefined ? { start } : {}),
			...(reachesEnd && end !== undefined ? { end } : {}),
		};
		strokes.push({
			points: Float64Array.from(dashed),
			...(hidden.start === undefined && hidden.end === undefined ? {} : { hidden }),
		});
	};
	// How far into its period the pattern is where the stretch begins.
	let into = run.fromM - Math.floor(run.fromM / period) * period;
	let stroke: number[] = [];
	for (let k = 0; k + 3 < drawn.length; k += 2) {
		const ax = drawn[k] ?? 0;
		const ay = drawn[k + 1] ?? 0;
		const bx = drawn[k + 2] ?? 0;
		const by = drawn[k + 3] ?? 0;
		const length = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
		let at = 0;
		while (at < length) {
			const inked = into < dash;
			const left = (inked ? dash : period) - into;
			const step = Math.min(left, length - at);
			if (inked) {
				if (stroke.length === 0)
					stroke.push(ax + ((bx - ax) * at) / length, ay + ((by - ay) * at) / length);
				const to = at + step;
				stroke.push(ax + ((bx - ax) * to) / length, ay + ((by - ay) * to) / length);
			}
			at += step;
			into += step;
			if (into >= period) into = 0;
			else if (inked && into >= dash && stroke.length > 0) {
				add(stroke, false);
				stroke = [];
			}
		}
	}
	if (stroke.length > 0) add(stroke, true);
	return strokes;
}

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
	/** The lines people put on the map, drawn over the surface and under the marks, in this order; absent where there is none. */
	lines?: LineItem[];
	/** What people put on the map at a point, drawn over the surface in this order; absent where there is none. */
	marks?: MarkItem[];
	/** The names set on the map, drawn over everything else in this order; absent where there is none. */
	labels?: LabelItem[];
	/**
	 * What a view from afar shows in place of `labels`: the names of the largest areas alone,
	 * each round the middle of its area. Never printed: a print is the map at its scale, where
	 * `labels` stand. Absent where no such name is set.
	 */
	overview?: LabelItem[];
	/** The pieces that stand on the map, over its names, in this order; absent where there is none. */
	pieces?: PieceItem[];
	/** What the pieces are made of and how they are lit: also for one being put on a map that has none. */
	pieceStyle?: PieceLookStyle;
	/** The sheet a print is laid on, drawn over the names; absent where nothing of it is shown. */
	sheet?: SheetItems;
}

/**
 * The sheet a print of the map is laid on (PLAN M6): the part of the page it covers, and what
 * is drawn round the map and over it, flat on the page: its marks, its pieces, then its words over them.
 */
export interface SheetItems {
	bounds: Bounds;
	/** Where its frame cuts the map: nothing of the map is drawn past it. Absent with no frame. */
	cut?: Bounds;
	marks: MarkItem[];
	labels: LabelItem[];
	/** Samples of the map's pieces, over its marks; absent where the legend lists none. */
	pieces?: PieceItem[];
}

export {
	FLAG,
	FLAG_ARRANGEMENTS,
	FLAG_LAYOUT_GROUPS,
	FLAG_LAYOUTS,
	type FlagArrangement,
	type FlagDrawing,
	type FlagLayout,
	type FlagLayoutGroup,
	type FlagRgb,
	type FlagSymbolArt,
	flagArrangement,
	flagLayout,
	flagPixels,
	type SymbolRows,
	stampSymbol,
	symbolLine,
} from './flag';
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
export { PIECE_BODY, pieceFoot } from './pieces';
export {
	BANDS,
	EDGE,
	FOLIAGE,
	GRAIN,
	gullyWeights,
	ICE,
	INKED,
	LIT,
	MOUTH,
	type Rgb,
	SNOWED,
	strokeAt,
	surfaceRaster,
	WORN,
	waterStrokeRate,
} from './surface';
export { DUNES, FIELDS, type FieldsLayout } from './worked-ground';
