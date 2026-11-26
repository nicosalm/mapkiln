import {
	moveSeed,
	type NamedEntity,
	nameThing,
	type PaintTarget,
	paintPolity,
	paintStroke,
	paintTerritory,
	paintZone,
	readWorld,
	removeEntity,
	renameEntity,
	reshapeZone,
	setLabelPlacement,
	setWorldSetting,
	setWorldStyle,
	type ZoneStroke,
} from '@map/doc';
import {
	type AreaLayerId,
	type AreaOp,
	type Derived,
	type DeriveInput,
	type Found,
	inputDigest,
	type NamedType,
	type PaintedType,
	type Placement,
	type Pointing,
	type Polity,
	type WorldLayers,
	type Zone,
	zoneStanding,
} from '@map/engine';
import {
	COLOR_STYLE,
	type ContentPack,
	DEFAULT_STYLE,
	resolveContentPack,
	resolveStyle,
	type SettingValues,
	type StylePack,
	WORLD_SETTINGS,
	type WorldSetting,
	worldConfig,
} from '@map/packs';
import {
	type Bounds,
	groundSource,
	type HeightSource,
	type Ring,
	type Scene,
	seenGroundY,
} from '@map/scene';
import { notify } from '../notify';
import type { OpenWorld } from '../worlds/worlds';
import { type BrushSizing, brushSizing } from './brush';
import {
	BRUSH_DEFAULT_PX,
	BRUSH_MAX_PX,
	BRUSH_MIN_PX,
	BRUSH_STEP,
	DEFAULT_ROUGHNESS,
	GRID_FADE_START_PX,
	GRID_FULL_PX,
	HOME_MAGNIFICATION,
	METERS_PER_MM,
	OUTLINE_STEP_PX,
	POINT_REACH_PX,
	REVEAL_MARGIN_PX,
	ZOOM_STEP,
} from './config';
import { deriveInput, worldBounds, worldFrame } from './derive-input';
import type { Engine } from './engine-client';
import { readGridShown, saveGridShown } from './grid';
import { constrainToAngles, type Measurement } from './measure';
import { isPainted, isSeeded, NAME_GROUPS, nounOf } from './names';
import { type GridLevel, gridLevels, type ScaleBar, scaleBar } from './scale';
import { STAGES, type StageId, stageById } from './stages';
import {
	POLITY_MODES,
	type PolityMode,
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
	centeredView,
	clampToBounds,
	contains,
	type Point,
	pixelsPerMeter,
	type View,
	type Viewport,
	worldToScreen,
	zoomAt,
} from './view';

/** One choice in a painting tool's options: a class, or null to clear the layer. */
export interface AreaOption {
	value: string | null;
	label: string;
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
	/** Whether the world has set it for itself; otherwise the value is the packs'. */
	own: boolean;
}

/** What a pointer is over: everything there, uppermost first, and the point of the page asked. */
export interface Pointed {
	page: Point;
	found: Found[];
}

/** An outline where it is drawn on the page, in world meters. */
export interface ShownOutline {
	rings: Ring[];
	lines: Ring[];
	/** Whether it is what is selected or being named; otherwise it is only pointed at. */
	chosen: boolean;
}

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
 * A name being typed: another for an entity that has one, the first for one of the unnamed
 * things found at a point, or the name of a zone or a polity whose ground was just painted.
 */
export type Naming =
	| { entityId: string }
	| { candidates: Found[]; chosen: number }
	| { ground: WaitingGround };

const CLEAR_LABEL = 'Clear';
const NO_LAYERS: WorldLayers = { surface: [], relief: [], cover: [], political: [] };
const NO_SETTINGS: SettingValues = {};
const NEEDS_A_ZONE =
	'Select an area first: click its name in the outline, or the area itself with Select.';
const NEEDS_A_POLITY =
	'Select a {noun} first: click its name in the outline, or the {noun} itself with Select.';
const NO_LAND_FOR_A_POLITY = 'No land there for a {noun} to hold. Paint over land to found one.';

/** A stroke as the political layer would hold it, for asking the engine what it would come to. */
function territoryOp({ id, shape }: ZoneStroke, entityId: string): AreaOp {
	return { id, value: entityId, shape: [...shape], corridorM: 0, roughness: 0 };
}

