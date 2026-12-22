// What one change to the world was, read from what its transaction wrote: enough for a history
// to say "painted land" or "named Aldmark" without every command having to describe itself. It
// names the kind of thing changed, whether it was made, removed or changed, and the thing's name
// where it has one. The words are the app's.
import * as Y from 'yjs';
import { ENTITY_KEYS, FEATURE_KEYS, LAYER_KEYS, ROOT } from './world';

/** The kinds of thing a step changes, by where the world keeps them. */
export type StepWhat = 'paint' | 'feature' | 'entity' | 'peak' | 'field' | 'setting' | 'meta';

export interface StepSummary {
	what: StepWhat;
	how: 'added' | 'removed' | 'changed';
	/** The name of what was changed, where it has one now. */
	name?: string;
	/**
	 * Which of its kind: a paint layer's role, a feature's kind, a setting's id, or the key of
	 * the world's own that was set (its style, its typeface, its subtitle).
	 */
	which?: string;
	/**
	 * What was written, where the step is told by it: the value a setting or a key of the
	 * world's own now has, what a stroke paints (`null` clears), or a feature's class.
	 */
	value?: unknown;
}

/** The roots a step is told by, the most telling first: a settlement put is a feature made, though a name was too. */
const TOLD_BY: readonly [root: string, what: StepWhat][] = [
	[ROOT.features, 'feature'],
	[ROOT.entities, 'entity'],
	[ROOT.paint, 'paint'],
	[ROOT.patches, 'peak'],
	[ROOT.fieldDefs, 'field'],
	[ROOT.settings, 'setting'],
	[ROOT.meta, 'meta'],
];

/** A shared type as far as its place in the document goes: the item that holds it, if it is no root. */
interface Placed {
	_item: Y.Item | null;
}

interface Written {
	/** The keys of the root itself that were set or removed. */
	keys: Set<string>;
	/** The records of the root that something was written in, by their key. */
	records: Set<string>;
}

/** The root a type lies in, and the key of the root's record it lies in, if it is not the root itself. */
function placeOf(type: Placed): { root: object; record?: string } {
	let at = type;
	let record: string | undefined;
	while (at._item) {
		record = at._item.parentSub ?? undefined;
		at = at._item.parent as Placed;
	}
	return { root: at, record };
}

function nameOf(entities: Y.Map<unknown>, entityId: unknown): string | undefined {
	const entity = typeof entityId === 'string' ? entities.get(entityId) : undefined;
	const name = entity instanceof Y.Map ? entity.get(ENTITY_KEYS.name) : undefined;
	return typeof name === 'string' ? name : undefined;
}

/** The document's clients whose writing a transaction brought. */
export function writersOf({ afterState, beforeState }: Y.Transaction): number[] {
	return [...afterState]
		.filter(([client, clock]) => clock > (beforeState.get(client) ?? 0))
		.map(([client]) => client);
}

/** What a transaction did to the world, or nothing where it wrote none of what a step is told by. */
export function stepSummary(transaction: Y.Transaction): StepSummary | undefined {
	const { doc } = transaction;
	const written = new Map<object, Written>();
	for (const [type, keys] of transaction.changed) {
		const { root, record } = placeOf(type);
		const at = written.get(root) ?? { keys: new Set<string>(), records: new Set<string>() };
		written.set(root, at);
		if (record !== undefined) at.records.add(record);
		else for (const key of keys) if (key !== null) at.keys.add(key);
	}
	const entities = doc.getMap(ROOT.entities);
	/** Whether anything was written, or only taken away: a stroke undone leaves its layer shorter. */
	const wrote = writersOf(transaction).length > 0;
	for (const [rootName, what] of TOLD_BY) {
		const root = doc.getMap(rootName);
		const at = written.get(root);
		if (!at) continue;
		const [key] = at.keys;
		const [record] = at.records;
		const id = key ?? record;
		if (id === undefined) continue;
		const how = key === undefined ? 'changed' : root.has(key) ? 'added' : 'removed';
		const held = root.get(id);
		if (what === 'feature') {
			const feature = held instanceof Y.Map ? held : undefined;
			const kind = feature?.get(FEATURE_KEYS.kind);
			return {
				what,
				how,
				name: nameOf(entities, feature?.get(FEATURE_KEYS.entityId)),
				which: typeof kind === 'string' ? kind : undefined,
				value: feature?.get(FEATURE_KEYS.class),
			};
		}
		if (what === 'entity') return { what, how, name: nameOf(entities, id) };
		if (what === 'paint') {
			const layer = held instanceof Y.Map ? held : undefined;
			const role = layer?.get(LAYER_KEYS.role);
			const ops = layer?.get(LAYER_KEYS.ops);
			const last = ops instanceof Y.Array && ops.length > 0 ? ops.get(ops.length - 1) : undefined;
			return {
				what,
				how: wrote ? 'added' : 'removed',
				which: typeof role === 'string' ? role : undefined,
				value: wrote ? (last as { value?: unknown } | undefined)?.value : undefined,
			};
		}
		if (what === 'setting' || what === 'meta') {
			return { what, how: 'changed', which: id, value: root.get(id) };
		}
		return { what, how };
	}
	return undefined;
}
