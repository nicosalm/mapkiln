// Export backend: a scene as SVG. The surface is embedded as images drawn by the same
// arithmetic the screen's shader runs: the open sea as one coarse image, then the tiles of
// land and coast over it. What people put on the map is drawn over that as vectors: the
// lines they drew, the marks at points, then the names, each glyph by its outline.

import {
	artKey,
	CAMERA,
	PICTURE,
	type PieceArtSet,
	pieceDrawing,
	piecePicture,
	pieceShadow,
} from '@map/pieces';
import {
	type Bounds,
	type ColorRole,
	type ColorScheme,
	GLYPH_STRIDE,
	groundSource,
	type HeightSource,
	haloReachM,
	inkPastRimM,
	type LabelItem,
	type LineItem,
	type MarkItem,
	type MarkShape,
	type PieceItem,
	partsOf,
	pieceFoot,
	type Rgb,
	type Scene,
	type Stroke,
	SURFACE_TILE_CELLS,
	strokesOf,
	surfaceRaster,
	type TerrainLook,
	tiesOf,
	wholeOf,
} from '@map/scene';
import { toBase64 } from '@map/shared';
import { type FaceId, type FaceSet, type PathStep, pathData } from '@map/text';
import { encodePng } from './png';

export type ResolvedPalette = Record<ColorRole, string>;

const BYTE_MAX = 255;
const HEX_RADIX = 16;
/** Red, green, blue and opacity. */
const CHANNELS = 4;
const MM_PER_INCH = 25.4;
/** The surface is embedded at this resolution unless the caller asks otherwise. */
export const DEFAULT_SURFACE_PIXELS_PER_MM = 10;
/** The open sea is smooth: this many pixels across each cell of the sea floor show all of it. */
const SEA_PIXELS_PER_CELL = 2;
/** The clip a document's map is cut by where the sheet's frame cuts it. */
const CUT_ID = 'sheet-cut';

export interface SvgOptions {
	/** Resolution of the surface on paper. */
	surfacePixelsPerMm?: number;
	/** The faces the scene's labels are set in: without them no label is drawn. */
	faces?: FaceSet;
	/** The pieces' pictures, and the scheme they are lit in: without them no piece is drawn. */
	pieces?: { art: PieceArtSet; scheme: ColorScheme };
	/** The part of the scene drawn: the whole of it unless given. */
	bounds?: Bounds;
	/** Leaves out the surface and the water under it: what people put on the map, over nothing. */
	vectorsOnly?: boolean;
	/** The document's size in pixels, to be drawn as an image of that size; on paper unless given. */
	pixels?: { width: number; height: number };
	/** The surface's images drawn already, in the order `surfacePieces` gives them; drawn here unless given. */
	surface?: string;
}

function overlaps(a: Bounds, b: Bounds): boolean {
	return a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
}

/** Glyph outlines are written to the tenth of a meter: far finer than any print shows. */
const OUTLINE_STEPS_PER_M = 10;

