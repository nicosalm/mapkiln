import {
	type CustomField,
	type DescriptionPart,
	defineField,
	describeEntity,
	describeWorld,
	drawRoute,
	type FieldValue,
	type Flag,
	InvalidCommandError,
	MAX_CUSTOM_FIELDS,
	MAX_PATH_POINTS,
	movePoint,
	moveSeed,
	type NamedEntity,
	nameRoute,
	nameThing,
	type PaintTarget,
	type PieceRead,
	paintPolity,
	paintStroke,
	paintStrokes,
	paintTerritory,
	paintZone,
	placePoint,
	readMeta,
	readWorld,
	removeEntity,
	removeField,
	removeRoute as removeRouteFeature,
	renameEntity,
	reshapeZone,
	type StepAuthor,
	setLabelHidden,
	setLabelPlacement,
	setLabelSize,
	setNameBeside,
	setNameReach,
	setPieceLook,
	setRouteClass,
	setSheetParts,
	setWorldSetting,
	setWorldStyle,
	setWorldSubtitle,
	setWorldTypeface,
	setWorldUnits,
	type UndoStep,
	UndoTree,
	writeDetails,
	type ZoneStroke,
} from '@map/doc';
import {
	type AreaLayerId,
	type AreaOp,
	DEFAULT_PIECE_LOOK,
	type Derived,
	type DeriveInput,
	type Found,
	heldSeaReachM,
	inputDigest,
	type LabelOverride,
	type LabelOverrides,
	latitudeAt,
	leastCorridorM,
	markShapes,
	type NamedType,
	type NameHold,
	nameLabelId,
	type PaintedType,
	type PeakPatches,
	PIECE,
	type PieceLook,
	type PieceTone,
	type Placement,
	type PointAnchor,
	type PointFeature,
	type Pointing,
	type PointKind,
	type Polity,
	type RouteEnd,
	type RouteFeature,
	type SheetPart,
	STANDING,
	type Standing,
	type StrokeSample,
	type Summit,
	strokeBand,
	thinnedStroke,
	type Unnamed,
	type WorldLayers,
	type Zone,
	zoneStanding,
} from '@map/engine';
import {
	type ContentPack,
	DEFAULT_STYLE,
	type PointClass,
	type RouteClass,
	resolveContentPack,
	resolveStyle,
	type SettingValues,
	type StylePack,
	WORLD_SETTINGS,
	type WorldSetting,
	worldConfig,
} from '@map/packs';
import {
	type HeldLabel,
	LABEL_LEGIBILITY,
	labelCapM,
	labelCovers,
	labelShown,
} from '@map/render-pixi';
import {
	type Bounds,
	FLAG,
	groundSource,
	type HeightSource,
	type LabelItem,
	type MarkItem,
	type MarkShape,
	markReachM,
	PIECE_BODY,
	pieceFoot,
	type Ring,
	type Scene,
	seenGroundY,
} from '@map/scene';
import { RemoteChange } from '@map/sync';
import { DEFAULT_TYPEFACE, type FaceId, type FaceSet, type Typeface } from '@map/text';
import type { Attachment } from 'svelte/attachments';
import { sineInOut } from 'svelte/easing';
import { Tween } from 'svelte/motion';
import { devicePixelRatio } from 'svelte/reactivity/window';
import { tellFailure } from '../errors/failures-told';
import { notify } from '../notify';
import { shownScheme } from '../theme/scheme';
import { landInView } from '../worlds/preview';
import { starterStrokes } from '../worlds/starter';
import type { OpenWorld } from '../worlds/worlds';
import { BendEditing } from './bends.svelte';
import { type BrushSizing, brushSizing } from './brush';
import {
	BRUSH_DEFAULT_PX,
	BRUSH_MAX_PX,
	BRUSH_MIN_PX,
	BRUSH_STEP,
	CLICK_SLOP_PX,
	DEFAULT_ROUGHNESS,
	DOUBLE_CLICK_MS,
	FINGER_REACH_PX,
	GRID_FADE_START_PX,
	GRID_FULL_PX,
	HOME_MAGNIFICATION,
	METERS_PER_MM,
	MOUSE_PRESSURE,
	NAME_BAR_CLEARS_PX,
	OUTLINE_STEP_PX,
	OVERVIEW_BELOW_MAGNIFICATION,
	POINT_HIT_MIN_PX,
	POINT_OUTLINE_GAP_PX,
	POINT_OUTLINE_SIDES,
	POINT_REACH_PX,
	POINT_SNAP_REACH_PX,
	REVEAL_MARGIN_PX,
	ROUTE_BRUSH_DEFAULT_PX,
	ROUTE_JOIN_RING_PX,
	ROUTE_MIN_PX,
	ROUTE_STROKE_WITHIN_PX,
	SNAP_RING_GAP_PX,
	ZOOM_STEP,
} from './config';
import { deriveInput, pieceAllegiance, worldBounds, worldFrame } from './derive-input';
import { type Kind, kindAs } from './details';
import { EdgeEditing } from './edge-editing.svelte';
import type { Engine } from './engine-client';
import { type FlagLook, sameLook } from './flags';
import { flightBetween, shareOfLongest } from './flight';
import { type Subject, viewOfSubject } from './framing';
import { readGridShown, saveGridShown } from './grid';
import { type InputDevice, readInputDevice, saveInputDevice } from './input-device';
import { constrainToAngles, type Measurement, measuredMeters } from './measure';
import {
	isArea,
	isLine,
	isPainted,
	isPiece,
	isPoint,
	isSeeded,
	type MapThing,
	NAME_GROUPS,
	nounOf,
} from './names';
import { type FlaggedName, type PlacedFlag, placedFlags } from './overview-flags';
import { PeakEditing } from './peak-editing.svelte';
import { PieceEditing, type WaitingPiece } from './piece-editing.svelte';
import { asSet, nameStep, readable, readableNames } from './readable-names';
import { strokeCrossesWater } from './route-ground';
import {
	drawnRoutes,
	middleOf,
	middleOn,
	nearestOnRoutes,
	type OnRoute,
	showsWithin,
} from './route-lines';
import { routeTitles } from './route-titles';
import { type DistanceUnits, type GridLevel, gridLevels, type ScaleBar, scaleBar } from './scale';
import { clean, sliderEnds } from './setting-readout';
import { nextScale } from './sizes';
import { STAGES, type StageId, stageById } from './stages';
import {
	POLITY_MODES,
	type PolityMode,
	stagePoints,
	type ToolDef,
	type ToolId,
	toolById,
	toolNoun,
	toolPainting,
	withNoun,
	ZONE_MODES,
	type ZoneMode,
} from './tools';
import { StrokeTrail } from './trail.svelte';
import {
	boundsAt,
	boundsRound,
	centeredView,
	clampMagnification,
	clampToBounds,
	clearMiddle,
	clearOf,
	contains,
	fitPixelsPerMeter,
	fittedView,
	homeMagnification,
	isFitted,
	leastMagnification,
	openingView,
	type Point,
	pixelsPerMeter,
	screenToWorld,
	type View,
	type Viewport,
	viewAbout,
	viewAcross,
	withinBounds,
	worldToScreen,
	zoomAt,
} from './view';
import type { KeptView } from './view-memory';

/** One choice in a painting tool's options: a class, or null to clear the layer. */
export interface AreaOption {
	value: string | null;
	label: string;
	/** A one-line description for the tooltip, when the label needs one. */
	hint?: string;
}

/** One choice in a painting tool's options bar, as the bar shows it. */
export interface ToolOption {
	label: string;
	chosen: boolean;
	/** What choosing it does, where its label alone does not say. */
	hint?: string;
	/** Why it cannot be chosen now, and what would let it be. */
	disabledReason?: string;
}

/** One of the world's settings as the settings panel shows it. */
export interface SettingState {
	setting: WorldSetting;
	value: number;
	/** What the packs give it. */
	packs: number;
	/** Whether the world has set it for itself; otherwise the value is the packs'. */
	own: boolean;
}

/**
 * Something at a point of the map: what the engine finds there, the mark of a settlement or a
 * site, or a route, which has no name and is told by its feature.
 */
export interface FoundHere extends Omit<Found, 'thing'> {
	thing: MapThing;
	/** The route's feature, for a route. */
	routeId?: string;
}

/** What stands between ids listed in one text: no id holds it. */
const ID_BREAK = '\n';

/**
 * Things found at a point, each once, in the order given: what a name set on the map stands
 * for often lies under its own name, and is then found there too.
 */
