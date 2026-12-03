// Restoring a version (DATA_MODEL §8, version history): the world made what it was then, as one
// change its author can undo. History is never rewritten. What the version holds is written
// over what the world holds now, key by key and item by item, inside the structures that are
// there: a paint layer stays the one every client made, so what someone else draws meanwhile
// merges into it, and only what differs is written.
import * as Y from 'yjs';
import { InvalidCommandError, type Session } from './commands';
import { SCHEMA_VERSION } from './schema';
import { META_KEYS, ROOT, schemaVersionOf } from './world';

/** What a version restores: what a session's undo tracks, so a restore is one undo step. */
const RESTORED_ROOTS = [
	ROOT.paint,
	ROOT.features,
	ROOT.entities,
	ROOT.patches,
	ROOT.settings,
	ROOT.meta,
] as const;

/** What a world's metadata says of the code it was opened with, which a version leaves as it is. */
const KEPT_META: ReadonlySet<string> = new Set([META_KEYS.schemaVersion, META_KEYS.engineVersion]);
const NOTHING_KEPT: ReadonlySet<string> = new Set();

/** Whether two stored values hold the same, whatever document each lies in. */
function same(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (a instanceof Y.Map) {
		return (
			b instanceof Y.Map &&
			a.size === b.size &&
			[...a.entries()].every(([key, value]) => b.has(key) && same(value, b.get(key)))
		);
	}
	if (a instanceof Y.Array) {
		return (
			b instanceof Y.Array &&
			a.length === b.length &&
			a.toArray().every((value, at) => same(value, b.get(at)))
		);
	}
	if (a instanceof Y.Text) return b instanceof Y.Text && a.toString() === b.toString();
	if (a instanceof Uint8Array) {
		return (
			b instanceof Uint8Array && a.length === b.length && a.every((byte, at) => byte === b[at])
		);
	}
	if (Array.isArray(a)) {
		return Array.isArray(b) && a.length === b.length && a.every((value, at) => same(value, b[at]));
	}
	if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
		const keys = Object.keys(a);
		return (
			keys.length === Object.keys(b).length &&
			keys.every(
				(key) =>
					Object.hasOwn(b, key) &&
					same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
			)
		);
	}
	return false;
}

/** A stored value as one this document can hold: shared types are made anew, plain values kept. */
function copy(value: unknown): unknown {
	if (value instanceof Y.Map) {
		const map = new Y.Map<unknown>();
		for (const [key, entry] of value.entries()) map.set(key, copy(entry));
		return map;
	}
	if (value instanceof Y.Array) {
		const array = new Y.Array<unknown>();
		array.push(value.toArray().map(copy));
		return array;
	}
	if (value instanceof Y.Text) return new Y.Text(value.toString());
	return value;
}

/** Makes `here` hold what `there` holds, but for the keys `kept`, which stay as they are. */
function restoreMap(here: Y.Map<unknown>, there: Y.Map<unknown>, kept = NOTHING_KEPT): void {
	for (const key of [...here.keys()]) {
		if (!kept.has(key) && !there.has(key)) here.delete(key);
	}
	for (const [key, value] of there.entries()) {
		if (kept.has(key)) continue;
		const current = here.get(key);
		if (value instanceof Y.Map && current instanceof Y.Map) restoreMap(current, value);
		else if (value instanceof Y.Array && current instanceof Y.Array) restoreArray(current, value);
		else if (!same(current, value)) here.set(key, copy(value));
	}
}

/**
 * Makes `here` hold what `there` holds. An op log grows at its end and is undone from there, so
 * what the two share at their start and at their end stays, and only what lies between is
 * written: restoring a version a few strokes back removes those strokes and nothing else.
 */
function restoreArray(here: Y.Array<unknown>, there: Y.Array<unknown>): void {
	const now = here.toArray();
	const then = there.toArray();
	let head = 0;
	while (head < now.length && head < then.length && same(now[head], then[head])) head += 1;
	let tail = 0;
	while (
		tail < now.length - head &&
		tail < then.length - head &&
		same(now[now.length - 1 - tail], then[then.length - 1 - tail])
	) {
		tail += 1;
	}
	const removed = now.length - head - tail;
	if (removed > 0) here.delete(head, removed);
	const added = then.slice(head, then.length - tail);
	if (added.length > 0) here.insert(head, added.map(copy));
}

/**
 * Makes the world hold what `version` held, as one undo step for `session` alone. The version
 * must be at this app's schema: migrate it first. Returns whether anything changed.
 */
export function restoreVersion(session: Session, version: Y.Doc): boolean {
	if (schemaVersionOf(version) !== SCHEMA_VERSION) {
		throw new InvalidCommandError('That version is not at this app’s schema');
	}
	let changed = false;
	session.doc.transact((transaction) => {
		for (const root of RESTORED_ROOTS) {
			restoreMap(
				session.doc.getMap(root),
				version.getMap(root),
				root === ROOT.meta ? KEPT_META : NOTHING_KEPT,
			);
		}
		changed = transaction.changed.size > 0 || transaction.deleteSet.clients.size > 0;
	}, session.origin);
	return changed;
}
