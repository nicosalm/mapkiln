import { PEAK_SCALE, type SeededType } from '@map/engine';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
	createSession,
	describeEntity,
	describeWorld,
	drawRoute,
	InvalidCommandError,
	keptDescription,
	movePeak,
	movePoint,
	moveSeed,
	nameRoute,
	nameThing,
	paintPolity,
	paintStroke,
	paintTerritory,
	paintZone,
	placePoint,
	removeEntity,
	removePeak,
	removeRoute,
	renameEntity,
	resetPeak,
	reshapeZone,
	resizePeak,
	type Session,
	setLabelHidden,
	setLabelPlacement,
	setLabelSize,
	setNameBeside,
	setNameReach,
	setRouteBends,
	setRouteClass,
	setSheetParts,
	setWorldSetting,
	setWorldStyle,
	setWorldTypeface,
	shapePeak,
} from './commands';
import { MIGRATIONS, migrate, NewerSchemaError } from './migrate';
import { type NamedEntity, readWorld } from './read';
import type { DescriptionPart } from './schema';
import {
	MAX_DESCRIPTION_LENGTH,
	MAX_NAME_LENGTH,
	MAX_PATH_POINTS,
	MAX_ROUTE_BENDS,
	SCHEMA_VERSION,
} from './schema';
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
	patchesMap,
	peakPatchKey,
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
			flags: {},
			points: [],
			pieces: [],
			pieceLook: 'carved',
			routes: [],
			entities: [],
			customFields: [],
			style: STYLE,
			typeface: 'sans',
			sheet: [],
			settings: {},
			labels: {},
			peaks: {},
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

describe('world typeface', () => {
	it('sets names in the sans until the world chooses another, as one undo step, leaving the rest of its metadata alone', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		expect(readWorld(doc).typeface).toBe('sans');
		const before = readMeta(doc);
		setWorldTypeface(session, 'serif');
		expect(readWorld(doc).typeface).toBe('serif');
		expect(readMeta(doc)).toEqual({ ...before, typeface: 'serif' });
		setWorldTypeface(session, 'hand');
		session.undo.undo();
		expect(readWorld(doc).typeface).toBe('serif');
		session.undo.undo();
		expect(readWorld(doc).typeface).toBe('sans');
		session.undo.redo();
		expect(readWorld(doc).typeface).toBe('serif');
	});

	it('adds no undo step for the typeface the world has, and refuses one this app does not know', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		setWorldTypeface(session, 'serif');
		const steps = session.undo.undoStack.length;
		setWorldTypeface(session, 'serif');
		expect(session.undo.undoStack.length).toBe(steps);
		for (const typeface of ['', 'gothic', 'Sans']) {
			expect(() => setWorldTypeface(session, typeface)).toThrow(InvalidCommandError);
		}
		expect(readWorld(doc).typeface).toBe('serif');
	});

	it('reads a typeface it does not know, from a newer app, as the sans, and keeps it for that app', () => {
		const doc = createWorldDoc(WORLD_INIT);
		metaMap(doc).set('typeface', 'blackletter');
		expect(readWorld(doc)).toMatchObject({ typeface: 'sans', quarantined: [] });
		expect(metaMap(doc).get('typeface')).toBe('blackletter');
		metaMap(doc).set('typeface', 7);
		expect(readWorld(doc).typeface).toBe('sans');
	});

	it('converges when two clients choose a typeface at once', () => {
		const a = createWorldDoc(WORLD_INIT);
		const b = new Y.Doc();
		Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
		setWorldTypeface(createSession(a, 'user_a'), 'serif');
		setWorldTypeface(createSession(b, 'user_b'), 'hand');
		Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
		Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
		expect(readWorld(a).typeface).toBe(readWorld(b).typeface);
	});
});

