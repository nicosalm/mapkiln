// Screen backend: draws a scene list with PixiJS. Geometry is placed relative to the extent's
// center and in kilometers, so float32 GPU coordinates stay precise on continental worlds.
import { type ColorRole, type Ring, type Scene, type SceneItem, sortByLayer } from '@map/scene';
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
	cursorWidthPx: number;
}

export interface Overlay {
	cursor?: { x: number; y: number; radiusM: number };
	/** Area a stroke will change: outer rings wind positive, holes negative. */
	preview?: Ring[];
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
	private origin = { x: 0, y: 0 };
	private view: ViewTransform = { centerX: 0, centerY: 0, pixelsPerMeter: 1 };

	private constructor(app: Application) {
		this.app = app;
		this.world.addChild(this.content, this.overlay);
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

	setOverlay(overlay: Overlay, style: OverlayStyle): void {
		const g = this.overlay.clear();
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
		if (overlay.cursor) {
			const { x, y, radiusM } = overlay.cursor;
			const scale = this.view.pixelsPerMeter * LOCAL_UNIT_M;
			g.circle(
				(x - this.origin.x) / LOCAL_UNIT_M,
				(y - this.origin.y) / LOCAL_UNIT_M,
				radiusM / LOCAL_UNIT_M,
			).stroke({
				color: style.cursorColor,
				width: style.cursorWidthPx / scale,
			});
		}
	}

	destroy(): void {
		this.app.destroy(true, { children: true });
	}

	private applyView(): void {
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
