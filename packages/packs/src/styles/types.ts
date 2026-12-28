// What a style pack declares (DATA_MODEL §4.11): how a map looks. Every color is a named role
// in the pack's palette, one table per scheme; every size is in paper millimeters.
import type { ByClimate, ColorRole, ColorScheme, Foliage, Tone, Weathering } from '@map/scene';
import type { FaceStyle } from '@map/text';
import type { Palette } from './palette';
import type { CoverTreatment } from './treatments';

export interface StylePack {
	id: string;
	/** What the style is called where one is chosen. */
	name: string;
	/** A color for every role, in each scheme: changing a scheme is editing this table. */
	palette: Palette;
	terrain: TerrainStyle;
	/** Treatment per cover class id; a class the style doesn't list is not drawn. */
	cover: Record<string, CoverTreatment>;
	/**
	 * The mark of each class of point feature, by class id (a settlement, a site): shapes laid
	 * one over another, the first lowest. A class the style doesn't list is not drawn.
	 */
	symbols: Record<string, readonly SymbolShape[]>;
	/**
	 * How each class of route is drawn, by class id (a road, a trail): a line over the surface.
	 * A class the style doesn't list is not drawn.
	 */
	routes: Record<string, LineStyle>;
	/** How a route's crossing of a watercourse is marked. */
	bridge: BridgeStyle;
	/** What the pieces that stand on the map are made of, and how they are lit and named. */
	pieces: PieceStyle;
	/** How names are set on the map. */
	labels: LabelStyle;
	/** The sheet a print of the map is laid on: what is drawn round the map and over it. */
	sheet: SheetStyle;
}

/**
 * The sheet a world's map is printed on (PLAN M6): paper round the world with a line along its
 * edge, the world's name, a compass rose, a bar for the scale and a legend, each sized on paper
 * and drawn over everything else, the same on screen and in export.
 */
export interface SheetStyle {
	/** The paper outside the line along the world's edge, and how wide that line is. */
	marginMm: number;
	lineMm: number;
	/** The title, the arrow and the scale stand this far in from the line. */
	insetMm: number;
	paper: ColorRole;
	ink: ColorRole;
	/** Round each of the sheet's words, as round names, so they read over the map. */
	halo: { color: ColorRole; widthMm: number };
	/** The world's name, in capitals spaced out, with a halo of its own width. */
	title: { face: FaceStyle; capMm: number; trackingEm: number; haloMm: number };
	/**
	 * A line under the title, as the world says it, set smaller and this far below it. Its halo is
	 * thinner than the sheet's: the italic's strokes are fine, and a halo as wide as they are
	 * smudges them.
	 */
	subtitle: { face: FaceStyle; capMm: number; gapMm: number; haloMm: number };
	/**
	 * No word on the sheet has capitals smaller than this on paper, however small the sheet: a
	 * figure of the scale stays readable in print on a world resized small.
	 */
	leastCapMm: number;
	/**
	 * Everything on the sheet is drawn at its size here on a sheet whose shorter side is this long
	 * on paper, a new world's, and in proportion on a sheet resized larger or smaller, within
	 * these shares of it (PLAN D133): so it reads on a small world and never swamps a large one.
	 */
	referenceSideMm: number;
	scaled: { least: number; most: number };
	/**
	 * A compass rose of eight points under an N (Nico's pick of five renders, 2026-12-22). Each
	 * point is half ink and half paper. The four main points lie over the four between them, and
	 * a ring lies behind them all.
	 */
	north: {
		/** How far the north point reaches from the middle: it is the longest. */
		northMm: number;
		/** How far the east, south and west points reach. */
		mainMm: number;
		/** How far the four points between them reach. */
		minorMm: number;
		/** How far from the middle two main points meet, and two points between them. */
		cornerMm: number;
		minorCornerMm: number;
		/** The ring's radius. */
		ringMm: number;
		lineMm: number;
		face: FaceStyle;
		letterCapMm: number;
		gapMm: number;
	};
	/**
	 * A bar in segments of ink and paper, a round distance long and about this share of the
	 * map's width at most, with a figure under the end of each segment.
	 */
	scale: {
		heightMm: number;
		lineMm: number;
		mostShare: number;
		face: FaceStyle;
		labelCapMm: number;
		gapMm: number;
	};
	/**
	 * A key to the marks and lines the map uses (Nico's pick of three renders, 2026-12-22): a
	 * panel of paper with a line round it, a heading, and a row for each class, its sample drawn
	 * as the map draws it.
	 */
	legend: {
		/** The paper between the panel's line and what it holds, and how wide that line is. */
		padMm: number;
		lineMm: number;
		/** The heading, in spaced capitals, and how far the first row stands below it. */
		headFace: FaceStyle;
		headCapMm: number;
		headTrackingEm: number;
		headGapMm: number;
		/** A row: its height, how wide its sample is, and the gap between the sample and its label. */
		rowMm: number;
		sampleMm: number;
		gapMm: number;
		face: FaceStyle;
		capMm: number;
		/** A piece's row, taller than a mark's, and how wide its picture is there: smaller than on the map. */
		pieceRowMm: number;
		pieceMm: number;
	};
}

