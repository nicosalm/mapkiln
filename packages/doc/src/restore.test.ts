import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
	createSession,
	describeWorld,
	InvalidCommandError,
	nameThing,
	paintStroke,
	removeEntity,
	renameEntity,
	type Session,
	setWorldStyle,
	setWorldTypeface,
} from './commands';
import { defineField, removeField } from './details';
import { readWorld } from './read';
import { restoreVersion } from './restore';
import { SCHEMA_VERSION } from './schema';
import { QUANTUM_M, STYLE, square, WORLD_INIT } from './test-world';
import { createWorldDoc, LAYER_IDS, META_KEYS, metaMap, ROOT } from './world';

const RESTORED = [
	ROOT.paint,
	ROOT.features,
	ROOT.entities,
	ROOT.patches,
	ROOT.settings,
	ROOT.fieldDefs,
	ROOT.meta,
];
const ATLAS = 'builtin:atlas';
const CORRIDOR_M = 2_000;
const STEP_M = 50_000;

/** What a restore makes the same: the roots it restores, but for what it keeps of the metadata. */
function content(doc: Y.Doc): Record<string, unknown> {
	const out: Record<string, Record<string, unknown>> = {};
	for (const root of RESTORED) out[root] = doc.getMap(root).toJSON();
	delete out.meta?.[META_KEYS.schemaVersion];
	delete out.meta?.[META_KEYS.engineVersion];
	return out;
}

/** A value as text that is the same for the same content, whatever order its keys were set in. */
function canonical(value: unknown): string {
	return JSON.stringify(value, (_, entry: unknown) =>
		entry !== null && typeof entry === 'object' && !Array.isArray(entry)
			? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => (a < b ? -1 : 1)))
			: entry,
	);
}

/** A version as the world stood: a document of its own, as one comes back from storage. */
function versionOf(doc: Y.Doc): Y.Doc {
	const version = new Y.Doc();
	Y.applyUpdate(version, Y.encodeStateAsUpdate(doc));
	return version;
}

let strokes = 0;
function paint(session: Session, x: number, layer: 'surface' | 'relief' = 'surface') {
	strokes += 1;
	paintStroke(session, {
		id: `op_${strokes}`,
		target: layer === 'surface' ? { layer, value: 'land' } : { layer, value: 'mountains' },
		shape: [square(x, 0)],
		corridorM: CORRIDOR_M,
		roughness: 1,
		now: 0,
	});
}

function world() {
	const doc = createWorldDoc(WORLD_INIT);
	return { doc, session: createSession(doc, 'user_a') };
}

