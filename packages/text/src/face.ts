// A face as text is set in it: its metrics, the glyph for a character, how far each glyph
// advances and how a pair of glyphs is kerned, and each glyph's outline. Everything is read
// from the font file and kept, so the same text always comes out the same.
/// <reference path="./opentype.d.ts" />
import { type Font, type PathCommand, parse } from 'opentype.js/dist/opentype.mjs';
import {
	FACE_STYLES,
	type FaceId,
	faceIdOf,
	TYPEFACE_FILES,
	TYPEFACES,
	type Typeface,
} from './faces';

/** A glyph's outline as closed contours, each x, y pairs in font units with y up. */
export type Contours = readonly Float64Array[];

/** One step of a glyph's outline as the font draws it, in font units with y up. */
export type PathStep =
	| { type: 'M' | 'L'; x: number; y: number }
	| { type: 'Q'; x1: number; y1: number; x: number; y: number }
	| { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
	| { type: 'Z' };

/** A glyph's outline as SVG path data, each of its points written as `at` places it. */
export function pathData(steps: readonly PathStep[], at: (x: number, y: number) => string): string {
	let d = '';
	for (const step of steps) {
		if (step.type === 'M' || step.type === 'L') d += `${step.type}${at(step.x, step.y)}`;
		else if (step.type === 'Q') d += `Q${at(step.x1, step.y1)} ${at(step.x, step.y)}`;
		else if (step.type === 'C') {
			d += `C${at(step.x1, step.y1)} ${at(step.x2, step.y2)} ${at(step.x, step.y)}`;
		} else d += 'Z';
	}
	return d;
}

/** How far a flattened curve may stray from the curve itself, in font units. */
const FLATNESS_UNITS = 0.25;
/** A quadratic's points stray from its chord by at most a quarter of its control's offset. */
const QUADRATIC_STRAY = 0.25;
/** A cubic's points stray from its chord by at most three quarters of its controls' offsets. */
const CUBIC_STRAY = 0.75;
/** A contour closes round some ink from three points on: x, y pairs. */
const MIN_CONTOUR_COORDS = 6;

/**
 * Euclidean length. `Math.hypot` may round differently between JavaScript engines, while
 * `Math.sqrt` is correctly rounded everywhere, so every browser cuts a curve into as many pieces.
 */
function length(dx: number, dy: number): number {
	return Math.sqrt(dx * dx + dy * dy);
}

function step(command: PathCommand): PathStep {
	const { type, x = 0, y = 0, x1 = 0, y1 = 0, x2 = 0, y2 = 0 } = command;
	switch (type) {
		case 'M':
		case 'L':
			return { type, x, y };
		case 'Q':
			return { type, x1, y1, x, y };
		case 'C':
			return { type, x1, y1, x2, y2, x, y };
		case 'Z':
			return { type };
	}
}

/** How many straight pieces keep a curve that strays this far within the flatness. */
function pieces(stray: number): number {
	return Math.max(1, Math.ceil(Math.sqrt(stray / FLATNESS_UNITS)));
}

/** A glyph's outline as straight contours: curves are cut into pieces that keep to them. */
function flattened(steps: readonly PathStep[]): Contours {
	const contours: Float64Array[] = [];
	let points: number[] = [];
	let x = 0;
	let y = 0;
	const close = () => {
		if (points.length >= MIN_CONTOUR_COORDS) contours.push(Float64Array.from(points));
		points = [];
	};
	for (const s of steps) {
		if (s.type === 'M') {
			close();
			x = s.x;
			y = s.y;
			points.push(x, y);
		} else if (s.type === 'L') {
			x = s.x;
			y = s.y;
			points.push(x, y);
		} else if (s.type === 'Q') {
			const n = pieces(QUADRATIC_STRAY * length(x - 2 * s.x1 + s.x, y - 2 * s.y1 + s.y));
			for (let k = 1; k <= n; k++) {
				const t = k / n;
				const u = 1 - t;
				points.push(
					u * u * x + 2 * u * t * s.x1 + t * t * s.x,
					u * u * y + 2 * u * t * s.y1 + t * t * s.y,
				);
			}
			x = s.x;
			y = s.y;
		} else if (s.type === 'C') {
			const stray =
				CUBIC_STRAY *
				Math.max(
					length(x - 2 * s.x1 + s.x2, y - 2 * s.y1 + s.y2),
					length(s.x1 - 2 * s.x2 + s.x, s.y1 - 2 * s.y2 + s.y),
				);
			const n = pieces(stray);
			for (let k = 1; k <= n; k++) {
				const t = k / n;
				const u = 1 - t;
				points.push(
					u * u * u * x + 3 * u * u * t * s.x1 + 3 * u * t * t * s.x2 + t * t * t * s.x,
					u * u * u * y + 3 * u * u * t * s.y1 + 3 * u * t * t * s.y2 + t * t * t * s.y,
				);
			}
			x = s.x;
			y = s.y;
		} else close();
	}
	close();
	return contours;
}

/** How far a glyph's ink reaches, in font units with y up: empty for a glyph with none. */
export interface GlyphBox {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
}

const NO_INK: GlyphBox = { minX: 0, minY: 0, maxX: 0, maxY: 0 };

export class Face {
	readonly id: FaceId;
	readonly unitsPerEm: number;
	/** How tall a capital stands over the baseline, in font units. */
	readonly capHeight: number;
	/** How tall a lowercase x stands over the baseline, in font units. */
	readonly xHeight: number;
	readonly #font: Font;
	readonly #kerning = new Map<number, number>();
	readonly #steps = new Map<number, readonly PathStep[]>();
	readonly #contours = new Map<number, Contours>();
	readonly #boxes = new Map<number, GlyphBox>();

	constructor(id: FaceId, bytes: ArrayBuffer) {
		this.id = id;
		this.#font = parse(bytes);
		this.unitsPerEm = this.#font.unitsPerEm;
		const os2 = this.#font.tables.os2;
		this.capHeight = os2?.sCapHeight ?? this.#font.ascender;
		this.xHeight = os2?.sxHeight ?? this.capHeight;
	}

	/** The glyph a character is set as: 0, the face's sign for a missing one, where it has none. */
	glyphOf(codePoint: number): number {
		return this.#font.charToGlyphIndex(String.fromCodePoint(codePoint));
	}

	/** How far the pen moves past a glyph, in font units. */
	advance(glyph: number): number {
		return this.#font.glyphs.get(glyph).advanceWidth ?? 0;
	}

	/** How much closer a pair of glyphs is set than their advances say, in font units: negative draws them in. */
	kerning(left: number, right: number): number {
		const key = left * this.#font.numGlyphs + right;
		let value = this.#kerning.get(key);
		if (value === undefined) {
			value = this.#font.getKerningValue(left, right);
			this.#kerning.set(key, value);
		}
		return value;
	}

	/** A glyph's outline as the font draws it. */
	steps(glyph: number): readonly PathStep[] {
		let steps = this.#steps.get(glyph);
		if (!steps) {
			steps = this.#font.glyphs.get(glyph).path.commands.map(step);
			this.#steps.set(glyph, steps);
		}
		return steps;
	}

	/** A glyph's outline as straight contours. */
	contours(glyph: number): Contours {
		let contours = this.#contours.get(glyph);
		if (!contours) {
			contours = flattened(this.steps(glyph));
			this.#contours.set(glyph, contours);
		}
		return contours;
	}

	/** How far a glyph's ink reaches. */
	box(glyph: number): GlyphBox {
		let box = this.#boxes.get(glyph);
		if (!box) {
			const contours = this.contours(glyph);
			box = contours.length === 0 ? NO_INK : boxOf(contours);
			this.#boxes.set(glyph, box);
		}
		return box;
	}
}

function boxOf(contours: Contours): GlyphBox {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const contour of contours) {
		for (let k = 0; k + 1 < contour.length; k += 2) {
			const x = contour[k] ?? 0;
			const y = contour[k + 1] ?? 0;
			minX = Math.min(minX, x);
			maxX = Math.max(maxX, x);
			minY = Math.min(minY, y);
			maxY = Math.max(maxY, y);
		}
	}
	return { minX, minY, maxX, maxY };
}

/** Faces by id: what a derive sets text in, and what the backends draw it with. */
export type FaceSet = ReadonlyMap<FaceId, Face>;

/**
 * The faces of some typefaces, each file read once by whatever reads files where this runs: a
 * file every style of a typeface is set in is one face, under the id of its first style.
 */
export async function loadFaces(
	read: (file: string) => Promise<ArrayBuffer>,
	typefaces: readonly Typeface[] = TYPEFACES,
): Promise<FaceSet> {
	const byFile = new Map<string, Promise<Face>>();
	const faces = await Promise.all(
		typefaces.flatMap((typeface) =>
			FACE_STYLES.map(async (style) => {
				const file = TYPEFACE_FILES[typeface][style];
				const id = faceIdOf(typeface, style);
				let face = byFile.get(file);
				if (!face) {
					face = read(file).then((bytes) => new Face(id, bytes));
					byFile.set(file, face);
				}
				return [id, await face] as const;
			}),
		),
	);
	return new Map(faces);
}
