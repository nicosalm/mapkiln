import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createSession, nameThing, setLabelHidden, setLabelSize } from './commands';
import { ensureLabelRecords } from './migrate';
import { WORLD_INIT } from './test-world';
import { createWorldDoc, ENTITY_KEYS, entitiesMap } from './world';

function namedWorld() {
	const doc = createWorldDoc(WORLD_INIT);
	const session = createSession(doc, 'user_a');
	for (const id of ['e_a', 'e_b']) {
		nameThing(session, { id, type: 'cover-area', name: id, seed: { x: 0, y: 0 } });
	}
	return { doc, session };
}

const labelOf = (doc: Y.Doc, id: string) =>
	(entitiesMap(doc).get(id) as Y.Map<unknown>).get(ENTITY_KEYS.label);

describe('label records for worlds named before every entity had one', () => {
	it('makes a record for each entity lacking one, once, and leaves set parts alone', () => {
		const { doc, session } = namedWorld();
		setLabelSize(session, { id: 'e_a', scale: 2 });
		(entitiesMap(doc).get('e_b') as Y.Map<unknown>).delete(ENTITY_KEYS.label);
		expect(ensureLabelRecords(doc)).toBe(1);
		expect(labelOf(doc, 'e_b')).toBeInstanceOf(Y.Map);
		expect((labelOf(doc, 'e_a') as Y.Map<unknown>).toJSON()).not.toEqual({});
		expect(ensureLabelRecords(doc)).toBe(0);
	});

	it('is not an edit the person can undo', () => {
		const { doc, session } = namedWorld();
		(entitiesMap(doc).get('e_b') as Y.Map<unknown>).delete(ENTITY_KEYS.label);
		session.undo.clear();
		ensureLabelRecords(doc);
		expect(session.undo.undoStack).toEqual([]);
	});

	it('keeps both parts when two people then set a name’s first parts at once', () => {
		const { doc } = namedWorld();
		(entitiesMap(doc).get('e_b') as Y.Map<unknown>).delete(ENTITY_KEYS.label);
		ensureLabelRecords(doc);
		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		setLabelSize(createSession(doc, 'user_a'), { id: 'e_b', scale: 2 });
		const hidden = createSession(other, 'user_b');
		setLabelHidden(hidden, { id: 'e_b', hidden: true });
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
		expect(Object.keys((labelOf(doc, 'e_b') as Y.Map<unknown>).toJSON()).length).toBe(2);
	});
});
