import type { SurfaceOp, SurfaceValue } from '@map/engine';
import { inkStyle } from '@map/packs';
import type { Ring, Scene } from '@map/scene';
import {
	BRUSH_DEFAULT_PX,
	BRUSH_MAX_PX,
	BRUSH_MIN_PX,
	BRUSH_STEP,
	DEFAULT_ROUGHNESS,
	HOME_MAGNIFICATION,
	METERS_PER_MM,
	WORLD,
	WORLD_FRAME,
	ZOOM_STEP,
} from './config';
import type { Derive } from './engine-client';
import type { ToolId } from './tools';
import { centeredView, type Point, type View, type Viewport, zoomAt } from './view';

export class Editor {
	ops = $state.raw<SurfaceOp[]>([]);
	private redoStack = $state.raw<SurfaceOp[]>([]);
	tool = $state<ToolId>('land');
	brushPx = $state(BRUSH_DEFAULT_PX);
	view = $state.raw<View>(centeredView(WORLD, HOME_MAGNIFICATION));
	viewport = $state.raw<Viewport>({ widthPx: 1, heightPx: 1 });

	/** The latest derived map. Lags `ops` briefly while the engine works off the main thread. */
	scene = $state.raw<Scene>({ metersPerMm: METERS_PER_MM, extent: WORLD, items: [] });
	/** Increments on every change to `ops`. */
	revision = $state(0);
	/** Revision that `scene` reflects. */
	sceneRevision = $state(0);

	readonly canUndo = $derived(this.ops.length > 0);
	readonly canRedo = $derived(this.redoStack.length > 0);

	readonly #derive: Derive;

	constructor(derive: Derive) {
		this.#derive = derive;
	}

	paint(value: SurfaceValue, shape: Ring[], corridorM: number): void {
		const op: SurfaceOp = {
			id: crypto.randomUUID(),
			value,
			shape,
			corridorM,
			roughness: DEFAULT_ROUGHNESS,
		};
		this.redoStack = [];
		this.setOps([...this.ops, op]);
	}

	undo(): void {
		const last = this.ops.at(-1);
		if (!last) return;
		this.redoStack = [...this.redoStack, last];
		this.setOps(this.ops.slice(0, -1));
	}

	redo(): void {
		const next = this.redoStack.at(-1);
		if (!next) return;
		this.redoStack = this.redoStack.slice(0, -1);
		this.setOps([...this.ops, next]);
	}

	resizeBrush(direction: 1 | -1): void {
		const scaled = direction > 0 ? this.brushPx * BRUSH_STEP : this.brushPx / BRUSH_STEP;
		this.brushPx = Math.min(BRUSH_MAX_PX, Math.max(BRUSH_MIN_PX, Math.round(scaled)));
	}

	zoomBy(factor: number, screen?: Point): void {
		const anchor = screen ?? { x: this.viewport.widthPx / 2, y: this.viewport.heightPx / 2 };
		this.view = zoomAt(this.view, factor, anchor, WORLD, this.viewport);
	}

	zoomIn(): void {
		this.zoomBy(ZOOM_STEP);
	}

	zoomOut(): void {
		this.zoomBy(1 / ZOOM_STEP);
	}

	fitWorld(): void {
		this.view = centeredView(WORLD);
	}

	private setOps(ops: SurfaceOp[]): void {
		this.ops = ops;
		this.revision += 1;
		const revision = this.revision;
		this.#derive({
			ops,
			frame: WORLD_FRAME,
			view: { extent: WORLD, metersPerMm: METERS_PER_MM },
			style: inkStyle,
		}).then(({ scene }) => {
			// Results can arrive out of order; only the newest revision is shown.
			if (revision < this.sceneRevision) return;
			this.scene = scene;
			this.sceneRevision = revision;
		});
	}
}
