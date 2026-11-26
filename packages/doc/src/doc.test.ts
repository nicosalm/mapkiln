import type { SeededType } from '@map/engine';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
	createSession,
	InvalidCommandError,
	moveSeed,
	nameThing,
	paintPolity,
	paintStroke,
	paintTerritory,
	paintZone,
	removeEntity,
	renameEntity,
	reshapeZone,
	type Session,
	setLabelPlacement,
	setWorldSetting,
	setWorldStyle,
} from './commands';
import { migrate, NewerSchemaError } from './migrate';
import { type NamedEntity, readWorld } from './read';
import { MAX_NAME_LENGTH, SCHEMA_VERSION } from './schema';
import { QUANTUM_M, STYLE, square, WORLD_INIT } from './test-world';
import {
	createWorldDoc,
	ENTITY_KEYS,
	entitiesMap,
	FEATURE_KEYS,
	featuresMap,
	LABEL_KEYS,
	LAYER_IDS,
	layerOps,
	metaMap,
	ROOT,
	readMeta,
	settingsMap,
} from './world';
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
			layers: { surface: [], relief: [], cover: [], political: [] },
			zones: [],
			polities: [],
			entities: [],
			style: STYLE,
			settings: {},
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

describe('world settings', () => {
	it('sets, changes and clears a setting through commands', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		setWorldSetting(session, { id: 'weather.rain', value: 1.5 });
		setWorldSetting(session, { id: 'light.from', value: 90 });
		expect(readWorld(doc).settings).toEqual({ 'weather.rain': 1.5, 'light.from': 90 });
		setWorldSetting(session, { id: 'weather.rain', value: 0.4 });
		setWorldSetting(session, { id: 'light.from', value: null });
		expect(readWorld(doc).settings).toEqual({ 'weather.rain': 0.4 });
	});

	it('undoes one change at a time, back to no setting at all', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		setWorldSetting(session, { id: 'weather.rain', value: 1.5 });
		setWorldSetting(session, { id: 'weather.rain', value: 0.4 });
		session.undo.undo();
		expect(readWorld(doc).settings).toEqual({ 'weather.rain': 1.5 });
		session.undo.undo();
		expect(readWorld(doc).settings).toEqual({});
		session.undo.redo();
		expect(readWorld(doc).settings).toEqual({ 'weather.rain': 1.5 });
	});

	it('rejects values that are not finite numbers, and ids that are not ids', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		for (const value of [Number.NaN, Number.POSITIVE_INFINITY]) {
			expect(() => setWorldSetting(session, { id: 'weather.rain', value })).toThrow(
				InvalidCommandError,
			);
		}
		expect(() => setWorldSetting(session, { id: '', value: 1 })).toThrow(InvalidCommandError);
		expect(() => setWorldSetting(session, { id: 'x'.repeat(200), value: 1 })).toThrow(
			InvalidCommandError,
		);
		expect(settingsMap(doc).size).toBe(0);
	});

	it('quarantines a bad value and still reads the rest', () => {
		const doc = createWorldDoc(WORLD_INIT);
		setWorldSetting(createSession(doc, 'user_a'), { id: 'weather.rain', value: 1.5 });
		settingsMap(doc).set('light.from', 'north');
		const { settings, quarantined } = readWorld(doc);
		expect(settings).toEqual({ 'weather.rain': 1.5 });
		expect(quarantined.map((q) => q.where)).toEqual(['settings/light.from']);
	});

	it('converges when two clients set the same setting at once', () => {
		const origin = createWorldDoc(WORLD_INIT);
		const [a, b] = [0, 1].map(() => {
			const doc = new Y.Doc();
			Y.applyUpdate(doc, Y.encodeStateAsUpdate(origin));
			return doc;
		}) as [Y.Doc, Y.Doc];
		setWorldSetting(createSession(a, 'alice'), { id: 'weather.rain', value: 0.2 });
		setWorldSetting(createSession(b, 'bob'), { id: 'weather.rain', value: 1.8 });
		Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
		Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
		expect(readWorld(a).settings).toEqual(readWorld(b).settings);
		expect([0.2, 1.8]).toContain(readWorld(a).settings['weather.rain']);
	});
});

describe('world style', () => {
	const COLOR = 'builtin:atlas';

	it('sets the style the world is drawn in, and leaves the rest of its metadata alone', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const before = readMeta(doc);
		setWorldStyle(createSession(doc, 'user_a'), COLOR);
		expect(readWorld(doc).style).toBe(COLOR);
		expect(readMeta(doc)).toEqual({ ...before, defaultStyle: COLOR });
	});

	it('is one undo step, in order with strokes and settings', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		paintStroke(session, stroke(0));
		setWorldStyle(session, COLOR);
		setWorldSetting(session, { id: 'weather.rain', value: 1.5 });
		session.undo.undo();
		expect(readWorld(doc).style).toBe(COLOR);
		session.undo.undo();
		expect(readWorld(doc).style).toBe(STYLE);
		expect(readWorld(doc).layers.surface).toHaveLength(1);
		session.undo.redo();
		expect(readWorld(doc).style).toBe(COLOR);
	});

	it('adds no undo step for the style the world already has', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		setWorldStyle(session, STYLE);
		expect(session.undo.canUndo()).toBe(false);
	});

	it('rejects references that are not references', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		for (const style of ['', 'x'.repeat(200)]) {
			expect(() => setWorldStyle(session, style)).toThrow(InvalidCommandError);
		}
		expect(readWorld(doc).style).toBe(STYLE);
	});

	it('never undoes a migration: only what a session wrote', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		metaMap(doc).set('schemaVersion', SCHEMA_VERSION - 1);
		migrate(doc);
		expect(session.undo.canUndo()).toBe(false);
		expect(readMeta(doc).schemaVersion).toBe(SCHEMA_VERSION);
	});

	it('converges when two clients choose a style at once', () => {
		const a = createWorldDoc(WORLD_INIT);
		const b = new Y.Doc();
		Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
		setWorldStyle(createSession(a, 'user_a'), COLOR);
		setWorldStyle(createSession(b, 'user_b'), 'style:other');
		Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
		Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
		expect(readWorld(a).style).toBe(readWorld(b).style);
	});
});

