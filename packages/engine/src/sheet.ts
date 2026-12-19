// The sheet a world's map is printed on (PLAN M6): what the style draws round the world and
// over it, each part shown or not: the paper round the map with a line round it, the world's
// name, an arrow to the north and a bar for the scale. The line runs along the world's edge,
// where the editor's grid stops, and the paper lies outside it. Everything is sized on paper
// and lies flat on the page, over everything the map draws.
import type { SheetStyle } from '@map/packs';
import {
	type Bounds,
	GLYPH_STRIDE,
	type LabelItem,
	type MarkItem,
	type MarkShape,
	type SheetItems,
} from '@map/scene';
import { Fingerprint } from '@map/shared';
import { type FaceSet, type FaceStyle, faceIdOf, shape, type Typeface } from '@map/text';
import { type NamesBefore, NO_NAMES_BEFORE } from './label-room';

/** What may be shown on a sheet, each on its own. */
export const SHEET_PARTS = ['frame', 'title', 'subtitle', 'north', 'scale'] as const;
export type SheetPart = (typeof SHEET_PARTS)[number];

/** What a sheet is laid out from. */
export interface SheetInput {
	/** What is shown on it: with nothing shown there is no sheet. */
	parts: readonly SheetPart[];
	/** The world's name, which titles it. */
	title: string;
	/** The line under the title, as the world says it; none where it says nothing. */
	subtitle?: string;
	/** What its scale is read in. */
	units: 'km' | 'mi';
}

const METERS = { km: 1_000, mi: 1_609.344 } as const;
/**
 * A round length for a scale is one of these times a power of ten, cut into as many segments
 * as leave a round figure at the end of each: 250, 500 and 750 of 1000; 100 to 400 of 500.
 */
const ROUND_STEPS = [
	{ step: 1, segments: 4 },
	{ step: 2, segments: 4 },
	{ step: 5, segments: 5 },
] as const;
const DECIMAL = 10;
const ID = 'sheet';
const NORTH = 'north';
const SCALE = 'scale';
const NORTH_LETTER = `${NORTH}/letter`;
const FIRST_FIGURE = `${SCALE}/0`;

function inset(b: Bounds, by: number): Bounds {
	return { minX: b.minX + by, minY: b.minY + by, maxX: b.maxX - by, maxY: b.maxY - by };
}

/** A rectangle as a polygon about a point. */
function rect(b: Bounds, about: { x: number; y: number }, color: MarkShape['color']): MarkShape {
	const [x0, y0, x1, y1] = [b.minX - about.x, b.minY - about.y, b.maxX - about.x, b.maxY - about.y];
	return { kind: 'polygon', points: [x0, y0, x1, y0, x1, y1, x0, y1], color };
}

/** The ring of a rectangle between two bounds, as four bands about a point. */
function band(
	outer: Bounds,
	inner: Bounds,
	about: { x: number; y: number },
	color: MarkShape['color'],
): MarkShape[] {
	return [
		rect({ minX: outer.minX, minY: outer.minY, maxX: outer.maxX, maxY: inner.minY }, about, color),
		rect({ minX: outer.minX, minY: inner.maxY, maxX: outer.maxX, maxY: outer.maxY }, about, color),
		rect({ minX: outer.minX, minY: inner.minY, maxX: inner.minX, maxY: inner.maxY }, about, color),
		rect({ minX: inner.maxX, minY: inner.minY, maxX: outer.maxX, maxY: inner.maxY }, about, color),
	];
}

function mark(id: string, at: { x: number; y: number }, shapes: MarkShape[]): MarkItem {
	const key = new Fingerprint()
		.addString(JSON.stringify(shapes))
		.addNumber(at.x)
		.addNumber(at.y)
		.digest();
	return { id: `${ID}/${id}`, provenance: [ID], key, x: at.x, y: at.y, heightM: 0, shapes };
}

/** Where a line of the sheet's text begins along its baseline, from the point it is drawn about. */
type Anchor = 'start' | 'middle' | 'end';