/** How names are set on the map (PLAN D80), sized on paper. */
export interface LabelStyle {
	/**
	 * The name of each class of point feature, by class id (a settlement, a site), set beside
	 * its mark. A class the style doesn't list has no label.
	 */
	points: Record<string, PointLabelStyle>;
	/**
	 * The name of each kind of line, by its class (`watercourse` for a river, a route's class
	 * for a road), set along it. A class the style doesn't list has no label.
	 */
	lines: Record<string, LineLabelStyle>;
	/**
	 * The name of each kind of area, by its class (`landmass`, `sea` or `lake` for the land and
	 * the water, a painted class's id for the rest), set across it. A class the style doesn't
	 * list has no label.
	 */
	areas: Record<string, AreaLabelStyle>;
	/** How wide the halo round a name's letters is drawn. */
	halo: HaloStyle;
	/** A name beside a mark stands this far from the mark's edge. */
	gapMm: number;
	/** No two names come nearer each other than this. */
	spacingMm: number;
	/**
	 * What a view from afar shows in place of every name: the names of the classes of area listed
	 * here, each round the middle of its area, by its class's rule in `areas` but for what is
	 * given here, and no two nearer each other than its own spacing.
	 */
	overview: {
		areas: Record<string, Partial<AreaLabelStyle>>;
		spacingMm: number;
		/** How tall a realm's flag is over its name there, and how far off it (PLAN D160). */
		flag: { heightMm: number; gapMm: number };
	};
}

/**
 * How far a halo reaches out from the letters: a share of the name's em, between a least and a
 * most on paper, so names of every size look stroked alike. A halo is solid. The halos of two
 * letters overlap where a name is set close, and a halo that let the ground through would be
 * paler there.
 */
export interface HaloStyle {
	ofEm: number;
	leastMm: number;
	mostMm: number;
}

/** Where along a line its name runs: beside it, above or below, or over it. */
export type LineSide = 'above' | 'below' | 'on';

/** How the name of a kind of line is set along it. */
export interface LineLabelStyle {
	/** The style of the world's typeface it is set in. */
	face: FaceStyle;
	/** The size of the face's em, in points on paper. */
	sizePt: number;
	/** How far apart its characters are spaced beyond the face's own spacing, in ems. */
	trackingEm: number;
	/**
	 * Where its line has no room for it, its name closes that spacing up as far as this before
	 * it gives up. Absent, the spacing stays as it is.
	 */
	leastTrackingEm?: number;
	/**
	 * Where its line has no room for it at its size, its name is set smaller a step at a time,
	 * down to this size in points. Absent, it keeps its size.
	 */
	smallestPt?: number;
	/** A name may run on, straight, past either end of its line by this much on paper; none without. */
	runOnMm?: number;
	color: ColorRole;
	/** The color of the halo round its letters: see `LabelStyle.halo`. */
	halo: ColorRole;
	/** How much room it keeps round its letters, on paper. */
	clearMm: number;
	/** The sides of its line a name may run on, the most wanted first. */
	sides: readonly LineSide[];
	/** A name beside its line runs this far from the line's edge. */
	gapMm: number;
	/** A long line has its name once more for every so much of its length. */
	repeatMm: number;
	/** A name never runs steeper than this, as how far it climbs on the page for each step across. */
	steepest: number;
	/** Names are set by rank, the lowest first, after every name beside a mark. */
	rank: number;
}

