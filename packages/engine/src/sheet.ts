// The sheet a world's map is printed on (PLAN M6): what the style draws round the world and
// over it, each part shown or not: the paper round the map with a line round it, the world's
// name, a compass rose, a bar for the scale and a legend. The line runs along the world's edge,
// where the editor's grid stops, and the paper lies outside it. Everything is sized on paper
// and lies flat on the page, over everything the map draws.
import type { ContentPack, LineStyle, SheetStyle, StylePack } from '@map/packs';
import {
	type Bounds,
	GLYPH_STRIDE,
	type LabelItem,
	type MarkItem,
	type MarkShape,
	type PieceItem,
	type SheetItems,
} from '@map/scene';
import { Fingerprint } from '@map/shared';
import { type FaceSet, type FaceStyle, faceIdOf, shape, type Typeface } from '@map/text';
import { distance } from './geometry';
import { type NamesBefore, NO_NAMES_BEFORE } from './label-room';
import { DEFAULT_PIECE_LOOK, type PieceLook, pieceDrawnAs } from './pieces';
import { markShapes } from './points';
import { afloatStyle } from './route-items';

/** What may be shown on a sheet, each on its own, in the order they are drawn. */
export const SHEET_PARTS = ['frame', 'title', 'subtitle', 'north', 'scale', 'legend'] as const;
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
 * as leave a round figure at the end of each: 250, 500 and 750 of 1000; 100 to 400 of 500; 2.5,
 * 5 and 7.5 of 10.
 */
const ROUND_STEPS = [
	{ step: 1, segments: 4 },
	{ step: 2, segments: 4 },
	{ step: 5, segments: 5 },
] as const;
/** The least gap between two of a scale's figures, as a share of the height of their digits. */
const FIGURE_GAP_OF_CAP = 0.5;
const DECIMAL = 10;
const ID = 'sheet';
const NORTH = 'north';
const SCALE = 'scale';
const LEGEND = 'legend';
const LEGEND_BOX = `${LEGEND}/box`;
const LEGEND_TITLE = 'Legend';
const THOUSAND = 1_000;
const GROUP_DIGITS = 3;

function inset(b: Bounds, by: number): Bounds {
	return { minX: b.minX + by, minY: b.minY + by, maxX: b.maxX - by, maxY: b.maxY - by };
}

/** A rectangle as a polygon about a point. */
function rect(b: Bounds, about: { x: number; y: number }, color: MarkShape['color']): MarkShape {
	const [x0, y0, x1, y1] = [b.minX - about.x, b.minY - about.y, b.maxX - about.x, b.maxY - about.y];
	return { kind: 'polygon', points: [x0, y0, x1, y0, x1, y1, x0, y1], color };
}

/**
 * The ring of a rectangle between two bounds, as four bands about a point. The side bands run
 * the ring's whole height, over the ends of the top and bottom ones: bands that only met at the
 * corners showed a hairline of the map between them.
 */
