// Screen backend: draws a scene list with PixiJS. Geometry is placed relative to the extent's
// center and in kilometers, so float32 GPU coordinates stay precise on continental worlds.
import {
	type Bounds,
	type ColorRole,
	type Ring,
	type Scene,
	type SceneItem,
	sortByLayer,
} from '@map/scene';
import { Application, Container, Graphics } from 'pixi.js';

export type ResolvedPalette = Record<ColorRole, string>;

export interface ViewTransform {
	/** World point (meters) shown at the center of the canvas. */
	centerX: number;
	centerY: number;
	pixelsPerMeter: number;
}

export interface OverlayStyle {
	cursorColor: number;
	previewColor: number;
	previewAlpha: number;
	/** The instant brush trail, drawn lighter beneath the exact preview. */
	trailAlpha: number;
	/** Crisp outline around the exact preview, so its shape reads at a glance. */
	previewOutlineWidthPx: number;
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
	kind: 'dots' | 'lines';
	/** Finest first. Each spacing divides the next; a line is drawn once, by its coarsest level. */
	levels: GridLevel[];
	/** The grid stops at the world's edge. */
	extent: Bounds;
	color: number;
	lineWidthPx: number;
	dotRadiusPx: number;
}

export interface Overlay {
	cursor?: { x: number; y: number; radiusM: number };
	/** The brush stroke as drawn so far: instant feedback while the exact preview catches up. */
	trail?: Ring;
	/** Area a stroke will change: outer rings wind positive, holes negative. */
	preview?: Ring[];
	/** A measured distance: a straight line with a tick across each end. */
	measure?: { from: { x: number; y: number }; to: { x: number; y: number } };
}

function signedArea(ring: Ring): number {
	let twice = 0;
	const n = ring.length / 2;
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n;
		twice +=
			(ring[i * 2] ?? 0) * (ring[j * 2 + 1] ?? 0) - (ring[j * 2] ?? 0) * (ring[i * 2 + 1] ?? 0);
	}
	return twice / 2;
}

function contains(ring: Ring, x: number, y: number): boolean {
	let inside = false;
	const n = ring.length / 2;
	for (let i = 0, j = n - 1; i < n; j = i++) {
		const xi = ring[i * 2] ?? 0;
		const yi = ring[i * 2 + 1] ?? 0;
		const xj = ring[j * 2] ?? 0;
		const yj = ring[j * 2 + 1] ?? 0;
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}

const LOCAL_UNIT_M = 1000;

export class MapRenderer {
	private readonly app: Application;
	private readonly world = new Container();
	private readonly content = new Container();
	private readonly overlay = new Graphics();
	private readonly grid = new Graphics();
	private gridSpec: GridOverlay | undefined;
	private origin = { x: 0, y: 0 };
	private view: ViewTransform = { centerX: 0, centerY: 0, pixelsPerMeter: 1 };

	private constructor(app: Application) {
		this.app = app;
		this.world.addChild(this.content, this.grid, this.overlay);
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

	setScene(scene: Scene, palette: ResolvedPalette): void {
		const { minX, minY, maxX, maxY } = scene.extent;
		this.origin = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
		for (const child of this.content.removeChildren()) child.destroy();
		for (const item of sortByLayer(scene.items)) {
			this.content.addChild(this.drawItem(item, scene, palette));
		}
		this.applyView();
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
		if (overlay.trail && overlay.trail.length >= 6) {
			g.poly(this.local(overlay.trail), true).fill({
				color: style.previewColor,
				alpha: style.trailAlpha,
			});
		}
		const rings = (overlay.preview ?? []).filter((ring) => ring.length >= 6);
		const holes = rings.filter((ring) => signedArea(ring) < 0);
		for (const outer of rings.filter((ring) => signedArea(ring) > 0)) {
			g.poly(this.local(outer), true).fill({
				color: style.previewColor,
				alpha: style.previewAlpha,
			});
			for (const hole of holes) {
				if (contains(outer, hole[0] ?? 0, hole[1] ?? 0)) g.poly(this.local(hole), true).cut();
			}
		}
		const outlineWidth = style.previewOutlineWidthPx / (this.view.pixelsPerMeter * LOCAL_UNIT_M);
		for (const ring of rings) {
			g.poly(this.local(ring), true).stroke({
				color: style.previewColor,
				width: outlineWidth,
				join: 'round',
			});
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
			if (spec.kind === 'lines') {
				this.gridLines(g, level.spacingM, visible, ownedByCoarser);
				g.stroke({ color: spec.color, alpha: level.alpha, width: spec.lineWidthPx * pxToLocal });
			} else {
				this.gridDots(g, level.spacingM, visible, ownedByCoarser, spec.dotRadiusPx * pxToLocal);
				g.fill({ color: spec.color, alpha: level.alpha });
			}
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

	private gridDots(
		g: Graphics,
		spacingM: number,
		visible: Bounds,
		ownedByCoarser: (k: number) => boolean,
		radius: number,
	): void {
		const { minX, maxX, minY, maxY } = visible;
		for (let i = Math.ceil(minX / spacingM); i <= Math.floor(maxX / spacingM); i++) {
			for (let j = Math.ceil(minY / spacingM); j <= Math.floor(maxY / spacingM); j++) {
				if (ownedByCoarser(i) && ownedByCoarser(j)) continue;
				g.circle(this.localX(i * spacingM), this.localY(j * spacingM), radius);
			}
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

	private drawItem(item: SceneItem, scene: Scene, palette: ResolvedPalette): Graphics {
		const g = new Graphics();
		const rings = item.rings.filter((ring) => ring.length >= 6);
		if (item.fill && item.closed) this.fillWithHoles(g, rings, palette[item.fill]);
		if (item.stroke) {
			const style = {
				color: palette[item.stroke.color],
				width: (item.stroke.widthMm * scene.metersPerMm) / LOCAL_UNIT_M,
				join: 'round' as const,
				cap: 'round' as const,
			};
			for (const ring of rings) g.poly(this.local(ring), item.closed).stroke(style);
		}
		return g;
	}

	/** Outer rings wind positive and holes negative (Clipper's convention); holes are cut out. */
	private fillWithHoles(g: Graphics, rings: Ring[], color: string): void {
		const holes = rings.filter((ring) => signedArea(ring) < 0);
		for (const outer of rings.filter((ring) => signedArea(ring) > 0)) {
			g.poly(this.local(outer), true).fill(color);
			for (const hole of holes) {
				if (contains(outer, hole[0] ?? 0, hole[1] ?? 0)) g.poly(this.local(hole), true).cut();
			}
		}
	}
}