/** How the name of a kind of area is set across it. */
export interface AreaLabelStyle {
	/** The style of the world's typeface it is set in. */
	face: FaceStyle;
	/** The size of the face's em in points on paper: the least, for a small area, and the most. */
	sizePt: { least: number; most: number };
	/**
	 * How large an area is where its name takes the least size and where the most, as the side
	 * of a square as large as the area, on paper: between them the size grows with the area's.
	 */
	extentMm: { least: number; most: number };
	/** Set in capitals, whatever case it was given in. */
	capitals: boolean;
	/** How far apart its characters are spaced beyond the face's own spacing, in ems: the least and the most. */
	trackingEm: { least: number; most: number };
	/** The share of its area's length a name is spaced out to span, as far as its spacing allows. */
	spread: number;
	/** How far its arc's middle may stand off the line between its ends, as a share of its length. */
	bend: number;
	/** A name never runs steeper than this, as how far it climbs on the page for each step across. */
	steepest: number;
	/** How far inside its area's edge a name keeps, on paper. */
	insetMm: number;
	/**
	 * Where its area is too short for it, how far past the area's ends a name may run, as a share
	 * of the area's length; none without. A name that shrinks (`smallest`) runs on only at its
	 * smallest.
	 */
	overflow?: number;
	/**
	 * Where its area has no room for it at its size, a name is set smaller a step at a time, down
	 * to this size in points, its spacing closing up as far as `trackingEm`; where it `runsOn`, it
	 * then runs on past its area's ends, straight, as far as it needs. Absent, it keeps its size.
	 */
	smallest?: { sizePt: number; trackingEm: number; runsOn: boolean };
	color: ColorRole;
	/** The color of the halo round its letters: see `LabelStyle.halo`. */
	halo: ColorRole;
	/** How much room it keeps round its letters, on paper. */
	clearMm: number;
	/**
	 * Set before every name beside a mark and along a line, which keep clear of it: so large a
	 * name is what a map shows from afar, and takes the middle of its area while the smaller
	 * names round it find their room. Otherwise it is set after them.
	 */
	leads?: boolean;
	/** Names are set by rank, the lowest first: those that lead, then the rest. */
	rank: number;
}

/** How the name of a class of point feature is set. */
export interface PointLabelStyle {
	/** The style of the world's typeface it is set in. */
	face: FaceStyle;
	/** The size of the face's em, in points on paper. */
	sizePt: number;
	color: ColorRole;
	/** The color of the halo round its letters: see `LabelStyle.halo`. */
	halo: ColorRole;
	/** How much room it keeps round its letters, on paper. */
	clearMm: number;
	/** Names are placed by rank, the lowest first: a capital's name takes its place before a village's. */
	rank: number;
}

/** How a line people put on the map is drawn, sized on paper. */
export interface LineStyle {
	widthMm: number;
	color: ColorRole;
	/**
	 * How strongly it is drawn over what lies under it, from 0 to 1: a line let through by the water
	 * is as quiet over its shallows as over its deep. Solid without.
	 */
	opacity?: number;
	/** A rim of this color, this wide on either side, under the line: it reads on any ground. None without. */
	rim?: { widthMm: number; color: ColorRole };
	/** Dashes: how long each is, and the gap after it. A solid line without. */
	dashMm?: readonly [number, number];
	/** Ties across the line where it runs over land, as a railroad has: each this long and this wide, every so far along it. */
	ties?: { everyMm: number; lengthMm: number; widthMm: number };
	/** Drawn over water alone: a sea lane, whose last stretch to a harbor is not shown. */
	onlyAfloat?: boolean;
	/**
	 * How the stretches that run over a lake or the sea are drawn otherwise: they are told apart
	 * by their dashes.
	 */
	afloat: { dashMm: readonly [number, number] } & Partial<
		Pick<LineStyle, 'widthMm' | 'color' | 'rim'>
	>;
}

