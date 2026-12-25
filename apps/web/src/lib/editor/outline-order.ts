// How the outline lists what is named: by category under headings, or in one list by name or by
// how far each lies from the middle of the view.
import { z } from 'zod';
import { kept } from '../kept';
import { byText } from './text-order';
import type { Point } from './view';

export const OUTLINE_ORDERS = [
	{ id: 'category', label: 'Category' },
	{ id: 'name', label: 'Name' },
	{ id: 'distance', label: 'Distance from center' },
] as const;

export type OutlineOrder = (typeof OUTLINE_ORDERS)[number]['id'];

const OutlineOrderSchema = z.enum(['category', 'name', 'distance']);

/** The order this browser last listed the outline in, kept between visits. */
export const keptOutlineOrder = kept('mapkiln:outline-order', OutlineOrderSchema);

export function isOutlineOrder(value: string): value is OutlineOrder {
	return OutlineOrderSchema.safeParse(value).success;
}

/** What a row is listed by in one list: its title, its key, and where it lies on the page. */
export interface Listed {
	key: string;
	title: string;
	/** Where it lies on the page, where it lies anywhere. */
	at: Point | undefined;
}

/** Orders rows by title, two of one title by key. */
export const byTitle = (a: Listed, b: Listed) =>
	byText(a.title, b.title) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/**
 * Rows in one list nearest the center first. Ties fall to the title, then the key, so two rows as
 * far away keep their order; a row that lies nowhere goes last.
 */
export function listedByDistance<T extends Listed>(rows: readonly T[], center: Point): T[] {
	const distance = new Map(
		rows.map((row) => [
			row.key,
			row.at ? Math.hypot(row.at.x - center.x, row.at.y - center.y) : Number.POSITIVE_INFINITY,
		]),
	);
	return rows.toSorted(
		(a, b) => (distance.get(a.key) ?? 0) - (distance.get(b.key) ?? 0) || byTitle(a, b),
	);
}

/**
 * Sorts a list that changes little from one time to the next. It starts from the order the list
 * was last sorted into, so a list that is still in order takes one comparison an item. `compare`
 * must never call two items equal: the result would then depend on what was sorted before.
 */
export class KeptSort<T> {
	#last: readonly string[] = [];

	constructor(
		private readonly keyOf: (item: T) => string,
		private readonly compare: (a: T, b: T) => number,
	) {}

	sort(items: readonly T[]): T[] {
		const byKey = new Map(items.map((item) => [this.keyOf(item), item]));
		const started: T[] = [];
		for (const key of this.#last) {
			const item = byKey.get(key);
			if (item === undefined) continue;
			started.push(item);
			byKey.delete(key);
		}
		const sorted = [...started, ...byKey.values()].sort(this.compare);
		this.#last = sorted.map(this.keyOf);
		return sorted;
	}
}
