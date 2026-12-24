// Names that can be read at any magnification (PLAN D158). The engine sets every name at a size on
// paper, so zoomed out a village's name is too small to read. From there on the names of places
// keep a readable size on screen, and one gives way where it would cover a more important name or
// another place's mark. Exports print the names as the engine set them.
import { type Bounds, GLYPH_STRIDE, type LabelItem } from '@map/scene';
import type { Face, FaceId, FaceSet } from '@map/text';

/**
 * How tall a name's letters must be on screen to be read easily: its small letters, or its
 * capitals where it is set in capitals. This is about as tall as the interface's smallest text.
 */
export const READABLE_LETTERS_PX = 5.5;
/**
 * The names are worked out again this many times as the view zooms in to twice as close. Between
 * two steps a name grows with the map, by too little to notice.
 */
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

/** A label drawn this many times larger about the point it is drawn about. */
function enlarged(label: LabelItem, scale: number): LabelItem {
	const { bounds, halo } = label;
	const glyphs = label.glyphs.slice();
	for (let at = 0; at < glyphs.length; at += GLYPH_STRIDE) {
		glyphs[at + 1] = (glyphs[at + 1] ?? 0) * scale;
		glyphs[at + 2] = (glyphs[at + 2] ?? 0) * scale;
	}
	const larger: LabelItem = {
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
	};
	originals.set(larger, label);
	return larger;
}

/** An enlarged label at the size the map sets it. Any other label is returned as it is. */
export function asSet(label: LabelItem): LabelItem {
	return originals.get(label) ?? label;
}

/** A label large enough to read at a scale: itself where it is, or else a larger one. */
export function readable(
	label: LabelItem,
	faces: FaceSet | undefined,
	pixelsPerMeter: number,
): LabelItem {
	const face = faces?.get(label.face as FaceId);
	if (!face) return label;
	const scale = READABLE_LETTERS_PX / (lettersM(label, face) * pixelsPerMeter);
	return scale > 1 ? enlarged(label, scale) : label;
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
	/** How far up the page each meter of height is drawn. */
	liftPerM: number;
	/** The marks of every place on the map. */
	marks: readonly PlaceMark[];
}

/** A cell of the page this many pixels wide holds a few names. */
const CELL_PX = 96;

/** What a place's name covers of the page, with the room round its letters. It is set straight. */
function boxOf({ x, y, heightM, bounds }: LabelItem, liftPerM: number): Bounds {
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
	if (!face) return [boxOf(label, liftPerM)];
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
 * The engine has kept labels clear of each other at their own size, so where none is made larger
 * the same list comes back.
 */
export function readableNames(
	labels: readonly LabelItem[],
	{ faces, pixelsPerMeter, liftPerM, marks }: NamesView,
): readonly LabelItem[] {
	const places = new Set(marks.map(({ id }) => id));
	const sized = labels.map((label) =>
		places.has(ownerOf(label)) ? readable(label, faces, pixelsPerMeter) : label,
	);
	if (sized.every((label, k) => label === labels[k])) return labels;
	const drawn = new Boxes(CELL_PX / pixelsPerMeter);
	const larger = new Boxes(CELL_PX / pixelsPerMeter);
	for (const { id, x, y, reachM } of marks) {
		drawn.add([{ minX: x - reachM, minY: y - reachM, maxX: x + reachM, maxY: y + reachM }], id);
	}
	return sized.filter((label) => {
		const own = ownerOf(label);
		const covers = places.has(own)
			? [boxOf(label, liftPerM)]
			: lettersOf(label, faces?.get(label.face as FaceId), liftPerM);
		const isLarger = asSet(label) !== label;
		if ((isLarger ? drawn : larger).meet(covers, own)) return false;
		drawn.add(covers, own);
		if (isLarger) larger.add(covers, own);
		return true;
	});
}