/**
 * How pieces look (PLAN D161): the material they are made of, by the id it is registered under
 * (`@map/pieces`), so that a piece belongs on the map it stands on.
 */
export interface PieceStyle {
	material: string;
	/** How wide a piece's picture is; a figure in it stands about three fifths of that tall. */
	sizeMm: number;
	/** The ink of its lines, where its material has any. */
	ink: ColorRole;
	/** The sun and the sky it is lit by, and what its color is let toward, as `#rrggbb`. */
	lit: Record<ColorScheme, { sun: string; sky: string; stain: { color: string; share: number } }>;
	/**
	 * Its name, under its foot. `lettersMm` is how tall its small letters are, so that it reads as well
	 * in every typeface: at one size in points the hand-lettered one is the smallest. `gap` is from the foot's middle to the tops of the capitals, as a share of `sizeMm`.
	 */
	label: {
		face: FaceStyle;
		lettersMm: number;
		/** A name wider than this is set in two lines, this many ems from one to the next. */
		wrapMm: number;
		leading: number;
		color: ColorRole;
		halo: ColorRole;
		gap: { carved: number; token: number };
	};
}

/**
 * A bridge: a parapet along either edge of the road, over the water and a little past it, with
 * a post at each end. The road between them is drawn as it is anywhere.
 */
export interface BridgeStyle {
	/** How far a parapet stands out from the road's edge, and how long and deep each post is. */
	parapetMm: number;
	postMm: number;
	/** A parapet runs this far past the water on either bank, and is at least this long in all. */
	pastMm: number;
	leastMm: number;
	/** No bridge stands nearer an end of its road than this: a town's mark there would cover it. */
	clearMm: number;
	color: ColorRole;
}

/**
 * One shape of a point feature's mark, about the point it stands on, sized on paper: x to the
 * east, y down the page.
 */
export type SymbolShape =
	| { kind: 'disc'; radiusMm: number; color: ColorRole }
	| { kind: 'ring'; radiusMm: number; widthMm: number; color: ColorRole }
	| { kind: 'polygon'; pointsMm: readonly (readonly [number, number])[]; color: ColorRole };