interface Words {
	faces: FaceSet;
	typeface: Typeface;
	metersPerMm: number;
	color: MarkShape['color'];
	halo: { color: MarkShape['color']; widthM: number; opacity: number };
}

/** A line of text set flat on the page, its capitals `capMm` tall, its baseline through the point given. */
function words(
	id: string,
	text: string,
	at: { x: number; y: number },
	face: FaceStyle,
	capMm: number,
	trackingEm: number,
	anchor: Anchor,
	{ faces, typeface, metersPerMm, color, halo }: Words,
): LabelItem | undefined {
	const faceId = faceIdOf(typeface, face);
	const font = faces.get(faceId);
	if (!font || text.length === 0) return undefined;
	const emM = (capMm * metersPerMm * font.unitsPerEm) / font.capHeight;
	const scale = emM / font.unitsPerEm;
	const setting = shape(font, text, trackingEm);
	const widthM = setting.advance * scale;
	const startX = anchor === 'start' ? 0 : anchor === 'middle' ? -widthM / 2 : -widthM;
	const glyphs = new Float64Array(setting.glyphs.length * GLYPH_STRIDE);
	setting.glyphs.forEach((glyph, index) => {
		const k = index * GLYPH_STRIDE;
		glyphs[k] = glyph;
		glyphs[k + 1] = startX + (setting.offsets[index] ?? 0) * scale;
		glyphs[k + 2] = 0;
		glyphs[k + 3] = 1;
		glyphs[k + 4] = 0;
	});
	const tall = capMm * metersPerMm;
	const key = new Fingerprint()
		.addString(text)
		.addString(faceId)
		.addNumber(emM)
		.addNumber(at.x)
		.addNumber(at.y)
		.addNumber(startX)
		.addString(color)
		.addString(halo.color)
		.addNumber(halo.widthM)
		.digest();
	return {
		id: `${ID}/${id}`,
		provenance: [ID],
		key,
		text,
		x: at.x,
		y: at.y,
		heightM: 0,
		face: faceId,
		emM,
		color,
		halo,
		glyphs,
		bounds: {
			minX: startX - halo.widthM,
			minY: -tall - halo.widthM,
			maxX: startX + widthM + halo.widthM,
			maxY: tall / 2 + halo.widthM,
		},
	};
}

/** A scale's length, in whole units, and how many segments it is cut into. */
export interface RoundLength {
	length: number;
	segments: number;
}

/** The longest round length, in whole units, no longer than `mostM`. */
export function roundLength(mostM: number, unitM: number): RoundLength {
	const most = mostM / unitM;
	// The power of ten is found by multiplying: a logarithm is not the same in every browser.
	let power = 1;
	while (power * DECIMAL <= most) power *= DECIMAL;
	let best: RoundLength = { length: power, segments: ROUND_STEPS[0].segments };
	for (const { step, segments } of ROUND_STEPS) {
		if (step * power <= most) best = { length: step * power, segments };
	}
	return best;
}

/** A needle to the north standing in a box, its tip at the top: its west half in ink, its east in paper ringed with ink. */
function northArrow(box: Bounds, { north, ink, paper }: SheetStyle, metersPerMm: number): MarkItem {
	const x = (box.minX + box.maxX) / 2;
	const tip = box.minY;
	const base = box.maxY;
	const halfWidth = (north.widthMm * metersPerMm) / 2;
	const notch = base - north.notchMm * metersPerMm;
	const line = north.lineMm * metersPerMm;
	const about = { x, y: (tip + base) / 2 };
	const at = (px: number, py: number) => [px - about.x, py - about.y];
	// The east half is ringed with ink: the paper is laid inside its own outline, `line` in.
	const ringed = [
		...at(x, tip - line),
		...at(x + halfWidth + line, base + line),
		...at(x, notch + line),
	];
	const paperHalf = [
		...at(x + line / 2, tip + line * 2),
		...at(x + halfWidth - line, base - line / 2),
		...at(x + line / 2, notch),
	];
	const shapes: MarkShape[] = [
		{ kind: 'polygon', points: ringed, color: ink },
		{ kind: 'polygon', points: paperHalf, color: paper },
		{
			kind: 'polygon',
			points: [...at(x, tip), ...at(x - halfWidth, base), ...at(x, notch)],
			color: ink,
		},
	];
	return mark(NORTH, about, shapes);
}

