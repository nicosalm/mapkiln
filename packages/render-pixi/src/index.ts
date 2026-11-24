// Screen backend: draws a scene list with PixiJS. Geometry is placed relative to the extent's
// center and in kilometers, so float32 GPU coordinates stay precise on continental worlds.
import {
	type Bounds,
	type ColorRole,
	type Ring,
	type Scene,
	SURFACE_TILE_CELLS,
	type SurfaceItem,
} from '@map/scene';
import { AlphaFilter, Application, Container, Graphics } from 'pixi.js';
import { SurfaceRenderer } from './surface';

export type ResolvedPalette = Record<ColorRole, string>;

export interface ViewTransform {
	/** World point (meters) shown at the center of the canvas. */
	centerX: number;
	centerY: number;
	pixelsPerMeter: number;
}

export interface OverlayStyle {
	cursorColor: number;
	trailColor: number;
	trailAlpha: number;
	cursorWidthPx: number;
	measureColor: number;
	measureWidthPx: number;
	/** Length of the ticks across each end of a measured line. */
	measureTickPx: number;
}

/** An alignment grid over the map: an editing aid, never part of the scene or exports. */
export interface GridLevel {
	/** Lines sit at multiples of this distance, anchored to the world. */
	spacingM: number;
	alpha: number;
}

export interface GridOverlay {
	/** Finest first. Each spacing divides the next; a line is drawn once, by its coarsest level. */
	levels: GridLevel[];
	/** The grid stops at the world's edge. */
	extent: Bounds;
	color: number;
	lineWidthPx: number;
}

export interface Overlay {
	cursor?: { x: number; y: number; radiusM: number };
	/**
	 * What the brush stroke paints so far, as rings that may overlap: shown as one even tone
	 * until the map itself shows the stroke.
	 */
	trail?: Ring[];
	/** A measured distance: a straight line with a tick across each end. */
	measure?: { from: { x: number; y: number }; to: { x: number; y: number } };
}

const LOCAL_UNIT_M = 1000;
/** A ring needs three points, each an x and a y, to enclose anything. */
const MIN_RING_VALUES = 6;

interface Drawn {
	key: string | undefined;
	graphics: Container;
	/** Frees what the item holds on the GPU. */
	release: () => void;
}

export class MapRenderer {
	private readonly app: Application;
	private readonly world = new Container();
	private readonly content = new Container();
	private readonly overlay = new Graphics();
	private readonly trail = new Graphics();
	private readonly trailFade = new AlphaFilter();
	private readonly grid = new Graphics();
	private gridSpec: GridOverlay | undefined;
	private origin = { x: 0, y: 0 };
	/** What each scene item was drawn as, so unchanged items are kept between scenes. */
	private drawn = new Map<string, Drawn>();
	private drawnPaletteKey = '';
	private view: ViewTransform = { centerX: 0, centerY: 0, pixelsPerMeter: 1 };
	private readonly surface = new SurfaceRenderer();
	/** Size of a surface cell in meters in the scene drawn, or 0 when it is empty. */
	private surfaceCellM = 0;

	private constructor(app: Application) {
		this.app = app;
		this.trail.filters = [this.trailFade];
		this.world.addChild(this.content, this.grid, this.trail, this.overlay);
		app.stage.addChild(this.world);
	}

	static async create(host: HTMLElement, background: number): Promise<MapRenderer> {
		const app = new Application();
		await app.init({
			resizeTo: host,
			antialias: true,
			background,
			resolution: window.devicePixelRatio,
			autoDensity: true,
			// The terrain's shader is written for WebGL2 (PLAN D35).
			preference: 'webgl',
		});
		host.appendChild(app.canvas);
		return new MapRenderer(app);
	}

	get canvas(): HTMLCanvasElement {
		return this.app.canvas;
	}

	setBackground(color: number): void {
		this.app.renderer.background.color = color;
	}

