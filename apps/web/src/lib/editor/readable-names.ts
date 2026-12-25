// Names that can be read at any magnification (PLAN D158). The engine sets every name at a size on
// paper, so zoomed out a village's name is too small to read. From there on the names of places
// keep a readable size on screen, and one gives way where it would cover a more important name or
// another place's mark. Any other name is left out until it can be read. Zooming in, names appear in
// turn, the largest first. Exports print the names as the engine set them.
import type { HeldLabel } from '@map/render-pixi';
import { type Bounds, GLYPH_STRIDE, type LabelItem } from '@map/scene';
import type { Face, FaceId, FaceSet } from '@map/text';
import { LAST_NAMES_MAGNIFICATION, METERS_PER_MM, OVERVIEW_BELOW_MAGNIFICATION } from './config';

/**
 * How tall a name's letters must be on screen to be read easily: its small letters, or its
 * capitals where it is set in capitals. This is about as tall as the interface's smallest text.
 */
export const READABLE_LETTERS_PX = 5.5;
/**
 * The names of areas, roads and rivers are not enlarged. Each is drawn once its capitals are this
 * many screen pixels tall, because smaller letters blur on a standard display. A blank world opens
 * just close enough to show a road's name.
 */
export const LEAST_CAPS_SCREEN_PX = 6.25;
const METERS_PER_PT = (METERS_PER_MM * 25.4) / 72;
/** The size of a village's name on paper, the smallest name of a place. */
const SMALLEST_PLACE_PT = 6.5;
/**
 * How much of the difference in size between names is kept where they are enlarged. At 1 a capital's
 * name crowds out its neighbors, and at 0 it is no larger than a village's.
 */
const RANK_KEPT = 0.6;
/** Names of at least this size on paper appear as soon as the overview ends. */
const FIRST_NAMES_PT = 8;
/** Names of this size or smaller appear last. The names of roads are this size. */
const LAST_NAMES_PT = 5.5;
/** A name with capitals this many CSS pixels tall is always shown. In a small world most names are. */
const LARGE_CAPS_PX = 14;
/** The names are worked out again this many times as the view zooms in to twice as close. */
const STEPS_PER_DOUBLING = 8;

/** The scale at the start of the zoom step a scale lies in. */
export function nameStep(pixelsPerMeter: number): number {
	return 2 ** (Math.floor(Math.log2(pixelsPerMeter) * STEPS_PER_DOUBLING) / STEPS_PER_DOUBLING);
}

/** How tall a label's letters are on the ground, in meters. */
function lettersM({ text, emM }: LabelItem, face: Face): number {
	const height = text === text.toUpperCase() ? face.capHeight : face.xHeight;
	return (emM * height) / face.unitsPerEm;
}

/** The label each enlarged one was made from. */
const originals = new WeakMap<LabelItem, LabelItem>();

/**
 * A label drawn this many times larger about the point it is drawn about. The renderer keeps it at
 * that size on screen until the view is close enough for the size the map sets it at.
 */
function enlarged(label: LabelItem, scale: number, pixelsPerMeter: number): HeldLabel {
	const { bounds, halo } = label;
	const glyphs = label.glyphs.slice();
	for (let at = 0; at < glyphs.length; at += GLYPH_STRIDE) {
		glyphs[at + 1] = (glyphs[at + 1] ?? 0) * scale;
		glyphs[at + 2] = (glyphs[at + 2] ?? 0) * scale;
	}
	const larger: HeldLabel = {
		...label,
		key: `${label.key}*${scale}`,
		emM: label.emM * scale,
		glyphs,
		bounds: {
			minX: bounds.minX * scale,
			minY: bounds.minY * scale,
			maxX: bounds.maxX * scale,
			maxY: bounds.maxY * scale,
		},
		...(halo ? { halo: { ...halo, widthM: halo.widthM * scale } } : {}),
		held: { pixelsPerMeter, least: 1 / scale },
	};
	originals.set(larger, label);
	return larger;
}

/** An enlarged label at the size the map sets it. Any other label is returned as it is. */
export function asSet(label: LabelItem): LabelItem {
	return originals.get(label) ?? label;
}

/** How tall the letters of an enlarged name are, in CSS pixels: taller for a more important place. */
function enlargedLettersPx({ emM }: LabelItem): number {
	const share = Math.max(1, emM / (SMALLEST_PLACE_PT * METERS_PER_PT));
	return READABLE_LETTERS_PX * share ** RANK_KEPT;
}