function eachOnce(found: readonly FoundHere[]): FoundHere[] {
	const seen = new Set<string>();
	return found.filter(({ routeId, entityId }) => {
		const key = routeId === undefined ? entityId : `route${ID_BREAK}${routeId}`;
		if (key === undefined) return true;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

/** What a pointer is over: everything there, uppermost first, and the point of the page asked. */
export interface Pointed {
	page: Point;
	found: FoundHere[];
}

/** An outline where it is drawn on the page, in world meters. */
export interface ShownOutline {
	rings: Ring[];
	lines: Ring[];
	/** How wide the lines themselves are drawn, rim and all, where that is known: a road's. */
	lineWidthM?: number;
	/** Whether it is what is selected or being named; otherwise it is only pointed at. */
	chosen: boolean;
	/** Set where it is neither, and shows only while the tool that paints its kind is in hand. */
	resting?: true;
}

/** A zone's outline, with the entity it is named by. */
type ZoneOutline = ShownOutline & { entityId: string };

/**
 * Ground painted for a name it does not have yet: a zone's (PLAN D73), or the first land of
 * a polity (PLAN D74). Either is nothing but its name and its ground, so nothing of it is in
 * the world until the name is given.
 */
export interface WaitingGround {
	/** What the ground is painted for. */
	kind: PaintedType;
	/** The entity it will be named by, once it has its name. */
	entityId: string;
	strokes: ZoneStroke[];
	/** The strokes as they were drawn on the page: shown until the map itself shows them. */
	trail: Ring[];
	/** Where the name will stand, on the ground. */
	at: Point;
}

/**
 * A settlement or a site where it would be put (PLAN D75): the point it would be kept at,
 * and where it would stand, on the river or the shore near that point or at the point itself.
 */
export interface PointGhost {
	classId: string;
	/** The point it would be kept at, in whole coordinate units. */
	at: Point;
	/** Where it would stand, on the ground. */
	stand: Point;
	/** What it would stand on, where it would hold on to anything. */
	on?: PointAnchor;
	/** The entity of the one being moved; none for one about to be put. */
	moving?: string;
}

/**
 * A settlement or a site that waits for its name where it was clicked: it is nothing but its
 * name and its place, so nothing of it is in the world until the name is given.
 */
export interface WaitingPoint extends PointGhost {
	/** The entity it will be named by, once it has its name. */
	entityId: string;
	kind: PointKind;
}

/** A mark drawn over the map that is not on it, or not yet: where it is drawn on the page. */
export interface GhostMark {
	x: number;
	y: number;
	shapes: readonly MarkShape[];
	/** Whether it stands on a river or a shore it was put near. */
	snapped: boolean;
}

/**
 * What an end of a route would hold on to where the brush is (PLAN D76): a settlement or a
 * site whose mark the brush touches, or another route whose line it touches.
 */
export interface RouteHold {
	end: RouteEnd;
	/** Where the end would lie, on the ground. */
	at: Point;
	/** Where that is drawn on the page. */
	page: Point;
	/** How far what is held on to reaches from there: a mark does, a route's line does not. */
	reachM: number;
}

/** A ring drawn over the map round what a route's end holds on to: on the page, in world meters. */
export interface SnapRing {
	x: number;
	y: number;
	radiusM: number;
}

/** A route as it is listed and pointed at: it has no name, so it is told by what it runs between. */
export interface RouteListing {
	id: string;
	/** Its own name, where it has one; else where its ends lead, where they lead anywhere named. */
	title?: string;
	/** Whether the title is a name of its own. */
	named: boolean;
	/** The entity whose name it has, where it has one. */
	entityId?: string;
	/** What its class is called where it is chosen, and in a sentence. */
	label: string;
	noun: string;
	/** How long its way is, once a scene has found it. */
	lengthM?: number;
}

/** A stroke of the route tool as it is drawn. */
interface RouteStroke {
	classId: string;
	/** Where the brush went on the ground: x, y pairs in world meters. */
	ground: number[];
	/** Where it went on the page: what its band is drawn from. */
	page: StrokeSample[];
	/** What it began on, if on anything. */
	from?: RouteHold;
}

/**
 * A name being typed: another for an entity that has one, the first for one of the unnamed
 * things found at a point, the name of a zone or a polity whose ground was just painted, or
 * the name of a settlement or a site just put on the map.
 */
export type Naming =
	| { entityId: string }
	| { candidates: Found[]; chosen: number }
	| { ground: WaitingGround }
	| { point: WaitingPoint }
	/** A piece just put down. */
	| { piece: WaitingPiece }
	/** A road with no name yet, by its feature's id. */
	| { route: string };

/** What `detailsId` holds while the world's own Details are open. No named thing has this id. */
export const WORLD_DETAILS = 'world';
/** What is written in the world's Details. */
export type WorldField = 'name' | 'subtitle' | 'description';

/** The world's Details as they may be edited where the world is: what the document holds of them. */
export interface WorldChange {
	subtitle?: string;
	description?: readonly DescriptionPart[];
}

const ERASE_LABEL = 'Erase';
const ERASE_HINTS: Record<AreaLayerId, string> = {
	relief: 'Erase mountains, hills and other relief. The land stays.',
	cover: 'Erase forests and other cover.',
};
const NO_ZONE_OUTLINES: readonly ZoneOutline[] = [];
const NO_LAYERS: WorldLayers = { surface: [], relief: [], cover: [], political: [] };
const NO_SETTINGS: SettingValues = {};
const NEEDS_A_ZONE = 'Select an area first, with the Select tool or in the Outline.';
const NEEDS_A_POLITY = 'Select a {noun} first, with the Select tool or in the Outline.';
const NO_LAND_FOR_A_POLITY = 'A {noun} must be on land. Paint over land to create one.';
const NO_WATER_FOR_A_ROUTE = 'A {noun} must cross water. Draw it across a sea or a lake.';
const NOT_KEPT_HERE = {
	title: 'Could not save changes in this browser',
	online: 'They are still saved online while you are connected.',
	only: 'Export a backup to keep them.',
};
const MAP_NOT_DRAWN = {
	title: 'Could not update the map',
	description: 'Your changes are kept. Reload the page to draw the map again.',
};
/** Realm colors are numbered from one: the first is what a polity has where no other can be told. */
const FIRST_REALM_COLOR = 1;
const HALF = 0.5;
const FULL_TURN = Math.PI * 2;
/** Round a finger's tap, things are looked for on this many rings, at this many points of each. */
const FINGER_RINGS = 4;
const FINGER_SIDES = 12;
/** The canvas's size until it is measured. */
const UNMEASURED: Viewport = { widthPx: 1, heightPx: 1 };
/** The round a sea's reach is drawn as, while its handle is dragged, has this many sides. */
const REACH_DRAFT_SIDES = 96;

/** A stroke as the political layer would hold it, for asking the engine what it would come to. */
function territoryOp({ id, shape }: ZoneStroke, entityId: string): AreaOp {
	return { id, value: entityId, shape: [...shape], corridorM: 0, roughness: 0 };
}

/** Whether something found may be named by pointing at it: it has no name, and is no route. */
function isNameable(found: FoundHere): found is Found {
	return found.entityId === undefined && found.thing.type !== 'route';
}

/** Whether a tool's layer is ground painted for a name, and not a class painted on a paint layer. */
function isPaintedLayer(layer: NonNullable<ToolDef['paints']>['layer']): layer is PaintedType {
	return layer === 'zone' || layer === 'polity';
}

const classOf = ({ thing }: FoundHere) => ('classId' in thing ? thing.classId : undefined);

/** Whether two things found would be outlined alike: the same thing, along the same lines. */
function sameOutline(a: FoundHere, b: FoundHere): boolean {
	return (
		a.entityId === b.entityId &&
		a.routeId === b.routeId &&
		a.thing.type === b.thing.type &&
		classOf(a) === classOf(b) &&
		// A settlement or a site is ringed where it stands. For anything else this is where the pointer is.
		(!isPoint(a.thing.type) || (a.x === b.x && a.y === b.y)) &&
		sameLines(a.rings, b.rings) &&
		sameLines(a.lines, b.lines)
	);
}

function sameLines(a: readonly Ring[], b: readonly Ring[]): boolean {
	return (
		a.length === b.length &&
		a.every((line, k) => {
			const other = b[k];
			return line.length === other?.length && line.every((value, i) => value === other[i]);
		})
	);
}

/** Whether two maps hold the same values under the same keys. */
function sameEntries<K, V>(a: ReadonlyMap<K, V>, b: ReadonlyMap<K, V>): boolean {
	return a.size === b.size && [...b].every(([key, value]) => a.get(key) === value);
}

/** A slider's value as its setting counts it: a whole number of steps, free of rounding noise. */
function toStep(setting: WorldSetting, value: number): number {
	const { min, max } = sliderEnds(setting);
	return clean(Math.min(max, Math.max(min, Math.round(value / setting.step) * setting.step)));
}

/**
 * A world's map as derived ahead of the editor (by the worlds page, for a world about to be
 * opened), with what it was derived from.
 */
export interface PreparedMap {
	input: DeriveInput;
	derived: Derived;
}

/** Where a world opens (see the editor's constructor). */
export interface Opening {
	/** Where it was last looked at, and within which edges. */
	lookedAt?: KeptView;
	/** Whether a world with nowhere it was last looked at opens on its land. */
	onLand?: boolean;
}

export class Editor {
	/** The world open here. A guest's goes on as a cloud world once signing in has claimed it (`join`). */
	world = $state.raw<OpenWorld>() as OpenWorld;
	/** The world's edges as its document holds them; resizing the world moves them (PLAN D133). */
	bounds = $state.raw<Bounds>() as Bounds;
	/** What the world's distances are written in, everywhere the editor writes one (PLAN D134). */
	units = $state<DistanceUnits>('km');
	/** What the weather is worked out within, once the world has been resized (PLAN D133). */
	weather = $state.raw<Bounds>();
	/** The line under the world's name on its sheet, as the world says it: empty for none. */
	subtitle = $state('');
	/** What the world says of itself, which may mention named things (PLAN D164): nothing where it says nothing. */
	description = $state.raw<DescriptionPart[]>();
	/** How much of the world is land, in square meters, as the latest scene has it. */
	landM2 = $state(0);
	readonly edges: EdgeEditing;
	readonly frame: { quantumM: number; seed: number };
	readonly content: ContentPack;

	/** What the world is called: its bar says it, and its sheet's title prints it. */
	name = $state('');
	/** The style the world asks to be drawn in. */
	style = $state.raw<StylePack>(DEFAULT_STYLE);
	/** The typeface the world's names are set in. */
	typeface = $state<Typeface>(DEFAULT_TYPEFACE);
	/** What is shown on the sheet a print is laid on (PLAN M6): nothing until the world says. */
	sheet = $state.raw<SheetPart[]>([]);

	/** Every stroke in the world, per paint layer. */
	layers = $state.raw<WorldLayers>(NO_LAYERS);
	/** Whether nothing is painted in the world: no land, water, relief or cover. */
	readonly unpainted: boolean = $derived.by(() => {
		const { surface, relief, cover } = this.layers;
		return surface.length + relief.length + cover.length === 0;
	});
	/** The zones painted over the world, as the document has them. */
	zones = $state.raw<Zone[]>([]);
	/** The polities there are, as the document has them. */
	polities = $state.raw<Polity[]>([]);
	/** The settlements and sites put on the world, as the document has them. */
	points = $state.raw<PointFeature[]>([]);
	/**
	 * Each of them by the id of the entity it is named by. A name's tag asks for its mark on
	 * every change of the view: looked up one by one in the list, fifteen hundred of them cost
	 * a frame three milliseconds.
	 */
	#pointById = $derived(new Map(this.points.map((point) => [point.id, point])));
	/** The class the point tool puts on the map: the pack's first until another is chosen. */
	#pointClass = $state<string>();
	/** What a click of the point tool would put where the pointer is, or where a mark being moved would go. */
	pointGhost = $state.raw<PointGhost>();
	#faces = $state.raw<FaceSet>();
	/** The settlement or site being dragged to another place, by its entity's id. */
	movingId = $state<string>();
	/** The point of the page a ghost was last asked for; the newest asked wins. */
	#ghostWanted: { page: Point; free: boolean } | undefined;
	#ghosting = false;
	/** Marks put or moved that the map does not show yet, each until the scene of its revision. */
	#settling = $state.raw<{ ghost: PointGhost; revision: number }[]>([]);
	/**
	 * Where names just given stand, said ahead of the map: each until the scene of its revision
	 * says so itself. A scene of the world as it was before knows nothing of them.
	 */
	#placedAhead: { placed: Placement; revision: number }[] = [];
	/** The routes drawn on the world, as the document has them. */
	routes = $state.raw<RouteFeature[]>([]);
	/** Each of them by its feature's id. */
	#routeById = $derived(new Map(this.routes.map((route) => [route.id, route])));
	/**
	 * What each route is told by, having no name: where its ends lead. Worked out for every
	 * route at once whenever a route, a name or the content changes, never per pointer move.
	 */
	#routeTitles = $derived(
		routeTitles(this.routes, {
			nameOf: (id) => this.entity(id)?.name,
			nounOf: (classId) => this.routeClassOf(classId).noun,
		}),
	);
	/** How long each route's way is in the latest scene, by the route's id. */
	#routeLengths = $state.raw<ReadonlyMap<string, number>>(new Map());
	/** The class the route tool draws: the pack's first until another is chosen. */
	#routeClass = $state<string>();
	/** The route that is selected, by its feature's id. */
	selectedRouteId = $state<string>();
	/**
	 * What a stroke of the route tool begun where the pointer is would begin on; while one is
	 * drawn, what it would end on if it were let go there.
	 */
	routeHold = $state.raw<RouteHold>();
	/** The stroke of the route tool being drawn: its samples are added to in place. */
	#routeStroke = $state.raw<RouteStroke>();
	/** What a stroke of the zone tool does, while a zone is selected for it to work on. */
	#zoneMode = $state<ZoneMode>('new');
	/** What a stroke of the polity tool does. */
	#polityMode = $state<PolityMode>('new');
	/**
	 * Ground painted for a new polity while the engine says where its name will stand: it
	 * waits for its name from then on.
	 */
	#founding = $state.raw<Omit<WaitingGround, 'at'>>();
	/**
	 * Every zone's outline where it is drawn on the page, by the id of its entity: zones show
	 * nothing on the map, so they are outlined while the tool that paints them is in hand.
	 */
	zoneOutlines = $state.raw<readonly ZoneOutline[]>(NO_ZONE_OUTLINES);
	/** What strokes paint, shown where the brush went until the map itself shows it (PLAN D52). */
	readonly trail = new StrokeTrail();
	/** Whether the stroke being drawn will join ground that waits for its name. */
	#joining = false;
	/** What the world has tuned for itself: setting id to value. */
	settings = $state.raw<SettingValues>(NO_SETTINGS);
	/** Whether the world settings panel is showing. */
	settingsOpen = $state(false);
	/** The class each area tool paints; null clears. */
	areaClass = $state<Record<AreaLayerId, string | null>>({ relief: null, cover: null });
	/** Records that failed validation; skipped, never allowed to break the editor. */
	quarantined = $state(0);
	#stage = $state<StageId>('terrain');
	#tool = $state<ToolId>('land');
	/** The tool each stage was last used with: what it opens with again. */
	readonly #lastTool = Object.fromEntries(STAGES.map(({ id, tool }) => [id, tool])) as Record<
		StageId,
		ToolId
	>;
	/** Everything named, as the document has it. */
	entities = $state.raw<NamedEntity[]>([]);
	/** The fields the world defines for itself, beside those its pack offers (PLAN D139). */
	customFields = $state.raw<CustomField[]>([]);
	/** The named thing whose Details are open beside the outline, or `WORLD_DETAILS`: none while they are shut. */
	detailsId = $state<string | undefined>();
	/** Whether the open Details are being edited. */
	detailsEdited = $state(false);
	/** The named things the outline lists, by id, in the order it shows them: what Details are paged through in. */
	outlineIds = $state.raw<readonly string[]>([]);
	/** Whether the open Details hold edits not yet saved, which Escape leaves to them. */
	detailsUnsaved = $state(false);
	/** The change that waits while the open Details hold unsaved edits: their discard prompt answers it. */
	detailsAsked = $state.raw<(() => void) | undefined>();
	/** The thing whose Details were opened to be written in: they open in editing, then this clears. */
	detailsEditAsked = $state<string | undefined>();
	/** What the world's Details were opened to have written: the keyboard starts there. */
	worldFieldAsked: WorldField = 'description';
	/** What the world says of each name's label beside its style, by entity id (PLAN D85). */
	labels = $state.raw<LabelOverrides>({});
	/** What the world says of its peaks beside what the terrain makes of them, by peak id. */
	peakPatches = $state.raw<PeakPatches>({});
	/** What the Peak tool points at, selects and drags. */
	readonly peaks: PeakEditing;
	/** The selected road's bends: points its way must pass, dragged into it (PLAN D10). */
	readonly bends: BendEditing;
	/** The pieces that stand on the map, as the document has them (PLAN D161). */
	pieceRecords = $state.raw<PieceRead[]>([]);
	/** How the world has its pieces made. */
	pieceLook = $state<PieceLook>(DEFAULT_PIECE_LOOK);
	/** Which piece the pointer is on, and the ones in a hand. */
	readonly pieces: PieceEditing;
	/** The flag of each polity that has one, by its id (PLAN D160). */
	flags = $state.raw<Readonly<Record<string, Flag>>>({});
	/**
	 * A name taken in hand to be put elsewhere: whose, and where it would stand if let go now,
	 * with its labels there. Once let go it stays shown there until the map shows it so.
	 */
	nameHold = $state.raw<{ id: string; hold?: NameHold; settlesAt?: number }>();
	/**
	 * How many times a name in hand has been let go or put down: an answer asked for before is
	 * not shown, and of two drops the later wins.
	 */
	#holdAsked = 0;
	/** The newest point a name in hand was taken to, and whether off its places. */
	#holdWanted: { page: Point; free: boolean } | undefined;
	/** Whether the engine is being asked where a name in hand would stand. */
	#holdAsking = false;
	/** Where the last click on the map was: another there goes under what it selected. */
	#lastClick: Point | undefined;
	/** How far the selected sea's name is being drawn to reach, while its handle is dragged. */
	reachDraft = $state<number>();
	/**
	 * Where the selected area's name would stand by itself, as the engine last said: the
	 * roomiest point of its ground. A name a seed holds stands where it was named until put so.
	 */
	roomiest = $state.raw<{ id: string; at: Point }>();
	/** Each of them by its id: the outline and the names' tags look them up by the hundred. */
	#entityById = $derived(new Map(this.entities.map((entity) => [entity.id, entity])));
	/** The names in hand: one being typed again, moved with its place, pointed elsewhere or dragged. */
	#inHand = $derived.by((): (string | undefined)[] => {
		const naming = this.naming;
		const renamed = naming && 'entityId' in naming ? naming.entityId : undefined;
		return [renamed, this.pointGhost?.moving, this.placingId, this.nameHold?.id];
	});
	/**
	 * The ids of the names whose labels are not drawn for now, as one text: the same names give
	 * the same text, so what reads the set below is not told of a change while they are.
	 */
	#hiddenIds = $derived.by(() => {
		const ids = [...this.#inHand, this.#enlargedId];
		return ids.filter((id) => id !== undefined).join(ID_BREAK);
	});
	#hiddenLabels = $derived(new Set(this.#hiddenIds === '' ? [] : this.#hiddenIds.split(ID_BREAK)));
	/** Where each name stands in the latest scene, by entity id. */
	places = $state.raw<ReadonlyMap<string, Placement>>(new Map());
	/**
	 * The ids of the names the latest scene has nothing for, as one text. A new scene seldom changes
	 * them, and while the text is the same nothing that reads the set below is worked out again.
	 */
	#unplacedIds = $derived(
		this.entities
			.filter(({ id }) => {
				const place = this.places.get(id);
				return place !== undefined && !place.thing;
			})
			.map(({ id }) => id)
			.join(ID_BREAK),
	);
	#unplacedSet = $derived(
		new Set(this.#unplacedIds === '' ? [] : this.#unplacedIds.split(ID_BREAK)),
	);
	/** The names the latest scene has nothing for. */
	readonly unplaced: readonly NamedEntity[] = $derived(
		this.entities.filter((entity) => this.isUnplaced(entity)),
	);
	/** The names the latest map has no room for, by their entities' ids. */
	crowdedOut = $state.raw<ReadonlySet<string>>(new Set());
	/** The lands whose names give way to the names of the realms on them once the map shows more than its overview. */
	#underRealms = $state.raw<ReadonlySet<string>>(new Set());
	/**
	 * Where the bar's name would stand put by hand, while the map has no room for it, as the
	 * engine last said: drawn faded there, and taken in hand from there.
	 */
	crowded = $state.raw<{ id: string; labels: readonly LabelItem[] }>();
	#crowdedAsked = 0;
	/** The named thing that is selected. */
	selectedId = $state<string>();
	/** What the map was last taken to by its name, a name's id or a route's. Forgotten once the map is pressed. */
	#foundId = $state<string>();
	/**
	 * Whether what is selected is shown: in a stage with a tool that points at things, and in any other
	 * where it was just found.
	 */
	readonly showsSelected: boolean = $derived(
		stagePoints(this.#stage) ||
			(this.#foundId !== undefined &&
				(this.#foundId === this.selectedId || this.#foundId === this.selectedRouteId)),
	);
	/** The outline of what is selected, as the engine last gave it. */
	selectedFound = $state.raw<FoundHere>();
	/** What is under the pointer, while pointing names things. */
	pointed = $state.raw<Pointed>();
	#outlinedLast: FoundHere | undefined;
	/**
	 * The uppermost thing under the pointer, to be outlined. The engine answers each move of the
	 * pointer afresh: while the answer has the same outline this stays the same object, so moving
	 * over one thing does not draw the map again.
	 */
	readonly #pointedThing: FoundHere | undefined = $derived.by(() => {
		const top = this.pointed?.found[0];
		if (!top || !this.#outlinedLast || !sameOutline(top, this.#outlinedLast))
			this.#outlinedLast = top;
		return this.#outlinedLast;
	});
	/** The name being typed. */
	naming = $state.raw<Naming>();
	/** The entity whose name is being pointed at another place. */
	placingId = $state<string>();
	/**
	 * How many clicks, renames and choices have been made: a click is worked out against the map
	 * in the engine, and its answer is taken only while nothing newer has been asked or chosen.
	 * The clicks of a double click are overtaken by the rename it starts, though answered after
	 * it, and a click waiting to go under the selection by another selection, tool or stage.
	 */
	#asked = 0;
	/** The question of the last click that a double click ended with, which does not go under the selection. */
	#doubled = 0;
	/** Whether the outline of what is named is showing, in the stage it belongs to. */
	#outlineOpen = $state(true);
	/** Whether the outline is open. Shutting it, by any of its ways, shuts the Details beside it. */
	get outlineOpen(): boolean {
		return this.#outlineOpen;
	}
	set outlineOpen(open: boolean) {
		const shutsDetails = !open && this.detailsId !== undefined && !this.worldDetailsOpen;
		if (shutsDetails && this.detailsUnsaved) {
			this.detailsAsked = () => {
				this.outlineOpen = false;
			};
			return;
		}
		this.#outlineOpen = open;
		if (shutsDetails) this.#showDetails(undefined);
	}
	/** Whether the Details open are the world's own, which need no outline beside them. */
	get worldDetailsOpen(): boolean {
		return this.detailsId === WORLD_DETAILS;
	}
	/**
	 * Whether the editor's tools fit the screen. A phone's does not, and there the world is only
	 * viewed, by touch (PLAN D94).
	 */
	fitsScreen = $state(true);
	/** Whether the world's room allows this person only to view it, whatever the screen. */
	readonly viewOnlyByRoom: boolean = $derived.by(() => {
		const room = this.world.room?.state;
		return (
			room !== undefined &&
			(room.role === 'viewer' || room.rejection !== undefined || room.connection === 'refused')
		);
	});
	/**
	 * Whether the world may only be viewed here, whatever the stage: the editor does not fit the
	 * screen (PLAN D94), or its room says this person is a viewer (D71), or has stopped keeping
	 * their edits (D100). In a window made too narrow while Details hold unsaved edits, they may
	 * still be saved.
	 */
	readonly readOnly: boolean = $derived(
		this.viewOnlyByRoom || !(this.fitsScreen || this.detailsUnsaved),
	);
	/**
	 * Whether the world may be changed from the stage in use. Where it may not, every change
	 * asked of the editor is passed over, whatever asked for it. The room's state is another object
	 * after each edit it keeps: this is a value of its own, so what reads it runs only when it changes.
	 */
	readonly canEdit: boolean = $derived(!stageById(this.#stage).viewOnly && !this.readOnly);
	/** The point of the page last asked about; the newest asked wins. */
	#pointWanted: Point | undefined;
	#pointing = false;
	/** The last distance measured, kept until the next one or Escape. */
	measurement = $state.raw<Measurement>();
	/** True while the measuring drag is in progress. */
	measuring = $state(false);
	/** Whether the alignment grid is drawn over the map; remembered per browser. */
	gridShown = $state(readGridShown());
	/** What the wheel over the map is taken for; remembered per browser. */
	inputDevice = $state(readInputDevice());
	/**
	 * The brush sizes the user chose: one for the brushes that paint, and one for the tool that
	 * draws routes, whose band is room to find a way in.
	 */
	#brushPx = $state({ paints: BRUSH_DEFAULT_PX, draws: ROUTE_BRUSH_DEFAULT_PX });
	readonly #camera = new Tween<View>({
		centerX: 0,
		centerY: 0,
		magnification: HOME_MAGNIFICATION,
	});
	/** Where the map is looked at. Setting it moves the map at once, and ends a flight under way. */
	get view(): View {
		return this.#camera.current;
	}
	set view(view: View) {
		void this.#camera.set(view, { duration: 0 });
	}
	/** Whether the map is on its way somewhere it was taken (`flyTo`). */
	get flying(): boolean {
		return this.#camera.current !== this.#camera.target;
	}
	/** How long the longest flight takes, in milliseconds. The canvas gives it. Without one the map moves at once. */
	longestFlightMs: () => number = () => 0;
	/** Takes a picture of part of the map, this many pixels wide. The canvas gives it, once it can draw the map. */
	takePicture = $state.raw<(part: Bounds, widthPx: number) => HTMLCanvasElement>();
	viewport = $state.raw<Viewport>(UNMEASURED);
	/** How large the map is shown. A value of its own, so panning changes nothing that reads it. */
	readonly pixelsPerMeter: number = $derived(pixelsPerMeter(this.view, this.bounds, this.viewport));
	/**
	 * How far apart the points of an outline are asked for: about `OUTLINE_STEP_PX` on screen,
	 * in steps that double, so the engine thins an outline once for a range of magnifications.
	 */
	readonly outlineStepM: number = $derived(
		2 ** Math.ceil(Math.log2(OUTLINE_STEP_PX / this.pixelsPerMeter)),
	);
	/** The panel open on the canvas's right, if any. The canvas measures how much of it the panel covers. */
	dock = $state.raw<HTMLElement>();
	/** Attached to each panel that opens there. */
	readonly docks: Attachment<HTMLElement> = (panel) => {
		this.dock = panel;
		return () => {
			// The panel that takes this one's place may have opened already.
			if (this.dock === panel) this.dock = undefined;
		};
	};
	/** The view the world opened with: a view still this one has not been moved. */
	#home: View;
	/** Whether the world's land is still to be brought into view (`frameLand`). */
	#landUnseen = false;
	/** The first revision that has this land. Maps of earlier revisions do not move the view. */
	#landSince = 0;
	/** Whether its names are still to be brought close enough to read (`bringNamesInReach`). */
	#namesUnseen = false;
	/**
	 * This session's own steps as a tree (PLAN D151): steps undone before another change was made
	 * stay as a branch, to go back to.
	 */
	readonly history: UndoTree;
	/** Every step of the history, and the one the world stands at. */
	readonly historySteps: UndoStep[] = $derived.by(() => {
		this.#historyChanges;
		return this.history.steps;
	});
	readonly historyAt: number = $derived.by(() => {
		this.#historyChanges;
		return this.history.current;
	});
	readonly canUndo: boolean = $derived.by(() => {
		this.#historyChanges;
		return this.history.canUndo;
	});
	readonly canRedo: boolean = $derived.by(() => {
		this.#historyChanges;
		return this.history.canRedo;
	});
	/** Counts changes to the history, whose steps are listed only while something shows them. */
	#historyChanges = $state(0);
	/**
	 * Whether every change is committed to this browser's storage; `failed` once a write was lost,
	 * from then on, since what is kept here stays short of the world.
	 */
	saveState = $state<'saved' | 'saving' | 'failed'>('saved');
	#pendingSaves = 0;
	#lostHere = false;

	/**
	 * The latest derived map; none until the engine's first answer. Lags `layers` briefly while
	 * the engine works off the main thread.
	 */
	scene = $state.raw<Scene>();
	/**
	 * The style `scene` was derived in: what its colors are looked up in. It lags `style` as the
	 * scene lags the world, so a scene is never drawn in another style's colors.
	 */
	sceneStyle = $state.raw<StylePack>(DEFAULT_STYLE);
	/** The marks of that style at the map's scale, by class: worked out once for the style. */
	#shapesOf = $derived(markShapes(this.sceneStyle.symbols, METERS_PER_MM));
	/**
	 * The routes of the latest scene where they are drawn: what a pointer meets of a road, and
	 * what another road joins.
	 */
	#drawnRoutes = $derived(drawnRoutes(this.scene?.lines ?? [], this.scene?.terrain.liftPerM ?? 0));
	/**
	 * Those of them that are still in the world: what another road may join. The scene lags the
	 * world, and goes on showing a route for a moment after it is gone.
	 */
	#joinableRoutes = $derived(this.#drawnRoutes.filter(({ id }) => this.#routeById.has(id)));
	/**
	 * The narrowest the route tool's brush goes: the least room a way has, to both sides of its
	 * stroke. A narrower band would show less room than the route is given.
	 */
	#routeBrushFloorM = $derived(
		2 * leastCorridorM(worldConfig(this.style, this.settings).routes, METERS_PER_MM),
	);
	/** The ground of the latest scene: where a pointer on the page really is. */
	#ground: HeightSource | undefined;
	#deriving = false;
	#deriveWanted = false;
	/** Whether the last derive failed, so a run of failures is told once. */
	#deriveFailed = false;
	#destroyed = false;
	/**
	 * When the map fell behind the world, by the page's clock; nothing while the map shows the
	 * world as it stands. What a wait is counted from.
	 */
	waitingSince = $state<number>();
	/** Whether the world's first map could not be drawn: there is nothing to show of it. */
	undrawn = $state(false);
	/** Increments on every change to `layers`. */
	revision = $state(0);
	/** Revision that `scene` reflects. */
	sceneRevision = $state(0);

	readonly #engine: Engine;
	readonly #onDocUpdate = () => {
		this.refresh();
		this.trackSave();
	};
	#stopFollowingHistory: () => void = () => {};

	/**
	 * `prepared` is the world's map derived ahead of time: if it is of the world as it stands,
	 * the editor shows it at once and asks the engine for nothing until the world changes.
	 * `opening` says where the world opens: where it was last looked at, or else on its land, if
	 * that is asked for and it has any, or else at its middle.
	 */
	constructor(world: OpenWorld, engine: Engine, prepared?: PreparedMap, opening: Opening = {}) {
		this.world = world;
		this.name = world.summary.name;
		this.#engine = engine;
		const editor = this;
		this.peaks = new PeakEditing({
			worldId: world.summary.id,
			engine,
			session: world.session,
			get canEdit() {
				return editor.canEdit;
			},
			get patches() {
				return editor.peakPatches;
			},
			pageOf: (ground) => this.pageOf(ground),
			groundPoint: (page) => this.groundPoint(page),
		});
		this.pieces = new PieceEditing({
			get session() {
				return editor.world.session;
			},
			get room() {
				return editor.world.room;
			},
			get canEdit() {
				return editor.canEdit;
			},
			get content() {
				return editor.content;
			},
			get style() {
				return editor.sceneStyle;
			},
			get look() {
				return editor.pieceLook;
			},
			get pieces() {
				return editor.pieceRecords;
			},
			get scene() {
				return editor.scene;
			},
			get pixelsPerMeter() {
				return editor.pixelsPerMeter;
			},
			get waiting() {
				return editor.naming && 'piece' in editor.naming ? editor.naming.piece : undefined;
			},
			get allegiance() {
				const { selectedId } = editor;
				const polity = editor.polities.find(({ id }) => id === selectedId);
				return polity ?? (selectedId ? editor.allegianceOf(selectedId) : undefined);
			},
			allegianceOf: (id) => this.allegianceOf(id),
			isInside: (ground) => contains(this.bounds, ground),
			onGrid: (ground) => this.onGrid(ground),
			pageOf: (ground) => this.pageOf(ground),
			groundPoint: (page) => this.groundPoint(page),
		});
		this.edges = new EdgeEditing({
			get session() {
				return editor.world.session;
			},
			get canEdit() {
				return editor.canEdit;
			},
			get bounds() {
				return editor.bounds;
			},
			get stepM() {
				return editor.gridStepM;
			},
			get drawn() {
				return editor;
			},
		});
		this.bends = new BendEditing({
			session: world.session,
			get canEdit() {
				return editor.canEdit;
			},
			get selectedRoute() {
				return editor.selectedRoute;
			},
			get selectedWay() {
				return editor.selectedWay;
			},
		});
		this.bounds = worldBounds(world.meta);
		this.units = world.meta.units;
		this.frame = worldFrame(world.meta);
		this.content = resolveContentPack(world.meta.packs);
		this.areaClass = {
			relief: this.content.relief[0]?.id ?? null,
			cover: this.content.cover[0]?.id ?? null,
		};
		const { lookedAt, onLand = false } = opening;
		this.view = lookedAt
			? viewAcross(
					{
						centerX: lookedAt.centerX,
						centerY: lookedAt.centerY,
						magnification: lookedAt.magnification,
					},
					lookedAt.edges ?? this.bounds,
					this.bounds,
					this.viewport,
				)
			: centeredView(this.bounds, HOME_MAGNIFICATION);
		this.#home = this.view;
		this.#landUnseen = onLand && !lookedAt;
		this.#namesUnseen = this.#landUnseen;
		world.doc.on('update', this.#onDocUpdate);
		this.history = new UndoTree(world.session.undo, {
			now: () => Date.now(),
			whoOf: (clients, origin) => this.#writerOf(clients, origin),
		});
		this.#stopFollowingHistory = this.history.onChange(() => this.syncUndoState());
		this.refresh(prepared);
	}

	destroy(): void {
		this.#destroyed = true;
		this.#deriveWanted = false;
		this.world.doc.off('update', this.#onDocUpdate);
		this.#stopFollowingHistory();
		this.pieces.destroy();
		this.history.destroy();
		void this.#engine.close(this.world.summary.id);
	}

	get tool(): ToolId {
		return this.#tool;
	}

	/**
	 * Takes up a tool, and goes to the stage it belongs to. From a stage that only views the
	 * world, a tool of another stage is not taken up: the stage holds until it is left.
	 */
	set tool(id: ToolId) {
		this.#asked += 1;
		if (id !== 'peak') this.peaks.clear();
		this.pieces.aim(undefined);
		const { stages } = toolById(id);
		if (!stages) {
			// A route half drawn is given up with the tool that drew it, whichever is taken up, and
			// a line being measured ends where it is.
			if (id !== this.#tool && this.#routeStroke) this.cancelStroke();
			if (id !== this.#tool) this.endMeasure();
			this.#tool = id;
			return;
		}
		const here = stages.includes(this.#stage);
		const [stage] = stages;
		if (!stage || (!here && !this.canEdit)) return;
		const goes = () => {
			this.tool = id;
		};
		if (!here && this.#asksToLeaveFor(stage, goes)) return;
		// A settlement that waits for its name is given up with the tool that put it, and a
		// route half drawn with the tool that drew it.
		if (id !== this.#tool && this.naming && ('point' in this.naming || 'piece' in this.naming))
			this.naming = undefined;
		if (id !== this.#tool && this.#routeStroke) this.cancelStroke();
		this.aimPoint(undefined);
		this.aimRoute(undefined);
		if (id !== this.#tool) this.endMeasure();
		this.#tool = id;
		this.#lastTool[here ? this.#stage : stage] = id;
		if (!here) this.enter(stage);
	}

	get stage(): StageId {
		return this.#stage;
	}

	/** Goes to a stage, with the tool it was last used with. */
	set stage(id: StageId) {
		if (id === this.#stage || (this.readOnly && !stageById(id).viewOnly)) return;
		const goes = () => {
			this.stage = id;
		};
		if (this.#asksToLeaveFor(id, goes)) return;
		this.#tool = this.#lastTool[id];
		if (this.#tool !== 'peak') this.peaks.clear();
		this.enter(id);
	}

	/**
	 * Whether going to a stage waits on the discard prompt: a stage with no outline shuts Details,
	 * unless they are the world's, and one where nothing is edited ends their editing. Edits that can no
	 * longer be saved are not asked about.
	 */
	#asksToLeaveFor(stage: StageId, goes: () => void): boolean {
		const { outline, viewOnly } = stageById(stage);
		const goesOn = (outline || this.worldDetailsOpen) && !viewOnly;
		if (goesOn || !this.detailsUnsaved || !this.canEdit) return false;
		this.detailsAsked = goes;
		return true;
	}

	private enter(stage: StageId): void {
		this.#asked += 1;
		this.#stage = stage;
		if (!stageById(stage).outline && !this.worldDetailsOpen) this.closeDetails();
		this.pointAt(undefined);
		this.naming = undefined;
		this.#founding = undefined;
		this.placingId = undefined;
		this.movingId = undefined;
		this.pieces.letGo();
		this.pieces.aim(undefined);
		this.aimPoint(undefined);
		if (this.#routeStroke) this.cancelStroke();
		this.aimRoute(undefined);
	}

	/** Total strokes across every layer. */
	get strokeCount(): number {
		const { surface, relief, cover, political } = this.layers;
		return surface.length + relief.length + cover.length + political.length;
	}

	/**
	 * What a tool that paints a class on a layer paints right now; nothing for a tool that
	 * paints none: one that paints ground for a name (a zone's, a polity's land).
	 */
	paintTarget(tool: ToolDef): PaintTarget | undefined {
		const paints = tool.paints;
		if (!paints || paints.layer === 'zone' || paints.layer === 'polity') return undefined;
		return paints.layer === 'surface'
			? paints
			: { layer: paints.layer, value: this.areaClass[paints.layer] };
	}

	/** The classes an area tool can paint, from the world's content pack, then Clear. */
	areaOptions(layer: AreaLayerId): AreaOption[] {
		return [
			...this.content[layer].map(({ id, label, hint }) => ({
				value: id,
				label,
				...(hint ? { hint } : {}),
			})),
			{ value: null, label: ERASE_LABEL, hint: ERASE_HINTS[layer] },
		];
	}

	/** Picks an area tool's option by position (shortcut keys 1, 2, 3...). */
	chooseAreaOption(layer: AreaLayerId, index: number): void {
		const option = this.areaOptions(layer)[index];
		if (option) this.areaClass = { ...this.areaClass, [layer]: option.value };
	}

	/** The zone that is selected: what the zone tool adds ground to and takes it from. */
	get selectedZone(): NamedEntity | undefined {
		const entity = this.entity(this.selectedId);
		return entity?.type === 'zone' ? entity : undefined;
	}

	/**
	 * What a stroke of the zone tool does. Reshaping works on the zone that is selected: with
	 * none selected, a stroke makes a new one.
	 */
	get zoneMode(): ZoneMode {
		return this.selectedZone ? this.#zoneMode : 'new';
	}

	set zoneMode(mode: ZoneMode) {
		const reshapes = ZONE_MODES.find(({ id }) => id === mode)?.reshapes;
		if (!reshapes || this.selectedZone) this.#zoneMode = mode;
	}

	/** The polity that is selected: what the polity tool paints more land for. */
	get selectedPolity(): NamedEntity | undefined {
		const entity = this.entity(this.selectedId);
		return entity?.type === 'polity' ? entity : undefined;
	}

	/**
	 * What a stroke of the polity tool does. Giving land to a polity works on the one that is
	 * selected: with none selected, a stroke founds a new one.
	 */
	get polityMode(): PolityMode {
		const needs = POLITY_MODES.find(({ id }) => id === this.#polityMode)?.needsSelected;
		return needs && !this.selectedPolity ? 'new' : this.#polityMode;
	}

	set polityMode(mode: PolityMode) {
		const needs = POLITY_MODES.find(({ id }) => id === mode)?.needsSelected;
		if (!needs || this.selectedPolity) this.#polityMode = mode;
	}

	/** The kind of polity this world's strokes found: the first its content pack lists. */
	private get polityClass() {
		return this.content.polities[0];
	}

	/** What the polities this world's strokes found are called. */
	get polityNoun(): string {
		return this.polityClass?.noun ?? NAME_GROUPS.polity.noun;
	}

	/**
	 * The color a new polity takes: of the realm colors the style has, the first that the
	 * fewest polities have, so neighbors are told apart for as long as there are colors. A
	 * style with none draws none: the polity takes the first, for a style that has them.
	 */
	private get nextRealmColor(): number {
		const uses = this.style.terrain.realm.colors.map(() => 0);
		for (const { color } of this.polities) {
			if (color >= 1 && color <= uses.length) uses[color - 1] = (uses[color - 1] ?? 0) + 1;
		}
		return Math.max(FIRST_REALM_COLOR, uses.indexOf(Math.min(...uses)) + 1);
	}

	/** The kind of zone this world's strokes make: the first its content pack lists. */
	private get zoneClass() {
		return this.content.zones[0];
	}

	/** What the zones this world's strokes make are called. */
	get zoneNoun(): string {
		return this.zoneClass?.noun ?? NAME_GROUPS.zone.noun;
	}

	/** The class of settlement or site the point tool puts on the map. */
	get pointClass(): PointClass | undefined {
		const { classes } = this.content.points;
		return classes.find(({ id }) => id === this.#pointClass) ?? classes[0];
	}

	/** The class of route the route tool draws. */
	get routeClass(): RouteClass | undefined {
		const { classes } = this.content.routes;
		return classes.find(({ id }) => id === this.#routeClass) ?? classes[0];
	}

	/**
	 * What a tool's options bar offers: the classes of an area tool, what a stroke of the zone
	 * tool or the polity tool does, what the point tool puts on the map, or what the route tool
	 * draws. Nothing for a tool with nothing to choose.
	 */
	toolOptions(tool: ToolDef): ToolOption[] {
		if (tool.places) {
			const chosen = this.pointClass?.id;
			return this.content.points.classes.map(({ id, label }) => ({ label, chosen: id === chosen }));
		}
		if (tool.stands) {
			const chosen = this.pieces.cls?.id;
			return this.content.pieces.classes.map(({ id, label }) => ({ label, chosen: id === chosen }));
		}
		if (tool.draws) {
			const chosen = this.routeClass?.id;
			return this.content.routes.classes.map(({ id, label, hint }) => ({
				label,
				chosen: id === chosen,
				...(hint ? { hint } : {}),
			}));
		}
		const paints = tool.paints;
		if (!paints || paints.layer === 'surface') return [];
		if (paints.layer === 'polity') {
			const noun = toolNoun(tool, this.content);
			const unusable = this.selectedPolity ? undefined : withNoun(NEEDS_A_POLITY, noun);
			return POLITY_MODES.map(({ id, label, hint, needsSelected }) => ({
				label,
				hint: withNoun(hint, noun),
				chosen: this.polityMode === id,
				...(needsSelected && unusable ? { disabledReason: unusable } : {}),
			}));
		}
		if (paints.layer === 'zone') {
			const unusable = this.selectedZone ? undefined : NEEDS_A_ZONE;
			return ZONE_MODES.map(({ id, label, hint, reshapes }) => ({
				label,
				hint,
				chosen: this.zoneMode === id,
				...(reshapes && unusable ? { disabledReason: unusable } : {}),
			}));
		}
		const chosen = this.areaClass[paints.layer];
		return this.areaOptions(paints.layer).map(({ value, label, hint }) => ({
			label,
			chosen: value === chosen,
			...(hint ? { hint } : {}),
		}));
	}

	/** Picks a tool's option by position (shortcut keys 1, 2, 3...). */
	chooseToolOption(tool: ToolDef, index: number): void {
		if (tool.places) {
			this.choosePointClass(this.content.points.classes[index]);
			return;
		}
		if (tool.stands) {
			this.choosePieceClass(index);
			return;
		}
		if (tool.draws) {
			this.chooseRouteClass(this.content.routes.classes[index]);
			return;
		}
		const paints = tool.paints;
		if (!paints || paints.layer === 'surface') return;
		if (paints.layer === 'zone') {
			const mode = ZONE_MODES[index];
			if (mode) this.zoneMode = mode.id;
		} else if (paints.layer === 'polity') {
			const mode = POLITY_MODES[index];
			if (mode) this.polityMode = mode.id;
		} else {
			this.chooseAreaOption(paints.layer, index);
		}
	}

	/**
	 * Chooses what the point tool puts on the map. One that waits for its name becomes what was
	 * chosen: nothing of it is in the world yet.
	 */
	private choosePointClass(chosen: PointClass | undefined): void {
		if (!chosen) return;
		this.#pointClass = chosen.id;
		const { id: classId, kind } = chosen;
		if (this.pointGhost && !this.pointGhost.moving)
			this.pointGhost = { ...this.pointGhost, classId };
		if (this.naming && 'point' in this.naming) {
			this.naming = { point: { ...this.naming.point, classId, kind } };
		}
	}

	/** Chooses what the piece tool puts down. One that waits for its name becomes what was chosen. */
	private choosePieceClass(index: number): void {
		this.pieces.choose(index);
		const { cls } = this.pieces;
		if (cls && this.naming && 'piece' in this.naming) {
			this.naming = { piece: { ...this.naming.piece, classId: cls.id } };
		}
	}

	/** Chooses what the route tool draws. One being drawn becomes what was chosen. */
	private chooseRouteClass(chosen: RouteClass | undefined): void {
		if (!chosen) return;
		this.#routeClass = chosen.id;
		if (this.#routeStroke) this.#routeStroke = { ...this.#routeStroke, classId: chosen.id };
	}

	paint(target: PaintTarget, shape: Ring[], corridorM: number): void {
		if (!this.canEdit) return;
		paintStroke(this.world.session, {
			id: `op_${crypto.randomUUID()}`,
			target,
			shape,
			corridorM,
			roughness: DEFAULT_ROUGHNESS,
			now: Date.now(),
		});
	}

	/**
	 * A stroke of a painting tool begins. One that will join ground waiting for its name takes
	 * the keyboard from the name being typed, not the name: what was typed waits with the ground.
	 */
	beginStroke(tool: ToolDef): void {
		const layer = tool.paints?.layer;
		this.#joining =
			layer !== undefined && isPaintedLayer(layer) && this.waiting(layer) !== undefined;
	}

	/** The ground of a kind that waits for its name, if any does. */
	private waiting(kind: PaintedType): WaitingGround | undefined {
		const ground = this.naming && 'ground' in this.naming ? this.naming.ground : undefined;
		return ground?.kind === kind ? ground : undefined;
	}

	/** The stroke being drawn was abandoned: nothing of it is painted or drawn. */
	cancelStroke(): void {
		this.#joining = false;
		this.#routeStroke = undefined;
		this.routeHold = undefined;
		this.trail.cancel();
	}

	/**
	 * A stroke of a painting tool was let go: paints what it covers, as the tool and its
	 * options say. Its trail stays in view until the map shows what it painted.
	 */
	stroke(tool: ToolDef, shape: Ring[], corridorM: number): void {
		this.#joining = false;
		const target = this.paintTarget(tool);
		if (!this.canEdit || !tool.paints) {
			this.trail.cancel();
		} else if (target) {
			this.paint(target, shape, corridorM);
			this.trail.release(this.revision);
		} else if (tool.paints.layer === 'polity') {
			void this.strokePolity(shape);
		} else {
			this.strokeZone(shape);
		}
	}

	/**
	 * A stroke of the zone tool. It reshapes the selected zone at once; ground for a new zone
	 * waits for its name, and further strokes before the name is given join the same ground.
	 */
	private strokeZone(shape: Ring[]): void {
		const stroke: ZoneStroke = { id: `op_${crypto.randomUUID()}`, shape };
		const mode = this.zoneMode;
		const zone = this.selectedZone;
		if (zone && mode !== 'new') {
			reshapeZone(this.world.session, {
				entityId: zone.id,
				stroke,
				adds: mode === 'add',
				now: Date.now(),
			});
			this.trail.release(this.revision);
			return;
		}
		const waiting = this.waiting('zone');
		const strokes = [...(waiting?.strokes ?? []), stroke];
		const at = zoneStanding(
			strokes.map(({ id, shape: rings }) => ({ id, shape: [...rings], adds: true })),
			{ frame: this.frame, extent: this.bounds, metersPerMm: METERS_PER_MM },
		);
		// A stroke that takes in no ground of the world is nothing to name, and neither is any
		// stroke in a world whose pack has no kind of zone to make of it.
		if (!at || !this.zoneClass) {
			this.trail.cancel();
			return;
		}
		const trail = [...(waiting?.trail ?? []), ...this.trail.take()];
		const entityId = waiting?.entityId ?? `e_${crypto.randomUUID()}`;
		this.select(undefined);
		this.naming = { ground: { kind: 'zone', entityId, strokes, trail, at } };
	}

	/**
	 * A stroke of the polity tool. It gives its ground to the selected polity, or to no one, at
	 * once. Ground for a new polity waits for its name where that name will stand: on the land
	 * the strokes take in, which the engine says. Further strokes before the name is given join
	 * the same ground, and strokes that take in no land found nothing.
	 */
	private async strokePolity(shape: Ring[]): Promise<void> {
		const stroke: ZoneStroke = { id: `op_${crypto.randomUUID()}`, shape };
		const mode = this.polityMode;
		if (mode !== 'new') {
			const entityId = mode === 'add' ? (this.selectedPolity?.id ?? null) : null;
			paintTerritory(this.world.session, { entityId, stroke, now: Date.now() });
			this.trail.release(this.revision);
			return;
		}
		if (!this.polityClass) {
			this.trail.cancel();
			return;
		}
		const named = this.waiting('polity');
		const before = named ?? this.#founding;
		const gathered = {
			kind: 'polity' as const,
			entityId: before?.entityId ?? `e_${crypto.randomUUID()}`,
			strokes: [...(before?.strokes ?? []), stroke],
			trail: [...(before?.trail ?? []), ...this.trail.take()],
		};
		// Ground that waits for its name already keeps its field where it is until the engine
		// says where the name stands with this stroke taken in.
		if (named) this.naming = { ground: { ...gathered, at: named.at } };
		else this.#founding = gathered;
		const at = await this.#engine.standing(
			this.world.summary.id,
			gathered.strokes.map((painted) => territoryOp(painted, gathered.entityId)),
		);
		// A later stroke has joined the ground meanwhile, or the ground was given up: that
		// stroke's own answer places the name, or there is none to place.
		const now = this.waiting('polity') ?? this.#founding;
		if (now?.strokes.at(-1)?.id !== stroke.id) return;
		if (!at) {
			if (this.#founding) {
				this.#founding = undefined;
				notify.info(withNoun(NO_LAND_FOR_A_POLITY, this.polityNoun));
			}
			return;
		}
		if (this.#founding) this.select(undefined);
		this.#founding = undefined;
		this.naming = { ground: { ...gathered, at } };
	}

	/** Everything a brush has painted that the map does not show yet, where it was drawn. */
	get trailRings(): Ring[] | undefined {
		const waiting = this.naming && 'ground' in this.naming ? this.naming.ground.trail : [];
		const rings = [...(this.trail.rings ?? []), ...waiting, ...(this.#founding?.trail ?? [])];
		return rings.length > 0 ? rings : undefined;
	}

	/**
	 * Takes up the tool that paints ground for a name, to paint more for it: what a zone with
	 * no ground left needs, and a polity that holds no land.
	 */
	paintInto(id: string): void {
		const entity = this.entity(id);
		if (!entity || !isPainted(entity.type) || !this.canEdit) return;
		const tool = toolPainting(entity.type);
		if (!tool) return;
		this.tool = tool.id;
		this.select(id);
		if (entity.type === 'zone') this.zoneMode = 'add';
		else this.polityMode = 'add';
	}

	/** Every setting a world may tune, with the value it has now. */
	get settingStates(): SettingState[] {
		const config = worldConfig(this.style, this.settings);
		const packs = worldConfig(this.style);
		return WORLD_SETTINGS.map((setting) => ({
			setting,
			value: setting.read(config),
			packs: setting.read(packs),
			own: setting.id in this.settings,
		}));
	}

	/** Gives the world its own value for a setting; the packs' value clears it again. */
	setSetting(id: string, value: number): void {
		const setting = WORLD_SETTINGS.find((candidate) => candidate.id === id);
		if (!setting || !this.canEdit) return;
		const stepped = toStep(setting, value);
		const packs = setting.read(worldConfig(this.style));
		setWorldSetting(this.world.session, { id, value: stepped === packs ? null : stepped });
	}

	/** Goes back to the packs' value for a setting. */
	resetSetting(id: string): void {
		if (!this.canEdit) return;
		setWorldSetting(this.world.session, { id, value: null });
	}

	/**
	 * The Details key's action: closes the Details where they are open, asking first where they
	 * hold unsaved edits; else opens those of what the pointer is on, else of what is selected.
	 */
	toggleDetails(): void {
		if (this.detailsId !== undefined) {
			this.closeDetails();
			return;
		}
		if (!stageById(this.stage).outline) return;
		const [top] = this.pointed?.found ?? [];
		const pointedId = this.routeListing(top?.routeId)?.entityId ?? top?.entityId;
		const id = this.entity(pointedId) ? pointedId : (this.barName?.id ?? this.selectedId);
		if (id !== undefined) this.openDetails(id);
	}

	/**
	 * Opens a named thing's Details beside the outline, which opens too; none for a thing not named.
	 * Opened to `edit`, they start in editing where the world may be edited.
	 */
	openDetails(id: string, { edit = false }: { edit?: boolean } = {}): void {
		if (this.entity(id)) this.#toDetails(id, edit && this.canEdit);
	}

	/**
	 * Opens the world's own Details (PLAN D164), in any stage. Opened to `edit` one of their fields, they start
	 * in editing at it, where the world may be edited.
	 */
	openWorldDetails({ edit }: { edit?: WorldField } = {}): void {
		this.worldFieldAsked = edit ?? 'description';
		this.#toDetails(WORLD_DETAILS, edit !== undefined && this.canEdit);
	}

	/** A realm's flag, by the realm's id, where it has one. */
	flagOf(id: string | undefined): FlagLook | undefined {
		return id === undefined ? undefined : this.#flagLooks.get(id);
	}

	/** The looks as last made. Every edit reads the realms and their flags again, as new objects. */
	#looksKept: ReadonlyMap<string, FlagLook> = new Map();
	/** Each realm's flag as it is drawn: the same object until the realm's color or its flag changes. */
	#flagLooks: ReadonlyMap<string, FlagLook> = $derived.by(() => {
		const looks = new Map<string, FlagLook>();
		for (const { id, color } of this.polities) {
			const flag = this.flags[id];
			if (!flag) continue;
			const look = { color, flag };
			const kept = this.#looksKept.get(id);
			looks.set(id, kept && sameLook(kept, look) ? kept : look);
		}
		this.#looksKept = looks;
		return looks;
	});

	/** How tall a flag is over a name in the overview. */
	readonly overviewFlagHeightM: number = $derived(
		this.sceneStyle.labels.overview.flag.heightMm * METERS_PER_MM,
	);

	/** The realms' flags in the overview, where they stand on the page. */
	readonly overviewFlags: readonly PlacedFlag[] = $derived.by(() => {
		const { overview = [], pieces = [], terrain } = this.scene ?? {};
		if (!terrain || this.#flagLooks.size === 0) return [];
		const chosen = new Map(this.chosenLabels.map((label) => [label.provenance[0], label]));
		const colors = this.sceneStyle.palette[shownScheme()];
		const names = overview.flatMap((set): FlaggedName[] => {
			const id = set.provenance[0] ?? '';
			// A name being typed or carried is not there; one selected may be drawn larger in its place.
			if (this.#inHand.includes(id)) return [];
			const { halo } = set;
			return [
				{
					id,
					box: this.#labelBox(chosen.get(id) ?? set),
					edgeM: halo?.widthM ?? 0,
					look: this.flagOf(id),
					...(halo ? { halo: colors[halo.color] } : {}),
				},
			];
		});
		const bodies = pieces.map((item) => {
			const { x, y } = pieceFoot(item, terrain.liftPerM);
			const { halfWidth, above, below } = PIECE_BODY[item.look];
			const side = item.sizeM;
			return {
				minX: x - halfWidth * side,
				minY: y - above * side,
				maxX: x + halfWidth * side,
				maxY: y + below * side,
			};
		});
		const heightM = this.overviewFlagHeightM;
		return placedFlags(names, bodies, {
			widthM: (heightM * FLAG.width) / FLAG.height,
			heightM,
			gapM: this.sceneStyle.labels.overview.flag.gapMm * METERS_PER_MM,
		});
	});

	/** What a label covers of the page, its halo with it. */
	#labelBox(label: LabelItem): Bounds {
		const { x, y } = this.labelPage(label);
		const halfWidth = (label.bounds.maxX - label.bounds.minX) * HALF;
		const halfHeight = (label.bounds.maxY - label.bounds.minY) * HALF;
		return {
			minX: x - halfWidth,
			minY: y - halfHeight,
			maxX: x + halfWidth,
			maxY: y + halfHeight,
		};
	}

	/** Whether a thing's Details are open to be read: while they are, the arrows go through them. */
	get readsDetails(): boolean {
		return this.detailsId !== undefined && !this.worldDetailsOpen && !this.detailsEdited;
	}

	/** Goes from the open Details to those of the next thing the outline lists, or the one before, round its ends. */
	stepDetails(by: 1 | -1): void {
		if (this.detailsId === undefined) return;
		const ids = this.outlineIds;
		const at = ids.indexOf(this.detailsId);
		const to = at < 0 ? ids[0] : ids[(at + by + ids.length) % ids.length];
		if (to !== undefined && to !== this.detailsId) this.openDetails(to);
	}

	closeDetails(): void {
		this.#toDetails(undefined);
	}

	/** Lets the open Details' unsaved edits go, and makes the change that waited on them. */
	discardDetails(): void {
		const asked = this.detailsAsked;
		this.detailsAsked = undefined;
		this.detailsUnsaved = false;
		asked?.();
	}

	/**
	 * Keeps the open Details' unsaved edits: the change that waited on them is not made, and what
	 * is selected goes back to the thing they tell of, where selecting another had asked.
	 */
	keepDetails(): void {
		this.detailsAsked = undefined;
		if (this.worldDetailsOpen) this.select(undefined);
		else if (this.detailsId !== undefined) this.#selectDetailed(this.detailsId);
	}

	/** Changes the Details shown, once any unsaved edits in the open ones are let go. */
	#toDetails(to: string | undefined, edit = false): void {
		if (to === this.detailsId) {
			if (edit) this.detailsEditAsked = to;
			return;
		}
		if (this.detailsId !== undefined && this.detailsUnsaved) {
			this.detailsAsked = () => this.#toDetails(to, edit);
			return;
		}
		this.#showDetails(to, edit);
	}

	/**
	 * Shows a thing's Details, or none: the outline beside them opens, and the thing is selected,
	 * so the map, the outline and the Details tell of one thing. From a stage with no outline, as when
	 * the world's Details lead to a realm in Terrain, that means going to Places.
	 */
	#showDetails(to: string | undefined, edit = false): void {
		this.detailsId = to;
		this.detailsEdited = false;
		this.detailsUnsaved = false;
		this.detailsEditAsked = edit ? to : undefined;
		if (to === undefined || to === WORLD_DETAILS) return;
		if (!stageById(this.#stage).outline) this.stage = 'places';
		this.#outlineOpen = true;
		this.#selectDetailed(to);
	}

	#selectDetailed(to: string): void {
		const entity = this.entity(to);
		const road = entity && isLine(entity.type) ? this.routeNamed(to) : undefined;
		if (road) {
			if (this.selectedRouteId !== road.id) this.selectRoute(road.id);
		} else if (this.selectedId !== to) this.select(to);
	}

	/** The latitude where a thing's name stands, in degrees, as the world's climate reckons it. */
	latitudeOf(entity: NamedEntity): number {
		const { climate } = worldConfig(this.style, this.settings);
		return latitudeAt(this.standing(entity).y, climate, this.bounds);
	}

	/** What a named thing is: its type, and the class of it where it has one. */
	kindOf(entity: NamedEntity): Kind {
		const thing = this.places.get(entity.id)?.thing;
		if (thing) {
			if ('classId' in thing) return { type: thing.type, classId: thing.classId };
			if (thing.type === 'water-body') return { type: thing.type, classId: thing.body };
			return { type: thing.type };
		}
		const { type } = entity;
		if (isLine(type)) {
			const road = this.routeNamed(entity.id);
			return { type, classId: road?.classId };
		}
		if (isPoint(type)) return { type, classId: this.#pointById.get(entity.id)?.classId };
		if (isPiece(type)) return { type, classId: this.pieces.found(entity.id)?.classId };
		if (!isPainted(type)) return { type };
		const painted = type === 'zone' ? this.zones : this.polities;
		return { type, classId: painted.find(({ id }) => id === entity.id)?.classId };
	}

	/**
	 * Saves what a thing's Details were edited to as one undo step: its name, the class it becomes,
	 * its fields and its description. A field given no value is taken away; what is left out is
	 * left as it is. Says whether they were saved: none of it is where any of it does not fit.
	 */
	saveDetails(
		id: string,
		{
			name,
			classId,
			tone,
			flag,
			color,
			fields,
			description,
		}: {
			name?: string;
			classId?: string;
			tone?: PieceTone;
			flag?: Flag | null;
			color?: number;
			fields: Record<string, FieldValue | undefined>;
			description?: readonly DescriptionPart[];
		},
	): boolean {
		const entity = this.entity(id);
		if (!entity || !this.canEdit) return false;
		const kind =
			classId === undefined ? undefined : kindAs(this.content, this.kindOf(entity), classId);
		const becomes =
			kind &&
			classId !== undefined &&
			(isPoint(kind.type) || isLine(kind.type) || isPiece(kind.type))
				? { kind: kind.type, classId }
				: undefined;
		try {
			writeDetails(this.world.session, {
				id,
				name,
				becomes,
				tone,
				flag,
				color,
				fields,
				description,
			});
			return true;
		} catch (error) {
			if (error instanceof InvalidCommandError) return false;
			throw error;
		}
	}

	/** Adds a field of the world's own, for what its scope names: one undo step. */
	addField(field: Omit<CustomField, 'id'>): string | undefined {
		if (!this.canEdit || this.customFields.length >= MAX_CUSTOM_FIELDS) return undefined;
		const id = `fd_${crypto.randomUUID()}`;
		try {
			defineField(this.world.session, { id, ...field });
		} catch (error) {
			if (error instanceof InvalidCommandError) return undefined;
			throw error;
		}
		return id;
	}

	/** Removes a field of the world's own, and what was written in it everywhere: one undo step. */
	removeCustomField(id: string): void {
		if (this.canEdit) removeField(this.world.session, id);
	}

	/** Describes a named thing in words of its own, which may mention others: one undo step. */
	describe(id: string, description: readonly DescriptionPart[]): void {
		if (this.canEdit) describeEntity(this.world.session, { id, description });
	}

	/** Draws the world in another style: one undo step, and none for the style it has. */
	setStyle(id: string): void {
		if (!this.canEdit || id === this.style.id) return;
		setWorldStyle(this.world.session, id);
	}

	/** Writes the world's distances in other units (PLAN D134): one undo step, and none for those it has. */
	setUnits(units: DistanceUnits): void {
		if (!this.canEdit || units === this.units) return;
		setWorldUnits(this.world.session, units);
	}

	/** Has the world's pieces made another way (PLAN D161): one undo step, and none for the way they are. */
	setPieceLook(look: PieceLook): void {
		if (!this.canEdit || look === this.pieceLook) return;
		setPieceLook(this.world.session, look);
	}

	/** The polity a piece belongs to, by the piece's id. */
	allegianceOf(id: string): Polity | undefined {
		const entity = this.entity(id);
		return entity && isPiece(entity.type)
			? pieceAllegiance(entity, this.content, this.polities)
			: undefined;
	}

	/** Sets the world's names in another typeface: one undo step, and none for the one it has. */
	setTypeface(typeface: Typeface): void {
		if (!this.canEdit || typeface === this.typeface) return;
		setWorldTypeface(this.world.session, typeface);
	}

	entity(id: string | undefined): NamedEntity | undefined {
		return id === undefined ? undefined : this.#entityById.get(id);
	}

	/**
	 * Where a name stands on the ground: where the latest scene puts it, or at its seed until
	 * a scene knows of it.
	 */
	standing(entity: NamedEntity): Point {
		return this.places.get(entity.id) ?? entity;
	}

	/** Whether the latest scene has nothing for a name to hold on to. */
	isUnplaced(entity: NamedEntity): boolean {
		return this.#unplacedSet.has(entity.id);
	}

	/** Whether a name holds on to a point past the world's edges, where it is hidden with what was drawn there (PLAN D133). */
	isOutsideWorld(entity: NamedEntity): boolean {
		return !contains(this.bounds, entity);
	}

	/** Whether every point of a route's stroke lies past the world's edges. */
	isRouteOutsideWorld(id: string): boolean {
		const path = this.#routeById.get(id)?.path;
		if (!path) return false;
		for (let i = 0; i + 1 < path.length; i += 2) {
			if (contains(this.bounds, { x: path[i] as number, y: path[i + 1] as number })) return false;
		}
		return true;
	}

	/**
	 * What a named thing is called: by what it names now; while it names nothing, by its class
	 * if it was painted for its name, and else by its type.
	 */
	nounOfEntity(entity: NamedEntity): string {
		const thing = this.places.get(entity.id)?.thing;
		if (thing) return nounOf(this.content, thing);
		const { type, classId } = this.kindOf(entity);
		if (classId === undefined) return NAME_GROUPS[type].noun;
		return nounOf(this.content, { type, classId } as MapThing);
	}

	/** Where a point of the ground is drawn on the page: high ground is lifted up it. */
	pageOf(ground: Point): Point {
		if (!this.#ground || !this.scene) return ground;
		const lifted = this.#ground.heightAt(ground.x, ground.y) * this.scene.terrain.liftPerM;
		return { x: ground.x, y: ground.y - lifted };
	}

	/** Where a point of the page is on the canvas, in pixels. */
	onCanvas(page: Point): Point {
		return worldToScreen(page, this.view, this.bounds, this.viewport);
	}

	/** Where a point of the ground is drawn on the canvas, in pixels. */
	screenOf(ground: Point): Point {
		return this.onCanvas(this.pageOf(ground));
	}

	private pointing(only?: NamedType): Pointing {
		return {
			reachM: POINT_REACH_PX / this.pixelsPerMeter,
			stepM: this.outlineStepM,
			...(only ? { only } : {}),
		};
	}

	/**
	 * Everything a point of the page shows; of a name's own type alone, while it is being
	 * placed, and for a zone's name its own zone alone: it stands on no other ground. Where
	 * nothing can be named, only what has a name is there to point at. A flag shows its realm and
	 * nothing under it, since it hides that.
	 */
	private async find(page: Point): Promise<FoundHere[]> {
		const ground = this.groundPoint(page);
		const placing = this.entity(this.placingId);
		const flagged = placing ? undefined : await this.foundNamed(this.#flagNameAt(page));
		if (flagged) return [flagged];
		const namedOnly = !this.canEdit;
		const found = await this.#engine.pick(
			this.world.summary.id,
			ground.x,
			ground.y,
			this.pointing(placing?.type),
		);
		if (placing && !isSeeded(placing.type)) {
			return found.filter(({ entityId }) => entityId === placing.id);
		}
		// Names are drawn over everything: on a river's, a road's or an area's, what it names is
		// meant. A settlement or a site is drawn over all but names: where its mark or its name
		// is, it is what is meant. A route is drawn under the marks and over the land: its line
		// comes next.
		const piece = placing ? undefined : this.foundPiece(this.pieces.at(page));
		const along = placing ? undefined : await this.foundNamed(this.labelAt(page));
		const over = placing ? undefined : this.foundMark(this.markAt(page));
		const road = placing ? undefined : this.foundRoute(this.routeAt(page));
		const under = namedOnly ? found.filter(({ entityId }) => entityId !== undefined) : found;
		return eachOnce([
			// A piece stands over everything, its name with it.
			...(piece ? [piece] : []),
			...(along ? [along] : []),
			...(over ? [over] : []),
			...(road ? [road] : []),
			...under,
		]);
	}

	/**
	 * What a name set on the map along a line or across an area stands for: its road, or its
	 * river or area, found where its name holds on. Two names may hold on to one area: whichever
	 * is pointed at is meant.
	 */
	private async foundNamed(label: LabelItem | undefined): Promise<FoundHere | undefined> {
		const entity = this.entity(label?.provenance[0]);
		if (!entity) return undefined;
		if (isLine(entity.type)) {
			const road = this.routeNamed(entity.id);
			const at = label && { x: label.x, y: label.y };
			return (
				road && at && this.foundRoute({ id: road.id, page: this.pageOf(at), ground: at, awayM: 0 })
			);
		}
		if (entity.type !== 'watercourse' && !isArea(entity.type)) return undefined;
		const { x, y } = this.standing(entity);
		const found = await this.#engine.pick(this.world.summary.id, x, y, this.pointing(entity.type));
		const own = found.find(({ entityId }) => entityId === entity.id);
		const shared = found.find(({ thing }) => thing.type === entity.type);
		return own ?? (shared && { ...shared, entityId: entity.id });
	}

	/** A piece as something found: under its name, where it stands. */
	private foundPiece(entityId: string | undefined): FoundHere | undefined {
		const found = this.pieces.found(entityId);
		if (!found || entityId === undefined) return undefined;
		const { classId, ground } = found;
		return { thing: { type: PIECE, classId }, ...ground, entityId, rings: [], lines: [] };
	}

	/** Where a mark is drawn on the page: its ground lifted by the scene's tilt. */
	private markPage({ x, y, heightM }: Pick<MarkItem, 'x' | 'y' | 'heightM'>): Point {
		return { x, y: y - heightM * (this.scene?.terrain.liftPerM ?? 0) };
	}

	/** The mark of a settlement or a site in the latest scene, by its entity's id. */
	private markOf(entityId: string | undefined): MarkItem | undefined {
		return this.scene?.marks?.find(({ provenance }) => provenance[0] === entityId);
	}

	/**
	 * The mark a point of the page is on, the uppermost first: the settlement or the site a
	 * pointer there means. A small mark is met from a little way off, so it can be aimed at. A
	 * bridge is a mark of the scene's too, and none to point at: it is part of its route. A mark
	 * that a flag hides is not there to be met.
	 */
	markAt(page: Point, byName = true): MarkItem | undefined {
		if (this.#flagNameAt(page)) return undefined;
		const marks = this.scene?.marks ?? [];
		const least = POINT_HIT_MIN_PX / this.pixelsPerMeter;
		for (let i = marks.length - 1; i >= 0; i--) {
			const mark = marks[i];
			if (!mark || !this.#pointById.has(mark.provenance[0] ?? '')) continue;
			const at = this.markPage(mark);
			const reach = Math.max(markReachM(mark), least);
			if (Math.hypot(page.x - at.x, page.y - at.y) <= reach) return mark;
		}
		// A settlement's name is drawn over everything, beside its mark: on it, the settlement is
		// meant, unless only the mark itself will do.
		return byName ? this.markOf(this.labelAt(page)?.provenance[0]) : undefined;
	}

	/**
	 * Whether the map shows its overview at this magnification: the names of the largest areas
	 * alone, each round the middle of its area, in place of every name as set. A map with none
	 * of those names keeps the ones it has.
	 */
	readonly overviewShown: boolean = $derived(
		(this.scene?.overview?.length ?? 0) > 0 &&
			this.view.magnification < OVERVIEW_BELOW_MAGNIFICATION,
	);

	/** The scale names are worked out at: it changes in steps, so a zoom works them out seldom. */
	#nameStep = $derived(nameStep(this.pixelsPerMeter));

	/** The names set on the map, but for a land's where the realms on it are named: the overview shows that. */
	#setNames: readonly LabelItem[] = $derived.by(() => {
		const { labels = [] } = this.scene ?? {};
		if (this.#underRealms.size === 0) return labels;
		return labels.filter(({ provenance }) => !this.#underRealms.has(provenance[0] ?? ''));
	});

	/** The names drawn outside the overview. They appear in turn, and names of places are enlarged to be read. */
	readonly names: readonly HeldLabel[] = $derived.by(() => {
		const { marks = [], terrain, overview = [] } = this.scene ?? {};
		return readableNames(this.#setNames, {
			faces: this.faces,
			pixelsPerMeter: this.#nameStep,
			// A map with no overview shows the names it has from any distance.
			...(overview.length > 0
				? { magnification: this.#nameStep / fitPixelsPerMeter(this.bounds, this.viewport) }
				: {}),
			pixelRatio: devicePixelRatio.current ?? 1,
			wholeCapPx: LABEL_LEGIBILITY.fullPx,
			liftPerM: terrain?.liftPerM ?? 0,
			marks: marks.flatMap((mark) => {
				const id = mark.provenance[0] ?? '';
				if (!this.#pointById.has(id)) return [];
				return [{ id, ...this.markPage(mark), reachM: markReachM(mark) }];
			}),
		});
	});

	/** The names the map shows at this magnification: those that can be pointed at, where they are read. */
	get shownLabels(): readonly LabelItem[] {
		return (this.overviewShown ? this.scene?.overview : this.names) ?? [];
	}

	/**
	 * A name's own label where the map shows it now, or where the map sets it while it shows its
	 * overview: the first it is set as, not one of its repeats.
	 */
	nameLabel(id: string): LabelItem | undefined {
		const own = nameLabelId(id);
		const isOwn = (label: LabelItem) => label.id === own;
		return this.shownLabels.find(isOwn) ?? this.scene?.labels?.find(isOwn);
	}

	/**
	 * The label a point of the page is on, the uppermost first: one drawn, and drawn large enough
	 * to read. A name too small to read is not drawn, and is no more there to point at.
	 */
	labelAt(page: Point): LabelItem | undefined {
		const labels = this.shownLabels;
		const liftPerM = this.scene?.terrain.liftPerM ?? 0;
		const hidden = this.hiddenLabels;
		// The selected name, and one the map has no room for, are drawn over the rest.
		for (const label of [...this.chosenLabels, ...this.crowdedLabels]) {
			const face = this.faces?.get(label.face as FaceId);
			if (
				labelCovers(label, face, liftPerM, page) &&
				labelShown(label, face, this.pixelsPerMeter) > 0
			) {
				return label;
			}
		}
		for (let i = labels.length - 1; i >= 0; i--) {
			const label = labels[i];
			if (!label || hidden.has(label.provenance[0] ?? '')) continue;
			const face = this.faces?.get(label.face as FaceId);
			if (!labelCovers(label, face, liftPerM, page)) continue;
			if (labelShown(label, face, this.pixelsPerMeter) > 0) return label;
		}
		return this.#flagNameAt(page);
	}

	/** The name of the realm whose flag a point of the page is on: a flag stands for its realm as the name does. */
	#flagNameAt({ x, y }: Point): LabelItem | undefined {
		if (!this.overviewShown) return undefined;
		const flag = this.overviewFlags.find(
			({ sign }) => x >= sign.minX && x <= sign.maxX && y >= sign.minY && y <= sign.maxY,
		);
		return flag && this.nameLabel(flag.id);
	}

	/**
	 * The point of the page that a finger's tap means: the tap itself where it is on a piece, a name or
	 * a mark, or else the nearest point that is, within a finger's reach. Marks have no names to be
	 * told by in the overview, so there a tap has to be on one.
	 */
	underFinger(page: Point): Point {
		const isOnThing = (at: Point) =>
			this.pieces.at(at) !== undefined ||
			this.labelAt(at) !== undefined ||
			(!this.overviewShown && this.markAt(at, false) !== undefined);
		if (isOnThing(page)) return page;
		const reachM = FINGER_REACH_PX / this.pixelsPerMeter;
		for (let ring = 1; ring <= FINGER_RINGS; ring++) {
			const radiusM = (reachM * ring) / FINGER_RINGS;
			for (let side = 0; side < FINGER_SIDES; side++) {
				const turn = (side / FINGER_SIDES) * FULL_TURN;
				const at = { x: page.x + Math.cos(turn) * radiusM, y: page.y + Math.sin(turn) * radiusM };
				if (isOnThing(at)) return at;
			}
		}
		return page;
	}

	/**
	 * The label of a name being typed anew, while the latest scene sets one on the map: its field
	 * takes the label's place, so what is typed stands where the name is read.
	 */
	get renamedLabel(): LabelItem | undefined {
		const naming = this.naming;
		if (!naming || !('entityId' in naming)) return undefined;
		const named = ({ provenance }: LabelItem) => provenance[0] === naming.entityId;
		return this.shownLabels.find(named) ?? this.scene?.labels?.find(named);
	}

	/** The middle of what a label covers, where it is drawn on the page. */
	private labelPage({ x, y, heightM, bounds }: LabelItem): Point {
		const liftPerM = this.scene?.terrain.liftPerM ?? 0;
		return {
			x: x + (bounds.minX + bounds.maxX) * HALF,
			y: y - heightM * liftPerM + (bounds.minY + bounds.maxY) * HALF,
		};
	}

	/** The middle of what a label covers, where it is drawn on the canvas, in pixels. */
	labelMiddle(label: LabelItem): Point {
		return this.onCanvas(this.labelPage(label));
	}

	/**
	 * The names whose labels are not drawn for now, by their entities' ids: one while it is typed
	 * over it, a settlement's while the settlement is dragged to another place, an area's while it
	 * is taken to another, and the selected one's while it is drawn larger in its place.
	 */
	get hiddenLabels(): ReadonlySet<string> {
		return this.#hiddenLabels;
	}

	/** A settlement or a site as something found: under its name, where it stands. */
	private foundMark(mark: MarkItem | undefined): Found | undefined {
		const feature = this.#pointById.get(mark?.provenance[0] ?? '');
		if (!mark || !feature) return undefined;
		const { id: entityId, kind: type, classId } = feature;
		return { thing: { type, classId }, x: mark.x, y: mark.y, entityId, rings: [], lines: [] };
	}

	/** The shapes of a class's mark at the map's scale, as the scene would draw it. */
	private shapesOf(classId: string): readonly MarkShape[] {
		return this.#shapesOf(classId) ?? [];
	}

	/** How far a class's mark reaches from its point, in world meters. */
	shapesReachM(classId: string): number {
		return markReachM({ shapes: this.shapesOf(classId) });
	}

	/** A ring on the page round a mark drawn at a point of it: what shows it pointed at or selected. */
	private ringRound(page: Point, shapes: readonly MarkShape[]): Ring {
		const radius = markReachM({ shapes }) + POINT_OUTLINE_GAP_PX / this.pixelsPerMeter;
		const ring = new Float64Array(POINT_OUTLINE_SIDES * 2);
		for (let side = 0; side < POINT_OUTLINE_SIDES; side++) {
			const turn = (side / POINT_OUTLINE_SIDES) * Math.PI * 2;
			ring[side * 2] = page.x + Math.cos(turn) * radius;
			ring[side * 2 + 1] = page.y + Math.sin(turn) * radius;
		}
		return ring;
	}

	/**
	 * Says what a point of the page shows, for as long as the pointer rests there; no point
	 * says nothing more. One question is out at a time, and the newest point asked wins.
	 */
	pointAt(page: Point | undefined): void {
		this.#pointWanted = page;
		if (!page) this.pointed = undefined;
		else if (!this.#pointing) void this.point();
	}

	private async point(): Promise<void> {
		this.#pointing = true;
		try {
			let asked: Point | undefined;
			while (this.#pointWanted && this.#pointWanted !== asked) {
				asked = this.#pointWanted;
				const found = await this.find(asked);
				if (this.#pointWanted) this.pointed = { page: asked, found };
			}
		} finally {
			this.#pointing = false;
		}
	}

	/** Asks again what the pointer is over: the map under it has changed. */
	private pointAgain(): void {
		if (this.#pointWanted) this.pointAt({ ...this.#pointWanted });
	}

	/** Asks again what a click of the point tool would put where the pointer rests, likewise. */
	private aimAgain(): void {
		if (this.#ghostWanted) this.aimPoint(this.#ghostWanted.page, this.#ghostWanted.free);
	}

	/** An outline of the ground as it is drawn on the page. */
	private shown(found: FoundHere, chosen: boolean): ShownOutline {
		const { rings, lines, thing } = found;
		if (found.routeId !== undefined) return this.shownRoute(found.routeId, chosen);
		if (thing.type === PIECE) {
			return { rings: this.pieces.ringOf(found.entityId ?? ''), lines: [], chosen };
		}
		if (thing.type === 'settlement' || thing.type === 'site') {
			// A mark is drawn on the page, not on the ground: so is the ring round it.
			const mark = this.markOf(found.entityId);
			const page = mark ? this.markPage(mark) : this.pageOf(found);
			return { rings: [this.ringRound(page, this.shapesOf(thing.classId))], lines: [], chosen };
		}
		const onPage = (ring: Ring) => {
			const drawn = new Float64Array(ring.length);
			for (let i = 0; i + 1 < ring.length; i += 2) {
				const page = this.pageOf({ x: ring[i] ?? 0, y: ring[i + 1] ?? 0 });
				drawn[i] = page.x;
				drawn[i + 1] = page.y;
			}
			return drawn;
		};
		return { rings: rings.map(onPage), lines: lines.map(onPage), chosen };
	}

	/** Whether something found is what is selected: a route by its feature, anything else by its name. */
	private isSelected({ routeId, entityId }: FoundHere): boolean {
		if (routeId !== undefined) return routeId === this.selectedRouteId;
		return entityId !== undefined && entityId === this.selectedId;
	}

	/**
	 * The outlines to draw over the map: every zone while the tool that paints zones is in
	 * hand, what is being named or is selected, and what the pointer is over, unless that is
	 * the same thing.
	 */
	readonly outlines: readonly ShownOutline[] = $derived.by(() => {
		// They lie on the ground of the scene, which itself is read out of reach of the runes.
		this.scene;
		const naming = this.naming;
		const named = naming && 'candidates' in naming ? naming.candidates[naming.chosen] : undefined;
		const chosen = named ?? this.selectedFound;
		const road = this.selectedRouteId;
		const pointed = this.#pointedThing;
		const same = pointed !== undefined && this.isSelected(pointed);
		// A sea's reach being drawn shows as the round it would reach over.
		const drafted = this.reachDraft === undefined ? undefined : this.selectedReach;
		return [
			...this.zoneOutlines.filter(({ entityId }) => entityId !== this.selectedId),
			...(pointed && !same && !named ? [this.shown(pointed, false)] : []),
			...(drafted ? [this.reachShown(drafted)] : chosen ? [this.shown(chosen, true)] : []),
			...(road === undefined ? [] : [this.shownRoute(road, true)]),
		];
	});

	/**
	 * The labels of what is selected, each of a long line's: they are lit with its outline, and
	 * large enough to read at any magnification, where the overview leaves the name out too.
	 */
	readonly chosenLabels: readonly HeldLabel[] = $derived.by(() => {
		const id = this.selectedId ?? this.#selectedRoute?.entityId;
		if (id === undefined || this.#inHand.includes(id) || !this.showsSelected) return [];
		const own = ({ provenance }: LabelItem) => provenance[0] === id;
		const shown = this.shownLabels.filter(own);
		const labels = shown.length > 0 ? shown : (this.scene?.labels ?? []).filter(own);
		return labels.map((label) => (asSet(label) === label ? this.#readable(label) : label));
	});

	/** The selected name, while it is drawn larger than the map shows it. */
	#enlargedId = $derived.by(() => {
		const larger = this.chosenLabels.find((label) => !this.shownLabels.includes(label));
		return larger?.provenance[0];
	});

	/** A label large enough to read, whatever it names. */
	#readable(label: LabelItem): HeldLabel {
		return readable(label, this.faces, this.#nameStep);
	}

	/** The round a name on open water reaches over, as it is outlined while it is drawn. */
	private reachShown({ x, y, radiusM }: { x: number; y: number; radiusM: number }): ShownOutline {
		const ring = new Float64Array(REACH_DRAFT_SIDES * 2);
		for (let side = 0; side < REACH_DRAFT_SIDES; side++) {
			const turn = (side / REACH_DRAFT_SIDES) * FULL_TURN;
			const page = this.pageOf({
				x: x + Math.cos(turn) * radiusM,
				y: y + Math.sin(turn) * radiusM,
			});
			ring[side * 2] = page.x;
			ring[side * 2 + 1] = page.y;
		}
		return { rings: [ring], lines: [], chosen: true };
	}

	/** Finds the outline of what is selected again: it, the map or the magnification changed. */
	async outlineSelected(): Promise<void> {
		const entity = this.entity(this.selectedId);
		if (!entity || this.isUnplaced(entity)) {
			this.selectedFound = undefined;
			return;
		}
		const { x, y } = this.standing(entity);
		if (isPiece(entity.type)) {
			this.selectedFound = this.foundPiece(entity.id);
			return;
		}
		if (isPoint(entity.type)) {
			// A settlement or a site is found where it stands: the engine has no more to say of it.
			const classId = this.#pointById.get(entity.id)?.classId;
			this.selectedFound =
				classId === undefined
					? undefined
					: {
							thing: { type: entity.type, classId },
							x,
							y,
							entityId: entity.id,
							rings: [],
							lines: [],
						};
			return;
		}
		const found = await this.#engine.pick(this.world.summary.id, x, y, this.pointing(entity.type));
		if (this.selectedId !== entity.id) return;
		// Several names may hold on to one thing a seed finds; a zone is found by its own alone.
		const another = isSeeded(entity.type) ? found[0] : undefined;
		this.selectedFound = found.find(({ entityId }) => entityId === entity.id) ?? another;
	}

	/** Whether the tool that paints zones is in hand: every zone is then outlined. */
	get paintsZones(): boolean {
		return toolById(this.#tool).paints?.layer === 'zone';
	}

	/**
	 * Finds every zone's outline again, for as long as the tool that paints zones is in hand:
	 * that tool was taken up or put down, or the map or the magnification changed.
	 */
	async outlineZones(): Promise<void> {
		if (!this.paintsZones) {
			this.zoneOutlines = NO_ZONE_OUTLINES;
			return;
		}
		const found = await this.#engine.zones(this.world.summary.id, this.outlineStepM);
		if (!this.paintsZones) return;
		this.zoneOutlines = found.flatMap((zone) =>
			zone.entityId === undefined
				? []
				: [{ ...this.shown(zone, false), resting: true, entityId: zone.entityId }],
		);
	}

	select(id: string | undefined): void {
		this.#asked += 1;
		// What a tool does to the thing selected is chosen for that thing: another starts afresh.
		if (id !== this.selectedId) {
			this.#zoneMode = 'new';
			if (POLITY_MODES.find(({ id: mode }) => mode === this.#polityMode)?.needsSelected) {
				this.#polityMode = 'new';
			}
		}
		this.selectedId = id;
		this.selectedRouteId = undefined;
		this.naming = undefined;
		this.#founding = undefined;
		if (id === undefined) this.selectedFound = undefined;
		else this.#followSelected(id);
	}

	/**
	 * Open Details follow what is selected: another named thing's are shown in their place. A stage with no
	 * outline has room for the world's alone, which close so that the thing can be seen.
	 */
	#followSelected(id: string): void {
		if (this.detailsId === undefined || id === this.detailsId) return;
		if (stageById(this.#stage).outline) this.openDetails(id);
		else this.closeDetails();
	}

	/** The part of the page the canvas shows beside an open panel. */
	get pageShown(): Bounds {
		return this.#pageWithin(0, this.view);
	}

	/** The part it shows, or will once a flight under way has landed, less a margin: what lies inside is in view. */
	private get pageInView(): Bounds {
		return this.#pageWithin(REVEAL_MARGIN_PX, this.#camera.target);
	}

	#pageWithin(marginPx: number, view: View): Bounds {
		const { widthPx, heightPx } = clearOf(this.viewport);
		const margin = Math.min(marginPx, widthPx / 2, heightPx / 2);
		const from = screenToWorld({ x: margin, y: margin }, view, this.bounds, this.viewport);
		const to = screenToWorld(
			{ x: widthPx - margin, y: heightPx - margin },
			view,
			this.bounds,
			this.viewport,
		);
		return { minX: from.x, minY: from.y, maxX: to.x, maxY: to.y };
	}

	/**
	 * Takes the map to another view (PLAN D163). It flies there, so that where it goes can be followed, or
	 * is there at once for someone who prefers less motion. Setting `view` ends the flight.
	 */
	private flyTo(goal: View): void {
		const acrossM = this.viewport.widthPx / fitPixelsPerMeter(this.bounds, this.viewport);
		void this.#camera.set(goal, {
			duration: this.longestFlightMs() * shareOfLongest(flightBetween(this.view, goal, acrossM)),
			easing: sineInOut,
			interpolate: (from) => flightBetween(from, goal, acrossM).at,
		});
	}

	/** The map was pressed: a flight ends where it is, and what was found is pointed out no longer. */
	mapPressed(): void {
		if (this.flying) this.view = this.#camera.current;
		this.#foundId = undefined;
		this.mapTouched();
	}

	/** Whether something was looked up and nobody has reached for the map since. */
	#lookedUp = $state(false);
	/**
	 * Whether the bar over what is selected keeps away. It would hide what lies round a thing just looked
	 * up, and could not be pressed while the map flies.
	 */
	get barsWait(): boolean {
		return this.flying || this.#lookedUp;
	}

	/** The pointer moved over the map, or a key was pressed on it. */
	mapTouched(): void {
		this.#lookedUp = false;
	}

	/** Selects what a name names and takes the map to it, to be looked at. */
	lookUp(id: string): void {
		this.centerNamed(id);
		this.#lookedUp = true;
	}

	/** Puts a point of the page in the middle of the canvas beside an open panel, as close as the map is now. */
	private centerOn(page: Point): void {
		const { magnification } = this.#camera.target;
		this.flyTo(viewAbout(page, magnification, this.bounds, this.viewport));
	}

	/** Moves the map no farther than brings a point of the page into view. */
	private bringIntoView(page: Point): void {
		const { minX, minY, maxX, maxY } = this.pageInView;
		const byX = page.x - Math.min(maxX, Math.max(minX, page.x));
		const byY = page.y - Math.min(maxY, Math.max(minY, page.y));
		if (byX === 0 && byY === 0) return;
		const { target } = this.#camera;
		this.flyTo(
			clampToBounds(
				{ ...target, centerX: target.centerX + byX, centerY: target.centerY + byY },
				this.bounds,
			),
		);
	}

	/** Takes the map to where it shows something best (`viewOfSubject`): all of it, with the names nearest to it. */
	private showBest(subject: Subject, exceptId?: string): void {
		const names = this.entities.flatMap((entity) =>
			entity.id === exceptId || this.isUnplaced(entity) || this.isOutsideWorld(entity)
				? []
				: [this.pageOf(this.standing(entity))],
		);
		this.flyTo(viewOfSubject(subject, names, this.bounds, this.viewport));
	}

	/**
	 * Brings where the name being typed is typed into view: over its label, where the map sets
	 * one, which may lie far from where the name holds on.
	 */
	private showNaming(): void {
		const label = this.renamedLabel;
		const ground = this.namingAt;
		const page = label ? this.labelPage(label) : ground && this.pageOf(ground);
		if (page) this.bringIntoView(page);
	}

	/** Selects a name and brings it into view. */
	reveal(id: string): void {
		const entity = this.entity(id);
		if (!entity) return;
		this.select(id);
		const page = this.pageOf(this.standing(entity));
		if (!contains(this.pageInView, page)) this.centerOn(page);
	}

	/**
	 * Selects what a name names and takes the map to it, as finding a name does: a place by its mark, and
	 * anything else by all the ground or the line it covers.
	 */
	centerNamed(id: string): void {
		const entity = this.entity(id);
		if (!entity) return;
		const road = isLine(entity.type) ? this.routeNamed(id) : undefined;
		if (road) {
			this.centerRoute(road.id);
			return;
		}
		this.select(id);
		this.#foundId = id;
		const covers = this.places.get(id)?.covers;
		if (covers) {
			this.showBest({ covers: withinBounds(covers, this.bounds) }, id);
			return;
		}
		const namePt = this.sceneStyle.labels.points[this.kindOf(entity).classId ?? '']?.sizePt;
		const at = this.pieces.footAt(id) ?? this.pageOf(this.standing(entity));
		this.showBest({ covers: boundsAt(at), ...(namePt ? { namePt } : {}) }, id);
	}

	/**
	 * A click on the map while pointing names things. A thing with a name is selected; one
	 * without gets a name to type. A click on what is selected, where that is uppermost or where
	 * the last click was, goes to what lies under it, once a double click could no longer come;
	 * anywhere else the uppermost thing there is meant.
	 */
	async clickAt(page: Point): Promise<void> {
		const asked = ++this.#asked;
		const found = await this.find(page);
		if (asked !== this.#asked) return;
		if (this.placingId) {
			this.place(found);
			return;
		}
		const last = this.#lastClick;
		const again =
			last !== undefined &&
			Math.hypot(page.x - last.x, page.y - last.y) <= CLICK_SLOP_PX / this.pixelsPerMeter;
		this.#lastClick = page;
		const selected = found.findIndex((each) => this.isSelected(each));
		if (selected < 0 || (selected > 0 && !again) || found.length < 2) {
			this.take(found, 0);
			return;
		}
		await new Promise((resolve) => setTimeout(resolve, DOUBLE_CLICK_MS));
		if (asked !== this.#asked || asked === this.#doubled) return;
		this.take(found, selected + 1 < found.length ? selected + 1 : 0);
	}

	/** Selects one of the things found at a point, or types a name for it where it has none. */
	private take(found: readonly FoundHere[], from: number): void {
		const top = found[from];
		if (top?.routeId !== undefined) {
			this.selectRoute(top.routeId);
			return;
		}
		if (!top || top.entityId) {
			this.select(top?.entityId);
			return;
		}
		this.select(undefined);
		this.naming = { candidates: found.slice(from).filter(isNameable), chosen: 0 };
	}

	/** Types a name for another of the unnamed things found where the click was. */
	chooseCandidate(index: number): void {
		const naming = this.naming;
		if (naming && 'candidates' in naming && naming.candidates[index]) {
			this.naming = { ...naming, chosen: index };
		}
	}

	/**
	 * Starts typing a name for the uppermost thing at a point of the page: another for a road
	 * or a named thing, which a double click on its ground reaches even where its name is too
	 * small to draw; a first one for a thing with none, as a click does.
	 */
	async renameAt(page: Point): Promise<void> {
		if (!this.canEdit) return;
		const asked = ++this.#asked;
		const found = await this.find(page);
		if (asked !== this.#asked) return;
		const top = found[0];
		if (top?.routeId !== undefined) this.renameRoute(top.routeId);
		else if (top?.entityId !== undefined) this.rename(top.entityId);
		else this.take(found, 0);
	}

	/**
	 * Starts typing another name for a named thing: the selected one, unless one is given. A
	 * road's name is typed as the road's, and a selected road with none is named.
	 */
	rename(id = this.selectedId): void {
		if (id === undefined && this.selectedRouteId !== undefined) {
			this.renameRoute(this.selectedRouteId);
			return;
		}
		const entity = this.entity(id);
		if (!entity || !this.canEdit) return;
		if (isLine(entity.type)) {
			const road = this.routeNamed(entity.id);
			if (road) this.renameRoute(road.id);
			return;
		}
		this.select(entity.id);
		this.naming = { entityId: entity.id };
		this.showNaming();
	}

	/** Starts typing a road's name: another, where it has one; its first, where it has none. */
	renameRoute(routeId: string): void {
		const route = this.#routeById.get(routeId);
		if (!route || !this.canEdit) return;
		this.selectRoute(routeId);
		const { entityId } = route;
		this.naming =
			entityId !== undefined && this.entity(entityId) ? { entityId } : { route: routeId };
		this.showNaming();
	}

	/** The road a name names, by the name's entity's id. */
	private routeNamed(entityId: string): RouteFeature | undefined {
		return this.routes.find((route) => route.entityId === entityId);
	}

	/**
	 * Where on the ground a road's name is typed: where its name is set, where it is; else the
	 * middle of the way the latest scene drew, or of its stroke before one has.
	 */
	private roadNameAt(route: RouteFeature): Point {
		const label = this.scene?.labels?.find(
			({ provenance }) => route.entityId !== undefined && provenance[0] === route.entityId,
		);
		if (label) return { x: label.x, y: label.y };
		const drawn = this.#drawnRoutes.find((each) => each.id === route.id);
		const halfway = drawn && middleOn(drawn);
		if (halfway) return halfway.ground;
		const middle = Math.floor(route.path.length / 4) * 2;
		return { x: route.path[middle] ?? 0, y: route.path[middle + 1] ?? 0 };
	}

	/** Where on the ground the name being typed belongs. */
	get namingAt(): Point | undefined {
		const naming = this.naming;
		if (!naming) return undefined;
		if ('ground' in naming) return naming.ground.at;
		if ('point' in naming) return naming.point.stand;
		if ('piece' in naming) return naming.piece.at;
		if ('candidates' in naming) return naming.candidates[naming.chosen];
		if ('route' in naming) {
			const route = this.#routeById.get(naming.route);
			return route && this.roadNameAt(route);
		}
		const road = this.routeNamed(naming.entityId);
		if (road) return this.roadNameAt(road);
		const entity = this.entity(naming.entityId);
		return entity && this.standing(entity);
	}

	/** Where on the page a piece's name is typed, for a name that is a piece's: under its foot, where it is read. */
	get namingPage(): Point | undefined {
		const naming = this.naming;
		if (!naming) return undefined;
		if ('piece' in naming) {
			return this.pieces.nameAt(naming.piece.classId, this.pageOf(naming.piece.at));
		}
		if (!('entityId' in naming)) return undefined;
		const foot = this.pieces.footAt(naming.entityId);
		const classId = this.pieces.found(naming.entityId)?.classId;
		return foot && classId ? this.pieces.nameAt(classId, foot, naming.entityId) : undefined;
	}

	cancelNaming(): void {
		this.naming = undefined;
		this.#founding = undefined;
	}

	/**
	 * Gives the name typed, as one undo step; nothing typed gives none. Ground painted for a
	 * zone becomes the zone with its name. It goes on waiting while nothing is typed, and while
	 * a stroke that joins it is drawn: only giving the name up lets it go.
	 */
	commitName(text: string): void {
		const naming = this.naming;
		const name = text.trim();
		if (!naming || ('ground' in naming && (name.length === 0 || this.#joining))) return;
		// A settlement put on the map waits for its name likewise: a click elsewhere, with
		// nothing typed, puts it there instead.
		if (('point' in naming || 'piece' in naming) && name.length === 0) return;
		this.naming = undefined;
		if (!this.canEdit) return;
		if ('entityId' in naming) {
			if (name.length > 0) {
				renameEntity(this.world.session, { id: naming.entityId, name });
				return;
			}
			// A road needs no name: typing none takes its name off, and the road stays.
			const entity = this.entity(naming.entityId);
			if (entity && isLine(entity.type)) removeEntity(this.world.session, entity.id);
			return;
		}
		if (name.length === 0) return;
		if ('route' in naming) {
			nameRoute(this.world.session, {
				featureId: naming.route,
				entityId: `e_${crypto.randomUUID()}`,
				name,
			});
			return;
		}
		if ('ground' in naming) {
			this.nameGround(naming.ground, name);
			return;
		}
		if ('point' in naming) {
			this.namePoint(naming.point, name);
			return;
		}
		if ('piece' in naming) {
			this.pieces.name(naming.piece, name);
			this.selectedId = naming.piece.entityId;
			return;
		}
		const chosen = naming.candidates[naming.chosen];
		// Only what a seed finds is named by pointing: a zone has its name from the start.
		if (!chosen || !isSeeded(chosen.thing.type)) return;
		const id = `e_${crypto.randomUUID()}`;
		nameThing(this.world.session, {
			id,
			type: chosen.thing.type,
			seed: { x: chosen.x, y: chosen.y },
			name,
		});
		this.selectedId = id;
	}

	/**
	 * Makes a zone or a polity of ground that waited for its name: the ground and the name,
	 * one undo step.
	 */
	private nameGround({ kind, entityId, strokes, trail, at }: WaitingGround, name: string): void {
		const classId = (kind === 'zone' ? this.zoneClass : this.polityClass)?.id;
		if (classId === undefined) return;
		const now = Date.now();
		if (kind === 'zone') {
			const featureId = `f_${crypto.randomUUID()}`;
			paintZone(this.world.session, { entityId, featureId, classId, name, strokes, now });
		} else {
			const color = this.nextRealmColor;
			paintPolity(this.world.session, { entityId, classId, name, color, strokes, now });
		}
		this.trail.hold(trail, this.revision);
		// The name stands where it was typed from the start: the engine will say the same point,
		// having worked it out the same way.
		this.placeAhead({ id: entityId, ...at, thing: { type: kind, classId } });
		this.selectedId = entityId;
	}

	/** Makes a settlement or a site of one that waited for its name: its place and its name, one undo step. */
	private namePoint(point: WaitingPoint, name: string): void {
		const { entityId, kind, classId, at, on } = point;
		placePoint(this.world.session, {
			entityId,
			featureId: `f_${crypto.randomUUID()}`,
			kind,
			classId,
			name,
			at,
			...(on ? { anchor: on } : {}),
		});
		this.settle(point, { type: kind, classId });
		this.selectedId = entityId;
	}

	/**
	 * Keeps a mark just put or moved in view where it will stand, and its name with it, until
	 * the map shows it: the engine will say the same place, having worked it out the same way.
	 */
	private settle(ghost: PointGhost & { entityId: string }, thing: Placement['thing']): void {
		const { entityId, stand, on } = ghost;
		this.placeAhead({
			id: entityId,
			...stand,
			...(thing ? { thing } : {}),
			...(on ? { on } : {}),
		});
		this.#settling = [
			...this.#settling.filter(({ ghost: other }) => other.moving !== entityId),
			{ ghost: { ...ghost, moving: entityId }, revision: this.revision },
		];
	}

	/**
	 * Stands a name where the map will stand it, ahead of the map: the change that put it there
	 * has just been made, and every scene of the world before that leaves it standing.
	 */
	private placeAhead(placed: Placement): void {
		this.places = new Map(this.places).set(placed.id, placed);
		this.#placedAhead.push({ placed, revision: this.revision });
	}

	/** A point of the ground as the document keeps one: in whole coordinate units. */
	private onGrid({ x, y }: Point): Point {
		const { quantumM } = this.frame;
		return { x: Math.round(x / quantumM) * quantumM, y: Math.round(y / quantumM) * quantumM };
	}

	/**
	 * Where a settlement or a site of a class would be put by a click at a point of the page:
	 * on the river or the shore the click is near, unless it is put `free`, exactly where it
	 * was clicked. Nothing beyond the world's edge.
	 */
	private async ghostAt(
		page: Point,
		free: boolean,
		classId: string,
		moving?: string,
	): Promise<PointGhost | undefined> {
		const at = this.onGrid(this.groundPoint(page));
		if (!contains(this.bounds, at)) return undefined;
		const reachM = POINT_SNAP_REACH_PX / this.pixelsPerMeter;
		const standing: Standing = free
			? at
			: await this.#engine.stand(this.world.summary.id, at, reachM);
		return {
			classId,
			at,
			stand: { x: standing.x, y: standing.y },
			...(standing.on ? { on: standing.on } : {}),
			...(moving ? { moving } : {}),
		};
	}

	/**
	 * Shows where a click of the point tool would put a settlement or a site, or where the one
	 * being moved would go, for as long as the pointer rests there; no point shows nothing.
	 * Over a mark already on the map nothing would be put: a click there selects it. One
	 * question is out at a time, and the newest point asked wins.
	 */
	aimPoint(page: Point | undefined, free = false): void {
		this.#ghostWanted = page && { page, free };
		if (!page) this.pointGhost = undefined;
		else if (!this.#ghosting) void this.aim();
	}

	private async aim(): Promise<void> {
		this.#ghosting = true;
		try {
			let asked: { page: Point; free: boolean } | undefined;
			while (this.#ghostWanted && this.#ghostWanted !== asked) {
				asked = this.#ghostWanted;
				const moving = this.#pointById.get(this.movingId ?? '');
				const classId = moving?.classId ?? this.pointClass?.id;
				const over = moving ? undefined : this.markAt(asked.page);
				const ghost =
					!this.canEdit || classId === undefined || over
						? undefined
						: await this.ghostAt(asked.page, asked.free, classId, moving?.id);
				if (this.#ghostWanted === asked) {
					this.pointGhost = ghost;
					// A mark the pointer is over says its name, as one pointed at does.
					const found = this.foundMark(over);
					this.pointed = found && { page: asked.page, found: [found] };
				}
			}
		} finally {
			this.#ghosting = false;
		}
	}

	/**
	 * A click of the point tool. On a mark already on the map it selects that settlement or
	 * site. Elsewhere it puts one of the class chosen, which waits there for its name: another
	 * click before the name is given puts it at that click instead.
	 */
	async putPointAt(page: Point, free = false): Promise<void> {
		const asked = ++this.#asked;
		const over = this.foundMark(this.markAt(page));
		if (over) {
			this.select(over.entityId);
			return;
		}
		const chosen = this.pointClass;
		if (!chosen || !this.canEdit) return;
		const ghost = await this.ghostAt(page, free, chosen.id);
		// Whatever was asked for meanwhile wins: a later click, or the name a double click types.
		if (!ghost || asked !== this.#asked) return;
		const waiting = this.naming && 'point' in this.naming ? this.naming.point : undefined;
		const entityId = waiting?.entityId ?? `e_${crypto.randomUUID()}`;
		this.select(undefined);
		this.naming = { point: { ...ghost, entityId, kind: chosen.kind } };
	}

	/**
	 * A click of the piece tool. On a piece already there it selects it. Elsewhere it puts down one
	 * of the class chosen, which waits there for its name: another click before the name is given
	 * puts it at that click instead.
	 */
	putPieceAt(page: Point): void {
		this.#asked += 1;
		const over = this.pieces.at(page);
		if (over !== undefined) {
			this.select(over);
			return;
		}
		const waiting = this.naming && 'piece' in this.naming ? this.naming.piece : undefined;
		const put = this.pieces.putAt(page, waiting?.entityId);
		if (!put) return;
		const allegiance = waiting ? waiting.allegiance : put.allegiance;
		const { allegiance: _, ...piece } = put;
		this.select(undefined);
		this.naming = { piece: { ...piece, ...(allegiance ? { allegiance } : {}) } };
	}

	/** Picks a piece up, selected, to be carried and put down elsewhere. */
	pickUpPiece(id: string): boolean {
		if (!this.pieces.pickUp(id)) return false;
		this.select(id);
		return true;
	}

	/** Takes up a settlement or a site to move it: it follows the pointer until it is let go. */
	startMoving(id: string): void {
		const entity = this.entity(id);
		if (!entity || !isPoint(entity.type) || !this.canEdit) return;
		this.select(id);
		this.movingId = id;
		this.world.room?.hold({ id, ...this.standing(entity) });
	}

	/**
	 * Lets go of the settlement or site being moved at a point of the page: it is put there, on
	 * the river or the shore it is let go near unless it is put `free`. One undo step.
	 */
	async dropMoving(page: Point, free = false): Promise<void> {
		const moving = this.#pointById.get(this.movingId ?? '');
		this.movingId = undefined;
		this.world.room?.hold(undefined);
		this.aimPoint(undefined);
		if (!moving || !this.canEdit) return;
		const ghost = await this.ghostAt(page, free, moving.classId, moving.id);
		if (!ghost) return;
		movePoint(this.world.session, {
			entityId: moving.id,
			at: ghost.at,
			...(ghost.on ? { anchor: ghost.on } : {}),
		});
		this.settle({ ...ghost, entityId: moving.id }, { type: moving.kind, classId: moving.classId });
	}

	cancelMoving(): void {
		if (this.movingId !== undefined) this.world.room?.hold(undefined);
		this.movingId = undefined;
		this.aimPoint(undefined);
	}

	/**
	 * Whether a type of name is taken in hand and put elsewhere by its label: a settlement's or
	 * a site's round its mark, a river's or a road's along its line. An area's name is pointed
	 * elsewhere instead, and a zone's or a polity's put elsewhere on its ground.
	 */
	takesInHand(type: NamedType): boolean {
		return isPoint(type) || type === 'watercourse' || isLine(type);
	}

	/** Takes a name in hand to put it elsewhere: its label follows where it is taken until let go. */
	takeName(id: string): void {
		const entity = this.entity(id);
		if (!entity || !this.canEdit || !this.takesInHand(entity.type)) return;
		// A road is selected as a road: its name goes with it.
		const road = isLine(entity.type) ? this.routeNamed(id) : undefined;
		if (road) this.selectRoute(road.id);
		else this.select(id);
		this.nameHold = { id };
	}

	/**
	 * The name the bar over a selected name acts on: the selected name, or the selected road's.
	 * None but with Select in hand in Places where the world is edited, and none while a name
	 * is typed, taken in hand or pointed elsewhere, or a settlement moved.
	 */
	get barName(): NamedEntity | undefined {
		if (!this.#barsShown) return undefined;
		return this.entity(this.selectedId ?? this.#selectedRoute?.entityId);
	}

	/** The selected road with no name, which the road's bar acts on: as `barName`, for a road that has none. */
	get barRoute(): string | undefined {
		if (!this.#barsShown || this.selectedId !== undefined) return undefined;
		const road = this.#selectedRoute;
		return road && this.entity(road.entityId) === undefined ? road.id : undefined;
	}

	/**
	 * Where a road is drawn about its middle on the canvas, in pixels: the middle across, and the
	 * highest and lowest its line runs within `reachPx` of it, so a bar set over it leaves the line clear.
	 */
	routeBarAt(id: string, reachPx: number): { x: number; top: number; bottom: number } | undefined {
		const route = this.#routeById.get(id);
		if (!route) return undefined;
		const middle = worldToScreen(this.routeMiddle(route), this.view, this.bounds, this.viewport);
		let top = middle.y;
		let bottom = middle.y;
		const drawn = this.#drawnRoutes.find((each) => each.id === id);
		for (const { page } of drawn?.runs ?? []) {
			for (let k = 0; k + 1 < page.length; k += 2) {
				const at = worldToScreen(
					{ x: page[k] ?? 0, y: page[k + 1] ?? 0 },
					this.view,
					this.bounds,
					this.viewport,
				);
				if (Math.abs(at.x - middle.x) > reachPx) continue;
				top = Math.min(top, at.y);
				bottom = Math.max(bottom, at.y);
			}
		}
		return { x: middle.x, top, bottom };
	}

	/** Whether what is selected may show its bar: with Select in hand in Places, while nothing else is under way. */
	get #barsShown(): boolean {
		if (this.stage !== 'places' || this.#tool !== 'select' || !this.canEdit) return false;
		// Open Details lie over the middle of the map, and would cut a bar in two.
		if (this.detailsId !== undefined) return false;
		if (this.pieces.carriedId !== undefined) return false;
		return !(this.naming || this.nameHold || this.movingId || this.placingId);
	}

	get #selectedRoute(): RouteFeature | undefined {
		return this.selectedRouteId === undefined
			? undefined
			: this.#routeById.get(this.selectedRouteId);
	}

	/** Types another name for what the bar acts on, or a first one for a road without a name: its key's action. */
	renameBar(): void {
		if (this.barRoute !== undefined) this.renameRoute(this.barRoute);
		else if (this.barName) this.rename(this.barName.id);
	}

	/** Hides the name the bar acts on, or shows it again: its key's action. */
	toggleBarName(): void {
		const name = this.barName;
		if (name) this.hideName(name.id, this.labels[name.id]?.hidden !== true);
	}

	/**
	 * Sets what the bar acts on a step larger (1), smaller (-1) or back to its own size (0): its
	 * keys' action, on the selected peak or the bar's name.
	 */
	resizeBar(step: 1 | -1 | 0): void {
		if (this.barPeak) {
			this.peaks.resize(step);
			return;
		}
		const name = this.barName;
		if (name) this.resizeName(name.id, step);
	}

	/** Lets what the bar acts on be as it would by itself: its key's action. */
	resetBar(): void {
		if (this.barPeak) {
			this.peaks.reset();
			return;
		}
		const name = this.barName;
		if (name) this.placeByItself(name.id);
	}

	/** The selected peak the bar over it acts on: with the Peak tool in hand, where the world is edited, while none is dragged. */
	get barPeak(): Summit | undefined {
		if (this.#tool !== 'peak' || !this.canEdit || this.peaks.draggedTo) return undefined;
		return this.peaks.selected;
	}

	/** Makes the selected peak a volcano, or a peak again: its key's action. */
	toggleBarShape(): void {
		if (this.barPeak) this.peaks.toggleVolcano();
	}

	/**
	 * Where on the canvas the bar over a name stands, in pixels: the middle across, and the top
	 * and bottom of its label where the map sets one, else of where it stands. The mark of a place, and a
	 * lake or an island small enough to be hidden by the bar, lie between the two as well.
	 */
	nameBarAt(entity: NamedEntity): { x: number; top: number; bottom: number } {
		const piece = this.pieces.extentOf(entity.id);
		if (piece) {
			const at = (y: number) =>
				worldToScreen({ x: piece.x, y }, this.view, this.bounds, this.viewport);
			return { x: at(piece.top).x, top: at(piece.top).y, bottom: at(piece.bottom).y };
		}
		const own = nameLabelId(entity.id);
		const label =
			this.chosenLabels.find(({ id }) => id === own) ??
			this.nameLabel(entity.id) ??
			(this.crowded?.id === entity.id ? this.crowdedLabels[0] : undefined);
		if (label) {
			const box = this.#labelBox(label);
			// Clear of the realm's flag as well, on whichever side of the name it stands.
			const flag = this.overviewShown
				? this.overviewFlags.find(({ id }) => id === entity.id)?.box
				: undefined;
			const clearOfAll = [box, flag, this.#smallBox(entity)].filter((each) => each !== undefined);
			const x = (box.minX + box.maxX) * HALF;
			const top = this.onCanvas({ x, y: Math.min(...clearOfAll.map(({ minY }) => minY)) });
			const bottom = this.onCanvas({ x, y: Math.max(...clearOfAll.map(({ maxY }) => maxY)) });
			return { x: top.x, top: top.y, bottom: bottom.y };
		}
		const at = this.screenOf(this.standing(entity));
		const reachPx = (this.tagOffsetM(entity) ?? 0) * this.pixelsPerMeter;
		return { x: at.x, top: at.y - reachPx, bottom: at.y + reachPx };
	}

	/** The box round what a name names, on the page, where the bar over the name could hide it: a mark, a small area. */
	#smallBox(entity: NamedEntity): Bounds | undefined {
		const mark = this.markOf(entity.id);
		if (mark) {
			const { x, y } = this.markPage(mark);
			const reachM = markReachM(mark) + POINT_OUTLINE_GAP_PX / this.pixelsPerMeter;
			return { minX: x - reachM, minY: y - reachM, maxX: x + reachM, maxY: y + reachM };
		}
		const covers = this.places.get(entity.id)?.covers;
		const small = covers && (covers.maxY - covers.minY) * this.pixelsPerMeter <= NAME_BAR_CLEARS_PX;
		return small ? covers : undefined;
	}

	/**
	 * What letting a name place itself again would undo: where it was put by hand, or how far a
	 * name on open water was set to reach. Nothing for a name that is put neither way.
	 */
	resetOf(entity: NamedEntity): 'place' | 'reach' | undefined {
		if (entity.type === 'water-body' && this.selectedReach) return 'reach';
		return this.takesInHand(entity.type) || isPainted(entity.type) || isSeeded(entity.type)
			? 'place'
			: undefined;
	}

	/**
	 * Shows where the name in hand would stand if let go with the middle of what it covers at a
	 * point of the page: a mark's name in the place round the mark nearest, or `free`, right
	 * there; a line's name on its line, as near as the line lets it. One question is out at a
	 * time: each answer is shown as it comes, and the newest point is asked about next.
	 */
	async aimName(page: Point, free = false): Promise<void> {
		const holding = this.nameHold;
		if (!holding || holding.settlesAt !== undefined) return;
		this.#holdWanted = { page, free };
		if (!this.#holdAsking) await this.askHold();
	}

	private async askHold(): Promise<void> {
		this.#holdAsking = true;
		try {
			let asked: { page: Point; free: boolean } | undefined;
			while (this.#holdWanted && this.#holdWanted !== asked) {
				const holding = this.nameHold;
				if (!holding || holding.settlesAt !== undefined) return;
				asked = this.#holdWanted;
				const turn = this.#holdAsked;
				const taken = { id: holding.id, x: asked.page.x, y: asked.page.y, free: asked.free };
				const hold = await this.#engine.holdName(this.world.summary.id, taken);
				if (turn === this.#holdAsked && this.nameHold === holding) {
					this.nameHold = { id: holding.id, ...(hold ? { hold } : {}) };
				}
			}
		} finally {
			this.#holdAsking = false;
		}
	}

	/**
	 * Lets go of the name in hand at a point of the page: it is put where it was shown, one undo
	 * step, and stays shown there until the map shows it so.
	 */
	async dropName(page: Point, free = false): Promise<void> {
		const holding = this.nameHold;
		if (!holding || holding.settlesAt !== undefined) return;
		const asked = ++this.#holdAsked;
		this.#holdWanted = undefined;
		const taken = { id: holding.id, x: page.x, y: page.y, free };
		const hold = await this.#engine.holdName(this.world.summary.id, taken);
		if (asked !== this.#holdAsked || this.nameHold?.id !== holding.id) return;
		const entity = this.entity(holding.id);
		if (!hold || !entity || !this.canEdit) {
			this.nameHold = undefined;
			return;
		}
		const { held } = hold;
		if ('at' in held) setLabelPlacement(this.world.session, { id: entity.id, at: held.at });
		else setNameBeside(this.world.session, { id: entity.id, beside: held });
		// Put where it stood already, the map has nothing new to show.
		this.nameHold =
			this.revision > this.sceneRevision
				? { id: holding.id, hold, settlesAt: this.revision }
				: undefined;
	}

	/** Puts down the name in hand where it was: nothing changes. */
	cancelName(): void {
		this.#holdAsked += 1;
		this.#holdWanted = undefined;
		this.nameHold = undefined;
	}

	/** Labels drawn over the map that are not on it, or not yet: a name in hand, where it would stand. */
	get previewLabels(): readonly HeldLabel[] {
		return (this.nameHold?.hold?.labels ?? []).map((label) => this.#readable(label));
	}

	/**
	 * The labels of the bar's name while the map has no room for it, where it would stand put by
	 * hand: drawn faded, to be taken in hand and put there or elsewhere.
	 */
	readonly crowdedLabels: readonly HeldLabel[] = $derived.by(() => {
		const crowded = this.crowded;
		if (!crowded || crowded.id !== this.barName?.id) return [];
		return crowded.labels.map((label) => this.#readable(label));
	});

	/**
	 * Finds where the bar's name would stand put by hand, while the map has no room for it: a
	 * settlement's or a site's in its first place, a river's or a road's at the middle of its line.
	 */
	async findCrowded(): Promise<void> {
		const name = this.barName;
		const asked = ++this.#crowdedAsked;
		if (!name || !this.crowdedOut.has(name.id) || !this.takesInHand(name.type)) {
			this.crowded = undefined;
			return;
		}
		const hold = await this.#engine.crowdedName(this.world.summary.id, name.id);
		if (asked !== this.#crowdedAsked) return;
		this.crowded = hold ? { id: name.id, labels: hold.labels } : undefined;
	}

	/** What the world says of a name's label beside its style. */
	labelOf(id: string | undefined): LabelOverride | undefined {
		return id === undefined ? undefined : this.labels[id];
	}

	/** Hides a name's label, or shows it again: one undo step. The name and what it names stay. */
	hideName(id: string, hidden: boolean): void {
		if (!this.canEdit || !this.entity(id)) return;
		setLabelHidden(this.world.session, { id, hidden });
	}

	/** The share of its style's size a name is set at. */
	nameScale(id: string): number {
		return this.labels[id]?.sizeScale ?? 1;
	}

	/** Whether a name may be set larger or smaller: a piece's goes by the piece, and is one size for all. */
	sizesName(id: string): boolean {
		const entity = this.entity(id);
		return entity !== undefined && !isPiece(entity.type);
	}

	/**
	 * Sets a name a step larger (1) or smaller (-1), or back to its own size (0): one undo step;
	 * nothing past the largest or the smallest.
	 */
	resizeName(id: string, step: 1 | -1 | 0): void {
		if (!this.sizesName(id)) return;
		const scale = step === 0 ? 1 : nextScale(this.nameScale(id), step);
		if (scale === undefined || !this.canEdit || !this.entity(id)) return;
		setLabelSize(this.world.session, { id, scale });
	}

	/**
	 * Whether a name stands where it was put by hand: a mark's round it, a line's on it, a zone's
	 * or a polity's on its ground, an area's a seed holds anywhere but where its ground is
	 * roomiest; or a sea's name reaches as far as it was set to.
	 */
	isPlacedByHand(id: string): boolean {
		const entity = this.entity(id);
		if (!entity) return false;
		if (this.labels[id]?.held) return true;
		if (entity.type === 'zone') return this.zones.some((zone) => zone.id === id && zone.stand);
		if (entity.type === 'polity') {
			return this.polities.some((polity) => polity.id === id && polity.stand);
		}
		if (entity.type === 'water-body' && this.selectedReach) return entity.reachM !== undefined;
		const roomiest = this.roomiest;
		if (!isSeeded(entity.type) || roomiest?.id !== id) return false;
		const nearM = STANDING.withinMm * METERS_PER_MM;
		return Math.hypot(entity.x - roomiest.at.x, entity.y - roomiest.at.y) > nearM;
	}

	/**
	 * Lets a name place itself again: a mark's round it, a line's along it, a zone's or a
	 * polity's where its ground is roomiest; an area's a seed holds goes to stand there too; a
	 * sea's name reaches as far as it would by itself. One undo step.
	 */
	placeByItself(id: string): void {
		const entity = this.entity(id);
		if (!entity || !this.canEdit || !this.isPlacedByHand(id)) return;
		const { session } = this.world;
		const roomiest = this.roomiest?.id === id ? this.roomiest.at : undefined;
		if (isPoint(entity.type)) setNameBeside(session, { id, beside: null });
		else if (entity.type === 'water-body' && this.selectedReach) {
			setNameReach(session, { id, reachM: null });
		} else if (this.labels[id]?.held || isPainted(entity.type)) {
			setLabelPlacement(session, { id, at: null });
		} else if (roomiest) moveSeed(session, { id, seed: roomiest });
	}

	/** Finds again where the selected area's name would stand by itself: it or the map changed. */
	async findRoomiest(): Promise<void> {
		const entity = this.entity(this.selectedId);
		if (!entity || !isSeeded(entity.type) || entity.type === 'watercourse') {
			this.roomiest = undefined;
			return;
		}
		const at = await this.#engine.roomiest(this.world.summary.id, entity.id);
		if (this.selectedId !== entity.id) return;
		this.roomiest = at && { id: entity.id, at };
	}

	/** What the map as last derived holds that has no name and is large enough to ask for one. */
	unnamedThings(): Promise<Unnamed[]> {
		return this.#engine.unnamed(this.world.summary.id);
	}

	/**
	 * Centers the map on an unnamed thing and opens the field its name is typed in, as a click
	 * on it does. Nothing where the world may not be edited, or the thing has a name by now.
	 */
	async nameUnnamed({ thing, x, y }: Unnamed): Promise<void> {
		if (!this.canEdit) return;
		const asked = ++this.#asked;
		const found = await this.#engine.pick(this.world.summary.id, x, y, this.pointing(thing.type));
		if (asked !== this.#asked) return;
		const candidates = found.filter((each) => each.entityId === undefined && isNameable(each));
		const [first] = candidates;
		if (!first) return;
		this.select(undefined);
		this.naming = { candidates, chosen: 0 };
		this.showBest({
			covers: boundsRound([...first.rings, ...first.lines]) ?? boundsAt(this.pageOf({ x, y })),
		});
	}

	/**
	 * How far the selected name reaches over open water, about its seed, as its handle shows
	 * it: as far as the handle is being drawn, while it is. Nothing for any other name.
	 */
	get selectedReach(): { x: number; y: number; radiusM: number } | undefined {
		const reach = this.selectedFound?.reach;
		if (this.entity(this.selectedId)?.type !== 'water-body' || !reach) return undefined;
		const radiusM =
			this.reachDraft === undefined ? reach.radiusM : heldSeaReachM(this.reachDraft, METERS_PER_MM);
		return { ...reach, radiusM };
	}

	/** Sets how far the selected sea's name reaches: one undo step. */
	setReach(reachM: number): void {
		const id = this.selectedId;
		this.reachDraft = undefined;
		if (!id || !this.canEdit || this.entity(id)?.type !== 'water-body') return;
		setNameReach(this.world.session, { id, reachM: heldSeaReachM(reachM, METERS_PER_MM) });
	}

	/**
	 * The marks to draw over the map that are not on it, or not yet: what a click would put,
	 * what waits for its name, what is being moved, and what was put or moved a moment ago.
	 */
	get ghostMarks(): GhostMark[] {
		const waiting = this.naming && 'point' in this.naming ? [this.naming.point] : [];
		const settling = this.#settling
			.filter(({ revision }) => revision > this.sceneRevision)
			.map(({ ghost }) => ghost);
		const ghosts = [...settling, ...waiting, ...(this.pointGhost ? [this.pointGhost] : [])];
		return ghosts.map(({ classId, stand, on }) => ({
			...this.pageOf(stand),
			shapes: this.shapesOf(classId),
			snapped: on !== undefined,
		}));
	}

	/**
	 * How far the mark reaches that the name being typed is for, in world meters: the name is
	 * typed beside it. Nothing for a name that is typed where it stands.
	 */
	get namingBesideM(): number | undefined {
		const naming = this.naming;
		if (!naming) return undefined;
		if ('point' in naming) return markReachM({ shapes: this.shapesOf(naming.point.classId) });
		return 'entityId' in naming ? this.tagOffsetM(this.entity(naming.entityId)) : undefined;
	}

	/** How far beside where it stands a settlement's or a site's name is shown, in world meters; nothing for any other name. */
	tagOffsetM(entity: NamedEntity | undefined): number | undefined {
		if (!entity || !isPoint(entity.type)) return undefined;
		const classId = this.#pointById.get(entity.id)?.classId;
		return classId === undefined ? undefined : markReachM({ shapes: this.shapesOf(classId) });
	}

	/** Whether a stroke of the route tool is being drawn. */
	get drawingRoute(): boolean {
		return this.#routeStroke !== undefined;
	}

	/**
	 * How far the brush reaches from its middle, in world meters: the room a route drawn with it
	 * has to either side of its stroke, and how near a thing lies for an end to hold on to it.
	 */
	private get brushReachM(): number {
		return this.brush.paintPx / 2 / this.pixelsPerMeter;
	}

	/**
	 * What an end of a route drawn at a point of the page would hold on to: the settlement or
	 * the site whose mark the brush touches there, the nearest first; with none, the route whose
	 * line it touches, at the point of it nearest. `other` is what the route's other end holds
	 * on to: the two hold on to different things, or to one route in two places.
	 */
	private routeHoldAt(page: Point, other?: RouteHold): RouteHold | undefined {
		const reachM = this.brushReachM;
		let touched: { mark: MarkItem; awayM: number } | undefined;
		for (const mark of this.scene?.marks ?? []) {
			const entityId = mark.provenance[0] ?? '';
			if (!this.#pointById.has(entityId)) continue;
			if (other && 'point' in other.end && other.end.point === entityId) continue;
			const at = this.markPage(mark);
			const awayM = Math.hypot(page.x - at.x, page.y - at.y) - markReachM(mark);
			if (awayM <= reachM && (!touched || awayM < touched.awayM)) touched = { mark, awayM };
		}
		if (touched) {
			const { mark } = touched;
			return {
				end: { point: mark.provenance[0] ?? '' },
				at: { x: mark.x, y: mark.y },
				page: this.markPage(mark),
				reachM: markReachM(mark),
			};
		}
		let on = nearestOnRoutes(this.#joinableRoutes, page, reachM);
		// A route may be left and joined again farther on, but not where the brush still lies
		// on the point it left by: there another route is meant, if any.
		if (on && other && 'route' in other.end && other.end.route === on.id) {
			const apartM = Math.hypot(on.page.x - other.page.x, on.page.y - other.page.y);
			if (apartM <= reachM * 2) on = nearestOnRoutes(this.#joinableRoutes, page, reachM, on.id);
		}
		return on && { end: { route: on.id }, at: on.ground, page: on.page, reachM: 0 };
	}

	/**
	 * Says what a stroke of the route tool begun at a point of the page would begin on, or what
	 * the stroke being drawn would end on if it were let go there, for as long as the brush
	 * rests there; no point says nothing. A stroke drawn `free` holds on to nothing.
	 */
	aimRoute(page: Point | undefined, free = false): void {
		const able = page !== undefined && !free && this.canEdit && this.routeClass !== undefined;
		this.routeHold = able ? this.routeHoldAt(page, this.#routeStroke?.from) : undefined;
	}

	/**
	 * A stroke of the route tool begins at a point of the page, on what the brush touches there
	 * unless it is drawn `free`. Says whether one began: none does beyond the world's edge, or
	 * where the world is only viewed.
	 */
	beginRoute(page: Point, free = false): boolean {
		const chosen = this.routeClass;
		if (!chosen || !this.canEdit || !this.canPaintAt(page)) return false;
		const from = free ? undefined : this.routeHoldAt(page);
		this.#routeStroke = { classId: chosen.id, ground: [], page: [], ...(from ? { from } : {}) };
		this.extendRoute([page], free);
		return true;
	}

	/** The brush of the route being drawn has gone on through these points of the page. */
	extendRoute(pages: readonly Point[], free = false): void {
		const stroke = this.#routeStroke;
		const last = pages.at(-1);
		if (!stroke || !last) return;
		for (const page of pages) {
			const ground = this.groundPoint(page);
			stroke.ground.push(ground.x, ground.y);
			stroke.page.push({ x: page.x, y: page.y, pressure: MOUSE_PRESSURE });
		}
		this.trail.draw(this.routeBand(stroke.page));
		this.aimRoute(last, free);
	}

	/** The band the brush has taken so far: the room the route has to find its way in. */
	private routeBand(samples: readonly StrokeSample[]): Ring[] {
		// A route's stroke is a line however it turns back on itself: it encloses nothing.
		return strokeBand(samples, {
			diameterM: this.brush.paintPx / this.pixelsPerMeter,
			pressureSensitive: false,
		});
	}

	/**
	 * The stroke of the route tool was let go at a point of the page: the route is drawn, one
	 * undo step, to what the brush touches there unless it is let go `free`. Its band stays in
	 * view until the map shows the way it found.
	 */
	endRoute(page: Point, free = false): void {
		const before = this.#routeStroke?.page.at(-1);
		if (before && (before.x !== page.x || before.y !== page.y)) this.extendRoute([page], free);
		const stroke = this.#routeStroke;
		this.#routeStroke = undefined;
		this.routeHold = undefined;
		const from = this.stillThere(stroke?.from);
		const to = free || !stroke ? undefined : this.routeHoldAt(page, from);
		const path = stroke && this.canEdit ? this.routePath(stroke, from, to) : undefined;
		if (!stroke || !path || !this.hasGroundFor(stroke.classId, path)) {
			this.trail.cancel();
			return;
		}
		drawRoute(this.world.session, {
			featureId: `f_${crypto.randomUUID()}`,
			classId: stroke.classId,
			path,
			corridorM: this.brushReachM,
			...(from ? { from: from.end } : {}),
			...(to ? { to: to.end } : {}),
		});
		this.trail.release(this.revision);
	}

	/**
	 * Checks that a drawn route will be visible on the map. A class that runs over water is only
	 * drawn over water, so a stroke that crosses none is rejected with a notice.
	 */
	private hasGroundFor(classId: string, path: Float64Array): boolean {
		const cls = this.content.routes.classes.find(({ id }) => id === classId);
		if (!cls || !this.#ground || !this.style.routes[classId]?.onlyAfloat) return true;
		if (strokeCrossesWater(path, this.#ground)) return true;
		notify.info(withNoun(NO_WATER_FOR_A_ROUTE, cls.noun));
		return false;
	}

	/** What an end holds on to, while that is on the map: another hand may have taken it off since. */
	private stillThere(hold: RouteHold | undefined): RouteHold | undefined {
		if (!hold) return undefined;
		const there =
			'point' in hold.end
				? this.#pointById.has(hold.end.point)
				: this.#routeById.has(hold.end.route);
		return there ? hold : undefined;
	}

	/**
	 * The stroke a route is kept as: from where its first end holds on, through where the brush
	 * went, to where its last end holds on, inside the world, in no more points than say where
	 * it went. Nothing for a stroke whose ends come to lie in one place: that is no route.
	 */
	private routePath(
		stroke: RouteStroke,
		from: RouteHold | undefined,
		to: RouteHold | undefined,
	): Float64Array | undefined {
		const { minX, minY, maxX, maxY } = this.bounds;
		const drawn = [
			...(from ? [from.at.x, from.at.y] : []),
			...stroke.ground,
			...(to ? [to.at.x, to.at.y] : []),
		];
		const inside = Float64Array.from(drawn, (value, k) =>
			k % 2 === 0 ? Math.min(maxX, Math.max(minX, value)) : Math.min(maxY, Math.max(minY, value)),
		);
		let withinM = ROUTE_STROKE_WITHIN_PX / this.pixelsPerMeter;
		let path = thinnedStroke(inside, withinM);
		// A stroke of more points than a route may keep is thinned until it has few enough.
		while (path.length / 2 > MAX_PATH_POINTS) {
			withinM *= 2;
			path = thinnedStroke(path, withinM);
		}
		const apartM = Math.hypot(
			(path.at(-2) ?? 0) - (path[0] ?? 0),
			(path.at(-1) ?? 0) - (path[1] ?? 0),
		);
		return path.length >= 4 && apartM * this.pixelsPerMeter >= ROUTE_MIN_PX ? path : undefined;
	}

	/**
	 * Enter with the route tool in hand: begins a stroke where the keyboard's pointer is, or
	 * lets go there of the one being drawn.
	 */
	keyRoute(page: Point, free = false): void {
		if (this.#routeStroke) this.endRoute(page, free);
		else this.beginRoute(page, free);
	}

	/**
	 * The rings to draw round what the ends of a route hold on to: what the stroke being drawn
	 * began on, and what the brush touches now.
	 */
	get routeSnaps(): SnapRing[] {
		return [this.#routeStroke?.from, this.routeHold].flatMap((hold) => {
			if (!hold) return [];
			const gapPx = 'point' in hold.end ? SNAP_RING_GAP_PX : ROUTE_JOIN_RING_PX;
			return [{ ...hold.page, radiusM: hold.reachM + gapPx / this.pixelsPerMeter }];
		});
	}

	/** The selected road, if one is. */
	get selectedRoute(): RouteFeature | undefined {
		return this.selectedRouteId === undefined
			? undefined
			: this.#routeById.get(this.selectedRouteId);
	}

	/** The selected road's way as the map draws it: each stretch in sight, in order, as points on the ground. */
	get selectedWay(): Point[][] {
		const drawn = this.#drawnRoutes.find(({ id }) => id === this.selectedRouteId);
		return (drawn?.runs ?? []).map(({ ground }) =>
			Array.from({ length: ground.length / 2 }, (_, k) => ({
				x: ground[k * 2] ?? 0,
				y: ground[k * 2 + 1] ?? 0,
			})),
		);
	}

	/**
	 * The ground of the selected road's line under a point of the page, where a press that
	 * travels would put a bend: none with no road selected, or none to be changed here.
	 */
	bendAt(page: Point): Point | undefined {
		const id = this.selectedRouteId;
		if (id === undefined || !this.canEdit || !this.bends.roomForMore) return undefined;
		const selected = this.#drawnRoutes.filter((route) => route.id === id);
		return nearestOnRoutes(selected, page, POINT_REACH_PX / this.pixelsPerMeter)?.ground;
	}

	/** The route whose line a point of the page is on, the uppermost first, at the point of it nearest. */
	private routeAt(page: Point): OnRoute | undefined {
		return nearestOnRoutes(this.#drawnRoutes, page, POINT_REACH_PX / this.pixelsPerMeter);
	}

	/** A route as something found, where its line was met. */
	private foundRoute(on: OnRoute | undefined): FoundHere | undefined {
		const route = on && this.#routeById.get(on.id);
		if (!on || !route) return undefined;
		return {
			thing: { type: 'route', classId: route.classId },
			...on.ground,
			routeId: route.id,
			rings: [],
			lines: [],
		};
	}

	/** A route's line where it is drawn on the page, as an outline. */
	private shownRoute(id: string, chosen: boolean): ShownOutline {
		const drawn = this.#drawnRoutes.find((route) => route.id === id);
		return {
			rings: [],
			lines: drawn?.runs.map(({ page }) => page) ?? [],
			...(drawn ? { lineWidthM: drawn.widthM } : {}),
			chosen,
		};
	}

	/** Selects a route; none lets go of whatever is selected. */
	selectRoute(id: string | undefined): void {
		this.select(undefined);
		if (id === undefined || !this.#routeById.has(id)) return;
		this.selectedRouteId = id;
		// A road has Details where it has a name of its own.
		const named = this.routeListing(id)?.entityId;
		if (named !== undefined) this.#followSelected(named);
	}

	/** Selects a route and brings it into view. */
	revealRoute(id: string): void {
		const route = this.#routeById.get(id);
		if (!route) return;
		this.selectRoute(id);
		const drawn = this.#drawnRoutes.find((each) => each.id === id);
		if (drawn && showsWithin(drawn, this.pageInView)) return;
		this.centerOn(this.routeMiddle(route));
	}

	/** Selects a route and takes the map to all of its line. */
	centerRoute(id: string): void {
		const route = this.#routeById.get(id);
		if (!route) return;
		this.selectRoute(id);
		this.#foundId = id;
		const drawn = this.#drawnRoutes.find((each) => each.id === id);
		const covers = drawn?.bounds ?? boundsAt(this.routeMiddle(route));
		this.showBest({ covers }, route.entityId);
	}

	/** The middle of a route on the page, by its id: where the outline measures it from. */
	routeMiddleOf(id: string): Point | undefined {
		const route = this.#routeById.get(id);
		return route && this.routeMiddle(route);
	}

	/**
	 * The middle of a route on the page, as the map draws it; one the map does not draw, or not
	 * yet, by the middle of its stroke.
	 */
	private routeMiddle(route: RouteFeature): Point {
		const drawn = this.#drawnRoutes.find((each) => each.id === route.id);
		const middle = Math.floor(route.path.length / 4) * 2;
		const stroked = { x: route.path[middle] ?? 0, y: route.path[middle + 1] ?? 0 };
		return (drawn && middleOf(drawn)) ?? this.pageOf(stroked);
	}

	/** A route as it is listed and pointed at: what it runs between, what it is, and how long. */
	routeListing(id: string | undefined): RouteListing | undefined {
		const route = id === undefined ? undefined : this.#routeById.get(id);
		return route && this.listed(route);
	}

	/** Every route as it is listed, in the document's order. */
	get routeListings(): RouteListing[] {
		return this.routes.map((route) => this.listed(route));
	}

	private listed({ id, classId, entityId }: RouteFeature): RouteListing {
		const { label, noun } = this.routeClassOf(classId);
		const title = this.#routeTitles.get(id);
		const lengthM = this.#routeLengths.get(id);
		return {
			id,
			label,
			noun,
			named: entityId !== undefined && this.entity(entityId) !== undefined,
			...(entityId === undefined ? {} : { entityId }),
			...(title === undefined ? {} : { title }),
			...(lengthM === undefined ? {} : { lengthM }),
		};
	}

	/** What a route class is called, as a choice and in a sentence: the pack's own where it has none. */
	private routeClassOf(classId: string): { label: string; noun: string } {
		const { routes } = this.content;
		const cls = routes.classes.find((each) => each.id === classId);
		return { label: cls?.label ?? routes.label, noun: cls?.noun ?? routes.noun };
	}

	/** The class a route changes to, as the pack says: a road to a trail. None for one that stays what it is. */
	otherRouteClass(id: string): RouteClass | undefined {
		const { classes } = this.content.routes;
		const own = this.#routeById.get(id)?.classId;
		const to = classes.find((each) => each.id === own)?.changesTo;
		return classes.find((each) => each.id === to);
	}

	/** Changes a route into its other class, a road into a trail: one undo step. */
	changeRouteClass(id: string): void {
		const other = this.otherRouteClass(id);
		if (!other || !this.canEdit || !this.#routeById.has(id)) return;
		setRouteClass(this.world.session, { featureId: id, classId: other.id });
	}

	/** Changes a piece into one of another class: one undo step, and none for the class it is. */
	changePieceClass(id: string, classId: string): void {
		const entity = this.entity(id);
		if (entity && isPiece(entity.type)) this.saveDetails(id, { classId, fields: {} });
	}

	/** Gives a polity another of the style's colors. One undo step, and none for the color it has. */
	colorRealm(id: string, color: number): void {
		if (this.polities.some((polity) => polity.id === id))
			this.saveDetails(id, { color, fields: {} });
	}

	/**
	 * Gives a piece another color: a polity's, by having it belong to that polity, or a tone of its
	 * own, by having it belong to none. One undo step, and none for the color it has.
	 */
	colorPiece(id: string, to: { realm: string } | { tone: PieceTone }): void {
		const entity = this.entity(id);
		if (!entity || !isPiece(entity.type)) return;
		const { belongsBy } = this.content.pieces;
		if ('tone' in to) {
			this.saveDetails(id, { tone: to.tone, fields: { [belongsBy]: undefined } });
			return;
		}
		const realm = this.polities.some((polity) => polity.id === to.realm)
			? this.entity(to.realm)
			: undefined;
		if (!realm) return;
		this.saveDetails(id, { fields: { [belongsBy]: { entity: realm.id, name: realm.name } } });
	}

	/** Changes the type of what is selected, while its bar is showing: a road at once, a piece from a menu. */
	changeBarType(): void {
		if (!this.#barsShown) return;
		if (this.selectedRouteId !== undefined) this.changeRouteClass(this.selectedRouteId);
		else if (this.barName && isPiece(this.barName.type)) this.pieces.choosingClass = true;
	}

	/** Takes a route off the map: one undo step. Its bridges go with it, being nothing kept. */
	removeRoute(id: string): void {
		if (this.canEdit && this.#routeById.has(id)) removeRouteFeature(this.world.session, id);
	}

	/** Takes what is selected off the map: a route, or else a name. One undo step. */
	removeSelected(): void {
		if (this.#tool === 'peak') {
			this.peaks.remove();
			return;
		}
		if (this.selectedRouteId === undefined) this.removeName();
		else this.removeRoute(this.selectedRouteId);
	}

	/** Takes a name off the map: the selected one, unless one is given. One undo step. */
	removeName(id = this.selectedId): void {
		if (id && this.entity(id) && this.canEdit) removeEntity(this.world.session, id);
	}

	/**
	 * Starts pointing a name at another place: the next click on a thing of its type moves it
	 * there. A zone's name is put that way on its zone's own ground.
	 */
	startPlacing(id: string): void {
		const entity = this.entity(id);
		if (!entity || !this.canEdit) return;
		// A settlement or a site is its place: its name goes where it is moved.
		if (isPoint(entity.type)) {
			this.startMoving(id);
			return;
		}
		this.tool = 'select';
		this.select(id);
		this.placingId = id;
		this.pointAgain();
	}

	stopPlacing(): void {
		this.placingId = undefined;
		this.cancelMoving();
		this.pointAgain();
	}

	/**
	 * Says what letting go of a name at a point of the page would do, while it is dragged: where
	 * a settlement or a site would stand, or what its name would be pointed at.
	 */
	aimPlacing(page: Point, free = false): void {
		if (this.movingId) this.aimPoint(page, free);
		else this.pointAt(page);
	}

	/**
	 * Moves the name being placed to the thing found, if one of its type was: a seed moves to
	 * it, and a zone's name is put at the point found on its ground.
	 */
	private place([there]: FoundHere[]): void {
		const entity = this.entity(this.placingId);
		if (!entity || !there || !this.canEdit) return;
		this.placingId = undefined;
		const at = { x: there.x, y: there.y };
		if (isSeeded(entity.type)) moveSeed(this.world.session, { id: entity.id, seed: at });
		else setLabelPlacement(this.world.session, { id: entity.id, at });
	}

	/**
	 * Points a name at the thing of its type at a point of the page, if there is one; a
	 * settlement or a site is moved there.
	 */
	async placeAt(id: string, page: Point, free = false): Promise<void> {
		if (!this.canEdit) return;
		if (this.movingId === id) {
			await this.dropMoving(page, free);
			return;
		}
		this.placingId = id;
		this.place(await this.find(page));
		this.placingId = undefined;
	}

	/**
	 * Backs out of what is under way, the innermost first: a name being pointed elsewhere or a
	 * settlement moved, a name in hand, then a name being given (ground or a mark waiting for
	 * one goes) or what is selected. Whether there was anything: with nothing left to back out
	 * of, Escape closes the stage's panel instead.
	 */
	escape(): boolean {
		if (this.peaks.draggedTo) {
			this.peaks.cancelDrag();
			return true;
		}
		if (this.peaks.selected) {
			this.peaks.deselect();
			return true;
		}
		if (this.placingId || this.movingId) {
			this.stopPlacing();
			return true;
		}
		if (this.nameHold && this.nameHold.settlesAt === undefined) {
			this.cancelName();
			return true;
		}
		if (this.pieces.carriedId !== undefined) {
			this.pieces.letGo();
			return true;
		}
		const under =
			this.naming || this.selectedId !== undefined || this.selectedRouteId !== undefined;
		if (!under) return false;
		this.select(undefined);
		return true;
	}

	undo(): void {
		if (this.canEdit) this.history.undo();
	}

	/** Goes forward one step, along the branch last made or last left. */
	redo(): void {
		if (this.canEdit) this.history.redo();
	}

	/** Everyone seen in the world this session, by account: a change is named for someone who has since left, too. */
	readonly #met = new Map<string, StepAuthor>();

	/**
	 * Who made a change that arrived from the room, for the history. The room says which account
	 * sent each update it passes on. Where it did not (an older room, or what it had stored before
	 * this session), the change is put to the one person present who writes with its client ids.
	 */
	#writerOf(clients: readonly number[], origin: unknown): StepAuthor | undefined {
		const room = this.world.room;
		if (!room) return undefined;
		for (const { user } of room.others.values()) {
			this.#met.set(user.id, { id: user.id, name: user.name });
		}
		if (origin instanceof RemoteChange && origin.userId) return this.#met.get(origin.userId);
		const writers = new Map(
			[...room.others]
				.filter(([client]) => clients.includes(client))
				.map(([, { user }]) => [user.id, user]),
		);
		const [only] = writers.values();
		return writers.size === 1 && only ? { id: only.id, name: only.name } : undefined;
	}

	/** Goes to any step of this session's history, on whichever branch it lies. */
	goToStep(id: number): void {
		if (this.canEdit) this.history.goTo(id);
	}

	/**
	 * The point on the ground drawn at a point on the page. The terrain is tilted, so high
	 * ground appears lifted: a pointer over a mountain means the mountain, not what lies
	 * behind it.
	 */
	groundPoint(page: Point): Point {
		if (!this.#ground || !this.scene) return page;
		const { liftPerM } = this.scene.terrain;
		return { x: page.x, y: seenGroundY(this.#ground, page.x, page.y, liftPerM) };
	}

	/**
	 * Whether a stroke may start at a point on the page: whether the ground drawn there lies
	 * inside the world. The cursor and the press both ask this, so they always agree.
	 */
	canPaintAt(page: Point): boolean {
		return contains(this.bounds, this.groundPoint(page));
	}

	/** The scale bar: one solid grid square long, in segments of the next finer grid level. */
	get scale(): ScaleBar {
		return scaleBar(this.pixelsPerMeter, GRID_FULL_PX, this.units);
	}

	/** The grid's finest line shown in full at this magnification, whether the grid is on or not: what the scale bar spans. */
	get gridStepM(): number {
		return (
			gridLevels(this.pixelsPerMeter, GRID_FADE_START_PX, GRID_FULL_PX, this.units).at(-1)
				?.meters ?? 0
		);
	}

	/** The grid levels to draw, finest (faintest) first; none when the grid is off. */
	get gridLevels(): GridLevel[] {
		if (!this.gridShown) return [];
		return gridLevels(this.pixelsPerMeter, GRID_FADE_START_PX, GRID_FULL_PX, this.units);
	}

	/** Which of the brush's sizes the tool in hand works with. */
	private get brushUse(): 'paints' | 'draws' {
		return toolById(this.#tool).draws ? 'draws' : 'paints';
	}

	/** The brush size chosen for the tool in hand. */
	get brushPx(): number {
		return this.#brushPx[this.brushUse];
	}

	set brushPx(px: number) {
		this.#brushPx[this.brushUse] = px;
	}

	get brush(): BrushSizing {
		const finestM = this.brushUse === 'draws' ? this.#routeBrushFloorM : undefined;
		return brushSizing(this.brushPx, this.pixelsPerMeter, finestM);
	}

	get canShrinkBrush(): boolean {
		return this.brush.paintPx > Math.max(BRUSH_MIN_PX, this.brush.finestPx);
	}

	get canGrowBrush(): boolean {
		return this.brush.paintPx < BRUSH_MAX_PX;
	}

	startMeasure(at: Point): void {
		this.measurement = { from: at, to: at };
		this.measuring = true;
	}

	moveMeasure(to: Point, straight: boolean): void {
		if (!this.measurement || !this.measuring) return;
		const { from } = this.measurement;
		this.measurement = { from, to: straight ? constrainToAngles(from, to) : to };
	}

	endMeasure(): void {
		this.measuring = false;
	}

	/**
	 * Enter with the Measure tool in hand: begins a line where the keyboard's pointer is, or
	 * ends there the one being measured.
	 */
	keyMeasure(page: Point): void {
		if (!this.measuring) {
			this.startMeasure(page);
			return;
		}
		this.moveMeasure(page, false);
		this.endMeasure();
	}

	/** Takes away the line last measured; whether there was one. */
	clearMeasurement(): boolean {
		const had = this.measurement !== undefined || this.measuring;
		this.measurement = undefined;
		this.measuring = false;
		return had;
	}

	/**
	 * How far apart the places at the ends of the measured line lie: the ground under each end,
	 * which on high ground is drawn farther up the page than it lies.
	 */
	get measuredM(): number | undefined {
		const { measurement } = this;
		if (!measurement) return undefined;
		return measuredMeters({
			from: this.groundPoint(measurement.from),
			to: this.groundPoint(measurement.to),
		});
	}

	toggleGrid(): void {
		this.gridShown = !this.gridShown;
		saveGridShown(this.gridShown);
	}

	chooseInputDevice(device: InputDevice): void {
		this.inputDevice = device;
		saveInputDevice(device);
	}

	/** Steps from the size that paints, so every press visibly changes the brush. */
	resizeBrush(direction: 1 | -1): void {
		if (direction > 0 ? !this.canGrowBrush : !this.canShrinkBrush) return;
		const { paintPx: current, finestPx } = this.brush;
		const scaled = Math.round(direction > 0 ? current * BRUSH_STEP : current / BRUSH_STEP);
		const stepped = direction > 0 ? Math.max(scaled, current + 1) : Math.min(scaled, current - 1);
		this.brushPx = Math.min(BRUSH_MAX_PX, Math.max(BRUSH_MIN_PX, finestPx, stepped));
	}

	zoomBy(factor: number, screen: Point = clearMiddle(this.viewport)): void {
		this.view = zoomAt(this.view, factor, screen, this.bounds, this.viewport);
	}

	zoomIn(): void {
		this.zoomBy(ZOOM_STEP);
	}

	/**
	 * Zooms in on a point of the canvas, for a double click where nothing can be renamed. What the
	 * clicks selected stays selected, and they do not go on to what lies under it.
	 */
	zoomInAt(screen: Point): void {
		this.#doubled = this.#asked;
		this.zoomBy(ZOOM_STEP, screen);
	}

	zoomOut(): void {
		this.zoomBy(1 / ZOOM_STEP);
	}

	/** Shows the whole world. */
	fitWorld(): void {
		this.flyTo(fittedView(this.bounds, this.viewport));
	}

	/** The faces labels are set in, once read: what tells a label too small to read, and so not drawn. */
	get faces(): FaceSet | undefined {
		return this.#faces;
	}

	set faces(read: FaceSet | undefined) {
		this.#faces = read;
		this.bringNamesInReach();
	}

	/**
	 * The canvas has been measured, has changed size, or has had a panel open or close over it. A
	 * world fitted to the canvas is fitted again, so its edges stay in sight beside the panel.
	 */
	resize(viewport: Viewport): void {
		const wasFitted = isFitted(this.#camera.target, this.bounds, this.viewport);
		this.viewport = viewport;
		const refit = wasFitted && !isFitted(this.#camera.target, this.bounds, viewport);
		if (refit || this.view.magnification < leastMagnification(this.bounds, viewport)) {
			this.view = fittedView(this.bounds, viewport);
		}
		this.openCloser();
		this.frameLand();
	}

	/** Opens a world with nowhere it was last looked at close enough to read the names put on it. */
	private openCloser(): void {
		if (!this.#landUnseen || this.view !== this.#home) return;
		const { centerX, centerY } = centeredView(this.bounds);
		const magnification = homeMagnification(this.bounds, this.viewport);
		this.view = viewAbout({ x: centerX, y: centerY }, magnification, this.bounds, this.viewport);
		this.#home = this.view;
	}

	/** Paints the world's starter continent (PLAN D119) as one undo step, and frames it in view. */
	generateStarter(): void {
		if (!this.canEdit || !this.unpainted) return;
		paintStrokes(this.world.session, starterStrokes(this.world.doc, Date.now()));
		this.#home = this.view;
		this.#landUnseen = true;
		this.#landSince = this.revision;
	}

	/**
	 * Brings the world's land into view, once, for a world that opened with nowhere it was last
	 * looked at: as close as shows all of it, once its first map says where the land lies and the
	 * canvas has a size. A world with no land stays at its middle, and a view moved meanwhile stays.
	 */
	private frameLand(): void {
		const { scene, viewport } = this;
		if (!this.#landUnseen || !scene || viewport === UNMEASURED) return;
		if (this.sceneRevision < this.#landSince) return;
		this.#landUnseen = false;
		const land = landInView(scene);
		if (land && this.view === this.#home)
			this.#home = this.view = openingView(land, this.bounds, viewport);
		this.bringNamesInReach();
	}

	/**
	 * Then brings it close enough that its largest name is drawn whole, once its names' faces are
	 * read as well: a small screen fits the land only with every name too small to draw (PLAN D94).
	 * A world with no names then, and a view moved meanwhile, stay as they are, so naming something
	 * later never moves the view.
	 */
	private bringNamesInReach(): void {
		const { scene, viewport, bounds } = this;
		const faces = this.#faces;
		if (!this.#namesUnseen || this.#landUnseen || !scene || !faces || viewport === UNMEASURED)
			return;
		this.#namesUnseen = false;
		if (this.view !== this.#home) return;
		let largestCapM = 0;
		for (const label of scene.labels ?? []) {
			const face = faces.get(label.face as FaceId);
			if (face) largestCapM = Math.max(largestCapM, labelCapM(label, face));
		}
		if (largestCapM === 0) return;
		const legible = LABEL_LEGIBILITY.fullPx / largestCapM / fitPixelsPerMeter(bounds, viewport);
		if (this.view.magnification >= legible) return;
		this.#home = this.view = clampToBounds(
			{ ...this.view, magnification: clampMagnification(legible, bounds, viewport) },
			bounds,
		);
	}

	/**
	 * Resolves once every change made so far is kept in this browser. Saving is continuous, so
	 * this asks for nothing more than that the writes under way finish.
	 */
	save(): Promise<void> {
		return this.world.flush();
	}

	private trackSave(): void {
		this.#pendingSaves += 1;
		this.saveState = 'saving';
		this.world
			.flush()
			.then(
				() => {},
				(error: unknown) => {
					console.error('Saving to this browser failed', error);
					tellFailure(error, 'saving to this browser');
					if (!this.#lostHere)
						notify.error(NOT_KEPT_HERE.title, {
							description: this.world.room ? NOT_KEPT_HERE.online : NOT_KEPT_HERE.only,
						});
					this.#lostHere = true;
				},
			)
			.finally(() => {
				this.#pendingSaves -= 1;
				if (this.#pendingSaves === 0) this.saveState = this.#lostHere ? 'failed' : 'saved';
			});
	}

	private syncUndoState(): void {
		this.#historyChanges += 1;
	}

	/** What the engine derives the map of the world as it stands from. */
	private input(): DeriveInput {
		return deriveInput({
			layers: this.layers,
			zones: this.zones,
			polities: this.polities,
			points: this.points,
			routes: this.routes,
			pieces: this.pieceRecords,
			pieceLook: this.pieceLook,
			flags: this.flags,
			entities: this.entities,
			labels: this.labels,
			peaks: this.peakPatches,
			settings: this.settings,
			style: this.style,
			typeface: this.typeface,
			sheet: this.sheet,
			title: this.name,
			...(this.subtitle ? { subtitle: this.subtitle } : {}),
			units: this.units,
			content: this.content,
			frame: this.frame,
			bounds: this.bounds,
			...(this.weather ? { weather: this.weather } : {}),
		});
	}

	/**
	 * The world goes on as the cloud world it has become (PLAN D99): the same document and
	 * session, now with its room. Nothing drawn or selected changes.
	 */
	join(world: OpenWorld): void {
		this.world = world;
	}

	/**
	 * Calls the world by another name, here and in what is exported of it. The name is kept
	 * outside the document, by whoever asked: only a sheet that shows it is drawn again.
	 */
	retitle(name: string): void {
		if (name === this.name) return;
		this.name = name;
		this.world.summary.name = name;
		if (this.sheet.length === 0) return;
		this.revision += 1;
		this.waitingSince ??= performance.now();
		this.requestDerive();
	}

	/**
	 * Sets the line under the world's name on its sheet and shows it there, or takes it off for a
	 * blank: one undo step either way.
	 */
	setSubtitle(text: string): void {
		if (!this.canEdit) return;
		const { session } = this.world;
		const subtitle = text.trim();
		const others = this.sheet.filter((part) => part !== 'subtitle');
		session.doc.transact(() => {
			setWorldSubtitle(session, subtitle);
			setSheetParts(session, subtitle ? [...others, 'subtitle'] : others);
		}, session.origin);
	}

	/**
	 * Saves what the world's Details were edited to, as one undo step. What is left out stays as it is.
	 * Says whether it was saved.
	 */
	saveWorldDetails({ subtitle, description }: WorldChange): boolean {
		if (!this.canEdit) return false;
		const { session } = this.world;
		try {
			session.doc.transact(() => {
				// Checked first: a description that does not fit leaves the subtitle as it was.
				if (description) describeWorld(session, description);
				if (subtitle !== undefined && subtitle.trim() !== this.subtitle) this.setSubtitle(subtitle);
			}, session.origin);
			return true;
		} catch (error) {
			if (error instanceof InvalidCommandError) return false;
			throw error;
		}
	}

	/** The latitudes the world runs between, in degrees, from its north edge to its south. */
	get latitudes(): { north: number; south: number } {
		const { climate } = worldConfig(this.style, this.settings);
		return {
			north: latitudeAt(this.bounds.minY, climate, this.bounds),
			south: latitudeAt(this.bounds.maxY, climate, this.bounds),
		};
	}

	/**
	 * Shows these parts of the sheet a print is laid on, and no other: one undo step. The sheet
	 * lies round the whole world, so a part turned on fits the world to the canvas, where it is
	 * seen.
	 */
	setSheet(parts: readonly SheetPart[]): void {
		if (!this.canEdit) return;
		const added = parts.some((part) => !this.sheet.includes(part));
		setSheetParts(this.world.session, parts);
		if (added) this.fitWorld();
	}

	/** Shows a derived map: the scene, the ground under the pointer, and where names stand. */
	private show(
		{ scene, places, routes, landM2, crowdedOut, underRealms }: Derived,
		style: StylePack,
		revision: number,
	): void {
		this.scene = scene;
		this.landM2 = landM2;
		this.crowdedOut = new Set(crowdedOut);
		this.#underRealms = new Set(underRealms);
		this.sceneStyle = style;
		this.#ground = groundSource(scene.items, scene.sea);
		this.#placedAhead = this.#placedAhead.filter((ahead) => ahead.revision > revision);
		const stood = new Map(places.map((place) => [place.id, place]));
		for (const { placed } of this.#placedAhead) stood.set(placed.id, placed);
		this.places = stood;
		const lengths = new Map(routes.map(({ id, lengthM }) => [id, lengthM]));
		// The routes are listed again only when one of them got longer or shorter.
		if (!sameEntries(this.#routeLengths, lengths)) this.#routeLengths = lengths;
		this.sceneRevision = revision;
		this.trail.shown(revision);
		this.#settling = this.#settling.filter((settling) => settling.revision > revision);
		const settlesAt = this.nameHold?.settlesAt;
		if (settlesAt !== undefined && settlesAt <= revision) this.nameHold = undefined;
		this.frameLand();
		this.pointAgain();
		this.aimAgain();
		void this.peaks.refresh();
	}

	private refresh(prepared?: PreparedMap): void {
		const {
			layers,
			zones,
			polities,
			points,
			routes,
			pieces,
			pieceLook,
			flags,
			entities,
			labels,
			peaks,
			style,
			typeface,
			sheet,
			settings,
			quarantined,
			customFields,
			description,
		} = readWorld(this.world.doc);
		if (quarantined.length > 0 && quarantined.length !== this.quarantined) {
			console.warn('Skipped unreadable map records', quarantined);
		}
		this.quarantined = quarantined.length;
		this.layers = layers;
		this.zones = zones;
		this.polities = polities;
		this.points = points;
		this.routes = routes;
		this.pieceRecords = pieces;
		this.pieceLook = pieceLook;
		this.flags = flags;
		this.pieces.keepTo(pieces);
		this.entities = entities;
		this.customFields = customFields;
		this.labels = labels;
		this.peakPatches = peaks;
		// A route that is gone, by an undo or another's hand, is no longer selected.
		const selectedRoute = this.selectedRouteId;
		if (selectedRoute !== undefined && !routes.some(({ id }) => id === selectedRoute)) {
			this.selectedRouteId = undefined;
		}
		// A name that is gone likewise is no longer selected, typed or placed.
		const named = (id: string | undefined) => entities.some((entity) => entity.id === id);
		if (this.selectedId !== undefined && !named(this.selectedId)) this.select(undefined);
		if (!named(this.placingId)) this.placingId = undefined;
		if (!this.worldDetailsOpen && !named(this.detailsId)) this.detailsId = undefined;
		if (this.nameHold && !named(this.nameHold.id)) this.nameHold = undefined;
		if (this.movingId !== undefined && !named(this.movingId)) this.cancelMoving();
		this.#settling = this.#settling.filter(({ ghost }) => named(ghost.moving));
		this.#placedAhead = this.#placedAhead.filter(({ placed }) => named(placed.id));
		const naming = this.naming;
		if (naming && 'entityId' in naming && !named(naming.entityId)) this.naming = undefined;
		// So is a road's first name once the road is gone; of a road named meanwhile, the name
		// it has got is the one typed over.
		if (naming && 'route' in naming) {
			const route = routes.find(({ id }) => id === naming.route);
			const got = route?.entityId;
			this.naming = got !== undefined && named(got) ? { entityId: got } : route && naming;
		}
		this.style = resolveStyle(style);
		this.typeface = typeface;
		this.sheet = sheet;
		this.settings = settings;
		const meta = readMeta(this.world.doc);
		this.adoptEdges(worldBounds(meta));
		this.units = meta.units;
		this.weather = meta.weather;
		this.subtitle = meta.subtitle ?? '';
		this.description = description;
		this.syncUndoState();
		this.revision += 1;
		// A map prepared of this very state is the map: there is nothing to wait for.
		if (prepared && inputDigest(prepared.input) === inputDigest(this.input())) {
			this.show(prepared.derived, this.style, this.revision);
			return;
		}
		this.waitingSince ??= performance.now();
		this.requestDerive();
	}

	/** Takes up edges the world was resized to, here or by someone else, keeping the view's ground and scale. */
	private adoptEdges(edges: Bounds): void {
		const { minX, minY, maxX, maxY } = this.bounds;
		if (edges.minX === minX && edges.minY === minY && edges.maxX === maxX && edges.maxY === maxY)
			return;
		this.view = viewAcross(this.view, this.bounds, edges, this.viewport);
		this.bounds = edges;
	}

	/**
	 * Derives the map as it stands. One derive runs at a time; whatever changes meanwhile is
	 * derived next, so the latest state always wins.
	 */
	private requestDerive(): void {
		this.#deriveWanted = true;
		if (!this.#deriving) void this.derive();
	}

	private async derive(): Promise<void> {
		this.#deriving = true;
		try {
			while (this.#deriveWanted) {
				this.#deriveWanted = false;
				const revision = this.revision;
				const style = this.style;
				const kept = !this.world.byPublicLink;
				const derived = await this.#engine.derive(this.world.summary.id, this.input(), kept);
				if (this.#destroyed) return;
				this.show(derived, style, revision);
				this.#deriveFailed = false;
			}
		} catch (error) {
			console.error('Drawing the map failed', error);
			tellFailure(error, 'drawing the map');
			if (!this.scene) this.undrawn = true;
			else if (!this.#destroyed && !this.#deriveFailed)
				notify.error(MAP_NOT_DRAWN.title, { description: MAP_NOT_DRAWN.description });
			this.#deriveFailed = true;
		} finally {
			this.#deriving = false;
			// Caught up, or given up on: either way nothing more is on its way.
			this.waitingSince = undefined;
		}
	}
}