	/**
	 * Draws a scene. Items whose id and key match what is already drawn are kept as they are;
	 * everything else is rebuilt, so a local edit redraws only the tiles it touched.
	 */
	setScene(scene: Scene, palette: ResolvedPalette): void {
		const { minX, minY, maxX, maxY } = scene.extent;
		const origin = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
		const paletteKey = `${JSON.stringify(palette)}:${origin.x}:${origin.y}:${scene.metersPerMm}`;
		if (paletteKey !== this.drawnPaletteKey) this.clearDrawn();
		this.drawnPaletteKey = paletteKey;
		this.origin = origin;
		const [first] = scene.items;
		this.surfaceCellM = first?.cellM ?? 0;
		const next = new Map<string, Drawn>();
		const containers: Container[] = [];
		if (first) {
			this.surface.setLook(scene.terrain, first.cellM, palette);
			const sea = this.surface.setSea(scene.sea, first.cellM);
			if (sea && scene.sea) {
				const { cellM, originI, originJ, width, height } = scene.sea;
				sea.position.set(this.localX(originI * cellM), this.localY(originJ * cellM));
				sea.scale.set((width * cellM) / LOCAL_UNIT_M, (height * cellM) / LOCAL_UNIT_M);
				containers.push(sea);
			}
		}
		for (const item of scene.items) {
			const previous = this.drawn.get(item.id);
			const reusable = previous && item.key !== undefined && previous.key === item.key;
			const entry = reusable ? previous : this.drawSurface(item);
			if (previous && !reusable) previous.release();
			next.set(item.id, entry);
			containers.push(entry.graphics);
		}
		for (const [id, entry] of this.drawn) {
			if (!next.has(id)) entry.release();
		}
		this.drawn = next;
		this.content.removeChildren();
		if (containers.length > 0) this.content.addChild(...containers);
		this.applyView();
	}

	private clearDrawn(): void {
		this.content.removeChildren();
		for (const entry of this.drawn.values()) entry.release();
		this.drawn.clear();
	}

	setView(view: ViewTransform): void {
		this.view = view;
		this.applyView();
	}

	setGrid(grid: GridOverlay | undefined): void {
		this.gridSpec = grid;
		this.drawGrid();
	}

	setOverlay(overlay: Overlay, style: OverlayStyle): void {
		const g = this.overlay.clear();
		// The trail's rings overlap, so they are filled solid and faded together as one layer.
		const trail = this.trail.clear();
		this.trailFade.alpha = style.trailAlpha;
		for (const ring of overlay.trail ?? []) {
			if (ring.length >= MIN_RING_VALUES) trail.poly(this.local(ring), true).fill(style.trailColor);
		}
		if (overlay.measure) this.drawMeasure(g, overlay.measure, style);
		if (overlay.cursor) {
			const { x, y, radiusM } = overlay.cursor;
			const scale = this.view.pixelsPerMeter * LOCAL_UNIT_M;
			g.circle(this.localX(x), this.localY(y), radiusM / LOCAL_UNIT_M).stroke({
				color: style.cursorColor,
				width: style.cursorWidthPx / scale,
			});
		}
	}

	private drawMeasure(
		g: Graphics,
		{ from, to }: NonNullable<Overlay['measure']>,
		style: OverlayStyle,
	): void {
		const pxToLocal = 1 / (this.view.pixelsPerMeter * LOCAL_UNIT_M);
		const ax = this.localX(from.x);
		const ay = this.localY(from.y);
		const bx = this.localX(to.x);
		const by = this.localY(to.y);
		const length = Math.hypot(bx - ax, by - ay);
		g.moveTo(ax, ay).lineTo(bx, by);
		if (length > 0) {
			const half = (style.measureTickPx / 2) * pxToLocal;
			const nx = (-(by - ay) / length) * half;
			const ny = ((bx - ax) / length) * half;
			g.moveTo(ax - nx, ay - ny).lineTo(ax + nx, ay + ny);
			g.moveTo(bx - nx, by - ny).lineTo(bx + nx, by + ny);
		}
		g.stroke({ color: style.measureColor, width: style.measureWidthPx * pxToLocal, cap: 'round' });
	}