describe('names', () => {
	type Seeded = NamedEntity & { type: SeededType };
	const GREYWOOD: Seeded = {
		id: 'e_greywood',
		type: 'cover-area',
		name: 'Greywood',
		x: 120_000,
		y: -40_000,
	};
	const named = ({ id, type, name, x, y }: Seeded) => ({ id, type, name, seed: { x, y } });
	const world = () => {
		const doc = createWorldDoc(WORLD_INIT);
		return { doc, session: createSession(doc, 'user_a') };
	};

	it('names a thing by a seed, kept in whole world units, and lists names by id', () => {
		const { doc, session } = world();
		nameThing(session, named({ ...GREYWOOD, name: '  Greywood ', x: 120_004, y: -39_996 }));
		nameThing(session, {
			id: 'e_anduin',
			type: 'watercourse',
			name: 'Anduin',
			seed: { x: 0, y: 0 },
		});
		expect(readWorld(doc).entities).toEqual([
			{ id: 'e_anduin', type: 'watercourse', name: 'Anduin', x: 0, y: 0 },
			GREYWOOD,
		]);
		expect(readWorld(doc).quarantined).toEqual([]);
	});

	it('finds a region by its paint layer and a river by its course', () => {
		const { doc, session } = world();
		const layers = {
			landmass: LAYER_IDS.surface,
			'water-body': LAYER_IDS.surface,
			relief: LAYER_IDS.relief,
			'cover-area': LAYER_IDS.cover,
		} as const;
		for (const [type, layerId] of Object.entries(layers)) {
			nameThing(session, named({ ...GREYWOOD, id: `e_${type}`, type: type as SeededType }));
			const record = (entitiesMap(doc).get(`e_${type}`) as Y.Map<unknown>).toJSON();
			expect(record.locator).toMatchObject({ kind: 'region', layerId });
		}
		nameThing(session, named({ ...GREYWOOD, id: 'e_river', type: 'watercourse' }));
		const river = (entitiesMap(doc).get('e_river') as Y.Map<unknown>).toJSON();
		expect(river.locator.kind).toBe('course');
		expect(readWorld(doc).entities).toHaveLength(Object.keys(layers).length + 1);
	});

	it('renames, points elsewhere and removes, each as one undo step', () => {
		const { doc, session } = world();
		const names = () => readWorld(doc).entities;
		nameThing(session, named(GREYWOOD));
		renameEntity(session, { id: GREYWOOD.id, name: 'Mirkwood' });
		moveSeed(session, { id: GREYWOOD.id, seed: { x: -500_000, y: 300_000 } });
		expect(names()).toEqual([{ ...GREYWOOD, name: 'Mirkwood', x: -500_000, y: 300_000 }]);
		removeEntity(session, GREYWOOD.id);
		expect(names()).toEqual([]);
		session.undo.undo();
		expect(names()).toEqual([{ ...GREYWOOD, name: 'Mirkwood', x: -500_000, y: 300_000 }]);
		session.undo.undo();
		expect(names()).toEqual([{ ...GREYWOOD, name: 'Mirkwood' }]);
		session.undo.undo();
		expect(names()).toEqual([GREYWOOD]);
		session.undo.undo();
		expect(names()).toEqual([]);
		session.undo.redo();
		session.undo.redo();
		expect(names()).toEqual([{ ...GREYWOOD, name: 'Mirkwood' }]);
	});

	it('adds no undo step for the name a thing already has', () => {
		const { session } = world();
		nameThing(session, named(GREYWOOD));
		renameEntity(session, { id: GREYWOOD.id, name: ' Greywood ' });
		expect(session.undo.undoStack).toHaveLength(1);
	});

	it('rejects what is no name, no kind, no place in the world, or not there to change', () => {
		const { doc, session } = world();
		nameThing(session, named(GREYWOOD));
		const { width, quantum } = readMeta(doc).surface;
		const beyond = (width / 2) * quantum + quantum;
		const bad: (() => void)[] = [
			() => nameThing(session, named({ ...GREYWOOD, id: 'e_2', name: '   ' })),
			() =>
				nameThing(
					session,
					named({ ...GREYWOOD, id: 'e_2', name: 'x'.repeat(MAX_NAME_LENGTH + 1) }),
				),
			() => nameThing(session, named({ ...GREYWOOD, id: 'e_2', type: 'polity' as never })),
			() => nameThing(session, named({ ...GREYWOOD, id: 'e_2', x: beyond })),
			() => nameThing(session, named({ ...GREYWOOD, id: 'e_2', y: Number.NaN })),
			() => nameThing(session, named({ ...GREYWOOD, id: '' })),
			() => nameThing(session, named(GREYWOOD)),
			() => renameEntity(session, { id: GREYWOOD.id, name: '' }),
			() => renameEntity(session, { id: 'e_none', name: 'Nowhere' }),
			() => moveSeed(session, { id: GREYWOOD.id, seed: { x: beyond, y: 0 } }),
			() => moveSeed(session, { id: 'e_none', seed: { x: 0, y: 0 } }),
			() => removeEntity(session, 'e_none'),
		];
		for (const command of bad) expect(command).toThrow(InvalidCommandError);
		expect(readWorld(doc).entities).toEqual([GREYWOOD]);
		expect(session.undo.undoStack).toHaveLength(1);
	});

	it('quarantines a broken record, passes by a kind from a newer app, and reads the rest', () => {
		const { doc, session } = world();
		nameThing(session, named(GREYWOOD));
		const entities = entitiesMap(doc);
		const record = (fields: Record<string, unknown>) => new Y.Map(Object.entries(fields));
		const locator = (entities.get(GREYWOOD.id) as Y.Map<unknown>).get(ENTITY_KEYS.locator);
		entities.set('e_nameless', record({ type: 'relief', locator }));
		entities.set('e_misplaced', record({ type: 'watercourse', name: 'Anduin', locator }));
		entities.set(
			'e_torn',
			record({
				type: 'cover-area',
				name: 'Old Forest',
				locator: { kind: 'region', layerId: LAYER_IDS.cover, seed: new Uint8Array([9, 9]) },
			}),
		);
		entities.set('e_plain', 'not a record');
		entities.set(
			'e_realm',
			record({ type: 'polity', name: 'Gondor', locator: { kind: 'territory' } }),
		);
		const { entities: read, quarantined } = readWorld(doc);
		expect(read).toEqual([GREYWOOD]);
		expect(quarantined.map(({ where }) => where).sort()).toEqual([
			'entities/e_misplaced',
			'entities/e_nameless',
			'entities/e_plain',
			'entities/e_realm',
			'entities/e_torn',
		]);
	});

	it('reads a name that changes over world time as its base', () => {
		const { doc, session } = world();
		nameThing(session, named(GREYWOOD));
		(entitiesMap(doc).get(GREYWOOD.id) as Y.Map<unknown>).set(ENTITY_KEYS.name, {
			base: 'Greenwood',
			keys: [{ at: 1_050, value: 'Mirkwood' }],
		});
		expect(readWorld(doc).entities).toEqual([{ ...GREYWOOD, name: 'Greenwood' }]);
	});

	it('keeps a rename and a new seed that two clients gave one thing at once', () => {
		const { doc, session } = world();
		nameThing(session, named(GREYWOOD));
		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		renameEntity(session, { id: GREYWOOD.id, name: 'Mirkwood' });
		moveSeed(createSession(other, 'user_b'), { id: GREYWOOD.id, seed: { x: 0, y: 10_000 } });
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
		for (const replica of [doc, other]) {
			expect(readWorld(replica).entities).toEqual([
				{ ...GREYWOOD, name: 'Mirkwood', x: 0, y: 10_000 },
			]);
		}
	});

	it('undoes only its own author’s names', () => {
		const { doc, session } = world();
		const other = createSession(doc, 'user_b');
		nameThing(session, named(GREYWOOD));
		nameThing(other, named({ ...GREYWOOD, id: 'e_other', name: 'Fangorn' }));
		session.undo.undo();
		expect(readWorld(doc).entities.map(({ name }) => name)).toEqual(['Fangorn']);
	});

	it('stays readable through any run of naming, renaming, pointing, removing and undoing', () => {
		const IDS = ['e_a', 'e_b', 'e_c'] as const;
		const id = fc.constantFrom(...IDS);
		const coordinate = fc.integer({ min: -1_000, max: 1_000 }).map((units) => units * QUANTUM_M);
		const command = fc.oneof(
			fc.record({
				run: fc.constant('name' as const),
				id,
				name: fc.string({ minLength: 1, maxLength: 12 }),
				x: coordinate,
				y: coordinate,
			}),
			fc.record({
				run: fc.constant('rename' as const),
				id,
				name: fc.string({ minLength: 1, maxLength: 12 }),
			}),
			fc.record({ run: fc.constant('move' as const), id, x: coordinate, y: coordinate }),
			fc.record({ run: fc.constant('remove' as const), id }),
			fc.record({ run: fc.constant('undo' as const) }),
			fc.record({ run: fc.constant('redo' as const) }),
		);
		type Step = typeof command extends fc.Arbitrary<infer Run> ? Run : never;
		const apply = (session: Session, step: Step) => {
			try {
				if (step.run === 'name')
					nameThing(session, { id: step.id, type: 'relief', name: step.name, seed: step });
				else if (step.run === 'rename') renameEntity(session, step);
				else if (step.run === 'move') moveSeed(session, { id: step.id, seed: step });
				else if (step.run === 'remove') removeEntity(session, step.id);
				else if (step.run === 'undo') session.undo.undo();
				else session.undo.redo();
			} catch (error) {
				// A command the document's state rules out is refused, and changes nothing.
				if (!(error instanceof InvalidCommandError)) throw error;
			}
		};
		fc.assert(
			fc.property(fc.array(command, { maxLength: 30 }), (steps) => {
				const { doc, session } = world();
				for (const step of steps) apply(session, step);
				const { entities, quarantined } = readWorld(doc);
				expect(quarantined).toEqual([]);
				expect(entities.map((entity) => entity.id)).toEqual(
					IDS.filter((candidate) => entitiesMap(doc).has(candidate)),
				);
				for (const entity of entities) expect(entity.name).toBe(entity.name.trim());
				// Undoing everything a session did leaves nothing named.
				while (session.undo.canUndo()) session.undo.undo();
				expect(readWorld(doc).entities).toEqual([]);
			}),
		);
	});
});