function rgb(hex: string): Rgb {
	const value = Number.parseInt(hex.slice(1), HEX_RADIX);
	return [(value >> 16) & BYTE_MAX, (value >> 8) & BYTE_MAX, value & BYTE_MAX];
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' };

/**
 * Text as the value of an attribute. An item's id is made of ids the document keeps, and a
 * document from elsewhere may keep anything: it is written as text, never as markup.
 */
function attribute(text: string): string {
	return text.replace(/[&"<>]/g, (mark) => ENTITIES[mark] ?? mark);
}

function image(id: string, bounds: Bounds, width: number, height: number, pixels: Uint8Array) {
	const href = `data:image/png;base64,${toBase64(encodePng(width, height, pixels))}`;
	return `<image data-id="${attribute(id)}" x="${bounds.minX}" y="${bounds.minY}" width="${bounds.maxX - bounds.minX}" height="${bounds.maxY - bounds.minY}" preserveAspectRatio="none" href="${href}"/>`;
}

/** One image a scene's surface is embedded as: the sea floor's whole extent, or a tile of the page. */
export interface SurfacePiece {
	id: string;
	bounds: Bounds;
	width: number;
	height: number;
}

/** A palette as the surface arithmetic reads it: each role's color as channels. */
export function colorsOf(palette: ResolvedPalette): Record<ColorRole, Rgb> {
	return Object.fromEntries(
		Object.entries(palette).map(([role, hex]) => [role, rgb(hex)]),
	) as Record<ColorRole, Rgb>;
}

/**
 * The images a scene's surface is embedded as within `drawn`, back to front: the open sea as
 * one, then one per tile of the page. The open sea is drawn over its floor's whole grid, which
 * lies round the land alone, and as far as `drawn` goes past it, in whole cells of the grid:
 * out there the water is as at the grid's edge, and its texture stops at no edge out at sea.
 * Lifted ground shows north of where it lies, so the tiles north of each tile are drawn as far
 * as its ground can reach.
 */
export function surfacePieces(scene: Scene, pixelsPerMm: number, drawn: Bounds): SurfacePiece[] {
	const [first] = scene.items;
	if (!first) return [];
	const pieces: SurfacePiece[] = [];
	if (scene.sea) {
		const { cellM, originI, originJ, width, height } = scene.sea;
		const minI = Math.min(originI, Math.floor(drawn.minX / cellM));
		const minJ = Math.min(originJ, Math.floor(drawn.minY / cellM));
		const maxI = Math.max(originI + width, Math.ceil(drawn.maxX / cellM));
		const maxJ = Math.max(originJ + height, Math.ceil(drawn.maxY / cellM));
		pieces.push({
			id: 'sea',
			bounds: {
				minX: minI * cellM,
				minY: minJ * cellM,
				maxX: maxI * cellM,
				maxY: maxJ * cellM,
			},
			width: (maxI - minI) * SEA_PIXELS_PER_CELL,
			height: (maxJ - minJ) * SEA_PIXELS_PER_CELL,
		});
	}
	const tileM = first.cellM * SURFACE_TILE_CELLS;
	const size = Math.max(1, Math.round((tileM / scene.metersPerMm) * pixelsPerMm));
	const tiles = new Map<string, [number, number]>();
	for (const { ti, tj, maxHeightM } of scene.items) {
		const rowsNorth = Math.ceil((maxHeightM * scene.terrain.liftPerM) / tileM);
		for (let north = 0; north <= rowsNorth; north++)
			tiles.set(`${ti},${tj - north}`, [ti, tj - north]);
	}
	const ordered = [...tiles.values()].sort(([ai, aj], [bi, bj]) => aj - bj || ai - bi);
	for (const [ti, tj] of ordered) {
		const bounds = {
			minX: ti * tileM,
			minY: tj * tileM,
			maxX: (ti + 1) * tileM,
			maxY: (tj + 1) * tileM,
		};
		if (overlaps(bounds, drawn))
			pieces.push({ id: `surface/${ti},${tj}`, bounds, width: size, height: size });
	}
	return pieces;
}

/** One piece of the surface as an embedded image, drawn by the arithmetic the screen's shader runs. */
export function pieceToSvg(
	piece: SurfacePiece,
	source: HeightSource,
	look: TerrainLook,
	colors: Record<ColorRole, Rgb>,
): string {
	const { id, bounds, width, height } = piece;
	return image(
		id,
		bounds,
		width,
		height,
		surfaceRaster(source, look, colors, bounds, width, height),
	);
}

function surfaceToSvg(
	scene: Scene,
	palette: ResolvedPalette,
	pixelsPerMm: number,
	drawn: Bounds,
): string {
	const source = groundSource(scene.items, scene.sea, scene.climate);
	const colors = colorsOf(palette);
	return surfacePieces(scene, pixelsPerMm, drawn)
		.map((piece) => pieceToSvg(piece, source, scene.terrain, colors))
		.join('');
}

/** Formats x, y pairs for an SVG `points` attribute. */
function pointsOf(pairs: Float64Array): string {
	const points: string[] = [];
	for (let k = 0; k + 1 < pairs.length; k += 2) points.push(`${pairs[k]},${pairs[k + 1]}`);
	return points.join(' ');
}

/** Draws a stroke as `partsOf` splits it. */
function strokeToSvg(stroke: Stroke, color: string, widthM: number, pastM = 0): string {
	const { line, cap, rounds, wedges } = partsOf(stroke, widthM, pastM);
	const discs: string[] = [];
	for (let k = 0; k + 1 < rounds.length; k += 2) {
		discs.push(
			`<circle cx="${rounds[k]}" cy="${rounds[k + 1]}" r="${widthM / 2}" fill="${color}"/>`,
		);
	}
	const drawn =
		line.length > 0
			? `<polyline points="${pointsOf(line)}" fill="none" stroke="${color}" stroke-width="${widthM}" stroke-linecap="${cap}" stroke-linejoin="round"/>`
			: '';
	const cut = wedges.map((wedge) => `<polygon points="${pointsOf(wedge)}" fill="${color}"/>`);
	return drawn + discs.join('') + cut.join('');
}

/**
 * The scene's lines as vector strokes, each where the ground it runs on is drawn. The rims
 * come first, all of them, so the paper under one line never covers the ink of another; the
 * dashes are those the scene cuts, as on screen.
 */
function linesToSvg(
	lines: readonly LineItem[],
	liftPerM: number,
	palette: ResolvedPalette,
): string {
	if (lines.length === 0) return '';
	const rims = lines.flatMap(({ look, runs }) =>
		look.rim
			? runs.map((run) =>
					strokeToSvg(
						wholeOf(run, liftPerM),
						palette[look.rim?.color ?? look.color],
						look.widthM + (look.rim?.widthM ?? 0) * 2,
					),
				)
			: [],
	);
	const inked = lines.map(({ id, look, runs }) => {
		const strokes = runs.flatMap((run) =>
			strokesOf(run, look, liftPerM).map((stroke) =>
				strokeToSvg(stroke, palette[look.color], look.widthM, inkPastRimM(look)),
			),
		);
		const ties = runs.flatMap((run) =>
			tiesOf(run, look, liftPerM).map((points) =>
				strokeToSvg({ points }, palette[look.color], look.ties?.widthM ?? look.widthM),
			),
		);
		const seen = look.opacity === undefined ? '' : ` opacity="${look.opacity}"`;
		return `<g data-id="${attribute(id)}"${seen}>${strokes.join('')}${ties.join('')}</g>`;
	});
	return `<g data-id="lines"><g data-id="rims">${rims.join('')}</g>${inked.join('')}</g>`;
}

/** One shape of a mark as an SVG element about the origin, in the color given. */
type ShapeElement<Kind extends MarkShape['kind']> = (
	shape: Extract<MarkShape, { kind: Kind }>,
	color: string,
) => string;

const SHAPE_ELEMENTS: { [Kind in MarkShape['kind']]: ShapeElement<Kind> } = {
	disc: ({ radiusM }, color) => `<circle r="${radiusM}" fill="${color}"/>`,
	ring: ({ radiusM, widthM }, color) =>
		`<circle r="${radiusM}" fill="none" stroke="${color}" stroke-width="${widthM}"/>`,
	polygon: ({ points, opacity }, color) => {
		const laid = opacity === undefined ? '' : ` fill-opacity="${opacity}"`;
		return `<polygon points="${points.join(' ')}" fill="${color}"${laid}/>`;
	},
};

/**
 * The scene's marks as vector shapes, each where the ground it stands on is drawn: up the
 * page by its height, as the surface under it is.
 */
function marksToSvg(
	marks: readonly MarkItem[],
	liftPerM: number,
	palette: ResolvedPalette,
	group = 'marks',
): string {
	if (marks.length === 0) return '';
	const drawn = marks.map(({ id, x, y, heightM, shapes }) => {
		const elements = shapes.map((shape) =>
			(SHAPE_ELEMENTS[shape.kind] as ShapeElement<MarkShape['kind']>)(shape, palette[shape.color]),
		);
		return `<g data-id="${attribute(id)}" transform="translate(${x} ${y - heightM * liftPerM})">${elements.join('')}</g>`;
	});
	return `<g data-id="${group}">${drawn.join('')}</g>`;
}

function rounded(value: number): number {
	return Math.round(value * OUTLINE_STEPS_PER_M) / OUTLINE_STEPS_PER_M;
}

/**
 * A glyph's outline as path data, placed on the page: its origin at a point, its baseline
 * running along a unit direction, `scale` meters to each font unit. A font's y runs up.
 */
function glyphPath(
	steps: readonly PathStep[],
	originX: number,
	originY: number,
	ux: number,
	uy: number,
	scale: number,
): string {
	const at = (x: number, y: number) => {
		const along = x * scale;
		const down = -y * scale;
		return `${rounded(originX + along * ux - down * uy)} ${rounded(originY + along * uy + down * ux)}`;
	};
	return pathData(steps, at);
}

/**
 * The scene's labels as the outlines of their glyphs, each where the ground it stands on is
 * drawn, over everything else. The halos come first, all of them, the outlines filled and
 * stroked out to the halo's width, so no name's halo covers another's ink, as on screen.
 */
function labelsToSvg(
	labels: readonly LabelItem[],
	liftPerM: number,
	palette: ResolvedPalette,
	faces: FaceSet,
	group = 'labels',
	stacked = false,
): string {
	const halos: string[] = [];
	const drawn = labels.flatMap(
		({ id, text, x, y, heightM, face: faceId, emM, color, halo, glyphs }) => {
			const face = faces.get(faceId as FaceId);
			if (!face) return [];
			const scale = emM / face.unitsPerEm;
			const anchorY = y - heightM * liftPerM;
			let d = '';
			for (let at = 0; at < glyphs.length; at += GLYPH_STRIDE) {
				d += glyphPath(
					face.steps(glyphs[at] ?? 0),
					x + (glyphs[at + 1] ?? 0),
					anchorY + (glyphs[at + 2] ?? 0),
					glyphs[at + 3] ?? 1,
					glyphs[at + 4] ?? 0,
					scale,
				);
			}
			let under = '';
			if (halo) {
				const haloColor = palette[halo.color];
				under = `<path d="${d}" fill="${haloColor}" stroke="${haloColor}" stroke-width="${2 * haloReachM({ emM, halo })}" stroke-linejoin="round"/>`;
				// Labels that may lie over each other each keep their halo with them.
				if (!stacked) halos.push(under);
			}
			return [
				`<g data-id="${attribute(id)}" data-name="${attribute(text)}">${stacked ? under : ''}<path d="${d}" fill="${palette[color]}"/></g>`,
			];
		},
	);
	if (drawn.length === 0) return '';
	const under = halos.length > 0 ? `<g data-id="${group}/halos">${halos.join('')}</g>` : '';
	return `<g data-id="${group}">${under}${drawn.join('')}</g>`;
}

/** A picture laid over another, both as red, green, blue and opacity. */
function laidOver(over: Uint8ClampedArray, under: Uint8ClampedArray): Uint8Array {
	const pixels = new Uint8Array(over.length);
	for (let at = 0; at < over.length; at += CHANNELS) {
		const top = (over[at + 3] ?? 0) / BYTE_MAX;
		const below = ((under[at + 3] ?? 0) / BYTE_MAX) * (1 - top);
		const alpha = top + below;
		for (let k = 0; k < 3; k++) {
			const mixed = (over[at + k] ?? 0) * top + (under[at + k] ?? 0) * below;
			pixels[at + k] = alpha > 0 ? Math.round(mixed / alpha) : 0;
		}
		pixels[at + 3] = Math.round(alpha * BYTE_MAX);
	}
	return pixels;
}

/**
 * The scene's pieces, each its picture with its shadow under it and its name over both, at the
 * size the map sets it. Pieces that look alike share one picture. A sheet's samples are drawn so too.
 */
function piecesToSvg(
	scene: Scene,
	pieces: readonly PieceItem[],
	id: string,
	palette: ResolvedPalette,
	{ pieces: drawn, faces }: SvgOptions,
): string {
	const { pieceStyle, terrain } = scene;
	if (!drawn || !pieceStyle || pieces.length === 0) return '';
	const pictures = new Map<string, string>();
	const shadows = new Map<string, Uint8ClampedArray>();
	const pictureOf = (item: PieceItem): string | undefined => {
		const own = artKey(item.shape, item.look);
		const key = `${own}/${item.color}`;
		const art = drawn.art.get(own);
		if (!art) return undefined;
		if (!pictures.has(key)) {
			const drawing = pieceDrawing(item, pieceStyle, palette, drawn.scheme, terrain.light);
			const shadow = shadows.get(own) ?? pieceShadow(art, item.look, terrain.light);
			shadows.set(own, shadow);
			const pixels = laidOver(piecePicture(art, drawing), shadow);
			const png = encodePng(PICTURE.sidePx, PICTURE.sidePx, pixels);
			pictures.set(key, `data:image/png;base64,${toBase64(png)}`);
		}
		return pictures.get(key);
	};
	const placed = pieces.flatMap((item) => {
		const href = pictureOf(item);
		if (!href) return [];
		const { id, sizeM, look } = item;
		const { x, y } = pieceFoot(item, terrain.liftPerM);
		const left = x - PICTURE.footX * sizeM;
		const top = y - CAMERA[look].footY * sizeM;
		return [
			`<image data-id="${attribute(id)}" x="${left}" y="${top}" width="${sizeM}" height="${sizeM}" href="${href}"/>`,
		];
	});
	const names = pieces.flatMap(({ label }) => (label ? [label] : []));
	const named = faces
		? labelsToSvg(names, terrain.liftPerM, palette, faces, `${id}/names`, true)
		: '';
	return placed.length > 0 ? `<g data-id="${id}">${placed.join('')}${named}</g>` : '';
}

/** Serializes a scene as SVG at its design scale (1 user unit = 1 world meter). */
export function sceneToSvg(
	scene: Scene,
	palette: ResolvedPalette,
	options: SvgOptions = {},
): string {
	const drawn = options.bounds ?? scene.extent;
	const { minX, minY, maxX, maxY } = drawn;
	const size = options.pixels
		? { width: `${options.pixels.width}`, height: `${options.pixels.height}` }
		: {
				width: `${(maxX - minX) / scene.metersPerMm}mm`,
				height: `${(maxY - minY) / scene.metersPerMm}mm`,
			};
	// Beyond the surface's tiles lies open water.
	const ground = options.vectorsOnly
		? ''
		: `<rect x="${minX}" y="${minY}" width="${maxX - minX}" height="${maxY - minY}" fill="${palette[scene.terrain.water.deep]}"/>${
				options.surface ??
				surfaceToSvg(
					scene,
					palette,
					options.surfacePixelsPerMm ?? DEFAULT_SURFACE_PIXELS_PER_MM,
					drawn,
				)
			}`;
	const lines = linesToSvg(scene.lines ?? [], scene.terrain.liftPerM, palette);
	const marks = marksToSvg(scene.marks ?? [], scene.terrain.liftPerM, palette);
	const labels = options.faces
		? labelsToSvg(scene.labels ?? [], scene.terrain.liftPerM, palette, options.faces)
		: '';
	// The sheet lies flat over everything the map draws: its paper covers even the names.
	const sheet = scene.sheet
		? `<g data-id="sheet">${marksToSvg(scene.sheet.marks, 0, palette, 'sheet/marks')}${piecesToSvg(scene, scene.sheet.pieces ?? [], 'sheet/pieces', palette, options)}${
				options.faces
					? labelsToSvg(scene.sheet.labels, 0, palette, options.faces, 'sheet/labels')
					: ''
			}</g>`
		: '';
	const map = `${ground}${lines}${marks}${labels}${piecesToSvg(scene, scene.pieces ?? [], 'pieces', palette, options)}`;
	const cut = scene.sheet?.cut;
	// Where the sheet's frame cuts the map, nothing of the map is drawn past it.
	const cutMap = cut
		? `<defs><clipPath id="${CUT_ID}"><rect x="${cut.minX}" y="${cut.minY}" width="${cut.maxX - cut.minX}" height="${cut.maxY - cut.minY}"/></clipPath></defs><g clip-path="url(#${CUT_ID})">${map}</g>`
		: map;
	// Pixels are whole, so their shape differs a little from what they show: it is stretched
	// over them, as the surface drawn beside it fills them.
	const fit = options.pixels ? ' preserveAspectRatio="none"' : '';
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="${minX} ${minY} ${maxX - minX} ${maxY - minY}"${fit}>${cutMap}${sheet}</svg>`;
}

export function pixelsForMm(mm: number, dpi: number): number {
	return (mm / MM_PER_INCH) * dpi;
}
