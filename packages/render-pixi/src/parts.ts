// What people put on the map (lines, marks) is many small things, of which an edit changes
// one. Each kind is drawn in parts: the things that begin in one cell of a grid over the map
// are one drawing. A part is drawn again only when something in it is another, and is passed
// over while none of it shows on the canvas: on a map of a thousand roads, drawing one more
// redraws a few dozen, where one drawing of them all took the page some 80 ms to make again.
//
// The scene lists things back to front. Two things of different parts may be drawn in either
// order, so where that order would show (they overlap, and are told to clash) the later of
// them goes to a level of parts drawn over the earlier one's. Everything else stays as low as it
// can: each part is a drawing of its own, and a level for all that follows cost every frame.
import type { Bounds } from '@map/scene';
import { type Container, Graphics } from 'pixi.js';

/** What one part of a layer is drawn as. */
export interface PartDrawing extends Container {
	/** Takes away what is drawn, for the part to be drawn again. */
	clear(): unknown;
}

/** A map is drawn in parts this many across the longer side of its extent. */
export const PARTS_ACROSS = 8;

/** Something drawn in a part: its id and the fingerprint of what it draws tell it from any other. */
export interface Parted {
	id: string;
	key: string;
}

/** Where one of them is drawn, in world meters. */
export interface Placed {
	/** The point that says which part it belongs to. */
	x: number;
	y: number;
	/** What of the page it may cover. */
	bounds: Bounds;
}

export interface PartsDrawing<Item, Drawing extends PartDrawing = Graphics> {
	/** The side of a part. */
	cellM: number;
	placed: (item: Item) => Placed;
	/**
	 * Whether the order two of them are drawn in shows where they overlap. Without it none do:
	 * things all of one color cover each other unseen.
	 */
	clashes?: (earlier: Item, later: Item) => boolean;
	/** What every part's drawing depends on beside its own items: when it is another, all are drawn again. */
	common: string;
	/** Draws a part's items into its drawings, one drawing to each layer. */
	paint: (drawings: readonly Drawing[], items: readonly Item[]) => void;
}

interface Part<Drawing> {
	/** What it was drawn from: the same again draws nothing. */
	key: string;
	drawings: Drawing[];
	bounds: Bounds;
}

interface Entry<Item> {
	item: Item;
	cell: string;
	bounds: Bounds;
	level: number;
}

function overlap(a: Bounds, b: Bounds): boolean {
	return a.maxX >= b.minX && a.minX <= b.maxX && a.maxY >= b.minY && a.minY <= b.maxY;
}

/**
 * A drawing kept on the GPU as it is. Pixi gathers small drawings into one buffer, which it works
 * out and sends again on every frame the view moves in: on the heavy world a few small parts took
 * 2.5 ms a frame that way.
 */
export function newGraphics(): Graphics {
	const drawing = new Graphics();
	drawing.context.batchMode = 'no-batch';
	return drawing;
}

export class Parts<Item extends Parted, Drawing extends PartDrawing = Graphics> {
	readonly #parts = new Map<string, Part<Drawing>>();
	/** How many parts were drawn anew, in all: the rest were kept. */
	painted = 0;

	/** `layers` are what its drawings go into, the lowest first: every part has a drawing in each. */
	constructor(
		private readonly layers: readonly Container[],
		private readonly newDrawing: () => Drawing,
	) {}

	/** Draws the items, back to front, each in the part it belongs to. */
	draw(
		items: readonly Item[],
		{ cellM, placed, clashes, common, paint }: PartsDrawing<Item, Drawing>,
	): void {
		const grouped = new Map<string, { items: Item[]; bounds: Bounds; level: number }>();
		/** The items so far that lie in each cell or reach into it. */
		const reaching = new Map<string, Entry<Item>[]>();
		for (const item of items) {
			const { x, y, bounds } = placed(item);
			const cell = `${Math.floor(x / cellM)},${Math.floor(y / cellM)}`;
			let level = 0;
			if (clashes) {
				// Two things that overlap share a cell that both of them reach into.
				const shared: Entry<Item>[][] = [];
				const toI = Math.floor(bounds.maxX / cellM);
				const toJ = Math.floor(bounds.maxY / cellM);
				for (let j = Math.floor(bounds.minY / cellM); j <= toJ; j++) {
					for (let i = Math.floor(bounds.minX / cellM); i <= toI; i++) {
						const at = `${i},${j}`;
						const entries = reaching.get(at) ?? [];
						if (entries.length === 0) reaching.set(at, entries);
						shared.push(entries);
					}
				}
				for (const entries of shared) {
					for (const earlier of entries) {
						// A part draws its items in the order listed, so two of one part need no level between them.
						const above = earlier.cell === cell ? earlier.level : earlier.level + 1;
						if (above > level && overlap(earlier.bounds, bounds) && clashes(earlier.item, item)) {
							level = above;
						}
					}
				}
				const entry = { item, cell, bounds, level };
				for (const entries of shared) entries.push(entry);
			}
			const id = `${level}/${cell}`;
			const group = grouped.get(id);
			if (!group) {
				grouped.set(id, { items: [item], bounds: { ...bounds }, level });
				continue;
			}
			group.items.push(item);
			group.bounds.minX = Math.min(group.bounds.minX, bounds.minX);
			group.bounds.minY = Math.min(group.bounds.minY, bounds.minY);
			group.bounds.maxX = Math.max(group.bounds.maxX, bounds.maxX);
			group.bounds.maxY = Math.max(group.bounds.maxY, bounds.maxY);
		}
		for (const [id, part] of this.#parts) {
			if (grouped.has(id)) continue;
			for (const drawing of part.drawings) drawing.destroy();
			this.#parts.delete(id);
		}
		// The layers hold their drawings level after level.
		const ordered: Part<Drawing>[] = [];
		const byLevel = [...grouped].sort(([, a], [, b]) => a.level - b.level);
		for (const [id, { items: own, bounds }] of byLevel) {
			const key = `${common}|${own.map((item) => `${item.id}:${item.key}`).join('|')}`;
			let part = this.#parts.get(id);
			if (!part) {
				part = { key: '', drawings: this.layers.map(() => this.newDrawing()), bounds };
				this.#parts.set(id, part);
			}
			part.bounds = bounds;
			if (part.key !== key) {
				part.key = key;
				for (const drawing of part.drawings) drawing.clear();
				paint(part.drawings, own);
				this.painted += 1;
			}
			ordered.push(part);
		}
		this.layers.forEach((layer, index) => {
			layer.removeChildren();
			const drawings = ordered.flatMap((part) => part.drawings[index] ?? []);
			if (drawings.length > 0) layer.addChild(...drawings);
		});
	}

	/** Shows the parts that reach into a part of the page, and no others. */
	cull(shown: Bounds): void {
		for (const { drawings, bounds } of this.#parts.values()) {
			const visible = overlap(bounds, shown);
			for (const drawing of drawings) drawing.visible = visible;
		}
	}

	destroy(): void {
		for (const { drawings } of this.#parts.values()) {
			for (const drawing of drawings) drawing.destroy();
		}
		this.#parts.clear();
	}
}