/** A label large enough to read at a scale: itself where it is, or else a larger one. */
export function readable(
	label: LabelItem,
	faces: FaceSet | undefined,
	pixelsPerMeter: number,
): HeldLabel {
	const face = faces?.get(label.face as FaceId);
	if (!face) return label;
	const scale = enlargedLettersPx(label) / (lettersM(label, face) * pixelsPerMeter);
	return scale > 1 ? enlarged(label, scale, pixelsPerMeter) : label;
}

/** How tall a label's capitals are on screen, in CSS pixels. */
const capPxOf = ({ emM }: LabelItem, face: Face, pixelsPerMeter: number): number =>
	((emM * face.capHeight) / face.unitsPerEm) * pixelsPerMeter;

/** Whether the map is zoomed in far enough for a name to have its turn. */
function hasAppeared(
	label: LabelItem,
	{ faces, pixelsPerMeter, magnification }: NamesView,
): boolean {
	const sizePt = label.emM / METERS_PER_PT;
	if (magnification === undefined || sizePt >= FIRST_NAMES_PT) return true;
	const turn = Math.min(1, (FIRST_NAMES_PT - sizePt) / (FIRST_NAMES_PT - LAST_NAMES_PT));
	const span = LAST_NAMES_MAGNIFICATION / OVERVIEW_BELOW_MAGNIFICATION;
	if (magnification >= OVERVIEW_BELOW_MAGNIFICATION * span ** turn) return true;
	const face = faces?.get(label.face as FaceId);
	return face !== undefined && capPxOf(label, face, pixelsPerMeter) >= LARGE_CAPS_PX;
}

/** Whether a name can be read at the size the engine set it. */
function readsAsSet(
	label: LabelItem,
	{ faces, pixelsPerMeter, pixelRatio, wholeCapPx }: NamesView,
): boolean {
	const face = faces?.get(label.face as FaceId);
	if (!face) return true;
	const leastPx = Math.max(wholeCapPx, LEAST_CAPS_SCREEN_PX / pixelRatio);
	return capPxOf(label, face, pixelsPerMeter) >= leastPx;
}

/** A cell's number is its column times this, plus its row: more rows than a world has. */
const CELLS_APART = 2 ** 20;

/** Boxes on the page, sorted into square cells, to ask whether another box meets any of them. */
class Boxes {
	private readonly cells = new Map<number, { box: Bounds; owner: string }[]>();

	constructor(private readonly cellM: number) {}

	/** Calls `visit` with each cell a box lies in, until it answers true. Says whether it did. */
	private someCell(box: Bounds, visit: (cell: number) => boolean): boolean {
		const last = { i: Math.floor(box.maxX / this.cellM), j: Math.floor(box.maxY / this.cellM) };
		for (let i = Math.floor(box.minX / this.cellM); i <= last.i; i++) {
			for (let j = Math.floor(box.minY / this.cellM); j <= last.j; j++) {
				if (visit(i * CELLS_APART + j)) return true;
			}
		}
		return false;
	}

	add(boxes: readonly Bounds[], owner: string): void {
		for (const box of boxes) {
			this.someCell(box, (key) => {
				const cell = this.cells.get(key);
				if (cell) cell.push({ box, owner });
				else this.cells.set(key, [{ box, owner }]);
				return false;
			});
		}
	}

	/** Whether any of these boxes meets one that belongs to something else. */
	meet(boxes: readonly Bounds[], owner: string): boolean {
		return boxes.some((box) =>
			this.someCell(box, (key) =>
				(this.cells.get(key) ?? []).some(
					(other) => other.owner !== owner && overlaps(box, other.box),
				),
			),
		);
	}
}

