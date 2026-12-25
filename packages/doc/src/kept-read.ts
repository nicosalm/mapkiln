// Every edit to a world has its document read again, whoever made it, and nearly all of it reads
// as it did. Here what was read is kept until something in it changes, and whatever reads the
// same is given as the very object it was, so nothing worked out from it is worked out again.
import type * as Y from 'yjs';

type SharedType = Y.Map<unknown> | Y.Array<unknown>;

/** A part of a document as it was last read. */
interface Part {
	/** What in the document it was read from. */
	from: readonly SharedType[];
	read: unknown;
	/** Whether something in it has changed since. */
	stale: boolean;
}

export class KeptRead {
	readonly #parts = new Map<string, Part>();
	readonly #records = new WeakMap<object, unknown>();
	/** How many transactions have begun and not yet said what they changed. Nothing is kept meanwhile. */
	#open = 0;

	constructor(doc: Y.Doc) {
		doc.on('beforeTransaction', () => {
			this.#open += 1;
		});
		doc.on('afterTransaction', ({ changedParentTypes }: Y.Transaction) => {
			this.#open -= 1;
			const changed = new Set<object>(changedParentTypes.keys());
			for (const type of changed) this.#records.delete(type);
			for (const part of this.#parts.values()) {
				if (part.from.some((type) => changed.has(type))) part.stale = true;
			}
		});
	}

	/** A part of the document, read again only once something in what it is read from has changed. */
	part<T>(name: string, from: readonly SharedType[], read: () => T): T {
		const held = this.#parts.get(name);
		const stands = held?.from.every((type, k) => type === from[k]) && !held.stale;
		if (held && stands && this.#open === 0) return held.read as T;
		const now = keepSame(held?.read, read());
		if (this.#open === 0) this.#parts.set(name, { from, read: now, stale: false });
		return now;
	}

	/** What one record reads as by itself, read again only once something in the record has changed. */
	record<T>(record: SharedType, read: () => T): T {
		if (this.#open > 0) return read();
		if (!this.#records.has(record)) this.#records.set(record, read());
		return this.#records.get(record) as T;
	}
}

const isHeld = (value: unknown): value is object => typeof value === 'object' && value !== null;

const idOf = (item: unknown): unknown => (isHeld(item) && 'id' in item ? item.id : undefined);

/**
 * `now`, with every part of it that equals the same part of `was` given as that very object. Items
 * of a list are matched by id where they have one, and otherwise by place.
 */
export function keepSame<T>(was: unknown, now: T): T {
	if (was === now || !isHeld(was) || !isHeld(now)) return now;
	// A list is never a record that lists nothing, nor is either a path.
	if (Object.getPrototypeOf(was) !== Object.getPrototypeOf(now)) return now;
	if (was instanceof Float64Array && now instanceof Float64Array) {
		return was.length === now.length && now.every((value, k) => value === was[k])
			? (was as T)
			: now;
	}
	if (Array.isArray(was) && Array.isArray(now)) {
		const byId = new Map(was.map((item) => [idOf(item), item]));
		const kept = now.map((item, k) => {
			const id = idOf(item);
			return keepSame(id === undefined ? was[k] : byId.get(id), item);
		});
		const same = kept.length === was.length && kept.every((item, k) => item === was[k]);
		return (same ? was : kept) as T;
	}
	const before = was as Record<string, unknown>;
	const kept = Object.entries(now).map(
		([key, value]) => [key, keepSame(before[key], value)] as const,
	);
	const same =
		kept.length === Object.keys(before).length &&
		kept.every(([key, value]) => Object.hasOwn(before, key) && value === before[key]);
	return (same ? was : Object.fromEntries(kept)) as T;
}