/** The world a sheet lies round, at the map's scale. */
export interface SheetView {
	extent: Bounds;
	metersPerMm: number;
}

/**
 * Lays out the sheet round the world: none where nothing is shown. The title stands at the top
 * left inside the line, the arrow at the top right and the scale at the bottom left, each
 * `insetMm` in from the line.
 */
export function layOutSheet(
	{ extent, metersPerMm }: SheetView,
	input: SheetInput,
	style: SheetStyle,
	faces: FaceSet | undefined,
	typeface: Typeface,
): SheetItems | undefined {
	const shown = new Set(input.parts);
	if (shown.size === 0) return undefined;
	const shorterMm = Math.min(extent.maxX - extent.minX, extent.maxY - extent.minY) / metersPerMm;
	const scaled = Math.min(
		style.scaled.most,
		Math.max(style.scaled.least, shorterMm / style.referenceSideMm),
	);
	// Every size on the sheet is on paper, in proportion to the sheet.
	const paperM = scaled * metersPerMm;
	const mm = (value: number) => value * paperM;
	const inner = extent;
	const framed = shown.has('frame');
	// The paper round the map is the frame's: with no frame the sheet is the world.
	const sheet = framed ? inset(inner, -mm(style.marginMm)) : inner;
	const marks: MarkItem[] = [];
	const labels: LabelItem[] = [];
	const center = { x: (sheet.minX + sheet.maxX) / 2, y: (sheet.minY + sheet.maxY) / 2 };
	if (framed) {
		// The line is centered on the world's edge, as the grid's last line is.
		const halfLine = mm(style.lineMm) / 2;
		marks.push(
			mark('frame', center, [
				...band(sheet, inset(inner, -halfLine), center, style.paper),
				...band(inset(inner, -halfLine), inset(inner, halfLine), center, style.ink),
			]),
		);
	}
	const set: Words | undefined = faces && {
		faces,
		typeface,
		metersPerMm: paperM,
		color: style.ink,
		halo: { color: style.halo.color, widthM: mm(style.halo.widthMm), opacity: 1 },
	};
	const left = inner.minX + mm(style.insetMm);
	// The subtitle stands under the title, or where the title would where there is none.
	let underTitle = inner.minY + mm(style.insetMm);
	if (shown.has('title') && set) {
		const { face, capMm, trackingEm, haloMm } = style.title;
		const at = { x: left, y: inner.minY + mm(style.insetMm + capMm) };
		underTitle = at.y + mm(style.subtitle.gapMm);
		const title = words(
			'title',
			// Not by the locale of whoever derives it: the same title is set the same everywhere.
			input.title.toUpperCase(),
			at,
			face,
			capMm,
			trackingEm,
			'start',
			{ ...set, halo: { ...set.halo, widthM: mm(haloMm) } },
		);
		if (title) labels.push(title);
	}
	const subtitle = input.subtitle?.trim();
	if (shown.has('subtitle') && set && subtitle) {
		const { face, capMm } = style.subtitle;
		const line = words(
			'subtitle',
			subtitle,
			{ x: left, y: underTitle + mm(capMm) },
			face,
			capMm,
			0,
			'start',
			set,
		);
		if (line) labels.push(line);
	}
	if (shown.has('north')) {
		const { north } = style;
		const right = inner.maxX - mm(style.insetMm);
		const top = inner.minY + mm(style.insetMm + north.letterCapMm + north.gapMm);
		const box = {
			minX: right - mm(north.widthMm),
			minY: top,
			maxX: right,
			maxY: top + mm(north.heightMm),
		};
		marks.push(northArrow(box, style, paperM));
		const letter =
			set &&
			words(
				NORTH_LETTER,
				'N',
				{ x: (box.minX + box.maxX) / 2, y: top - mm(north.gapMm) },
				north.face,
				north.letterCapMm,
				0,
				'middle',
				set,
			);
		if (letter) labels.push(letter);
	}
	if (shown.has('scale')) {
		const { scale } = style;
		const unitM = METERS[input.units];
		const { length, segments } = roundLength((inner.maxX - inner.minX) * scale.mostShare, unitM);
		const lengthM = length * unitM;
		const top = inner.maxY - mm(style.insetMm + scale.labelCapMm + scale.gapMm + scale.heightMm);
		const bar = { minX: left, minY: top, maxX: left + lengthM, maxY: top + mm(scale.heightMm) };
		const about = { x: (bar.minX + bar.maxX) / 2, y: (bar.minY + bar.maxY) / 2 };
		const segmentM = lengthM / segments;
		const shapes: MarkShape[] = [rect(inset(bar, -mm(scale.lineMm)), about, style.ink)];
		for (let k = 1; k < segments; k += 2) {
			const minX = bar.minX + k * segmentM;
			shapes.push(
				rect(
					inset({ ...bar, minX, maxX: minX + segmentM }, mm(scale.lineMm) / 2),
					about,
					style.paper,
				),
			);
		}
		marks.push(mark(SCALE, about, shapes));
		if (set) {
			const baseline = bar.maxY + mm(scale.gapMm + scale.labelCapMm);
			const figure = (id: string, text: string, x: number, anchor: Anchor) =>
				words(id, text, { x, y: baseline }, scale.face, scale.labelCapMm, 0, anchor, set);
			// Each figure stands centered under the end of its segment; the units follow the last.
			for (let k = 0; k <= segments; k++) {
				const x = bar.minX + k * segmentM;
				const shownFigure = figure(`${SCALE}/${k}`, `${(length * k) / segments}`, x, 'middle');
				if (!shownFigure) continue;
				labels.push(shownFigure);
				if (k < segments) continue;
				const after = shownFigure.bounds.maxX - set.halo.widthM;
				const units = figure(`${SCALE}/units`, ` ${input.units}`, x + after, 'start');
				if (units) labels.push(units);
			}
		}
	}
	return { bounds: sheet, ...(framed ? { cut: inner } : {}), marks, labels };
}

