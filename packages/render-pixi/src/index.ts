// Screen backend: draws a scene list with PixiJS. Geometry is placed relative to the extent's
// center and in kilometers, so float32 GPU coordinates stay precise on continental worlds.

import type { PieceArtSet } from '@map/pieces';
import {
	type Bounds,
	type ColorRole,
	type ColorScheme,
	type LineItem,
	type MarkItem,
	type MarkShape,
	pageBounds,
	type Ring,
	type Scene,
	type SeaField,
	SURFACE_TILE_CELLS,
	type SurfaceItem,
} from '@map/scene';
import type { FaceSet } from '@map/text';
import { AlphaFilter, Application, Container, Graphics, Ticker } from 'pixi.js';
import 'pixi.js/filters';
import { DotGrid } from './dot-grid';
import { EVERY_SIZE, type HeldLabel, LabelRenderer } from './labels';
import { cutsOf, linePlaced, paintLines, paintStroke } from './lines';
import { markPlaced, paintMark } from './marks';
import { newGraphics, PARTS_ACROSS, Parts, type Placed } from './parts';
import { type HeldPiece, PieceRenderer } from './pieces';
import { StrokeDrawing, StrokeInk } from './strokes';
import { SurfaceRenderer, seaBounds } from './surface';

export type { HeldPiece } from './pieces';

export type ResolvedPalette = Record<ColorRole, string>;

export interface ViewTransform {
	/** World point (meters) shown at the center of the canvas. */
	centerX: number;
	centerY: number;
	pixelsPerMeter: number;
}

export interface OverlayStyle {
	trailColor: number;
	trailAlpha: number;
	/** How faint a band along a line is. */
	bandAlpha: number;
	measureColor: number;
	measureWidthPx: number;
	/** Length of the ticks across each end of a measured line. */
	measureTickPx: number;
	/** How strongly a mark not yet on the map shows. */
	markAlpha: number;
	/** The ring round a mark that stands on what it was put near. */
	snapColor: number;
	snapWidthPx: number;
}

/**
 * The part of the page the open sea is drawn on: its floor's grid, which lies round the land
 * alone, and the world with what is seen past its edge. Without it the water's texture would
 * stop at the grid's edge, out at sea.
 */
function openSea(sea: SeaField, extent: Bounds): Bounds {
	const floor = seaBounds(sea);
	const pastX = (extent.maxX - extent.minX) * SEA_PAST_WORLD;
	const pastY = (extent.maxY - extent.minY) * SEA_PAST_WORLD;
	return {
		minX: Math.min(floor.minX, extent.minX - pastX),
		minY: Math.min(floor.minY, extent.minY - pastY),
		maxX: Math.max(floor.maxX, extent.maxX + pastX),
		maxY: Math.max(floor.maxY, extent.maxY + pastY),
	};
}

/** An alignment grid over the map: an editing aid, never part of the scene or exports. */
export interface GridLevel {
	/** Lines or dots sit at multiples of this distance, anchored to the world. */
	spacingM: number;
	alpha: number;
}

/** Lines across the map, or a dot where each pair of lines would cross. */
export type GridMark = { kind: 'lines'; widthPx: number } | { kind: 'dots'; radiusPx: number };

export interface GridOverlay {
	/** Finest first. Each spacing divides the next; a line or dot is drawn once, by its coarsest level. */
	levels: GridLevel[];
	/** The grid stops at the world's edge. */
	extent: Bounds;
	color: number;
	mark: GridMark;
}

/** The outline of something on the map, where it is drawn on the page: an editing aid. */
export interface Outline {
	/** Closed rings and open lines, in world meters on the page. */
	rings: readonly Ring[];
	lines: readonly Ring[];
	color: number;
	alpha: number;
	widthPx: number;
}

/** A band along a line of the map, such as a road: an editing aid, wider than the line and under it. */
export interface Band {
	/** Open lines, in world meters on the page. */
	lines: readonly Ring[];
	color: number;
	widthPx: number;
}

export interface Overlay {
	/** Along what is pointed at or selected of the map's lines: under the lines, so their ink and dashes show. */
	bands?: readonly Band[];
	/**
	 * What is pointed at or selected, drawn in order over the scene's lines and under its marks
	 * and names: what is selected is shown, and what is drawn over it stays whole.
	 */
	outlines?: readonly Outline[];
	/**
	 * What the brush stroke paints so far, as rings that may overlap but never cross themselves:
	 * shown as one even tone until the map itself shows the stroke. A ring wound clockwise is a
	 * hole in the counter-clockwise ring before it.
	 */
	trail?: Ring[];
	/** A measured distance: a straight line with a tick across each end. */
	measure?: { from: { x: number; y: number }; to: { x: number; y: number } };
	/**
	 * Marks that are not on the map yet: one about to be put there, or being moved. Each is
	 * drawn where it would stand, in the colors of the scene drawn, and `snapped` rings the
	 * one that would stand on something it was put near.
	 */
	marks?: readonly OverlayMark[];
	/**
	 * Rings round what is already on the map and would be held on to: the settlement a route
	 * being drawn would begin at, the point of another route it would join.
	 */
	snaps?: readonly OverlaySnap[];
}