describe('zones', () => {
	const FIELD = {
		entityId: 'e_field',
		featureId: 'f_field',
		classId: 'area',
		name: 'Hyrule Field',
	};
	const AT = { x: 100_000, y: -50_000 };
	const HALF_M = 50_000;
	let nextStroke = 0;
	const stroke = (cx = AT.x, cy = AT.y, half = HALF_M) => {
		nextStroke += 1;
		return { id: `zop_${nextStroke}`, shape: [square(cx, cy, half)] };
	};
	const world = () => {
		const doc = createWorldDoc(WORLD_INIT);
		return { doc, session: createSession(doc, 'user_a') };
	};
	const record = (fields: Record<string, unknown>) => new Y.Map(Object.entries(fields));

	it('paints a zone and names it as one undo step, read back in world meters under its name', () => {
		const { doc, session } = world();
		const first = stroke();
		const second = stroke(AT.x + HALF_M * 4, AT.y);
		paintZone(session, { ...FIELD, name: '  Hyrule Field ', strokes: [first, second], now: NOW });
		const { zones, entities, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		expect(zones).toEqual([
			{
				id: FIELD.entityId,
				classId: 'area',
				ops: [
					{ id: first.id, shape: first.shape, adds: true },
					{ id: second.id, shape: second.shape, adds: true },
				],
			},
		]);
		// Until a scene says where the name stands, it is the middle of what was painted.
		expect(entities).toEqual([
			{ id: FIELD.entityId, type: 'zone', name: 'Hyrule Field', x: AT.x + HALF_M * 2, y: AT.y },
		]);
		expect(session.undo.undoStack).toHaveLength(1);
		session.undo.undo();
		expect(readWorld(doc)).toMatchObject({ zones: [], entities: [], quarantined: [] });
		expect(featuresMap(doc).size).toBe(0);
		session.undo.redo();
		expect(readWorld(doc).zones).toEqual(zones);
	});

	it('keeps a zone as its name, the features that point at it, and strokes exactly as drawn', () => {
		const { doc, session } = world();
		paintZone(session, { ...FIELD, strokes: [stroke()], now: NOW });
		const entity = (entitiesMap(doc).get(FIELD.entityId) as Y.Map<unknown>).toJSON();
		expect(entity).toEqual({ type: 'zone', name: FIELD.name, locator: { kind: 'features' } });
		const feature = featuresMap(doc).get(FIELD.featureId) as Y.Map<unknown>;
		expect(feature.get(FEATURE_KEYS.kind)).toBe('zone');
		expect(feature.get(FEATURE_KEYS.class)).toBe('area');
		expect(feature.get(FEATURE_KEYS.entityId)).toBe(FIELD.entityId);
		const [op] = (feature.get(FEATURE_KEYS.ops) as Y.Array<Record<string, unknown>>).toArray();
		expect(op).toMatchObject({
			value: { in: true },
			corridor: 0,
			roughness: 0,
			by: 'user_a',
			editedAt: NOW,
		});
	});

	it('takes ground in and lets ground go, a stroke and an undo step at a time', () => {
		const { doc, session } = world();
		paintZone(session, { ...FIELD, strokes: [stroke()], now: NOW });
		const more = stroke(AT.x + HALF_M, AT.y);
		const less = stroke(AT.x, AT.y, HALF_M / 2);
		reshapeZone(session, { entityId: FIELD.entityId, stroke: more, adds: true, now: NOW });
		reshapeZone(session, { entityId: FIELD.entityId, stroke: less, adds: false, now: NOW });
		const strokes = () => readWorld(doc).zones[0]?.ops.map(({ id, adds }) => [id, adds]);
		expect(strokes()?.slice(1)).toEqual([
			[more.id, true],
			[less.id, false],
		]);
		const feature = featuresMap(doc).get(FIELD.featureId) as Y.Map<unknown>;
		const values = (feature.get(FEATURE_KEYS.ops) as Y.Array<{ value: unknown }>)
			.toArray()
			.map(({ value }) => value);
		expect(values).toEqual([{ in: true }, { in: true }, null]);
		session.undo.undo();
		expect(strokes()).toHaveLength(2);
		session.undo.undo();
		expect(strokes()).toHaveLength(1);
		session.undo.redo();
		expect(strokes()?.at(-1)).toEqual([more.id, true]);
	});

	it('renames a zone as any name, and lets go of its ground with its name', () => {
		const { doc, session } = world();
		paintZone(session, { ...FIELD, strokes: [stroke()], now: NOW });
		renameEntity(session, { id: FIELD.entityId, name: 'Gerudo Desert' });
		expect(readWorld(doc).entities[0]?.name).toBe('Gerudo Desert');
		removeEntity(session, FIELD.entityId);
		expect(readWorld(doc)).toMatchObject({ zones: [], entities: [], quarantined: [] });
		expect(entitiesMap(doc).size).toBe(0);
		expect(featuresMap(doc).size).toBe(0);
		// One undo brings back the name and the ground together.
		session.undo.undo();
		const { zones, entities, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		expect(zones.map(({ id, ops }) => [id, ops.length])).toEqual([[FIELD.entityId, 1]]);
		expect(entities.map(({ name }) => name)).toEqual(['Gerudo Desert']);
	});

	it('puts a zone’s name at a point, and lets it stand by itself again, each one undo step', () => {
		const { doc, session } = world();
		paintZone(session, { ...FIELD, strokes: [stroke()], now: NOW });
		const PUT = { x: AT.x + 20_000, y: AT.y - 30_000 };
		const read = () => {
			const { zones, entities, quarantined } = readWorld(doc);
			expect(quarantined).toEqual([]);
			return { stand: zones[0]?.stand, at: { x: entities[0]?.x, y: entities[0]?.y } };
		};
		expect(read()).toEqual({ stand: undefined, at: AT });
		// Kept in whole world units, as a seed is.
		setLabelPlacement(session, { id: FIELD.entityId, at: { x: PUT.x + 4, y: PUT.y - 4 } });
		expect(read()).toEqual({ stand: PUT, at: PUT });
		const entity = entitiesMap(doc).get(FIELD.entityId) as Y.Map<unknown>;
		const label = entity.get(ENTITY_KEYS.label) as Y.Map<unknown>;
		expect(label.get(LABEL_KEYS.placement)).toMatchObject({
			manual: { pos: expect.any(Uint8Array) },
		});
		setLabelPlacement(session, { id: FIELD.entityId, at: AT });
		expect(read().stand).toEqual(AT);
		setLabelPlacement(session, { id: FIELD.entityId, at: null });
		expect(read()).toEqual({ stand: undefined, at: AT });
		expect(session.undo.undoStack).toHaveLength(4);
		// Left to itself already, letting it be again is no change.
		setLabelPlacement(session, { id: FIELD.entityId, at: null });
		expect(session.undo.undoStack).toHaveLength(4);
		session.undo.undo();
		expect(read().stand).toEqual(AT);
		session.undo.undo();
		expect(read().stand).toEqual(PUT);
		session.undo.undo();
		expect(read().stand).toBeUndefined();
	});

	it('puts no name that stands at a seed, none that is not there, and none beyond the world', () => {
		const { doc, session } = world();
		paintZone(session, { ...FIELD, strokes: [stroke()], now: NOW });
		nameThing(session, { id: 'e_greywood', type: 'cover-area', name: 'Greywood', seed: AT });
		const before = Y.encodeStateAsUpdate(doc);
		const { width, quantum } = readMeta(doc).surface;
		const beyond = (width / 2) * quantum + quantum;
		const bad: (() => void)[] = [
			() => setLabelPlacement(session, { id: 'e_greywood', at: AT }),
			() => setLabelPlacement(session, { id: 'e_none', at: AT }),
			() => setLabelPlacement(session, { id: FIELD.entityId, at: { x: beyond, y: 0 } }),
			() => setLabelPlacement(session, { id: FIELD.entityId, at: { x: 0, y: Number.NaN } }),
		];
		for (const command of bad) expect(command).toThrow(InvalidCommandError);
		expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
	});

	it('reads a zone whose label has gone wrong as one whose name was left to itself', () => {
		const { doc, session } = world();
		paintZone(session, { ...FIELD, strokes: [stroke()], now: NOW });
		const entity = entitiesMap(doc).get(FIELD.entityId) as Y.Map<unknown>;
		const broken: unknown[] = [
			'not settings',
			{ placement: 'somewhere' },
			{ placement: { manual: { pos: new Uint8Array([9, 9]) } } },
			{ placement: { manual: {} } },
		];
		for (const label of broken) {
			entity.set(ENTITY_KEYS.label, label);
			const { zones, entities, quarantined } = readWorld(doc);
			expect(quarantined.map(({ where }) => where)).toEqual([`entities/${FIELD.entityId}/label`]);
			expect(zones).toMatchObject([{ id: FIELD.entityId }]);
			expect(zones[0]?.stand).toBeUndefined();
			expect(entities).toMatchObject([{ name: FIELD.name, ...AT }]);
		}
		// Settings this app does not know are kept and passed by.
		entity.set(ENTITY_KEYS.label, { placement: 'auto', sizeScale: 1.2 });
		expect(readWorld(doc)).toMatchObject({ quarantined: [], zones: [{ id: FIELD.entityId }] });
	});

	it('keeps a name one client puts and what another does to the zone at once', () => {
		const { doc, session } = world();
		paintZone(session, { ...FIELD, strokes: [stroke()], now: NOW });
		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		const theirs = createSession(other, 'user_b');
		const PUT = { x: AT.x + 10_000, y: AT.y };
		setLabelPlacement(session, { id: FIELD.entityId, at: PUT });
		renameEntity(theirs, { id: FIELD.entityId, name: 'Gerudo Desert' });
		reshapeZone(theirs, { entityId: FIELD.entityId, stroke: stroke(), adds: true, now: NOW });
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
		for (const replica of [doc, other]) {
			const { zones, entities, quarantined } = readWorld(replica);
			expect(quarantined).toEqual([]);
			expect(zones[0]).toMatchObject({ stand: PUT });
			expect(zones[0]?.ops).toHaveLength(2);
			expect(entities).toEqual([
				{ id: FIELD.entityId, type: 'zone', name: 'Gerudo Desert', ...PUT },
			]);
		}
	});

	it('lets zones lie over one another: each keeps its own ground', () => {
		const { doc, session } = world();
		paintZone(session, { ...FIELD, strokes: [stroke()], now: NOW });
		paintZone(session, {
			entityId: 'e_glade',
			featureId: 'f_glade',
			classId: 'area',
			name: 'The Glade',
			strokes: [stroke(AT.x, AT.y, HALF_M / 4)],
			now: NOW,
		});
		const { zones, entities, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		expect(zones.map(({ id }) => id)).toEqual([FIELD.entityId, 'e_glade']);
		expect(entities.map(({ id }) => id)).toEqual([FIELD.entityId, 'e_glade']);
	});

	it('rejects what is no zone to make or to change, and leaves the document alone', () => {
		const { doc, session } = world();
		paintZone(session, { ...FIELD, strokes: [stroke()], now: NOW });
		const before = Y.encodeStateAsUpdate(doc);
		const fresh = { ...FIELD, entityId: 'e_2', featureId: 'f_2' };
		const twice = stroke();
		const line = { id: 'zop_line', shape: [Float64Array.from([0, 0, 10_000, 0])] };
		const bad: (() => void)[] = [
			() => paintZone(session, { ...FIELD, strokes: [stroke()], now: NOW }),
			() =>
				paintZone(session, { ...fresh, entityId: FIELD.entityId, strokes: [stroke()], now: NOW }),
			() =>
				paintZone(session, { ...fresh, featureId: FIELD.featureId, strokes: [stroke()], now: NOW }),
			() => paintZone(session, { ...fresh, entityId: '', strokes: [stroke()], now: NOW }),
			() =>
				paintZone(session, { ...fresh, featureId: 'f'.repeat(65), strokes: [stroke()], now: NOW }),
			() => paintZone(session, { ...fresh, classId: '', strokes: [stroke()], now: NOW }),
			() => paintZone(session, { ...fresh, name: '   ', strokes: [stroke()], now: NOW }),
			() => paintZone(session, { ...fresh, strokes: [], now: NOW }),
			() => paintZone(session, { ...fresh, strokes: [twice, twice], now: NOW }),
			() => paintZone(session, { ...fresh, strokes: [line], now: NOW }),
			() => paintZone(session, { ...fresh, strokes: [{ ...stroke(), id: '' }], now: NOW }),
			() => reshapeZone(session, { entityId: 'e_none', stroke: stroke(), adds: true, now: NOW }),
			() => reshapeZone(session, { entityId: FIELD.entityId, stroke: line, adds: false, now: NOW }),
			// A zone holds on by the ground painted for it: it has no seed to move.
			() => moveSeed(session, { id: FIELD.entityId, seed: { x: 0, y: 0 } }),
			() =>
				nameThing(session, {
					id: 'e_3',
					type: 'zone' as never,
					name: 'Nowhere',
					seed: { x: 0, y: 0 },
				}),
		];
		for (const command of bad) expect(command).toThrow(InvalidCommandError);
		expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
		expect(session.undo.undoStack).toHaveLength(1);
	});

	it('quarantines a zone with no name, a name with no zone and a broken stroke, and reads the rest', () => {
		const { doc, session } = world();
		paintZone(session, { ...FIELD, strokes: [stroke()], now: NOW });
		const features = featuresMap(doc);
		const entities = entitiesMap(doc);
		const good = features.get(FIELD.featureId) as Y.Map<unknown>;
		const [op] = (good.get(FEATURE_KEYS.ops) as Y.Array<Record<string, unknown>>).toArray();
		const ops = () => Y.Array.from([{ ...op, id: `copy_${features.size}` }]);
		(good.get(FEATURE_KEYS.ops) as Y.Array<unknown>).push([
			{ ...op, id: 'zop_wrong', value: { in: false } },
			{ ...op, id: 'zop_torn', geom: new Uint8Array([9, 9]) },
		]);
		features.set(
			'f_orphan',
			record({ kind: 'zone', class: 'area', entityId: 'e_none', ops: ops() }),
		);
		features.set('f_unnamed', record({ kind: 'zone', class: 'area', ops: ops() }));
		features.set(
			'f_second',
			record({ kind: 'zone', class: 'area', entityId: FIELD.entityId, ops: ops() }),
		);
		features.set('f_classless', record({ kind: 'zone', entityId: FIELD.entityId, ops: ops() }));
		features.set('f_empty', record({ kind: 'zone', class: 'area', entityId: FIELD.entityId }));
		features.set('f_plain', 'not a record');
		// A kind from a newer app is kept and passed by.
		features.set('f_road', record({ kind: 'route', class: 'highway', entityId: 'e_road' }));
		entities.set(
			'e_lonely',
			record({ type: 'zone', name: 'Nowhere', locator: { kind: 'features' } }),
		);
		const greywood = { id: 'e_greywood', type: 'cover-area' as const, name: 'Greywood', seed: AT };
		nameThing(session, greywood);
		entities.set(
			'e_unseeded',
			record({ type: 'relief', name: 'The Peaks', locator: { kind: 'features' } }),
		);
		const { zones, entities: read, quarantined } = readWorld(doc);
		expect(zones.map(({ id, ops: strokes }) => [id, strokes.length])).toEqual([
			[FIELD.entityId, 1],
		]);
		expect(read.map(({ id }) => id)).toEqual([FIELD.entityId, 'e_greywood']);
		expect(quarantined.map(({ where }) => where).sort()).toEqual([
			'entities/e_lonely',
			'entities/e_unseeded',
			'features/f_classless',
			'features/f_empty',
			`features/${FIELD.featureId}/ops/1`,
			`features/${FIELD.featureId}/ops/2`,
			'features/f_orphan',
			'features/f_plain',
			'features/f_second',
			'features/f_unnamed',
		]);
	});

	it('quarantines the name of a zone whose locator is another kind’s', () => {
		const { doc } = world();
		entitiesMap(doc).set(
			'e_wrong',
			record({
				type: 'zone',
				name: 'Misplaced',
				locator: { kind: 'course', seed: new Uint8Array([1, 0, 1, 1, 0, 0]) },
			}),
		);
		expect(readWorld(doc)).toMatchObject({
			entities: [],
			zones: [],
			quarantined: [{ where: 'entities/e_wrong' }],
		});
	});

	it('keeps ground one client adds and a name another gives at once', () => {
		const { doc, session } = world();
		paintZone(session, { ...FIELD, strokes: [stroke()], now: NOW });
		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		renameEntity(session, { id: FIELD.entityId, name: 'Gerudo Desert' });
		const added = stroke(AT.x + HALF_M, AT.y);
		reshapeZone(createSession(other, 'user_b'), {
			entityId: FIELD.entityId,
			stroke: added,
			adds: true,
			now: NOW,
		});
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
		for (const replica of [doc, other]) {
			const { zones, entities, quarantined } = readWorld(replica);
			expect(quarantined).toEqual([]);
			expect(entities.map(({ name }) => name)).toEqual(['Gerudo Desert']);
			expect(zones[0]?.ops.map(({ id }) => id).at(-1)).toBe(added.id);
		}
	});

	it('is gone for both when one client removes it while another paints into it', () => {
		const { doc, session } = world();
		paintZone(session, { ...FIELD, strokes: [stroke()], now: NOW });
		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		removeEntity(session, FIELD.entityId);
		reshapeZone(createSession(other, 'user_b'), {
			entityId: FIELD.entityId,
			stroke: stroke(),
			adds: true,
			now: NOW,
		});
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
		for (const replica of [doc, other]) {
			expect(readWorld(replica)).toMatchObject({ zones: [], entities: [], quarantined: [] });
		}
	});

	it('undoes only its own author’s zones and strokes', () => {
		const { doc, session } = world();
		const other = createSession(doc, 'user_b');
		paintZone(session, { ...FIELD, strokes: [stroke()], now: NOW });
		reshapeZone(other, { entityId: FIELD.entityId, stroke: stroke(), adds: true, now: NOW });
		paintZone(other, {
			entityId: 'e_other',
			featureId: 'f_other',
			classId: 'area',
			name: 'Elsewhere',
			strokes: [stroke()],
			now: NOW,
		});
		other.undo.undo();
		expect(readWorld(doc).entities.map(({ name }) => name)).toEqual([FIELD.name]);
		other.undo.undo();
		expect(readWorld(doc).zones[0]?.ops).toHaveLength(1);
		expect(other.undo.canUndo()).toBe(false);
	});

	it('stays readable through any run of painting, reshaping, renaming, removing and undoing', () => {
		const IDS = ['a', 'b', 'c'] as const;
		const id = fc.constantFrom(...IDS);
		const coordinate = fc.integer({ min: -1_000, max: 1_000 }).map((units) => units * QUANTUM_M);
		const command = fc.oneof(
			fc.record({ run: fc.constant('paint' as const), id, x: coordinate, y: coordinate }),
			fc.record({
				run: fc.constant('reshape' as const),
				id,
				x: coordinate,
				y: coordinate,
				adds: fc.boolean(),
			}),
			fc.record({
				run: fc.constant('rename' as const),
				id,
				name: fc.string({ minLength: 1, maxLength: 12 }),
			}),
			fc.record({ run: fc.constant('put' as const), id, x: coordinate, y: coordinate }),
			fc.record({ run: fc.constant('unput' as const), id }),
			fc.record({ run: fc.constant('remove' as const), id }),
			fc.record({ run: fc.constant('undo' as const) }),
			fc.record({ run: fc.constant('redo' as const) }),
		);
		type Step = typeof command extends fc.Arbitrary<infer Run> ? Run : never;
		const apply = (session: Session, step: Step) => {
			try {
				if (step.run === 'put') {
					setLabelPlacement(session, { id: `e_${step.id}`, at: step });
				} else if (step.run === 'unput') {
					setLabelPlacement(session, { id: `e_${step.id}`, at: null });
				} else if (step.run === 'paint') {
					paintZone(session, {
						entityId: `e_${step.id}`,
						featureId: `f_${step.id}`,
						classId: 'area',
						name: step.id,
						strokes: [stroke(step.x, step.y)],
						now: NOW,
					});
				} else if (step.run === 'reshape') {
					reshapeZone(session, {
						entityId: `e_${step.id}`,
						stroke: stroke(step.x, step.y),
						adds: step.adds,
						now: NOW,
					});
				} else if (step.run === 'rename') {
					renameEntity(session, { id: `e_${step.id}`, name: step.name });
				} else if (step.run === 'remove') removeEntity(session, `e_${step.id}`);
				else if (step.run === 'undo') session.undo.undo();
				else session.undo.redo();
			} catch (error) {
				// A command the document's state rules out is refused, and changes nothing.
				if (!(error instanceof InvalidCommandError)) throw error;
			}
		};
		fc.assert(
			fc.property(fc.array(command, { maxLength: 30 }), (steps) => {
				const { doc, session } = world();
				for (const step of steps) apply(session, step);
				const { zones, entities, quarantined } = readWorld(doc);
				expect(quarantined).toEqual([]);
				// A name and its ground come and go together.
				const named = IDS.filter((candidate) => entitiesMap(doc).has(`e_${candidate}`));
				expect(IDS.filter((candidate) => featuresMap(doc).has(`f_${candidate}`))).toEqual(named);
				expect(entities.map((entity) => entity.id)).toEqual(named.map((name) => `e_${name}`));
				expect(zones.map((zone) => zone.id).sort()).toEqual(named.map((name) => `e_${name}`));
				for (const zone of zones) expect(zone.ops.length).toBeGreaterThan(0);
				while (session.undo.canUndo()) session.undo.undo();
				expect(readWorld(doc)).toMatchObject({ zones: [], entities: [], quarantined: [] });
			}),
		);
	});
});

describe('polities', () => {
	const WEST = { entityId: 'e_west', classId: 'realm', name: 'Arendor', color: 1 };
	const EAST = { entityId: 'e_east', classId: 'realm', name: 'Belmark', color: 2 };
	const AT = { x: -100_000, y: 50_000 };
	const HALF_M = 50_000;
	let nextStroke = 0;
	const stroke = (cx = AT.x, cy = AT.y, half = HALF_M) => {
		nextStroke += 1;
		return { id: `pol_${nextStroke}`, shape: [square(cx, cy, half)] };
	};
	const world = () => {
		const doc = createWorldDoc(WORLD_INIT);
		return { doc, session: createSession(doc, 'user_a') };
	};
	const record = (fields: Record<string, unknown>) => new Y.Map(Object.entries(fields));
	const political = (doc: Y.Doc) => layerOps(doc, 'political');

	it('founds a polity as one undo step: its name, and its first land on the political layer', () => {
		const { doc, session } = world();
		const first = stroke();
		const second = stroke(AT.x + HALF_M * 4, AT.y);
		paintPolity(session, { ...WEST, name: '  Arendor ', strokes: [first, second], now: NOW });
		const { layers, polities, entities, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		expect(layers.political).toEqual([
			{ id: first.id, value: WEST.entityId, shape: first.shape, corridorM: 0, roughness: 0 },
			{ id: second.id, value: WEST.entityId, shape: second.shape, corridorM: 0, roughness: 0 },
		]);
		expect(polities).toEqual([{ id: WEST.entityId, classId: 'realm', color: 1 }]);
		// Until a scene says where the name stands, it is the middle of what was painted.
		expect(entities).toEqual([
			{ id: WEST.entityId, type: 'polity', name: 'Arendor', x: AT.x + HALF_M * 2, y: AT.y },
		]);
		expect(session.undo.undoStack).toHaveLength(1);
		session.undo.undo();
		expect(readWorld(doc)).toMatchObject({ polities: [], entities: [], quarantined: [] });
		expect(readWorld(doc).layers.political).toEqual([]);
		session.undo.redo();
		expect(readWorld(doc).polities).toEqual(polities);
		expect(readWorld(doc).layers.political).toEqual(layers.political);
	});

	it('keeps a polity as its name, class and color, and its strokes exactly as drawn', () => {
		const { doc, session } = world();
		paintPolity(session, { ...WEST, strokes: [stroke()], now: NOW });
		const entity = (entitiesMap(doc).get(WEST.entityId) as Y.Map<unknown>).toJSON();
		expect(entity).toEqual({
			type: 'polity',
			subtype: 'realm',
			name: WEST.name,
			locator: { kind: 'territory' },
			color: 1,
		});
		const [op] = (political(doc) as Y.Array<Record<string, unknown>>).toArray();
		expect(op).toMatchObject({
			value: { entityId: WEST.entityId },
			corridor: 0,
			roughness: 0,
			by: 'user_a',
			editedAt: NOW,
		});
	});

	it('gives ground to a polity and to no one, a stroke and an undo step at a time', () => {
		const { doc, session } = world();
		paintPolity(session, { ...WEST, strokes: [stroke()], now: NOW });
		paintPolity(session, { ...EAST, strokes: [stroke(AT.x + HALF_M * 2)], now: NOW });
		const taken = stroke(AT.x + HALF_M, AT.y);
		const cleared = stroke(AT.x, AT.y, HALF_M / 2);
		paintTerritory(session, { entityId: EAST.entityId, stroke: taken, now: NOW });
		paintTerritory(session, { entityId: null, stroke: cleared, now: NOW });
		const strokes = () => readWorld(doc).layers.political.map(({ id, value }) => [id, value]);
		expect(strokes().slice(2)).toEqual([
			[taken.id, EAST.entityId],
			[cleared.id, null],
		]);
		expect(session.undo.undoStack).toHaveLength(4);
		session.undo.undo();
		expect(strokes()).toHaveLength(3);
		session.undo.undo();
		expect(strokes()).toHaveLength(2);
		expect(readWorld(doc).quarantined).toEqual([]);
	});

	it('renames a polity as any name, and puts its name at a point, each one undo step', () => {
		const { doc, session } = world();
		paintPolity(session, { ...WEST, strokes: [stroke()], now: NOW });
		renameEntity(session, { id: WEST.entityId, name: 'Arendor the Old' });
		const put = { x: AT.x + 10_000, y: AT.y - 20_000 };
		setLabelPlacement(session, { id: WEST.entityId, at: put });
		const read = readWorld(doc);
		expect(read.quarantined).toEqual([]);
		expect(read.entities).toEqual([
			{ id: WEST.entityId, type: 'polity', name: 'Arendor the Old', ...put },
		]);
		expect(read.polities).toEqual([{ id: WEST.entityId, classId: 'realm', color: 1, stand: put }]);
		session.undo.undo();
		expect(readWorld(doc).polities[0]?.stand).toBeUndefined();
		setLabelPlacement(session, { id: WEST.entityId, at: put });
		setLabelPlacement(session, { id: WEST.entityId, at: null });
		expect(readWorld(doc).polities[0]?.stand).toBeUndefined();
		// A polity holds on by what is painted for it, not by a seed.
		expect(() => moveSeed(session, { id: WEST.entityId, seed: put })).toThrow(InvalidCommandError);
	});

	it('leaves a removed polity’s strokes where they are, painted for no one, and brings all of it back on undo', () => {
		const { doc, session } = world();
		paintPolity(session, { ...WEST, strokes: [stroke()], now: NOW });
		paintPolity(session, { ...EAST, strokes: [stroke(AT.x + HALF_M)], now: NOW });
		removeEntity(session, EAST.entityId);
		const read = readWorld(doc);
		expect(read.quarantined).toEqual([]);
		expect(read.polities.map(({ id }) => id)).toEqual([WEST.entityId]);
		expect(read.entities.map(({ id }) => id)).toEqual([WEST.entityId]);
		// The stroke still says whom it was painted for: no polity, so no one holds that ground.
		expect(read.layers.political.map(({ value }) => value)).toEqual([WEST.entityId, EAST.entityId]);
		expect(political(doc)).toHaveLength(2);
		session.undo.undo();
		expect(readWorld(doc).polities.map(({ id }) => id)).toEqual([EAST.entityId, WEST.entityId]);
	});

	it('rejects what is no polity to found or to paint for, and leaves the document alone', () => {
		const { doc, session } = world();
		paintPolity(session, { ...WEST, strokes: [stroke()], now: NOW });
		nameThing(session, { id: 'e_land', type: 'landmass', seed: { x: 0, y: 0 }, name: 'Mainland' });
		const before = Y.encodeStateAsUpdate(doc);
		const twice = stroke();
		const bad = [
			() =>
				paintPolity(session, { ...EAST, entityId: WEST.entityId, strokes: [stroke()], now: NOW }),
			() => paintPolity(session, { ...EAST, entityId: '', strokes: [stroke()], now: NOW }),
			() => paintPolity(session, { ...EAST, classId: '', strokes: [stroke()], now: NOW }),
			() => paintPolity(session, { ...EAST, name: '   ', strokes: [stroke()], now: NOW }),
			() =>
				paintPolity(session, {
					...EAST,
					name: 'x'.repeat(MAX_NAME_LENGTH + 1),
					strokes: [stroke()],
					now: NOW,
				}),
			() => paintPolity(session, { ...EAST, color: 0, strokes: [stroke()], now: NOW }),
			() => paintPolity(session, { ...EAST, color: 1.5, strokes: [stroke()], now: NOW }),
			() => paintPolity(session, { ...EAST, strokes: [], now: NOW }),
			() => paintPolity(session, { ...EAST, strokes: [twice, twice], now: NOW }),
			() => paintPolity(session, { ...EAST, strokes: [{ id: 'pol_thin', shape: [] }], now: NOW }),
			() => paintTerritory(session, { entityId: 'e_nobody', stroke: stroke(), now: NOW }),
			// A name a seed holds is no polity to paint for.
			() => paintTerritory(session, { entityId: 'e_land', stroke: stroke(), now: NOW }),
			() =>
				paintTerritory(session, {
					entityId: WEST.entityId,
					stroke: { id: '', shape: [square(0, 0)] },
					now: NOW,
				}),
			() =>
				paintTerritory(session, {
					entityId: null,
					stroke: { id: 'pol_none', shape: [] },
					now: NOW,
				}),
		];
		for (const command of bad) expect(command).toThrow(InvalidCommandError);
		expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
	});

	it('quarantines a polity whose record is broken, and reads the rest', () => {
		const { doc, session } = world();
		paintPolity(session, { ...WEST, strokes: [stroke()], now: NOW });
		doc.transact(() => {
			const entities = entitiesMap(doc);
			// Found by a seed, as no polity is; with no class; and with a color that is none.
			entities.set(
				'e_seeded',
				record({
					type: 'polity',
					subtype: 'realm',
					name: 'Seeded',
					locator: { kind: 'features' },
					color: 1,
				}),
			);
			entities.set(
				'e_classless',
				record({ type: 'polity', name: 'Classless', locator: { kind: 'territory' }, color: 1 }),
			);
			entities.set(
				'e_odd',
				record({
					type: 'polity',
					subtype: 'realm',
					name: 'Odd',
					locator: { kind: 'territory' },
					color: 'red',
				}),
			);
			// A stroke whose value is no polity's and no clearing.
			political(doc).push([
				{ ...(political(doc).get(0) as object), id: 'pol_bad', value: { relief: 'hills' } },
			]);
		});
		const { polities, entities, layers, quarantined } = readWorld(doc);
		expect(polities).toEqual([
			// A color gone wrong costs a polity its color alone: it reads with the first.
			{ id: 'e_odd', classId: 'realm', color: 1 },
			{ id: WEST.entityId, classId: 'realm', color: 1 },
		]);
		expect(entities.map(({ id }) => id)).toEqual(['e_odd', WEST.entityId]);
		expect(layers.political).toHaveLength(1);
		expect(quarantined.map(({ where }) => where).sort()).toEqual([
			'entities/e_classless',
			'entities/e_odd/color',
			'entities/e_seeded',
			'paint/political/ops/1',
		]);
	});

	it('reads a polity whose label has gone wrong as one whose name was left to itself', () => {
		const { doc, session } = world();
		paintPolity(session, { ...WEST, strokes: [stroke()], now: NOW });
		(entitiesMap(doc).get(WEST.entityId) as Y.Map<unknown>).set(
			ENTITY_KEYS.label,
			record({ [LABEL_KEYS.placement]: 7 }),
		);
		const { polities, quarantined } = readWorld(doc);
		expect(polities).toEqual([{ id: WEST.entityId, classId: 'realm', color: 1 }]);
		expect(quarantined.map(({ where }) => where)).toEqual([`entities/${WEST.entityId}/label`]);
	});

	/** Two copies of one document, as two clients hold it. */
	function twoClients(): [Session, Session] {
		const { doc } = world();
		return ['alice', 'bob'].map((user) => {
			const copy = new Y.Doc();
			Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
			return createSession(copy, user);
		}) as [Session, Session];
	}

	function sync(a: Y.Doc, b: Y.Doc): void {
		Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
		Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
	}

	it('keeps the polities two clients found at once, and every stroke of both', () => {
		const [alice, bob] = twoClients();
		paintPolity(alice, { ...WEST, strokes: [stroke()], now: NOW });
		paintPolity(bob, { ...EAST, strokes: [stroke(AT.x + HALF_M)], now: NOW });
		sync(alice.doc, bob.doc);
		for (const { doc } of [alice, bob]) {
			const read = readWorld(doc);
			expect(read.polities.map(({ id }) => id)).toEqual([EAST.entityId, WEST.entityId]);
			expect(read.layers.political).toHaveLength(2);
			expect(read.quarantined).toEqual([]);
		}
		// Both clients read the strokes in one order: who holds the ground they share is the same for both.
		expect(readWorld(alice.doc).layers.political).toEqual(readWorld(bob.doc).layers.political);
	});

	it('is gone for both when one client removes it while another paints land for it', () => {
		const [alice, bob] = twoClients();
		paintPolity(alice, { ...WEST, strokes: [stroke()], now: NOW });
		sync(alice.doc, bob.doc);
		removeEntity(alice, WEST.entityId);
		paintTerritory(bob, { entityId: WEST.entityId, stroke: stroke(AT.x + HALF_M), now: NOW });
		sync(alice.doc, bob.doc);
		for (const { doc } of [alice, bob]) {
			const read = readWorld(doc);
			expect(read.polities).toEqual([]);
			expect(read.entities).toEqual([]);
			// Both strokes stay, painted for a polity that is not there: no one holds their ground.
			expect(read.layers.political.map(({ value }) => value)).toEqual([
				WEST.entityId,
				WEST.entityId,
			]);
			expect(read.quarantined).toEqual([]);
		}
	});

	it('undoes only its own author’s polities and strokes', () => {
		const [alice, bob] = twoClients();
		paintPolity(alice, { ...WEST, strokes: [stroke()], now: NOW });
		sync(alice.doc, bob.doc);
		paintTerritory(bob, { entityId: WEST.entityId, stroke: stroke(AT.x + HALF_M), now: NOW });
		sync(alice.doc, bob.doc);
		bob.undo.undo();
		sync(alice.doc, bob.doc);
		expect(readWorld(alice.doc).layers.political).toHaveLength(1);
		expect(readWorld(alice.doc).polities).toHaveLength(1);
		expect(bob.undo.canUndo()).toBe(false);
	});

	it('stays readable through any run of founding, painting, clearing, renaming, removing and undoing', () => {
		const step = fc.oneof(
			fc.record({
				kind: fc.constant('found' as const),
				which: fc.integer({ min: 0, max: 3 }),
				color: fc.integer({ min: 1, max: 8 }),
			}),
			fc.record({ kind: fc.constant('paint' as const), which: fc.integer({ min: 0, max: 3 }) }),
			fc.record({ kind: fc.constant('clear' as const) }),
			fc.record({ kind: fc.constant('rename' as const), which: fc.integer({ min: 0, max: 3 }) }),
			fc.record({ kind: fc.constant('put' as const), which: fc.integer({ min: 0, max: 3 }) }),
			fc.record({ kind: fc.constant('remove' as const), which: fc.integer({ min: 0, max: 3 }) }),
			fc.record({ kind: fc.constant('undo' as const) }),
			fc.record({ kind: fc.constant('redo' as const) }),
		);
		fc.assert(
			fc.property(fc.array(step, { maxLength: 30 }), (steps) => {
				const { doc, session } = world();
				const id = (which: number) => `e_${which}`;
				const attempt = (command: () => void) => {
					try {
						command();
					} catch (error) {
						if (!(error instanceof InvalidCommandError)) throw error;
					}
				};
				for (const next of steps) {
					switch (next.kind) {
						case 'found':
							attempt(() =>
								paintPolity(session, {
									entityId: id(next.which),
									classId: 'realm',
									name: `Realm ${next.which}`,
									color: next.color,
									strokes: [stroke(next.which * HALF_M)],
									now: NOW,
								}),
							);
							break;
						case 'paint':
							attempt(() =>
								paintTerritory(session, { entityId: id(next.which), stroke: stroke(), now: NOW }),
							);
							break;
						case 'clear':
							paintTerritory(session, { entityId: null, stroke: stroke(), now: NOW });
							break;
						case 'rename':
							attempt(() => renameEntity(session, { id: id(next.which), name: 'Renamed' }));
							break;
						case 'put':
							attempt(() => setLabelPlacement(session, { id: id(next.which), at: AT }));
							break;
						case 'remove':
							attempt(() => removeEntity(session, id(next.which)));
							break;
						case 'undo':
							session.undo.undo();
							break;
						case 'redo':
							session.undo.redo();
							break;
					}
					const read = readWorld(doc);
					expect(read.quarantined).toEqual([]);
					// Every polity is named, and listed once among what is named.
					expect(read.entities.map((entity) => entity.id)).toEqual(
						read.polities.map((polity) => polity.id),
					);
					for (const { value } of read.layers.political) {
						expect(value === null || typeof value === 'string').toBe(true);
					}
				}
			}),
		);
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

	/** A schema 1 world, as that schema made it: a surface layer and nothing else painted on. */
	function schema1World(): Y.Doc {
		const doc = new Y.Doc();
		doc.transact(() => {
			for (const [key, value] of Object.entries({ ...WORLD_INIT, schemaVersion: 1 })) {
				metaMap(doc).set(key, value);
			}
			const surface = new Y.Map<unknown>();
			surface.set('role', 'surface');
			surface.set('name', 'Land & water');
			surface.set('clipTo', 'none');
			surface.set('ops', new Y.Array());
			doc.getMap(ROOT.paint).set(LAYER_IDS.surface, surface);
		});
		return doc;
	}

	it('adds relief and cover layers to schema 1 worlds, keeping their strokes', () => {
		const doc = schema1World();
		paintStroke(createSession(doc, 'user_a'), stroke(0));
		expect(() => readWorld(doc)).toThrow();
		expect(migrate(doc)).toBe(SCHEMA_VERSION - 1);
		const { layers } = readWorld(doc);
		expect(layers.surface).toHaveLength(1);
		expect(layers.relief).toEqual([]);
		expect(readMeta(doc).schemaVersion).toBe(SCHEMA_VERSION);
	});

	/** Two copies of one document, as two tabs hold it. */
	function twoTabs(origin: Y.Doc): [Y.Doc, Y.Doc] {
		return [0, 1].map(() => {
			const doc = new Y.Doc();
			Y.applyUpdate(doc, Y.encodeStateAsUpdate(origin));
			return doc;
		}) as [Y.Doc, Y.Doc];
	}

	function sync(a: Y.Doc, b: Y.Doc): void {
		Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
		Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
	}

	// Regression: each tab used to create its own relief layer under the same key, and the
	// merge kept one of them: everything painted on the other was gone.
	it('keeps what both tabs paint when they upgrade a schema 1 world at once', () => {
		const [a, b] = twoTabs(schema1World());
		migrate(a);
		migrate(b);
		const relief = (cx: number) => ({
			...stroke(cx),
			target: { layer: 'relief' as const, value: 'mountains' },
		});
		paintStroke(createSession(a, 'alice'), relief(0));
		paintStroke(createSession(b, 'bob'), relief(150_000));
		sync(a, b);
		expect(readWorld(a).layers.relief).toHaveLength(2);
		expect(readWorld(b).layers.relief).toHaveLength(2);
		expect(readWorld(a).quarantined).toEqual([]);
	});

	/** A schema 3 world, as that schema made it: surface, relief and cover layers, and no political one. */
	function schema3World(): Y.Doc {
		const doc = new Y.Doc();
		doc.transact(() => {
			for (const [key, value] of Object.entries({ ...WORLD_INIT, schemaVersion: 3 })) {
				metaMap(doc).set(key, value);
			}
			for (const [role, name, clipTo] of [
				['surface', 'Land & water', 'none'],
				['relief', 'Relief', 'land'],
				['cover', 'Vegetation', 'land'],
			] as const) {
				const layer = new Y.Map<unknown>();
				layer.set('role', role);
				layer.set('name', name);
				layer.set('clipTo', clipTo);
				layer.set('ops', new Y.Array());
				doc.getMap(ROOT.paint).set(LAYER_IDS[role], layer);
			}
		});
		return doc;
	}

	const realm = (entityId: string, cx: number) => ({
		entityId,
		classId: 'realm',
		name: entityId,
		color: 1,
		strokes: [{ id: `pol_${entityId}`, shape: [square(cx, 0)] }],
		now: NOW,
	});

	it('adds the political layer to schema 3 worlds, keeping what they hold', () => {
		const doc = schema3World();
		const session = createSession(doc, 'user_a');
		paintStroke(session, stroke(0));
		nameThing(session, { id: 'e_land', type: 'landmass', seed: { x: 0, y: 0 }, name: 'Mainland' });
		expect(() => readWorld(doc)).toThrow();
		expect(migrate(doc)).toBe(1);
		expect(readMeta(doc).schemaVersion).toBe(SCHEMA_VERSION);
		paintPolity(session, realm('e_west', 100_000));
		const read = readWorld(doc);
		expect(read.layers.surface).toHaveLength(1);
		expect(read.layers.political).toHaveLength(1);
		expect(read.entities.map(({ id }) => id)).toEqual(['e_land', 'e_west']);
		expect(read.quarantined).toEqual([]);
		// The upgrade is no step of the session's: undo takes back the polity, not the layer.
		session.undo.undo();
		expect(readWorld(doc).layers.political).toEqual([]);
	});

	it('keeps the land both tabs paint for polities when they upgrade a schema 3 world at once', () => {
		const [a, b] = twoTabs(schema3World());
		migrate(a);
		migrate(b);
		paintPolity(createSession(a, 'alice'), realm('e_west', -100_000));
		paintPolity(createSession(b, 'bob'), realm('e_east', 100_000));
		sync(a, b);
		for (const doc of [a, b]) {
			const read = readWorld(doc);
			expect(read.layers.political).toHaveLength(2);
			expect(read.polities.map(({ id }) => id)).toEqual(['e_east', 'e_west']);
			expect(read.quarantined).toEqual([]);
		}
	});

	describe('marsh becomes lowland in schema 3', () => {
		const cover = (value: string, cx = 0) => ({
			...stroke(cx),
			target: { layer: 'cover' as const, value },
		});
		const relief = (value: string, cx = 0) => ({
			...stroke(cx),
			target: { layer: 'relief' as const, value },
		});

		/** A schema 2 world with a mountain range, a marsh and a forest. */
		function schema2World(): Y.Doc {
			const doc = createWorldDoc(WORLD_INIT);
			const session = createSession(doc, 'user_a');
			paintStroke(session, relief('mountains'));
			paintStroke(session, cover('marsh', 100_000));
			paintStroke(session, cover('forest', 200_000));
			metaMap(doc).set('schemaVersion', 2);
			return doc;
		}

		it('paints every marsh stroke again as lowland, under the relief already there', () => {
			const doc = schema2World();
			const marsh = readWorld(doc).layers.cover[0];
			// From schema 2 to the one in use: this step, and every one since.
			expect(migrate(doc)).toBe(SCHEMA_VERSION - 2);
			const { layers, quarantined } = readWorld(doc);
			expect(layers.relief.map((op) => op.value)).toEqual(['lowland', 'mountains']);
			expect(layers.relief[0]?.shape).toEqual(marsh?.shape);
			expect(layers.relief[0]?.id).toBe(`${marsh?.id}:lowland`);
			expect(layers.cover.map((op) => op.value)).toEqual(['marsh', 'forest']);
			expect(quarantined).toEqual([]);
		});

		it('adds each lowland stroke once when two tabs upgrade at once', () => {
			const [a, b] = twoTabs(schema2World());
			migrate(a);
			migrate(b);
			sync(a, b);
			expect(readWorld(a).layers.relief.map((op) => op.value)).toEqual(['lowland', 'mountains']);
			expect(readWorld(b).layers.relief).toEqual(readWorld(a).layers.relief);
		});

		it('leaves worlds of other packs as they are', () => {
			const doc = schema2World();
			metaMap(doc).set('packs', ['pack:other']);
			migrate(doc);
			expect(readWorld(doc).layers.relief.map((op) => op.value)).toEqual(['mountains']);
		});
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
