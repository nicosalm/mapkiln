import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createSession, InvalidCommandError, paintStroke } from './commands';
import { migrate, NewerSchemaError } from './migrate';
import { readWorld } from './read';
import { SCHEMA_VERSION } from './schema';
import { QUANTUM_M, square, WORLD_INIT } from './test-world';
import { createWorldDoc, LAYER_IDS, layerOps, metaMap, ROOT, readMeta } from './world';
import { exportWorldFile, importWorldFile, WorldFileError } from './world-file';

const CORRIDOR_M = 20_000;
const NOW = 1_700_000_000_000;
let nextId = 0;

function stroke(cx: number, value: 'land' | 'water' = 'land') {
	nextId += 1;
	return {
		id: `op_${nextId}`,
		target: { layer: 'surface' as const, value },
		shape: [square(cx, 0)],
		corridorM: CORRIDOR_M,
		roughness: 1,
		now: NOW,
	};
}

describe('world document', () => {
	it('starts with metadata and an empty surface layer', () => {
		const doc = createWorldDoc(WORLD_INIT);
		expect(readMeta(doc).schemaVersion).toBe(SCHEMA_VERSION);
		expect(readWorld(doc)).toEqual({
			layers: { surface: [], relief: [], cover: [] },
			quarantined: [],
		});
	});

	it('paints through commands and reads strokes back in world meters', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		paintStroke(session, stroke(0));
		const ops = readWorld(doc).layers.surface;
		expect(ops).toHaveLength(1);
		expect(ops[0]?.corridorM).toBe(CORRIDOR_M);
		expect(Array.from(ops[0]?.shape[0] ?? [])).toEqual(Array.from(square(0, 0)));
	});

	it('rejects invalid commands without touching the document', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		expect(() => paintStroke(session, { ...stroke(0), shape: [] })).toThrow(InvalidCommandError);
		expect(() => paintStroke(session, { ...stroke(0), roughness: -1 })).toThrow(
			InvalidCommandError,
		);
		expect(() => paintStroke(session, { ...stroke(0), corridorM: Number.NaN })).toThrow(
			InvalidCommandError,
		);
		expect(layerOps(doc, 'surface').length).toBe(0);
	});

	it('quarantines bad records instead of failing the whole read', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		paintStroke(session, stroke(0));
		layerOps(doc, 'surface').push([{ id: 'broken', value: { surface: 'lava' } }]);
		layerOps(doc, 'surface').push([
			{
				...(layerOps(doc, 'surface').get(0) as object),
				id: 'garbled',
				geom: new Uint8Array([9, 9, 9]),
			},
		]);
		const { layers, quarantined } = readWorld(doc);
		expect(layers.surface.map((op) => op.id)).toEqual([expect.stringMatching(/^op_/)]);
		expect(quarantined.map((q) => q.where)).toEqual(['paint/surface/ops/1', 'paint/surface/ops/2']);
	});

	it('undoes only its own author’s strokes, one gesture at a time', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const alice = createSession(doc, 'alice');
		const bob = createSession(doc, 'bob');
		paintStroke(alice, stroke(0));
		paintStroke(bob, stroke(150_000));
		paintStroke(alice, stroke(-150_000));
		alice.undo.undo();
		expect(readWorld(doc).layers.surface.map((op) => op.id)).toHaveLength(2);
		alice.undo.undo();
		const remaining = readWorld(doc).layers.surface;
		expect(remaining).toHaveLength(1);
		expect(layerOps(doc, 'surface').toArray()).toEqual([expect.objectContaining({ by: 'bob' })]);
		alice.undo.redo();
		expect(readWorld(doc).layers.surface).toHaveLength(2);
	});

	it('converges when clients paint concurrently and sync in any order', () => {
		fc.assert(
			fc.property(
				fc.array(
					fc.tuple(fc.integer({ min: 0, max: 2 }), fc.integer({ min: -300_000, max: 300_000 })),
					{
						minLength: 1,
						maxLength: 12,
					},
				),
				fc.array(fc.integer({ min: 0, max: 2 }), { minLength: 6, maxLength: 6 }),
				(edits, syncOrder) => {
					const origin = createWorldDoc(WORLD_INIT);
					const base = Y.encodeStateAsUpdate(origin);
					const clients = [0, 1, 2].map(() => {
						const doc = new Y.Doc();
						Y.applyUpdate(doc, base);
						return doc;
					});
					for (const [client, cx] of edits) {
						const doc = clients[client];
						if (doc) paintStroke(createSession(doc, `user_${client}`), stroke(cx));
					}
					for (const from of syncOrder) {
						const source = clients[from];
						if (!source) continue;
						for (const target of clients) Y.applyUpdate(target, Y.encodeStateAsUpdate(source));
					}
					for (const source of clients) {
						for (const target of clients) Y.applyUpdate(target, Y.encodeStateAsUpdate(source));
					}
					const reads = clients.map((doc) => readWorld(doc).layers.surface.map((op) => op.id));
					expect(reads[1]).toEqual(reads[0]);
					expect(reads[2]).toEqual(reads[0]);
					expect(reads[0]).toHaveLength(edits.length);
				},
			),
			{ numRuns: 50 },
		);
	});
});