/** A snap ring as the overlay draws it: about a point of the page, in world meters. */
export interface OverlaySnap {
	x: number;
	y: number;
	radiusM: number;
}

/** A mark as the overlay draws it: where it is drawn on the page, in world meters. */
export interface OverlayMark {
	x: number;
	y: number;
	shapes: readonly MarkShape[];
	/** How far from the mark's point its snap ring is drawn; none for a mark that holds on to nothing. */
	snapRadiusM?: number;
}

const LOCAL_UNIT_M = 1000;
/**
 * The open sea is drawn past the world's edge by this many times the world's own size, every
 * way: the canvas shows no edge where the world ends, however far it is zoomed out.
 */
const SEA_PAST_WORLD = 1;
/** A preview leaves out no name's label. */
const NOTHING_HIDDEN: ReadonlySet<string> = new Set();
const HEX_RADIX = 16;

/** A palette's colors as the numbers the renderer draws with, by role. */
function colorIn(palette: ResolvedPalette): (role: ColorRole) => number {
	return (role) => Number.parseInt(palette[role].slice(1), HEX_RADIX);
}
/** A ring needs three points, each an x and a y, to enclose anything. */
const MIN_RING_VALUES = 6;
/** A line needs two points. */
const MIN_LINE_VALUES = 4;

/** Whether a ring winds clockwise in world coordinates: the hole of a ring that does not. */
function windsClockwise(ring: Ring): boolean {
	let twiceArea = 0;
	const n = ring.length / 2;
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n;
		twiceArea +=
			(ring[i * 2] ?? 0) * (ring[j * 2 + 1] ?? 0) - (ring[j * 2] ?? 0) * (ring[i * 2 + 1] ?? 0);
	}
	return twiceArea < 0;
}

interface Drawn {
	key: string | undefined;
	graphics: Container;
	/** Where on the page the item can draw, in world meters. */
	bounds: Bounds;
	/** Gives the item the detail the view now calls for; called while it is in view. */
	refine: () => void;
	/** Frees what the item holds on the GPU. */
	release: () => void;
}

/** A layer faded as one: drawn apart at the canvas's own resolution and smoothness, so its edges stay as fine. */
const fade = () => new AlphaFilter({ alpha: 1, resolution: 'inherit', antialias: 'inherit' });

