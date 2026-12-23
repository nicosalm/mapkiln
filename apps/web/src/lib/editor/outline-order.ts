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

const byTitle = (a: Listed, b: Listed) =>
	byText(a.title, b.title) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/** Rows in one list by title, ties by key. */
export function listedByName<T extends Listed>(rows: readonly T[]): T[] {
	return rows.toSorted(byTitle);
}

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
 * Keeps each row that reads as it did, so that a list made again after an edit gives the page the
 * very rows it drew, and only those that changed are drawn again.
 */
export class KeptRows<T extends { key: string }> {
	#last = new Map<string, T>();
	readonly #same: (was: T, row: T) => boolean;

	constructor(same: (was: T, row: T) => boolean) {
		this.#same = same;
	}

	/** The lists shown together, each row the one last given for its key where the two are the same. */
	keep<S extends { rows: readonly T[] }>(lists: readonly S[]): (S & { rows: T[] })[] {
		const next = new Map<string, T>();
		const kept = lists.map((list) => ({
			...list,
			rows: list.rows.map((row) => {
				const was = this.#last.get(row.key);
				const own = was && this.#same(was, row) ? was : row;
				next.set(row.key, own);
				return own;
			}),
		}));
		this.#last = next;
		return kept;
	}
}