function band(
	outer: Bounds,
	inner: Bounds,
	about: { x: number; y: number },
	color: MarkShape['color'],
): MarkShape[] {
	return [
		rect({ minX: outer.minX, minY: outer.minY, maxX: outer.maxX, maxY: inner.minY }, about, color),
		rect({ minX: outer.minX, minY: inner.maxY, maxX: outer.maxX, maxY: outer.maxY }, about, color),
		rect({ minX: outer.minX, minY: outer.minY, maxX: inner.minX, maxY: outer.maxY }, about, color),
		rect({ minX: inner.maxX, minY: outer.minY, maxX: outer.maxX, maxY: outer.maxY }, about, color),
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
	halo: { color: MarkShape['color']; widthM: number };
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

/** A line of text moved to a point, told apart by its key from the same text elsewhere. */
function movedTo(label: LabelItem, at: { x: number; y: number }): LabelItem {
	const key = new Fingerprint().addString(label.key).addNumber(at.x).addNumber(at.y).digest();
	return { ...label, ...at, key };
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

/**
 * A scale's figure as the app writes one: "1,000", or "2.5" on a bar ten long, whatever the locale
 * of the machine that derives it. From a thousand up, every figure of a scale is whole.
 */
function grouped(value: number): string {
	const digits = `${value}`;
	const lead = digits.length % GROUP_DIGITS;
	const groups = lead > 0 ? [digits.slice(0, lead)] : [];
	for (let k = lead; k < digits.length; k += GROUP_DIGITS)
		groups.push(digits.slice(k, k + GROUP_DIGITS));
	return value < THOUSAND ? digits : groups.join(',');
}

/** How far apart two words on one baseline stand, their halos aside. */
function gapBetween(before: LabelItem, after: LabelItem): number {
	const halosM = (before.halo?.widthM ?? 0) + (after.halo?.widthM ?? 0);
	return after.x + after.bounds.minX - (before.x + before.bounds.maxX) + halosM;
}

/**
 * The figures of a scale that are written: every one where they stand `leastGapM` apart, else
 * every second or so, evenly from 0 to the last, else the last alone.
 */
function figuresWithRoom(figures: readonly LabelItem[], leastGapM: number): readonly LabelItem[] {
	const segments = figures.length - 1;
	for (let every = 1; every <= segments; every++) {
		if (segments % every !== 0) continue;
		const written = figures.filter((_, k) => k % every === 0);
		const apart = written.every((figure, k) => {
			const before = written[k - 1];
			return !before || gapBetween(before, figure) >= leastGapM;
		});
		if (apart) return written;
	}
	return figures.slice(-1);
}

type Direction = readonly [number, number];

/** The compass points as unit vectors on the page, clockwise from north, which is up. */
const CARDINALS: readonly Direction[] = [
	[0, -1],
	[1, 0],
	[0, 1],
	[-1, 0],
];
const DIAGONALS: readonly Direction[] = [
	[Math.SQRT1_2, -Math.SQRT1_2],
	[Math.SQRT1_2, Math.SQRT1_2],
	[-Math.SQRT1_2, Math.SQRT1_2],
	[-Math.SQRT1_2, -Math.SQRT1_2],
];
/** The direction clockwise after each of `DIAGONALS`. */
const AFTER_DIAGONALS: readonly Direction[] = [
	CARDINALS[1],
	CARDINALS[2],
	CARDINALS[3],
	CARDINALS[0],
] as Direction[];

/** A triangle moved in from each of its edges by `by`, toward its incenter. */
function insetTriangle(points: readonly number[], by: number): number[] {
	const [ax = 0, ay = 0, bx = 0, by2 = 0, cx = 0, cy = 0] = points;
	const a = distance(bx - cx, by2 - cy);
	const b = distance(ax - cx, ay - cy);
	const c = distance(ax - bx, ay - by2);
	const around = a + b + c;
	const ix = (a * ax + b * bx + c * cx) / around;
	const iy = (a * ay + b * by2 + c * cy) / around;
	const area = Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by2 - ay)) / 2;
	const inradius = (2 * area) / around;
	const share = Math.max(0, (inradius - by) / inradius);
	return [ax, ay, bx, by2, cx, cy].map((value, k) => {
		const middle = k % 2 === 0 ? ix : iy;
		return middle + (value - middle) * share;
	});
}

/**
 * A star of four points about the origin. Each point reaches `tips[k]` along `directions[k]`,
 * and two points meet `corner` from the middle along `between[k]`. The star is ink, and the half
 * of each point clockwise of its middle line is paper, inside a line of ink.
 */
function star(
	directions: readonly Direction[],
	between: readonly Direction[],
	tips: readonly number[],
	corner: number,
	line: number,
	{ ink, paper }: SheetStyle,
): MarkShape[] {
	const outline: number[] = [];
	const halves: MarkShape[] = [];
	directions.forEach(([dx, dy], k) => {
		const reach = tips[k] ?? 0;
		const [cx, cy] = between[k] ?? [0, 0];
		const tip = [dx * reach, dy * reach];
		const meet = [cx * corner, cy * corner];
		outline.push(...tip, ...meet);
		halves.push({
			kind: 'polygon',
			points: insetTriangle([...tip, 0, 0, ...meet], line),
			color: paper,
		});
	});
	return [{ kind: 'polygon', points: outline, color: ink }, ...halves];
}

/** A compass rose about a point: a ring, the four points between the main ones, and the main four over them. */
function compassRose(
	middle: { x: number; y: number },
	style: SheetStyle,
	metersPerMm: number,
): MarkItem {
	const { north } = style;
	const m = (valueMm: number) => valueMm * metersPerMm;
	const line = m(north.lineMm);
	const minor = m(north.minorMm);
	const main = m(north.mainMm);
	return mark(NORTH, middle, [
		{ kind: 'ring', radiusM: m(north.ringMm), widthM: line, color: style.ink },
		...star(
			DIAGONALS,
			AFTER_DIAGONALS,
			[minor, minor, minor, minor],
			m(north.minorCornerMm),
			line,
			style,
		),
		...star(
			CARDINALS,
			DIAGONALS,
			[m(north.northMm), main, main, main],
			m(north.cornerMm),
			line,
			style,
		),
	]);
}

/** A class the legend lists: its label, and how the map draws it. */
export interface LegendEntry {
	/** What it is a sample of: `point/town`, `route/road`. */
	id: string;
	label: string;
	/** A point class's mark, at the map's scale. */
	mark?: readonly MarkShape[];
	/** A route class's line, which the legend draws a sample of. */
	line?: LineStyle;
	/** A piece class's figure, in the color of one that belongs to no realm. */
	piece?: Pick<PieceItem, 'shape' | 'look' | 'color'>;
}

/** The pieces a map has, and how they are drawn. */
export interface PiecesUsed {
	pieces: readonly { classId: string }[];
	look: PieceLook;
}

/**
 * The legend's entries: the point classes that the map uses and the style draws, then the route
 * classes. Point classes come in the order their names are placed, a capital before a village
 * (`rank`), and classes of one rank in the pack's order. Route classes come in the pack's order,
 * and the piece classes after them in theirs.
 */
export function legendEntries(
	style: StylePack,
	content: ContentPack,
	points: readonly { classId: string }[],
	routes: readonly { classId: string }[],
	metersPerMm: number,
	{ pieces, look }: PiecesUsed = { pieces: [], look: DEFAULT_PIECE_LOOK },
): LegendEntry[] {
	const marksOf = markShapes(style.symbols, metersPerMm);
	const used = (features: readonly { classId: string }[]) =>
		new Set(features.map(({ classId }) => classId));
	const pointsUsed = used(points);
	const routesUsed = used(routes);
	const piecesUsed = used(pieces);
	const rankOf = (id: string) => style.labels.points[id]?.rank ?? Number.POSITIVE_INFINITY;
	// Two classes with no rank are Infinity less Infinity apart, which is no number: they stay as listed.
	const byRank = [...content.points.classes].sort((a, b) => rankOf(a.id) - rankOf(b.id) || 0);
	return [
		...byRank.flatMap(({ id, label }): LegendEntry[] => {
			const shapes = marksOf(id);
			return pointsUsed.has(id) && shapes ? [{ id: `point/${id}`, label, mark: shapes }] : [];
		}),
		...content.routes.classes.flatMap(({ id, label }): LegendEntry[] => {
			const line = style.routes[id];
			return routesUsed.has(id) && line ? [{ id: `route/${id}`, label, line }] : [];
		}),
		...content.pieces.classes.flatMap(({ id, label }): LegendEntry[] => {
			if (!piecesUsed.has(id)) return [];
			const drawn = pieceDrawnAs(
				{ classId: id },
				{ classes: content.pieces.classes, style, look, metersPerMm },
			);
			return drawn ? [{ id: `piece/${id}`, label, piece: drawn }] : [];
		}),
	];
}

/**
 * A sample of a route's line, level and `lengthM` long about the origin, at the map's scale: as
 * the map draws the route over land, or over water for one drawn there alone.
 */
function lineSample(style: LineStyle, lengthM: number, metersPerMm: number): MarkShape[] {
	const look = style.onlyAfloat ? afloatStyle(style) : style;
	const m = (valueMm: number) => valueMm * metersPerMm;
	const half = lengthM / 2;
	const bar = (x0: number, x1: number, tall: number, color: MarkShape['color']) => ({
		kind: 'polygon' as const,
		points: [x0, -tall / 2, x1, -tall / 2, x1, tall / 2, x0, tall / 2],
		color,
	});
	const runs: [number, number][] = [];
	if (look.dashMm) {
		const [dashMm, gapMm] = look.dashMm;
		// A dash is drawn with round ends, so the shortest is as long as the line is wide.
		const dash = m(Math.max(dashMm, look.widthMm));
		for (let x = -half; x < half; x += dash + m(gapMm)) runs.push([x, Math.min(half, x + dash)]);
	} else runs.push([-half, half]);
	const width = m(look.widthMm);
	const shapes: MarkShape[] = [];
	const { rim, ties } = look;
	if (rim) {
		const rimM = m(rim.widthMm);
		// A rim runs along a solid line's sides and stops with it, and goes round each dash.
		const past = look.dashMm ? rimM : 0;
		for (const [x0, x1] of runs) {
			shapes.push(bar(x0 - past, x1 + past, width + 2 * rimM, rim.color));
		}
	}
	const inked = look.opacity === undefined ? {} : { opacity: look.opacity };
	for (const [x0, x1] of runs) shapes.push({ ...bar(x0, x1, width, look.color), ...inked });
	if (ties) {
		const tie = m(ties.widthMm) / 2;
		for (let x = -half + m(ties.everyMm) / 2; x < half; x += m(ties.everyMm)) {
			shapes.push({ ...bar(x - tie, x + tie, m(ties.lengthMm), look.color), ...inked });
		}
	}
	return shapes;
}

/** How far below the middle of what is seen of a piece its foot stands, as a share of its picture's side. */
const FOOT_BELOW_MIDDLE: Record<PieceLook, number> = { carved: 0.16, token: 0.03 };

/** A sample of a piece, seen about a point of the sheet. */
function pieceSample(
	id: string,
	about: { x: number; y: number },
	piece: NonNullable<LegendEntry['piece']>,
	sizeM: number,
): PieceItem {
	const at = { x: about.x, y: about.y + FOOT_BELOW_MIDDLE[piece.look] * sizeM };
	const { shape: figure, look, color } = piece;
	const key = new Fingerprint()
		.addString(JSON.stringify([figure, look, color]))
		.addNumber(at.x)
		.addNumber(at.y)
		.addNumber(sizeM)
		.digest();
	return {
		id: `${ID}/${id}`,
		provenance: [ID],
		key,
		...at,
		heightM: 0,
		aside: { x: 0, y: 0 },
		shape: figure,
		look,
		color,
		sizeM,
	};
}

/** The world a sheet lies round, at the map's scale. */
export interface SheetView {
	extent: Bounds;
	metersPerMm: number;
}

/**
 * Lays out the sheet round the world: none where nothing is shown. The title stands at the top
 * left inside the line, the scale at the bottom left and the legend at the bottom right, each
 * `insetMm` in from the line. The compass rose stands in the top right corner, with the middle
 * of the rose and its letter as far from the line beside them as from the line above. The
 * legend lists `legend`, and is left out when that is empty.
 */
export function layOutSheet(
	{ extent, metersPerMm }: SheetView,
	input: SheetInput,
	style: SheetStyle,
	faces: FaceSet | undefined,
	typeface: Typeface,
	legend: readonly LegendEntry[] = [],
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
	// A word's capitals, in the sheet's millimeters: never smaller on paper than the style's least.
	const cap = (valueMm: number) => Math.max(valueMm, style.leastCapMm / scaled);
	const inner = extent;
	const framed = shown.has('frame');
	// The paper round the map is the frame's: with no frame the sheet is the world.
	const sheet = framed ? inset(inner, -mm(style.marginMm)) : inner;
	const marks: MarkItem[] = [];
	const labels: LabelItem[] = [];
	const pieces: PieceItem[] = [];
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
		halo: { color: style.halo.color, widthM: mm(style.halo.widthMm) },
	};
	const left = inner.minX + mm(style.insetMm);
	const right = inner.maxX - mm(style.insetMm);
	const { north } = style;
	const letterMm = cap(north.letterCapMm);
	const roseTallMm = letterMm + north.gapMm + north.northMm + north.mainMm;
	const roseWideMm = north.mainMm * 2;
	// Set by its edge, a rose taller than wide would stand nearer the line beside it than the
	// line above. It stands by its middle, as far from either.
	const roseX = inner.maxX - mm(style.insetMm + Math.max(roseTallMm, roseWideMm) / 2);
	const titleEnd = shown.has('north') ? roseX - mm(roseWideMm / 2 + style.insetMm) : right;
	// The subtitle stands under the title, or where the title would where there is none.
	let underTitle = inner.minY + mm(style.insetMm);
	if (shown.has('title') && set) {
		const { face, capMm, trackingEm, haloMm } = style.title;
		const onMap: Words = { ...set, halo: { ...set.halo, widthM: mm(haloMm) } };
		// Not by the locale of whoever derives it: the same title is set the same everywhere.
		const text = input.title.toUpperCase();
		const titled = (titleMm: number) => {
			const at = { x: left, y: inner.minY + mm(style.insetMm + titleMm) };
			return words('title', text, at, face, titleMm, trackingEm, 'start', onMap);
		};
		const fullMm = cap(capMm);
		const full = titled(fullMm);
		const fit = full ? (titleEnd - left) / full.bounds.maxX : 1;
		const titleMm = fit < 1 ? cap(fullMm * fit) : fullMm;
		underTitle = inner.minY + mm(style.insetMm + titleMm + style.subtitle.gapMm);
		const title = fit < 1 ? titled(titleMm) : full;
		if (title) labels.push(title);
	}
	const subtitle = input.subtitle?.trim();
	if (shown.has('subtitle') && set && subtitle) {
		const { face, capMm, haloMm } = style.subtitle;
		const line = words(
			'subtitle',
			subtitle,
			{ x: left, y: underTitle + mm(cap(capMm)) },
			face,
			cap(capMm),
			0,
			'start',
			{ ...set, halo: { ...set.halo, widthM: mm(haloMm) } },
		);
		if (line) labels.push(line);
	}
	if (shown.has('north')) {
		const tip = inner.minY + mm(style.insetMm + letterMm + north.gapMm);
		marks.push(compassRose({ x: roseX, y: tip + mm(north.northMm) }, style, paperM));
		const letter =
			set &&
			words(
				`${NORTH}/letter`,
				'N',
				{ x: roseX, y: tip - mm(north.gapMm) },
				north.face,
				letterMm,
				0,
				'middle',
				set,
			);
		if (letter) labels.push(letter);
	}
	if (shown.has('scale')) {
		const { scale } = style;
		const figureMm = cap(scale.labelCapMm);
		const unitM = METERS[input.units];
		const { length, segments } = roundLength((inner.maxX - inner.minX) * scale.mostShare, unitM);
		const lengthM = length * unitM;
		const top = inner.maxY - mm(style.insetMm + figureMm + scale.gapMm + scale.heightMm);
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
			const baseline = bar.maxY + mm(scale.gapMm + figureMm);
			const figure = (id: string, text: string, x: number, anchor: Anchor) =>
				words(id, text, { x, y: baseline }, scale.face, figureMm, 0, anchor, set);
			// Each figure stands centered under the end of its segment; the units follow the last.
			const figures = Array.from({ length: segments + 1 }, (_, k) =>
				figure(
					`${SCALE}/${k}`,
					grouped((length * k) / segments),
					bar.minX + k * segmentM,
					'middle',
				),
			).filter((label) => label !== undefined);
			labels.push(...figuresWithRoom(figures, mm(figureMm * FIGURE_GAP_OF_CAP)));
			const last = figures.at(-1);
			const units =
				last &&
				figure(
					`${SCALE}/units`,
					` ${input.units}`,
					last.x + last.bounds.maxX - set.halo.widthM,
					'start',
				);
			if (units) labels.push(units);
		}
	}
	if (shown.has('legend') && set && legend.length > 0) {
		const look = style.legend;
		const labelMm = cap(look.capMm);
		const headMm = cap(look.headCapMm);
		// Its paper is its ground: a word on it has a halo of paper, which shows nothing.
		const onPaper: Words = { ...set, halo: { ...set.halo, color: style.paper } };
		const worded = legend.map((entry) => ({
			entry,
			label: words(
				`${LEGEND}/${entry.id}/label`,
				entry.label,
				{ x: 0, y: 0 },
				look.face,
				labelMm,
				0,
				'start',
				onPaper,
			),
		}));
		const heading = words(
			`${LEGEND}/heading`,
			LEGEND_TITLE.toUpperCase(),
			{ x: 0, y: 0 },
			look.headFace,
			headMm,
			look.headTrackingEm,
			'start',
			onPaper,
		);
		const widthOf = (item: LabelItem | undefined) =>
			item ? item.bounds.maxX - item.bounds.minX - 2 * onPaper.halo.widthM : 0;
		const rowsWide =
			mm(look.sampleMm + look.gapMm) + Math.max(...worded.map(({ label }) => widthOf(label)));
		const width = Math.max(rowsWide, widthOf(heading)) + 2 * mm(look.padMm);
		// The first and the last row have no gap past their capitals but the panel's own.
		const pastCapsMm = (look.rowMm - labelMm) / 2;
		const rowMms = legend.map(({ piece }) => (piece ? look.pieceRowMm : look.rowMm));
		const rowsTall = mm(rowMms.reduce((sum, rowMm) => sum + rowMm, 0) - 2 * pastCapsMm);
		const height = mm(headMm + look.headGapMm) + rowsTall + 2 * mm(look.padMm);
		const box = {
			minX: right - width,
			minY: inner.maxY - mm(style.insetMm) - height,
			maxX: right,
			maxY: inner.maxY - mm(style.insetMm),
		};
		const about = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
		marks.push(
			mark(LEGEND_BOX, about, [
				rect(inset(box, -mm(look.lineMm)), about, style.ink),
				rect(box, about, style.paper),
			]),
		);
		const x = box.minX + mm(look.padMm);
		const top = box.minY + mm(look.padMm);
		if (heading) labels.push(movedTo(heading, { x, y: top + mm(headMm) }));
		let rowTopMm = headMm + look.headGapMm - pastCapsMm;
		worded.forEach(({ entry, label }, row) => {
			const rowMm = rowMms[row] ?? look.rowMm;
			const middle = top + mm(rowTopMm + rowMm / 2);
			rowTopMm += rowMm;
			const at = { x: x + mm(look.sampleMm) / 2, y: middle };
			if (entry.piece) {
				pieces.push(pieceSample(`${LEGEND}/${entry.id}`, at, entry.piece, mm(look.pieceMm)));
			} else {
				const sample = entry.line
					? lineSample(entry.line, mm(look.sampleMm), metersPerMm)
					: [...(entry.mark ?? [])];
				marks.push(mark(`${LEGEND}/${entry.id}`, at, sample));
			}
			if (label)
				labels.push(
					movedTo(label, {
						x: x + mm(look.sampleMm + look.gapMm),
						y: middle + mm(labelMm) / 2,
					}),
				);
		});
	}
	return {
		bounds: sheet,
		...(framed ? { cut: inner } : {}),
		marks,
		labels,
		...(pieces.length > 0 ? { pieces } : {}),
	};
}