/** What of the page a mark covers, from its shapes. */
function markBox({ x, y, shapes }: MarkItem): Bounds {
	const box = { minX: x, minY: y, maxX: x, maxY: y };
	for (const shape of shapes) {
		if (shape.kind !== 'polygon') continue;
		for (let k = 0; k + 1 < shape.points.length; k += 2) {
			box.minX = Math.min(box.minX, x + (shape.points[k] ?? 0));
			box.maxX = Math.max(box.maxX, x + (shape.points[k] ?? 0));
			box.minY = Math.min(box.minY, y + (shape.points[k + 1] ?? 0));
			box.maxY = Math.max(box.maxY, y + (shape.points[k + 1] ?? 0));
		}
	}
	return box;
}

/**
 * What of a sheet the map's names keep clear of: its words, and the arrow and the scale's bar
 * with the words they go with. The frame keeps names off by the world's edge already.
 */
export function sheetKeptClear(sheet: SheetItems | undefined): NamesBefore {
	if (!sheet) return NO_NAMES_BEFORE;
	const goesWith: Record<string, string> = {
		[`${ID}/${NORTH_LETTER}`]: `${ID}/${NORTH}`,
		[`${ID}/${FIRST_FIGURE}`]: `${ID}/${SCALE}`,
	};
	const boxes = new Map<string, readonly Bounds[]>();
	for (const label of sheet.labels) {
		const { x, y, bounds } = label;
		const own = {
			minX: x + bounds.minX,
			minY: y + bounds.minY,
			maxX: x + bounds.maxX,
			maxY: y + bounds.maxY,
		};
		const mark = sheet.marks.find(({ id }) => id === goesWith[label.id]);
		boxes.set(label.id, mark ? [own, markBox(mark)] : [own]);
	}
	return { labels: sheet.labels, boxes };
}