	destroy(): void {
		this.clearDrawn();
		this.surface.destroy();
		this.app.destroy(true, { children: true });
	}

	/** Only the visible part of the grid is drawn, so it is redrawn whenever the view moves. */
	private drawGrid(): void {
		const g = this.grid.clear();
		const spec = this.gridSpec;
		if (!spec) return;
		const { pixelsPerMeter, centerX, centerY } = this.view;
		const halfWidthM = this.app.screen.width / 2 / pixelsPerMeter;
		const halfHeightM = this.app.screen.height / 2 / pixelsPerMeter;
		const visible = {
			minX: Math.max(spec.extent.minX, centerX - halfWidthM),
			maxX: Math.min(spec.extent.maxX, centerX + halfWidthM),
			minY: Math.max(spec.extent.minY, centerY - halfHeightM),
			maxY: Math.min(spec.extent.maxY, centerY + halfHeightM),
		};
		if (visible.minX > visible.maxX || visible.minY > visible.maxY) return;
		const pxToLocal = 1 / (pixelsPerMeter * LOCAL_UNIT_M);
		for (const [index, level] of spec.levels.entries()) {
			if (level.alpha <= 0) continue;
			const coarser = spec.levels[index + 1];
			const ratio = coarser ? Math.round(coarser.spacingM / level.spacingM) : 0;
			const ownedByCoarser = (k: number) => ratio > 0 && k % ratio === 0;
			this.gridLines(g, level.spacingM, visible, ownedByCoarser);
			g.stroke({ color: spec.color, alpha: level.alpha, width: spec.lineWidthPx * pxToLocal });
		}
	}

	private gridLines(
		g: Graphics,
		spacingM: number,
		visible: Bounds,
		ownedByCoarser: (k: number) => boolean,
	): void {
		const { minX, maxX, minY, maxY } = visible;
		for (let i = Math.ceil(minX / spacingM); i <= Math.floor(maxX / spacingM); i++) {
			if (ownedByCoarser(i)) continue;
			const x = this.localX(i * spacingM);
			g.moveTo(x, this.localY(minY)).lineTo(x, this.localY(maxY));
		}
		for (let j = Math.ceil(minY / spacingM); j <= Math.floor(maxY / spacingM); j++) {
			if (ownedByCoarser(j)) continue;
			const y = this.localY(j * spacingM);
			g.moveTo(this.localX(minX), y).lineTo(this.localX(maxX), y);
		}
	}

	private localX(x: number): number {
		return (x - this.origin.x) / LOCAL_UNIT_M;
	}

	private localY(y: number): number {
		return (y - this.origin.y) / LOCAL_UNIT_M;
	}

	private applyView(): void {
		this.drawGrid();
		this.surface.setCellPixels(
			this.surfaceCellM * this.view.pixelsPerMeter * this.app.renderer.resolution,
		);
		const scale = this.view.pixelsPerMeter * LOCAL_UNIT_M;
		this.world.scale.set(scale);
		this.world.position.set(
			this.app.screen.width / 2 - ((this.view.centerX - this.origin.x) / LOCAL_UNIT_M) * scale,
			this.app.screen.height / 2 - ((this.view.centerY - this.origin.y) / LOCAL_UNIT_M) * scale,
		);
	}

	private local(ring: Ring): number[] {
		const points = new Array<number>(ring.length);
		for (let i = 0; i < ring.length; i += 2) {
			points[i] = ((ring[i] ?? 0) - this.origin.x) / LOCAL_UNIT_M;
			points[i + 1] = ((ring[i + 1] ?? 0) - this.origin.y) / LOCAL_UNIT_M;
		}
		return points;
	}

	private drawSurface(item: SurfaceItem): Drawn {
		const { mesh, release } = this.surface.draw(item);
		const tileM = item.cellM * SURFACE_TILE_CELLS;
		mesh.position.set(this.localX(item.ti * tileM), this.localY(item.tj * tileM));
		mesh.scale.set(item.cellM / LOCAL_UNIT_M);
		return { key: item.key, graphics: mesh, release };
	}
}