describe('area layers', () => {
	function areaStroke(layer: 'relief' | 'cover', value: string | null, cx = 0) {
		nextId += 1;
		return {
			id: `op_${nextId}`,
			target: { layer, value },
			shape: [square(cx, 0)],
			corridorM: CORRIDOR_M,
			roughness: 1,
			now: NOW,
		};
	}

	it('paints and clears classes on the relief and cover layers', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		paintStroke(session, areaStroke('relief', 'mountains'));
		paintStroke(session, areaStroke('cover', 'forest'));
		paintStroke(session, areaStroke('cover', null, 20_000));
		const { layers } = readWorld(doc);
		expect(layers.relief.map((op) => op.value)).toEqual(['mountains']);
		expect(layers.cover.map((op) => op.value)).toEqual(['forest', null]);
		expect(layers.surface).toEqual([]);
	});

	it('rejects empty class ids', () => {
		const session = createSession(createWorldDoc(WORLD_INIT), 'user_a');
		expect(() => paintStroke(session, areaStroke('cover', ''))).toThrow(InvalidCommandError);
	});

	it('quarantines values written to the wrong layer', () => {
		const doc = createWorldDoc(WORLD_INIT);
		paintStroke(createSession(doc, 'user_a'), areaStroke('cover', 'forest'));
		const good = layerOps(doc, 'cover').get(0) as object;
		layerOps(doc, 'cover').push([{ ...good, id: 'surface-value', value: { surface: 'land' } }]);
		layerOps(doc, 'relief').push([{ ...good, id: 'cover-value', value: { cover: 'forest' } }]);
		const { layers, quarantined } = readWorld(doc);
		expect(layers.cover).toHaveLength(1);
		expect(layers.relief).toHaveLength(0);
		expect(quarantined.map((q) => q.where).sort()).toEqual([
			'paint/cover/ops/1',
			'paint/relief/ops/0',
		]);
	});

	it('undoes strokes across layers in gesture order', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		paintStroke(session, stroke(0));
		paintStroke(session, areaStroke('relief', 'hills'));
		session.undo.undo();
		expect(readWorld(doc).layers.relief).toHaveLength(0);
		expect(readWorld(doc).layers.surface).toHaveLength(1);
		session.undo.redo();
		expect(readWorld(doc).layers.relief).toHaveLength(1);
	});
});

describe('migrations', () => {
	it('does nothing on a current document', () => {
		expect(migrate(createWorldDoc(WORLD_INIT))).toBe(0);
	});

	it('applies steps in order inside one transaction', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const applied: number[] = [];
		const steps = [SCHEMA_VERSION, SCHEMA_VERSION + 1].map((from) => ({
			from,
			run: () => applied.push(from),
		}));
		let transactions = 0;
		doc.on('afterTransaction', () => {
			transactions += 1;
		});
		expect(migrate(doc, steps, SCHEMA_VERSION + 2)).toBe(2);
		expect(applied).toEqual([SCHEMA_VERSION, SCHEMA_VERSION + 1]);
		expect(transactions).toBe(1);
		expect(metaMap(doc).get('schemaVersion')).toBe(SCHEMA_VERSION + 2);
	});

	it('adds relief and cover layers to schema 1 worlds, keeping their strokes', () => {
		const doc = createWorldDoc(WORLD_INIT);
		paintStroke(createSession(doc, 'user_a'), stroke(0));
		doc.transact(() => {
			doc.getMap(ROOT.paint).delete(LAYER_IDS.relief);
			doc.getMap(ROOT.paint).delete(LAYER_IDS.cover);
			metaMap(doc).set('schemaVersion', 1);
		});
		expect(() => readWorld(doc)).toThrow();
		expect(migrate(doc)).toBe(SCHEMA_VERSION - 1);
		const { layers } = readWorld(doc);
		expect(layers.surface).toHaveLength(1);
		expect(layers.relief).toEqual([]);
		expect(readMeta(doc).schemaVersion).toBe(SCHEMA_VERSION);
	});

	it('refuses documents from a newer app', () => {
		const doc = createWorldDoc(WORLD_INIT);
		metaMap(doc).set('schemaVersion', SCHEMA_VERSION + 1);
		expect(() => migrate(doc)).toThrow(NewerSchemaError);
	});
});

describe('.world files', () => {
	it('round-trips a world', () => {
		const doc = createWorldDoc(WORLD_INIT);
		paintStroke(createSession(doc, 'user_a'), stroke(0));
		const imported = importWorldFile(exportWorldFile(doc, 'Aldmere', NOW));
		expect(imported.header.name).toBe('Aldmere');
		expect(readWorld(imported.doc)).toEqual(readWorld(doc));
		expect(readMeta(imported.doc).surface.quantum).toBe(QUANTUM_M);
	});

	it('explains files that are not worlds', () => {
		expect(() => importWorldFile(new Uint8Array([1, 2, 3]))).toThrow(WorldFileError);
	});
});
