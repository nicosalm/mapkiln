import { DatabaseSync } from 'node:sqlite';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { DocStore, MERGE_AFTER_UPDATES, PART_BYTES } from '../src/doc-store';

const MAX_EDITS = 40;

/** Node's SQLite behind the one method of a Durable Object's `SqlStorage` the store uses. */
function sqlStorage(): SqlStorage {
	const db = new DatabaseSync(':memory:');
	return {
		exec: (query: string, ...bindings: unknown[]) => {
			const statement = db.prepare(query);
			if (statement.columns().length > 0) return statement.all(...(bindings as never[]));
			statement.run(...(bindings as never[]));
			return [];
		},
	} as unknown as SqlStorage;
}

function reload(sql: SqlStorage): { doc: Y.Doc; store: DocStore } {
	const doc = new Y.Doc();
	const store = new DocStore(sql);
	store.load(doc);
	return { doc, store };
}

describe('DocStore', () => {
	it('gives back every update it kept', () => {
		fc.assert(
			fc.property(
				fc.array(fc.tuple(fc.string(), fc.integer()), { maxLength: MAX_EDITS }),
				(edits) => {
					const sql = sqlStorage();
					const source = new Y.Doc();
					const store = new DocStore(sql);
					source.on('update', (update: Uint8Array) => store.append(update));
					for (const [key, value] of edits) source.getMap('m').set(key, value);
					expect(reload(sql).doc.getMap('m').toJSON()).toEqual(source.getMap('m').toJSON());
				},
			),
		);
	});

	it('keeps an update larger than a row in parts', () => {
		const sql = sqlStorage();
		const source = new Y.Doc();
		const store = new DocStore(sql);
		source.on('update', (update: Uint8Array) => store.append(update));
		const large = 'x'.repeat(PART_BYTES * 2 + 1);
		source.getText('t').insert(0, large);
		const parts = sql.exec('select count(*) as n from doc_parts') as unknown as { n: number }[];
		expect(parts[0]?.n).toBe(3);
		expect(reload(sql).doc.getText('t').toString()).toBe(large);
	});

	it('asks to merge a long log, and a merged log is one state of the same document', () => {
		const sql = sqlStorage();
		const source = new Y.Doc();
		const store = new DocStore(sql);
		let asked = 0;
		source.on('update', (update: Uint8Array) => {
			if (store.append(update)) {
				asked += 1;
				store.merge(source);
			}
		});
		for (let i = 0; i <= MERGE_AFTER_UPDATES; i += 1) source.getMap('m').set(`k${i}`, i);
		expect(asked).toBe(1);
		expect(store.bytes).toBe(Y.encodeStateAsUpdate(source).byteLength);
		source.getMap('m').set('after', true);
		const { doc, store: reloaded } = reload(sql);
		expect(doc.getMap('m').toJSON()).toEqual(source.getMap('m').toJSON());
		expect(reloaded.bytes).toBe(store.bytes);
	});
});