export class MapRenderer {
	private readonly app: Application;
	private readonly world = new Container();
	/** Everything the map draws, under the sheet and the editing aids: what the sheet's frame cuts. */
	private readonly map = new Container();
	/** Where the sheet's frame cuts the map, as a mask; empty while nothing cuts it. */
	private readonly cut = new Graphics();
	private readonly content = new Container();
	private readonly overlay = new Graphics();
	/** The outlines of what is pointed at or selected, over the scene's lines and under its marks. */
	private readonly outlines = new Graphics();
	private readonly strokeInk = new StrokeInk();
	/** The bands along lines pointed at or selected, over the surface and under the scene's lines. */
	private readonly bands = new StrokeDrawing(this.strokeInk);
	/** Fades the bands as one layer, so one is as faint where its stretches meet. */
	private readonly bandFade = fade();
	private readonly trail = new Graphics();
	private readonly trailFade = fade();
	/** The scene's lines, over the surface and under its marks: every rim under every line's ink. */
	private readonly lineRims = new Container();
	private readonly lineInks = new Container();
	private readonly lineParts = new Parts<LineItem, StrokeDrawing>(
		[this.lineRims, this.lineInks],
		() => new StrokeDrawing(this.strokeInk),
	);
	/** The scene's marks, over its lines and under its labels. */
	private readonly markLayer = new Container();
	private readonly markParts = new Parts<MarkItem>([this.markLayer], newGraphics);
	/**
	 * The scene's labels, over everything else the scene draws and the outline of what is
	 * selected, and under every other editing aid.
	 */
	private readonly labels = new LabelRenderer();
	/** The labels drawn in place of the scene's own, if any. */
	private names?: readonly HeldLabel[];
	/** The names whose labels are not drawn for now, by their entities' ids. */
	private hiddenLabels: ReadonlySet<string> = new Set();
	/** The labels of what is selected, over the same labels in the map's own ink, or in their place. */
	private readonly chosenLabels = new LabelRenderer();
	private chosen: { labels: readonly HeldLabel[]; ink: string; halo: string } = {
		labels: [],
		ink: '',
		halo: '',
	};
	/**
	 * Labels not on the map yet, over the rest, where they would stand: a name taken in hand, or
	 * one the map has no room for.
	 */
	private readonly previewLabels = new LabelRenderer();
	private previewed: readonly HeldLabel[] = [];
	/** Fades the labels not on the map yet as one layer, so each glyph's halo and ink fade as one. */
	private readonly previewFade = fade();
	/** The sheet a print is laid on, flat over everything the map draws: its marks, then its words. */
	private readonly sheetMarks = new Graphics();
	private readonly sheetLabels = new LabelRenderer(EVERY_SIZE);
	/** The samples of pieces its legend shows, over its panel. */
	private readonly sheetPieces = new PieceRenderer(LOCAL_UNIT_M);
	/** The pieces that stand on the map, over its names. */
	private readonly pieces = new PieceRenderer(LOCAL_UNIT_M);
	private scene: Scene | undefined;
	/** See `cutsOf`. Made for the current scene when a band is first drawn over it. */
	private cutsOfScene: ReturnType<typeof cutsOf> | undefined;
	/** Where each line and mark is drawn, for as long as the scene's tilt is the one it was worked out for. */
	private placedAtLift = Number.NaN;
	private placedLines = new WeakMap<LineItem, Placed>();
	private placedMarks = new WeakMap<MarkItem, Placed>();
	/** Marks not yet on the map, faded together as one layer. */
	private readonly ghost = new Graphics();
	private readonly ghostFade = fade();
	/** The colors of the scene drawn: what marks over it are drawn in. */
	private palette: ResolvedPalette | undefined;
	private readonly grid = new Graphics();
	private readonly gridDots = new DotGrid();
	private gridSpec: GridOverlay | undefined;
	private origin = { x: 0, y: 0 };
	/** What each scene item was drawn as, so unchanged items are kept between scenes. */
	private drawn = new Map<string, Drawn>();
	private view: ViewTransform = { centerX: 0, centerY: 0, pixelsPerMeter: 1 };
	/** The frame the next drawing waits for, while one is due. */
	private frame: number | undefined;
	/** What waits for the next drawing. */
	private readonly afterDrawing: (() => void)[] = [];
	private readonly onResize = () => this.applyView();
	private readonly onContextRestored = () => this.requestRender();
	private readonly surface = new SurfaceRenderer();
	/** Size of a surface cell in meters in the scene drawn, or 0 when it is empty. */
	private surfaceCellM = 0;

