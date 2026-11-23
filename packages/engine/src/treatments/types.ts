// A treatment renderer turns an area into marks. The engine scatters candidate sites; the
// renderer decides how densely to keep them and what each glyph looks like. Glyphs are built in
// paper millimeters around their base point (y grows downward, toward the viewer) and placed
// in the world at the map's scale.
import type { AreaTreatment } from '@map/packs';
import type { Mark, Ring } from '@map/scene';
import { hash2, toUnit } from '@map/shared';

export interface PlacementContext {
	x: number;
	y: number;
	/** Distance inside the area's edge, in paper millimeters. */
	insideMm: number;
	/** Size of a glyph placed here (1 = full size), fitted to the painted width. */
	scale: number;
	metersPerMm: number;
	seed: number;
}

/** Where a glyph stands: (x, y) is its base, the point it is drawn up from. */
export interface Site {
	x: number;
	y: number;
	id: string;
	/** Uniform in [0, 1), fixed per site. */
	hash: number;
	/** Glyph size, 1 = full size, fitted to the painted width. */
	scale: number;
}

/** A glyph per site, drawn back to front. */
export interface MarksRenderer<T extends AreaTreatment> {
	/** Smallest spacing the treatment ever asks for, in mm. */
	finestSpacingMm(params: T): number;
	/** How far inside the edge the treatment needs to measure, in mm. */
	reachMm(params: T): number;
	/** Desired spacing at a point, in mm; Infinity leaves it empty. */
	spacingMm(params: T, at: PlacementContext): number;
	/** Half the width and the height of a full-size glyph, in mm: what has to fit the area. */
	footprintMm(params: T): { halfWidth: number; height: number };
	/** Narrow areas still get glyphs this large, as a share of full size. */
	minScale: number;
	mark(site: Site, params: T, metersPerMm: number): Glyph;
	lineWidthMm(params: T): number;
}

export type Point = readonly [number, number];

/** A glyph as a renderer draws it; the engine assigns its style. */
export type Glyph = Omit<Mark, 'style'>;

/** A stroke shorter than this many times its width reads as a dot, so it is left out. */
const MIN_STROKE_OF_WIDTH = 3;

function strokeLength(line: Ring): number {
	let length = 0;
	for (let i = 2; i < line.length; i += 2) {
		const dx = (line[i] ?? 0) - (line[i - 2] ?? 0);
		const dy = (line[i + 1] ?? 0) - (line[i - 1] ?? 0);
		length += Math.sqrt(dx * dx + dy * dy);
	}
	return length;
}

/** The glyph without strokes too short to read as lines at its weight (in world meters). */
export function legible(glyph: Glyph, lineWidthM: number): Glyph {
	const minimum = lineWidthM * MIN_STROKE_OF_WIDTH;
	return { ...glyph, lines: glyph.lines.filter((line) => strokeLength(line) >= minimum) };
}

/** Variations derived from one site hash: independent uniforms in [0, 1). */
export function variations(hash: number, count: number): number[] {
	const key = Math.floor(hash * UINT32_RANGE) | 0;
	return Array.from({ length: count }, (_, k) => toUnit(hash2(key, k, VARIATION_SALT)));
}
const UINT32_RANGE = 2 ** 32;
const VARIATION_SALT = 0x27d4eb2f;

/** A glyph-space polyline (mm, around the base point) placed in the world. */
export function place(points: readonly Point[], site: Site, metersPerMm: number): Ring {
	const ring = new Float64Array(points.length * 2);
	points.forEach(([u, v], index) => {
		ring[index * 2] = site.x + u * metersPerMm;
		ring[index * 2 + 1] = site.y + v * metersPerMm;
	});
	return ring;
}