/** What a mark covers about its point, from its shapes. */
function markBounds({ shapes }: MarkItem): Bounds {
	const box = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
	for (const shape of shapes) {
		if (shape.kind !== 'polygon') continue;
		for (let k = 0; k + 1 < shape.points.length; k += 2) {
			box.minX = Math.min(box.minX, shape.points[k] ?? 0);
			box.maxX = Math.max(box.maxX, shape.points[k] ?? 0);
			box.minY = Math.min(box.minY, shape.points[k + 1] ?? 0);
			box.maxY = Math.max(box.maxY, shape.points[k + 1] ?? 0);
		}
	}
	return box;
}

/** The marks of a sheet that names keep clear of. Its frame keeps them off by the world's edge already. */
const KEPT_CLEAR: ReadonlySet<string> = new Set(
	[NORTH, SCALE, LEGEND_BOX].map((id) => `${ID}/${id}`),
);

/**
 * What of a sheet the map's names keep clear of: its words, the rose, the scale's bar and the
 * legend's panel. Each stands for itself, by its own key.
 */
export function sheetKeptClear(sheet: SheetItems | undefined): NamesBefore {
	if (!sheet) return NO_NAMES_BEFORE;
	const marks = sheet.marks
		.filter(({ id }) => KEPT_CLEAR.has(id))
		.map((item) => ({ ...item, bounds: markBounds(item) }));
	return { labels: [...sheet.labels, ...marks] };
}