	private constructor(app: Application) {
		this.app = app;
		this.ghost.filters = [this.ghostFade];
		this.map.addChild(
			this.content,
			this.bands,
			this.lineRims,
			this.lineInks,
			this.outlines,
			this.markLayer,
			this.labels.container,
			this.chosenLabels.container,
			this.previewLabels.container,
			this.pieces.container,
		);
		// The grid stops at the world's edge, under the sheet's words and marks.
		this.world.addChild(
			this.map,
			this.cut,
			this.grid,
			this.gridDots.mesh,
			this.sheetMarks,
			this.sheetPieces.container,
			this.sheetLabels.container,
			this.trail,
			this.ghost,
			this.overlay,
		);
		app.stage.addChild(this.world);
		app.renderer.on('resize', this.onResize);
		app.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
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
			// Nothing moves on its own: the map is drawn when something changes, not every frame.
			autoStart: false,
			// Of what Pixi comes with, only what is imported above. The editor works out for itself what a
			// pointer is over, and Pixi would go through everything drawn at each move to do the same.
			skipExtensionImports: true,
		});
		// Pixi wakes the page on every frame for its own housekeeping. It keeps house as the map is
		// drawn instead (`requestRender`), so that a map at rest leaves the page at rest.
		Ticker.system.autoStart = false;
		Ticker.system.stop();
		host.appendChild(app.canvas);
		return new MapRenderer(app);
	}

	get canvas(): HTMLCanvasElement {
		return this.app.canvas;
	}

	/**
	 * How many parts of the scene's lines and of its marks have been drawn anew so far: what a
	 * measurement reads to tell an edit that redrew one part from one that redrew them all.
	 */
	get partsPainted(): { lines: number; marks: number } {
		return { lines: this.lineParts.painted, marks: this.markParts.painted };
	}

	/** How many times the labels' triangles were built, and how many glyph fields drawn, in all. */
	get labelsBuilt(): { builds: number; fields: number } {
		return { builds: this.labels.builds, fields: this.labels.fieldsDrawn };
	}

	/** The faces the scene's labels are set in: without them none is drawn. */
	setFaces(faces: FaceSet): void {
		this.labels.setFaces(faces);
		this.chosenLabels.setFaces(faces);
		this.previewLabels.setFaces(faces);
		this.sheetLabels.setFaces(faces);
		this.pieces.setFaces(faces);
		if (this.scene && this.palette) this.drawSheet(this.scene, this.palette);
		this.redrawLabels();
	}

	/**
	 * Draws labels that are not on the map yet over those that are, until told otherwise: a
	 * name taken in hand, where letting it go would put it, or one the map has no room for,
	 * faded to `alpha` where it would stand put by hand.
	 */
	setPreviewLabels(labels: readonly HeldLabel[], alpha = 1): void {
		this.previewed = labels;
		this.previewFade.alpha = alpha;
		// A filter draws its layer apart first: none unless there is something to fade.
		const faded = alpha < 1 && labels.length > 0;
		this.previewLabels.container.filters = faded ? [this.previewFade] : null;
		this.redrawLabels();
	}

	/**
	 * Draws these labels in another ink and halo, each given as `#rrggbb`, until told otherwise:
	 * the names of what is selected. They are drawn even where `setHiddenLabels` leaves out the
	 * same names, so a name can be drawn larger here in place of its label on the map.
	 */
	setChosenLabels(labels: readonly HeldLabel[], ink: string, halo: string): void {
		this.chosen = { labels, ink, halo };
		if (!this.scene || !this.palette) return;
		this.drawChosenLabels(this.scene, this.palette);
		this.requestRender();
	}

	/**
	 * Leaves out the labels of these names, by their entities' ids, until told otherwise: a name
	 * being typed over its own label.
	 */
	setHiddenLabels(ids: ReadonlySet<string>): void {
		this.hiddenLabels = ids;
		this.pieces.setHidden(ids);
		this.redrawLabels();
	}

	/**
	 * Draws these labels in place of the scene's own until told otherwise, as the view zooms. A name
	 * that was not among the last ones takes `fadeMs` to appear, and one that no longer is takes as
	 * long to disappear.
	 */
	setNames(labels: readonly HeldLabel[] | undefined, fadeMs = 0): void {
		this.names = labels;
		this.redrawLabels(fadeMs);
	}

	/** The pieces' pictures before they are lit: without them none is drawn. */
	setPieceArt(art: PieceArtSet): void {
		this.pieces.setArt(art);
		this.sheetPieces.setArt(art);
		this.requestRender();
	}

	/** The pieces in someone's hand: drawn there, lifted, and not where they stand. */
	setHeldPieces(held: readonly HeldPiece[]): void {
		this.pieces.setHeld(held);
		this.requestRender();
	}

	private redrawLabels(fadeMs = 0): void {
		if (!this.scene || !this.palette) return;
		this.drawLabels(this.scene, this.palette, fadeMs);
		this.requestRender();
	}

	/**
	 * Draws the map with this many pixels of the screen to one of the page. It changes when the
	 * window goes to another screen, or the page is zoomed.
	 */
	setPixelRatio(ratio: number): void {
		const { renderer, screen } = this.app;
		if (ratio !== renderer.resolution) renderer.resize(screen.width, screen.height, ratio);
	}

	setBackground(color: number): void {
		this.app.renderer.background.color = color;
		this.requestRender();
	}

	/**
	 * Draws a scene. Items whose id and key match what is already drawn are kept as they are;
	 * everything else is rebuilt, so a local edit redraws only the tiles it touched. Colors
	 * belong to the look every item shares: another palette rebuilds nothing.
	 */
	setScene(scene: Scene, palette: ResolvedPalette, scheme: ColorScheme = 'light'): void {
		const { minX, minY, maxX, maxY } = scene.extent;
		this.origin = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
		const [first] = scene.items;
		this.surfaceCellM = first?.cellM ?? 0;
		const next = new Map<string, Drawn>();
		const containers: Container[] = [];
		if (first) {
			this.surface.setLook(scene.terrain, first.cellM, palette);
			this.surface.setClimate(scene.climate, first.cellM);
			const over = scene.sea && openSea(scene.sea, scene.extent);
			const sea = this.surface.setSea(scene.sea, first.cellM, over);
			if (sea && over) {
				sea.position.set(this.localX(over.minX), this.localY(over.minY));
				sea.scale.set(
					(over.maxX - over.minX) / LOCAL_UNIT_M,
					(over.maxY - over.minY) / LOCAL_UNIT_M,
				);
				containers.push(sea);
			}
		}
		for (const item of scene.items) {
			const previous = this.drawn.get(item.id);
			const reusable = previous && item.key !== undefined && previous.key === item.key;
			if (previous && !reusable) previous.release();
			const { graphics, refine, release } = reusable ? previous : this.drawSurface(item);
			// The scene's origin and tilt may differ from the last, even for an item kept as it is.
			this.place(graphics, item);
			const bounds = pageBounds(item, scene.terrain.liftPerM);
			next.set(item.id, { key: item.key, graphics, bounds, refine, release });
			containers.push(graphics);
		}
		for (const [id, entry] of this.drawn) {
			if (!next.has(id)) entry.release();
		}
		this.drawn = next;
		this.content.removeChildren();
		if (containers.length > 0) this.content.addChild(...containers);
		this.palette = palette;
		if (scene.terrain.liftPerM !== this.placedAtLift) {
			this.placedAtLift = scene.terrain.liftPerM;
			this.placedLines = new WeakMap();
			this.placedMarks = new WeakMap();
		}
		this.drawLines(scene, palette);
		this.drawMarks(scene, palette);
		this.scene = scene;
		this.cutsOfScene = undefined;
		this.drawLabels(scene, palette);
		this.drawSheet(scene, palette);
		this.pieces.setScene(scene, palette, scheme, this.origin);
		const { pieces: _, ...sheetScene } = scene;
		const samples = scene.sheet?.pieces;
		this.sheetPieces.setScene(
			samples ? { ...sheetScene, pieces: samples } : sheetScene,
			palette,
			scheme,
			this.origin,
		);
		this.applyView();
	}

	/** Draws the sheet a print is laid on, flat on the page, over everything else the scene draws. */
	private drawSheet(scene: Scene, palette: ResolvedPalette): void {
		const cut = scene.sheet?.cut;
		// Emptied whenever it is set again: a mask left off would be drawn as content.
		this.cut.clear();
		if (cut) {
			const { minX, minY, maxX, maxY } = cut;
			this.cut
				.rect(
					this.localX(minX),
					this.localY(minY),
					(maxX - minX) / LOCAL_UNIT_M,
					(maxY - minY) / LOCAL_UNIT_M,
				)
				.fill();
			this.map.mask = this.cut;
		} else {
			this.map.mask = null;
		}
		const colorOf = colorIn(palette);
		this.sheetMarks.clear();
		for (const { x, y, shapes } of scene.sheet?.marks ?? []) {
			paintMark(this.sheetMarks, shapes, this.localX(x), this.localY(y), LOCAL_UNIT_M, colorOf);
		}
		this.sheetLabels.draw(
			scene.sheet?.labels ?? [],
			0,
			this.origin,
			LOCAL_UNIT_M,
			palette,
			NOTHING_HIDDEN,
		);
	}

	/** Draws the scene's labels about their ground, lifted with it, over everything else. */
	private drawLabels(scene: Scene, palette: ResolvedPalette, fadeMs = 0): void {
		this.labels.draw(
			this.names ?? scene.labels ?? [],
			scene.terrain.liftPerM,
			this.origin,
			LOCAL_UNIT_M,
			palette,
			this.hiddenLabels,
			scene.overview,
			fadeMs,
		);
		this.drawChosenLabels(scene, palette);
		this.previewLabels.draw(
			this.previewed,
			scene.terrain.liftPerM,
			this.origin,
			LOCAL_UNIT_M,
			palette,
			NOTHING_HIDDEN,
		);
	}

	private drawChosenLabels(scene: Scene, palette: ResolvedPalette): void {
		const { labels: chosen, ink, halo } = this.chosen;
		const lit = chosen.flatMap(({ color, halo: own }) => [
			...(own ? [[own.color, halo]] : []),
			[color, ink],
		]);
		this.chosenLabels.draw(
			chosen,
			scene.terrain.liftPerM,
			this.origin,
			LOCAL_UNIT_M,
			{ ...palette, ...Object.fromEntries(lit) },
			NOTHING_HIDDEN,
		);
	}

	/** What every part of a kind is drawn with beside its own items: the origin, the tilt and the colors in use. */
	private drawnWith(scene: Scene, palette: ResolvedPalette, roles: Iterable<ColorRole>): string {
		const colors = [...new Set(roles)].map((role) => palette[role]);
		return [this.origin.x, this.origin.y, scene.terrain.liftPerM, ...colors].join('|');
	}

	/** The side of a part of the map: the scene's lines and marks are drawn part by part. */
	private partM({ extent }: Scene): number {
		return Math.max(extent.maxX - extent.minX, extent.maxY - extent.minY) / PARTS_ACROSS;
	}

	/**
	 * Draws the scene's lines, each where the ground it runs on is drawn, in the part of the
	 * map it begins in: a part is drawn again only when a line of it, the tilt or a color is
	 * another.
	 */
	private drawLines(scene: Scene, palette: ResolvedPalette): void {
		const { lines = [], terrain } = scene;
		const inks = new Set(lines.map(({ look }) => look.color));
		const colorOf = colorIn(palette);
		this.lineParts.draw(lines, {
			cellM: this.partM(scene),
			placed: (line) => {
				let placed = this.placedLines.get(line);
				if (!placed) {
					placed = linePlaced(line, terrain.liftPerM);
					this.placedLines.set(line, placed);
				}
				return placed;
			},
			// Ink of one color covers ink of that color unseen: only lines of different inks show
			// which of them was drawn last.
			...(inks.size > 1
				? {
						clashes: (earlier: LineItem, later: LineItem) =>
							earlier.look.color !== later.look.color,
					}
				: {}),
			common: this.drawnWith(
				scene,
				palette,
				lines.flatMap(({ look }) => [look.color, ...(look.rim ? [look.rim.color] : [])]),
			),
			paint: ([rims, ink], own) => {
				if (!rims || !ink) return;
				paintLines(
					rims,
					ink,
					own,
					terrain.liftPerM,
					(stroke) => this.local(stroke),
					LOCAL_UNIT_M,
					colorOf,
				);
			},
		});
	}

	/**
	 * Draws the scene's marks, each where the ground it stands on is drawn, in the part of the
	 * map it stands in: a part is drawn again only when a mark of it, the tilt or a color is
	 * another.
	 */
	private drawMarks(scene: Scene, palette: ResolvedPalette): void {
		const { marks = [], terrain } = scene;
		const colorOf = colorIn(palette);
		this.markParts.draw(marks, {
			cellM: this.partM(scene),
			placed: (mark) => {
				let placed = this.placedMarks.get(mark);
				if (!placed) {
					placed = markPlaced(mark, terrain.liftPerM);
					this.placedMarks.set(mark, placed);
				}
				return placed;
			},
			// A mark lies over every mark listed before it, wherever the two overlap.
			clashes: () => true,
			common: this.drawnWith(
				scene,
				palette,
				marks.flatMap(({ shapes }) => shapes.map(({ color }) => color)),
			),
			paint: ([drawing], own) => {
				if (!drawing) return;
				for (const { x, y, heightM, shapes } of own) {
					const drawnY = y - heightM * terrain.liftPerM;
					paintMark(drawing, shapes, this.localX(x), this.localY(drawnY), LOCAL_UNIT_M, colorOf);
				}
			},
		});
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

	/**
	 * How far the scene's overview has taken the place of its names as set, from 0 to 1: the
	 * names of its largest areas alone, round their middles, as a view from afar shows them.
	 */
	setOverview(share: number): void {
		this.labels.setOverview(share);
		this.pieces.setOverview(share);
		this.requestRender();
	}

	setGrid(grid: GridOverlay | undefined): void {
		this.gridSpec = grid;
		this.drawGrid();
		this.requestRender();
	}

	setOverlay(overlay: Overlay, style: OverlayStyle): void {
		const g = this.overlay.clear();
		this.drawTrail(overlay.trail ?? [], style);
		this.bands.clear();
		this.bandFade.alpha = style.bandAlpha;
		// A filter draws its layer apart first: none unless there is something to fade.
		this.bands.filters = overlay.bands?.length ? [this.bandFade] : null;
		for (const band of overlay.bands ?? []) this.drawBand(band);
		this.bands.finish();
		const outlines = this.outlines.clear();
		for (const outline of overlay.outlines ?? []) this.drawOutline(outlines, outline);
		this.drawGhosts(g, overlay.marks ?? [], style);
		for (const snap of overlay.snaps ?? []) this.drawSnap(g, snap, style);
		if (overlay.measure) this.drawMeasure(g, overlay.measure, style);
		this.requestRender();
	}

	/**
	 * The strokes the map does not show yet. One alone is filled as faint as it is to look. Several
	 * may overlap, so they are filled solid and faded together as one layer, which holds textures as
	 * large as all of them.
	 */
	private drawTrail(rings: readonly Ring[], style: OverlayStyle): void {
		const trail = this.trail.clear();
		const drawn = rings.filter((ring) => ring.length >= MIN_RING_VALUES);
		const together = drawn.filter((ring) => !windsClockwise(ring)).length > 1;
		this.trail.filters = together ? [this.trailFade] : null;
		this.trailFade.alpha = style.trailAlpha;
		const fill = { color: style.trailColor, alpha: together ? 1 : style.trailAlpha };
		let holes = false;
		for (const ring of drawn) {
			if (!windsClockwise(ring)) {
				if (holes) trail.cut();
				trail.poly(this.local(ring), true).fill(fill);
				holes = false;
			} else {
				// A ring's holes are cut from it together: Pixi cuts from the last fill only once.
				trail.poly(this.local(ring), true);
				holes = true;
			}
		}
		if (holes) trail.cut();
	}

	/** Marks not yet on the map, and a ring round each that would stand on what it is near. */
	private drawGhosts(g: Graphics, marks: readonly OverlayMark[], style: OverlayStyle): void {
		const ghost = this.ghost.clear();
		this.ghostFade.alpha = style.markAlpha;
		if (!this.palette) return;
		const colorOf = colorIn(this.palette);
		for (const { x, y, shapes, snapRadiusM } of marks) {
			paintMark(ghost, shapes, this.localX(x), this.localY(y), LOCAL_UNIT_M, colorOf);
			if (snapRadiusM !== undefined) this.drawSnap(g, { x, y, radiusM: snapRadiusM }, style);
		}
	}

	/** The ring that says what is ringed will be held on to. */
	private drawSnap(g: Graphics, { x, y, radiusM }: OverlaySnap, style: OverlayStyle): void {
		g.circle(this.localX(x), this.localY(y), radiusM / LOCAL_UNIT_M).stroke({
			color: style.snapColor,
			width: style.snapWidthPx / (this.view.pixelsPerMeter * LOCAL_UNIT_M),
		});
	}

	private drawBand({ lines, color, widthPx }: Band): void {
		const { scene } = this;
		this.cutsOfScene ??= cutsOf(scene?.lines ?? [], scene?.terrain.liftPerM ?? 0);
		const space = { toLocal: (stroke: Ring) => this.local(stroke), unitM: LOCAL_UNIT_M };
		for (const line of lines) {
			const widthM = widthPx / this.view.pixelsPerMeter;
			paintStroke(this.bands, this.cutsOfScene(line), { widthM, color }, space);
		}
	}

	private drawOutline(g: Graphics, { rings, lines, color, alpha, widthPx }: Outline): void {
		const width = widthPx / (this.view.pixelsPerMeter * LOCAL_UNIT_M);
		const stroke = { color, alpha, width, cap: 'round', join: 'round' } as const;
		for (const ring of rings) {
			if (ring.length >= MIN_RING_VALUES) g.poly(this.local(ring), true).stroke(stroke);
		}
		for (const line of lines) {
			if (line.length >= MIN_LINE_VALUES) g.poly(this.local(line), false).stroke(stroke);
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
		if (this.frame !== undefined) cancelAnimationFrame(this.frame);
		this.app.renderer.off('resize', this.onResize);
		this.app.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
		this.clearDrawn();
		this.lineParts.destroy();
		this.bands.destroy();
		this.strokeInk.destroy();
		this.markParts.destroy();
		this.labels.destroy();
		this.chosenLabels.destroy();
		this.previewLabels.destroy();
		this.sheetLabels.destroy();
		this.pieces.destroy();
		this.sheetPieces.destroy();
		this.surface.destroy();
		this.gridDots.destroy();
		this.app.destroy(true, { children: true });
	}

	/**
	 * Draws the stage on the next frame; however much changes before then, it is drawn once. While
	 * names come or go, every frame after it is drawn too.
	 */
	private requestRender(): void {
		if (this.frame !== undefined) return;
		this.frame = requestAnimationFrame((nowMs) => {
			this.frame = undefined;
			Ticker.system.update();
			const fading = this.labels.fadeTo(nowMs);
			this.app.render();
			for (const go of this.afterDrawing.splice(0)) go();
			if (fading) this.requestRender();
		});
	}

	/**
	 * Resolves once everything asked for so far is drawn, within the frame that draws it: what the
	 * page changes then is shown together with the drawing.
	 */
	nextDrawing(): Promise<void> {
		return new Promise((resolve) => {
			this.afterDrawing.push(resolve);
			this.requestRender();
		});
	}

	/**
	 * A picture of part of the map this many pixels wide, in the style and the colors it is drawn in now:
	 * the ground alone, since names, marks and roads are too small to make out in one. The canvas itself
	 * draws it, copies it and draws what it showed before again, all before the page is next shown. Drawn
	 * apart from the canvas, the first would take a third of a second, as the GPU made its shaders ready.
	 * A picture larger than the canvas is drawn as large as fits there, and enlarged as it is copied.
	 */
	picture(part: Bounds, widthPx: number): HTMLCanvasElement {
		const { screen, renderer } = this.app;
		const { canvas } = this;
		const widthM = part.maxX - part.minX;
		const taken = document.createElement('canvas');
		taken.width = widthPx;
		taken.height = Math.round((widthPx * (part.maxY - part.minY)) / widthM);
		const fit = Math.min(1, canvas.width / taken.width, canvas.height / taken.height);
		const shown = this.view;
		const apart = [...this.world.children, ...this.map.children].filter(
			(layer) =>
				layer.visible && layer !== this.map && layer !== this.content && layer !== this.cut,
		);
		for (const layer of apart) layer.visible = false;
		const pixelsPerMeter = (widthPx * fit) / renderer.resolution / widthM;
		this.view = {
			pixelsPerMeter,
			centerX: part.minX + screen.width / 2 / pixelsPerMeter,
			centerY: part.minY + screen.height / 2 / pixelsPerMeter,
		};
		this.applyView();
		this.app.render();
		const { width, height } = taken;
		taken.getContext('2d')?.drawImage(canvas, 0, 0, width * fit, height * fit, 0, 0, width, height);
		for (const layer of apart) layer.visible = true;
		this.view = shown;
		this.applyView();
		this.app.render();
		return taken;
	}

	/** The part of the world the canvas shows. */
	private visibleBounds(): Bounds {
		const { pixelsPerMeter, centerX, centerY } = this.view;
		const halfWidthM = this.app.screen.width / 2 / pixelsPerMeter;
		const halfHeightM = this.app.screen.height / 2 / pixelsPerMeter;
		return {
			minX: centerX - halfWidthM,
			maxX: centerX + halfWidthM,
			minY: centerY - halfHeightM,
			maxY: centerY + halfHeightM,
		};
	}

	/**
	 * Lines are drawn over the visible part of the grid alone, so they are redrawn whenever the view
	 * moves; dots are one quad over the world, given the view.
	 */
	private drawGrid(): void {
		const g = this.grid.clear();
		const spec = this.gridSpec;
		const { mark } = spec ?? {};
		this.gridDots.draw(
			spec && mark?.kind === 'dots' ? { ...spec, radiusPx: mark.radiusPx } : undefined,
			this.view.pixelsPerMeter,
			this.origin,
			LOCAL_UNIT_M,
		);
		if (!spec || mark?.kind !== 'lines') return;
		const shown = this.visibleBounds();
		const visible = {
			minX: Math.max(spec.extent.minX, shown.minX),
			maxX: Math.min(spec.extent.maxX, shown.maxX),
			minY: Math.max(spec.extent.minY, shown.minY),
			maxY: Math.min(spec.extent.maxY, shown.maxY),
		};
		if (visible.minX > visible.maxX || visible.minY > visible.maxY) return;
		const pxToLocal = 1 / (this.view.pixelsPerMeter * LOCAL_UNIT_M);
		for (const [index, level] of spec.levels.entries()) {
			if (level.alpha <= 0) continue;
			const coarser = spec.levels[index + 1];
			const ratio = coarser ? Math.round(coarser.spacingM / level.spacingM) : 0;
			const ownedByCoarser = (k: number) => ratio > 0 && k % ratio === 0;
			this.gridLines(g, level.spacingM, visible, ownedByCoarser);
			g.stroke({ color: spec.color, alpha: level.alpha, width: mark.widthPx * pxToLocal });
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
		this.strokeInk.setScale(scale * this.app.renderer.resolution);
		this.labels.setScale(scale);
		this.chosenLabels.setScale(scale);
		this.previewLabels.setScale(scale);
		this.sheetLabels.setScale(scale);
		this.pieces.setScale(scale);
		this.world.position.set(
			this.app.screen.width / 2 - ((this.view.centerX - this.origin.x) / LOCAL_UNIT_M) * scale,
			this.app.screen.height / 2 - ((this.view.centerY - this.origin.y) / LOCAL_UNIT_M) * scale,
		);
		this.cull();
		this.requestRender();
	}

	/** Items off the canvas are not drawn: magnified, that is nearly all of them. */
	private cull(): void {
		const shown = this.visibleBounds();
		for (const { graphics, bounds, refine } of this.drawn.values()) {
			graphics.visible =
				bounds.maxX >= shown.minX &&
				bounds.minX <= shown.maxX &&
				bounds.maxY >= shown.minY &&
				bounds.minY <= shown.maxY;
			if (graphics.visible) refine();
		}
		this.lineParts.cull(shown);
		this.markParts.cull(shown);
		this.pieces.cull(shown);
	}

	private local(ring: Ring): number[] {
		const points = new Array<number>(ring.length);
		for (let i = 0; i < ring.length; i += 2) {
			points[i] = ((ring[i] ?? 0) - this.origin.x) / LOCAL_UNIT_M;
			points[i + 1] = ((ring[i + 1] ?? 0) - this.origin.y) / LOCAL_UNIT_M;
		}
		return points;
	}

	private drawSurface(item: SurfaceItem): Pick<Drawn, 'graphics' | 'refine' | 'release'> {
		const { mesh, refine, release } = this.surface.draw(item);
		return { graphics: mesh, refine, release };
	}

	private place(graphics: Container, item: SurfaceItem): void {
		const tileM = item.cellM * SURFACE_TILE_CELLS;
		graphics.position.set(this.localX(item.ti * tileM), this.localY(item.tj * tileM));
		graphics.scale.set(item.cellM / LOCAL_UNIT_M);
	}
}
export type { HeldLabel } from './labels';
export { LABEL_LEGIBILITY, labelAnchor, labelCapM, labelCovers, labelShown } from './labels';