/** Whether a tool's layer is ground painted for a name, and not a class painted on a paint layer. */
function isPaintedLayer(layer: NonNullable<ToolDef['paints']>['layer']): layer is PaintedType {
	return layer === 'zone' || layer === 'polity';
}

/** A slider's value as its setting counts it: a whole number of steps, free of rounding noise. */
function toStep({ step, min, max }: WorldSetting, value: number): number {
	const decimals = Math.max(0, -Math.floor(Math.log10(step)));
	return Number(Math.min(max, Math.max(min, Math.round(value / step) * step)).toFixed(decimals));
}

/**
 * A world's map as derived ahead of the editor (by the worlds page, for a world about to be
 * opened), with what it was derived from.
 */
export interface PreparedMap {
	input: DeriveInput;
	derived: Derived;
}

export class Editor {
	readonly world: OpenWorld;
	readonly bounds: Bounds;
	readonly frame: { quantumM: number; seed: number };
	readonly content: ContentPack;

	/** The style the world asks to be drawn in. */
	style = $state.raw<StylePack>(DEFAULT_STYLE);

	/** Every stroke in the world, per paint layer. */
	layers = $state.raw<WorldLayers>(NO_LAYERS);
	/** The zones painted over the world, as the document has them. */
	zones = $state.raw<Zone[]>([]);
	/** The polities there are, as the document has them. */
	polities = $state.raw<Polity[]>([]);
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
	zoneOutlines = $state.raw<(ShownOutline & { entityId: string })[]>([]);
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
	/** Where each name stands in the latest scene, by entity id. */
	places = $state.raw<ReadonlyMap<string, Placement>>(new Map());
	/** The named thing that is selected. */
	selectedId = $state<string>();
	/** The outline of what is selected, as the engine last gave it. */
	selectedFound = $state.raw<Found>();
	/** What is under the pointer, while pointing names things. */
	pointed = $state.raw<Pointed>();
	/** The name being typed. */
	naming = $state.raw<Naming>();
	/** The entity whose name is being pointed at another place. */
	placingId = $state<string>();
	/** Whether the outline of what is named is showing, in the stage it belongs to. */
	outlineOpen = $state(true);
	/** The point of the page last asked about; the newest asked wins. */
	#pointWanted: Point | undefined;
	#pointing = false;
	/** The last distance measured, kept until the next one or Escape. */
	measurement = $state.raw<Measurement>();
	/** True while the measuring drag is in progress. */
	measuring = $state(false);
	/** The alignment grid drawn over the map; remembered per browser. */
	gridShown = $state(readGridShown());
	/** The brush size the user chose. */
	brushPx = $state(BRUSH_DEFAULT_PX);
	view = $state.raw<View>({ centerX: 0, centerY: 0, magnification: HOME_MAGNIFICATION });
	viewport = $state.raw<Viewport>({ widthPx: 1, heightPx: 1 });
	canUndo = $state(false);
	canRedo = $state(false);
	/** Whether every change is committed to this browser's storage. */
	saveState = $state<'saved' | 'saving'>('saved');
	#pendingSaves = 0;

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
	/** The ground of the latest scene: where a pointer on the page really is. */
	#ground: HeightSource | undefined;
	#deriving = false;
	#deriveWanted = false;
	/**
	 * When the map fell behind the world, by the page's clock; nothing while the map shows the
	 * world as it stands. What a wait is counted from.
	 */
	waitingSince = $state<number>();
	/** Increments on every change to `layers`. */
	revision = $state(0);
	/** Revision that `scene` reflects. */
	sceneRevision = $state(0);