/** How the surface is shown: tilted toward the viewer, washed with light and shadow, edged. */
export interface TerrainStyle {
	/** The tilt: how far each kilometer of height lifts the ground up the page. */
	liftMmPerKm: number;
	/**
	 * The one light that shades everything drawn: the compass bearing it comes from, in
	 * degrees, and how high it stands, as its height over its distance along the ground. The
	 * terrain is seen tilted from the south, so light from the west and a little toward the
	 * viewer lights west faces, leaves east faces in shadow, and catches the faces seen most.
	 */
	light: { fromDeg: number; rise: number };
	/** How strongly slopes catch the light, relative to how steep the tilt draws them. */
	shading: number;
	/**
	 * How hard the shading is: 0 shades a slope in proportion to how far it turns from the
	 * light, 1 deepens the half-shades so faces read as planes. Soft shading reads as molded.
	 */
	hardness: number;
	/** The wash on slopes turned from the light. */
	shadow: Tone;
	/** The wash on slopes turned to the light. */
	highlight: Tone;
	/**
	 * Biome tone: a wash on land where rain falls, deepening with how wet the ground is and
	 * thinning as the ground climbs. A monochrome style keeps it faint; a color style makes it
	 * the difference between green country and dry.
	 */
	wet: Tone;
	/**
	 * The ground by how warm it is (PLAN D66). `paper` and the wet tone's color are the ground
	 * in a mild climate, dry and wet; these are the same in a cold one (tundra, moor) and a hot
	 * one (desert, jungle). Warmth runs from 0 at a pole to 1 at the equator: the ground is all
	 * cold at `coldAt` or less, mild from `coolAt` to `warmAt`, all hot from `hotAt` up.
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
	 * Snow: lies in full where warmth is `band` or more below `below`, thinning out up to it.
	 * High ground is colder, so snow caps peaks first and reaches the sea only in the cold.
	 * Steep ground sheds it: by `shed` of it where the tilt draws the slope as steep as
	 * `steepest`, and by less from half that, so rock shows on the steepest faces. Trees hold
	 * `onTrees` of the snow that lies under them, so a forest under snow reads as dusted.
	 */
	snow: Tone & { below: number; band: number; steepest: number; shed: number; onTrees: number };
	/**
	 * Ice on water, the sea's, a lake's and a river's alike: wherever warmth by the water is
	 * below `below`, with a crisp edge.
	 */
	ice: Tone & { below: number };
	/**
	 * Bare rock, its color the climate's: a wash that deepens with height, full at `fullM`, so high
	 * ground reads as one mass. It lies on steep ground however low, by `onSteep` where the tilt
	 * draws the slope as steep as `steepest` and by less from half that: a small mountain is told
	 * from the ground it stands on. An inked style draws its faces in ink and bares none this way.
	 */
	tint: Tone & ByClimate & { fullM: number; steepest: number; onSteep: number };
	/**
	 * Tree cover in the surface: mounds `grainMm` apart, toned and lit (`relief` is how strongly
	 * a mound catches the light). Its color follows the climate: from `dry` on parched land to
	 * `color` on soaked in a mild one, to `hot` on soaked land in a hot one, and `cold` in a
	 * cold one, wet or dry. `foliage` gives the mounds leaves.
	 */
	canopy: Tone & {
		dry: ColorRole;
		cold: ColorRole;
		hot: ColorRole;
		grainMm: number;
		relief: number;
		foliage?: Foliage;
	};
	/**
	 * Gullies on steep ground and bumps on slopes, in the light alone. An inked style has its brush
	 * strokes and hatching instead.
	 */
	weathering?: Pick<Weathering, 'gullies' | 'bumps'> & { gullyMm: number; bumpMm: number };
	/**
	 * Low ground (lowland) in the surface: a tone that runs from `dry` on parched land to
	 * `color` on soaked, so a fen and a dry basin are told apart; to `hot` on soaked land in a
	 * hot climate, and `cold` in a cold one, wet or dry.
	 */
	flat: Tone & { dry: ColorRole; cold: ColorRole; hot: ColorRole };
	/**
	 * Farmland: fields `longMm` by `shortMm`, laid out one way over a district `districtMm` across,
	 * each in leaf, in grain or plowed, with hedges between them. The mix of crops follows the
	 * climate. The fields also take on the color of the ground: by `coldCast` in a cold climate
	 * and by `hotCast` in a hot one, from 0 (not at all) to 1 (entirely).
	 */
	fields: {
		leaf: ColorRole;
		grain: ColorRole;
		plowed: ColorRole;
		hedge: ColorRole;
		opacity: number;
		coldCast: number;
		hotCast: number;
		districtMm: number;
		longMm: number;
		shortMm: number;
		hedgeMm: number;
	};
	/**
	 * Sand in dunes, `lengthMm` from crest to crest, toned and lit like the ground they stand on:
	 * `relief` is how strongly a dune catches the light. They climb toward `towardDeg`, the
	 * compass bearing the wind blows to, and fall away beyond their crests. The sand fades in over
	 * `edgeMm` from the edge of what was painted, wider than other cover, so a dune field has no
	 * hard outline.
	 */
	dunes: Tone & ByClimate & { lengthMm: number; relief: number; towardDeg: number; edgeMm: number };
	/** Cover fades in over this distance from the edge of what was painted. */
	coverEdgeMm: number;
	/**
	 * Cover thins out on steep ground and stops where the tilt lifts the ground this much per
	 * distance across it: slopes that steep are drawn stretched, and bare.
	 */
	coverSteepest: number;
	/**
	 * The dark edge under a silhouette, where ground stands against what lies behind it: it
	 * makes peaks read as sharp. It runs this far down the page from the silhouette.
	 */
	edge: Tone & { widthMm: number };
	/**
	 * Water: `shallow` where it has no depth, deepening to `deep` at this depth and below, in
	 * `bands` even steps with crisp edges (0 deepens it evenly). The bands' edges wander by up
	 * to `wander` of a band, in swings `wanderMm` long, so they follow no ruled line.
	 */
	water: ByClimate & {
		shallow: ColorRole;
		deep: ColorRole;
		deepAtM: number;
		bands: number;
		wander: number;
		wanderMm: number;
	};
	/**
	 * The dark line on the water along a bank, where land meets it: what draws the coast. Full
	 * where the bank faces away from the light, reaching this far out; where the bank faces the
	 * light it keeps `litShare` of that, in strength and in reach. Both banks of a watercourse
	 * lay theirs, so a stream narrower than the line is drawn as a line. On the water a marsh
	 * holds, its ponds and channels, the line reaches `marshShare` as far, and on a river's
	 * `riverShare`, so a heavy line leaves them their water; as far as anywhere without.
	 */
	coast: Tone & { widthMm: number; litShare: number; marshShare?: number; riverShare?: number };
	/**
	 * The print's grain, on land and water alike: every tone is up to `strength` lighter or
	 * darker from speck to speck, the coarsest specks `sizeMm` across with finer ones inside
	 * them. It is what keeps a smooth surface from reading as plastic.
	 */
	grain: { strength: number; sizeMm: number };
	/**
	 * Realms: the land polities hold (PLAN D74). Each lays a band of its color inside its own
	 * edge, along shores and borders alike: `band` strong at the edge and gone `bandMm` in, with
	 * a level strip of `strip` more over the first `stripMm`. A border that runs overland is
	 * drawn as a `line` this wide; along a watercourse or a shore the water is the line.
	 * `colors` are what a realm may take: each takes one of them, by its place in the list.
	 */
	realm: {
		band: number;
		bandMm: number;
		strip: number;
		stripMm: number;
		line: Tone & { widthMm: number };
		colors: readonly ColorRole[];
	};
	/** The surface drawn as an inked and painted illustration (PLAN D129); a print's smooth shading without. */
	inked?: InkedStyle;
}