function overlaps(a: Bounds, b: Bounds): boolean {
	return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

/** Where a place's mark is drawn on the page, and how far it reaches from there. */
export interface PlaceMark {
	/** The entity the place is named by. */
	id: string;
	x: number;
	y: number;
	reachM: number;
}

export interface NamesView {
	faces: FaceSet | undefined;
	pixelsPerMeter: number;
	/** How far the map is zoomed in, for names to appear in turn. Left out, they all appear together. */
	magnification?: number;
	/** How many screen pixels make up one CSS pixel. A sharp display has two or more. */
	pixelRatio: number;
	/** The map draws a name at full strength once its capitals are this many CSS pixels tall. */
	wholeCapPx: number;
	/** How far up the page each meter of height is drawn. */
	liftPerM: number;
	/** The marks of every place on the map. */
	marks: readonly PlaceMark[];
}

/** A cell of the page this many pixels wide holds a few names. */
const CELL_PX = 96;

/** What a label covers of the page, with the room round its letters. */
export function labelBox({ x, y, heightM, bounds }: LabelItem, liftPerM: number): Bounds {
	const drawnY = y - heightM * liftPerM;
	return {
		minX: x + bounds.minX,
		minY: drawnY + bounds.minY,
		maxX: x + bounds.maxX,
		maxY: drawnY + bounds.maxY,
	};
}

/** What the letters of any other name cover: a box for each, since the name may run on an arc. */
function lettersOf(label: LabelItem, face: Face | undefined, liftPerM: number): Bounds[] {
	if (!face) return [labelBox(label, liftPerM)];
	const { glyphs, emM } = label;
	const y = label.y - label.heightM * liftPerM;
	const scale = emM / face.unitsPerEm;
	const boxes: Bounds[] = [];
	for (let at = 0; at < glyphs.length; at += GLYPH_STRIDE) {
		const ink = face.box(glyphs[at] ?? 0);
		if (ink.maxX <= ink.minX) continue;
		const [ux, uy] = [glyphs[at + 3] ?? 1, glyphs[at + 4] ?? 0];
		// The ink's middle and half its size, turned the way the baseline runs.
		const [along, up] = [((ink.minX + ink.maxX) / 2) * scale, ((ink.minY + ink.maxY) / 2) * scale];
		const [wide, tall] = [((ink.maxX - ink.minX) / 2) * scale, ((ink.maxY - ink.minY) / 2) * scale];
		const middleX = label.x + (glyphs[at + 1] ?? 0) + along * ux + up * uy;
		const middleY = y + (glyphs[at + 2] ?? 0) + along * uy - up * ux;
		const reachX = wide * Math.abs(ux) + tall * Math.abs(uy);
		const reachY = wide * Math.abs(uy) + tall * Math.abs(ux);
		boxes.push({
			minX: middleX - reachX,
			minY: middleY - reachY,
			maxX: middleX + reachX,
			maxY: middleY + reachY,
		});
	}
	return boxes;
}

const ownerOf = ({ provenance }: LabelItem) => provenance[0] ?? '';

/**
 * The names the map draws at a scale, from the labels the engine set, most important first. The
 * names of places are made large enough to read, and one is left out where it would then cover a
 * more important name or another place's mark. A less important name it covers is left out too.
 * Any other name is left out while it is too small to read, so it cannot push out a place's name.
 * Names whose turn has not come are left out first.
 * The engine has kept labels clear of each other at their own size, so the same list is returned
 * when none is enlarged or left out.
 */
export function readableNames(labels: readonly LabelItem[], view: NamesView): readonly HeldLabel[] {
	const { faces, pixelsPerMeter, liftPerM, marks } = view;
	const places = new Set(marks.map(({ id }) => id));
	const sized = labels.flatMap((label) => {
		if (!hasAppeared(label, view)) return [];
		if (places.has(ownerOf(label))) return [readable(label, faces, pixelsPerMeter)];
		return readsAsSet(label, view) ? [label] : [];
	});
	if (sized.length === labels.length && sized.every((label, k) => label === labels[k]))
		return labels;
	const drawn = new Boxes(CELL_PX / pixelsPerMeter);
	const larger = new Boxes(CELL_PX / pixelsPerMeter);
	for (const { id, x, y, reachM } of marks) {
		drawn.add([{ minX: x - reachM, minY: y - reachM, maxX: x + reachM, maxY: y + reachM }], id);
	}
	return sized.filter((label) => {
		const own = ownerOf(label);
		const covers = places.has(own)
			? [labelBox(label, liftPerM)]
			: lettersOf(label, faces?.get(label.face as FaceId), liftPerM);
		const isLarger = asSet(label) !== label;
		if ((isLarger ? drawn : larger).meet(covers, own)) return false;
		drawn.add(covers, own);
		if (isLarger) larger.add(covers, own);
		return true;
	});
}
