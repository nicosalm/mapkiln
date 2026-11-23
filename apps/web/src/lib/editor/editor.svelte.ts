import { type PaintTarget, paintStroke, readWorld } from '@map/doc';
import { type AreaLayerId, groundY, type SurfaceLookup, type WorldLayers } from '@map/engine';
import { type ContentPack, resolveContentPack, resolveStyle, type StylePack } from '@map/packs';
import type { Bounds, Ring, Scene } from '@map/scene';
import type { OpenWorld } from '../worlds/worlds';
import { type BrushSizing, brushSizing } from './brush';
import {
	BRUSH_DEFAULT_PX,
	BRUSH_MAX_PX,
	BRUSH_MIN_PX,
	BRUSH_STEP,
	DEFAULT_ROUGHNESS,
	GRID_DOT_FADE_START_PX,
	GRID_FADE_START_PX,
	GRID_FULL_PX,
	HOME_MAGNIFICATION,
	METERS_PER_MM,
	ZOOM_STEP,
} from './config';
import type { Engine } from './engine-client';
import type { PreviewRequest } from './engine-sessions';
import { type GridMode, nextGridMode, readGridMode, saveGridMode } from './grid';
import { constrainToAngles, type Measurement } from './measure';
import { type GridLevel, gridLevels, type ScaleBar, scaleBar } from './scale';
import type { ToolDef, ToolId } from './tools';
import { centeredView, type Point, pixelsPerMeter, type View, type Viewport, zoomAt } from './view';

/** One choice in a painting tool's options: a class, or null to clear the layer. */
export interface AreaOption {
	value: string | null;
	label: string;
}

const CLEAR_LABEL = 'Clear';
const NO_LAYERS: WorldLayers = { surface: [], relief: [], cover: [] };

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
	readonly style: StylePack;

	/** Every stroke in the world, per paint layer. */
	layers = $state.raw<WorldLayers>(NO_LAYERS);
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
	grid = $state<GridMode>(readGridMode());
	/** The brush size the user chose. */
	brushPx = $state(BRUSH_DEFAULT_PX);
	view = $state.raw<View>({ centerX: 0, centerY: 0, magnification: HOME_MAGNIFICATION });
	viewport = $state.raw<Viewport>({ widthPx: 1, heightPx: 1 });
	canUndo = $state(false);
	canRedo = $state(false);
	/** Whether every change is committed to this browser's storage. */
	saveState = $state<'saved' | 'saving'>('saved');
	#pendingSaves = 0;

	/** The latest derived map. Lags `layers` briefly while the engine works off the main thread. */
	scene = $state.raw<Scene>({
		metersPerMm: METERS_PER_MM,
		extent: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
		items: [],
	});
	/** Where the ground is drawn in the tilted view, as of the latest scene. */
	surface = $state.raw<SurfaceLookup>({ cellM: 1, tileCells: 1, tiles: [] });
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
		this.style = resolveStyle(world.meta.defaultStyle);
		this.areaClass = {
			relief: this.content.relief[0]?.id ?? null,
			cover: this.content.cover[0]?.id ?? null,
		};
		this.view = centeredView(this.bounds, HOME_MAGNIFICATION);
		this.scene = { metersPerMm: METERS_PER_MM, extent: this.bounds, items: [] };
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

	undo(): void {
		this.world.session.undo.undo();
	}

	redo(): void {
		this.world.session.undo.redo();
	}

	preview(request: PreviewRequest): Promise<Ring[]> {
		return this.#engine.preview(this.world.summary.id, request);
	}

	/**
	 * The point on the ground drawn at a point on the page. The terrain is tilted, so high
	 * ground appears lifted: a pointer over a mountain means the mountain, not what lies
	 * behind it.
	 */
	groundPoint(page: Point): Point {
		return { x: page.x, y: groundY(this.surface, page.x, page.y) };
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
		if (this.grid === 'off') return [];
		const fadeStartPx = this.grid === 'dots' ? GRID_DOT_FADE_START_PX : GRID_FADE_START_PX;
		return gridLevels(this.pixelsPerMeter, fadeStartPx, GRID_FULL_PX);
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

	cycleGrid(): void {
		this.grid = nextGridMode(this.grid);
		saveGridMode(this.grid);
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
		const { layers, quarantined } = readWorld(this.world.doc);
		if (quarantined.length > 0 && quarantined.length !== this.quarantined) {
			console.warn('Skipped unreadable map records', quarantined);
		}
		this.quarantined = quarantined.length;
		this.layers = layers;
		this.syncUndoState();
		this.revision += 1;
		const revision = this.revision;
		this.#engine
			.derive(this.world.summary.id, {
				layers,
				frame: this.frame,
				view: { extent: this.bounds, metersPerMm: METERS_PER_MM },
				style: this.style,
				content: this.content,
			})
			.then(({ scene, surface }) => {
				// Results can arrive out of order; only the newest revision is shown.
				if (revision < this.sceneRevision) return;
				this.scene = scene;
				this.surface = surface;
				this.sceneRevision = revision;
			});
	}
}
