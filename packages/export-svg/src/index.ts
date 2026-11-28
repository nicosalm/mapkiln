// Export backend: a scene as SVG. The surface is embedded as images drawn by the same
// arithmetic the screen's shader runs: the open sea as one coarse image, then the tiles of
// land and coast over it. What people put on the map is drawn over that as vectors: the
// lines they drew, the marks at points, then the names, each glyph by its outline.
import {
	type Bounds,
	type ColorRole,
	GLYPH_STRIDE,
	groundSource,
	type LabelItem,
	type LineItem,
	type MarkItem,
	type MarkShape,
	type Rgb,
	runOnPage,
	type Scene,
	SURFACE_TILE_CELLS,
	strokesOf,
	surfaceRaster,
} from '@map/scene';
import type { FaceId, FaceSet, PathStep } from '@map/text';
import { base64, encodePng } from './png';

export type ResolvedPalette = Record<ColorRole, string>;

const BYTE_MAX = 255;
const HEX_RADIX = 16;
const MM_PER_INCH = 25.4;
/** The surface is embedded at this resolution unless the caller asks otherwise. */
const DEFAULT_SURFACE_PIXELS_PER_MM = 10;
/** The open sea is smooth: this many pixels across each cell of the sea floor show all of it. */
const SEA_PIXELS_PER_CELL = 2;

export interface SvgOptions {
	/** Resolution of the surface on paper. */
	surfacePixelsPerMm?: number;
	/** The faces the scene's labels are set in: without them no label is drawn. */
	faces?: FaceSet;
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
	const href = `data:image/png;base64,${base64(encodePng(width, height, pixels))}`;
	return `<image data-id="${attribute(id)}" x="${bounds.minX}" y="${bounds.minY}" width="${bounds.maxX - bounds.minX}" height="${bounds.maxY - bounds.minY}" preserveAspectRatio="none" href="${href}"/>`;
}

/**
 * The surface as embedded images: the sea floor's whole extent as one, then one per tile of
 * the page. Lifted ground shows north of where it lies, so the tiles north of each tile are
 * drawn as far as its ground can reach.
 */
function surfaceToSvg(scene: Scene, palette: ResolvedPalette, pixelsPerMm: number): string {
	const look = scene.terrain;
	const [first] = scene.items;
	if (!first) return '';
	const source = groundSource(scene.items, scene.sea, scene.climate);
	const tileM = first.cellM * SURFACE_TILE_CELLS;
	const colors = Object.fromEntries(
		Object.entries(palette).map(([role, hex]) => [role, rgb(hex)]),
	) as Record<ColorRole, Rgb>;
	const images: string[] = [];
	if (scene.sea) {
		const { cellM, originI, originJ, width, height } = scene.sea;
		const bounds = {
			minX: originI * cellM,
			minY: originJ * cellM,
			maxX: (originI + width) * cellM,
			maxY: (originJ + height) * cellM,
		};
		const w = width * SEA_PIXELS_PER_CELL;
		const h = height * SEA_PIXELS_PER_CELL;
		images.push(image('sea', bounds, w, h, surfaceRaster(source, look, colors, bounds, w, h)));
	}
	const size = Math.max(1, Math.round((tileM / scene.metersPerMm) * pixelsPerMm));
	const tiles = new Map<string, [number, number]>();
	for (const { ti, tj, maxHeightM } of scene.items) {
		const rowsNorth = Math.ceil((maxHeightM * look.liftPerM) / tileM);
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
		const pixels = surfaceRaster(source, look, colors, bounds, size, size);
		images.push(image(`surface/${ti},${tj}`, bounds, size, size, pixels));
	}
	return images.join('');
}

