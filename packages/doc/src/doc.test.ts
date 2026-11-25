import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
	createSession,
	InvalidCommandError,
	moveSeed,
	nameThing,
	paintStroke,
	removeEntity,
	renameEntity,
	type Session,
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
			layers: { surface: [], relief: [], cover: [] },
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
	const GREYWOOD: NamedEntity = {
		id: 'e_greywood',
		type: 'cover-area',
		name: 'Greywood',
		x: 120_000,
		y: -40_000,
	};
	const named = ({ id, type, name, x, y }: NamedEntity) => ({ id, type, name, seed: { x, y } });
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
			nameThing(
				session,
				named({ ...GREYWOOD, id: `e_${type}`, type: type as NamedEntity['type'] }),
			);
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
			expect(migrate(doc)).toBe(1);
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