/** Brush strokes as a texture: `lengthMm` long and `widthMm` wide, laid toward a compass bearing, swaying across their way by `wobble` of their width. */
export interface StrokeStyle {
	lengthMm: number;
	widthMm: number;
	bearingDeg: number;
	wobble: number;
}

/**
 * The surface as an illustration in ink and paint (PLAN D129): light in flat steps, shadow
 * outlined and hatched in ink, forests and crowns edged in ink, and ground and water laid in
 * brush strokes of mixed color. Coasts, the edge under a silhouette and a realm's band are drawn
 * crisp, and every line is in the edge's color. The look's `InkedLook` says what each value does.
 */
export interface InkedStyle {
	lineOpacity: number;
	slopeCells: number;
	light: {
		steps: readonly [number, number];
		tones: readonly [number, number, number];
		litFrom: number;
		lit: number;
		softness: number;
		litSoftness: number;
	};
	edge: { least: number; fadeShare: number };
	outline: { widthMm: number; window: number; fadeMm: number; fadeFrom: number };
	forestLine: { at: number; widthMm: number };
	crown: { widthMm: number; litShare: number };
	realmBand: { strength: number; widthMm: number };
	/** Hatching: its lines run toward `bearingDeg` and the second set's toward `crossBearingDeg`, compass bearings on the page. */
	hatch: {
		from: number;
		opacity: number;
		softness: number;
		spacingMm: number;
		bearingDeg: number;
		crossBearingDeg: number;
		crossFrom: number;
		least: number;
		most: number;
		wobble: number;
		wobbleSpacings: number;
	};
	/** Paint: the land's strokes, and the way the turned ones lie from them, in degrees clockwise. */
	paint: {
		stroke: StrokeStyle;
		turnDeg: number;
		turnPatchMm: number;
		turnSharpness: number;
		strength: number;
		ragged: number;
		patchMm: number;
		warm: number;
		cool: number;
		water: StrokeStyle;
		waterRagged: number;
		waterStrength: number;
	};
}