describe('the sheet', () => {
	const world = () => {
		const doc = createWorldDoc(WORLD_INIT);
		return { doc, session: createSession(doc, 'user_a') };
	};

	it('shows the parts asked for, in the sheet’s own order, as one undo step, and none twice', () => {
		const { doc, session } = world();
		expect(readWorld(doc).sheet).toEqual([]);
		setSheetParts(session, ['scale', 'frame', 'frame']);
		expect(readWorld(doc).sheet).toEqual(['frame', 'scale']);
		const steps = session.undo.undoStack.length;
		setSheetParts(session, ['frame', 'scale']);
		expect(session.undo.undoStack.length).toBe(steps);
		setSheetParts(session, []);
		expect(readWorld(doc).sheet).toEqual([]);
		session.undo.undo();
		expect(readWorld(doc).sheet).toEqual(['frame', 'scale']);
	});

	it('refuses a part it does not know, and reads past one written by a newer app', () => {
		const { doc, session } = world();
		expect(() => setSheetParts(session, ['cartouche' as 'frame'])).toThrow(InvalidCommandError);
		metaMap(doc).set('sheet', { parts: ['title', 'cartouche'] });
		expect(readWorld(doc).sheet).toEqual(['title']);
		metaMap(doc).set('sheet', 'not a record');
		expect(readWorld(doc).sheet).toEqual([]);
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
		expect(entity).toEqual({
			type: 'zone',
			name: FIELD.name,
			locator: { kind: 'features' },
			label: {},
		});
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
		const at = `entities/${FIELD.entityId}/label`;
		const broken: [unknown, string][] = [
			['not settings', at],
			[{ placement: 'somewhere' }, `${at}/placement`],
			[{ placement: { manual: { pos: new Uint8Array([9, 9]) } } }, `${at}/placement`],
			[{ placement: { manual: {} } }, `${at}/placement`],
		];
		for (const [label, where] of broken) {
			entity.set(ENTITY_KEYS.label, label);
			const { zones, entities, quarantined } = readWorld(doc);
			expect(quarantined.map(({ where }) => where)).toEqual([where]);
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
		features.set('f_wall', record({ kind: 'barrier', class: 'wall', entityId: 'e_wall' }));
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
			label: {},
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
		expect(quarantined.map(({ where }) => where)).toEqual([
			`entities/${WEST.entityId}/label/placement`,
		]);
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

describe('descriptions', () => {
	const town = (id: string, name: string, x: number) => ({
		entityId: id,
		featureId: `f_${id}`,
		kind: 'settlement' as const,
		classId: 'town',
		name,
		at: { x, y: 0 },
	});
	const world = () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		placePoint(session, town('e_holt', 'Holt', 100_000));
		placePoint(session, town('e_wick', 'Wick', 300_000));
		return { doc, session };
	};
	const of = (doc: Y.Doc, id: string) =>
		readWorld(doc).entities.find((entity) => entity.id === id)?.description;

	it('describes a named thing as one undo step, none where it reads as it did, and none left once emptied', () => {
		const { doc, session } = world();
		const steps = session.undo.undoStack.length;
		describeEntity(session, { id: 'e_holt', description: [{ text: 'A mill town.' }] });
		expect(of(doc, 'e_holt')).toEqual([{ text: 'A mill town.' }]);
		expect(session.undo.undoStack.length).toBe(steps + 1);
		describeEntity(session, { id: 'e_holt', description: [{ text: ' A mill town. ' }] });
		expect(session.undo.undoStack.length).toBe(steps + 1);
		describeEntity(session, { id: 'e_holt', description: [{ text: '   ' }] });
		expect(of(doc, 'e_holt')).toBeUndefined();
		session.undo.undo();
		expect(of(doc, 'e_holt')).toEqual([{ text: 'A mill town.' }]);
	});

	it('tidies whitespace as a text field does: one blank line at most, nothing at a line’s end', () => {
		const { doc, session } = world();
		describeEntity(session, {
			id: 'e_holt',
			description: [
				{ text: '\n\n  A mill town.  \r\n\r\n\r\n\n\nIts mill \t\nstands by ' },
				{ mention: 'e_wick', name: 'Wick' },
				{ text: ' road.\n\n\n\n' },
			],
		});
		expect(of(doc, 'e_holt')).toEqual([
			{ text: 'A mill town.\n\nIts mill\nstands by ' },
			{ mention: 'e_wick', name: 'Wick' },
			{ text: ' road.' },
		]);
	});

	it('keeps whatever whitespace it is given tidy, and leaves a tidy description as it is', () => {
		const words = fc.stringMatching(/^[a-z \t\r\n]{0,40}$/);
		const part = fc.oneof(
			words.map((text): DescriptionPart => ({ text })),
			fc.constant<DescriptionPart>({ mention: 'e_wick', name: 'Wick' }),
		);
		fc.assert(
			fc.property(fc.array(part, { maxLength: 6 }), (parts) => {
				const kept = keptDescription(parts);
				for (const each of kept) {
					if (!('text' in each)) continue;
					expect(each.text).not.toMatch(/\r|[ \t]\n|\n{3,}/);
				}
				expect(keptDescription(kept)).toEqual(kept);
				expect(kept.filter((each) => 'mention' in each)).toHaveLength(
					parts.filter((each) => 'mention' in each).length,
				);
			}),
		);
	});

	it('joins runs of text, trims its ends, and keeps a mention by its id and the name it had', () => {
		const { doc, session } = world();
		describeEntity(session, {
			id: 'e_holt',
			description: [
				{ text: '  Upriver ' },
				{ text: 'from ' },
				{ mention: 'e_wick', name: 'Wick' },
				{ text: '. \n' },
			],
		});
		expect(of(doc, 'e_holt')).toEqual([
			{ text: 'Upriver from ' },
			{ mention: 'e_wick', name: 'Wick' },
			{ text: '.' },
		]);
		// Gone, the thing mentioned stands in what mentions it by the name it bore as it went.
		renameEntity(session, { id: 'e_wick', name: 'Wickham' });
		const steps = session.undo.undoStack.length;
		removeEntity(session, 'e_wick');
		expect(of(doc, 'e_holt')?.[1]).toEqual({ mention: 'e_wick', name: 'Wickham' });
		expect(readWorld(doc).entities.map(({ id }) => id)).toEqual(['e_holt']);
		expect(session.undo.undoStack.length).toBe(steps + 1);
		session.undo.undo();
		expect(of(doc, 'e_holt')?.[1]).toEqual({ mention: 'e_wick', name: 'Wick' });
	});

	it('describes the world itself in the same way, apart from its things', () => {
		const { doc, session } = world();
		const steps = session.undo.undoStack.length;
		describeWorld(session, [
			{ text: ' Two towns on a road from ' },
			{ mention: 'e_wick', name: 'Wick' },
		]);
		expect(readWorld(doc).description).toEqual([
			{ text: 'Two towns on a road from ' },
			{ mention: 'e_wick', name: 'Wick' },
		]);
		expect(of(doc, 'e_holt')).toBeUndefined();
		expect(session.undo.undoStack.length).toBe(steps + 1);
		describeWorld(session, [
			{ text: 'Two towns on a road from ' },
			{ mention: 'e_wick', name: 'Wick' },
		]);
		expect(session.undo.undoStack.length).toBe(steps + 1);
		// A thing gone stands in it by the name it bore as it went, as in any description.
		renameEntity(session, { id: 'e_wick', name: 'Wickham' });
		removeEntity(session, 'e_wick');
		expect(readWorld(doc).description?.[1]).toEqual({ mention: 'e_wick', name: 'Wickham' });
		describeWorld(session, [{ text: '  ' }]);
		expect(readWorld(doc).description).toBeUndefined();
		session.undo.undo();
		expect(readWorld(doc).description).toHaveLength(2);
		const long = 'x'.repeat(MAX_DESCRIPTION_LENGTH + 1);
		expect(() => describeWorld(session, [{ text: long }])).toThrow(InvalidCommandError);
	});

	it('refuses a description too long, a mention of no one, and a thing there is not', () => {
		const { session } = world();
		const long = 'x'.repeat(MAX_DESCRIPTION_LENGTH + 1);
		expect(() => describeEntity(session, { id: 'e_holt', description: [{ text: long }] })).toThrow(
			InvalidCommandError,
		);
		expect(() =>
			describeEntity(session, { id: 'e_holt', description: [{ mention: '', name: 'Wick' }] }),
		).toThrow(InvalidCommandError);
		expect(() =>
			describeEntity(session, { id: 'e_none', description: [{ text: 'Hm' }] }),
		).toThrow();
	});

	// Regression: a road taken off the map took its name with it and wrote nothing into what
	// mentioned it, so the mention stood by the name it was first written with.
	it('leaves a road’s name as it went in what mentions it, when the road is taken off the map', () => {
		const { doc, session } = world();
		drawRoute(session, {
			featureId: 'f_road',
			classId: 'road',
			path: Float64Array.from([100_000, 0, 300_000, 0]),
			corridorM: 40_000,
		});
		nameRoute(session, { featureId: 'f_road', entityId: 'e_road', name: 'The Mill Road' });
		describeEntity(session, {
			id: 'e_holt',
			description: [{ text: 'At the end of ' }, { mention: 'e_road', name: 'The Mill Road' }],
		});
		renameEntity(session, { id: 'e_road', name: 'The Old Road' });
		const steps = session.undo.undoStack.length;
		removeRoute(session, 'f_road');
		expect(of(doc, 'e_holt')?.[1]).toEqual({ mention: 'e_road', name: 'The Old Road' });
		expect(session.undo.undoStack.length).toBe(steps + 1);
		session.undo.undo();
		expect(of(doc, 'e_holt')?.[1]).toEqual({ mention: 'e_road', name: 'The Mill Road' });
	});

	it('stays readable and in the form it is kept in through any run of describing, renaming, removing and undoing', () => {
		const IDS = ['e_holt', 'e_wick'] as const;
		const id = fc.constantFrom(...IDS);
		const part = fc.oneof(
			fc.record({ text: fc.string({ maxLength: 12 }) }),
			fc.record({ mention: id, name: fc.string({ minLength: 1, maxLength: 8 }) }),
		);
		const command = fc.oneof(
			fc.record({
				run: fc.constant('describe' as const),
				id,
				description: fc.array(part, { maxLength: 6 }),
			}),
			fc.record({
				run: fc.constant('rename' as const),
				id,
				name: fc.string({ minLength: 1, maxLength: 8 }),
			}),
			fc.record({ run: fc.constant('remove' as const), id }),
			fc.record({ run: fc.constant('undo' as const) }),
			fc.record({ run: fc.constant('redo' as const) }),
		);
		type Step = typeof command extends fc.Arbitrary<infer Run> ? Run : never;
		const apply = (session: Session, step: Step) => {
			try {
				if (step.run === 'describe') describeEntity(session, step);
				else if (step.run === 'rename') renameEntity(session, step);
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
				for (const { description } of entities) {
					if (!description) continue;
					expect(description.length).toBeGreaterThan(0);
					const first = description[0];
					const last = description.at(-1);
					if (first && 'text' in first) expect(first.text).toBe(first.text.trimStart());
					if (last && 'text' in last) expect(last.text).toBe(last.text.trimEnd());
					description.forEach((run, at) => {
						if (!('text' in run)) return;
						expect(run.text.length).toBeGreaterThan(0);
						const before = description[at - 1];
						// Runs of text next to each other are one run.
						expect(before === undefined || 'mention' in before).toBe(true);
					});
				}
				// Describing a thing by what it reads as changes nothing: it is kept in one form.
				const steady = session.undo.undoStack.length;
				for (const { id: named, description } of entities) {
					if (description) describeEntity(session, { id: named, description });
				}
				expect(session.undo.undoStack.length).toBe(steady);
				// Undoing everything the session did leaves nothing named, and so nothing described.
				while (session.undo.canUndo()) session.undo.undo();
				expect(readWorld(doc).entities).toEqual([]);
			}),
		);
	});

	it('reads past a description gone wrong, and keeps what it knows of one a newer app wrote', () => {
		const { doc } = world();
		const holt = entitiesMap(doc).get('e_holt') as Y.Map<unknown>;
		holt.set('description', 'not a list');
		const read = readWorld(doc);
		expect(read.entities.find(({ id }) => id === 'e_holt')?.description).toBeUndefined();
		expect(read.quarantined.map(({ where }) => where)).toContain('entities/e_holt/description');
		holt.set('description', [{ text: 'Fair', mood: 'bright' }]);
		expect(of(doc, 'e_holt')).toEqual([{ text: 'Fair' }]);
	});
});

describe('point features', () => {
	const HOLT = {
		entityId: 'e_holt',
		featureId: 'f_holt',
		kind: 'settlement' as const,
		classId: 'town',
		name: 'Holt',
	};
	const AT = { x: 120_000, y: -40_000 };
	const world = () => {
		const doc = createWorldDoc(WORLD_INIT);
		return { doc, session: createSession(doc, 'user_a') };
	};
	const record = (fields: Record<string, unknown>) => new Y.Map(Object.entries(fields));
	const pos = (doc: Y.Doc, id = HOLT.featureId) =>
		(featuresMap(doc).get(id) as Y.Map<unknown>).get(FEATURE_KEYS.pos) as Uint8Array;

	it('puts a settlement on the map and names it as one undo step, read back where it was put', () => {
		const { doc, session } = world();
		placePoint(session, { ...HOLT, name: '  Holt ', at: AT, anchor: 'course' });
		const { points, entities, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		expect(points).toEqual([
			{ id: HOLT.entityId, kind: 'settlement', classId: 'town', ...AT, anchor: 'course' },
		]);
		expect(entities).toEqual([{ id: HOLT.entityId, type: 'settlement', name: 'Holt', ...AT }]);
		expect(session.undo.undoStack).toHaveLength(1);
		session.undo.undo();
		expect(readWorld(doc)).toMatchObject({ points: [], entities: [], quarantined: [] });
		expect(featuresMap(doc).size).toBe(0);
		expect(entitiesMap(doc).size).toBe(0);
		session.undo.redo();
		expect(readWorld(doc).points).toEqual(points);
	});

	it('keeps it as its name, and a feature of its kind with its class, its point and what it holds on to', () => {
		const { doc, session } = world();
		placePoint(session, { ...HOLT, at: AT, anchor: 'coast' });
		const entity = (entitiesMap(doc).get(HOLT.entityId) as Y.Map<unknown>).toJSON();
		expect(entity).toEqual({
			type: 'settlement',
			name: 'Holt',
			locator: { kind: 'features' },
			label: {},
		});
		const feature = featuresMap(doc).get(HOLT.featureId) as Y.Map<unknown>;
		expect(feature.get(FEATURE_KEYS.kind)).toBe('settlement');
		expect(feature.get(FEATURE_KEYS.class)).toBe('town');
		expect(feature.get(FEATURE_KEYS.entityId)).toBe(HOLT.entityId);
		expect(feature.get(FEATURE_KEYS.anchor)).toEqual({ to: 'coast' });
		expect(feature.get(FEATURE_KEYS.pos)).toBeInstanceOf(Uint8Array);
		// One that holds on to nothing keeps no anchor at all.
		placePoint(session, {
			entityId: 'e_oak',
			featureId: 'f_oak',
			kind: 'site',
			classId: 'landmark',
			name: 'The Old Oak',
			at: { x: 0, y: 0 },
		});
		expect((featuresMap(doc).get('f_oak') as Y.Map<unknown>).has(FEATURE_KEYS.anchor)).toBe(false);
		expect(readWorld(doc).entities.map(({ type, name }) => [type, name])).toEqual([
			['settlement', 'Holt'],
			['site', 'The Old Oak'],
		]);
	});

	it('moves it, on to something else or on to nothing, each move one undo step', () => {
		const { doc, session } = world();
		placePoint(session, { ...HOLT, at: AT, anchor: 'course' });
		const there = { x: -30_000, y: 70_000 };
		movePoint(session, { entityId: HOLT.entityId, at: there, anchor: 'coast' });
		expect(readWorld(doc).points[0]).toMatchObject({ ...there, anchor: 'coast' });
		movePoint(session, { entityId: HOLT.entityId, at: AT });
		expect(readWorld(doc).points[0]).toEqual({
			id: HOLT.entityId,
			kind: 'settlement',
			classId: 'town',
			...AT,
		});
		expect(session.undo.undoStack).toHaveLength(3);
		session.undo.undo();
		expect(readWorld(doc).points[0]).toMatchObject({ ...there, anchor: 'coast' });
		session.undo.undo();
		expect(readWorld(doc).points[0]).toMatchObject({ ...AT, anchor: 'course' });
	});

	it('renames it as any name, and takes it off the map with its name', () => {
		const { doc, session } = world();
		placePoint(session, { ...HOLT, at: AT });
		renameEntity(session, { id: HOLT.entityId, name: 'Holt-on-Wye' });
		expect(readWorld(doc).entities[0]?.name).toBe('Holt-on-Wye');
		removeEntity(session, HOLT.entityId);
		expect(readWorld(doc)).toMatchObject({ points: [], entities: [], quarantined: [] });
		expect(featuresMap(doc).size).toBe(0);
		// One undo brings back the name and the place together.
		session.undo.undo();
		const { points, entities, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		expect(points.map(({ id }) => id)).toEqual([HOLT.entityId]);
		expect(entities.map(({ name }) => name)).toEqual(['Holt-on-Wye']);
	});

	it('is no name to point elsewhere by a seed, and none to put a label for', () => {
		const { doc, session } = world();
		placePoint(session, { ...HOLT, at: AT });
		expect(() => moveSeed(session, { id: HOLT.entityId, seed: AT })).toThrow(InvalidCommandError);
		expect(() => setLabelPlacement(session, { id: HOLT.entityId, at: AT })).toThrow(
			InvalidCommandError,
		);
		expect(readWorld(doc).points[0]).toMatchObject(AT);
	});

	it('rejects what is no point feature to put or to move, and leaves the document alone', () => {
		const { doc, session } = world();
		placePoint(session, { ...HOLT, at: AT });
		const before = Y.encodeStateAsUpdate(doc);
		const { width, quantum } = readMeta(doc).surface;
		const beyond = { x: (width / 2) * quantum + quantum, y: 0 };
		const bad: (() => void)[] = [
			() => placePoint(session, { ...HOLT, featureId: 'f_other', at: AT }),
			() => placePoint(session, { ...HOLT, entityId: 'e_other', at: AT }),
			() => placePoint(session, { ...HOLT, entityId: '', featureId: 'f_x', at: AT }),
			() => placePoint(session, { ...HOLT, entityId: 'e_x', featureId: 'f_x', name: '  ', at: AT }),
			() =>
				placePoint(session, { ...HOLT, entityId: 'e_x', featureId: 'f_x', classId: '', at: AT }),
			() => placePoint(session, { ...HOLT, entityId: 'e_x', featureId: 'f_x', at: beyond }),
			() =>
				placePoint(session, {
					...HOLT,
					entityId: 'e_x',
					featureId: 'f_x',
					at: AT,
					kind: 'zone' as never,
				}),
			() =>
				placePoint(session, {
					...HOLT,
					entityId: 'e_x',
					featureId: 'f_x',
					at: AT,
					anchor: 'road' as never,
				}),
			() => movePoint(session, { entityId: 'e_nowhere', at: AT }),
			() => movePoint(session, { entityId: HOLT.entityId, at: beyond }),
			() => movePoint(session, { entityId: HOLT.entityId, at: AT, anchor: 'road' as never }),
		];
		for (const run of bad) expect(run).toThrow(InvalidCommandError);
		expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
	});

	it('quarantines one with no name, a name with no feature, a second for one name and a broken point, and reads the rest', () => {
		const { doc, session } = world();
		placePoint(session, { ...HOLT, at: AT });
		const point = pos(doc);
		doc.transact(() => {
			// A feature whose name is gone, and one whose name is another kind's.
			featuresMap(doc).set(
				'f_orphan',
				record({ kind: 'settlement', class: 'town', entityId: 'e_gone', pos: point }),
			);
			entitiesMap(doc).set(
				'e_site',
				record({ type: 'site', name: 'The Stones', locator: { kind: 'features' } }),
			);
			featuresMap(doc).set(
				'f_wrong_kind',
				record({ kind: 'settlement', class: 'town', entityId: 'e_site', pos: point }),
			);
			// A second feature for a name that has one.
			featuresMap(doc).set(
				'f_twin',
				record({ kind: 'settlement', class: 'city', entityId: HOLT.entityId, pos: point }),
			);
			// A name with a feature whose point cannot be read.
			entitiesMap(doc).set(
				'e_lost',
				record({ type: 'settlement', name: 'Lost', locator: { kind: 'features' } }),
			);
			featuresMap(doc).set(
				'f_lost',
				record({ kind: 'settlement', class: 'town', entityId: 'e_lost', pos: new Uint8Array([9]) }),
			);
			// A name found another way than by its feature.
			entitiesMap(doc).set(
				'e_seeded',
				record({ type: 'settlement', name: 'Astray', locator: { kind: 'territory' } }),
			);
		});
		const { points, entities, quarantined } = readWorld(doc);
		expect(points.map(({ id }) => id)).toEqual([HOLT.entityId]);
		expect(entities.map(({ name }) => name)).toEqual(['Holt']);
		expect(quarantined.map(({ where }) => where).sort()).toEqual([
			'entities/e_lost',
			'entities/e_seeded',
			'entities/e_site',
			'features/f_lost',
			'features/f_orphan',
			'features/f_twin',
			'features/f_wrong_kind',
		]);
	});

	it('reads an anchor gone wrong, or to something a newer app knows, as holding on to nothing', () => {
		const { doc, session } = world();
		placePoint(session, { ...HOLT, at: AT, anchor: 'course' });
		const feature = featuresMap(doc).get(HOLT.featureId) as Y.Map<unknown>;
		feature.set(FEATURE_KEYS.anchor, 'the river');
		expect(readWorld(doc)).toMatchObject({
			points: [{ id: HOLT.entityId, ...AT }],
			quarantined: [{ where: `features/${HOLT.featureId}/anchor` }],
		});
		expect(readWorld(doc).points[0]).not.toHaveProperty('anchor');
		feature.set(FEATURE_KEYS.anchor, { to: 'feature', featureId: 'f_road' });
		expect(readWorld(doc).quarantined).toEqual([]);
		expect(readWorld(doc).points[0]).not.toHaveProperty('anchor');
		// What it holds on to is kept for the app that knows it.
		expect(feature.get(FEATURE_KEYS.anchor)).toEqual({ to: 'feature', featureId: 'f_road' });
	});

	it('keeps a move one client makes and a name another gives at once', () => {
		const { doc, session } = world();
		placePoint(session, { ...HOLT, at: AT });
		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		renameEntity(session, { id: HOLT.entityId, name: 'Holt-on-Wye' });
		const there = { x: 10_000, y: 20_000 };
		movePoint(createSession(other, 'user_b'), {
			entityId: HOLT.entityId,
			at: there,
			anchor: 'coast',
		});
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
		for (const replica of [doc, other]) {
			const { points, entities, quarantined } = readWorld(replica);
			expect(quarantined).toEqual([]);
			expect(entities.map(({ name }) => name)).toEqual(['Holt-on-Wye']);
			expect(points[0]).toMatchObject({ ...there, anchor: 'coast' });
		}
	});

	it('is gone for both when one client removes it while another moves it', () => {
		const { doc, session } = world();
		placePoint(session, { ...HOLT, at: AT });
		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		removeEntity(session, HOLT.entityId);
		movePoint(createSession(other, 'user_b'), { entityId: HOLT.entityId, at: { x: 0, y: 0 } });
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
		for (const replica of [doc, other]) {
			expect(readWorld(replica)).toMatchObject({ points: [], entities: [], quarantined: [] });
		}
	});

	it('undoes only its own author’s places and moves', () => {
		const { doc, session } = world();
		const other = createSession(doc, 'user_b');
		placePoint(session, { ...HOLT, at: AT });
		movePoint(other, { entityId: HOLT.entityId, at: { x: 0, y: 0 } });
		placePoint(other, {
			entityId: 'e_other',
			featureId: 'f_other',
			kind: 'settlement',
			classId: 'village',
			name: 'Elsewhere',
			at: { x: 5_000, y: 5_000 },
		});
		other.undo.undo();
		expect(readWorld(doc).entities.map(({ name }) => name)).toEqual(['Holt']);
		other.undo.undo();
		expect(readWorld(doc).points[0]).toMatchObject(AT);
		expect(other.undo.canUndo()).toBe(false);
	});

	it('stays readable through any run of putting, moving, renaming, removing and undoing', () => {
		const IDS = ['a', 'b', 'c'] as const;
		const id = fc.constantFrom(...IDS);
		const coordinate = fc.integer({ min: -1_000, max: 1_000 }).map((units) => units * QUANTUM_M);
		const anchor = fc.constantFrom(undefined, 'course' as const, 'coast' as const);
		const command = fc.oneof(
			fc.record({
				run: fc.constant('put' as const),
				id,
				x: coordinate,
				y: coordinate,
				anchor,
				kind: fc.constantFrom('settlement' as const, 'site' as const),
			}),
			fc.record({ run: fc.constant('move' as const), id, x: coordinate, y: coordinate, anchor }),
			fc.record({
				run: fc.constant('rename' as const),
				id,
				name: fc.string({ minLength: 1, maxLength: 12 }),
			}),
			fc.record({ run: fc.constant('remove' as const), id }),
			fc.record({ run: fc.constant('undo' as const) }),
			fc.record({ run: fc.constant('redo' as const) }),
		);
		type Step = typeof command extends fc.Arbitrary<infer Run> ? Run : never;
		const apply = (session: Session, step: Step) => {
			try {
				if (step.run === 'put') {
					placePoint(session, {
						entityId: `e_${step.id}`,
						featureId: `f_${step.id}`,
						kind: step.kind,
						classId: 'town',
						name: step.id,
						at: step,
						...(step.anchor ? { anchor: step.anchor } : {}),
					});
				} else if (step.run === 'move') {
					movePoint(session, {
						entityId: `e_${step.id}`,
						at: step,
						...(step.anchor ? { anchor: step.anchor } : {}),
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
				const { points, entities, quarantined } = readWorld(doc);
				expect(quarantined).toEqual([]);
				// A name and its place come and go together.
				const named = IDS.filter((candidate) => entitiesMap(doc).has(`e_${candidate}`));
				expect(IDS.filter((candidate) => featuresMap(doc).has(`f_${candidate}`))).toEqual(named);
				expect(entities.map((entity) => entity.id)).toEqual(named.map((name) => `e_${name}`));
				expect(points.map((point) => point.id)).toEqual(named.map((name) => `e_${name}`));
				for (const point of points) {
					expect(entities.find((entity) => entity.id === point.id)).toMatchObject({
						type: point.kind,
						x: point.x,
						y: point.y,
					});
				}
				while (session.undo.canUndo()) session.undo.undo();
				expect(readWorld(doc)).toMatchObject({ points: [], entities: [], quarantined: [] });
			}),
		);
	});
});

describe('routes', () => {
	const HOLT = {
		entityId: 'e_holt',
		featureId: 'f_holt',
		kind: 'settlement' as const,
		classId: 'town',
		name: 'Holt',
		at: { x: -100_000, y: 20_000 },
	};
	const SEAT = {
		entityId: 'e_seat',
		featureId: 'f_seat',
		kind: 'settlement' as const,
		classId: 'capital',
		name: 'Seat',
		at: { x: 150_000, y: -30_000 },
	};
	/** A stroke from one town to the other by way of a bend, its points on whole coordinate units. */
	const PATH = Float64Array.from([HOLT.at.x, HOLT.at.y, 20_000, 60_000, SEAT.at.x, SEAT.at.y]);
	const ROAD = { featureId: 'f_road', classId: 'road', path: PATH, corridorM: 40_000 };
	const world = () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		placePoint(session, HOLT);
		placePoint(session, SEAT);
		return { doc, session };
	};
	const FROM_HOLT = { point: HOLT.entityId };
	const TO_SEAT = { point: SEAT.entityId };
	/** A stroke from open country to the middle of the road: a branch drawn to it. */
	const BRANCH = {
		featureId: 'f_branch',
		classId: 'trail',
		path: Float64Array.from([0, -200_000, 20_000, 60_000]),
		corridorM: 40_000,
	};
	const record = (fields: Record<string, unknown>) => new Y.Map(Object.entries(fields));
	const featureOf = (doc: Y.Doc, id = ROAD.featureId) => featuresMap(doc).get(id) as Y.Map<unknown>;

	it('sets the points its way must pass as one undo step, read back in order, and takes them off', () => {
		const { doc, session } = world();
		drawRoute(session, ROAD);
		const steps = session.undo.undoStack.length;
		const BENDS = Float64Array.from([-40_000, 90_000, 60_000, 110_000]);
		setRouteBends(session, { featureId: ROAD.featureId, vias: BENDS });
		const [bent] = readWorld(doc).routes;
		expect(bent?.vias).toEqual(BENDS);
		expect(session.undo.undoStack).toHaveLength(steps + 1);
		// The same points again change nothing, and are no step to undo.
		setRouteBends(session, { featureId: ROAD.featureId, vias: Float64Array.from(BENDS) });
		expect(session.undo.undoStack).toHaveLength(steps + 1);
		setRouteBends(session, { featureId: ROAD.featureId, vias: new Float64Array() });
		expect(readWorld(doc).routes[0]?.vias).toBeUndefined();
		expect(featureOf(doc).has(FEATURE_KEYS.vias)).toBe(false);
		session.undo.undo();
		expect(readWorld(doc).routes[0]?.vias).toEqual(BENDS);
		session.undo.undo();
		expect(readWorld(doc).routes[0]?.vias).toBeUndefined();
	});

	it('changes a road into a trail as one undo step, its stroke, bends, ends and name as they were', () => {
		const { doc, session } = world();
		drawRoute(session, { ...ROAD, from: FROM_HOLT, to: TO_SEAT });
		setRouteBends(session, { featureId: ROAD.featureId, vias: Float64Array.from([0, 90_000]) });
		nameRoute(session, { featureId: ROAD.featureId, entityId: 'e_way', name: 'Kings Way' });
		const [before] = readWorld(doc).routes;
		const steps = session.undo.undoStack.length;
		setRouteClass(session, { featureId: ROAD.featureId, classId: 'trail' });
		expect(readWorld(doc).routes).toEqual([{ ...before, classId: 'trail' }]);
		expect(session.undo.undoStack).toHaveLength(steps + 1);
		// A trail made a trail is no step to undo.
		setRouteClass(session, { featureId: ROAD.featureId, classId: 'trail' });
		expect(session.undo.undoStack).toHaveLength(steps + 1);
		session.undo.undo();
		expect(readWorld(doc).routes).toEqual([before]);
		expect(() => setRouteClass(session, { featureId: HOLT.featureId, classId: 'trail' })).toThrow(
			InvalidCommandError,
		);
		expect(() => setRouteClass(session, { featureId: ROAD.featureId, classId: '' })).toThrow(
			InvalidCommandError,
		);
	});

	it('refuses bends for what is no route, past the most a route has, or beyond the world', () => {
		const { session } = world();
		drawRoute(session, ROAD);
		const one = Float64Array.from([0, 0]);
		expect(() => setRouteBends(session, { featureId: HOLT.featureId, vias: one })).toThrow(
			InvalidCommandError,
		);
		expect(() =>
			setRouteBends(session, {
				featureId: ROAD.featureId,
				vias: new Float64Array((MAX_ROUTE_BENDS + 1) * 2),
			}),
		).toThrow(InvalidCommandError);
		expect(() =>
			setRouteBends(session, {
				featureId: ROAD.featureId,
				vias: Float64Array.from([10_000_000, 0]),
			}),
		).toThrow(InvalidCommandError);
	});

	it('keeps a bend dragged in one session and a name given in another: each is a key of its own', () => {
		const { doc, session } = world();
		drawRoute(session, ROAD);
		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		const elsewhere = createSession(other, 'user_b');
		setRouteBends(session, { featureId: ROAD.featureId, vias: Float64Array.from([0, 90_000]) });
		nameRoute(elsewhere, { featureId: ROAD.featureId, entityId: 'e_long', name: 'The Long Road' });
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		for (const merged of [doc, other]) {
			const [road] = readWorld(merged).routes;
			expect(road?.vias).toEqual(Float64Array.from([0, 90_000]));
			expect(road?.entityId).toBe('e_long');
		}
	});

	it('reads a road whose bends cannot be read as one with none, and quarantines them alone', () => {
		const { doc, session } = world();
		drawRoute(session, ROAD);
		featureOf(doc).set(FEATURE_KEYS.vias, 'not a path');
		const { routes, quarantined } = readWorld(doc);
		expect(routes).toHaveLength(1);
		expect(routes[0]?.vias).toBeUndefined();
		expect(quarantined.map(({ where }) => where)).toEqual([`features/${ROAD.featureId}/vias`]);
	});

	it('draws a route as one undo step, read back as it was drawn', () => {
		const { doc, session } = world();
		const steps = session.undo.undoStack.length;
		drawRoute(session, ROAD);
		const { routes, entities, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		expect(routes).toEqual([{ id: 'f_road', classId: 'road', path: PATH, corridorM: 40_000 }]);
		// A route needs no name: nothing is named by it.
		expect(entities.map(({ name }) => name)).toEqual(['Holt', 'Seat']);
		expect(session.undo.undoStack).toHaveLength(steps + 1);
		session.undo.undo();
		expect(readWorld(doc).routes).toEqual([]);
		expect(featuresMap(doc).has(ROAD.featureId)).toBe(false);
		session.undo.redo();
		expect(readWorld(doc).routes).toEqual(routes);
	});

	it('keeps it as a feature of its kind with its class and its stroke, and its ends by the features they hold on to', () => {
		const { doc, session } = world();
		drawRoute(session, { ...ROAD, from: FROM_HOLT, to: TO_SEAT });
		const feature = featureOf(doc);
		expect(feature.get(FEATURE_KEYS.kind)).toBe('route');
		expect(feature.get(FEATURE_KEYS.class)).toBe('road');
		expect(feature.has(FEATURE_KEYS.entityId)).toBe(false);
		const path = feature.get(FEATURE_KEYS.path) as { points: Uint8Array; corridor: number };
		expect(path.points).toBeInstanceOf(Uint8Array);
		expect(path.corridor).toBe(40_000 / QUANTUM_M);
		expect(feature.get(FEATURE_KEYS.start)).toEqual({ to: 'feature', featureId: HOLT.featureId });
		expect(feature.get(FEATURE_KEYS.end)).toEqual({ to: 'feature', featureId: SEAT.featureId });
		expect(readWorld(doc).routes[0]).toMatchObject({ from: FROM_HOLT, to: TO_SEAT });
		// One drawn from open country keeps no anchor for that end.
		drawRoute(session, { ...ROAD, featureId: 'f_trail', classId: 'trail', to: TO_SEAT });
		expect(featureOf(doc, 'f_trail').has(FEATURE_KEYS.start)).toBe(false);
		expect(readWorld(doc).routes.map(({ id, from, to }) => [id, from, to])).toEqual([
			['f_road', FROM_HOLT, TO_SEAT],
			['f_trail', undefined, TO_SEAT],
		]);
	});

	it('keeps an end drawn to another route by that route’s feature, and reads it back as that route', () => {
		const { doc, session } = world();
		drawRoute(session, ROAD);
		const steps = session.undo.undoStack.length;
		drawRoute(session, { ...BRANCH, to: { route: ROAD.featureId } });
		expect(session.undo.undoStack).toHaveLength(steps + 1);
		const branch = featureOf(doc, BRANCH.featureId);
		expect(branch.get(FEATURE_KEYS.end)).toEqual({ to: 'feature', featureId: ROAD.featureId });
		expect(branch.has(FEATURE_KEYS.start)).toBe(false);
		const { routes, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		expect(routes.map(({ id, from, to }) => [id, from, to])).toEqual([
			['f_branch', undefined, { route: ROAD.featureId }],
			['f_road', undefined, undefined],
		]);
		// Both its ends may lie on one route: a way off it and back.
		drawRoute(session, {
			...BRANCH,
			featureId: 'f_loop',
			from: { route: ROAD.featureId },
			to: { route: ROAD.featureId },
		});
		expect(readWorld(doc).routes.find(({ id }) => id === 'f_loop')).toMatchObject({
			from: { route: ROAD.featureId },
			to: { route: ROAD.featureId },
		});
	});

	it('lets an end go when the route it was drawn to is taken off the map, and takes it up again when that is back', () => {
		const { doc, session } = world();
		drawRoute(session, ROAD);
		drawRoute(session, { ...BRANCH, to: { route: ROAD.featureId } });
		removeRoute(session, ROAD.featureId);
		const { routes, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		expect(routes.map(({ id }) => id)).toEqual([BRANCH.featureId]);
		expect(routes[0]).not.toHaveProperty('to');
		// The stroke still ends where it was drawn to, and the anchor is kept for the road's return.
		expect(routes[0]?.path).toEqual(BRANCH.path);
		session.undo.undo();
		expect(readWorld(doc).routes.find(({ id }) => id === BRANCH.featureId)).toMatchObject({
			to: { route: ROAD.featureId },
		});
	});

	it('lets an end go when its settlement is taken off the map, and takes it up again when the settlement is back', () => {
		const { doc, session } = world();
		drawRoute(session, { ...ROAD, from: FROM_HOLT, to: TO_SEAT });
		removeEntity(session, SEAT.entityId);
		const { routes, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		expect(routes[0]).toMatchObject({ from: FROM_HOLT });
		expect(routes[0]).not.toHaveProperty('to');
		// The stroke still ends where it was drawn to, and the anchor is kept for the town's return.
		expect(routes[0]?.path).toEqual(PATH);
		session.undo.undo();
		expect(readWorld(doc).routes[0]).toMatchObject({ from: FROM_HOLT, to: TO_SEAT });
	});

	it('takes a route off the map as one undo step', () => {
		const { doc, session } = world();
		drawRoute(session, ROAD);
		removeRoute(session, ROAD.featureId);
		expect(readWorld(doc)).toMatchObject({ routes: [], quarantined: [] });
		session.undo.undo();
		expect(readWorld(doc).routes.map(({ id }) => id)).toEqual([ROAD.featureId]);
	});

	it('rejects what is no route to draw or to remove, and leaves the document alone', () => {
		const { doc, session } = world();
		drawRoute(session, ROAD);
		const before = Y.encodeStateAsUpdate(doc);
		const { width, quantum } = readMeta(doc).surface;
		const beyond = (width / 2) * quantum + quantum;
		const other = { ...ROAD, featureId: 'f_other' };
		const bad: (() => void)[] = [
			() => drawRoute(session, ROAD),
			() => drawRoute(session, { ...other, featureId: '' }),
			() => drawRoute(session, { ...other, featureId: HOLT.featureId }),
			() => drawRoute(session, { ...other, classId: '' }),
			() => drawRoute(session, { ...other, path: Float64Array.of(0, 0) }),
			() => drawRoute(session, { ...other, path: Float64Array.of(0, 0, 10) }),
			() => drawRoute(session, { ...other, path: new Float64Array((MAX_PATH_POINTS + 1) * 2) }),
			() => drawRoute(session, { ...other, path: Float64Array.of(0, 0, Number.NaN, 0) }),
			() => drawRoute(session, { ...other, path: Float64Array.of(0, 0, beyond, 0) }),
			() => drawRoute(session, { ...other, corridorM: -1 }),
			() => drawRoute(session, { ...other, corridorM: Number.POSITIVE_INFINITY }),
			() => drawRoute(session, { ...other, from: { point: 'e_nowhere' } }),
			() => drawRoute(session, { ...other, to: { point: 'e_nowhere' } }),
			() => drawRoute(session, { ...other, to: { route: 'f_nowhere' } }),
			// A settlement's feature is no route to draw to, and a route cannot be drawn to itself.
			() => drawRoute(session, { ...other, to: { route: HOLT.featureId } }),
			() => drawRoute(session, { ...other, from: { route: other.featureId } }),
			// A route runs from one place to another: not from a point back to it, nor from a town to itself.
			() => drawRoute(session, { ...other, path: Float64Array.of(0, 0, 4_000, 0, 0, 0) }),
			() => drawRoute(session, { ...other, path: Float64Array.of(0, 0, QUANTUM_M / 4, 0) }),
			() => drawRoute(session, { ...other, from: FROM_HOLT, to: FROM_HOLT }),
			() => removeRoute(session, 'f_nowhere'),
			// A settlement's feature is no route to remove.
			() => removeRoute(session, HOLT.featureId),
		];
		for (const run of bad) expect(run).toThrow(InvalidCommandError);
		expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
	});

	it('quarantines a route whose record or stroke is broken, and reads the rest', () => {
		const { doc, session } = world();
		drawRoute(session, ROAD);
		const { points } = featureOf(doc).get(FEATURE_KEYS.path) as { points: Uint8Array };
		const pos = featureOf(doc, HOLT.featureId).get(FEATURE_KEYS.pos) as Uint8Array;
		doc.transact(() => {
			const features = featuresMap(doc);
			features.set('f_no_stroke', record({ kind: 'route', class: 'road' }));
			features.set('f_no_class', record({ kind: 'route', path: { points, corridor: 0 } }));
			features.set(
				'f_torn',
				record({
					kind: 'route',
					class: 'road',
					path: { points: new Uint8Array([9]), corridor: 0 },
				}),
			);
			// A stroke of one point, and one whose corridor is no distance.
			features.set(
				'f_point',
				record({ kind: 'route', class: 'road', path: { points: pos, corridor: 0 } }),
			);
			features.set(
				'f_narrow',
				record({ kind: 'route', class: 'road', path: { points, corridor: -4 } }),
			);
		});
		const { routes, quarantined } = readWorld(doc);
		expect(routes.map(({ id }) => id)).toEqual([ROAD.featureId]);
		expect(quarantined.map(({ where }) => where).sort()).toEqual([
			'features/f_narrow',
			'features/f_no_class',
			'features/f_no_stroke',
			'features/f_point',
			'features/f_torn',
		]);
	});

	it('reads an end gone wrong, or held on to something a newer app knows, as the end of the stroke', () => {
		const { doc, session } = world();
		drawRoute(session, { ...ROAD, from: FROM_HOLT, to: TO_SEAT });
		const feature = featureOf(doc);
		feature.set(FEATURE_KEYS.start, 'the town');
		expect(readWorld(doc)).toMatchObject({
			routes: [{ id: ROAD.featureId, to: TO_SEAT }],
			quarantined: [{ where: `features/${ROAD.featureId}/start` }],
		});
		expect(readWorld(doc).routes[0]).not.toHaveProperty('from');
		// An end on a crossroads a newer app made is passed by, and kept for that app; so is one
		// that holds on to its own route, which no command writes.
		feature.set(FEATURE_KEYS.start, { to: 'junction', at: 3 });
		feature.set(FEATURE_KEYS.end, { to: 'feature', featureId: ROAD.featureId });
		const { routes, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		expect(routes[0]).not.toHaveProperty('from');
		expect(routes[0]).not.toHaveProperty('to');
		expect(feature.get(FEATURE_KEYS.start)).toEqual({ to: 'junction', at: 3 });
	});

	it('names a road by an entity of its own, as one undo step, read back under that name', () => {
		const { doc, session } = world();
		drawRoute(session, ROAD);
		const steps = session.undo.undoStack.length;
		nameRoute(session, {
			featureId: ROAD.featureId,
			entityId: 'e_kings',
			name: " The King's Road ",
		});
		expect(session.undo.undoStack.length).toBe(steps + 1);
		const { routes, entities, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		expect(routes).toMatchObject([{ id: ROAD.featureId, entityId: 'e_kings' }]);
		// It holds on at the middle of its stroke until a scene says where its name stands.
		expect(entities.find(({ id }) => id === 'e_kings')).toEqual({
			id: 'e_kings',
			type: 'route',
			name: "The King's Road",
			x: (HOLT.at.x + SEAT.at.x) / 2,
			y: (SEAT.at.y + 60_000) / 2,
		});
		session.undo.undo();
		const undone = readWorld(doc);
		expect(undone.routes[0]).not.toHaveProperty('entityId');
		expect(undone.entities.map(({ id }) => id)).not.toContain('e_kings');
		expect(undone.quarantined).toEqual([]);
	});

	it('renames a road by its name, and takes the name off leaving the road as it was drawn', () => {
		const { doc, session } = world();
		drawRoute(session, ROAD);
		nameRoute(session, { featureId: ROAD.featureId, entityId: 'e_kings', name: "The King's Road" });
		renameEntity(session, { id: 'e_kings', name: 'Old Road' });
		expect(readWorld(doc).entities.find(({ id }) => id === 'e_kings')?.name).toBe('Old Road');
		removeEntity(session, 'e_kings');
		const { routes, entities, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		expect(routes).toEqual([
			{ id: ROAD.featureId, classId: 'road', path: PATH, corridorM: 40_000 },
		]);
		expect(entities.map(({ id }) => id)).not.toContain('e_kings');
		// The road can be named again.
		nameRoute(session, { featureId: ROAD.featureId, entityId: 'e_east', name: 'East Road' });
		expect(readWorld(doc).routes[0]?.entityId).toBe('e_east');
	});

	it('takes a road’s name with it when the road is removed, and brings both back on undo', () => {
		const { doc, session } = world();
		drawRoute(session, ROAD);
		nameRoute(session, { featureId: ROAD.featureId, entityId: 'e_kings', name: "The King's Road" });
		removeRoute(session, ROAD.featureId);
		expect(readWorld(doc)).toMatchObject({ routes: [], quarantined: [] });
		expect(entitiesMap(doc).has('e_kings')).toBe(false);
		session.undo.undo();
		expect(readWorld(doc)).toMatchObject({
			routes: [{ id: ROAD.featureId, entityId: 'e_kings' }],
			quarantined: [],
		});
	});

	it('refuses to name what is no road, a road that has a name, or by a name or id that cannot be', () => {
		const { doc, session } = world();
		drawRoute(session, ROAD);
		nameRoute(session, { featureId: ROAD.featureId, entityId: 'e_kings', name: "The King's Road" });
		const before = Y.encodeStateAsUpdate(doc);
		const bad = [
			() => nameRoute(session, { featureId: 'f_nowhere', entityId: 'e_new', name: 'A' }),
			() => nameRoute(session, { featureId: HOLT.featureId, entityId: 'e_new', name: 'A' }),
			() => nameRoute(session, { featureId: ROAD.featureId, entityId: 'e_new', name: 'A' }),
			() => nameRoute(session, { featureId: ROAD.featureId, entityId: HOLT.entityId, name: 'A' }),
			() => nameRoute(session, { featureId: ROAD.featureId, entityId: '', name: 'A' }),
		];
		drawRoute(session, { ...BRANCH });
		const afterBranch = Y.encodeStateAsUpdate(doc);
		for (const run of bad) expect(run).toThrow(InvalidCommandError);
		expect(() =>
			nameRoute(session, { featureId: BRANCH.featureId, entityId: 'e_new', name: '   ' }),
		).toThrow(InvalidCommandError);
		expect(Y.encodeStateAsUpdate(doc)).toEqual(afterBranch);
		expect(before).not.toEqual(afterBranch);
	});

	it('reads a road’s name gone wrong as no name, and quarantines a name no road holds', () => {
		const { doc, session } = world();
		drawRoute(session, ROAD);
		drawRoute(session, { ...BRANCH });
		nameRoute(session, { featureId: ROAD.featureId, entityId: 'e_kings', name: "The King's Road" });
		const branch = featureOf(doc, BRANCH.featureId);
		// A second road on one name: the first read, by id, keeps it.
		branch.set(FEATURE_KEYS.entityId, 'e_kings');
		const twice = readWorld(doc);
		expect(twice.routes).toMatchObject([
			{ id: BRANCH.featureId, entityId: 'e_kings' },
			{ id: ROAD.featureId },
		]);
		expect(twice.routes[1]).not.toHaveProperty('entityId');
		expect(twice.quarantined).toEqual([
			{ where: `features/${ROAD.featureId}/entityId`, reason: 'A second route for one name' },
		]);
		branch.set(FEATURE_KEYS.entityId, 7);
		branch.set(FEATURE_KEYS.entityId, 'e_nowhere');
		const gone = readWorld(doc);
		expect(gone.routes[0]).not.toHaveProperty('entityId');
		expect(gone.quarantined).toEqual([
			{
				where: `features/${BRANCH.featureId}/entityId`,
				reason: "A route's name that is not there",
			},
		]);
		branch.set(FEATURE_KEYS.entityId, 7);
		expect(readWorld(doc).quarantined).toEqual([
			{ where: `features/${BRANCH.featureId}/entityId`, reason: 'Expected the id of a name' },
		]);
		branch.delete(FEATURE_KEYS.entityId);
		// The road's own name, held by no road once its link is gone; and one found by a seed.
		featureOf(doc).delete(FEATURE_KEYS.entityId);
		doc.transact(() => {
			entitiesMap(doc).set(
				'e_seeded',
				new Y.Map<unknown>(
					Object.entries({
						type: 'route',
						name: 'Seeded',
						locator: { kind: 'course', seed: new Uint8Array() },
					}),
				),
			);
		});
		const { quarantined, entities } = readWorld(doc);
		expect(quarantined.map(({ where }) => where).sort()).toEqual([
			'entities/e_kings',
			'entities/e_seeded',
		]);
		expect(entities.map(({ id }) => id)).not.toContain('e_kings');
	});

	it('keeps the routes two clients draw at once, and is rid of one for both when either removes it', () => {
		const { doc, session } = world();
		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		const theirs = createSession(other, 'user_b');
		drawRoute(session, ROAD);
		drawRoute(theirs, { ...ROAD, featureId: 'f_trail', classId: 'trail', from: FROM_HOLT });
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
		for (const replica of [doc, other]) {
			expect(readWorld(replica).routes.map(({ id }) => id)).toEqual(['f_road', 'f_trail']);
		}
		removeRoute(theirs, ROAD.featureId);
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
		for (const replica of [doc, other]) {
			expect(readWorld(replica)).toMatchObject({ routes: [{ id: 'f_trail' }], quarantined: [] });
		}
	});

	it('undoes only its own author’s routes', () => {
		const { doc, session } = world();
		const other = createSession(doc, 'user_b');
		drawRoute(other, ROAD);
		drawRoute(session, { ...ROAD, featureId: 'f_trail', classId: 'trail' });
		other.undo.undo();
		expect(readWorld(doc).routes.map(({ id }) => id)).toEqual(['f_trail']);
		expect(other.undo.canUndo()).toBe(false);
	});

	it('stays readable through any run of drawing, removing, taking settlements away and undoing', () => {
		const IDS = ['a', 'b', 'c'] as const;
		const id = fc.constantFrom(...IDS);
		const town = fc.constantFrom(undefined, HOLT.entityId, SEAT.entityId);
		/** What an end is drawn from or to: nothing, a town, or one of the routes, there or not. */
		const end = fc.oneof(
			fc.constant(undefined),
			fc.constantFrom(FROM_HOLT, TO_SEAT),
			id.map((route) => ({ route: `f_${route}` })),
		);
		const coordinate = fc.integer({ min: -1_000, max: 1_000 }).map((units) => units * QUANTUM_M);
		const command = fc.oneof(
			fc.record({
				run: fc.constant('draw' as const),
				id,
				path: fc.array(coordinate, { minLength: 4, maxLength: 12 }),
				from: end,
				to: end,
			}),
			fc.record({ run: fc.constant('remove' as const), id }),
			fc.record({ run: fc.constant('name' as const), id, as: id }),
			fc.record({ run: fc.constant('unname' as const), as: id }),
			fc.record({ run: fc.constant('raze' as const), town }),
			fc.record({ run: fc.constant('undo' as const) }),
			fc.record({ run: fc.constant('redo' as const) }),
		);
		type Step = typeof command extends fc.Arbitrary<infer Run> ? Run : never;
		const apply = (session: Session, step: Step) => {
			try {
				if (step.run === 'draw') {
					drawRoute(session, {
						featureId: `f_${step.id}`,
						classId: 'road',
						path: Float64Array.from(step.path.slice(0, step.path.length - (step.path.length % 2))),
						corridorM: 20_000,
						...(step.from ? { from: step.from } : {}),
						...(step.to ? { to: step.to } : {}),
					});
				} else if (step.run === 'remove') removeRoute(session, `f_${step.id}`);
				else if (step.run === 'name') {
					nameRoute(session, {
						featureId: `f_${step.id}`,
						entityId: `e_road_${step.as}`,
						name: `Road ${step.as}`,
					});
				} else if (step.run === 'unname') removeEntity(session, `e_road_${step.as}`);
				else if (step.run === 'raze') removeEntity(session, step.town ?? 'e_nowhere');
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
				const { routes, points, entities, quarantined } = readWorld(doc);
				expect(quarantined).toEqual([]);
				// Every road's name is held by one road, and every road's link is to its own name.
				const roadNames = entities.filter(({ type }) => type === 'route').map(({ id }) => id);
				const held = routes.flatMap(({ entityId }) => (entityId ? [entityId] : []));
				expect(held.toSorted()).toEqual(roadNames.toSorted());
				const drawn = IDS.filter((candidate) => featuresMap(doc).has(`f_${candidate}`));
				expect(routes.map((route) => route.id)).toEqual(drawn.map((name) => `f_${name}`));
				// An end is read only where what it holds on to is there: a settlement that
				// still stands, or another route that was read.
				const standing = new Set(points.map((point) => point.id));
				const read = new Set(routes.map((route) => route.id));
				for (const { id: own, from, to } of routes) {
					for (const held of [from, to]) {
						if (held === undefined) continue;
						if ('point' in held) expect(standing.has(held.point)).toBe(true);
						else expect(held.route !== own && read.has(held.route)).toBe(true);
					}
				}
			}),
		);
	});
});

describe('labels', () => {
	const AT = { x: 120_000, y: -40_000 };
	const HOLT = {
		entityId: 'e_holt',
		featureId: 'f_holt',
		kind: 'settlement' as const,
		classId: 'town',
		name: 'Holt',
		at: AT,
	};
	const SEA = { x: -200_000, y: 0 };
	const world = () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		placePoint(session, HOLT);
		nameThing(session, { id: 'e_esk', type: 'watercourse', name: 'Esk', seed: { x: 0, y: 0 } });
		nameThing(session, { id: 'e_wends', type: 'water-body', name: 'Wends', seed: SEA });
		nameThing(session, { id: 'e_fells', type: 'relief', name: 'Fells', seed: AT });
		drawRoute(session, {
			featureId: 'f_road',
			classId: 'road',
			path: Float64Array.from([-100_000, 20_000, 150_000, -30_000]),
			corridorM: 40_000,
		});
		nameRoute(session, { featureId: 'f_road', entityId: 'e_road', name: 'Kings Way' });
		return { doc, session, steps: session.undo.undoStack.length };
	};
	const labelsOf = (doc: Y.Doc) => {
		const { labels, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		return labels;
	};
	const labelOf = (doc: Y.Doc, id: string) =>
		(entitiesMap(doc).get(id) as Y.Map<unknown>).get(ENTITY_KEYS.label) as Y.Map<unknown>;

	it('puts a settlement’s name in a place round its mark or as far from it as it was taken, each as one undo step', () => {
		const { doc, session, steps } = world();
		expect(labelsOf(doc)).toEqual({});
		setNameBeside(session, { id: HOLT.entityId, beside: { place: 3 } });
		expect(labelsOf(doc)).toEqual({ [HOLT.entityId]: { held: { place: 3 } } });
		setNameBeside(session, { id: HOLT.entityId, beside: { offsetMm: { x: -2.5, y: 1.25 } } });
		expect(labelsOf(doc)).toEqual({
			[HOLT.entityId]: { held: { offsetMm: { x: -2.5, y: 1.25 } } },
		});
		// Put where it is already, it adds no undo step.
		setNameBeside(session, { id: HOLT.entityId, beside: { offsetMm: { x: -2.5, y: 1.25 } } });
		setNameBeside(session, { id: HOLT.entityId, beside: null });
		setNameBeside(session, { id: HOLT.entityId, beside: null });
		expect(labelsOf(doc)).toEqual({});
		expect(session.undo.undoStack).toHaveLength(steps + 3);
		session.undo.undo();
		expect(labelsOf(doc)[HOLT.entityId]?.held).toEqual({ offsetMm: { x: -2.5, y: 1.25 } });
		session.undo.undo();
		expect(labelsOf(doc)[HOLT.entityId]?.held).toEqual({ place: 3 });
	});

	it('sets a river’s and a road’s name on its line at a point, kept in whole world units', () => {
		const { doc, session, steps } = world();
		setLabelPlacement(session, { id: 'e_esk', at: { x: 40_004, y: -9_996 } });
		setLabelPlacement(session, { id: 'e_road', at: { x: 20_000, y: 0 } });
		expect(labelsOf(doc)).toEqual({
			e_esk: { held: { at: { x: 40_000, y: -10_000 } } },
			e_road: { held: { at: { x: 20_000, y: 0 } } },
		});
		// A river's seed stays where it was: what it names is not where its name is set.
		expect(readWorld(doc).entities.find(({ id }) => id === 'e_esk')).toMatchObject({ x: 0, y: 0 });
		setLabelPlacement(session, { id: 'e_esk', at: null });
		expect(Object.keys(labelsOf(doc))).toEqual(['e_road']);
		expect(session.undo.undoStack).toHaveLength(steps + 3);
	});

	it('hides a name and shows it again, and sets it larger or smaller, a share of one letting its style’s size stand', () => {
		const { doc, session, steps } = world();
		setLabelHidden(session, { id: 'e_fells', hidden: true });
		setLabelHidden(session, { id: 'e_fells', hidden: true });
		setLabelSize(session, { id: HOLT.entityId, scale: 1.25 });
		expect(labelsOf(doc)).toEqual({
			e_fells: { hidden: true },
			[HOLT.entityId]: { sizeScale: 1.25 },
		});
		expect(labelOf(doc, 'e_fells').get(LABEL_KEYS.hidden)).toBe(true);
		setLabelHidden(session, { id: 'e_fells', hidden: false });
		setLabelSize(session, { id: HOLT.entityId, scale: 1 });
		expect(labelsOf(doc)).toEqual({});
		expect(labelOf(doc, 'e_fells').has(LABEL_KEYS.hidden)).toBe(false);
		expect(session.undo.undoStack).toHaveLength(steps + 4);
		// The name itself is untouched throughout.
		expect(readWorld(doc).entities.map(({ name }) => name)).toEqual([
			'Esk',
			'Fells',
			'Holt',
			'Kings Way',
			'Wends',
		]);
	});

	it('refuses what no gesture makes, and leaves the document alone', () => {
		const { doc, session } = world();
		const before = Y.encodeStateAsUpdate(doc);
		const bad: (() => void)[] = [
			() => setNameBeside(session, { id: 'e_esk', beside: { place: 0 } }),
			() => setNameBeside(session, { id: HOLT.entityId, beside: { place: 8 } }),
			() => setNameBeside(session, { id: HOLT.entityId, beside: { place: 1.5 } }),
			() =>
				setNameBeside(session, {
					id: HOLT.entityId,
					beside: { offsetMm: { x: Number.NaN, y: 0 } },
				}),
			() => setNameBeside(session, { id: HOLT.entityId, beside: { offsetMm: { x: 0, y: 1_000 } } }),
			() => setLabelPlacement(session, { id: HOLT.entityId, at: AT }),
			() => setLabelPlacement(session, { id: 'e_fells', at: AT }),
			() => setLabelSize(session, { id: HOLT.entityId, scale: 0 }),
			() => setLabelSize(session, { id: HOLT.entityId, scale: 3 }),
			() => setLabelSize(session, { id: HOLT.entityId, scale: Number.POSITIVE_INFINITY }),
			() => setLabelHidden(session, { id: 'e_none', hidden: true }),
			() => setNameReach(session, { id: 'e_fells', reachM: 10_000 }),
			() => setNameReach(session, { id: 'e_wends', reachM: -1 }),
			() => setNameReach(session, { id: 'e_wends', reachM: Number.POSITIVE_INFINITY }),
		];
		for (const command of bad) expect(command).toThrow(InvalidCommandError);
		expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
	});

	it('reads each part of a label on its own: one gone wrong costs the label only that part', () => {
		const { doc, session } = world();
		setNameBeside(session, { id: HOLT.entityId, beside: { place: 5 } });
		const label = labelOf(doc, HOLT.entityId);
		const at = `entities/${HOLT.entityId}/label`;
		const broken: [string, unknown][] = [
			[LABEL_KEYS.hidden, 'yes'],
			[LABEL_KEYS.sizeScale, 9],
			[LABEL_KEYS.sizeScale, 'large'],
		];
		for (const [key, value] of broken) {
			label.set(key, value);
			const { labels, quarantined, entities } = readWorld(doc);
			expect(quarantined.map(({ where }) => where)).toEqual([`${at}/${key}`]);
			expect(labels[HOLT.entityId]).toEqual({ held: { place: 5 } });
			expect(entities.map(({ name }) => name)).toContain('Holt');
			label.delete(key);
		}
		// A part this app does not know is kept and passed by.
		label.set('leading', 2);
		expect(readWorld(doc)).toMatchObject({
			quarantined: [],
			labels: { [HOLT.entityId]: { held: { place: 5 } } },
		});
	});

	it('keeps the parts two clients set at once', () => {
		const { doc, session } = world();
		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		const theirs = createSession(other, 'user_b');
		setNameBeside(session, { id: HOLT.entityId, beside: { place: 2 } });
		setLabelSize(theirs, { id: HOLT.entityId, scale: 0.8 });
		setLabelHidden(theirs, { id: 'e_esk', hidden: true });
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
		const merged = {
			[HOLT.entityId]: { held: { place: 2 }, sizeScale: 0.8 },
			e_esk: { hidden: true },
		};
		expect(labelsOf(doc)).toEqual(merged);
		expect(labelsOf(other)).toEqual(merged);
	});

	it('sets how far a name on water reaches, works it out again once its seed moves, and reads a reach gone wrong as none', () => {
		const { doc, session, steps } = world();
		const wends = () => readWorld(doc).entities.find(({ id }) => id === 'e_wends');
		expect(wends()).not.toHaveProperty('reachM');
		setNameReach(session, { id: 'e_wends', reachM: 250_000 });
		setNameReach(session, { id: 'e_wends', reachM: 250_000 });
		expect(wends()).toMatchObject({ ...SEA, reachM: 250_000 });
		expect(session.undo.undoStack).toHaveLength(steps + 1);
		setNameReach(session, { id: 'e_wends', reachM: null });
		expect(wends()).not.toHaveProperty('reachM');
		setNameReach(session, { id: 'e_wends', reachM: 90_000 });
		moveSeed(session, { id: 'e_wends', seed: { x: -300_000, y: 0 } });
		expect(wends()).not.toHaveProperty('reachM');
		session.undo.undo();
		expect(wends()).toMatchObject({ reachM: 90_000 });
		const entity = entitiesMap(doc).get('e_wends') as Y.Map<unknown>;
		entity.set(ENTITY_KEYS.locator, {
			...(entity.get(ENTITY_KEYS.locator) as object),
			reachM: 'far',
		});
		const { entities, quarantined } = readWorld(doc);
		expect(quarantined.map(({ where }) => where)).toEqual(['entities/e_wends/locator/reachM']);
		expect(entities.find(({ id }) => id === 'e_wends')).toEqual({
			id: 'e_wends',
			type: 'water-body',
			name: 'Wends',
			...SEA,
		});
	});

	it('reads back what the last of any run of label changes left, and nothing once all are undone', () => {
		type Change =
			| { kind: 'beside'; value: { place: number } | { offsetMm: { x: number; y: number } } | null }
			| { kind: 'at'; id: 'e_esk' | 'e_road'; value: { x: number; y: number } | null }
			| { kind: 'hidden'; id: string; value: boolean }
			| { kind: 'size'; id: string; value: number };
		const ids = [HOLT.entityId, 'e_esk', 'e_road', 'e_fells', 'e_wends'];
		// Kept in whole world units; a coordinate of no units reads as zero, whatever its sign.
		const quantized = (meters: number) => Math.round(meters / QUANTUM_M) * QUANTUM_M + 0;
		const change: fc.Arbitrary<Change> = fc.oneof(
			fc.record({
				kind: fc.constant('beside' as const),
				value: fc.oneof(
					fc.constant(null),
					fc.record({ place: fc.integer({ min: 0, max: 7 }) }),
					fc.record({
						offsetMm: fc.record({
							x: fc.integer({ min: -40, max: 40 }).map((n) => n / 4),
							y: fc.integer({ min: -40, max: 40 }).map((n) => n / 4),
						}),
					}),
				),
			}),
			fc.record({
				kind: fc.constant('at' as const),
				id: fc.constantFrom('e_esk' as const, 'e_road' as const),
				value: fc.option(
					fc.record({
						x: fc.integer({ min: -400_000, max: 400_000 }),
						y: fc.integer({ min: -400_000, max: 400_000 }),
					}),
					{ nil: null },
				),
			}),
			fc.record({
				kind: fc.constant('hidden' as const),
				id: fc.constantFrom(...ids),
				value: fc.boolean(),
			}),
			fc.record({
				kind: fc.constant('size' as const),
				id: fc.constantFrom(...ids),
				value: fc.constantFrom(0.5, 0.7, 0.85, 1, 1.15, 1.3, 1.5, 1.75, 2),
			}),
		);
		fc.assert(
			fc.property(fc.array(change, { maxLength: 24 }), (changes) => {
				const { doc, session, steps } = world();
				const model: Record<string, { hidden?: true; sizeScale?: number; held?: unknown }> = {};
				const part = (id: string) => {
					model[id] ??= {};
					return model[id];
				};
				for (const one of changes) {
					if (one.kind === 'beside') {
						setNameBeside(session, { id: HOLT.entityId, beside: one.value });
						if (one.value) part(HOLT.entityId).held = one.value;
						else delete part(HOLT.entityId).held;
					} else if (one.kind === 'at') {
						setLabelPlacement(session, { id: one.id, at: one.value });
						if (one.value) {
							part(one.id).held = { at: { x: quantized(one.value.x), y: quantized(one.value.y) } };
						} else delete part(one.id).held;
					} else if (one.kind === 'hidden') {
						setLabelHidden(session, { id: one.id, hidden: one.value });
						if (one.value) part(one.id).hidden = true;
						else delete part(one.id).hidden;
					} else {
						setLabelSize(session, { id: one.id, scale: one.value });
						if (one.value === 1) delete part(one.id).sizeScale;
						else part(one.id).sizeScale = one.value;
					}
				}
				const expected = Object.fromEntries(
					Object.entries(model).filter(([, parts]) => Object.keys(parts).length > 0),
				);
				expect(labelsOf(doc)).toEqual(expected);
				while (session.undo.undoStack.length > steps) session.undo.undo();
				expect(labelsOf(doc)).toEqual({});
			}),
			{ numRuns: 150 },
		);
	});
});

describe('peak patches', () => {
	const PEAK = '12:-40:31';
	const OTHER = '11:7:-3';
	const world = () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'user_a');
		return { doc, session };
	};
	const peaksOf = (doc: Y.Doc) => {
		const { peaks, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		return peaks;
	};

	it('takes a peak off the map, moves it and sets it larger, each one undo step, and lets it be as the terrain makes it again in one more', () => {
		const { doc, session } = world();
		const { undoStack } = session.undo;
		removePeak(session, { peakId: OTHER, removed: true, now: NOW });
		movePeak(session, { peakId: PEAK, offsetM: { x: 3_000, y: -1_500 }, now: NOW });
		resizePeak(session, { peakId: PEAK, scale: 1.5, now: NOW });
		expect(undoStack).toHaveLength(3);
		expect(peaksOf(doc)).toEqual({
			[OTHER]: { removed: true },
			[PEAK]: { offsetM: { x: 3_000, y: -1_500 }, scale: 1.5 },
		});
		resetPeak(session, { peakId: PEAK });
		expect(undoStack).toHaveLength(4);
		expect(peaksOf(doc)).toEqual({ [OTHER]: { removed: true } });
		session.undo.undo();
		expect(peaksOf(doc)[PEAK]).toEqual({ offsetM: { x: 3_000, y: -1_500 }, scale: 1.5 });
		removePeak(session, { peakId: OTHER, removed: false, now: NOW });
		expect(peaksOf(doc)[OTHER]).toBeUndefined();
	});

	it('keeps how far a peak was moved in whole world units, and no distance or a share of one as nothing', () => {
		const { doc, session } = world();
		movePeak(session, { peakId: PEAK, offsetM: { x: 1_234.6, y: -0.4 }, now: NOW });
		expect(peaksOf(doc)[PEAK]).toEqual({ offsetM: { x: 1_230, y: 0 } });
		const steps = session.undo.undoStack.length;
		movePeak(session, { peakId: PEAK, offsetM: { x: 1_231, y: 2 }, now: NOW });
		expect(session.undo.undoStack).toHaveLength(steps);
		movePeak(session, { peakId: PEAK, offsetM: { x: 2, y: -3 }, now: NOW });
		resizePeak(session, { peakId: PEAK, scale: 1, now: NOW });
		expect(peaksOf(doc)).toEqual({});
	});

	it('refuses what no gesture makes, and leaves the document alone', () => {
		const { doc, session } = world();
		const before = Y.encodeStateAsUpdate(doc);
		expect(() => removePeak(session, { peakId: 'peak', removed: true, now: NOW })).toThrow(
			InvalidCommandError,
		);
		expect(() =>
			movePeak(session, { peakId: PEAK, offsetM: { x: Number.NaN, y: 0 }, now: NOW }),
		).toThrow(InvalidCommandError);
		expect(() =>
			resizePeak(session, { peakId: PEAK, scale: PEAK_SCALE.most * 2, now: NOW }),
		).toThrow(InvalidCommandError);
		expect(() => resetPeak(session, { peakId: '1:2' })).toThrow(InvalidCommandError);
		expect(() => shapePeak(session, { peakId: PEAK, shape: 'geyser', now: NOW })).toThrow(
			InvalidCommandError,
		);
		expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
	});

	it('reads each part on its own: one gone wrong costs its peak only that part', () => {
		const { doc, session } = world();
		movePeak(session, { peakId: PEAK, offsetM: { x: 500, y: 0 }, now: NOW });
		const scale = peakPatchKey(PEAK, 'scale');
		patchesMap(doc).set(scale, {
			target: `peak/${PEAK}`,
			action: 'scale',
			value: PEAK_SCALE.most * 2,
			by: 'user_b',
			editedAt: NOW,
		});
		patchesMap(doc).set('peak/oops', 'not a patch');
		// A patch of something this app does not know is kept and passed by.
		patchesMap(doc).set('tree/1:2:3/remove', {
			target: 'tree/1:2:3',
			action: 'remove',
			value: true,
			by: 'user_b',
			editedAt: NOW,
		});
		const { peaks, quarantined } = readWorld(doc);
		expect(peaks).toEqual({ [PEAK]: { offsetM: { x: 500, y: 0 } } });
		expect(quarantined.map(({ where }) => where).sort()).toEqual([
			`patches/${scale}`,
			'patches/peak/oops',
		]);
	});

	it('makes a peak a volcano and a peak again, each one undo step', () => {
		const { doc, session } = world();
		shapePeak(session, { peakId: PEAK, shape: 'volcano', now: NOW });
		expect(peaksOf(doc)).toEqual({ [PEAK]: { shape: 'volcano' } });
		expect(session.undo.undoStack).toHaveLength(1);
		shapePeak(session, { peakId: PEAK, shape: null, now: NOW });
		expect(peaksOf(doc)).toEqual({});
		expect(session.undo.undoStack).toHaveLength(2);
	});

	it('keeps the parts two clients set at once', () => {
		const { doc, session } = world();
		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		const theirs = createSession(other, 'user_b');
		shapePeak(theirs, { peakId: OTHER, shape: 'volcano', now: NOW });
		movePeak(session, { peakId: PEAK, offsetM: { x: 800, y: 0 }, now: NOW });
		resizePeak(theirs, { peakId: PEAK, scale: 0.7, now: NOW });
		removePeak(theirs, { peakId: OTHER, removed: true, now: NOW });
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
		const merged = {
			[PEAK]: { offsetM: { x: 800, y: 0 }, scale: 0.7 },
			[OTHER]: { removed: true, shape: 'volcano' },
		};
		expect(peaksOf(doc)).toEqual(merged);
		expect(peaksOf(other)).toEqual(merged);
	});

	it('reads back what the last of any run of peak changes left, and nothing once all are undone', () => {
		const change = fc.record({
			peak: fc.constantFrom(PEAK, OTHER),
			does: fc.oneof(
				fc.boolean().map((removed) => ({ removed })),
				fc
					.record({ x: fc.integer({ min: -9, max: 9 }), y: fc.integer({ min: -9, max: 9 }) })
					.map((at) => ({ offsetM: { x: at.x * QUANTUM_M, y: at.y * QUANTUM_M } })),
				fc.constantFrom(0.5, 0.8, 1, 1.25, 2).map((scale) => ({ scale })),
				fc.constant({ reset: true }),
			),
		});
		fc.assert(
			fc.property(fc.array(change, { minLength: 1, maxLength: 12 }), (changes) => {
				const { doc, session } = world();
				const model: Record<
					string,
					{ removed?: true; offsetM?: { x: number; y: number }; scale?: number }
				> = {};
				for (const { peak, does } of changes) {
					const now = { ...model[peak] };
					if ('removed' in does) {
						removePeak(session, { peakId: peak, removed: does.removed, now: NOW });
						if (does.removed) now.removed = true;
						else delete now.removed;
					} else if ('offsetM' in does) {
						movePeak(session, { peakId: peak, offsetM: does.offsetM, now: NOW });
						if (does.offsetM.x === 0 && does.offsetM.y === 0) delete now.offsetM;
						else now.offsetM = does.offsetM;
					} else if ('scale' in does) {
						resizePeak(session, { peakId: peak, scale: does.scale, now: NOW });
						if (does.scale === 1) delete now.scale;
						else now.scale = does.scale;
					} else {
						resetPeak(session, { peakId: peak });
						for (const key of Object.keys(now)) delete now[key as keyof typeof now];
					}
					if (Object.keys(now).length > 0) model[peak] = now;
					else delete model[peak];
					expect(peaksOf(doc)).toEqual(model);
				}
				while (session.undo.undoStack.length > 0) session.undo.undo();
				expect(peaksOf(doc)).toEqual({});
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
		expect(migrate(doc)).toBe(SCHEMA_VERSION - 3);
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

	it('brings a schema 4 world to schema 5 and changes nothing else in it', () => {
		const doc = schema3World();
		migrate(doc, MIGRATIONS, 4);
		const before = readWorld(doc);
		expect(migrate(doc)).toBe(1);
		expect(readMeta(doc).schemaVersion).toBe(5);
		expect(readWorld(doc)).toEqual(before);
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