	readonly #engine: Engine;
	readonly #onDocUpdate = () => {
		this.refresh();
		this.trackSave();
	};
	readonly #onUndoStack = () => this.syncUndoState();

	/**
	 * `prepared` is the world's map derived ahead of time: if it is of the world as it stands,
	 * the editor shows it at once and asks the engine for nothing until the world changes.
	 */
	constructor(world: OpenWorld, engine: Engine, prepared?: PreparedMap) {
		this.world = world;
		this.#engine = engine;
		this.bounds = worldBounds(world.meta);
		this.frame = worldFrame(world.meta);
		this.content = resolveContentPack(world.meta.packs);
		this.areaClass = {
			relief: this.content.relief[0]?.id ?? null,
			cover: this.content.cover[0]?.id ?? null,
		};
		this.view = centeredView(this.bounds, HOME_MAGNIFICATION);
		world.doc.on('update', this.#onDocUpdate);
		world.session.undo.on('stack-item-added', this.#onUndoStack);
		world.session.undo.on('stack-item-popped', this.#onUndoStack);
		this.refresh(prepared);
	}

	destroy(): void {
		this.world.doc.off('update', this.#onDocUpdate);
		this.world.session.undo.off('stack-item-added', this.#onUndoStack);
		this.world.session.undo.off('stack-item-popped', this.#onUndoStack);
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
		const { stages } = toolById(id);
		if (!stages) {
			this.#tool = id;
			return;
		}
		const here = stages.includes(this.#stage);
		const [stage] = stages;
		if (!stage || (!here && !this.canEdit)) return;
		this.#tool = id;
		this.#lastTool[here ? this.#stage : stage] = id;
		if (!here) this.enter(stage);
	}

	get stage(): StageId {
		return this.#stage;
	}

	/** Goes to a stage, with the tool it was last used with. */
	set stage(id: StageId) {
		if (id === this.#stage) return;
		this.#tool = this.#lastTool[id];
		this.enter(id);
	}

	private enter(stage: StageId): void {
		this.#stage = stage;
		this.pointAt(undefined);
		this.naming = undefined;
		this.#founding = undefined;
		this.placingId = undefined;
	}

	/**
	 * Whether the world may be changed from the stage in use. Where it may not, every change
	 * asked of the editor is passed over, whatever asked for it.
	 */
	get canEdit(): boolean {
		return !stageById(this.#stage).viewOnly;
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
			...this.content[layer].map((cls) => ({ value: cls.id, label: cls.label })),
			{ value: null, label: CLEAR_LABEL },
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
	 * fewest polities have, so neighbors are told apart for as long as there are colors.
	 */
	private get nextRealmColor(): number {
		const uses = this.style.terrain.realm.colors.map(() => 0);
		for (const { color } of this.polities) {
			if (color >= 1 && color <= uses.length) uses[color - 1] = (uses[color - 1] ?? 0) + 1;
		}
		return uses.indexOf(Math.min(...uses)) + 1;
	}

	/** The kind of zone this world's strokes make: the first its content pack lists. */
	private get zoneClass() {
		return this.content.zones[0];
	}

	/** What the zones this world's strokes make are called. */
	get zoneNoun(): string {
		return this.zoneClass?.noun ?? NAME_GROUPS.zone.noun;
	}

	/**
	 * What a painting tool's options bar offers: the classes of an area tool, or what a stroke
	 * of the zone tool or the polity tool does. Nothing for a tool with nothing to choose.
	 */
	toolOptions(tool: ToolDef): ToolOption[] {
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
		return this.areaOptions(paints.layer).map(({ value, label }) => ({
			label,
			chosen: value === chosen,
		}));
	}

	/** Picks a painting tool's option by position (shortcut keys 1, 2, 3...). */
	chooseToolOption(tool: ToolDef, index: number): void {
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

	/** The stroke being drawn was abandoned: nothing of it is painted. */
	cancelStroke(): void {
		this.#joining = false;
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
		return WORLD_SETTINGS.map((setting) => ({
			setting,
			value: setting.read(config),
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

	/** Whether the world is drawn in color. */
	get colorShown(): boolean {
		return this.style === COLOR_STYLE;
	}

	/** Draws the world in color, or without: one undo step. */
	toggleColor(): void {
		if (!this.canEdit) return;
		setWorldStyle(this.world.session, (this.colorShown ? DEFAULT_STYLE : COLOR_STYLE).id);
	}

	entity(id: string | undefined): NamedEntity | undefined {
		return id === undefined ? undefined : this.entities.find((entity) => entity.id === id);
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
		const place = this.places.get(entity.id);
		return place !== undefined && !place.thing;
	}

	get unplaced(): NamedEntity[] {
		return this.entities.filter((entity) => this.isUnplaced(entity));
	}

	/**
	 * What a named thing is called: by what it names now; while it names nothing, by its class
	 * if it was painted for its name, and else by its type.
	 */
	nounOfEntity(entity: NamedEntity): string {
		const thing = this.places.get(entity.id)?.thing;
		if (thing) return nounOf(this.content, thing);
		const { type } = entity;
		if (!isPainted(type)) return NAME_GROUPS[type].noun;
		const painted = type === 'zone' ? this.zones : this.polities;
		const classId = painted.find(({ id }) => id === entity.id)?.classId;
		return classId === undefined ? NAME_GROUPS[type].noun : nounOf(this.content, { type, classId });
	}

	/** Where a point of the ground is drawn on the page: high ground is lifted up it. */
	pageOf(ground: Point): Point {
		if (!this.#ground || !this.scene) return ground;
		const lifted = this.#ground.heightAt(ground.x, ground.y) * this.scene.terrain.liftPerM;
		return { x: ground.x, y: ground.y - lifted };
	}

	/** Where a point of the ground is drawn on the canvas, in pixels. */
	screenOf(ground: Point): Point {
		return worldToScreen(this.pageOf(ground), this.view, this.bounds, this.viewport);
	}

	/**
	 * How far apart the points of an outline are asked for: about `OUTLINE_STEP_PX` on screen,
	 * in steps that double, so the engine thins an outline once for a range of magnifications.
	 */
	get outlineStepM(): number {
		return 2 ** Math.ceil(Math.log2(OUTLINE_STEP_PX / this.pixelsPerMeter));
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
	 * nothing can be named, only what has a name is there to point at.
	 */
	private async find(page: Point): Promise<Found[]> {
		const ground = this.groundPoint(page);
		const placing = this.entity(this.placingId);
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
		return namedOnly ? found.filter(({ entityId }) => entityId !== undefined) : found;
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

	/** An outline of the ground as it is drawn on the page. */
	private shown({ rings, lines }: Pick<Found, 'rings' | 'lines'>, chosen: boolean): ShownOutline {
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

	/**
	 * The outlines to draw over the map: every zone while the tool that paints zones is in
	 * hand, what is being named or is selected, and what the pointer is over, unless that is
	 * the same thing.
	 */
	get outlines(): ShownOutline[] {
		const naming = this.naming;
		const named = naming && 'candidates' in naming ? naming.candidates[naming.chosen] : undefined;
		const chosen = named ?? this.selectedFound;
		const [pointed] = this.pointed?.found ?? [];
		const same = pointed?.entityId !== undefined && pointed.entityId === this.selectedId;
		return [
			...this.zoneOutlines.filter(({ entityId }) => entityId !== this.selectedId),
			...(pointed && !same && !named ? [this.shown(pointed, false)] : []),
			...(chosen ? [this.shown(chosen, true)] : []),
		];
	}

	/** Finds the outline of what is selected again: it, the map or the magnification changed. */
	async outlineSelected(): Promise<void> {
		const entity = this.entity(this.selectedId);
		if (!entity || this.isUnplaced(entity)) {
			this.selectedFound = undefined;
			return;
		}
		const { x, y } = this.standing(entity);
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
			this.zoneOutlines = [];
			return;
		}
		const found = await this.#engine.zones(this.world.summary.id, this.outlineStepM);
		if (!this.paintsZones) return;
		this.zoneOutlines = found.flatMap((zone) =>
			zone.entityId === undefined ? [] : [{ ...this.shown(zone, false), entityId: zone.entityId }],
		);
	}

	select(id: string | undefined): void {
		// What a tool does to the thing selected is chosen for that thing: another starts afresh.
		if (id !== this.selectedId) {
			this.#zoneMode = 'new';
			if (POLITY_MODES.find(({ id: mode }) => mode === this.#polityMode)?.needsSelected) {
				this.#polityMode = 'new';
			}
		}
		this.selectedId = id;
		this.naming = undefined;
		this.#founding = undefined;
		if (id === undefined) this.selectedFound = undefined;
	}

	/** Selects a name and brings it into view. */
	reveal(id: string): void {
		const entity = this.entity(id);
		if (!entity) return;
		this.select(id);
		const page = this.pageOf(this.standing(entity));
		const screen = worldToScreen(page, this.view, this.bounds, this.viewport);
		const { widthPx, heightPx } = this.viewport;
		const margin = Math.min(REVEAL_MARGIN_PX, widthPx / 2, heightPx / 2);
		const seen =
			screen.x >= margin &&
			screen.x <= widthPx - margin &&
			screen.y >= margin &&
			screen.y <= heightPx - margin;
		if (!seen) {
			this.view = clampToBounds({ ...this.view, centerX: page.x, centerY: page.y }, this.bounds);
		}
	}

	/**
	 * A click on the map while pointing names things. A thing with a name is selected; one
	 * without gets a name to type. A click on what is already selected goes to what lies
	 * under it.
	 */
	async clickAt(page: Point): Promise<void> {
		const found = await this.find(page);
		if (this.placingId) {
			this.place(found);
			return;
		}
		const selected = found.findIndex(
			({ entityId }) => entityId !== undefined && entityId === this.selectedId,
		);
		const from = selected >= 0 && selected + 1 < found.length ? selected + 1 : 0;
		const top = found[from];
		if (!top || top.entityId) {
			this.select(top?.entityId);
			return;
		}
		this.select(undefined);
		this.naming = {
			candidates: found.slice(from).filter(({ entityId }) => entityId === undefined),
			chosen: 0,
		};
	}

	/** Types a name for another of the unnamed things found where the click was. */
	chooseCandidate(index: number): void {
		const naming = this.naming;
		if (naming && 'candidates' in naming && naming.candidates[index]) {
			this.naming = { ...naming, chosen: index };
		}
	}

	/** Starts typing another name for a named thing: the selected one, unless one is given. */
	rename(id = this.selectedId): void {
		if (!id || !this.entity(id) || !this.canEdit) return;
		this.select(id);
		this.naming = { entityId: id };
	}

	/** Where on the ground the name being typed belongs. */
	get namingAt(): Point | undefined {
		const naming = this.naming;
		if (!naming) return undefined;
		if ('ground' in naming) return naming.ground.at;
		if ('candidates' in naming) return naming.candidates[naming.chosen];
		const entity = this.entity(naming.entityId);
		return entity && this.standing(entity);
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
		this.naming = undefined;
		if (name.length === 0 || !this.canEdit) return;
		if ('entityId' in naming) {
			renameEntity(this.world.session, { id: naming.entityId, name });
			return;
		}
		if ('ground' in naming) {
			this.nameGround(naming.ground, name);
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
		const typedAt: Placement = { id: entityId, ...at, thing: { type: kind, classId } };
		this.places = new Map(this.places).set(entityId, typedAt);
		this.selectedId = entityId;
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
		if (!this.entity(id) || !this.canEdit) return;
		this.tool = 'select';
		this.select(id);
		this.placingId = id;
		this.pointAgain();
	}

	stopPlacing(): void {
		this.placingId = undefined;
		this.pointAgain();
	}

	/**
	 * Moves the name being placed to the thing found, if one of its type was: a seed moves to
	 * it, and a zone's name is put at the point found on its ground.
	 */
	private place([there]: Found[]): void {
		const entity = this.entity(this.placingId);
		if (!entity || !there || !this.canEdit) return;
		this.placingId = undefined;
		const at = { x: there.x, y: there.y };
		if (isSeeded(entity.type)) moveSeed(this.world.session, { id: entity.id, seed: at });
		else setLabelPlacement(this.world.session, { id: entity.id, at });
	}

	/** Points a name at the thing of its type at a point of the page, if there is one. */
	async placeAt(id: string, page: Point): Promise<void> {
		if (!this.canEdit) return;
		this.placingId = id;
		this.place(await this.find(page));
		this.placingId = undefined;
	}

	/** What Escape does while pointing names things: gives up placing a name, or lets go of the selection. */
	escape(): void {
		if (this.placingId) this.stopPlacing();
		else this.select(undefined);
	}

	undo(): void {
		if (this.canEdit) this.world.session.undo.undo();
	}

	redo(): void {
		if (this.canEdit) this.world.session.undo.redo();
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

	get pixelsPerMeter(): number {
		return pixelsPerMeter(this.view, this.bounds, this.viewport);
	}

	/** The scale bar: one solid grid square long, in segments of the next finer grid level. */
	get scale(): ScaleBar {
		return scaleBar(this.pixelsPerMeter, GRID_FULL_PX);
	}

	/** The grid levels to draw, finest (faintest) first; none when the grid is off. */
	get gridLevels(): GridLevel[] {
		return this.gridShown ? gridLevels(this.pixelsPerMeter, GRID_FADE_START_PX, GRID_FULL_PX) : [];
	}

	get brush(): BrushSizing {
		return brushSizing(this.brushPx, this.pixelsPerMeter);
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

	clearMeasurement(): void {
		this.measurement = undefined;
		this.measuring = false;
	}

	toggleGrid(): void {
		this.gridShown = !this.gridShown;
		saveGridShown(this.gridShown);
	}

	/** Steps from the size that paints, so every press visibly changes the brush. */
	resizeBrush(direction: 1 | -1): void {
		if (direction > 0 ? !this.canGrowBrush : !this.canShrinkBrush) return;
		const { paintPx: current, finestPx } = this.brush;
		const scaled = Math.round(direction > 0 ? current * BRUSH_STEP : current / BRUSH_STEP);
		const stepped = direction > 0 ? Math.max(scaled, current + 1) : Math.min(scaled, current - 1);
		this.brushPx = Math.min(BRUSH_MAX_PX, Math.max(BRUSH_MIN_PX, finestPx, stepped));
	}

	zoomBy(factor: number, screen?: Point): void {
		const anchor = screen ?? { x: this.viewport.widthPx / 2, y: this.viewport.heightPx / 2 };
		this.view = zoomAt(this.view, factor, anchor, this.bounds, this.viewport);
	}

	zoomIn(): void {
		this.zoomBy(ZOOM_STEP);
	}

	zoomOut(): void {
		this.zoomBy(1 / ZOOM_STEP);
	}

	fitWorld(): void {
		this.view = centeredView(this.bounds);
	}

	private trackSave(): void {
		this.#pendingSaves += 1;
		this.saveState = 'saving';
		this.world
			.flush()
			.catch((error: unknown) => console.error('Saving to this browser failed', error))
			.finally(() => {
				this.#pendingSaves -= 1;
				if (this.#pendingSaves === 0) this.saveState = 'saved';
			});
	}

	private syncUndoState(): void {
		this.canUndo = this.world.session.undo.canUndo();
		this.canRedo = this.world.session.undo.canRedo();
	}

	/** What the engine derives the map of the world as it stands from. */
	private input(): DeriveInput {
		return deriveInput({
			layers: this.layers,
			zones: this.zones,
			polities: this.polities,
			entities: this.entities,
			settings: this.settings,
			style: this.style,
			content: this.content,
			frame: this.frame,
			bounds: this.bounds,
		});
	}

	/** Shows a derived map: the scene, the ground under the pointer, and where names stand. */
	private show({ scene, places }: Derived, style: StylePack, revision: number): void {
		this.scene = scene;
		this.sceneStyle = style;
		this.#ground = groundSource(scene.items, scene.sea);
		this.places = new Map(places.map((place) => [place.id, place]));
		this.sceneRevision = revision;
		this.trail.shown(revision);
		this.pointAgain();
	}

	private refresh(prepared?: PreparedMap): void {
		const { layers, zones, polities, entities, style, settings, quarantined } = readWorld(
			this.world.doc,
		);
		if (quarantined.length > 0 && quarantined.length !== this.quarantined) {
			console.warn('Skipped unreadable map records', quarantined);
		}
		this.quarantined = quarantined.length;
		this.layers = layers;
		this.zones = zones;
		this.polities = polities;
		this.entities = entities;
		// A name that is gone, by an undo or another's hand, is no longer selected, typed or placed.
		const named = (id: string | undefined) => entities.some((entity) => entity.id === id);
		if (!named(this.selectedId)) this.select(undefined);
		if (!named(this.placingId)) this.placingId = undefined;
		const naming = this.naming;
		if (naming && 'entityId' in naming && !named(naming.entityId)) this.naming = undefined;
		this.style = resolveStyle(style);
		this.settings = settings;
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
				const derived = await this.#engine.derive(this.world.summary.id, this.input());
				this.show(derived, style, revision);
			}
		} finally {
			this.#deriving = false;
			// Caught up, or given up on: either way nothing more is on its way.
			this.waitingSince = undefined;
		}
	}
}