describe('restoreVersion', () => {
	it('makes the world hold what the version held, as one undo step', () => {
		const { doc, session } = world();
		paint(session, 0);
		paint(session, STEP_M, 'relief');
		nameThing(session, {
			id: 'e_fells',
			type: 'relief',
			name: 'Ashen Fells',
			seed: { x: STEP_M, y: 0 },
		});
		const version = versionOf(doc);
		paint(session, 2 * STEP_M);
		renameEntity(session, { id: 'e_fells', name: 'Grey Fells' });
		setWorldStyle(session, ATLAS);
		setWorldTypeface(session, 'serif');
		describeWorld(session, [{ text: 'Grey hills over a grey sea.' }]);
		const before = content(doc);

		expect(restoreVersion(session, version)).toBe(true);
		expect(content(doc)).toEqual(content(version));
		session.undo.undo();
		expect(content(doc)).toEqual(before);
		session.undo.redo();
		expect(content(doc)).toEqual(content(version));
	});

	// Regression: a restore left the world's own fields as they were, so their values came back unseen.
	it('brings back a field of the world’s own that was removed, and takes one added since', () => {
		const { doc, session } = world();
		const scope = { type: 'settlement' };
		defineField(session, { id: 'fd_guild', label: 'Guild', type: 'text', scope });
		const version = versionOf(doc);
		removeField(session, 'fd_guild');
		defineField(session, { id: 'fd_motto', label: 'Motto', type: 'text', scope });

		restoreVersion(session, version);
		expect(readWorld(doc).customFields.map(({ id }) => id)).toEqual(['fd_guild']);
		session.undo.undo();
		expect(readWorld(doc).customFields.map(({ id }) => id)).toEqual(['fd_motto']);
	});

	it('leaves what the world says of the code it was opened with as it is', () => {
		const { doc, session } = world();
		const version = versionOf(doc);
		metaMap(doc).set(META_KEYS.engineVersion, 2);
		restoreVersion(session, version);
		expect(metaMap(doc).get(META_KEYS.engineVersion)).toBe(2);
		expect(metaMap(doc).get(META_KEYS.schemaVersion)).toBe(SCHEMA_VERSION);
	});

	it('writes into the layers there are, so a stroke drawn meanwhile on another client merges', () => {
		const { doc, session } = world();
		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		const elsewhere = createSession(other, 'user_b');
		const version = versionOf(doc);
		paint(session, 0);
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		paint(elsewhere, 3 * STEP_M);
		const layer = doc.getMap(ROOT.paint).get(LAYER_IDS.surface);

		restoreVersion(session, version);
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));

		expect(doc.getMap(ROOT.paint).get(LAYER_IDS.surface)).toBe(layer);
		const ids = (d: Y.Doc) =>
			(d.getMap(ROOT.paint).get(LAYER_IDS.surface) as Y.Map<Y.Array<{ id: string }>>)
				.get('ops')
				?.toArray()
				.map(({ id }) => id);
		expect(ids(doc)).toEqual(ids(other));
		expect(ids(doc)).toHaveLength(1);
	});

	it('changes nothing, and adds no undo step, where the world holds the version already', () => {
		const { doc, session } = world();
		paint(session, 0);
		const steps = session.undo.undoStack.length;
		expect(restoreVersion(session, versionOf(doc))).toBe(false);
		expect(session.undo.undoStack.length).toBe(steps);
	});

	it('refuses a version at another schema', () => {
		const { doc, session } = world();
		const version = versionOf(doc);
		metaMap(version).set(META_KEYS.schemaVersion, SCHEMA_VERSION + 1);
		expect(() => restoreVersion(session, version)).toThrow(InvalidCommandError);
	});

	it('brings back any version through any run of edits, and undoing it any run after', () => {
		const at = fc.integer({ min: -8, max: 8 }).map((step) => step * STEP_M + QUANTUM_M);
		const id = fc.constantFrom('e_a', 'e_b');
		const edit = fc.oneof(
			fc.record({ run: fc.constant('paint' as const), x: at, relief: fc.boolean() }),
			fc.record({
				run: fc.constant('name' as const),
				id,
				x: at,
				name: fc.constantFrom('Holt', 'Wick'),
			}),
			fc.record({
				run: fc.constant('rename' as const),
				id,
				name: fc.constantFrom('Fenby', 'Morrow'),
			}),
			fc.record({ run: fc.constant('remove' as const), id }),
			fc.record({ run: fc.constant('style' as const), atlas: fc.boolean() }),
			fc.record({ run: fc.constant('undo' as const) }),
		);
		type Edit = typeof edit extends fc.Arbitrary<infer Run> ? Run : never;
		const apply = (session: Session, step: Edit) => {
			try {
				if (step.run === 'paint') paint(session, step.x, step.relief ? 'relief' : 'surface');
				else if (step.run === 'name')
					nameThing(session, {
						id: step.id,
						type: 'relief',
						name: step.name,
						seed: { x: step.x, y: 0 },
					});
				else if (step.run === 'rename') renameEntity(session, step);
				else if (step.run === 'remove') removeEntity(session, step.id);
				else if (step.run === 'style') setWorldStyle(session, step.atlas ? ATLAS : STYLE);
				else session.undo.undo();
			} catch (error) {
				if (!(error instanceof InvalidCommandError)) throw error;
			}
		};
		fc.assert(
			fc.property(
				fc.array(edit, { maxLength: 12 }),
				fc.array(edit, { maxLength: 12 }),
				(first, then) => {
					const { doc, session } = world();
					for (const step of first) apply(session, step);
					const version = versionOf(doc);
					for (const step of then) apply(session, step);
					const before = content(doc);
					const changed = restoreVersion(session, version);
					expect(content(doc)).toEqual(content(version));
					expect(changed).toBe(canonical(before) !== canonical(content(version)));
					if (changed) {
						session.undo.undo();
						expect(content(doc)).toEqual(before);
					}
				},
			),
		);
	});
});
