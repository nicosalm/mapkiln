import { paintStroke, readSurface } from '@map/doc';
import type { SurfaceOp, SurfaceValue } from '@map/engine';
import { inkStyle } from '@map/packs';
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
import { type GridMode, nextGridMode, readGridMode, saveGridMode } from './grid';
import { constrainToAngles, type Measurement } from './measure';
import { type GridLevel, gridLevels, type ScaleBar, scaleBar } from './scale';
import type { ToolId } from './tools';
import { centeredView, type Point, pixelsPerMeter, type View, type Viewport, zoomAt } from './view';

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

	ops = $state.raw<SurfaceOp[]>([]);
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

	/** The latest derived map. Lags `ops` briefly while the engine works off the main thread. */
	scene = $state.raw<Scene>({
		metersPerMm: METERS_PER_MM,
		extent: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
		items: [],
	});
	/** Increments on every change to `ops`. */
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

	paint(value: SurfaceValue, shape: Ring[], corridorM: number): void {
		paintStroke(this.world.session, {
			id: `op_${crypto.randomUUID()}`,
			value,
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

	preview(candidate: SurfaceOp): Promise<Ring[]> {
		return this.#engine.preview(this.world.summary.id, candidate);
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
		const { ops, quarantined } = readSurface(this.world.doc);
		if (quarantined.length > 0 && quarantined.length !== this.quarantined) {
			console.warn('Skipped unreadable map records', quarantined);
		}
		this.quarantined = quarantined.length;
		this.ops = ops;
		this.syncUndoState();
		this.revision += 1;
		const revision = this.revision;
		this.#engine
			.derive(this.world.summary.id, {
				ops,
				frame: this.frame,
				view: { extent: this.bounds, metersPerMm: METERS_PER_MM },
				style: inkStyle,
			})
			.then(({ scene }) => {
				// Results can arrive out of order; only the newest revision is shown.
				if (revision < this.sceneRevision) return;
				this.scene = scene;
				this.sceneRevision = revision;
			});
	}
}