/** A stroke given as x, y pairs, as a line this wide with round ends and joins. */
function polyline(stroke: Float64Array, color: string, widthM: number): string {
	const points: string[] = [];
	for (let k = 0; k + 1 < stroke.length; k += 2) points.push(`${stroke[k]},${stroke[k + 1]}`);
	return `<polyline points="${points.join(' ')}" fill="none" stroke="${color}" stroke-width="${widthM}" stroke-linecap="round" stroke-linejoin="round"/>`;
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
					polyline(
						runOnPage(run, liftPerM),
						palette[look.rim?.color ?? look.color],
						look.widthM + (look.rim?.widthM ?? 0) * 2,
					),
				)
			: [],
	);
	const inked = lines.map(({ id, look, runs }) => {
		const strokes = runs.flatMap((run) =>
			strokesOf(run, look, liftPerM).map((stroke) =>
				polyline(stroke, palette[look.color], look.widthM),
			),
		);
		return `<g data-id="${attribute(id)}">${strokes.join('')}</g>`;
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
	polygon: ({ points }, color) => `<polygon points="${points.join(' ')}" fill="${color}"/>`,
};

/**
 * The scene's marks as vector shapes, each where the ground it stands on is drawn: up the
 * page by its height, as the surface under it is.
 */
function marksToSvg(
	marks: readonly MarkItem[],
	liftPerM: number,
	palette: ResolvedPalette,
): string {
	if (marks.length === 0) return '';
	const drawn = marks.map(({ id, x, y, heightM, shapes }) => {
		const elements = shapes.map((shape) =>
			(SHAPE_ELEMENTS[shape.kind] as ShapeElement<MarkShape['kind']>)(shape, palette[shape.color]),
		);
		return `<g data-id="${attribute(id)}" transform="translate(${x} ${y - heightM * liftPerM})">${elements.join('')}</g>`;
	});
	return `<g data-id="marks">${drawn.join('')}</g>`;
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
	return steps
		.map((step) => {
			if (step.type === 'M' || step.type === 'L') return `${step.type}${at(step.x, step.y)}`;
			if (step.type === 'Q') return `Q${at(step.x1, step.y1)} ${at(step.x, step.y)}`;
			if (step.type === 'C') {
				return `C${at(step.x1, step.y1)} ${at(step.x2, step.y2)} ${at(step.x, step.y)}`;
			}
			return 'Z';
		})
		.join('');
}

/**
 * The scene's labels as the outlines of their glyphs, each where the ground it stands on is
 * drawn, over everything else: the ink filled, the halo a stroke laid under it.
 */
function labelsToSvg(
	labels: readonly LabelItem[],
	liftPerM: number,
	palette: ResolvedPalette,
	faces: FaceSet,
): string {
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
			const stroke = halo
				? ` stroke="${palette[halo.color]}" stroke-opacity="${halo.opacity}" stroke-width="${2 * halo.widthM}" stroke-linejoin="round" paint-order="stroke"`
				: '';
			return [
				`<g data-id="${attribute(id)}" data-name="${attribute(text)}"><path d="${d}" fill="${palette[color]}"${stroke}/></g>`,
			];
		},
	);
	return drawn.length > 0 ? `<g data-id="labels">${drawn.join('')}</g>` : '';
}

/** Serializes a scene as SVG at its design scale (1 user unit = 1 world meter). */
export function sceneToSvg(
	scene: Scene,
	palette: ResolvedPalette,
	options: SvgOptions = {},
): string {
	const { minX, minY, maxX, maxY } = scene.extent;
	const widthMm = (maxX - minX) / scene.metersPerMm;
	const heightMm = (maxY - minY) / scene.metersPerMm;
	const surface = surfaceToSvg(
		scene,
		palette,
		options.surfacePixelsPerMm ?? DEFAULT_SURFACE_PIXELS_PER_MM,
	);
	// Beyond the surface's tiles lies open water.
	const background = `<rect x="${minX}" y="${minY}" width="${maxX - minX}" height="${maxY - minY}" fill="${palette[scene.terrain.water.deep]}"/>`;
	const lines = linesToSvg(scene.lines ?? [], scene.terrain.liftPerM, palette);
	const marks = marksToSvg(scene.marks ?? [], scene.terrain.liftPerM, palette);
	const labels = options.faces
		? labelsToSvg(scene.labels ?? [], scene.terrain.liftPerM, palette, options.faces)
		: '';
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" viewBox="${minX} ${minY} ${maxX - minX} ${maxY - minY}">${background}${surface}${lines}${marks}${labels}</svg>`;
}

export function pixelsForMm(mm: number, dpi: number): number {
	return (mm / MM_PER_INCH) * dpi;
}
