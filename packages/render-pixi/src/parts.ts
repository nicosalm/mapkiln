// What people put on the map (lines, marks) is many small things, of which an edit changes
// one. Each kind is drawn in parts: the things that begin in one cell of a grid over the map
// are one drawing. A part is drawn again only when something in it is another, and is passed
// over while none of it shows on the canvas: on a map of a thousand roads, drawing one more
// redraws a few dozen, where one drawing of them all took the page some 80 ms to make again.
//
// The scene lists things back to front. Two things of different parts may be drawn in either
// order, so where that order would show (they overlap, and are told to clash) the later of
// them, and everything listed after it, goes to a level of parts of its own, drawn over the
// levels before it.
import type { Bounds } from '@map/scene';
import { type Container, Graphics } from 'pixi.js';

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

export interface PartsDrawing<Item> {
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
	paint: (drawings: readonly Graphics[], items: readonly Item[]) => void;
}

interface Part {
	/** What it was drawn from: the same again draws nothing. */
	key: string;
	drawings: Graphics[];
	bounds: Bounds;
}

interface Entry<Item> {
	item: Item;
	cell: string;
	bounds: Bounds;
}

function overlap(a: Bounds, b: Bounds): boolean {
	return a.maxX >= b.minX && a.minX <= b.maxX && a.maxY >= b.minY && a.minY <= b.maxY;
}

export class Parts<Item extends Parted> {
	readonly #parts = new Map<string, Part>();
	/** How many parts were drawn anew, in all: the rest were kept. */
	painted = 0;

	/** `layers` are what its drawings go into, the lowest first: every part has a drawing in each. */
	constructor(private readonly layers: readonly Container[]) {}

	/** Draws the items, back to front, each in the part it belongs to. */
	draw(
		items: readonly Item[],
		{ cellM, placed, clashes, common, paint }: PartsDrawing<Item>,
	): void {
		const grouped = new Map<string, { items: Item[]; bounds: Bounds }>();
		let level = 0;
		/** For each cell, the items of the level in use that lie in it, and those of other cells that reach into it. */
		let within = new Map<string, Entry<Item>[]>();
		let reaching = new Map<string, Entry<Item>[]>();
		for (const item of items) {
			const { x, y, bounds } = placed(item);
			const cell = `${Math.floor(x / cellM)},${Math.floor(y / cellM)}`;
			const entry = { item, cell, bounds };
			/** The cells its drawing reaches into beside its own. */
			const reached: string[] = [];
			if (clashes) {
				const fromI = Math.floor(bounds.minX / cellM);
				const toI = Math.floor(bounds.maxX / cellM);
				const fromJ = Math.floor(bounds.minY / cellM);
				const toJ = Math.floor(bounds.maxY / cellM);
				for (let j = fromJ; j <= toJ; j++) {
					for (let i = fromI; i <= toI; i++) {
						const other = `${i},${j}`;
						if (other !== cell) reached.push(other);
					}
				}
				const met = (earlier: Entry<Item>) =>
					earlier.cell !== cell && overlap(earlier.bounds, bounds) && clashes(earlier.item, item);
				// Two things overlap in a cell at least one of them reaches into: its own, the
				// other's, or a third that both reach into from either side.
				const clash =
					(reaching.get(cell) ?? []).some(met) ||
					reached.some(
						(other) => (within.get(other) ?? []).some(met) || (reaching.get(other) ?? []).some(met),
					);
				if (clash) {
					level += 1;
					within = new Map();
					reaching = new Map();
				}
				const add = (kept: Map<string, Entry<Item>[]>, at: string) => {
					const list = kept.get(at);
					if (list) list.push(entry);
					else kept.set(at, [entry]);
				};
				add(within, cell);
				for (const other of reached) add(reaching, other);
			}
			const id = `${level}/${cell}`;
			const group = grouped.get(id);
			if (!group) {
				grouped.set(id, { items: [item], bounds: { ...bounds } });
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
		// A map keeps its parts in the order they were first met, level after level: the order
		// the layers hold their drawings in.
		const ordered: Part[] = [];
		for (const [id, { items: own, bounds }] of grouped) {
			const key = `${common}|${own.map((item) => `${item.id}:${item.key}`).join('|')}`;
			let part = this.#parts.get(id);
			if (!part) {
				part = { key: '', drawings: this.layers.map(() => new Graphics()), bounds };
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
