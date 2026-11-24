import { type PaintTarget, paintStroke, readWorld, setWorldSetting, setWorldStyle } from '@map/doc';
import type { AreaLayerId, WorldLayers } from '@map/engine';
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
	ZOOM_STEP,
} from './config';
import type { Engine } from './engine-client';
import { readGridShown, saveGridShown } from './grid';
import { constrainToAngles, type Measurement } from './measure';
import { type GridLevel, gridLevels, type ScaleBar, scaleBar } from './scale';
import type { ToolDef, ToolId } from './tools';
import {
	centeredView,
	contains,
	type Point,
	pixelsPerMeter,
	type View,
	type Viewport,
	zoomAt,
} from './view';

/** One choice in a painting tool's options: a class, or null to clear the layer. */
export interface AreaOption {
	value: string | null;
	label: string;
}

/** One of the world's settings as the settings panel shows it. */
export interface SettingState {
	setting: WorldSetting;
	value: number;
	/** Whether the world has set it for itself; otherwise the value is the packs'. */
	own: boolean;
}

const CLEAR_LABEL = 'Clear';
const NO_LAYERS: WorldLayers = { surface: [], relief: [], cover: [] };
const NO_SETTINGS: SettingValues = {};

/** A slider's value as its setting counts it: a whole number of steps, free of rounding noise. */
function toStep({ step, min, max }: WorldSetting, value: number): number {
	const decimals = Math.max(0, -Math.floor(Math.log10(step)));
	return Number(Math.min(max, Math.max(min, Math.round(value / step) * step)).toFixed(decimals));
}

function worldBounds(world: OpenWorld): Bounds {
	const { width, height, quantum } = world.meta.surface;
	return {
		minX: (-width / 2) * quantum,
		minY: (-height / 2) * quantum,
		maxX: (width / 2) * quantum,
		maxY: (height / 2) * quantum,
	};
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
	/** What the world has tuned for itself: setting id to value. */
	settings = $state.raw<SettingValues>(NO_SETTINGS);
	/** Whether the world settings panel is showing. */
	settingsOpen = $state(false);
	/** The class each area tool paints; null clears. */
	areaClass = $state<Record<AreaLayerId, string | null>>({ relief: null, cover: null });
	/** Records that failed validation; skipped, never allowed to break the editor. */
	quarantined = $state(0);
	tool = $state<ToolId>('land');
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

	constructor(world: OpenWorld, engine: Engine) {
		this.world = world;
		this.#engine = engine;
		this.bounds = worldBounds(world);
		this.frame = { quantumM: world.meta.surface.quantum, seed: world.meta.seed };
		this.content = resolveContentPack(world.meta.packs);
		this.areaClass = {
			relief: this.content.relief[0]?.id ?? null,
			cover: this.content.cover[0]?.id ?? null,
		};
		this.view = centeredView(this.bounds, HOME_MAGNIFICATION);
		world.doc.on('update', this.#onDocUpdate);
		world.session.undo.on('stack-item-added', this.#onUndoStack);
		world.session.undo.on('stack-item-popped', this.#onUndoStack);
		this.refresh();
	}

	destroy(): void {
		this.world.doc.off('update', this.#onDocUpdate);
		this.world.session.undo.off('stack-item-added', this.#onUndoStack);
		this.world.session.undo.off('stack-item-popped', this.#onUndoStack);
		void this.#engine.close(this.world.summary.id);
	}

	/** Total strokes across every layer. */
	get strokeCount(): number {
		return this.layers.surface.length + this.layers.relief.length + this.layers.cover.length;
	}

	/** What a painting tool paints right now, or undefined for tools that don't paint. */
	paintTarget(tool: ToolDef): PaintTarget | undefined {
		const paints = tool.paints;
		if (!paints) return undefined;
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

	paint(target: PaintTarget, shape: Ring[], corridorM: number): void {
		paintStroke(this.world.session, {
			id: `op_${crypto.randomUUID()}`,
			target,
			shape,
			corridorM,
			roughness: DEFAULT_ROUGHNESS,
			now: Date.now(),
		});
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
		if (!setting) return;
		const stepped = toStep(setting, value);
		const packs = setting.read(worldConfig(this.style));
		setWorldSetting(this.world.session, { id, value: stepped === packs ? null : stepped });
	}

	/** Goes back to the packs' value for a setting. */
	resetSetting(id: string): void {
		setWorldSetting(this.world.session, { id, value: null });
	}

	/** Whether the world is drawn in color. */
	get colorShown(): boolean {
		return this.style === COLOR_STYLE;
	}

	/** Draws the world in color, or without: one undo step. */
	toggleColor(): void {
		setWorldStyle(this.world.session, (this.colorShown ? DEFAULT_STYLE : COLOR_STYLE).id);
	}

	undo(): void {
		this.world.session.undo.undo();
	}

	redo(): void {
		this.world.session.undo.redo();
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

	private refresh(): void {
		const { layers, style, settings, quarantined } = readWorld(this.world.doc);
		if (quarantined.length > 0 && quarantined.length !== this.quarantined) {
			console.warn('Skipped unreadable map records', quarantined);
		}
		this.quarantined = quarantined.length;
		this.layers = layers;
		this.style = resolveStyle(style);
		this.settings = settings;
		this.syncUndoState();
		this.revision += 1;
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
				const { scene } = await this.#engine.derive(this.world.summary.id, {
					layers: this.layers,
					frame: this.frame,
					view: { extent: this.bounds, metersPerMm: METERS_PER_MM },
					style,
					content: this.content,
					settings: this.settings,
				});
				this.scene = scene;
				this.sceneStyle = style;
				this.#ground = groundSource(scene.items, scene.sea);
				this.sceneRevision = revision;
			}
		} finally {
			this.#deriving = false;
		}
	}
}
